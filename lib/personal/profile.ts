import { z } from "zod";

// Hồ sơ cá nhân để TuTin chọn size và gợi ý món hợp người dùng. Chỉ lưu trên máy (localStorage);
// gửi kèm từng câu hỏi khi cần, server không lưu (không ghi vào DB, không ghi log).

export const INTERESTS = ["Công nghệ", "Thể thao", "Làm đẹp", "Nấu ăn", "Nhà cửa", "Du lịch", "Đọc sách", "Thú cưng", "Con nhỏ", "Sức khỏe"] as const;

export const ProfileSchema = z.object({
  gender: z.enum(["nam", "nu"]).optional(),
  birth_year: z.number().int().min(1930).max(2025).optional(),
  height_cm: z.number().min(80).max(220).optional(),
  weight_kg: z.number().min(15).max(200).optional(),
  chest_cm: z.number().min(50).max(160).optional(),
  waist_cm: z.number().min(40).max(160).optional(),
  hip_cm: z.number().min(50).max(170).optional(),
  foot_cm: z.number().min(12).max(33).optional(),
  fit: z.enum(["om", "vua", "rong"]).optional(),
  interests: z.array(z.enum(INTERESTS)).max(10).optional(),
});
export type Profile = z.infer<typeof ProfileSchema>;

export const ageOf = (p: Profile, now = new Date()) => (p.birth_year ? now.getFullYear() - p.birth_year : undefined);

export type AgeGroup = "tre_em" | "thanh_nien" | "trung_nien" | "lon_tuoi";
export function ageGroup(p: Profile, now = new Date()): AgeGroup | undefined {
  const a = ageOf(p, now);
  if (a === undefined) return undefined;
  return a < 14 ? "tre_em" : a < 35 ? "thanh_nien" : a < 55 ? "trung_nien" : "lon_tuoi";
}

type MeasureKey = "birth_year" | "height_cm" | "weight_kg" | "chest_cm" | "waist_cm" | "hip_cm" | "foot_cm";

/**
 * Ô số đo: "24,5", "24.5 cm", "65kg", chiều cao kiểu Việt Nam "1m70" / "1m7" / "1,7" (mét) → cm.
 * Không hiểu → NaN để ô báo nhập lại.
 */
export function parseMeasure(raw: string, key: MeasureKey): number {
  let t = raw.trim().toLowerCase().replace(/\s+/g, "");
  if (key === "height_cm") {
    const m = t.match(/^(\d)m(\d{0,2})$/);
    if (m) return Number(m[1]) * 100 + (m[2] ? Number(m[2].padEnd(2, "0")) : 0);
    t = t.replace(/(cm|m)$/, "");
  } else if (key === "weight_kg") t = t.replace(/(kg|kí|ký)$/u, "");
  else if (key !== "birth_year") t = t.replace(/cm$/, "");
  if (!/^\d+(?:[.,]\d+)?$/.test(t)) return NaN;
  const n = Number(t.replace(",", "."));
  return key === "height_cm" && n > 0 && n < 3 ? Math.round(n * 100) : n;
}

const num = (n: number) => String(n).replace(".", ",");

const FIT = { om: "thích mặc ôm", vua: "mặc vừa", rong: "thích mặc rộng" } as const;

/** "nam, 28 tuổi, cao 1m70, 65 kg, chân 25 cm, mặc vừa" – đưa cho model / hiện cho người dùng. */
export function profileSummary(p: Profile, now = new Date()): string {
  const a = ageOf(p, now);
  return [
    p.gender === "nam" ? "nam" : p.gender === "nu" ? "nữ" : undefined,
    a !== undefined ? `${a} tuổi` : undefined,
    p.height_cm ? `cao ${(p.height_cm / 100).toFixed(2).replace(".", "m").replace(/0$/, "")}` : undefined,
    p.weight_kg ? `${num(p.weight_kg)} kg` : undefined,
    p.chest_cm ? `ngực ${num(p.chest_cm)}` : undefined,
    p.waist_cm ? `eo ${num(p.waist_cm)}` : undefined,
    p.hip_cm ? `mông ${num(p.hip_cm)}` : undefined,
    p.foot_cm ? `chân dài ${num(p.foot_cm)} cm` : undefined,
    p.fit ? FIT[p.fit] : undefined,
    p.interests?.length ? `quan tâm ${p.interests.join(", ").toLowerCase()}` : undefined,
  ]
    .filter(Boolean)
    .join(", ");
}

/** Dòng ngắn cho người dùng thấy TuTin dùng gì trong hồ sơ (tư vấn): không liệt kê từng số đo trên màn hình. */
export function profileBrief(p: Profile, now = new Date()): string {
  const a = ageOf(p, now);
  const measured = Boolean(p.weight_kg || p.chest_cm || p.waist_cm || p.hip_cm || p.foot_cm);
  return [
    p.gender === "nam" ? "nam" : p.gender === "nu" ? "nữ" : undefined,
    a !== undefined ? `${a} tuổi` : undefined,
    p.height_cm ? `cao ${(p.height_cm / 100).toFixed(2).replace(".", "m").replace(/0$/, "")}` : undefined,
    measured ? "có số đo" : undefined,
    p.fit ? FIT[p.fit] : undefined,
    p.interests?.length ? `quan tâm ${p.interests.slice(0, 2).join(", ").toLowerCase()}` : undefined,
  ]
    .filter(Boolean)
    .join(" · ");
}

export const hasBody = (p?: Profile) => Boolean(p && (p.weight_kg || p.height_cm || p.foot_cm || p.waist_cm));
