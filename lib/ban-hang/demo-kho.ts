import type { Db } from "@/lib/db";
import { ban_hang_stock_alloc } from "@/lib/db/schema";
import { ALLOC_DEFAULTS, isAllocChannel, type AllocChannel } from "./allocation";
import { loadShopData } from "./analytics";

// Hạn mức mẫu cho shop dùng thử: 12 ngày trước người bán CHIA ĐỀU tồn kho cho các sàn (cách nhiều shop vẫn làm).
// Các sàn bán nhanh chậm khác nhau nên giờ đã lệch: sàn bán chạy sắp hết hạn mức, sàn bán chậm còn nhiều → trợ lý có
// việc để làm ngay khi mở tab. Số còn lại hôm nay trên mỗi sàn = phần chia đều (qty = phần chia đều + số đã bán từ đó).

const DAY = 86_400_000;

export async function seedDemoAllocations(db: Db, accountId: string, now = new Date()) {
  const setAt = new Date(now.getTime() - 12 * DAY);
  const d = await loadShopData(db, accountId, { days: 70, now });
  const sold = new Map<string, number>();
  const chans = new Map<string, Set<AllocChannel>>();
  for (const l of d.lines) {
    if (!isAllocChannel(l.channel) || (l.status !== "hoan_thanh" && l.status !== "dang_xu_ly")) continue;
    if (now.getTime() - l.placed_at.getTime() <= 56 * DAY) (chans.get(l.sku) ?? chans.set(l.sku, new Set()).get(l.sku)!).add(l.channel);
    if (l.placed_at >= setAt) sold.set(`${l.sku}|${l.channel}`, (sold.get(`${l.sku}|${l.channel}`) ?? 0) + l.quantity);
  }
  const rows: (typeof ban_hang_stock_alloc.$inferInsert)[] = [];
  for (const p of d.products) {
    const list = [...(chans.get(p.sku) ?? [])];
    if (!list.length || p.stock == null || p.stock <= 0) continue;
    const pool = p.stock - Math.ceil((p.stock * ALLOC_DEFAULTS.reserve_pct) / 100);
    list.forEach((c, i) => {
      const share = Math.floor(pool / list.length) + (i < pool % list.length ? 1 : 0);
      rows.push({ account_id: accountId, sku: p.sku, channel: c, qty: share + (sold.get(`${p.sku}|${c}`) ?? 0), set_at: setAt });
    });
  }
  for (let k = 0; k < rows.length; k += 300) await db.insert(ban_hang_stock_alloc).values(rows.slice(k, k + 300)).onConflictDoNothing();
  return { rows: rows.length };
}
