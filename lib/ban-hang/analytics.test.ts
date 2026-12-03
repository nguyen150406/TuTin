import { describe, expect, it } from "vitest";
import { channelFees, inventoryForecast, overview, productPerformance, revenueDiagnosis, type ShopData } from "./analytics";
import type { Channel, OrderStatus } from "./channels";
import { DEMO_FEES, DEMO_PRODUCTS, generateDemoOrders } from "./demo";

const now = new Date("2026-12-03T10:00:00+07:00");
const data: ShopData = {
  now,
  fees: DEMO_FEES,
  products: DEMO_PRODUCTS.map((p) => ({ sku: p.sku, name: p.name, category: p.category, cost_vnd: p.cost, price_vnd: p.price, stock: p.stock })),
  lines: generateDemoOrders(now).map((l) => ({
    channel: l.channel as Channel,
    order_code: l.order_code,
    placed_at: l.placed_at as Date,
    status: l.status as OrderStatus,
    sku: l.sku!,
    product_name: l.product_name!,
    quantity: l.quantity!,
    gross_vnd: Number(l.gross_vnd),
    commission_vnd: l.commission_vnd ?? null,
    payment_fee_vnd: l.payment_fee_vnd ?? null,
    service_fee_vnd: l.service_fee_vnd ?? null,
    shipping_fee_vnd: l.shipping_fee_vnd ?? null,
  })),
};

describe("tổng quan nhiều sàn", () => {
  const o = overview(data, 30);
  it("tổng = cộng các sàn, chuỗi ngày đủ 30 ngày", () => {
    expect(o.channels.map((c) => c.channel).sort()).toEqual(["lazada", "shopee", "tiki", "tiktok"]);
    expect(o.channels.reduce((s, c) => s + c.revenue_vnd, 0)).toBe(o.current.revenue_vnd);
    expect(o.channels.reduce((s, c) => s + c.orders, 0)).toBe(o.current.orders);
    expect(o.daily).toHaveLength(30);
    expect(o.daily.reduce((s, d) => s + d.total, 0)).toBe(o.current.revenue_vnd);
    expect(o.current.net_vnd).toBe(o.current.revenue_vnd - o.current.fees_vnd);
    expect(o.current.profit_vnd).not.toBeNull();
  });
  it("chuỗi xu hướng: cộng các ngày = số của kỳ này / kỳ trước, cả gộp lẫn từng sàn", () => {
    const sum = (f: (t: (typeof o.trend)[number]) => number) => o.trend.reduce((s, t) => s + f(t), 0);
    expect(o.trend).toHaveLength(30);
    expect(sum((t) => t.all.revenue)).toBe(o.current.revenue_vnd);
    expect(sum((t) => t.all.orders)).toBe(o.current.orders);
    expect(sum((t) => t.all.net)).toBe(o.current.net_vnd);
    expect(sum((t) => t.prev_all.revenue)).toBe(o.previous.revenue_vnd);
    const shopee = o.channels.find((c) => c.channel === "shopee")!;
    expect(sum((t) => t.ch.shopee?.revenue ?? 0)).toBe(shopee.revenue_vnd);
    expect(sum((t) => t.prev_ch.shopee?.revenue ?? 0)).toBe(shopee.prev_revenue_vnd);
    expect(o.trend[0].prev_date < o.trend[0].date).toBe(true);
  });
  it("Shopee lớn nhất, TikTok tăng so với kỳ trước", () => {
    expect(o.channels[0].channel).toBe("shopee");
    expect(o.channels.find((c) => c.channel === "tiktok")!.revenue_change_pct!).toBeGreaterThan(10);
  });
});

describe("sản phẩm", () => {
  it("tai nghe có tỉ lệ trả hàng cao nhất, quạt mini tăng mạnh nhất", () => {
    const byReturn = productPerformance(data, { days: 30, sort: "return_rate" });
    expect(byReturn.items[0].sku).toBe("MC-TWS5");
    const tt = productPerformance(data, { days: 60, channel: "tiktok", sort: "growth" });
    expect(tt.items[0].sku).toBe("MC-QMINI");
  });
});

describe("dự báo nhập hàng", () => {
  const f = inventoryForecast(data, { horizonDays: 30, leadTimeDays: 7 });
  const get = (sku: string) => f.items.find((i) => i.sku === sku)!;
  it("sạc dự phòng hết hàng, quạt mini sắp hết và bán chủ yếu ở TikTok, đèn ngủ tồn nhiều", () => {
    expect(get("MC-SDP20K").status).toBe("het_hang");
    expect(["sap_het", "het_hang"]).toContain(get("MC-QMINI").status);
    expect(get("MC-QMINI").main_channel?.channel).toBe("tiktok");
    expect(get("MC-QMINI").reorder_qty).toBeGreaterThan(100);
    expect(get("MC-DNCB").status).toBe("ton_nhieu");
    expect(f.items[0].status).toBe("het_hang"); // sắp xếp: gấp nhất lên đầu
  });
  it("số cần nhập theo đúng công thức", () => {
    const i = get("MC-NCKD6L");
    expect(i.reorder_qty).toBe(Math.max(0, Math.ceil(i.velocity_per_day * (30 + 7 + 5) - i.stock)));
  });
});

describe("phí sàn và chẩn đoán doanh thu", () => {
  it("tỉ lệ phí theo biểu phí mẫu của từng sàn", () => {
    const fees = channelFees(data, 30).channels;
    const tiki = fees.find((c) => c.channel === "tiki")!;
    expect(tiki.fee_rate_pct!).toBeCloseTo(12.5, 0); // 10% + 2,5%
    expect(fees.find((c) => c.channel === "shopee")!.fee_rate_pct!).toBeGreaterThan(14); // 8% + 4% + 3% (tối đa 50.000đ)
  });
  it("tổng đóng góp các sàn = chênh lệch doanh thu; bàn phím Shopee nằm trong nhóm giảm", () => {
    const r = revenueDiagnosis(data, 30);
    expect(r.channels.reduce((s, c) => s + c.delta_vnd, 0)).toBe(r.delta_vnd);
    expect(r.high_returns[0].sku).toBe("MC-TWS5");
    expect(r.biggest_gains[0].sku).toBe("MC-QMINI");
  });
  it("thiếu phí trong file → ước tính theo biểu phí", () => {
    const noFee = { ...data, lines: data.lines.map((l) => ({ ...l, commission_vnd: null, payment_fee_vnd: null, service_fee_vnd: null })) };
    const a = overview(noFee, 30);
    expect(a.current.fees_estimated).toBe(true);
    expect(Math.abs(a.current.fees_vnd - overview(data, 30).current.fees_vnd)).toBeLessThan(a.current.revenue_vnd * 0.01);
  });
});
