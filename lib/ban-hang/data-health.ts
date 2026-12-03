import { count, eq } from "drizzle-orm";
import type { Db } from "@/lib/db";
import { ban_hang_imports, ban_hang_supplier_quotes, ban_hang_suppliers } from "@/lib/db/schema";
import { overview, vnDayStart, type ShopData } from "./analytics";
import { CHANNELS, type Channel } from "./channels";
import { loadInsightData } from "./insights";

// "Dữ liệu còn thiếu gì": shop mẫu có đủ mọi thứ vì được tạo sẵn, shop thật thì chỉ có những gì đã nhập. Trang này liệt kê
// phần còn thiếu khiến số liệu chưa đúng / chưa đủ (tồn kho, giá vốn, phí sàn, chi phí, nhà cung cấp) và mốc ngày đang tính.

const DAY = 86_400_000;

export type GapProduct = { sku: string; name: string; category: string | null; cost_vnd: number | null; price_vnd: number | null; stock: number | null; units: number };

export type DataHealth = {
  has_orders: boolean;
  products: number;
  imports: { don_hang: number; quyet_toan: number; san_pham: number };
  /** Đơn mới nhất + có đang tính lùi từ ngày đó không (file cũ). `days_behind` = số ngày đơn mới nhất cách hôm nay. */
  as_of: { anchored: boolean; latest_order_at: string | null; days_behind: number | null };
  /** Sản phẩm đang bán (trong 56 ngày tới mốc tính) mà chưa có số tồn / giá vốn – bán nhiều xếp trước. */
  missing_stock: GapProduct[];
  missing_cost: GapProduct[];
  /** Sàn có doanh thu 30 ngày nhưng phí = 0: file không có cột phí và chưa khai biểu phí. */
  fees_missing: { channel: Channel; name: string; revenue_vnd: number }[];
  /** Số dòng chi phí (quảng cáo, vận hành…) có kỳ chạm 30 ngày tính tới mốc. */
  costs_recent: number;
  suppliers: number;
  quotes: number;
};

export function dataHealth(
  d: ShopData,
  extra: { imports: Record<string, number>; costs: { from: Date; to: Date }[]; suppliers: number; quotes: number; today?: Date },
): DataHealth {
  const today = extra.today ?? new Date();
  const end = d.now.getTime() + 1;
  const units = new Map<string, number>();
  for (const l of d.lines) if ((l.status === "hoan_thanh" || l.status === "dang_xu_ly") && end - l.placed_at.getTime() <= 56 * DAY) units.set(l.sku, (units.get(l.sku) ?? 0) + l.quantity);
  // Chưa có đơn nào trong cửa sổ → xét mọi sản phẩm (shop mới chỉ nhập danh sách sản phẩm).
  const pool = d.products.filter((p) => units.size === 0 || units.has(p.sku)).map((p) => ({ ...p, units: units.get(p.sku) ?? 0 }));
  const byUnits = (a: GapProduct, b: GapProduct) => b.units - a.units || a.name.localeCompare(b.name, "vi");
  const o = overview(d, 30);
  const start = vnDayStart(d.now.getTime()) - 29 * DAY;
  const latest = d.as_of?.latest_order_at ?? (d.lines.length ? new Date(Math.max(...d.lines.map((l) => l.placed_at.getTime()))) : null);
  return {
    has_orders: latest != null,
    products: d.products.length,
    imports: { don_hang: extra.imports.don_hang ?? 0, quyet_toan: extra.imports.quyet_toan ?? 0, san_pham: extra.imports.san_pham ?? 0 },
    as_of: {
      anchored: Boolean(d.as_of?.anchored),
      latest_order_at: latest ? latest.toISOString() : null,
      days_behind: latest ? Math.max(0, Math.round((vnDayStart(today.getTime()) - vnDayStart(latest.getTime())) / DAY)) : null,
    },
    missing_stock: pool.filter((p) => p.stock == null).sort(byUnits),
    missing_cost: pool.filter((p) => p.cost_vnd == null).sort(byUnits),
    fees_missing: o.channels.filter((c) => CHANNELS[c.channel].marketplace && c.revenue_vnd > 0 && c.fees_vnd === 0).map((c) => ({ channel: c.channel, name: c.name, revenue_vnd: c.revenue_vnd })),
    costs_recent: extra.costs.filter((c) => c.to.getTime() >= start && c.from.getTime() <= end).length,
    suppliers: extra.suppliers,
    quotes: extra.quotes,
  };
}

export async function loadDataHealth(db: Db, accountId: string) {
  const [{ data, costs }, imports, [sup], [quo]] = await Promise.all([
    loadInsightData(db, accountId, { days: 70 }),
    db.select({ kind: ban_hang_imports.kind, n: count() }).from(ban_hang_imports).where(eq(ban_hang_imports.account_id, accountId)).groupBy(ban_hang_imports.kind),
    db.select({ n: count() }).from(ban_hang_suppliers).where(eq(ban_hang_suppliers.account_id, accountId)),
    db.select({ n: count() }).from(ban_hang_supplier_quotes).where(eq(ban_hang_supplier_quotes.account_id, accountId)),
  ]);
  return dataHealth(data, { imports: Object.fromEntries(imports.map((r) => [r.kind, Number(r.n)])), costs, suppliers: Number(sup?.n ?? 0), quotes: Number(quo?.n ?? 0) });
}
