import { and, asc, eq, gte, lt, max } from "drizzle-orm";
import type { Db } from "@/lib/db";
import { ban_hang_channel_fees, ban_hang_fee_versions, ban_hang_orders, ban_hang_products } from "@/lib/db/schema";
import { CHANNELS, isChannel, type Channel, type FeeSchedule, type OrderStatus } from "./channels";
import { lineFeesAt, toHistory, type FeeHistory } from "./fee-versions";

// Phân tích bán hàng nhiều sàn. MỌI con số do code tính từ dữ liệu của shop; agent AI chỉ gọi các hàm này rồi giải thích.
// Doanh thu = tiền hàng của dòng "hoàn thành" + "đang xử lý" (bỏ hủy / trả hàng). Phí lấy từ file nếu có,
// không có thì ước tính theo biểu phí người bán khai (đánh dấu `estimated`).

const DAY = 86_400_000;

export type Line = {
  channel: Channel;
  order_code: string;
  placed_at: Date;
  status: OrderStatus;
  sku: string;
  product_name: string;
  quantity: number;
  gross_vnd: number;
  commission_vnd: number | null;
  payment_fee_vnd: number | null;
  service_fee_vnd: number | null;
  shipping_fee_vnd: number | null;
};
export type Product = { sku: string; name: string; category: string | null; cost_vnd: number | null; price_vnd: number | null; stock: number | null };
/** `fees` = mức phí đang áp dụng của mỗi sàn; `feeHistory` (nếu có) = các mốc đổi phí theo ngày, ưu tiên hơn `fees`. */
/** `as_of.anchored` = đơn mới nhất đã cũ (file xuất từ lâu) → mọi kỳ "N ngày qua" tính lùi từ ngày đơn mới nhất, không từ hôm nay. */
export type AsOf = { anchored: boolean; latest_order_at: Date | null };
export type ShopData = { lines: Line[]; products: Product[]; fees: Partial<Record<Channel, FeeSchedule>>; feeHistory?: FeeHistory; now: Date; as_of?: AsOf };

export const vnDayKey = (d: Date) => new Date(d.getTime() + 7 * 3600_000).toISOString().slice(0, 10);
const counts = (s: OrderStatus) => s === "hoan_thanh" || s === "dang_xu_ly";
const round = (n: number, k = 1) => Math.round(n * 10 ** k) / 10 ** k;
const pct = (a: number, b: number) => (b ? round((a / b) * 100) : null);
const change = (cur: number, prev: number) => (prev ? round(((cur - prev) / prev) * 100) : cur ? null : 0);

/** Đơn mới nhất cũ hơn ngần này ngày (tính theo ngày lịch VN) thì lấy ngày đó làm mốc tính thay cho hôm nay. */
export const STALE_DAYS = 3;

/**
 * Mốc "hôm nay" để tính số liệu. Shop nhập file xuất từ lâu (đơn mới nhất cách đây ≥ STALE_DAYS ngày) mà tính theo hôm nay thì
 * các kỳ 14/28/30 ngày gần như trống → tốc độ bán 0, dự báo rỗng. Khi đó lấy cuối ngày của đơn mới nhất làm mốc.
 */
export function pickAsOf(latest: Date | null, today = new Date()): { now: Date } & AsOf {
  if (!latest || latest.getTime() >= vnDayStart(today.getTime()) - (STALE_DAYS - 1) * DAY) return { now: today, anchored: false, latest_order_at: latest };
  return { now: new Date(vnDayStart(latest.getTime()) + DAY - 1), anchored: true, latest_order_at: latest };
}

export async function resolveAsOf(db: Db, accountId: string, today = new Date()) {
  const [r] = await db
    .select({ latest: max(ban_hang_orders.placed_at) })
    .from(ban_hang_orders)
    .where(and(eq(ban_hang_orders.account_id, accountId), lt(ban_hang_orders.placed_at, new Date(today.getTime() + DAY))));
  return pickAsOf(r?.latest ? new Date(r.latest) : null, today);
}

/**
 * Đọc dữ liệu shop trong `days` ngày gần nhất (gấp đôi để có kỳ trước), kèm các mốc đổi phí: mọi thẻ (Tổng quan, Sản phẩm,
 * Trợ lý, Lãi thật) ước tính phí theo đúng mốc của ngày đặt. Mức phí gốc (ban_hang_channel_fees) áp dụng từ trước mọi mốc.
 * Không truyền `now` → mốc theo `resolveAsOf`.
 */
export async function loadShopData(db: Db, accountId: string, opts: { days?: number; now?: Date } = {}): Promise<ShopData> {
  const asOf = opts.now ? null : await resolveAsOf(db, accountId);
  const now = opts.now ?? asOf!.now;
  const from = new Date(now.getTime() - (opts.days ?? 180) * DAY);
  const [rows, products, feeRows, versions] = await Promise.all([
    db
      .select()
      .from(ban_hang_orders)
      .where(and(eq(ban_hang_orders.account_id, accountId), gte(ban_hang_orders.placed_at, from), lt(ban_hang_orders.placed_at, new Date(now.getTime() + DAY)))),
    db.select().from(ban_hang_products).where(eq(ban_hang_products.account_id, accountId)),
    db.select().from(ban_hang_channel_fees).where(eq(ban_hang_channel_fees.account_id, accountId)),
    db.select().from(ban_hang_fee_versions).where(eq(ban_hang_fee_versions.account_id, accountId)).orderBy(asc(ban_hang_fee_versions.effective_from)),
  ]);
  const fees: ShopData["fees"] = {};
  for (const f of feeRows) if (isChannel(f.channel)) fees[f.channel] = f;
  const base = (Object.entries(fees) as [Channel, FeeSchedule][]).map(([channel, f]) => ({ ...f, channel, effective_from: new Date(0) }));
  return {
    now,
    ...(asOf ? { as_of: { anchored: asOf.anchored, latest_order_at: asOf.latest_order_at } } : {}),
    fees,
    feeHistory: toHistory([...base, ...versions]),
    products: products.map((p) => ({ sku: p.sku, name: p.name, category: p.category, cost_vnd: p.cost_vnd, price_vnd: p.price_vnd, stock: p.stock })),
    lines: rows.filter((r) => isChannel(r.channel)).map((r) => ({ ...r, channel: r.channel as Channel, status: r.status as OrderStatus })),
  };
}

/** Phí của một dòng: lấy từ file; thiếu thì ước tính theo biểu phí đúng ngày đặt hàng (mốc phí), không có mốc thì theo mức phí hiện tại. */
export function lineFees(l: Line, fees: ShopData["fees"], history?: FeeHistory) {
  if (!counts(l.status)) return { total: 0, commission: 0, payment: 0, service: 0, shipping: 0, estimated: false };
  return lineFeesAt(l, history, fees[l.channel]);
}

type Agg = { revenue: number; orders: Set<string>; units: number; fees: number; commission: number; payment: number; service: number; shipping: number; cogs: number; cogsKnown: boolean; cancelled: number; returned: number; lines: number; estimatedFees: boolean };
const emptyAgg = (): Agg => ({ revenue: 0, orders: new Set(), units: 0, fees: 0, commission: 0, payment: 0, service: 0, shipping: 0, cogs: 0, cogsKnown: true, cancelled: 0, returned: 0, lines: 0, estimatedFees: false });

function add(a: Agg, l: Line, d: ShopData, cost: Map<string, number | null>) {
  a.lines++;
  if (l.status === "huy") a.cancelled++;
  if (l.status === "tra_hang") a.returned++;
  if (!counts(l.status)) return;
  const f = lineFees(l, d.fees, d.feeHistory);
  a.revenue += l.gross_vnd;
  a.orders.add(`${l.channel}|${l.order_code}`);
  a.units += l.quantity;
  a.fees += f.total;
  a.commission += f.commission;
  a.payment += f.payment;
  a.service += f.service;
  a.shipping += f.shipping;
  a.estimatedFees ||= f.estimated;
  const c = cost.get(l.sku);
  if (c == null) a.cogsKnown = false;
  else a.cogs += c * l.quantity;
}

function summarize(a: Agg) {
  const net = a.revenue - a.fees;
  return {
    revenue_vnd: a.revenue,
    orders: a.orders.size,
    units: a.units,
    avg_order_vnd: a.orders.size ? Math.round(a.revenue / a.orders.size) : 0,
    fees_vnd: a.fees,
    commission_vnd: a.commission,
    payment_fee_vnd: a.payment,
    service_fee_vnd: a.service,
    shipping_fee_vnd: a.shipping,
    fee_rate_pct: pct(a.fees, a.revenue),
    net_vnd: net,
    /** Lãi gộp = thực nhận − giá vốn (null nếu thiếu giá vốn của một số SKU). */
    profit_vnd: a.cogsKnown ? net - a.cogs : null,
    margin_pct: a.cogsKnown ? pct(net - a.cogs, a.revenue) : null,
    cancel_rate_pct: pct(a.cancelled, a.lines),
    return_rate_pct: pct(a.returned, a.lines),
    fees_estimated: a.estimatedFees,
  };
}

const inRange = (l: Line, from: number, to: number) => l.placed_at.getTime() >= from && l.placed_at.getTime() < to;
/** Đầu ngày (giờ VN) chứa thời điểm `t`. */
export const vnDayStart = (t: number) => {
  const d = new Date(t + 7 * 3600_000);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - 7 * 3600_000;
};
/** Kỳ = `days` ngày lịch gần nhất tính cả hôm nay (giờ VN); kỳ trước = `days` ngày liền trước. */
const periods = (now: Date, days: number) => {
  const end = vnDayStart(now.getTime()) + DAY;
  const start = end - days * DAY;
  return { cur: [start, end] as const, prev: [start - days * DAY, start] as const };
};
const costMap = (d: ShopData) => new Map(d.products.map((p) => [p.sku, p.cost_vnd]));

/** Tổng quan: kỳ này so với kỳ trước, theo sàn, chuỗi doanh thu theo ngày từng sàn. */
export function overview(d: ShopData, days = 30) {
  const { cur, prev } = periods(d.now, days);
  const cost = costMap(d);
  const total = { cur: emptyAgg(), prev: emptyAgg() };
  const byCh = new Map<Channel, { cur: Agg; prev: Agg }>();
  const series = new Map<string, Partial<Record<Channel, number>>>();
  for (let t = cur[0]; t < cur[1]; t += DAY) series.set(vnDayKey(new Date(t)), {});
  // Chuỗi theo ngày cho biểu đồ xu hướng: ngày thứ i của kỳ này đặt cạnh ngày thứ i của kỳ trước, gộp và theo từng sàn.
  const nDays = Math.round((cur[1] - cur[0]) / DAY);
  const dayAgg = { cur: [...Array(nDays)].map(() => ({ all: emptyAgg(), ch: new Map<Channel, Agg>() })), prev: [...Array(nDays)].map(() => ({ all: emptyAgg(), ch: new Map<Channel, Agg>() })) };
  for (const l of d.lines) {
    const which = inRange(l, ...cur) ? "cur" : inRange(l, ...prev) ? "prev" : null;
    if (!which) continue;
    add(total[which], l, d, cost);
    if (!byCh.has(l.channel)) byCh.set(l.channel, { cur: emptyAgg(), prev: emptyAgg() });
    add(byCh.get(l.channel)![which], l, d, cost);
    const slot = dayAgg[which][Math.floor((l.placed_at.getTime() - (which === "cur" ? cur[0] : prev[0])) / DAY)];
    if (slot) {
      add(slot.all, l, d, cost);
      if (!slot.ch.has(l.channel)) slot.ch.set(l.channel, emptyAgg());
      add(slot.ch.get(l.channel)!, l, d, cost);
    }
    if (which === "cur" && counts(l.status)) {
      const k = vnDayKey(l.placed_at);
      const s = series.get(k);
      if (s) s[l.channel] = (s[l.channel] ?? 0) + l.gross_vnd;
    }
  }
  const t = summarize(total.cur);
  const p = summarize(total.prev);
  const channels = [...byCh.entries()]
    .map(([ch, a]) => {
      const c = summarize(a.cur);
      const pv = summarize(a.prev);
      return { channel: ch, name: CHANNELS[ch].name, ...c, revenue_share_pct: pct(c.revenue_vnd, t.revenue_vnd), revenue_change_pct: change(c.revenue_vnd, pv.revenue_vnd), orders_change_pct: change(c.orders, pv.orders), prev_revenue_vnd: pv.revenue_vnd };
    })
    .sort((a, b) => b.revenue_vnd - a.revenue_vnd);
  return {
    days,
    current: t,
    previous: p,
    change: { revenue_pct: change(t.revenue_vnd, p.revenue_vnd), orders_pct: change(t.orders, p.orders), net_pct: change(t.net_vnd, p.net_vnd), profit_pct: t.profit_vnd != null && p.profit_vnd != null ? change(t.profit_vnd, p.profit_vnd) : null },
    channels,
    daily: [...series.entries()].map(([date, v]) => ({ date, ...v, total: Object.values(v).reduce((s, x) => s + (x ?? 0), 0) })),
    trend: dayAgg.cur.map((c, i) => {
      const pv = dayAgg.prev[i];
      return {
        date: vnDayKey(new Date(cur[0] + i * DAY)),
        prev_date: vnDayKey(new Date(prev[0] + i * DAY)),
        all: dayMetrics(c.all),
        prev_all: dayMetrics(pv.all),
        ch: Object.fromEntries([...c.ch].map(([k, a]) => [k, dayMetrics(a)])) as Partial<Record<Channel, DayMetrics>>,
        prev_ch: Object.fromEntries([...pv.ch].map(([k, a]) => [k, dayMetrics(a)])) as Partial<Record<Channel, DayMetrics>>,
      };
    }),
  };
}

export type DayMetrics = { revenue: number; orders: number; net: number; profit: number | null };
const dayMetrics = (a: Agg): DayMetrics => {
  const s = summarize(a);
  return { revenue: s.revenue_vnd, orders: s.orders, net: s.net_vnd, profit: s.profit_vnd };
};

/** Hiệu quả từng sản phẩm (có thể lọc theo sàn): bán, doanh thu, lãi, trả hàng, xu hướng nửa sau so với nửa đầu kỳ. */
export function productPerformance(d: ShopData, opts: { days?: number; channel?: Channel; sort?: "revenue" | "units" | "profit" | "return_rate" | "growth"; limit?: number } = {}) {
  const days = opts.days ?? 30;
  const { cur } = periods(d.now, days);
  const mid = cur[1] - (days / 2) * DAY;
  const cost = costMap(d);
  const prod = new Map(d.products.map((p) => [p.sku, p]));
  const per = new Map<string, { a: Agg; first: number; second: number; byCh: Map<Channel, Agg>; name: string }>();
  for (const l of d.lines) {
    if (!inRange(l, ...cur) || (opts.channel && l.channel !== opts.channel)) continue;
    const key = l.sku || l.product_name;
    if (!per.has(key)) per.set(key, { a: emptyAgg(), first: 0, second: 0, byCh: new Map(), name: prod.get(l.sku)?.name ?? l.product_name });
    const e = per.get(key)!;
    add(e.a, l, d, cost);
    if (!e.byCh.has(l.channel)) e.byCh.set(l.channel, emptyAgg());
    add(e.byCh.get(l.channel)!, l, d, cost);
    if (counts(l.status)) {
      if (l.placed_at.getTime() < mid) e.first += l.quantity;
      else e.second += l.quantity;
    }
  }
  const items = [...per.entries()].map(([sku, e]) => {
    const s = summarize(e.a);
    return {
      sku,
      name: e.name,
      category: prod.get(sku)?.category ?? null,
      stock: prod.get(sku)?.stock ?? null,
      ...s,
      growth_pct: change(e.second, e.first),
      by_channel: [...e.byCh.entries()].map(([ch, a]) => ({ channel: ch, name: CHANNELS[ch].name, units: a.units, revenue_vnd: a.revenue, return_rate_pct: pct(a.returned, a.lines) })).sort((a, b) => b.revenue_vnd - a.revenue_vnd),
    };
  });
  const key = opts.sort ?? "revenue";
  const val = (x: (typeof items)[number]) => (key === "units" ? x.units : key === "profit" ? (x.profit_vnd ?? -Infinity) : key === "return_rate" ? (x.return_rate_pct ?? 0) : key === "growth" ? (x.growth_pct ?? -Infinity) : x.revenue_vnd);
  items.sort((a, b) => val(b) - val(a));
  return { days, channel: opts.channel ?? null, items: items.slice(0, opts.limit ?? 50), total: items.length };
}

export type StockStatus = "het_hang" | "sap_het" | "can_nhap" | "chua_co_ton" | "du_hang" | "ton_nhieu" | "khong_ban";
export const STOCK_LABEL: Record<StockStatus, string> = { het_hang: "Hết hàng", sap_het: "Sắp hết", can_nhap: "Nên nhập thêm", chua_co_ton: "Chưa có số tồn", du_hang: "Đủ hàng", ton_nhieu: "Tồn nhiều", khong_ban: "Không bán được" };

/**
 * Dự báo nhập hàng gộp mọi sàn: tốc độ bán = 60% trung bình 14 ngày + 40% trung bình 28 ngày (đơn hoàn thành + đang xử lý).
 * Cần nhập = tốc độ × (số ngày muốn đủ hàng + thời gian chờ hàng + dự phòng) − tồn kho.
 */
export function inventoryForecast(d: ShopData, opts: { horizonDays?: number; leadTimeDays?: number; safetyDays?: number } = {}) {
  const horizon = opts.horizonDays ?? 30;
  const lead = opts.leadTimeDays ?? 7;
  const safety = opts.safetyDays ?? 5;
  const end = d.now.getTime() + 1;
  const units = new Map<string, { d14: number; d28: number; prev28: number; byCh: Partial<Record<Channel, number>> }>();
  for (const l of d.lines) {
    if (!counts(l.status)) continue;
    const age = end - l.placed_at.getTime();
    if (age > 56 * DAY) continue;
    if (!units.has(l.sku)) units.set(l.sku, { d14: 0, d28: 0, prev28: 0, byCh: {} });
    const u = units.get(l.sku)!;
    if (age <= 28 * DAY) {
      u.d28 += l.quantity;
      u.byCh[l.channel] = (u.byCh[l.channel] ?? 0) + l.quantity;
      if (age <= 14 * DAY) u.d14 += l.quantity;
    } else u.prev28 += l.quantity;
  }
  const items = d.products.map((p) => {
    const u = units.get(p.sku) ?? { d14: 0, d28: 0, prev28: 0, byCh: {} };
    const velocity = round(0.6 * (u.d14 / 14) + 0.4 * (u.d28 / 28), 2);
    // Chưa biết tồn kho (vd chỉ mới nhập file đơn hàng) → không đoán là hết hàng, không đề xuất số nhập; báo cần bổ sung.
    const unknown = p.stock == null;
    const stock = p.stock ?? 0;
    const cover = velocity > 0 && !unknown ? Math.floor(stock / velocity) : null;
    const need = unknown ? 0 : Math.max(0, Math.ceil(velocity * (horizon + lead + safety) - stock));
    let status: StockStatus;
    if (unknown && velocity > 0) status = "chua_co_ton";
    else if (velocity === 0) status = stock > 0 ? "khong_ban" : "du_hang";
    else if (stock <= 0) status = "het_hang";
    else if (cover! <= lead) status = "sap_het";
    else if (need > 0) status = "can_nhap";
    else if (cover! > 90) status = "ton_nhieu";
    else status = "du_hang";
    const topCh = Object.entries(u.byCh).sort((a, b) => b[1] - a[1])[0];
    return {
      sku: p.sku,
      name: p.name,
      stock,
      stock_known: !unknown,
      units_14d: u.d14,
      units_28d: u.d28,
      units_prev_28d: u.prev28,
      trend_pct: change(u.d28, u.prev28),
      velocity_per_day: velocity,
      days_of_cover: cover,
      reorder_qty: need,
      cost_vnd: p.cost_vnd,
      price_vnd: p.price_vnd,
      reorder_cost_vnd: p.cost_vnd != null ? need * p.cost_vnd : null,
      stock_value_vnd: p.cost_vnd != null ? stock * p.cost_vnd : null,
      status,
      status_label: STOCK_LABEL[status],
      main_channel: topCh ? { channel: topCh[0] as Channel, name: CHANNELS[topCh[0] as Channel].name, units_share_pct: pct(topCh[1], u.d28) } : null,
      units_28d_by_channel: u.byCh,
    };
  });
  const order: StockStatus[] = ["het_hang", "sap_het", "can_nhap", "chua_co_ton", "ton_nhieu", "khong_ban", "du_hang"];
  items.sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status) || b.velocity_per_day - a.velocity_per_day);
  return {
    horizon_days: horizon,
    lead_time_days: lead,
    safety_days: safety,
    method: "Tốc độ bán/ngày = 60% trung bình 14 ngày + 40% trung bình 28 ngày, gộp mọi sàn. Cần nhập = tốc độ × (số ngày muốn đủ hàng + thời gian chờ hàng + dự phòng) − tồn kho.",
    items,
    totals: {
      reorder_cost_vnd: items.reduce((s, i) => s + (i.reorder_cost_vnd ?? 0), 0),
      stock_value_vnd: items.reduce((s, i) => s + (i.stock_value_vnd ?? 0), 0),
      counts: Object.fromEntries(order.map((s) => [s, items.filter((i) => i.status === s).length])) as Record<StockStatus, number>,
    },
  };
}

/** Phí / hoa hồng theo sàn trong kỳ, so với biểu phí người bán khai. */
export function channelFees(d: ShopData, days = 30) {
  const o = overview(d, days);
  return {
    days,
    channels: o.channels.map((c) => ({
      channel: c.channel,
      name: c.name,
      revenue_vnd: c.revenue_vnd,
      commission_vnd: c.commission_vnd,
      payment_fee_vnd: c.payment_fee_vnd,
      service_fee_vnd: c.service_fee_vnd,
      shipping_fee_vnd: c.shipping_fee_vnd,
      fees_vnd: c.fees_vnd,
      fee_rate_pct: c.fee_rate_pct,
      net_vnd: c.net_vnd,
      profit_vnd: c.profit_vnd,
      margin_pct: c.margin_pct,
      fees_estimated: c.fees_estimated,
      declared: d.fees[c.channel] ?? null,
    })),
  };
}

/** Vì sao doanh thu thay đổi: đóng góp của từng sàn và từng sản phẩm vào chênh lệch kỳ này − kỳ trước. */
export function revenueDiagnosis(d: ShopData, days = 30) {
  const { cur, prev } = periods(d.now, days);
  const by = (key: (l: Line) => string) => {
    const m = new Map<string, { cur: number; prev: number; unitsCur: number; unitsPrev: number; ret: number; lines: number }>();
    for (const l of d.lines) {
      const which = inRange(l, ...cur) ? "cur" : inRange(l, ...prev) ? "prev" : null;
      if (!which) continue;
      const k = key(l);
      if (!m.has(k)) m.set(k, { cur: 0, prev: 0, unitsCur: 0, unitsPrev: 0, ret: 0, lines: 0 });
      const e = m.get(k)!;
      if (which === "cur") {
        e.lines++;
        if (l.status === "tra_hang") e.ret++;
      }
      if (!counts(l.status)) continue;
      if (which === "cur") {
        e.cur += l.gross_vnd;
        e.unitsCur += l.quantity;
      } else {
        e.prev += l.gross_vnd;
        e.unitsPrev += l.quantity;
      }
    }
    return m;
  };
  const names = new Map(d.products.map((p) => [p.sku, p.name]));
  const total = { cur: 0, prev: 0 };
  const chM = by((l) => l.channel);
  for (const e of chM.values()) {
    total.cur += e.cur;
    total.prev += e.prev;
  }
  const delta = total.cur - total.prev;
  const contrib = (k: string, e: { cur: number; prev: number }) => ({ delta_vnd: e.cur - e.prev, change_pct: change(e.cur, e.prev), share_of_delta_pct: delta ? round(((e.cur - e.prev) / Math.abs(delta)) * 100) : null, key: k });
  const channels = [...chM.entries()].map(([ch, e]) => ({ channel: ch, name: CHANNELS[ch as Channel].name, revenue_vnd: e.cur, prev_revenue_vnd: e.prev, ...contrib(ch, e) })).sort((a, b) => a.delta_vnd - b.delta_vnd);
  const pM = by((l) => `${l.sku}|${l.channel}`);
  const pairs = [...pM.entries()].map(([k, e]) => {
    const [sku, ch] = k.split("|");
    return { sku, name: names.get(sku) ?? sku, channel: ch as Channel, channel_name: CHANNELS[ch as Channel].name, revenue_vnd: e.cur, prev_revenue_vnd: e.prev, units: e.unitsCur, prev_units: e.unitsPrev, return_rate_pct: pct(e.ret, e.lines), ...contrib(k, e) };
  });
  pairs.sort((a, b) => a.delta_vnd - b.delta_vnd);
  return {
    days,
    revenue_vnd: total.cur,
    prev_revenue_vnd: total.prev,
    delta_vnd: delta,
    change_pct: change(total.cur, total.prev),
    channels,
    biggest_drops: pairs.filter((p) => p.delta_vnd < 0).slice(0, 6),
    biggest_gains: pairs.filter((p) => p.delta_vnd > 0).reverse().slice(0, 6),
    high_returns: pairs.filter((p) => (p.return_rate_pct ?? 0) >= 8 && p.units >= 5).sort((a, b) => (b.return_rate_pct ?? 0) - (a.return_rate_pct ?? 0)).slice(0, 5),
  };
}
