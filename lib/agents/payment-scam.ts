import { z } from "zod";
import type { CaseAction, Finding, PaymentSummary, Severity } from "@/lib/schema/check";
import { fingerprint, lookupBeneficiary, lookupScamIndicator, namesMatch } from "@/lib/services/account-lookup";
import { bankDirectory, findBankInText, type Bank } from "@/lib/services/banks";
import { matchPatterns } from "@/lib/services/knowledge";
import { amountMentioned, formatVnd, parseMoney } from "@/lib/services/money";
import { maskAccount } from "@/lib/services/pii";
import { checkUrl, extractUrls, type UrlCheck } from "@/lib/services/url-check";
import type { DecodedQr } from "@/lib/services/vietqr";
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
  "fee_to_receive",
] as const satisfies readonly PaymentSignalCode[];

const AssessInput = z.object({
  signals: z
    .array(z.object({ code: z.enum(LLM_CODES), quote: z.string().min(3).max(200) }))
    .max(6)
    .default([]),
  claimed_role: z.enum(["nguoi_ban", "shipper", "nhan_vien_san", "ngan_hang", "co_quan_nha_nuoc", "nguoi_than", "khac", "khong_ro"]).default("khong_ro"),
  asks_money: z.boolean().default(false),
});

/** Mô tả riêng cho model, chặt hơn chữ hiển thị: "chuyển khoản" thường (trả tiền hàng theo mã QR / STK) không phải dấu hiệu. */
const LLM_HINT: Partial<Record<(typeof LLM_CODES)[number], string>> = {
  off_platform_transfer: "kéo giao dịch ra ngoài sàn (bảo hủy đơn trên sàn, đặt / trả tiền qua Zalo, Facebook thay vì trong app sàn). Chỉ nhờ chuyển khoản hay quét mã QR để trả tiền hàng thì KHÔNG phải",
  discount_for_transfer: "hứa giảm giá / tặng thêm nếu chuyển khoản riêng hoặc mua ngoài sàn",
};
/** Tin có nhắc sàn / kênh ngoài sàn: điều kiện để giữ tín hiệu "giao dịch ngoài sàn" do model thêm. */
const PLATFORM_CUE = /(?<![\p{L}])(?:sàn|shopee|lazada|tiki|tiktok|zalo|facebook|fb|messenger|telegram|app|ứng dụng|ung dung|hủy đơn|huỷ đơn|huy don|ngoai san)(?![\p{L}])/iu;

const PREPAID_RE = /(?<![\p{L}])(đã (?:thanh toán|trả tiền|chuyển khoản|ck|trả trước)|thanh toán (?:online|qua ví|bằng thẻ|trước)|da thanh toan|da tra tien)/iu;
const SEVERITY_ORDER: Record<Severity, number> = { nhe: 0, vua: 1, nang: 2 };

// Một kịch bản hướng dẫn chung cho cả hai mâu thuẫn. Phiếu giữ từng phát hiện và bằng chứng riêng.
const patternSignal = (code: string) => code === "qr_name_mismatch" ? "qr_mismatch" : code;

type PaymentTarget = {
  account: string;
  bin?: string;
  bank?: Bank;
  qr?: Extract<DecodedQr, { kind: "vietqr" }>;
  qrEvidence?: string;
};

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
    const existing = findings.find((finding) => finding.code === code);
    if (existing) {
      if (SEVERITY_ORDER[severity] > SEVERITY_ORDER[existing.severity]) {
        Object.assign(existing, { text, severity, assessment });
      }
      existing.evidence_ids = [...new Set([...existing.evidence_ids, ...evidence_ids])];
      return;
    }
    found.add(code);
    findings.push({ id: fid(), agent: "payment_scam", code, text, severity, evidence_ids, assessment });
  };
  const text = ctx.text;

  // 1. Luật trên chữ đã che.
  const doneRules = ctx.step("Soi dấu hiệu trong tin nhắn", PLAN);
  const hits = detectPaymentSignals(text);
  for (const h of hits) {
    if (h.code === "money_request") {
      found.add(h.code);
      continue;
    }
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
  const accountVerification: boolean[] = [];
  const amounts = parseMoney(text);
  const urlTargets: string[] = [];
  for (const q of ctx.qrs) if (q.kind === "url") urlTargets.push(q.url);
  urlTargets.push(...extractUrls(text));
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
    const targets: PaymentTarget[] = [];
    for (const [index, q] of ctx.qrs.entries()) {
      const label = ctx.qrs.length === 1 ? "Mã QR bạn tải lên" : `Mã QR ${index + 1} bạn tải lên`;
      if (q.kind === "emv_other") {
        const ev = ctx.evidence.add({ source_type: "user_qr", label, excerpt: q.note, verification_status: "observed_not_independently_verified" });
        add("qr_non_vietqr", q.note, "nhe", [ev], "info");
        continue;
      }
      if (q.kind === "text") {
        ctx.evidence.add({ source_type: "user_qr", label, excerpt: "Mã này chứa chữ, không phải mã chuyển khoản VietQR hay link. TuTin đọc phần chữ như một tin nhắn.", verification_status: "observed_not_independently_verified" });
      }
      if (q.kind !== "vietqr") continue;

      const bank = dir.banks.find((b) => b.bin === q.bin);
      const amountText = q.amount_vnd ? ` · ${formatVnd(q.amount_vnd)}` : " · không ghi số tiền";
      const qrEvidence = ctx.evidence.add({
        source_type: "user_qr",
        label,
        excerpt: `VietQR · ${bank?.short_name ?? `mã ngân hàng ${q.bin}`} · ${maskAccount(q.account)}${amountText}`,
        verification_status: "observed_not_independently_verified",
      });
      if (!q.crc_ok) add("qr_invalid", "Mã QR sai mã kiểm tra – có thể đã bị chỉnh sửa", "vua", [qrEvidence], "contradiction");
      if (!bank) add("qr_unknown_bank", "Mã ngân hàng trong QR không có trong danh bạ VietQR", "vua", [qrEvidence, dirEv()], "contradiction");
      if (q.amount_vnd && amounts.length && !amountMentioned(q.amount_vnd, amounts)) {
        const ev = ctx.evidence.quote(amounts[0].text);
        add("qr_mismatch", "Số tiền trong mã QR không khớp số tiền trong tin nhắn", "vua", ev ? [qrEvidence, ev] : [qrEvidence], "contradiction");
      }
      if (q.name && ctx.hints.expected_name && !namesMatch(q.name, ctx.hints.expected_name)) {
        const hintEvidence = ctx.evidence.add({ source_type: "user_text", label: "Tên người nhận bạn được báo", verification_status: "observed_not_independently_verified" });
        add("qr_name_mismatch", "Tên trong mã QR không khớp tên bạn được báo", "vua", [qrEvidence, hintEvidence], "contradiction");
      }
      targets.push({ bin: q.bin, account: q.account, bank, qr: q, qrEvidence });
    }
    if (!targets.length && accountEntity) {
      const bank = findBankInText(text, dir.banks);
      targets.push({ account: accountEntity.raw.replace(/\D/g, ""), bank, bin: bank?.bin });
    }

    const checks = await Promise.all(targets.map(async (target) => {
      const { account, bin, qr } = target;
      const expectedName = ctx.hints.expected_name ?? qr?.name;
      const [lookup, indicator] = await Promise.all([
        bin ? lookupBeneficiary({ bin, account, expectedName }, { ...ctx.services.lookup, fetchImpl: ctx.services.fetchImpl }, ctx.now) : undefined,
        lookupScamIndicator({ type: "account", fingerprint: fingerprint(account, ctx.services.fingerprintSecret) }, ctx.services.scamProvider),
      ]);
      return { ...target, lookup, indicator };
    }));

    for (const { account, bin, bank, qr, qrEvidence, lookup, indicator } of checks) {
      const maskedAccount = maskAccount(account);
      const evidenceWithQr = (id: string) => qrEvidence ? [qrEvidence, id] : [id];
      accountVerification.push(
        (lookup?.status === "LOOKUP_OK" && lookup.name_match === "true") || indicator.status === "NO_MATCH",
      );
      if (lookup) {
        trace.push(`lookup: ${lookup.status}`);
        if (lookup.status === "LOOKUP_OK") {
          const ev = ctx.evidence.add({ source_type: "api", label: "Tra cứu tên người nhận (Casso VietQR)", excerpt: `${maskedAccount}: ${lookup.name_match === "true" ? "tên khớp" : lookup.name_match === "false" ? "tên không khớp" : "đã có tên người nhận (chưa có tên để so)"}`, verification_status: "verified_by_api" });
          if (lookup.name_match === "false") add("lookup_name_mismatch", "Tên chủ tài khoản không khớp với tên bạn được báo", "nang", evidenceWithQr(ev), "contradiction");
        }
      } else missing.push("Chưa biết tài khoản thuộc ngân hàng nào nên chưa tra được tên người nhận.");
      if (indicator.status === "MATCH_FOUND") {
        const ev = ctx.evidence.add({ source_type: "api", label: indicator.source ?? "Nguồn cảnh báo được cấp quyền", excerpt: `${maskedAccount}: có trong danh sách cảnh báo`, verification_status: "verified_by_api" });
        add("account_reported", "Số tài khoản có trong danh sách cảnh báo của nguồn được cấp quyền", "nang", evidenceWithQr(ev), "verified");
      }
      // Giữ hợp đồng payment hiện có. Các mã khác vẫn tham gia kết luận và có bằng chứng riêng.
      payment ??= {
        qr_valid: qr?.crc_ok,
        bank: bank ? { bin: bank.bin, name: bank.name, short_name: bank.short_name } : bin ? { bin, name: `Mã ngân hàng ${bin}` } : undefined,
        account_masked: maskedAccount,
        amount_vnd: qr?.amount_vnd,
        lookup_status: lookup?.status ?? (bin ? "NOT_AUTHORIZED" : "INPUT_INVALID"),
        name_match: lookup?.name_match ?? "unknown",
        indicator_status: indicator.status,
        urls: [],
      };
      if (!lookup || lookup.status !== "LOOKUP_OK") missing.push("Chưa xác minh được tên chủ tài khoản qua nguồn tra cứu – hãy xem tên người nhận trong app ngân hàng trước khi bấm chuyển.");
      if (indicator.status === "NOT_AUTHORIZED") missing.push("Chưa tra được số tài khoản trong danh sách cảnh báo (TuTin chưa có quyền truy cập nguồn cảnh báo). Không thấy cảnh báo không có nghĩa là an toàn.");
      else if (indicator.status === "SOURCE_UNAVAILABLE" || indicator.status === "STALE_DATA") missing.push("Chưa xác minh được số tài khoản qua nguồn cảnh báo hiện hành.");
    }
    const detail = ctx.qrs.length > 1
      ? `${ctx.qrs.length} mã QR đã đọc`
      : payment?.bank ? `${payment.bank.short_name ?? payment.bank.name} · ${payment.account_masked}` : "Đã đọc";
    doneQr("done", detail);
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
        `Các mã dấu hiệu được dùng: ${LLM_CODES.map((c) => `${c} = ${LLM_HINT[c] ?? SIGNAL_TEXT[c].text}`).join("; ")}.`,
        "Nhờ chuyển khoản / quét mã QR để trả tiền hàng là việc bình thường, tự nó không phải dấu hiệu lừa đảo.",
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
        if (s.code === "off_platform_transfer" && !PLATFORM_CUE.test(text)) {
          trace.push("LLM: bỏ off_platform_transfer – tin không nhắc sàn / kênh ngoài sàn");
          continue;
        }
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
  const signalSet = new Set(findings.map((f) => patternSignal(f.code)).concat(found.has("money_request") ? ["money_request"] : []));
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
    for (const f of findings) if (p.signals.includes(patternSignal(f.code)) && !f.evidence_ids.includes(ev)) f.evidence_ids.push(ev);
  }

  // 7. Evidence Validator rồi Risk Policy Engine (code): tín hiệu không có bằng chứng không được tính vào mức rủi ro.
  const { kept, dropped } = validateFindings(findings, ctx.evidence);
  for (const d of dropped) trace.push(`validator: bỏ ${d.id} (${d.why})`);
  findings.splice(0, findings.length, ...kept);
  const hasPaymentText = signalSet.has("money_request") || amounts.length > 0;
  const hasPaymentContext = hasPaymentText || Boolean(payment) || urlChecks.length > 0;
  const verification = [...accountVerification, ...urlChecks.map((c) => c.reputation === "NO_MATCH" && !c.official)];
  const unreadableQr = ctx.qrs.some((q) => q.kind === "text" || q.kind === "emv_other");
  const { risk, verdict } = paymentRisk({
    findings,
    hasPaymentContext,
    enoughText: ctx.qrs.length === 0 && hasPaymentText && text.replace(/https?:\/\/\S+/gi, "").trim().length >= 25,
    verifiedContext: !unreadableQr && verification.length > 0 && verification.every(Boolean),
    urlReputations: urlChecks.map((c) => c.reputation),
  });

  if (verdict === "chua_du_du_lieu") {
    const textQr = ctx.qrs.some((q) => q.kind === "text");
    missing.push(hasPaymentContext
      ? "Chưa đủ thông tin để đánh giá yêu cầu thanh toán. Bạn có thể dán thêm đoạn trao đổi về khoản tiền này."
      : textQr
        ? "Mã QR này không phải mã chuyển khoản: bên trong chỉ có chữ, không có số tài khoản, số tiền hay link. Mã chuyển khoản thật thường là VietQR, mở được bằng app ngân hàng. Shop có gửi kèm tin nhắn thì bạn dán thêm vào ô tin nhắn."
        : "Chưa đọc được yêu cầu chuyển tiền, mã QR thanh toán hay link để kiểm. Bạn có thể dán thêm đoạn tin nhắn hoặc tải mã QR chuyển khoản.");
  }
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
