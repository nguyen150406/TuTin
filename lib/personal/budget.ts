import { z } from "zod";

// Ngân sách mua sắm cá nhân: hạn mức mỗi tháng và các khoản đã mua (bấm "Tôi đã mua" trên kết quả, hoặc tự thêm).
// Tất cả chỉ lưu trên máy (localStorage, lib/ui/budget.ts); file này là hàm thuần, không đụng trình duyệt hay máy chủ.

export const BudgetSchema = z.object({
  monthly: z.number().int().min(10_000).max(2_000_000_000).optional(),
  /** Báo khi dùng tới % này (mặc định 80). */
  warn_pct: z.number().int().min(50).max(100).optional(),
});
export type Budget = z.infer<typeof BudgetSchema>;

export const PurchaseSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().trim().min(1).max(200),
  price_vnd: z.number().int().min(1_000).max(2_000_000_000),
  at: z.iso.datetime(),
  /** Lượt kiểm sinh ra khoản này (nút "Tôi đã mua"), để biết đã ghi chưa. */
  check_id: z.string().max(64).optional(),
  url: z.url().max(2000).optional(),
});
export type Purchase = z.infer<typeof PurchaseSchema>;

export const PURCHASE_MAX = 300;
const KEEP_MONTHS = 13;

const VN = 7 * 3600_000;

/** "2026-12" theo giờ Việt Nam. */
export function vnMonth(d: Date | string): string {
  const t = typeof d === "string" ? new Date(d) : d;
  return new Date(t.getTime() + VN).toISOString().slice(0, 7);
}

export function monthLabel(m: string): string {
  const [y, mo] = m.split("-");
  return `tháng ${Number(mo)}/${y}`;
}

export function prevMonth(m: string, k = 1): string {
  const [y, mo] = m.split("-").map(Number);
  return new Date(Date.UTC(y, mo - 1 - k, 1)).toISOString().slice(0, 7);
}

export function daysInMonth(month: string): number {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

const MONEY_MAX = 2_000_000_000;
/** "1.200", "3.000.000", "297,000": dấu chấm / phẩy ngăn nghìn (mỗi nhóm đúng 3 chữ số). */
const GROUPED = /^\d{1,3}(?:[.,]\d{3})+$/;

/**
 * Ô nhập số tiền: "2.000.000", "3 000 000 ₫", "2tr", "2 triệu", "1tr5", "1tr250", "1 triệu rưỡi", "1,5 triệu",
 * "500k", "1.200k" (= 1,2 triệu), "500 nghìn". Không hiểu, ≤ 0 hoặc quá 2 tỷ → undefined (ô báo nhập lại).
 */
export function parseMoney(raw: string): number | undefined {
  const t = raw
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/\s*(₫|đ|vnđ|vnd|đồng)$/u, "")
    .replace(/(\d) (?=\d{3}(?!\d))/g, "$1") // "3 000 000"
    .replace(/\s*rưỡi$/u, "5");
  const m = t.match(/^(\d+(?:[.,]\d+)*)\s*(triệu|tr|củ|k|nghìn|ngàn)?\s*(\d{1,3})?$/u);
  if (!m) return undefined;
  const [, num, unit, tail] = m;
  const frac = tail ? Number(`0.${tail}`) : 0;
  const decimal = () => parseFloat(num.replace(",", "."));
  let n: number;
  if (unit && /^(triệu|tr|củ)$/u.test(unit)) n = (decimal() + frac) * 1_000_000;
  else if (unit) n = ((GROUPED.test(num) ? Number(num.replace(/[.,]/g, "")) : decimal()) + frac) * 1000;
  else if (tail || !/^\d+(?:[.,]\d{3})*$/.test(num)) return undefined; // "1.5" không đơn vị: không đoán
  else n = Number(num.replace(/[.,]/g, ""));
  n = Math.round(n);
  return Number.isFinite(n) && n > 0 && n <= MONEY_MAX ? n : undefined;
}

export const vnd = (n: number) => `${Math.round(n).toLocaleString("de-DE")} đ`;

export type Spending = { month: string; total: number; items: Purchase[] };

export function spendingOf(purchases: Purchase[], month: string): Spending {
  const items = purchases.filter((p) => vnMonth(p.at) === month).sort((a, b) => b.at.localeCompare(a.at));
  return { month, total: items.reduce((s, p) => s + p.price_vnd, 0), items };
}

export type Level = "none" | "ok" | "warn" | "over";

export type BudgetState = {
  month: string;
  limit?: number;
  spent: number;
  remaining?: number;
  /** % đã dùng. */
  pct?: number;
  level: Level;
  daysLeft: number;
  /** Mỗi ngày còn lại tiêu được bao nhiêu để không vượt (làm tròn xuống nghìn). */
  perDay?: number;
  /** Dự đoán chi cả tháng nếu giữ tốc độ hiện tại. */
  projected: number;
};

const levelOf = (pct: number, warn: number): Level => (pct > 100 ? "over" : pct >= warn ? "warn" : "ok");

export function budgetState(b: Budget | undefined, s: Spending, now: Date): BudgetState {
  const dim = daysInMonth(s.month);
  const current = vnMonth(now) === s.month;
  const today = Number(new Date(now.getTime() + VN).toISOString().slice(8, 10));
  const daysLeft = current ? dim - today + 1 : 0;
  const elapsed = current ? today : dim;
  const projected = current ? Math.round((s.total / Math.max(elapsed, 1)) * dim) : s.total;
  if (!b?.monthly) return { month: s.month, spent: s.total, level: "none", daysLeft, projected };
  const pct = Math.round((s.total / b.monthly) * 100);
  const remaining = b.monthly - s.total;
  return {
    month: s.month,
    limit: b.monthly,
    spent: s.total,
    remaining,
    pct,
    // % làm tròn: chi 100,4% hiện 100% nhưng đã âm tiền – vẫn là vượt.
    level: remaining < 0 ? "over" : levelOf(pct, b.warn_pct ?? 80),
    daysLeft,
    perDay: daysLeft > 0 && remaining > 0 ? Math.floor(remaining / daysLeft / 1000) * 1000 : undefined,
    projected,
  };
}

/** Nhận xét ngắn về chi tiêu (luật, không cần model). */
export function budgetTips(st: BudgetState, s: Spending): string[] {
  const tips: string[] = [];
  if (!st.limit) {
    tips.push("Đặt ngân sách tháng để TuTin nhắc trên từng kết quả kiểm khi bạn sắp tiêu quá tay.");
    return tips;
  }
  if (st.level === "over") tips.push(`Đã vượt ngân sách ${vnd(-(st.remaining ?? 0))}.`);
  else if (st.level === "warn") tips.push(`Đã dùng ${st.pct}% ngân sách, còn ${vnd(st.remaining ?? 0)} cho ${st.daysLeft} ngày.`);
  // Đầu tháng (dưới 7 ngày) một khoản lớn làm dự đoán phóng đại: chưa đoán. Số làm tròn tới 10 nghìn.
  const elapsed = daysInMonth(st.month) - st.daysLeft + 1;
  if (st.projected > st.limit && st.level !== "over" && st.daysLeft > 3 && elapsed >= 7 && s.items.length >= 2) {
    const r = (n: number) => Math.round(n / 10_000) * 10_000;
    tips.push(`Giữ tốc độ này thì cả tháng sẽ tiêu khoảng ${vnd(r(st.projected))}, vượt ${vnd(r(st.projected - st.limit))}.`);
  }
  if (st.perDay && st.level === "ok") tips.push(`Mỗi ngày còn lại có thể chi khoảng ${vnd(st.perDay)} mà vẫn trong ngân sách.`);
  return tips;
}

export type PriceFit = {
  month: string;
  level: Level;
  /** Còn lại trước khi mua món này (âm = đã vượt). */
  remaining?: number;
  /** Còn lại sau khi mua. */
  after?: number;
  /** % ngân sách đã dùng sau khi mua. */
  pct_after?: number;
};

/** Món giá `price` ảnh hưởng ngân sách tháng này ra sao. */
export function priceFit(b: Budget | undefined, purchases: Purchase[], price: number, now: Date): PriceFit {
  const month = vnMonth(now);
  const spent = spendingOf(purchases, month).total;
  if (!b?.monthly) return { month, level: "none" };
  const remaining = b.monthly - spent;
  const after = remaining - price;
  const pct_after = Math.round(((spent + price) / b.monthly) * 100);
  return { month, level: after < 0 ? "over" : levelOf(pct_after, b.warn_pct ?? 80), remaining, after, pct_after };
}

export function fitText(f: PriceFit, price: number): string {
  const m = `tháng ${Number(f.month.slice(5))}`;
  if (f.level === "none" || f.remaining === undefined || f.after === undefined)
    return "Đặt ngân sách tháng để TuTin nói món này còn vừa túi tiền không.";
  if (f.remaining < 0) return `Ngân sách ${m} đã vượt ${vnd(-f.remaining)}. Mua thêm món này sẽ vượt ${vnd(-f.remaining + price)}.`;
  const head = `${m[0].toUpperCase()}${m.slice(1)} còn ${vnd(f.remaining)}.`;
  if (f.level === "over") return `${head} Mua món này sẽ vượt ngân sách ${vnd(-f.after)}.`;
  if (f.level === "warn") return `${head} Mua món này xong là đã dùng ${f.pct_after}% ngân sách tháng.`;
  return `${head} Mua món này xong còn ${vnd(f.after)}.`;
}

/** Ngân sách tháng này còn bao nhiêu (đã gồm mọi khoản đã ghi): "Tháng 12 còn 953.000 đ." / "Tháng 12 đã vượt ngân sách 47.000 đ.". */
export function remainText(f: PriceFit): string {
  const m = `Tháng ${Number(f.month.slice(5))}`;
  if (f.remaining === undefined) return "";
  return f.remaining >= 0 ? `${m} còn ${vnd(f.remaining)}.` : `${m} đã vượt ngân sách ${vnd(-f.remaining)}.`;
}

/** Trang Ngân sách hiện tháng này + 5 tháng trước: khoản tự thêm phải nằm trong đó (xem / xóa được), không sau hôm nay. */
export const PAST_MONTHS = 5;
export function oldestPurchaseDay(now: Date): string {
  return `${prevMonth(vnMonth(now), PAST_MONTHS)}-01`;
}
export function purchaseDayError(day: string, now: Date): string | undefined {
  if (!day) return undefined;
  const today = new Date(now.getTime() + VN).toISOString().slice(0, 10);
  return day > today || day < oldestPurchaseDay(now) ? "Ngày mua nên trong 6 tháng gần đây và không sau hôm nay." : undefined;
}

/** Giữ khoản trong 13 tháng gần nhất (gồm tháng này), tối đa 300 khoản mới nhất. */
export function trimPurchases(list: Purchase[], now: Date): Purchase[] {
  const oldest = prevMonth(vnMonth(now), KEEP_MONTHS - 1);
  return list
    .filter((p) => vnMonth(p.at) >= oldest)
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, PURCHASE_MAX);
}
