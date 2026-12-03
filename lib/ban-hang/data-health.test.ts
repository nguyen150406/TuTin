import { describe, expect, it } from "vitest";
import { inventoryForecast, overview, pickAsOf, type Line, type ShopData } from "./analytics";
import { dataHealth } from "./data-health";

const DAY = 86_400_000;
const today = new Date("2026-12-03T10:00:00+07:00");
const line = (sku: string, at: Date, quantity = 1): Line => ({ channel: "shopee", order_code: `${sku}-${at.getTime()}`, placed_at: at, status: "hoan_thanh", sku, product_name: sku, quantity, gross_vnd: 100_000 * quantity, commission_vnd: null, payment_fee_vnd: null, service_fee_vnd: null, shipping_fee_vnd: null });

describe("mốc tính khi file đơn hàng đã cũ", () => {
  it("đơn mới nhất hôm qua / hôm kia → vẫn tính theo hôm nay", () => {
    expect(pickAsOf(new Date(today.getTime() - DAY), today).anchored).toBe(false);
    expect(pickAsOf(new Date("2026-12-01T08:00:00+07:00"), today).anchored).toBe(false);
    expect(pickAsOf(null, today)).toMatchObject({ anchored: false, now: today });
  });
  it("đơn mới nhất cách ≥ 3 ngày → mốc = cuối ngày (giờ VN) của đơn đó", () => {
    const r = pickAsOf(new Date("2026-09-15T14:30:00+07:00"), today);
    expect(r.anchored).toBe(true);
    expect(r.now.toISOString()).toBe(new Date(new Date("2026-09-16T00:00:00+07:00").getTime() - 1).toISOString());
  });
  it("file cũ: tính theo mốc thì vẫn ra tốc độ bán và kỳ 30 ngày có doanh thu", () => {
    const last = new Date("2026-09-15T12:00:00+07:00");
    const lines = Array.from({ length: 28 }, (_, i) => line("A", new Date(last.getTime() - i * DAY), 2));
    const base = { lines, products: [{ sku: "A", name: "A", category: null, cost_vnd: 50_000, price_vnd: 100_000, stock: 10 }], fees: {} };
    const stale = inventoryForecast({ ...base, now: today });
    expect(stale.items[0].velocity_per_day).toBe(0);
    const d: ShopData = { ...base, now: pickAsOf(last, today).now };
    expect(inventoryForecast(d).items[0].velocity_per_day).toBe(2);
    expect(inventoryForecast(d).items[0].status).toBe("sap_het");
    expect(overview(d, 30).current.revenue_vnd).toBe(28 * 200_000);
  });
});

describe("chưa có số tồn kho", () => {
  it("không đoán là hết hàng, không đề xuất số nhập", () => {
    const d: ShopData = { now: today, fees: {}, lines: [line("B", new Date(today.getTime() - DAY), 3)], products: [{ sku: "B", name: "B", category: null, cost_vnd: 10_000, price_vnd: 100_000, stock: null }] };
    const i = inventoryForecast(d).items[0];
    expect(i.status).toBe("chua_co_ton");
    expect(i.stock_known).toBe(false);
    expect(i.reorder_qty).toBe(0);
    expect(i.days_of_cover).toBeNull();
  });
});

describe("dữ liệu còn thiếu", () => {
  const d: ShopData = {
    now: today,
    fees: {},
    lines: [line("A", new Date(today.getTime() - DAY), 5), line("B", new Date(today.getTime() - 2 * DAY), 1)],
    products: [
      { sku: "A", name: "Bình A", category: null, cost_vnd: null, price_vnd: 100_000, stock: null },
      { sku: "B", name: "Chén B", category: null, cost_vnd: 20_000, price_vnd: 100_000, stock: null },
      { sku: "C", name: "Đĩa C (không bán)", category: null, cost_vnd: null, price_vnd: 50_000, stock: null },
    ],
  };
  const h = dataHealth(d, { imports: { don_hang: 1 }, costs: [], suppliers: 0, quotes: 0, today });
  it("chỉ liệt kê sản phẩm đang bán, bán nhiều xếp trước", () => {
    expect(h.missing_stock.map((p) => p.sku)).toEqual(["A", "B"]);
    expect(h.missing_cost.map((p) => p.sku)).toEqual(["A"]);
    expect(h.missing_stock[0].units).toBe(5);
  });
  it("sàn có doanh thu mà phí = 0 → thiếu phí; chưa khai chi phí, chưa có nhà cung cấp", () => {
    expect(h.fees_missing.map((f) => f.channel)).toEqual(["shopee"]);
    expect(h.costs_recent).toBe(0);
    expect(h.suppliers).toBe(0);
    expect(h.imports).toEqual({ don_hang: 1, quyet_toan: 0, san_pham: 0 });
  });
  it("chưa có đơn nào → xét mọi sản phẩm", () => {
    const only = dataHealth({ ...d, lines: [] }, { imports: { san_pham: 1 }, costs: [], suppliers: 0, quotes: 0, today });
    expect(only.has_orders).toBe(false);
    expect(only.missing_stock).toHaveLength(3);
  });
  it("mốc đã lùi → báo số ngày đơn mới nhất cách hôm nay", () => {
    const latest = new Date("2026-11-20T09:00:00+07:00");
    const s = dataHealth({ ...d, now: pickAsOf(latest, today).now, as_of: { anchored: true, latest_order_at: latest } }, { imports: {}, costs: [], suppliers: 1, quotes: 0, today });
    expect(s.as_of).toMatchObject({ anchored: true, days_behind: 13 });
  });
});
