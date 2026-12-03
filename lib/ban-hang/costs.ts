import { overview, vnDayStart, type ShopData } from "./analytics";
import { CHANNELS, type Channel } from "./channels";

// "Lãi thật" = tiền hàng − phí sàn − giá vốn − quảng cáo − chi phí vận hành/khác.
// File đơn của sàn không có tiền quảng cáo hay tiền mặt bằng, nhân viên, đóng gói… nên người bán khai các khoản này
// theo kỳ (vd "quảng cáo TikTok tháng 11: 6 triệu"). Khoản trải nhiều ngày được chia đều theo ngày rồi cộng vào
// đúng kỳ đang xem. Khoản không gắn sàn (channel = null) chia cho các sàn theo tỉ trọng doanh thu.
// Tiền hàng trong file đơn là sau giảm giá/voucher của shop, nên voucher shop tài trợ đã nằm trong doanh thu.

export const COST_KINDS = ["quang_cao", "van_hanh", "khac"] as const;
export type CostKind = (typeof COST_KINDS)[number];
export const COST_LABEL: Record<CostKind, string> = { quang_cao: "Quảng cáo", van_hanh: "Vận hành (nhân sự, đóng gói, mặt bằng…)", khac: "Chi phí khác" };

export type Cost = { id?: string; channel: Channel | null; kind: CostKind; from: Date; to: Date; amount_vnd: number; note?: string | null };

const DAY = 86_400_000;
const round = (n: number, k = 1) => Math.round(n * 10 ** k) / 10 ** k;
const pct = (a: number, b: number) => (b ? round((a / b) * 100) : null);
const change = (cur: number, prev: number) => (prev ? round(((cur - prev) / Math.abs(prev)) * 100) : cur ? null : 0);

/** Phần của khoản chi rơi vào [start, end), chia đều theo ngày (ngày `to` tính cả ngày). */
export function allocate(c: Cost, start: number, end: number): number {
  const s = vnDayStart(c.from.getTime());
  const e = vnDayStart(c.to.getTime()) + DAY;
  if (e <= s) return 0;
  const overlap = Math.max(0, Math.min(e, end) - Math.max(s, start));
  return Math.round((c.amount_vnd * overlap) / (e - s));
}

/** Tổng chi phí trong kỳ: theo loại và theo sàn ("chung" = không gắn sàn). */
export function costsInPeriod(costs: Cost[], start: number, end: number) {
  const byKind: Record<CostKind, number> = { quang_cao: 0, van_hanh: 0, khac: 0 };
  const byChannel: Partial<Record<Channel | "chung", number>> = {};
  let total = 0;
  for (const c of costs) {
    const v = allocate(c, start, end);
    if (!v) continue;
    total += v;
    byKind[c.kind] += v;
    const k = c.channel ?? "chung";
    byChannel[k] = (byChannel[k] ?? 0) + v;
  }
  return { total, byKind, byChannel };
}

const periodOf = (now: Date, days: number) => {
  const end = vnDayStart(now.getTime()) + DAY;
  return { start: end - days * DAY, end };
};

/** Lãi thật của kỳ `days` ngày gần nhất (và kỳ trước để so sánh), tổng và từng sàn. */
export function trueProfit(d: ShopData, costs: Cost[], days = 30) {
  const o = overview(d, days);
  const { start, end } = periodOf(d.now, days);
  const cur = costsInPeriod(costs, start, end);
  const prev = costsInPeriod(costs, start - days * DAY, start);
  const cogsKnown = o.current.profit_vnd != null;
  const gross = o.current.profit_vnd ?? o.current.net_vnd;
  const grossPrev = o.previous.profit_vnd ?? o.previous.net_vnd;
  const tp = gross - cur.total;
  const tpPrev = grossPrev - prev.total;
  const shared = cur.byChannel.chung ?? 0;
  const channels = o.channels.map((c) => {
    const own = cur.byChannel[c.channel] ?? 0;
    const sharedPart = o.current.revenue_vnd ? Math.round((shared * c.revenue_vnd) / o.current.revenue_vnd) : 0;
    const g = c.profit_vnd ?? c.net_vnd;
    const t = g - own - sharedPart;
    return {
      channel: c.channel,
      name: c.name,
      revenue_vnd: c.revenue_vnd,
      fees_vnd: c.fees_vnd,
      fee_rate_pct: c.fee_rate_pct,
      gross_profit_vnd: g,
      own_costs_vnd: own,
      shared_costs_vnd: sharedPart,
      true_profit_vnd: t,
      true_margin_pct: pct(t, c.revenue_vnd),
      fees_estimated: c.fees_estimated,
    };
  });
  // Chi phí gắn một sàn không có doanh thu trong kỳ (vd chạy quảng cáo nhưng chưa bán được) vẫn phải hiện ra.
  for (const [k, v] of Object.entries(cur.byChannel) as [Channel | "chung", number][]) {
    if (k === "chung" || channels.some((c) => c.channel === k)) continue;
    channels.push({ channel: k, name: CHANNELS[k].name, revenue_vnd: 0, fees_vnd: 0, fee_rate_pct: null, gross_profit_vnd: 0, own_costs_vnd: v, shared_costs_vnd: 0, true_profit_vnd: -v, true_margin_pct: null, fees_estimated: false });
  }
  channels.sort((a, b) => b.revenue_vnd - a.revenue_vnd);
  const cogs = cogsKnown ? o.current.net_vnd - o.current.profit_vnd! : null;
  return {
    days,
    revenue_vnd: o.current.revenue_vnd,
    fees_vnd: o.current.fees_vnd,
    cogs_vnd: cogs,
    gross_profit_vnd: gross,
    ads_vnd: cur.byKind.quang_cao,
    operating_vnd: cur.byKind.van_hanh,
    other_vnd: cur.byKind.khac,
    costs_vnd: cur.total,
    true_profit_vnd: tp,
    true_margin_pct: pct(tp, o.current.revenue_vnd),
    prev_true_profit_vnd: tpPrev,
    true_profit_change_pct: change(tp, tpPrev),
    /** Quảng cáo / doanh thu (%). */
    ads_rate_pct: pct(cur.byKind.quang_cao, o.current.revenue_vnd),
    cogs_known: cogsKnown,
    fees_estimated: o.current.fees_estimated,
    costs_declared: costs.length > 0,
    channels,
    /** Các bước từ doanh thu xuống lãi thật (để vẽ thác nước). */
    steps: [
      { label: "Tiền hàng", vnd: o.current.revenue_vnd },
      { label: "Phí sàn", vnd: -o.current.fees_vnd },
      ...(cogs != null ? [{ label: "Giá vốn", vnd: -cogs }] : []),
      { label: "Quảng cáo", vnd: -cur.byKind.quang_cao },
      { label: "Vận hành & khác", vnd: -(cur.byKind.van_hanh + cur.byKind.khac) },
      { label: "Lãi thật", vnd: tp },
    ],
    method:
      "Lãi thật = tiền hàng (sau giảm giá của shop) − phí sàn (từ file, thiếu thì theo biểu phí đúng ngày đặt) − giá vốn − quảng cáo − vận hành/khác. Chi phí trải nhiều ngày chia đều theo ngày; chi phí chung chia cho các sàn theo tỉ trọng doanh thu.",
  };
}
