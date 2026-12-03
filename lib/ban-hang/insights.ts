import { randomUUID } from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/lib/db";
import { ban_hang_costs, ban_hang_fee_versions } from "@/lib/db/schema-ban-hang-lai";
import { loadShopData, resolveAsOf, vnDayStart, type ShopData } from "./analytics";
import { BhError } from "./auth";
import { CHANNEL_KEYS, isChannel, type FeeSchedule } from "./channels";
import { COST_KINDS, type Cost, type CostKind } from "./costs";
import { currentSchedules, toHistory, type FeeHistory } from "./fee-versions";

// Nạp dữ liệu cho phần "lãi thật": đơn hàng + sản phẩm (analytics), các mốc đổi phí, chi phí người bán khai.
// Mức phí gốc trong ban_hang_channel_fees được coi là áp dụng từ trước mọi mốc.

const DAY = 86_400_000;
const EPOCH = new Date(0);

export type InsightData = { data: ShopData; history: FeeHistory; costs: Cost[] };

/** `ytd` = nạp đủ từ đầu năm (cho phần thuế). */
export async function loadInsightData(db: Db, accountId: string, opts: { days?: number; now?: Date; ytd?: boolean } = {}): Promise<InsightData> {
  // Không truyền `now` → cùng mốc với loadShopData (đơn mới nhất đã cũ thì tính tới ngày đó).
  const asOf = opts.now ? null : await resolveAsOf(db, accountId);
  const now = opts.now ?? asOf!.now;
  const vn = new Date(now.getTime() + 7 * 3600_000);
  const sinceJan1 = Math.ceil((now.getTime() - (Date.UTC(vn.getUTCFullYear(), 0, 1) - 7 * 3600_000)) / DAY) + 1;
  const days = Math.max(opts.days ?? 180, opts.ytd ? sinceJan1 : 0);
  const [data, versions, costRows] = await Promise.all([
    loadShopData(db, accountId, { days, now }),
    db.select().from(ban_hang_fee_versions).where(eq(ban_hang_fee_versions.account_id, accountId)).orderBy(asc(ban_hang_fee_versions.effective_from)),
    db.select().from(ban_hang_costs).where(eq(ban_hang_costs.account_id, accountId)),
  ]);
  const base = (Object.entries(data.fees) as [string, FeeSchedule][]).map(([channel, f]) => ({ ...f, channel, effective_from: EPOCH }));
  const history = toHistory([...base, ...versions]);
  // Mọi phép tính trong analytics dùng mốc phí theo ngày đặt; chỗ chỉ biết một mức phí thì dùng mức đang áp dụng hôm nay.
  if (asOf) data.as_of = { anchored: asOf.anchored, latest_order_at: asOf.latest_order_at };
  data.feeHistory = history;
  data.fees = { ...data.fees, ...currentSchedules(history, now) };
  const costs: Cost[] = costRows.map((c) => ({ id: c.id, channel: isChannel(c.channel) ? c.channel : null, kind: (COST_KINDS as readonly string[]).includes(c.kind) ? (c.kind as CostKind) : "khac", from: c.period_from, to: c.period_to, amount_vnd: c.amount_vnd, note: c.note }));
  return { data, history, costs };
}

/** "2026-12-07" → 0h giờ VN của ngày đó. */
export const vnDate = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d) - 7 * 3600_000);
};
const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày dạng YYYY-MM-DD");
const pct = z.number().min(0).max(60).nullable();

export const FeeVersionInput = z.object({
  channel: z.enum(CHANNEL_KEYS),
  effective_from: isoDay,
  commission_pct: pct,
  payment_pct: pct,
  payment_fixed_vnd: z.number().int().min(0).max(1_000_000).nullable(),
  service_pct: pct,
  service_cap_vnd: z.number().int().min(0).max(10_000_000).nullable(),
  seller_pays_shipping: z.boolean().default(false),
  note: z.string().max(200).nullable().optional(),
});

/** Thêm / sửa một mốc phí (trùng sàn + ngày thì ghi đè). Tỉ lệ nhận vào dạng %, lưu dạng số thập phân như biểu phí gốc. */
export async function saveFeeVersion(db: Db, accountId: string, b: z.infer<typeof FeeVersionInput>) {
  const v = {
    commission_pct: b.commission_pct == null ? null : b.commission_pct / 100,
    payment_pct: b.payment_pct == null ? null : b.payment_pct / 100,
    payment_fixed_vnd: b.payment_fixed_vnd,
    service_pct: b.service_pct == null ? null : b.service_pct / 100,
    service_cap_vnd: b.service_cap_vnd,
    seller_pays_shipping: b.seller_pays_shipping,
    note: b.note ?? null,
  };
  await db
    .insert(ban_hang_fee_versions)
    .values({ account_id: accountId, channel: b.channel, effective_from: vnDate(b.effective_from), ...v })
    .onConflictDoUpdate({ target: [ban_hang_fee_versions.account_id, ban_hang_fee_versions.channel, ban_hang_fee_versions.effective_from], set: v });
}

export async function deleteFeeVersion(db: Db, accountId: string, channel: string, effectiveFrom: string) {
  await db.delete(ban_hang_fee_versions).where(and(eq(ban_hang_fee_versions.account_id, accountId), eq(ban_hang_fee_versions.channel, channel), eq(ban_hang_fee_versions.effective_from, vnDate(effectiveFrom))));
}

export const CostInput = z
  .object({
    channel: z.enum(CHANNEL_KEYS).nullable(),
    kind: z.enum(COST_KINDS),
    period_from: isoDay,
    period_to: isoDay,
    amount_vnd: z.number().int().min(1_000, "Số tiền tối thiểu 1.000đ").max(100_000_000_000),
    note: z.string().max(200).nullable().optional(),
  })
  .refine((c) => c.period_to >= c.period_from, { message: "Ngày kết thúc phải sau ngày bắt đầu" });

export async function addCost(db: Db, accountId: string, c: z.infer<typeof CostInput>) {
  const id = randomUUID();
  await db.insert(ban_hang_costs).values({ id, account_id: accountId, channel: c.channel, kind: c.kind, period_from: vnDate(c.period_from), period_to: vnDate(c.period_to), amount_vnd: c.amount_vnd, note: c.note ?? null });
  return id;
}

export async function deleteCost(db: Db, accountId: string, id: string) {
  const r = await db.delete(ban_hang_costs).where(and(eq(ban_hang_costs.id, id), eq(ban_hang_costs.account_id, accountId))).returning({ id: ban_hang_costs.id });
  if (!r.length) throw new BhError(404, "khong_thay", "Không tìm thấy khoản chi này.");
}

/** Kỳ `days` ngày gần nhất (giờ VN, tính cả hôm nay) — để hiện cùng kỳ với tổng quan. */
export const periodBounds = (now: Date, days: number) => {
  const end = vnDayStart(now.getTime()) + DAY;
  return { from: new Date(end - days * DAY), to: new Date(end - 1) };
};
