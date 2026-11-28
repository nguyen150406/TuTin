import { z } from "zod";

// Kiểu dùng chung giữa phần lõi (A) và module TryOn (B) – docs/02 mục 14.4, 14.5.
// Đổi file này phải được cả hai đồng ý và sửa docs/02 mục 14 trong cùng PR.

export const TryOnCategory = z.enum(["quan_ao", "giay", "dong_ho", "kinh", "tui"]);
export type TryOnCategory = z.infer<typeof TryOnCategory>;

const cm = z.number().positive().max(300);
const mm = z.number().positive().max(1000);

export const Dimensions = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("quan_ao"),
    length_cm: cm.optional(),
    chest_width_cm: cm.optional(),
    shoulder_cm: cm.optional(),
    waist_width_cm: cm.optional(),
    hip_width_cm: cm.optional(),
    inseam_cm: cm.optional(),
  }),
  z.object({ kind: z.literal("giay"), foot_length_cm: cm }),
  z.object({ kind: z.literal("dong_ho"), case_diameter_mm: mm, strap_width_mm: mm.optional() }),
  z.object({ kind: z.literal("kinh"), frame_width_mm: mm, lens_height_mm: mm.optional() }),
  z.object({ kind: z.literal("tui"), width_cm: cm, height_cm: cm, depth_cm: cm.optional(), strap_drop_cm: cm.optional() }),
]);
export type Dimensions = z.infer<typeof Dimensions>;

export const SizeInfo = z.object({
  category: TryOnCategory,
  /** Mỗi size / phân loại một dòng; quần áo đo trải phẳng. */
  variants: z.array(z.object({ label: z.string().min(1), dims: Dimensions })),
  /** Phải là một URL trong getCheckEvidence(). */
  source_url: z.url(),
  confidence: z.enum(["cao", "vua", "thap"]),
  unavailable_reason: z.enum(["khong_co_kich_thuoc", "khong_ho_tro_nganh_hang"]).optional(),
});
export type SizeInfo = z.infer<typeof SizeInfo>;

/** Tọa độ điểm ảnh trên ảnh toàn thân. */
export type Point = { x: number; y: number };

/** Hồ sơ cơ thể – chỉ lưu trên trình duyệt (IndexedDB), không gửi server (docs/02 mục 14.5). */
export type BodyProfile = {
  height_cm: number;
  /** Ảnh toàn thân, đứng thẳng, chính diện. */
  photo: Blob;
  calibration: {
    px_per_cm: number;
    head_top: Point;
    heel: Point;
    /** Cổ tay, mắt, vai, hông, bàn chân. */
    landmarks?: Record<string, Point>;
  };
  created_at: string;
};

/** Đổi cách lưu = đổi lớp này, không đổi chỗ khác. MVP: LocalProfileStore (IndexedDB). */
export interface ProfileStore {
  load(): Promise<BodyProfile | null>;
  save(p: BodyProfile): Promise<void>;
  clear(): Promise<void>;
}

/** Ngành hàng của CheckResult.product.category có hỗ trợ thử đồ không. */
export function isTryOnCategory(c: string): c is TryOnCategory {
  return TryOnCategory.safeParse(c).success;
}
