import { z } from "zod";

// Ngân sách mua sắm cá nhân: hạn mức mỗi tháng (và theo danh mục), chi tiêu tính từ đơn trên Chợ Mẫu.
// Hạn mức chỉ lưu trên máy (localStorage); chi tiêu tính lại từ danh sách đơn mỗi lần xem. Hàm thuần.

export const BudgetSchema = z.object({
  monthly: z.number().int().min(10_000).max(2_000_000_000).optional(),
  /** Hạn mức riêng theo danh mục: { "thoi-trang": 1_000_000 }. */
  cats: z.record(z.string().max(40), z.number().int().min(10_000).max(2_000_000_000)).optional(),
  /** Báo khi dùng tới % này (mặc định 80). */
  warn_pct: z.number().int().min(50).max(100).optional(),
});
export type Budget = z.infer<typeof BudgetSchema>;

/** Phần đơn cần để tính chi tiêu. */
export type SpendOrder = {
  id: string;
  code: string;
  product: string;
  cat: string;
  total_vnd: number;
  created_at: string;
  status: string;
  sample?: boolean;
  return?: { status: string; resolution: string };
};

/** "2026-12" theo giờ Việt Nam. */
export function vnMonth(d: Date | string): string {
  const t = typeof d === "string" ? new Date(d) : d;
  return new Date(t.getTime() + 7 * 3600_000).toISOString().slice(0, 7);
}

export function monthLabel(m: string): string {
  const [y, mo] = m.split("-");
  return `tháng ${Number(mo)}/${y}`;
}

export function prevMonth(m: string, k = 1): string {
  const [y, mo] = m.split("-").map(Number);
  const d = new Date(Date.UTC(y, mo - 1 - k, 1));
  return d.toISOString().slice(0, 7);
}

/** Đơn có tính vào chi tiêu không: bỏ đơn đã hủy và đơn đã được shop đồng ý trả hàng hoàn tiền. */
export function counts(o: SpendOrder): boolean {
  if (o.status === "da_huy") return false;
  if (o.return && o.return.status === "dong_y" && o.return.resolution === "hoan_tien") return false;
  return true;
}

export type Spending = { month: string; total: number; byCat: Record<string, number>; orders: SpendOrder[]; refunded: number };

export function spendingOf(orders: SpendOrder[], month: string): Spending {
  // Đơn mẫu (có sẵn để thử đổi trả) không phải tiền người dùng tiêu.
  const inMonth = orders.filter((o) => !o.sample && vnMonth(o.created_at) === month);
  const out: Spending = { month, total: 0, byCat: {}, orders: [], refunded: 0 };
  for (const o of inMonth) {
    if (!counts(o)) {
      if (o.status !== "da_huy") out.refunded += o.total_vnd;
      continue;
    }
    out.total += o.total_vnd;
    out.byCat[o.cat] = (out.byCat[o.cat] ?? 0) + o.total_vnd;
    out.orders.push(o);
  }
  return out;
}

export type Level = "none" | "ok" | "warn" | "over";
export type CatState = { cat: string; limit: number; spent: number; pending: number; pct: number; level: Level };
export type BudgetState = {
  month: string;
  limit?: number;
  spent: number;
  /** Tiền của giỏ / đơn đang tính đặt (chưa trừ). */
  pending: number;
  remaining?: number;
  /** % đã dùng (gồm phần đang tính đặt). */
  pct?: number;
  level: Level;
  cats: CatState[];
  daysLeft: number;
  /** Mỗi ngày còn lại tiêu được bao nhiêu để không vượt. */
  perDay?: number;
  /** Dự đoán chi cả tháng nếu giữ tốc độ hiện tại. */
  projected: number;
};

const levelOf = (pct: number, warn: number): Level => (pct > 100 ? "over" : pct >= warn ? "warn" : "ok");

export function daysInMonth(month: string): number {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function budgetState(b: Budget | undefined, s: Spending, now: Date, pending: { total: number; byCat: Record<string, number> } = { total: 0, byCat: {} }): BudgetState {
  const warn = b?.warn_pct ?? 80;
  const dim = daysInMonth(s.month);
  const today = Number(new Date(now.getTime() + 7 * 3600_000).toISOString().slice(8, 10));
  const current = vnMonth(now) === s.month;
  const daysLeft = current ? dim - today + 1 : 0;
  const elapsed = current ? today : dim;
  const projected = current ? Math.round((s.total / Math.max(elapsed, 1)) * dim) : s.total;
  const used = s.total + pending.total;
  const cats: CatState[] = Object.entries(b?.cats ?? {}).map(([cat, limit]) => {
    const spent = s.byCat[cat] ?? 0;
    const pend = pending.byCat[cat] ?? 0;
    const pct = Math.round(((spent + pend) / limit) * 100);
    return { cat, limit, spent, pending: pend, pct, level: levelOf(pct, warn) };
  });
  if (!b?.monthly) return { month: s.month, spent: s.total, pending: pending.total, level: "none", cats, daysLeft, projected };
  const pct = Math.round((used / b.monthly) * 100);
  const remaining = b.monthly - used;
  return {
    month: s.month,
    limit: b.monthly,
    spent: s.total,
    pending: pending.total,
    remaining,
    pct,
    level: levelOf(pct, warn),
    cats,
    daysLeft,
    perDay: daysLeft > 0 && remaining > 0 ? Math.floor(remaining / daysLeft / 1000) * 1000 : undefined,
    projected,
  };
}

const v = (n: number) => `${Math.round(n).toLocaleString("de-DE")}đ`;

/** Nhận xét ngắn về chi tiêu (luật, không cần model). */
export function budgetTips(st: BudgetState, s: Spending, catName: (k: string) => string): string[] {
  const tips: string[] = [];
  if (st.limit) {
    if (st.level === "over") tips.push(`Đã vượt ngân sách ${v(-(st.remaining ?? 0))}. TuTin sẽ ưu tiên gợi ý món rẻ hơn và nhắc trước khi bạn đặt thêm.`);
    else if (st.level === "warn") tips.push(`Đã dùng ${st.pct}% ngân sách, còn ${v(st.remaining ?? 0)} cho ${st.daysLeft} ngày.`);
    // Đầu tháng (dưới 7 ngày) một đơn lớn làm dự đoán phóng đại: chưa đoán. Số làm tròn tới 10 nghìn.
    const elapsed = daysInMonth(st.month) - st.daysLeft + 1;
    if (st.projected > st.limit && st.level !== "over" && st.daysLeft > 3 && elapsed >= 7 && s.orders.length >= 2)
      tips.push(`Giữ tốc độ này thì cả tháng sẽ tiêu khoảng ${v(Math.round(st.projected / 10_000) * 10_000)}, vượt ${v(Math.round((st.projected - st.limit) / 10_000) * 10_000)}.`);
    if (st.perDay && st.level === "ok") tips.push(`Mỗi ngày còn lại có thể chi khoảng ${v(st.perDay)} mà vẫn trong ngân sách.`);
  }
  const top = Object.entries(s.byCat).sort((a, b) => b[1] - a[1])[0];
  if (top && s.total > 0 && top[1] / s.total >= 0.5 && s.orders.length >= 2) tips.push(`${catName(top[0])} chiếm ${Math.round((top[1] / s.total) * 100)}% chi tiêu tháng này.`);
  for (const c of st.cats) if (c.level === "over") tips.push(`${catName(c.cat)} đã vượt hạn mức riêng (${v(c.spent + c.pending)} / ${v(c.limit)}).`);
  if (s.refunded > 0) tips.push(`Đã được hoàn ${v(s.refunded)} từ yêu cầu trả hàng, không tính vào chi tiêu.`);
  if (!st.limit) tips.push("Đặt ngân sách tháng để TuTin nhắc khi sắp tiêu quá tay và soạn giỏ vừa túi tiền.");
  return tips;
}
