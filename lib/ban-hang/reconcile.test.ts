import { describe, expect, it } from "vitest";
import type { ShopData } from "./analytics";
import type { Channel, OrderStatus } from "./channels";
import { DEMO_FEES, DEMO_PRODUCTS, generateDemoOrders, generateDemoPayouts } from "./demo";
import { defaultPeriod, effectiveSchedule, reconcile, templateExplain, type Payout } from "./reconcile";

const now = new Date("2026-12-03T10:00:00+07:00");
const raw = generateDemoOrders(now);
const data: ShopData = {
  now,
  fees: DEMO_FEES,
  products: DEMO_PRODUCTS.map((p) => ({ sku: p.sku, name: p.name, category: p.category, cost_vnd: p.cost, price_vnd: p.price, stock: p.stock })),
  lines: raw.map((l) => ({ ...l, channel: l.channel as Channel, status: l.status as OrderStatus, placed_at: l.placed_at as Date, sku: l.sku!, product_name: l.product_name!, quantity: l.quantity!, gross_vnd: Number(l.gross_vnd), commission_vnd: l.commission_vnd ?? null, payment_fee_vnd: l.payment_fee_vnd ?? null, service_fee_vnd: l.service_fee_vnd ?? null, shipping_fee_vnd: l.shipping_fee_vnd ?? null })),
};
const gen = generateDemoPayouts(raw, now);
const payouts: Payout[] = (Object.keys(gen) as (keyof typeof gen)[]).flatMap((ch) =>
  gen[ch].map((p, i) => ({ channel: ch, import_id: `imp-${ch}`, line_no: i + 2, order_code: p.order_code, paid_at: p.paid_at as Date, status_text: p.status_text ?? "", gross_vnd: Number(p.gross_vnd), commission_vnd: Number(p.commission_vnd), payment_fee_vnd: Number(p.payment_fee_vnd), service_fee_vnd: Number(p.service_fee_vnd), shipping_fee_vnd: Number(p.shipping_fee_vnd), adjustment_vnd: Number(p.adjustment_vnd), net_vnd: Number(p.net_vnd) })),
);

describe("đối soát nhiều sàn", () => {
  const r = reconcile(data, payouts, defaultPeriod(now));
  const types = (ch: string) => r.issues.filter((i) => i.channel === ch).map((i) => i.type);
  const count = (ch: string, t: string) => types(ch).filter((x) => x === t).length;

  it("bắt đủ các khoản sai cài sẵn, không báo nhầm", () => {
    expect(count("shopee", "MISSING_PAYOUT")).toBe(3);
    expect(count("shopee", "COMMISSION_OVERCHARGE")).toBe(2);
    expect(count("shopee", "DUPLICATE")).toBe(1);
    expect(count("shopee", "SHIPPING_FEE_WRONG")).toBe(1);
    expect(count("tiktok", "REFUND_FEE")).toBe(2);
    expect(count("tiktok", "NET_MATH")).toBe(1);
    expect(count("lazada", "GROSS_MISMATCH")).toBe(1);
    expect(count("lazada", "PAYMENT_FEE_OVERCHARGE")).toBe(2);
    expect(count("tiki", "MISSING_PAYOUT")).toBe(1);
    expect(r.issues.filter((i) => i.type === "NOT_IN_LEDGER")).toHaveLength(0);
    // Đơn bị trừ voucher vào tiền hàng nhưng hoa hồng vẫn tính trên giá gốc → thu dư hoa hồng thật (7% × 50.000đ).
    expect(r.issues.filter((i) => i.channel === "lazada" && i.type === "COMMISSION_OVERCHARGE").map((i) => i.amount_vnd)).toEqual([3500]);
    expect(r.issues).toHaveLength(15);
    expect(r.issues.find((i) => i.type === "NET_MATH")!.amount_vnd).toBe(20000);
  });

  it("tổng cần đòi = cộng các sàn; giải thích có mã đơn; thư khiếu nại cho từng sàn còn nợ", () => {
    expect(r.total.owed_vnd).toBe(r.channels.reduce((s, c) => s + c.owed_vnd, 0));
    for (const i of r.issues) expect(i.explanation).toContain(i.order_code);
    const t = templateExplain(r, "Shop mẫu");
    expect(t.disputes.map((d) => d.channel).sort()).toEqual(["lazada", "shopee", "tiki", "tiktok"]);
    expect(t.disputes[0].body).toMatch(/Tổng đề nghị hoàn/);
  });

  it("chưa khai biểu phí → suy mức phổ biến từ file, vẫn bắt được hoa hồng thu dư", () => {
    const eff = effectiveSchedule(undefined, payouts.filter((p) => p.channel === "shopee"));
    expect(eff.source).toBe("suy_tu_file");
    expect(eff.schedule.commission_pct).toBeCloseTo(0.08, 3);
    const r2 = reconcile({ ...data, fees: {} }, payouts, defaultPeriod(now));
    expect(r2.issues.filter((i) => i.channel === "shopee" && i.type === "COMMISSION_OVERCHARGE")).toHaveLength(2);
    expect(r2.channels.find((c) => c.channel === "shopee")!.schedule_source).toBe("suy_tu_file");
  });
});

describe("đối soát theo mốc đổi phí", () => {
  // TikTok Shop tăng hoa hồng 6% → 8% từ 01/11/2026 và người bán đã khai mốc này: đơn đặt sau mốc bị thu 8% là ĐÚNG phí,
  // không được báo "thu dư" (trước đây đối soát chỉ dùng một mức phí gốc cho mọi đơn → báo sai, soạn thư khiếu nại sai).
  const change = new Date("2026-11-01T00:00:00+07:00");
  const placed = new Map(data.lines.filter((l) => l.channel === "tiktok").map((l) => [l.order_code, l.placed_at]));
  const after = (p: Payout) => p.channel === "tiktok" && (placed.get(p.order_code)?.getTime() ?? 0) >= change.getTime() && p.gross_vnd > 0 && p.commission_vnd > 0;
  const payouts2 = payouts.map((p) => {
    if (!after(p)) return p;
    const commission = Math.round(p.gross_vnd * 0.08);
    return { ...p, commission_vnd: commission, net_vnd: p.net_vnd - (commission - p.commission_vnd) };
  });
  const data2: ShopData = { ...data, feeHistory: { tiktok: [{ ...DEMO_FEES.tiktok, effective_from: new Date(0) }, { ...DEMO_FEES.tiktok, commission_pct: 0.08, effective_from: change }] } };

  it("đơn sau mốc thu đúng phí mới → không báo thu dư hoa hồng; lỗi khác vẫn bắt được", () => {
    expect(payouts2.filter(after).length).toBeGreaterThan(5);
    const r = reconcile(data2, payouts2, defaultPeriod(now));
    const tk = r.issues.filter((i) => i.channel === "tiktok").map((i) => i.type);
    expect(tk.filter((t) => t === "COMMISSION_OVERCHARGE")).toHaveLength(0);
    expect(tk.filter((t) => t === "REFUND_FEE")).toHaveLength(2);
  });

  it("đơn sau mốc bị thu cao hơn cả mức mới thì vẫn báo thu dư", () => {
    const first = payouts2.find(after)!.order_code;
    const over = payouts2.map((p) => (p.channel === "tiktok" && p.order_code === first ? { ...p, commission_vnd: Math.round(p.gross_vnd * 0.12) } : p));
    const r = reconcile(data2, over, defaultPeriod(now));
    expect(r.issues.filter((i) => i.channel === "tiktok" && i.type === "COMMISSION_OVERCHARGE").map((i) => i.order_code)).toEqual([first]);
  });
});
