import { describe, expect, it } from "vitest";
import { buildAlerts } from "./alerts";
import { inventoryForecast, overview, type Line, type ShopData } from "./analytics";
import type { Channel, FeeSchedule, OrderStatus } from "./channels";
import { allocate, costsInPeriod, trueProfit, type Cost } from "./costs";
import { DEMO_FEES, DEMO_PRODUCTS, generateDemoOrders } from "./demo";
import { feeChanges, lineFeesAt, scheduleAt, toHistory, type FeeHistory } from "./fee-versions";
import { MOMO_VAY_NHANH, restockFunding } from "./funding";
import { taxEstimate } from "./tax";

const now = new Date("2026-12-03T10:00:00+07:00");
const DAY = 86_400_000;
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
const noFileFees = { ...data, lines: data.lines.map((l) => ({ ...l, commission_vnd: null, payment_fee_vnd: null, service_fee_vnd: null, shipping_fee_vnd: null })) };
const sched = (commission: number, payment = 0.05): FeeSchedule => ({ commission_pct: commission, payment_pct: payment, payment_fixed_vnd: 0, service_pct: 0, service_cap_vnd: 0, seller_pays_shipping: false });
const line = (over: Partial<Line>): Line => ({ channel: "shopee", order_code: "X", placed_at: now, status: "hoan_thanh", sku: "A", product_name: "A", quantity: 1, gross_vnd: 100_000, commission_vnd: null, payment_fee_vnd: null, service_fee_vnd: null, shipping_fee_vnd: null, ...over });

describe("biểu phí có ngày hiệu lực", () => {
  const h: FeeHistory = toHistory([
    { channel: "tiktok", effective_from: new Date("2026-12-07T00:00:00+07:00"), ...sched(0.1) },
    { channel: "tiktok", effective_from: new Date("2026-01-01T00:00:00+07:00"), ...sched(0.06) },
  ]);
  it("chọn đúng bản theo ngày đặt; đơn trước mọi mốc dùng bản sớm nhất", () => {
    expect(h.tiktok!.map((v) => v.commission_pct)).toEqual([0.06, 0.1]);
    expect(scheduleAt(h.tiktok, new Date("2026-12-06T23:00:00+07:00"))!.commission_pct).toBe(0.06);
    expect(scheduleAt(h.tiktok, new Date("2026-12-07T08:00:00+07:00"))!.commission_pct).toBe(0.1);
    expect(scheduleAt(h.tiktok, new Date("2025-05-01T00:00:00+07:00"))!.commission_pct).toBe(0.06);
    expect(scheduleAt(undefined, now)).toBeNull();
  });
  it("file có cột phí thì lấy phí trong file, không ước tính", () => {
    const f = lineFeesAt(line({ channel: "tiktok", commission_vnd: 7_000, payment_fee_vnd: 1_000 }), h);
    expect(f).toMatchObject({ total: 8_000, estimated: false });
    const before = lineFeesAt(line({ channel: "tiktok", placed_at: new Date("2026-12-01T10:00:00+07:00") }), h);
    const after = lineFeesAt(line({ channel: "tiktok", placed_at: new Date("2026-12-08T10:00:00+07:00") }), h);
    expect(before).toMatchObject({ total: 11_000, estimated: true });
    expect(after).toMatchObject({ total: 15_000, estimated: true });
  });
  it("tổng quan: đơn trước mốc tính phí cũ, đơn sau mốc tính phí mới", () => {
    const cut = new Date(now.getTime() - 10 * DAY);
    const hist = toHistory([
      { channel: "tiktok", effective_from: new Date(0), ...DEMO_FEES.tiktok },
      { channel: "tiktok", effective_from: cut, ...DEMO_FEES.tiktok, commission_pct: 0.2 },
    ]);
    const base = overview(noFileFees, 30).channels.find((c) => c.channel === "tiktok")!;
    const withHist = overview({ ...noFileFees, feeHistory: hist }, 30).channels.find((c) => c.channel === "tiktok")!;
    const after = noFileFees.lines.filter((l) => l.channel === "tiktok" && ["hoan_thanh", "dang_xu_ly"].includes(l.status) && l.placed_at >= cut && l.placed_at < new Date(Date.parse("2026-12-04T00:00:00+07:00")));
    const extra = after.reduce((s, l) => s + Math.round(l.gross_vnd * 0.2) - Math.round(l.gross_vnd * 0.06), 0);
    expect(withHist.fees_vnd - base.fees_vnd).toBe(extra);
    expect(extra).toBeGreaterThan(0);
  });
  it("báo mốc đổi phí trong ±14 ngày, bỏ mốc gốc", () => {
    const c = feeChanges(h, now, 14);
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ channel: "tiktok", upcoming: true, days: 4 });
    expect(feeChanges(h, new Date("2026-12-30T00:00:00+07:00"), 14)).toHaveLength(0);
  });
});

describe("chi phí và lãi thật", () => {
  const end = Date.parse("2026-12-04T00:00:00+07:00");
  it("chia đều theo ngày: khoản 30 ngày, kỳ trùng 15 ngày → một nửa", () => {
    const c: Cost = { channel: "tiktok", kind: "quang_cao", from: new Date("2026-11-01T00:00:00+07:00"), to: new Date("2026-11-30T00:00:00+07:00"), amount_vnd: 3_000_000 };
    expect(allocate(c, Date.parse("2026-11-16T00:00:00+07:00"), end)).toBe(1_500_000);
    expect(allocate(c, Date.parse("2026-12-01T00:00:00+07:00"), end)).toBe(0);
    expect(costsInPeriod([c, { ...c, channel: null, kind: "van_hanh" }], 0, end)).toMatchObject({ total: 6_000_000, byKind: { quang_cao: 3_000_000, van_hanh: 3_000_000 }, byChannel: { tiktok: 3_000_000, chung: 3_000_000 } });
  });
  it("lãi thật = lãi sau phí và giá vốn − chi phí; cộng các sàn = tổng", () => {
    const costs: Cost[] = [
      { channel: "tiktok", kind: "quang_cao", from: new Date(now.getTime() - 29 * DAY), to: now, amount_vnd: 6_000_000 },
      { channel: null, kind: "van_hanh", from: new Date(now.getTime() - 29 * DAY), to: now, amount_vnd: 9_000_000 },
    ];
    const tp = trueProfit(data, costs, 30);
    const o = overview(data, 30);
    expect(tp.gross_profit_vnd).toBe(o.current.profit_vnd);
    expect(tp.costs_vnd).toBe(15_000_000);
    expect(tp.true_profit_vnd).toBe(o.current.profit_vnd! - 15_000_000);
    expect(Math.abs(tp.channels.reduce((s, c) => s + c.true_profit_vnd, 0) - tp.true_profit_vnd)).toBeLessThanOrEqual(tp.channels.length);
    expect(tp.channels.find((c) => c.channel === "tiktok")!.own_costs_vnd).toBe(6_000_000);
    expect(tp.steps.at(-1)!.vnd).toBe(tp.true_profit_vnd);
  });
  it("quảng cáo trên sàn chưa có đơn vẫn hiện (lỗ đúng bằng tiền quảng cáo)", () => {
    const tp = trueProfit(data, [{ channel: "momo", kind: "quang_cao", from: new Date(now.getTime() - 5 * DAY), to: now, amount_vnd: 1_000_000 }], 30);
    expect(tp.channels.find((c) => c.channel === "momo")).toMatchObject({ revenue_vnd: 0, true_profit_vnd: -1_000_000 });
  });
});

describe("ước tính thuế", () => {
  const mk = (ch: Channel, iso: string, gross: number, status: OrderStatus = "hoan_thanh") => line({ channel: ch, placed_at: new Date(iso), gross_vnd: gross, status });
  it("cộng mọi kênh từ đầu năm, tách doanh thu ngoài sàn (QR MoMo), bỏ đơn hủy và năm trước", () => {
    const lines = [mk("shopee", "2026-02-10T10:00:00+07:00", 300_000_000), mk("momo", "2026-11-20T10:00:00+07:00", 100_000_000), mk("tiktok", "2026-11-25T10:00:00+07:00", 50_000_000, "huy"), mk("shopee", "2025-12-30T10:00:00+07:00", 999_000_000)];
    const t = taxEstimate(lines, now);
    expect(t.ytd_revenue_vnd).toBe(400_000_000);
    expect(t.off_platform_revenue_vnd).toBe(100_000_000);
    expect(t.marketplace_revenue_vnd).toBe(300_000_000);
    expect(t.quarters.reduce((s, q) => s + q.revenue_vnd, 0)).toBe(t.ytd_revenue_vnd);
    expect(t.quarters[0].revenue_vnd).toBe(300_000_000);
    expect(t.notes.some((n) => n.includes("QR MoMo"))).toBe(true);
  });
  it("vượt ngưỡng → có ước tính thuế; ngưỡng sửa được", () => {
    const lines = [mk("shopee", "2026-06-10T10:00:00+07:00", 1_200_000_000)];
    const t = taxEstimate(lines, now);
    expect(t.status).toBe("vuot_nguong");
    expect(t.estimate!.total_vnd).toBe(Math.round(t.estimate!.on_revenue_vnd * 0.015));
    expect(taxEstimate(lines, now, { threshold_vnd: 2_000_000_000 }).status).toBe("duoi_nguong");
  });
  it("dữ liệu demo 90 ngày: đánh dấu thiếu dữ liệu đầu năm và dự báo theo tốc độ gần đây", () => {
    const t = taxEstimate(data.lines, now);
    expect(t.partial_year).toBe(true);
    expect(t.projected_revenue_vnd).toBeGreaterThan(t.ytd_revenue_vnd);
  });
});

describe("vốn nhập hàng và Vay vốn nhanh", () => {
  const inv = inventoryForecast(data);
  it("chỉ xét sản phẩm cần nhập; lô có lãi được đánh giá, xếp theo lãi trên vốn", () => {
    const f = restockFunding(data, inv);
    expect(f.items.length).toBeGreaterThan(0);
    expect(f.items.every((i) => ["het_hang", "sap_het", "can_nhap"].includes(i.status))).toBe(true);
    const q = f.items.find((i) => i.sku === "MC-QMINI")!;
    expect(q.unit_profit_vnd!).toBeGreaterThan(0);
    expect(q.batch_profit_vnd).toBe(q.unit_profit_vnd! * q.reorder_qty);
    expect(f.cash_vnd).toBeNull();
    expect(f.plan.suggest_loan).toBe(false);
  });
  it("đủ vốn thì không gợi ý vay; thiếu vốn mà lô có lãi thì gợi ý, tối thiểu theo gói", () => {
    const need = restockFunding(data, inv).plan.need_vnd;
    expect(restockFunding(data, inv, { cash_vnd: need + 1 }).plan).toMatchObject({ shortfall_vnd: 0, suggest_loan: false });
    const short = restockFunding(data, inv, { cash_vnd: 0, rate_monthly_pct: 1.5 });
    expect(short.plan.shortfall_vnd).toBe(need);
    expect(short.plan.suggest_loan).toBe(true);
    expect(short.plan.borrow_vnd).toBeGreaterThanOrEqual(MOMO_VAY_NHANH.min_vnd);
    expect(short.plan.loan_profit_after_interest_vnd).toBeGreaterThan(0);
  });
  it("món bán lỗ sau phí → không nên nhập, không bao giờ gợi ý vay cho món đó", () => {
    const lossy = { ...data, products: data.products.map((p) => (p.sku === "MC-QMINI" ? { ...p, cost_vnd: 200_000 } : p)) };
    const f = restockFunding(lossy, inventoryForecast(lossy), { cash_vnd: 0 });
    const q = f.items.find((i) => i.sku === "MC-QMINI")!;
    expect(q.verdict).toBe("khong_nen_nhap");
    expect(f.plan.loan_funded).not.toContain("MC-QMINI");
  });
});

describe("cảnh báo chủ động", () => {
  it("dữ liệu demo: hết hàng sạc dự phòng (khẩn), tai nghe trả hàng nhiều", () => {
    const a = buildAlerts(data);
    expect(a.alerts.find((x) => x.id === "het:MC-SDP20K")?.level).toBe("khan");
    expect(a.alerts.some((x) => x.kind === "tra_hang_cao" && x.sku === "MC-TWS5")).toBe(true);
    expect(a.alerts[0].level).toBe("khan");
  });
  it("sản phẩm bán dưới giá vốn + phí → cảnh báo lỗ kèm giá hòa vốn", () => {
    const lossy = { ...data, products: data.products.map((p) => (p.sku === "MC-BGN750" ? { ...p, cost_vnd: 185_000 } : p)) };
    const lo = buildAlerts(lossy, { limit: 50 }).alerts.filter((x) => x.kind === "lo_theo_san" && x.sku === "MC-BGN750");
    expect(lo.length).toBeGreaterThan(0);
    expect(lo[0].action).toMatch(/hòa vốn/);
    expect(lo[0].impact_vnd!).toBeGreaterThan(0);
  });
  it("sàn sắp đổi phí → báo số tiền phí tăng mỗi tháng; sàn chưa có phí → báo lãi đang bị tính cao", () => {
    const h = toHistory([
      { channel: "tiktok", effective_from: new Date("2026-01-01T00:00:00+07:00"), ...DEMO_FEES.tiktok },
      { channel: "tiktok", effective_from: new Date("2026-12-07T00:00:00+07:00"), ...DEMO_FEES.tiktok, commission_pct: 0.09 },
    ]);
    const a = buildAlerts(data, { history: h, limit: 50 });
    const fee = a.alerts.find((x) => x.kind === "doi_phi")!;
    expect(fee.channel).toBe("tiktok");
    expect(fee.impact_vnd!).toBeGreaterThan(0);
    expect(fee.title).toMatch(/07\/12\/2026/);
    const rest = Object.fromEntries(Object.entries(DEMO_FEES).filter(([ch]) => ch !== "tiki"));
    const b = buildAlerts({ ...noFileFees, fees: rest }, { limit: 50 });
    expect(b.alerts.some((x) => x.id === "chua_phi:tiki")).toBe(true);
  });
  it("thuế: số tiền trên nhãn \"/tháng\" là thuế ước tính một tháng, không phải cả năm", () => {
    const tax = taxEstimate(data.lines, now);
    expect(tax.estimate).not.toBeNull();
    const a = buildAlerts(data, { tax, limit: 50 }).alerts.find((x) => x.kind === "thue")!;
    expect(a.impact_vnd).toBe(Math.round(tax.estimate!.total_vnd / 12));
    expect(a.detail).toContain(`${tax.estimate!.total_vnd.toLocaleString("vi-VN")}đ/năm`);
  });
  it("số thập phân trong cảnh báo viết kiểu Việt (3,69 món/ngày), không viết 3.69 dễ đọc nhầm thành 369", () => {
    const h = toHistory([
      { channel: "tiktok", effective_from: new Date("2026-01-01T00:00:00+07:00"), ...DEMO_FEES.tiktok },
      { channel: "tiktok", effective_from: new Date("2026-12-07T00:00:00+07:00"), ...DEMO_FEES.tiktok, commission_pct: 0.0875 },
    ]);
    const lossy = { ...data, products: data.products.map((p) => (p.sku === "MC-BGN750" ? { ...p, cost_vnd: 185_000 } : p)) };
    const a = buildAlerts(lossy, { history: h, tax: taxEstimate(data.lines, now), limit: 50 }).alerts;
    expect(a.length).toBeGreaterThan(5);
    const english = a.flatMap((x) => [x.title, x.detail, x.action]).filter((t) => /\d\.\d{1,2}(?!\d)/.test(t));
    expect(english).toEqual([]);
  });
  it("chi phí quảng cáo lớn → lãi thật âm là cảnh báo khẩn", () => {
    const costs: Cost[] = [{ channel: null, kind: "quang_cao", from: new Date(now.getTime() - 29 * DAY), to: now, amount_vnd: 2_000_000_000 }];
    expect(buildAlerts(data, { costs }).alerts.some((x) => x.id === "lai_that:tong" && x.level === "khan")).toBe(true);
  });
});
