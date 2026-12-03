import { z } from "zod";

// Hợp đồng dữ liệu AI ↔ giao diện (docs/02 mục 5). Zod là nguồn gốc; docs/02 là bản đọc.
// Đổi file này thì sửa docs/02 mục 5 trong cùng PR.

export const Verdict = z.enum(["nen_mua", "can_nhac", "dung_mua", "chua_du_du_lieu"]);
export type Verdict = z.infer<typeof Verdict>;

/** Mức tin cậy người bán (docs/02 mục 7.2). Mức 4 không bao giờ được gợi ý. */
export const TrustTier = z.union([z.literal(1), z.literal(2), z.literal(3)]);
export type TrustTier = z.infer<typeof TrustTier>;

export const Platform = z.enum(["shopee", "tiktok", "lazada", "tiki", "khac"]);
export type Platform = z.infer<typeof Platform>;

/** Nhóm hàng; dùng cho TryOn (docs/02 mục 14). */
export const Category = z.enum(["quan_ao", "giay", "dong_ho", "kinh", "tui", "khac"]);
export type Category = z.infer<typeof Category>;

export const ScamCode = z.enum([
  "hua_chua_benh",
  "chuyen_khoan_ngoai_san",
  "gia_thap_bat_thuong",
  "it_danh_gia_gia_cao",
  "review_dang_ngo",
  "review_lech",
  "tu_nhan_chinh_hang",
  "thieu_thong_tin",
]);
export type ScamCode = z.infer<typeof ScamCode>;

export const Severity = z.enum(["nang", "vua", "nhe"]);
export type Severity = z.infer<typeof Severity>;

export const Source = z.object({
  id: z.string().min(1), // "s1", "s2"…
  title: z.string().min(1),
  url: z.url(), // phải nằm trong danh sách URL công cụ đã trả về (docs/02 mục 6)
  // anh_chup: chữ TuTin đọc từ ảnh chụp màn hình người dùng gửi (F4), url "tutin:anh-chup", không có link.
  kind: z.enum(["san", "nha_ban_le", "hang", "review_doc_lap", "bao", "co_quan_nha_nuoc", "khac", "anh_chup"]),
  fetched_at: z.iso.datetime(), // server ghi, không lấy từ LLM
});
export type Source = z.infer<typeof Source>;

export const Price = z.object({
  vnd: z.number().int().positive(), // giá thấp nhất đang bán
  max_vnd: z.number().int().positive().optional(), // khi giá theo phân loại
  variant: z.string().optional(),
});
export type Price = z.infer<typeof Price>;

const sourceIds = z.array(z.string().min(1));

export const Product = z.object({
  name: z.string().min(1),
  platform: Platform,
  category: Category,
  image_urls: z.array(z.url()).optional(),
  url: z.url().optional(),
  price: Price.optional(),
  rating: z.number().min(0).max(5).optional(),
  rating_count: z.number().int().nonnegative().optional(),
  sold: z.number().int().nonnegative().optional(),
  seller_name: z.string().optional(),
  seller_tier: z.union([TrustTier, z.literal(4)]).optional(),
});
export type Product = z.infer<typeof Product>;

export const Reason = z.object({ text: z.string().min(1), source_ids: sourceIds });
export type Reason = z.infer<typeof Reason>;

export const ScamSignal = z.object({
  code: ScamCode,
  severity: Severity,
  evidence: z.string().min(1),
  source_ids: sourceIds,
});
export type ScamSignal = z.infer<typeof ScamSignal>;

export const ReviewInsight = z.object({
  on_platform: z.string().optional(), // "4,9★ / 2.300 đánh giá" – code viết từ sổ bằng chứng (verify.ts)
  adjusted_rating: z.number().min(0).max(5).optional(), // điểm sau khi bỏ đánh giá đáng ngờ, code tính từ nhãn của agent (review-check.ts)
  independent_summary: z.string().optional(),
  checked: z.string().optional(), // "Đọc 20 đánh giá trên Tiki · 4 đáng ngờ · bỏ ra thì 20 đánh giá này từ 4,6★ còn 4,2★" – code viết
  // F1 (03/12): số đánh giá đã đọc, số đáng ngờ, điểm trung bình của các đánh giá đã đọc, tối đa 3 ví dụ đáng ngờ.
  read: z.number().int().nonnegative().optional(),
  suspicious: z.number().int().nonnegative().optional(),
  avg_all: z.number().min(0).max(5).optional(),
  flagged: z.array(z.object({ quote: z.string().min(1), why: z.string().min(1) })).optional(), // quote: chữ đánh giá do code chép; why: lý do của agent
  source_ids: sourceIds,
});
export type ReviewInsight = z.infer<typeof ReviewInsight>;

/** F7: loại người bán của món gốc do agent xếp; lớp chặn bịa (verify.ts) hạ loại khi sổ không có bằng chứng. */
export const ShopType = z.enum(["mall_chinh_hang", "nha_ban_le_lon", "shop_thuong", "khong_ro"]);
export type ShopType = z.infer<typeof ShopType>;

export const ShopCheck = z.object({ type: ShopType, reason: z.string().min(1), source_ids: sourceIds });
export type ShopCheck = z.infer<typeof ShopCheck>;

export const SHOP_LABEL: Record<ShopType, string> = {
  mall_chinh_hang: "Gian hàng chính hãng",
  nha_ban_le_lon: "Nhà bán lẻ lớn",
  shop_thuong: "Shop thường",
  khong_ro: "Chưa rõ người bán",
};

export const Cheaper = z.object({
  seller: z.string().min(1),
  tier: TrustTier,
  price: Price,
  url: z.url(),
  trust_reason: z.string().min(1), // "Nhà bán lẻ lớn", "Shopee Mall, 4,9★"
  source_id: z.string().min(1),
});
export type Cheaper = z.infer<typeof Cheaper>;

export const Alternative = z.object({
  name: z.string().min(1),
  price: Price.optional(),
  why_better: z.string().min(1),
  url: z.url().optional(),
  source_ids: sourceIds,
});
export type Alternative = z.infer<typeof Alternative>;

/**
 * Phân tích món hàng cho người mua: điểm mạnh, điểm cần lưu ý, hợp với ai. Mỗi ý phải có nguồn
 * (thông số / mô tả / đánh giá trên Tiki, review độc lập, trang nhà bán lẻ) – không lấy từ trí nhớ của model.
 */
export const ProductInsight = z.object({
  pros: z.array(Reason), // 0–3
  cons: z.array(Reason), // 0–3
  best_for: z.string().optional(), // "Phòng ngủ dưới 25 m², người cần máy chạy êm"
});
export type ProductInsight = z.infer<typeof ProductInsight>;

export const Confidence = z.enum(["cao", "vua", "thap"]);
export type Confidence = z.infer<typeof Confidence>;

export const CheckResult = z.object({
  mode: z.literal("tham_dinh"),
  partial: z.boolean(), // true khi hết giờ
  product: Product,
  verdict: Verdict,
  headline: z.string().min(1), // 1 câu, ≤ 90 ký tự (kiểm bằng LIMITS sau khi nhận)
  reasons: z.array(Reason), // 1–3, ưu tiên 3
  scam_signals: z.array(ScamSignal),
  review_insight: ReviewInsight.optional(),
  insight: ProductInsight.optional(),
  cheaper: z.array(Cheaper), // 0–3; đã qua match_product = "chac_chan"
  alternatives: z.array(Alternative), // 0–3
  seller_questions: z.array(z.string()).optional(),
  shop: ShopCheck.optional(),
  sources: z.array(Source),
  confidence: Confidence,
});
export type CheckResult = z.infer<typeof CheckResult>;

export const AdviceOption = CheckResult.omit({ mode: true, partial: true, alternatives: true });

export const AdviceResult = z.object({
  mode: z.literal("tu_van"),
  partial: z.boolean(),
  need_summary: z.string().min(1),
  assumptions: z.array(z.string()),
  options: z.array(AdviceOption), // tối đa 3
  sources: z.array(Source),
});
export type AdviceResult = z.infer<typeof AdviceResult>;

// ---------- Chế độ bảo vệ (multi-agent, TuTin_MVP_MultiAgent_Architecture.md mục 7–8) ----------
// Orchestrator gọi 1..n agent nghiệp vụ (Shopping, Payment & Scam, After-Sales, Family Guardian); mỗi agent trả
// AgentReport (lib/agents/types.ts), Orchestrator gộp + Risk Policy Engine (code) → CaseResult.
// Không chứa PII thô: số tài khoản, số điện thoại… đã che bằng code trước khi vào đây (lib/services/pii.ts).

export const AgentName = z.enum(["orchestrator", "shopping", "payment_scam", "after_sales", "family_guardian"]);
export type AgentName = z.infer<typeof AgentName>;

export const CaseTask = z.enum(["thanh_toan", "sau_mua", "gia_dinh", "tong_hop"]);
export type CaseTask = z.infer<typeof CaseTask>;

/** Kết luận theo loại nhiệm vụ (mục 8): không áp nhãn mua hàng cho mọi trường hợp. */
export const CaseVerdict = z.enum([
  // Kiểm tra thanh toán
  "chua_thay_dau_hieu",
  "can_xac_minh",
  "rui_ro_cao",
  // Hỗ trợ sau mua
  "co_co_so",
  "can_bo_sung",
  "chua_xac_dinh",
  // Chung
  "chua_du_du_lieu",
]);
export type CaseVerdict = z.infer<typeof CaseVerdict>;

/** low chỉ nghĩa là chưa thấy tín hiệu đáng kể trong dữ liệu đã kiểm – không bảo đảm an toàn. */
export const RiskLevel = z.enum(["high", "medium", "low", "unknown"]);
export type RiskLevel = z.infer<typeof RiskLevel>;

export const EvidenceItem = z.object({
  id: z.string().min(1), // "e1"…
  source_type: z.enum(["user_text", "user_qr", "api", "public_web", "knowledge_base", "rule"]),
  /** Tên nguồn hiển thị: "Tin nhắn bạn dán", "Mã QR", "VietQR – danh bạ ngân hàng"… */
  label: z.string().min(1),
  url: z.url().optional(),
  /** Đoạn trích (đã che PII). Với user_text: phải xuất hiện nguyên văn trong chữ đã che. */
  excerpt: z.string().optional(),
  verification_status: z.enum(["observed_not_independently_verified", "verified_by_api", "official_source", "draft_knowledge", "unverified"]),
  /** Server ghi, không lấy từ LLM. */
  retrieved_at: z.iso.datetime(),
});
export type EvidenceItem = z.infer<typeof EvidenceItem>;

export const Finding = z.object({
  id: z.string().min(1),
  agent: AgentName,
  /** Mã tín hiệu (vd off_platform_transfer) – lib/agents/payment-rules.ts, after-sales.ts. */
  code: z.string().min(1),
  text: z.string().min(1),
  severity: Severity,
  evidence_ids: z.array(z.string().min(1)),
  assessment: z.enum(["observed_risk_signal", "verified", "contradiction", "unverified", "info"]),
});
export type Finding = z.infer<typeof Finding>;

export const CaseAction = z.object({
  type: z.enum(["advise", "verify_official", "incident", "copy_complaint", "add_calendar", "share_family", "alert_family", "recheck_product"]),
  label: z.string().min(1),
  text: z.string().optional(),
  /** Cần người dùng bấm xác nhận / có quyền (consent) mới thực thi (human-in-the-loop). */
  requires_authorization: z.boolean(),
});
export type CaseAction = z.infer<typeof CaseAction>;

export const LookupStatus = z.enum(["LOOKUP_OK", "ACCOUNT_NOT_FOUND", "BANK_UNSUPPORTED", "INPUT_INVALID", "NOT_AUTHORIZED", "RATE_LIMITED", "SOURCE_UNAVAILABLE", "MANUAL_UNVERIFIED"]);
export type LookupStatus = z.infer<typeof LookupStatus>;

export const IndicatorStatus = z.enum(["MATCH_FOUND", "NO_MATCH", "NOT_AUTHORIZED", "SOURCE_UNAVAILABLE", "STALE_DATA"]);
export type IndicatorStatus = z.infer<typeof IndicatorStatus>;

export const PaymentSummary = z.object({
  qr_valid: z.boolean().optional(),
  bank: z.object({ bin: z.string(), name: z.string(), short_name: z.string().optional() }).optional(),
  /** "•••• 6789" – không bao giờ là số đầy đủ. */
  account_masked: z.string().optional(),
  amount_vnd: z.number().int().positive().optional(),
  lookup_status: LookupStatus,
  name_match: z.enum(["true", "false", "unknown"]),
  indicator_status: IndicatorStatus,
  urls: z.array(z.object({ host: z.string(), status: IndicatorStatus, notes: z.array(z.string()) })),
});
export type PaymentSummary = z.infer<typeof PaymentSummary>;

export const AfterSalesSummary = z.object({
  issue: z.enum(["giao_sai", "hang_loi", "thieu_hang", "khac_mo_ta", "chua_giao", "doi_y", "khong_ro"]),
  differences: z.array(z.object({ attribute: z.string(), ordered: z.string(), received: z.string(), evidence_ids: z.array(z.string()) })),
  checklist: z.array(z.object({ item: z.string(), have: z.boolean() })),
  complaint_draft: z.string().optional(),
  deadline: z.object({ date: z.iso.date(), basis: z.string() }).optional(),
  policy_notes: z.array(z.object({ text: z.string(), evidence_ids: z.array(z.string()) })),
  // Phiếu cũ (thời Chợ Mẫu) còn order / return_request / existing_return: zod bỏ các khóa lạ nên link /r cũ vẫn mở được.
});
export type AfterSalesSummary = z.infer<typeof AfterSalesSummary>;

export const FamilySummary = z.object({
  verdict: z.enum(["co_the_tu_xu_ly", "de_xuat_nho_nguoi_than"]),
  simple_steps: z.array(z.string()),
  /** Có người thân đã đồng ý nhận cảnh báo (consent active) – nút gửi chỉ hiện khi true. */
  can_alert: z.boolean(),
});
export type FamilySummary = z.infer<typeof FamilySummary>;

export const ProductSummary = z.object({
  name: z.string(),
  verdict: Verdict,
  headline: z.string(),
  url: z.url().optional(),
});

export const CaseResult = z.object({
  mode: z.literal("bao_ve"),
  partial: z.boolean(),
  task: CaseTask,
  verdict: CaseVerdict,
  risk_level: RiskLevel,
  headline: z.string().min(1),
  /** Agent đã chạy trong lượt (Orchestrator luôn có). */
  agents: z.array(AgentName),
  findings: z.array(Finding),
  evidence: z.array(EvidenceItem),
  missing_information: z.array(z.string()),
  actions: z.array(CaseAction),
  payment: PaymentSummary.optional(),
  after_sales: AfterSalesSummary.optional(),
  family: FamilySummary.optional(),
  product: ProductSummary.optional(),
  /** Có kết quả tham khảo từ dữ liệu mô phỏng / bản nháp chưa kiểm duyệt (luôn hiện nhãn). */
  uses_draft_knowledge: z.boolean(),
  checked_at: z.iso.datetime(),
});
export type CaseResult = z.infer<typeof CaseResult>;

export const CASE_VERDICT_LABEL: Record<CaseVerdict, string> = {
  chua_thay_dau_hieu: "Chưa thấy dấu hiệu đáng kể",
  can_xac_minh: "Cần xác minh",
  rui_ro_cao: "Rủi ro cao – không chuyển tiền",
  co_co_so: "Có cơ sở yêu cầu xử lý",
  can_bo_sung: "Cần bổ sung bằng chứng",
  chua_xac_dinh: "Chưa xác định được",
  chua_du_du_lieu: "Chưa đủ dữ liệu",
};

export const AnyResult = z.discriminatedUnion("mode", [CheckResult, AdviceResult, CaseResult]);
export type AnyResult = z.infer<typeof AnyResult>;

/** Giới hạn số lượng / độ dài: kiểm bằng code sau khi nhận kết quả (docs/02 mục 5). */
export const LIMITS = {
  headlineMaxChars: 90,
  reasonsMax: 3,
  cheaperMax: 3,
  alternativesMax: 3,
  adviceOptionsMax: 3,
  insightItemsMax: 3,
  bestForMaxChars: 140,
} as const;

/** Liệt kê chỗ vượt giới hạn; mảng rỗng = đạt. Bước kiểm chứng (SAA-24) dùng để cắt / báo lỗi. */
export function limitViolations(r: CheckResult): string[] {
  const out: string[] = [];
  if ([...r.headline].length > LIMITS.headlineMaxChars) out.push("headline dài quá 90 ký tự");
  if (r.reasons.length > LIMITS.reasonsMax) out.push("quá 3 lý do");
  if (r.cheaper.length > LIMITS.cheaperMax) out.push("quá 3 chỗ rẻ hơn");
  if (r.alternatives.length > LIMITS.alternativesMax) out.push("quá 3 món thay thế");
  return out;
}

export const VERDICT_LABEL: Record<Verdict, string> = {
  nen_mua: "Nên mua",
  can_nhac: "Cân nhắc",
  dung_mua: "Đừng mua",
  chua_du_du_lieu: "Chưa đủ dữ liệu",
};
