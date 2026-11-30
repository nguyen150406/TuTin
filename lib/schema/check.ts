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
  kind: z.enum(["san", "nha_ban_le", "hang", "review_doc_lap", "bao", "co_quan_nha_nuoc", "khac"]),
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
  on_platform: z.string().optional(), // "4,9★ / 2.300 đánh giá"
  adjusted_rating: z.number().min(0).max(5).optional(), // chỉ Tiki, code tính (review-check.ts)
  independent_summary: z.string().optional(),
  checked: z.string().optional(), // câu soi review Tiki do code viết (SAA-29), model không gửi
  source_ids: sourceIds,
});
export type ReviewInsight = z.infer<typeof ReviewInsight>;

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

export const AnyResult = z.discriminatedUnion("mode", [CheckResult, AdviceResult]);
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
