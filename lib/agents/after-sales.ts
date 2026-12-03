import { z } from "zod";
import type { AfterSalesSummary, CaseAction, CaseVerdict, Finding, Platform } from "@/lib/schema/check";
import { retrievePolicies } from "@/lib/services/knowledge";
import { snippetAround } from "./evidence";
import { callStructured } from "./llm-call";
import { emptyUsage, type AgentContext, type AgentReport } from "./types";

// 03. After-Sales Agent (Architecture mục 4.4; Data Strategy mục 7.2).
// - Đối chiếu "đã đặt" vs "đã nhận" bằng luật (màu, size) + LLM (thuộc tính khác) – giá trị phải có nguyên văn trong chữ.
// - Không khẳng định hàng giả / lỗi kỹ thuật từ mô tả; không tự gửi khiếu nại, không bảo đảm hoàn tiền.
// - Hạn đổi trả chỉ tính khi có ngày nhận + số ngày (người dùng đọc trong app, hoặc chính sách đã kiểm duyệt).

const PLAN = "p_after";

const COLORS = "xanh dương|xanh lá|xanh navy|xanh rêu|xanh|đen|trắng|đỏ|vàng|hồng|tím|xám|nâu|kem|cam|bạc|be";
const W = "(?![\\p{L}\\d])";
const COLOR_RE = new RegExp(`(?:đặt|order|mua|chọn)[^.\\n]{0,50}?(?:màu\\s+)?(${COLORS})${W}[^.\\n]{0,80}?(?:nhận|giao|ship|gửi)(?:\\s+(?:được|về|cho|lại))?[^.\\n]{0,30}?(?:màu\\s+)?(${COLORS})${W}`, "iu");
const SIZE_RE = /(?:đặt|order|mua|chọn)[^.\n]{0,60}?(?:size|sz|cỡ)\s*([a-z0-9]{1,4})(?![\p{L}\d])[^.\n]{0,80}?(?:nhận|giao|ship|gửi)[^.\n]{0,40}?(?:size|sz|cỡ)\s*([a-z0-9]{1,4})(?![\p{L}\d])/iu;

// weak: chỉ dùng khi chưa thấy vấn đề nào rõ hơn (hàng sai / lỗi / thiếu / khác mô tả).
const ISSUE_RULES: { issue: AfterSalesSummary["issue"]; re: RegExp; text: string; weak?: boolean }[] = [
  { issue: "giao_sai", re: /(giao|gửi|ship) (sai|nhầm|lộn)|nhận (sai|nhầm)|không đúng (màu|size|mẫu|loại|phân loại)/iu, text: "Hàng giao không đúng đơn đã đặt" },
  // Có ranh giới từ; "xin lỗi" (lời xin lỗi của shop) không phải hàng lỗi. "Đơn (hàng của bạn) bị lỗi" là lỗi đơn – câu quen
  // của tin giả hoàn tiền – không phải món hàng bị lỗi.
  { issue: "hang_loi", re: /(?<![\p{L}])(?<!xin )(?<!đơn(?: hàng)?(?: của (?:bạn|chị|anh|em|quý khách|mình))? (?:đã )?(?:bị |gặp )?)(bị |hàng )?(lỗi(?!\s*(?:hệ thống|thanh toán|giao dịch|tài khoản|kỹ thuật))|hỏng|vỡ|móp|rách|bể|không lên nguồn|không hoạt động|chảy nước|trầy)(?![\p{L}])/iu, text: "Hàng nhận bị lỗi / hư hỏng (theo mô tả của bạn)" },
  { issue: "thieu_hang", re: /(?<![\p{L}])(thiếu|không đủ|giao thiếu|thiếu hàng|thiếu phụ kiện)(?![\p{L}])/iu, text: "Giao thiếu hàng / phụ kiện" },
  { issue: "khac_mo_ta", re: /(khác|không giống) (mô tả|hình|ảnh|quảng cáo)|không như (hình|quảng cáo)/iu, text: "Hàng khác mô tả / hình ảnh" },
  // Đơn chưa tới tay: không có hàng để chụp, không tính hạn đổi trả.
  {
    issue: "chua_giao",
    re: /(?<![\p{L}])(?:(?:chưa|không|chẳng) (?:thấy )?(?:giao|ship|tới|đến)(?! (?:hạn|lúc|ngày|giờ|lượt))|(?:chưa|không|chẳng) (?:thấy )?nhận(?: được)? (?:hàng|đơn|kiện)|giao (?:chậm|trễ|lâu)|chậm giao|trễ hẹn|quá hạn giao|(?:đợi|chờ) (?:\d+|mấy|cả|hơn \d+) (?:ngày|tuần|tháng))(?![\p{L}])/iu,
    text: "Chưa nhận được hàng / giao chậm so với hẹn",
    weak: true,
  },
  {
    issue: "doi_y",
    re: /(?<![\p{L}])(?:không vừa|bị chật|chật quá|bị rộng|rộng quá|không hợp|đổi ý|không thích|muốn (?:đổi|trả)(?: hàng| lại| size| mẫu)?|xin đổi size)(?![\p{L}])/iu,
    text: "Muốn đổi / trả hàng (không vừa, không hợp, đổi ý…)",
    weak: true,
  },
];

/** "Đặt mẫu hoa mà shop giao mẫu kẻ", "đặt 3 hộp mà chỉ nhận 2": hàng nhận khác đơn dù luật màu / size không đọc được. */
const ORDERED_BUT_RE = /(?<![\p{L}])(?:đặt|order|mua|chọn)(?![\p{L}])[^.\n]{0,80}?(?:nhưng|mà|lại)\s+(?:(?:lại|shop|bên bán|người bán|họ|chỉ|được|em|mình|tôi)\s+){0,3}(?:nhận|giao|ship|gửi)(?![\p{L}])/iu;

const FactsInput = z.object({
  issue: z.enum(["giao_sai", "hang_loi", "thieu_hang", "khac_mo_ta", "chua_giao", "doi_y", "khong_ro"]).default("khong_ro"),
  differences: z
    .array(z.object({ attribute: z.string().min(1).max(30), ordered: z.string().min(1).max(60), received: z.string().min(1).max(60), quote: z.string().min(3).max(200) }))
    .max(5)
    .default([]),
  platform: z.enum(["shopee", "tiktok", "lazada", "tiki", "khac", "khong_ro"]).default("khong_ro"),
});

const PLATFORM_RE: [RegExp, Platform][] = [
  [/shopee/i, "shopee"],
  [/tiktok/i, "tiktok"],
  [/lazada/i, "lazada"],
  [/tiki/i, "tiki"],
];
const PLATFORM_NAME: Record<Platform, string> = { shopee: "Shopee", tiktok: "TikTok Shop", lazada: "Lazada", tiki: "Tiki", khac: "sàn" };

const cap = (s: string) => s.slice(0, 1).toUpperCase() + s.slice(1);
const RECEIVED_COLOR_RE = new RegExp(`(?:nhận|giao|gửi|ship|được|về|màu)[^.\\n]{0,25}?(${COLORS})${W}`, "giu");
const SIZE_ANY_RE = /(?:size|sz|cỡ)\s*([a-z0-9]{1,4})(?![\p{L}\d])/giu;

/** Loại thuộc tính để so và chống trùng: tên phân loại trên sàn rất đa dạng ("Màu sắc", "Chọn màu", "Chọn Size", "Kích cỡ"…). */
export function attrKind(attr: string): "mau" | "size" | string {
  if (/màu/iu.test(attr)) return "mau";
  if (/size|cỡ/iu.test(attr)) return "size";
  return attr.trim().toLowerCase();
}

/** Dạng chuẩn để so: màu bỏ chữ "màu"; size lấy đúng ký hiệu ("Size L (60-70kg)" → "l"). */
export function canonValue(kind: string, v: string): string {
  const s = v.trim().toLowerCase();
  if (kind === "mau") return s.replace(/^màu\s+/u, "").trim();
  if (kind === "size") return s.match(/(?<![\p{L}\d])(\d?x{0,3}[sml]|\d{2,3})(?![\p{L}\d])/u)?.[1] ?? s;
  return s;
}

/** Hai giá trị coi là cùng một (màu "Xanh navy" với "xanh" coi là trùng để không báo lệch nhầm). */
export const sameValue = (kind: string, a: string, b: string) => {
  const x = canonValue(kind, a);
  const y = canonValue(kind, b);
  return x === y || (kind === "mau" && (x.includes(y) || y.includes(x)));
};

/** Giá trị "nhận được" của một thuộc tính trong đơn, khác giá trị đã đặt (Màu, Size bằng luật; thuộc tính khác để LLM). */
export function receivedValue(attr: string, ordered: string, text: string): { value: string; index: number; length: number } | undefined {
  const kind = attrKind(attr);
  const re = kind === "mau" ? RECEIVED_COLOR_RE : kind === "size" ? SIZE_ANY_RE : undefined;
  if (!re) return undefined;
  for (const m of text.matchAll(re)) {
    const v = m[1];
    if (sameValue(kind, ordered, v)) continue;
    return { value: re === SIZE_ANY_RE ? v.toUpperCase() : cap(v), index: m.index, length: m[0].length };
  }
  return undefined;
}

const fmtDate = (iso: string) => {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
};

export function addDays(iso: string, days: number): string {
  const t = Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}

export async function runAfterSales(ctx: AgentContext): Promise<AgentReport> {
  const usage = emptyUsage();
  const trace: string[] = [];
  const findings: Finding[] = [];
  const missing: string[] = [];
  const actions: CaseAction[] = [];
  let rounds = 0;
  let seq = 0;
  const text = ctx.text;

  const doneCmp = ctx.step("Đối chiếu hàng đặt và hàng nhận", PLAN);
  const differences: AfterSalesSummary["differences"] = [];
  const addDiff = (attribute: string, ordered: string, received: string, ev: string | undefined) => {
    const kind = attrKind(attribute);
    if (!ev || sameValue(kind, ordered, received)) return;
    if (differences.some((d) => attrKind(d.attribute) === kind)) return;
    const ids = [ev];
    differences.push({ attribute, ordered, received, evidence_ids: ids });
    findings.push({ id: `as${++seq}`, agent: "after_sales", code: `mismatch_${attribute.toLowerCase().replace(/\s+/g, "_")}`, text: `${attribute}: đặt "${ordered}", nhận "${received}"`, severity: "vua", evidence_ids: ids, assessment: "contradiction" });
  };
  const color = COLOR_RE.exec(text);
  if (color) addDiff("Màu", color[1], color[2], ctx.evidence.quote(snippetAround(text, color.index, color[0].length, 10)));
  const size = SIZE_RE.exec(text);
  if (size) addDiff("Size", size[1].toUpperCase(), size[2].toUpperCase(), ctx.evidence.quote(snippetAround(text, size.index, size[0].length, 10)));

  let issue: AfterSalesSummary["issue"] = differences.length ? "giao_sai" : "khong_ro";
  for (const r of ISSUE_RULES) {
    if (r.weak && issue !== "khong_ro") continue;
    const m = r.re.exec(text);
    if (!m) continue;
    if (issue === "khong_ro") issue = r.issue;
    const ev = ctx.evidence.quote(snippetAround(text, m.index, m[0].length));
    if (ev && !findings.some((f) => f.code === `issue_${r.issue}`)) findings.push({ id: `as${++seq}`, agent: "after_sales", code: `issue_${r.issue}`, text: r.text, severity: "nhe", evidence_ids: [ev], assessment: "observed_risk_signal" });
  }

  if (issue === "khong_ro") {
    const m = ORDERED_BUT_RE.exec(text);
    const ev = m && ctx.evidence.quote(snippetAround(text, m.index, m[0].length));
    if (ev) {
      issue = "giao_sai";
      findings.push({ id: `as${++seq}`, agent: "after_sales", code: "issue_giao_sai", text: ISSUE_RULES.find((r) => r.issue === "giao_sai")!.text, severity: "nhe", evidence_ids: [ev], assessment: "observed_risk_signal" });
    }
  }

  let platform: Platform | undefined = ctx.hints.platform;
  if (!platform) platform = PLATFORM_RE.find(([re]) => re.test(text))?.[1];

  // LLM: thuộc tính khác (dung tích, mẫu, số lượng…). Giá trị "ordered"/"received" và trích dẫn phải có nguyên văn.
  const timeLeft = ctx.deadline - ctx.now().getTime();
  if (ctx.llm && text.trim().length >= 20 && timeLeft > 6_000) {
    const res = await callStructured(ctx.llm, {
      name: "report_order_facts",
      description: "Trích các điểm khác nhau giữa hàng đã đặt và hàng đã nhận, mỗi điểm kèm trích dẫn nguyên văn.",
      schema: FactsInput,
      timeoutMs: Math.min(14_000, timeLeft - 3_000),
      prompt: [
        `Người mua mô tả (đã che thông tin cá nhân):\n"""${text.slice(0, 2500)}"""`,
        "issue: giao_sai | hang_loi | thieu_hang | khac_mo_ta | chua_giao (chưa nhận được hàng / giao chậm) | doi_y (muốn đổi / trả vì không vừa, không hợp, đổi ý) | khong_ro.",
        "differences: mỗi thuộc tính khác nhau (Màu, Size, Mẫu, Dung tích, Số lượng…); ordered/received chép đúng chữ người mua viết; quote là câu nguyên văn chứa cả hai. Không có thì [].",
        "platform: sàn người mua nhắc tới, không có thì khong_ro. Không đoán.",
      ].join("\n"),
    });
    rounds++;
    usage.input_tokens += res.usage.input_tokens;
    usage.output_tokens += res.usage.output_tokens;
    if (res.data) {
      if (issue === "khong_ro") issue = res.data.issue;
      for (const d of res.data.differences) {
        if (!ctx.evidence.contains(d.ordered) || !ctx.evidence.contains(d.received)) {
          trace.push(`LLM after-sales: bỏ "${d.attribute}" – giá trị không có trong mô tả`);
          continue;
        }
        addDiff(cap(d.attribute), d.ordered, d.received, ctx.evidence.quote(d.quote));
      }
      if (!platform && res.data.platform !== "khong_ro" && new RegExp(res.data.platform, "i").test(text)) platform = res.data.platform;
    } else trace.push(`LLM after-sales: ${res.error}`);
  }
  doneCmp("done", differences.length ? differences.map((d) => `${d.attribute}: ${d.ordered} → ${d.received}`).join(" · ") : "Chưa thấy điểm khác rõ ràng");

  // Checklist bằng chứng.
  const has = (re: RegExp) => re.test(text);
  const notDelivered = issue === "chua_giao";
  const checklist: AfterSalesSummary["checklist"] = notDelivered
    ? [
        { item: "Ảnh trang chi tiết đơn hàng (ngày đặt, trạng thái giao hàng)", have: has(/(ảnh|chụp|hình)[^.\n]{0,20}(đơn|order)|mã đơn/iu) },
        { item: "Ảnh tin nhắn shop hẹn ngày giao", have: has(/(ảnh|chụp|hình)[^.\n]{0,20}(tin nhắn|chat|đoạn chat)/iu) },
      ]
    : [
        { item: "Ảnh trang chi tiết đơn hàng (có phân loại đã chọn)", have: has(/(ảnh|chụp|hình)[^.\n]{0,20}(đơn|order)|mã đơn/iu) },
        { item: "Ảnh sản phẩm nhận được", have: has(/(ảnh|chụp|hình)[^.\n]{0,20}(sản phẩm|hàng|áo|quần|giày|món)/iu) },
        { item: "Video quay lúc mở hộp", have: has(/video|quay (lại|lúc|khi)/iu) },
      ];
  if (issue === "giao_sai" || differences.length) checklist.push({ item: "Ảnh nhãn / tem ghi màu, size trên sản phẩm", have: has(/(nhãn|tem|mác)/iu) });
  if (issue === "hang_loi") checklist.push({ item: "Ảnh / video cận chỗ lỗi", have: has(/(cận|zoom|chỗ lỗi|vết)/iu) });
  if (issue === "thieu_hang") checklist.push({ item: "Ảnh toàn bộ hàng trong hộp + phiếu đóng gói", have: has(/(phiếu|toàn bộ)/iu) });
  if (issue === "doi_y") {
    checklist.push({ item: "Ảnh tem mác, bao bì còn nguyên", have: has(/(tem|mác|nhãn)/iu) });
    missing.push("Đổi ý / không vừa thường chỉ được đổi trả khi hàng còn nguyên tem mác và chính sách của shop / sàn cho phép – xem trong trang đơn hàng.");
  }
  const missingItems = checklist.filter((c) => !c.have).map((c) => c.item);
  if (missingItems.length) missing.push(`Nên chuẩn bị thêm: ${missingItems.join("; ")}.`);

  // Chính sách (Policy KB, có phiên bản + trạng thái kiểm duyệt).
  const doneP = ctx.step("Tra chính sách đổi trả", PLAN);
  const policies = retrievePolicies(platform);
  const policy_notes: AfterSalesSummary["policy_notes"] = [];
  let usedDraft = false;
  for (const p of policies) {
    const ev = ctx.evidence.add({ source_type: "knowledge_base", label: p.title, url: p.source_url, excerpt: p.summary, verification_status: p.review_status === "reviewed" ? "official_source" : "draft_knowledge" });
    if (p.review_status !== "reviewed") usedDraft = true;
    policy_notes.push({ text: p.summary, evidence_ids: [ev] });
  }
  if (!platform) missing.push("Chưa biết bạn mua trên sàn nào – chọn sàn để TuTin tra đúng chính sách.");
  doneP("done", platform ? PLATFORM_NAME[platform] : "Chưa rõ sàn");

  // Thời hạn: chỉ tính khi đủ dữ liệu.
  let deadline: AfterSalesSummary["deadline"];
  const reviewedDays = policies.find((p) => p.review_status === "reviewed" && p.return_days)?.return_days ?? undefined;
  const days = ctx.hints.return_days ?? reviewedDays;
  const receivedAt = ctx.hints.received_at;
  if (notDelivered) {
    // Chưa nhận hàng: không có ngày nhận, không tính hạn đổi trả.
  } else if (receivedAt && days) {
    const date = addDays(receivedAt, days);
    const basis = ctx.hints.return_days
      ? `${days} ngày (theo số bạn đọc trong ứng dụng) tính từ ngày nhận ${fmtDate(receivedAt)}`
      : `${days} ngày theo chính sách đã kiểm duyệt, tính từ ngày nhận ${fmtDate(receivedAt)}`;
    deadline = { date, basis };
    const today = ctx.now().toISOString().slice(0, 10);
    if (date < today) {
      const ev = ctx.evidence.add({ source_type: "user_text", label: "Ngày nhận và số ngày bạn nhập", excerpt: basis, verification_status: "observed_not_independently_verified" });
      findings.push({ id: `as${++seq}`, agent: "after_sales", code: "deadline_passed", text: `Theo số ngày bạn nhập, hạn đổi trả đã qua (${fmtDate(date)}). Vẫn nên liên hệ hỗ trợ của sàn.`, severity: "vua", evidence_ids: [ev], assessment: "info" });
    } else actions.push({ type: "add_calendar", label: `Nhắc hạn đổi trả ${fmtDate(date)}`, text: date, requires_authorization: true });
  } else if (issue !== "khong_ro" || differences.length) {
    missing.push(ctx.hints.received_at ? "Xem số ngày đổi trả trong trang đơn hàng của ứng dụng để TuTin tính hạn." : "Cho TuTin biết ngày nhận hàng và số ngày đổi trả ứng dụng ghi để tính hạn.");
  }

  // Bản nháp khiếu nại (code soạn, không tự gửi).
  let complaint_draft: string | undefined;
  if (differences.length || issue !== "khong_ro") {
    const where = platform ? PLATFORM_NAME[platform] : "sàn";
    const attach = `Tôi gửi kèm: ${checklist.map((c) => c.item.toLowerCase()).join("; ")}.`;
    const lines = notDelivered ? [
      `Chào Shop và bộ phận hỗ trợ ${where},`,
      "Tôi đặt đơn hàng [mã đơn hàng] ngày [ngày đặt] nhưng đến nay vẫn chưa nhận được hàng.",
      attach,
      `Đề nghị Shop / ${where} kiểm tra và giao hàng sớm, hoặc hủy đơn và hoàn tiền theo chính sách của ${where}.`,
      "Cảm ơn.",
    ] : [
      `Chào Shop và bộ phận hỗ trợ ${where},`,
      `Tôi đã nhận đơn hàng [mã đơn hàng]${receivedAt ? ` ngày ${fmtDate(receivedAt)}` : " ngày [ngày nhận]"}.`,
      differences.length ? "Sản phẩm nhận được không đúng với đơn đã đặt:" : `Vấn đề: ${ISSUE_RULES.find((r) => r.issue === issue)?.text ?? "hàng có vấn đề"}.`,
      ...differences.map((d) => `- ${d.attribute}: đặt "${d.ordered}", nhận "${d.received}"`),
      attach,
      issue === "doi_y"
        ? `Đề nghị Shop / ${where} hỗ trợ đổi size / mẫu khác hoặc trả hàng, hoàn tiền theo chính sách trả hàng của ${where}.`
        : `Đề nghị Shop / ${where} hỗ trợ đổi đúng sản phẩm hoặc trả hàng, hoàn tiền theo chính sách trả hàng của ${where}.`,
      "Cảm ơn.",
    ];
    complaint_draft = lines.join("\n");
    actions.push({ type: "copy_complaint", label: "Chép bản nháp khiếu nại", text: complaint_draft, requires_authorization: true });
    actions.push(
      notDelivered
        ? { type: "verify_official", label: "Hỏi shop và gửi yêu cầu trong ứng dụng sàn", text: `Mở ứng dụng ${where} → đơn hàng → xem trạng thái giao hàng; quá hẹn thì bấm Liên hệ shop hoặc yêu cầu hủy đơn / hỗ trợ, dán bản nháp. Hoàn tiền thật chỉ xử lý trong ứng dụng, không qua tin nhắn riêng.`, requires_authorization: false }
        : { type: "verify_official", label: "Gửi yêu cầu trong ứng dụng sàn", text: `Mở ứng dụng ${where} → đơn hàng → yêu cầu Trả hàng/Hoàn tiền, dán bản nháp và đính kèm ảnh/video. Hoàn tiền thật chỉ xử lý trong ứng dụng, không qua tin nhắn riêng.`, requires_authorization: false },
    );
  }

  const core = checklist.slice(0, 3).some((c) => c.have);
  const verdict: CaseVerdict = differences.length && core ? "co_co_so" : differences.length || issue !== "khong_ro" ? "can_bo_sung" : "chua_xac_dinh";
  if (verdict === "chua_xac_dinh") missing.push("Bạn mô tả rõ hơn: đã đặt gì (màu, size, mẫu) và nhận được gì.");

  trace.push(`after_sales: issue=${issue}, diffs=${differences.length}, platform=${platform ?? "-"} → ${verdict}`);
  return {
    agent: "after_sales",
    status: "complete",
    risk_level: "unknown",
    verdict,
    findings,
    missing_information: missing,
    recommended_actions: actions,
    after_sales: {
      issue,
      differences,
      checklist,
      complaint_draft,
      deadline,
      policy_notes,
    },
    // Vòng xác minh bổ sung (Orchestrator quyết, có ngân sách): chỉ tìm trên nguồn được phép – Shopee/TikTok bị D30 loại.
    followup_queries:
      verdict === "chua_xac_dinh"
        ? []
        : [{ purpose: "policy", query: platform === "lazada" || platform === "tiki" ? `chính sách đổi trả hàng ${PLATFORM_NAME[platform]}` : "quyền của người tiêu dùng khi mua hàng trực tuyến đổi trả" }],
    usage,
    rounds,
    searches: 0,
    trace,
    usedDraftKnowledge: usedDraft,
  };
}
