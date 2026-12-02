import { randomUUID } from "node:crypto";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/lib/db";
import { ban_hang_alloc_runs, ban_hang_alloc_settings, ban_hang_stock_alloc, type AllocChange } from "@/lib/db/schema";
import { ALLOC_CHANNELS, ALLOC_DEFAULTS, isAllocChannel, planAllocation, type AllocChannel, type AllocPlan, type AllocRow, type AllocSettings } from "./allocation";
import { loadShopData, type ShopData } from "./analytics";
import { BhError } from "./auth";

// Lưu / áp dụng kế hoạch chia tồn kho giữa các sàn. Code tính mọi con số (allocation.ts); mỗi lần áp dụng ghi một dòng
// nhật ký (trước / sau từng SKU, lý do) để người bán xem lại và hoàn tác lần gần nhất.
// TuTin chưa có quyền ghi vào Shopee / TikTok Shop…: áp dụng = cập nhật hạn mức trong TuTin; người bán đưa số mới lên sàn
// bằng file cập nhật hàng loạt (stock-file.ts). Khi có API của sàn, chỉ cần thêm phần đẩy số ở applyPlan.

export type AllocTrigger = "tu_dong" | "lich" | "tay" | "tro_ly";
export const TRIGGER_LABEL: Record<AllocTrigger, string> = { tu_dong: "Tự động sau khi có đơn mới", lich: "Tự động theo lịch", tay: "Bạn bấm chia lại", tro_ly: "Theo lệnh cho Trợ lý AI" };

export async function loadAllocSettings(db: Db, accountId: string): Promise<AllocSettings> {
  const [r] = await db.select().from(ban_hang_alloc_settings).where(eq(ban_hang_alloc_settings.account_id, accountId)).limit(1);
  if (!r) return { ...ALLOC_DEFAULTS };
  return { auto: r.auto, reserve_pct: r.reserve_pct, min_per_channel: r.min_per_channel, locked_skus: r.locked_skus, locked_channels: r.locked_channels.filter(isAllocChannel) };
}

export const AllocSettingsInput = z.object({
  auto: z.boolean(),
  reserve_pct: z.number().int().min(0).max(50),
  min_per_channel: z.number().int().min(0).max(50),
  locked_skus: z.array(z.string().trim().min(1).max(120)).max(500).default([]),
  locked_channels: z.array(z.enum(ALLOC_CHANNELS)).max(4).default([]),
});

export async function saveAllocSettings(db: Db, accountId: string, input: z.infer<typeof AllocSettingsInput>) {
  const v = { ...input, locked_skus: [...new Set(input.locked_skus)], locked_channels: [...new Set(input.locked_channels)], updated_at: new Date() };
  await db
    .insert(ban_hang_alloc_settings)
    .values({ account_id: accountId, ...v })
    .onConflictDoUpdate({ target: ban_hang_alloc_settings.account_id, set: v });
  return loadAllocSettings(db, accountId);
}

export async function loadAllocRows(db: Db, accountId: string): Promise<AllocRow[]> {
  const rows = await db.select().from(ban_hang_stock_alloc).where(eq(ban_hang_stock_alloc.account_id, accountId));
  return rows.filter((r) => isAllocChannel(r.channel)).map((r) => ({ sku: r.sku, channel: r.channel as AllocChannel, qty: r.qty, set_at: r.set_at }));
}

/** Kế hoạch hiện tại (không ghi gì). */
export async function currentPlan(db: Db, accountId: string, opts: { now?: Date; data?: ShopData } = {}) {
  const [data, rows, settings] = await Promise.all([opts.data ?? loadShopData(db, accountId, { days: 70, now: opts.now }), loadAllocRows(db, accountId), loadAllocSettings(db, accountId)]);
  return planAllocation(data, rows, settings);
}

export type AllocRun = typeof ban_hang_alloc_runs.$inferSelect;

/** Áp dụng các SKU cần chia lại trong kế hoạch: đặt hạn mức mới cho các sàn không khóa, ghi nhật ký. Không có gì đổi → null. */
export async function applyPlan(db: Db, accountId: string, plan: AllocPlan, trigger: AllocTrigger, opts: { now?: Date; skus?: string[] } = {}): Promise<AllocRun | null> {
  const now = opts.now ?? new Date();
  const only = opts.skus?.length ? new Set(opts.skus) : null;
  const items = plan.items.filter((i) => i.change && (!only || only.has(i.sku)));
  if (!items.length) return null;
  const changes: AllocChange[] = [];
  const values: (typeof ban_hang_stock_alloc.$inferInsert)[] = [];
  for (const i of items) {
    const before: Record<string, number> = {};
    const after: Record<string, number> = {};
    for (const c of i.channels) {
      if (c.locked) continue;
      if (c.current != null) before[c.channel] = c.current;
      after[c.channel] = c.target;
      values.push({ account_id: accountId, sku: i.sku, channel: c.channel, qty: c.target, set_at: now });
    }
    changes.push({ sku: i.sku, name: i.name, before, after, moves: i.moves, reason: i.reason });
  }
  const run = { id: randomUUID(), account_id: accountId, trigger, changes, moved_units: items.reduce((t, i) => t + i.moved_units, 0), created_at: now };
  await db.transaction(async (tx) => {
    for (let k = 0; k < values.length; k += 300)
      await tx
        .insert(ban_hang_stock_alloc)
        .values(values.slice(k, k + 300))
        .onConflictDoUpdate({ target: [ban_hang_stock_alloc.account_id, ban_hang_stock_alloc.sku, ban_hang_stock_alloc.channel], set: { qty: sql`excluded.qty`, set_at: sql`excluded.set_at` } });
    await tx.insert(ban_hang_alloc_runs).values(run);
  });
  return { ...run, undone_at: null };
}

/**
 * Trợ lý tự chạy (sau khi có đơn mới, nhập file, theo lịch): chỉ áp dụng khi người bán bật "tự động".
 * Lỗi không được làm hỏng việc chính (nhập file, ghi đơn MoMo) → người gọi bắt lỗi.
 */
export async function autoRebalance(db: Db, accountId: string, trigger: Extract<AllocTrigger, "tu_dong" | "lich">, now?: Date) {
  const settings = await loadAllocSettings(db, accountId);
  if (!settings.auto) return null;
  const plan = await currentPlan(db, accountId, { now });
  return applyPlan(db, accountId, plan, trigger, { now });
}

export async function listRuns(db: Db, accountId: string, limit = 15): Promise<AllocRun[]> {
  return db.select().from(ban_hang_alloc_runs).where(eq(ban_hang_alloc_runs.account_id, accountId)).orderBy(desc(ban_hang_alloc_runs.created_at)).limit(limit);
}

/** Hoàn tác lần chia gần nhất (chưa hoàn tác): trả hạn mức các sàn về như trước lần đó. */
export async function undoRun(db: Db, accountId: string, runId: string, now = new Date()) {
  const [latest] = await db
    .select()
    .from(ban_hang_alloc_runs)
    .where(and(eq(ban_hang_alloc_runs.account_id, accountId), isNull(ban_hang_alloc_runs.undone_at)))
    .orderBy(desc(ban_hang_alloc_runs.created_at))
    .limit(1);
  if (!latest || latest.id !== runId) throw new BhError(409, "khong_hoan_tac_duoc", "Chỉ hoàn tác được lần chia gần nhất (chưa hoàn tác).");
  await db.transaction(async (tx) => {
    for (const ch of latest.changes) {
      const restore = Object.entries(ch.before).filter(([c]) => isAllocChannel(c));
      const drop = Object.keys(ch.after).filter((c) => !(c in ch.before));
      if (restore.length)
        await tx
          .insert(ban_hang_stock_alloc)
          .values(restore.map(([c, q]) => ({ account_id: accountId, sku: ch.sku, channel: c, qty: q, set_at: now })))
          .onConflictDoUpdate({ target: [ban_hang_stock_alloc.account_id, ban_hang_stock_alloc.sku, ban_hang_stock_alloc.channel], set: { qty: sql`excluded.qty`, set_at: sql`excluded.set_at` } });
      if (drop.length) await tx.delete(ban_hang_stock_alloc).where(and(eq(ban_hang_stock_alloc.account_id, accountId), eq(ban_hang_stock_alloc.sku, ch.sku), inArray(ban_hang_stock_alloc.channel, drop)));
    }
    await tx.update(ban_hang_alloc_runs).set({ undone_at: now }).where(eq(ban_hang_alloc_runs.id, latest.id));
  });
  return { undone: latest.id, skus: latest.changes.length };
}

/** Số cần đặt trên một sàn cho từng SKU (= số còn lại theo hạn mức hiện tại), để xuất file cập nhật hàng loạt. */
export function channelStock(plan: AllocPlan, channel: AllocChannel) {
  return plan.items
    .map((i) => ({ sku: i.sku, name: i.name, c: i.channels.find((x) => x.channel === channel) }))
    .filter((x): x is { sku: string; name: string; c: NonNullable<typeof x.c> } => Boolean(x.c) && x.c!.current != null)
    .map((x) => ({ sku: x.sku, name: x.name, qty: x.c.current! }));
}
