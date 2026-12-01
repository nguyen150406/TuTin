import { z } from "zod";
import type { CaseAction, Finding, IndicatorStatus, PaymentSummary, Severity } from "@/lib/schema/check";
import { fingerprint, lookupBeneficiary, lookupScamIndicator, namesMatch, type LookupOutcome } from "@/lib/services/account-lookup";
import { bankDirectory, findBankInText, type Bank } from "@/lib/services/banks";
import { matchPatterns } from "@/lib/services/knowledge";
import { formatVnd, parseMoney } from "@/lib/services/money";
import { maskAccount } from "@/lib/services/pii";
import { checkUrl, extractUrls, type UrlCheck } from "@/lib/services/url-check";
import { snippetAround, validateFindings } from "./evidence";
import { callStructured } from "./llm-call";
import { detectPaymentSignals, SIGNAL_TEXT, type PaymentSignalCode } from "./payment-rules";
import { paymentRisk } from "./risk-policy";
import { emptyUsage, type AgentContext, type AgentReport } from "./types";

// 02. Payment & Scam Agent (Architecture mục 4.3; Data Strategy mục 5, 6).
// Thứ tự: luật trên chữ đã che → mã QR (giải mã nội bộ) → danh bạ ngân hàng → tra cứu người nhận (nếu có quyền)
// → kiểm link (không mở) → LLM bổ sung tín hiệu ngữ cảnh (trích dẫn phải có thật) → khớp kịch bản (Scam KB)
// → Risk Policy Engine. Không chuyển tiền, không truy cập tài khoản, không kết luận ai phạm tội.

const PLAN = "p_pay";

const LLM_CODES = [
  "off_platform_transfer",
  "deposit_request",
  "discount_for_transfer",
  "urgency_pressure",
  "otp_request",
  "credential_request",
  "refund_fee",
  "unverified_support_channel",
  "shipper_payment_request",
  "prize_lure",
  "remote_app_install",
  "task_job_scam",
  "authority_impersonation",
  "account_lock_threat",
  "relative_emergency",
  "personal_info_request",
  "investment_lure",
] as const satisfies readonly PaymentSignalCode[];

const AssessInput = z.object({
  signals: z
    .array(z.object({ code: z.enum(LLM_CODES), quote: z.string().min(3).max(200) }))
    .max(6)
    .default([]),
  claimed_role: z.enum(["nguoi_ban", "shipper", "nhan_vien_san", "ngan_hang", "co_quan_nha_nuoc", "nguoi_than", "khac", "khong_ro"]).default("khong_ro"),
  asks_money: z.boolean().default(false),
});

const PREPAID_RE = /(?<![\p{L}])(đã (?:thanh toán|trả tiền|chuyển khoản|ck|trả trước)|thanh toán (?:online|qua ví|bằng thẻ|trước)|da thanh toan|da tra tien)/iu;

export async function runPaymentScam(ctx: AgentContext): Promise<AgentReport> {
  const usage = emptyUsage();
  const trace: string[] = [];
  const findings: Finding[] = [];
  const missing: string[] = [];
  const actions: CaseAction[] = [];
  const found = new Set<string>();
  let rounds = 0;
  let seq = 0;
  const fid = () => `pay${++seq}`;
  const add = (code: string, text: string, severity: Severity, evidence_ids: string[], assessment: Finding["assessment"] = "observed_risk_signal") => {
    if (found.has(code)) return;
    found.add(code);
    findings.push({ id: fid(), agent: "payment_scam", code, text, severity, evidence_ids, assessment });
  };
  const text = ctx.text;

  // 1. Luật trên chữ đã che.
  const doneRules = ctx.step("Soi dấu hiệu trong tin nhắn", PLAN);
  const hits = detectPaymentSignals(text);
  for (const h of hits) {
    if (h.code === "money_request") continue;
    const ev = ctx.evidence.quote(snippetAround(text, h.index, h.length));
    const meta = SIGNAL_TEXT[h.code];
    add(h.code, meta.text, meta.severity, ev ? [ev] : []);
  }
  const hasShipper = found.has("shipper_payment_request");
  const prepaid = ctx.hints.order_paid || PREPAID_RE.test(text);
  if (hasShipper && prepaid) {
    const m = text.match(PREPAID_RE);
    const ev = m?.index !== undefined ? ctx.evidence.quote(snippetAround(text, m.index, m[0].length)) : ctx.evidence.add({ source_type: "user_text", label: "Bạn cho biết đơn đã thanh toán", verification_status: "observed_not_independently_verified" });
    add("prepaid_order_conflict", SIGNAL_TEXT.prepaid_order_conflict.text, "nang", ev ? [ev] : [], "contradiction");
  }
  const secrets = (ctx.pii.counts.otp ?? 0) + (ctx.pii.counts.password ?? 0) + (ctx.pii.counts.cvv ?? 0) + (ctx.pii.counts.card ?? 0);
  if (secrets) {
    const ev = ctx.evidence.add({ source_type: "rule", label: "TuTin che thông tin nhạy cảm", excerpt: `Đã che ${secrets} mã / thông tin bảo mật trước khi xử lý`, verification_status: "observed_not_independently_verified" });
    add("sensitive_data_present", "Nội dung có mã OTP / mật khẩu / thông tin thẻ – đừng gửi cho bất kỳ ai", "vua", [ev], "info");
  }
  doneRules("done", findings.length ? `${findings.length} dấu hiệu` : "Chưa thấy dấu hiệu rõ");

  // 2. Mã QR + 3. danh bạ ngân hàng + tra cứu.
  let payment: PaymentSummary | undefined;
  let lookup: LookupOutcome | undefined;
  const urlTargets = extractUrls(text);
  const vietqrs = ctx.qrs.filter((q) => q.kind === "vietqr");
  for (const q of ctx.qrs) if (q.kind === "url") urlTargets.push(q.url);
  const accountEntity = ctx.pii.entities.find((e) => e.type === "account");
  if (ctx.qrs.length || accountEntity) {
    const doneQr = ctx.step(ctx.qrs.length ? "Đọc mã QR" : "Đọc số tài khoản trong tin nhắn", PLAN);
    const dir = await bankDirectory(ctx.services.fetchImpl);
    const dirEv = () =>
      ctx.evidence.add(
        dir.source === "vietqr_api"
          ? { source_type: "api", label: "VietQR – danh bạ ngân hàng", url: "https://api.vietqr.io/v2/banks", verification_status: "verified_by_api" }
          : { source_type: "knowledge_base", label: "Danh bạ ngân hàng (bản chụp, VietQR API không phản hồi)", verification_status: "draft_knowledge" },
      );
    let bin: string | undefined;
    let account: string | undefined;
    let bank: Bank | undefined;
    let qrEv: string | undefined;
    const q = vietqrs[0];
    if (q && q.kind === "vietqr") {
      bin = q.bin;
      account = q.account;
      bank = dir.banks.find((b) => b.bin === q.bin);
      const amountText = q.amount_vnd ? ` · ${formatVnd(q.amount_vnd)}` : " · không ghi số tiền";
      qrEv = ctx.evidence.add({
        source_type: "user_qr",
        label: "Mã QR bạn tải lên (giải mã trên máy bạn)",
        excerpt: `VietQR · ${bank?.short_name ?? `mã ngân hàng ${q.bin}`} · ${maskAccount(q.account)}${amountText}${q.name ? ` · tên in trong mã: ${q.name}` : ""}`,
        verification_status: "observed_not_independently_verified",
      });
      if (!q.crc_ok) add("qr_invalid", "Mã QR sai mã kiểm tra – có thể đã bị chỉnh sửa", "vua", [qrEv], "contradiction");
      if (!bank) add("qr_unknown_bank", `Mã ngân hàng ${q.bin} trong QR không có trong danh bạ VietQR`, "vua", [qrEv, dirEv()], "contradiction");
      // Số tiền QR khác số tiền nói trong tin nhắn.
      const mentions = parseMoney(text);
      if (q.amount_vnd && mentions.length && !mentions.some((m) => m.vnd === q.amount_vnd)) {
        const ev = ctx.evidence.quote(mentions[0].text) ?? qrEv;
        add("qr_mismatch", `Số tiền trong QR (${formatVnd(q.amount_vnd)}) khác số tiền trong tin nhắn (${formatVnd(mentions[0].vnd)})`, "vua", [qrEv, ev].filter(Boolean) as string[], "contradiction");
      }
      if (q.name && ctx.hints.expected_name && !namesMatch(q.name, ctx.hints.expected_name)) {
        const hintEv = ctx.evidence.add({ source_type: "user_text", label: "Tên người nhận bạn được báo", excerpt: ctx.hints.expected_name.slice(0, 80), verification_status: "observed_not_independently_verified" });
        add("qr_mismatch", `Tên trong mã QR không khớp tên bạn được báo`, "vua", [qrEv, hintEv], "contradiction");
      }
    } else if (q === undefined && ctx.qrs[0]?.kind === "emv_other") {
      const ev = ctx.evidence.add({ source_type: "user_qr", label: "Mã QR bạn tải lên", excerpt: ctx.qrs[0].note, verification_status: "observed_not_independently_verified" });
      add("qr_non_vietqr", ctx.qrs[0].note, "nhe", [ev], "info");
    }
    if (!account && accountEntity) {
      account = accountEntity.raw.replace(/\D/g, "");
      bank = findBankInText(text, dir.banks);
      bin = bank?.bin;
    }
    if (account) {
      if (bin) {
        lookup = await lookupBeneficiary({ bin, account, expectedName: ctx.hints.expected_name ?? (q?.kind === "vietqr" ? q.name : undefined) }, { ...ctx.services.lookup, fetchImpl: ctx.services.fetchImpl }, ctx.now);
        trace.push(`lookup: ${lookup.status}`);
        if (lookup.status === "LOOKUP_OK") {
          const ev = ctx.evidence.add({ source_type: "api", label: "Tra cứu tên người nhận (Casso VietQR)", excerpt: `Kết quả: ${lookup.name_match === "true" ? "tên khớp" : lookup.name_match === "false" ? "tên KHÔNG khớp" : "đã có tên người nhận (chưa có tên để so)"}`, verification_status: "verified_by_api" });
          if (lookup.name_match === "false") add("lookup_name_mismatch", "Tên chủ tài khoản không khớp với tên bạn được báo", "nang", [ev], "contradiction");
        }
      } else missing.push("Chưa biết tài khoản thuộc ngân hàng nào nên chưa tra được tên người nhận.");
      const fp = fingerprint(account, ctx.services.fingerprintSecret);
      const ind = await lookupScamIndicator({ type: "account", fingerprint: fp }, ctx.services.scamProvider);
      if (ind.status === "MATCH_FOUND") {
        const ev = ctx.evidence.add({ source_type: "api", label: ind.source ?? "Nguồn cảnh báo được cấp quyền", excerpt: "Số tài khoản có trong danh sách cảnh báo", verification_status: "verified_by_api" });
        add("account_reported", "Số tài khoản có trong danh sách cảnh báo của nguồn được cấp quyền", "nang", [ev], "verified");
      }
      payment = {
        qr_valid: q?.kind === "vietqr" ? q.crc_ok : undefined,
        bank: bank ? { bin: bank.bin, name: bank.name, short_name: bank.short_name } : bin ? { bin, name: `Mã ngân hàng ${bin}` } : undefined,
        account_masked: maskAccount(account),
        qr_name: q?.kind === "vietqr" ? q.name : undefined,
        amount_vnd: q?.kind === "vietqr" ? q.amount_vnd : undefined,
        purpose: q?.kind === "vietqr" ? q.purpose?.slice(0, 80) : undefined,
        lookup_status: lookup?.status ?? (bin ? "NOT_AUTHORIZED" : "INPUT_INVALID"),
        name_match: lookup?.name_match ?? "unknown",
        indicator_status: ind.status,
        urls: [],
      };
      if (!lookup || lookup.status !== "LOOKUP_OK") missing.push("Chưa xác minh được tên chủ tài khoản qua nguồn tra cứu – hãy xem tên người nhận trong app ngân hàng trước khi bấm chuyển.");
      if (ind.status !== "MATCH_FOUND") missing.push("Chưa tra được số tài khoản trong danh sách cảnh báo (TuTin chưa có quyền truy cập nguồn cảnh báo). Không thấy cảnh báo không có nghĩa là an toàn.");
    }
    doneQr("done", payment?.bank ? `${payment.bank.short_name ?? payment.bank.name} · ${payment.account_masked}` : "Đã đọc");
  }

  // 4. Link: kiểm tên miền, không mở link.
  const urlChecks: UrlCheck[] = [];
  if (urlTargets.length) {
    const doneUrl = ctx.step("Kiểm tra link (không mở link)", PLAN);
    for (const u of [...new Set(urlTargets)].slice(0, 4)) {
      const c = await checkUrl(u, { ...ctx.services.urlReputation, fetchImpl: ctx.services.fetchImpl });
      if (!c) continue;
      urlChecks.push(c);
      const worst = c.signals.find((s) => s.severity === "nang") ?? c.signals.find((s) => s.severity === "vua") ?? c.signals[0];
      if (c.reputation === "MATCH_FOUND") {
        const ev = ctx.evidence.add({ source_type: "api", label: c.reputation_source === "web_risk" ? "Google Web Risk" : "Google Safe Browsing", excerpt: `${c.host}: có trong danh sách trang nguy hiểm`, verification_status: "verified_by_api" });
        add("suspicious_link", `Link ${c.host} bị đánh dấu nguy hiểm`, "nang", [ev], "verified");
      } else if (worst) {
        const ev = ctx.evidence.add({ source_type: "rule", label: "TuTin kiểm tên miền (không mở link)", excerpt: `${c.host}: ${c.signals.map((s) => s.note).join("; ")}`, verification_status: "observed_not_independently_verified" });
        add("suspicious_link", `Link ${c.host}: ${worst.note}`, worst.severity, [ev]);
      }
    }
    if (urlChecks.some((c) => c.reputation === "NOT_AUTHORIZED" && !c.official)) missing.push("Chưa tra link qua dịch vụ cảnh báo trang nguy hiểm (chưa bật). TuTin chỉ kiểm tên miền.");
    doneUrl("done", urlChecks.map((c) => c.host).join(", ") || "Không đọc được link");
  }
  if (payment) payment.urls = urlChecks.map((c) => ({ host: c.host, status: c.reputation, notes: c.signals.map((s) => s.note) }));
  else if (urlChecks.length)
    payment = { lookup_status: "INPUT_INVALID", name_match: "unknown", indicator_status: "NOT_AUTHORIZED", urls: urlChecks.map((c) => ({ host: c.host, status: c.reputation, notes: c.signals.map((s) => s.note) })) };

  // 5. LLM đọc ngữ cảnh: chỉ được THÊM tín hiệu có trích dẫn thật, không gỡ tín hiệu luật.
  let claimedRole = "khong_ro";
  const timeLeft = ctx.deadline - ctx.now().getTime();
  if (ctx.llm && text.trim().length >= 20 && timeLeft > 6_000) {
    const doneLlm = ctx.step("Đọc ngữ cảnh cuộc trò chuyện", PLAN);
    const res = await callStructured(ctx.llm, {
      name: "report_payment_signals",
      description: "Liệt kê dấu hiệu lừa đảo / rủi ro thanh toán có trong nội dung, mỗi dấu hiệu kèm trích dẫn nguyên văn.",
      schema: AssessInput,
      timeoutMs: Math.min(14_000, timeLeft - 3_000),
      prompt: [
        `Nội dung người dùng gửi (đã che thông tin cá nhân):\n"""${text.slice(0, 2500)}"""`,
        "",
        `Các mã dấu hiệu được dùng: ${LLM_CODES.map((c) => `${c} = ${SIGNAL_TEXT[c].text}`).join("; ")}.`,
        found.size ? `Hệ thống đã bắt bằng luật: ${[...found].join(", ")}. Chỉ thêm dấu hiệu KHÁC nếu thật sự có.` : "",
        "quote: chép NGUYÊN VĂN 1 câu/cụm trong nội dung (không sửa chữ). Không có dấu hiệu thì signals = [].",
        "claimed_role: người gửi tin nhắn tự xưng là ai. asks_money: có yêu cầu chuyển tiền / nạp tiền không.",
      ].join("\n"),
    });
    rounds++;
    usage.input_tokens += res.usage.input_tokens;
    usage.output_tokens += res.usage.output_tokens;
    let added = 0;
    if (res.data) {
      claimedRole = res.data.claimed_role;
      for (const s of res.data.signals) {
        if (found.has(s.code)) continue;
        const ev = ctx.evidence.quote(s.quote);
        if (!ev) {
          trace.push(`LLM: bỏ ${s.code} – trích dẫn không có trong nội dung`);
          continue;
        }
        const meta = SIGNAL_TEXT[s.code];
        add(s.code, meta.text, meta.severity, [ev]);
        added++;
      }
      if (res.data.asks_money) found.add("money_request");
      // Người xưng nhân viên sàn / ngân hàng mà đòi tiền: kênh chưa xác minh.
      if ((claimedRole === "nhan_vien_san" || claimedRole === "ngan_hang") && res.data.asks_money && !found.has("unverified_support_channel")) {
        const ev = ctx.evidence.add({ source_type: "rule", label: "TuTin đọc ngữ cảnh", excerpt: "Người gửi tự xưng nhân viên sàn / ngân hàng và có yêu cầu chuyển tiền", verification_status: "observed_not_independently_verified" });
        add("unverified_support_channel", SIGNAL_TEXT.unverified_support_channel.text, "vua", [ev]);
        added++;
      }
    } else trace.push(`LLM payment: ${res.error}`);
    doneLlm(res.data ? "done" : "error", res.data ? (added ? `Thêm ${added} dấu hiệu` : "Không thêm dấu hiệu") : "Bỏ qua, dùng kết quả luật");
  }

  // 6. Kịch bản (Scam KB) → hướng dẫn xử lý. Kịch bản draft luôn kèm nhãn.
  const signalSet = new Set(findings.map((f) => f.code).concat(found.has("money_request") ? ["money_request"] : []));
  const patterns = matchPatterns(signalSet);
  const usedDraft = patterns.some((p) => p.review_status !== "reviewed");
  for (const p of patterns) {
    const ev = ctx.evidence.add({
      source_type: "knowledge_base",
      label: `Kịch bản: ${p.title}`,
      url: p.source?.url,
      excerpt: p.guidance,
      verification_status: p.review_status === "reviewed" ? "official_source" : "draft_knowledge",
    });
    actions.push({ type: "advise", label: p.title, text: p.guidance, requires_authorization: false });
    // Gắn kịch bản vào các phát hiện thuộc kịch bản (giải thích thêm, không thay bằng chứng gốc).
    for (const f of findings) if (p.signals.includes(f.code) && !f.evidence_ids.includes(ev)) f.evidence_ids.push(ev);
  }

  // 7. Evidence Validator rồi Risk Policy Engine (code): tín hiệu không có bằng chứng không được tính vào mức rủi ro.
  const { kept, dropped } = validateFindings(findings, ctx.evidence);
  for (const d of dropped) trace.push(`validator: bỏ ${d.id} (${d.why})`);
  findings.splice(0, findings.length, ...kept);
  const hasPaymentContext = signalSet.has("money_request") || Boolean(payment) || parseMoney(text).length > 0 || urlChecks.length > 0;
  const { risk, verdict } = paymentRisk({
    findings,
    hasPaymentContext,
    enoughText: text.trim().length >= 25,
    urlReputations: urlChecks.map((c) => c.reputation as IndicatorStatus),
    lookup: lookup ? { status: lookup.status, name_match: lookup.name_match } : undefined,
  });

  if (verdict === "chua_du_du_lieu") missing.push("Chưa thấy yêu cầu chuyển tiền, mã QR hay link để kiểm. Bạn dán thêm đoạn tin nhắn có yêu cầu thanh toán, hoặc tải ảnh mã QR.");
  if (hasPaymentContext) actions.push({ type: "verify_official", label: "Kiểm tra trong app chính thức", text: "Mở app ngân hàng / app sàn, đọc kỹ tên người nhận và số tiền trước khi bấm chuyển. Đơn trên sàn thì chỉ thanh toán trong app sàn.", requires_authorization: false });
  if (risk === "high")
    actions.push({
      type: "incident",
      label: "Nếu lỡ chuyển tiền hoặc gửi mã",
      text: "Gọi ngay tổng đài ngân hàng / ví để yêu cầu tra soát và khóa giao dịch; đổi mật khẩu nếu đã lộ; giữ lại tin nhắn, ảnh chụp, biên lai; báo công an nơi gần nhất. Không tin người hứa \"lấy lại tiền\" có thu phí.",
      requires_authorization: false,
    });

  const requests: AgentReport["requests"] = [];
  if (signalSet.has("refund_fee") || /hoàn tiền|hoan tien|trả hàng|tra hang/i.test(text)) requests.push("after_sales");
  const followup_queries: AgentReport["followup_queries"] =
    risk === "high" || risk === "medium" ? patterns.slice(0, 1).map((p) => ({ purpose: "scam_warning" as const, query: `cảnh báo thủ đoạn ${p.title.toLowerCase()}` })) : [];

  trace.push(`payment: ${findings.map((f) => f.code).join(",") || "-"} → ${risk}/${verdict}; role=${claimedRole}`);
  return {
    agent: "payment_scam",
    status: "complete",
    risk_level: risk,
    verdict,
    findings,
    missing_information: [...new Set(missing)],
    recommended_actions: actions,
    payment,
    requests,
    followup_queries,
    usage,
    rounds,
    searches: 0,
    trace,
    usedDraftKnowledge: usedDraft,
  };
}
