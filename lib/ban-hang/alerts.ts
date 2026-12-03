import { inventoryForecast, overview, revenueDiagnosis, vnDayStart, type ShopData } from "./analytics";
import { CHANNELS, feesFor, type Channel } from "./channels";
import { trueProfit, type Cost } from "./costs";
import { feeChanges, feeRatePct, lineFeesAt, type FeeHistory } from "./fee-versions";
import type { taxEstimate } from "./tax";

// Cảnh báo chủ động: QUY TẮC CỐ ĐỊNH trong code phát hiện vấn đề và tính con số (lỗ bao nhiêu, mất bao nhiêu mỗi tháng);
// AI chỉ diễn giải lại nếu người bán hỏi. Mỗi cảnh báo kèm việc nên làm ngay. Sắp theo mức độ rồi theo số tiền ảnh hưởng.

export type AlertLevel = "khan" | "chu_y" | "goi_y";
export const LEVEL_LABEL: Record<AlertLevel, string> = { khan: "Cần xử lý ngay", chu_y: "Cần chú ý", goi_y: "Gợi ý" };

export type Alert = {
  id: string;
  level: AlertLevel;
  kind: "lo_theo_san" | "lai_that_am" | "doi_phi" | "het_hang" | "sap_het" | "tra_hang_cao" | "doanh_thu_giam" | "chua_co_phi" | "thieu_gia_von" | "ton_nhieu" | "thue";
  title: string;
  detail: string;
  action: string;
  channel?: Channel;
  sku?: string;
  /** Số tiền ảnh hưởng ước tính trong 30 ngày (dương = mất / có nguy cơ mất). */
  impact_vnd?: number;
};

const DAY = 86_400_000;
const counts = (s: string) => s === "hoan_thanh" || s === "dang_xu_ly";
const vnd = (n: number) => `${Math.round(n).toLocaleString("vi-VN")}đ`;
/** Số thập phân kiểu Việt: 3,69 – không viết 3.69 (dễ đọc nhầm thành 369 vì dấu chấm là phân cách nghìn). */
const num = (n: number | null | undefined) => (n ?? 0).toLocaleString("vi-VN", { maximumFractionDigits: 2 });
const date = (d: Date) => new Date(d.getTime() + 7 * 3600_000).toISOString().slice(0, 10).split("-").reverse().join("/");
const LEVEL_ORDER: AlertLevel[] = ["khan", "chu_y", "goi_y"];

export type AlertOptions = { history?: FeeHistory; costs?: Cost[]; days?: number; tax?: ReturnType<typeof taxEstimate> | null; limit?: number };

export function buildAlerts(d: ShopData, opts: AlertOptions = {}) {
  const days = opts.days ?? 30;
  const end = vnDayStart(d.now.getTime()) + DAY;
  const start = end - days * DAY;
  const scale = 30 / days;
  const out: Alert[] = [];
  const cost = new Map(d.products.map((p) => [p.sku, p.cost_vnd]));
  const name = new Map(d.products.map((p) => [p.sku, p.name]));
  const history = opts.history ?? d.feeHistory;
  const fee = (l: ShopData["lines"][number]) => lineFeesAt(l, history, d.fees[l.channel]);

  // 1) Sản phẩm lỗ trên từng sàn (sau phí sàn và giá vốn).
  const pair = new Map<string, { sku: string; ch: Channel; rev: number; fees: number; cogs: number; units: number }>();
  for (const l of d.lines) {
    const t = l.placed_at.getTime();
    if (t < start || t >= end || !counts(l.status)) continue;
    const c = cost.get(l.sku);
    if (c == null) continue;
    const k = `${l.sku}|${l.channel}`;
    const e = pair.get(k) ?? { sku: l.sku, ch: l.channel, rev: 0, fees: 0, cogs: 0, units: 0 };
    e.rev += l.gross_vnd;
    e.fees += fee(l).total;
    e.cogs += c * l.quantity;
    e.units += l.quantity;
    pair.set(k, e);
  }
  for (const e of pair.values()) {
    const profit = e.rev - e.fees - e.cogs;
    if (profit >= 0 || e.units < 3) continue;
    const feeRate = e.rev ? e.fees / e.rev : 0;
    const unitCost = e.cogs / e.units;
    const breakEven = feeRate < 0.95 ? Math.ceil(unitCost / (1 - feeRate) / 1000) * 1000 : null;
    const avgPrice = Math.round(e.rev / e.units);
    out.push({
      id: `lo:${e.sku}:${e.ch}`,
      level: "khan",
      kind: "lo_theo_san",
      channel: e.ch,
      sku: e.sku,
      impact_vnd: Math.round(-profit * scale),
      title: `${name.get(e.sku) ?? e.sku} đang lỗ trên ${CHANNELS[e.ch].name}`,
      detail: `${days} ngày qua bán ${e.units} món, giá bán TB ${vnd(avgPrice)}, phí sàn ${num(Math.round(feeRate * 1000) / 10)}%, giá vốn ${vnd(unitCost)}/món → lỗ ${vnd(-profit)}.`,
      action: breakEven ? `Tăng giá trên ${CHANNELS[e.ch].name} lên tối thiểu ${vnd(breakEven)} để hòa vốn, hoặc giảm khuyến mãi / chuyển sang sàn phí thấp hơn.` : `Ngừng bán sản phẩm này trên ${CHANNELS[e.ch].name} cho đến khi xem lại giá.`,
    });
  }

  // 2) Lãi thật âm (sau quảng cáo, vận hành) — tổng và từng sàn.
  const costs = opts.costs ?? [];
  if (costs.length) {
    const tp = trueProfit(d, costs, days);
    if (tp.true_profit_vnd < 0)
      out.push({ id: "lai_that:tong", level: "khan", kind: "lai_that_am", impact_vnd: Math.round(-tp.true_profit_vnd * scale), title: "Cả shop đang lỗ sau quảng cáo và chi phí", detail: `${days} ngày qua: lãi sau phí và giá vốn ${vnd(tp.gross_profit_vnd)}, nhưng quảng cáo ${vnd(tp.ads_vnd)} và chi phí khác ${vnd(tp.operating_vnd + tp.other_vnd)} → lãi thật ${vnd(tp.true_profit_vnd)}.`, action: "Cắt quảng cáo ở sàn có lãi thật âm trước, rồi xem lại các sản phẩm đang lỗ." });
    for (const c of tp.channels)
      if (c.true_profit_vnd < 0 && c.own_costs_vnd > 0 && tp.true_profit_vnd >= 0)
        out.push({ id: `lai_that:${c.channel}`, level: "chu_y", kind: "lai_that_am", channel: c.channel, impact_vnd: Math.round(-c.true_profit_vnd * scale), title: `${c.name}: quảng cáo ăn hết lãi`, detail: `Lãi sau phí và giá vốn ${vnd(c.gross_profit_vnd)} nhưng chi phí riêng của sàn (quảng cáo…) ${vnd(c.own_costs_vnd)} → lãi thật ${vnd(c.true_profit_vnd)}.`, action: `Giảm ngân sách quảng cáo trên ${c.name} hoặc chỉ chạy cho sản phẩm có biên lãi cao.` });
  }

  // 3) Sàn đổi phí: sắp tới hoặc vừa áp dụng — tính chênh phí trên doanh thu 30 ngày gần nhất của sàn đó.
  if (history) {
    for (const ch of feeChanges(history, d.now, 14)) {
      let delta = 0;
      let rev = 0;
      let n = 0;
      for (const l of d.lines) {
        const t = l.placed_at.getTime();
        if (l.channel !== ch.channel || !counts(l.status) || t < end - 30 * DAY || t >= end) continue;
        delta += feesFor(ch.after, l.gross_vnd).total - feesFor(ch.before, l.gross_vnd).total;
        rev += l.gross_vnd;
        n++;
      }
      const avg = n ? rev / n : 200_000;
      const when = ch.upcoming ? `từ ${date(ch.effective_from)} (còn ${ch.days} ngày)` : `từ ${date(ch.effective_from)} (đã áp dụng ${ch.days} ngày)`;
      out.push({
        id: `doi_phi:${ch.channel}:${ch.effective_from.toISOString().slice(0, 10)}`,
        level: delta > 0 ? "chu_y" : "goi_y",
        kind: "doi_phi",
        channel: ch.channel,
        impact_vnd: Math.round(delta),
        title: `${ch.name} đổi phí ${when}`,
        detail: `Phí trên một đơn trung bình ${vnd(avg)}: ${num(feeRatePct(ch.before, avg))}% → ${num(feeRatePct(ch.after, avg))}%. Với lượng bán 30 ngày qua, phí mỗi tháng ${delta >= 0 ? "tăng" : "giảm"} khoảng ${vnd(Math.abs(delta))}.`,
        action: delta > 0 ? `Xem lại giá bán trên ${ch.name} cho các sản phẩm biên lãi mỏng trước ngày áp dụng.` : `Phí giảm: cân nhắc dồn khuyến mãi sang ${ch.name}.`,
      });
    }
  }

  // 4) Tồn kho: hết hàng (đang mất doanh thu mỗi ngày), sắp hết.
  const inv = inventoryForecast(d);
  for (const i of inv.items) {
    if (i.status === "het_hang" && i.velocity_per_day > 0) {
      const lost = Math.round(i.velocity_per_day * (i.price_vnd ?? 0) * 30);
      out.push({ id: `het:${i.sku}`, level: "khan", kind: "het_hang", sku: i.sku, impact_vnd: lost, title: `${i.name} đã hết hàng`, detail: `Đang bán ${num(i.velocity_per_day)} món/ngày${i.main_channel ? ` (chủ yếu ${i.main_channel.name})` : ""} — mỗi tháng hết hàng mất khoảng ${vnd(lost)} doanh thu.`, action: `Nhập ${i.reorder_qty} món${i.reorder_cost_vnd != null ? ` (khoảng ${vnd(i.reorder_cost_vnd)})` : ""}; tạm ẩn sản phẩm trên sàn để tránh bị hủy đơn.` });
    } else if (i.status === "sap_het") {
      out.push({ id: `sap_het:${i.sku}`, level: "chu_y", kind: "sap_het", sku: i.sku, impact_vnd: Math.round(i.velocity_per_day * (i.price_vnd ?? 0) * Math.max(0, inv.lead_time_days - (i.days_of_cover ?? 0))), title: `${i.name} sắp hết hàng`, detail: `Còn ${i.stock} món, bán ${num(i.velocity_per_day)} món/ngày → đủ khoảng ${i.days_of_cover} ngày, ngắn hơn thời gian chờ hàng ${inv.lead_time_days} ngày.`, action: `Đặt nhập ${i.reorder_qty} món ngay hôm nay.` });
    }
  }
  const stuck = inv.items.filter((i) => (i.status === "ton_nhieu" || i.status === "khong_ban") && (i.stock_value_vnd ?? 0) >= 2_000_000).sort((a, b) => (b.stock_value_vnd ?? 0) - (a.stock_value_vnd ?? 0));
  if (stuck.length) {
    const total = stuck.reduce((s, i) => s + (i.stock_value_vnd ?? 0), 0);
    out.push({ id: "ton_nhieu", level: "goi_y", kind: "ton_nhieu", impact_vnd: 0, title: `${vnd(total)} vốn đang nằm trong hàng tồn lâu`, detail: stuck.slice(0, 3).map((i) => `${i.name}: ${i.stock} món (${vnd(i.stock_value_vnd ?? 0)})${i.days_of_cover ? `, đủ bán ${i.days_of_cover} ngày` : ", không bán được"}`).join("; ") + ".", action: "Chạy khuyến mãi / combo xả bớt để lấy vốn nhập hàng bán chạy." });
  }

  // 5) Trả hàng cao, doanh thu giảm.
  const diag = revenueDiagnosis(d, days);
  for (const h of diag.high_returns.slice(0, 3))
    out.push({ id: `tra:${h.sku}:${h.channel}`, level: "chu_y", kind: "tra_hang_cao", sku: h.sku, channel: h.channel, impact_vnd: Math.round(((h.revenue_vnd * (h.return_rate_pct ?? 0)) / 100) * scale), title: `${h.name} bị trả nhiều trên ${h.channel_name}`, detail: `Tỉ lệ trả hàng ${num(h.return_rate_pct)}% trong ${days} ngày (bán ${h.units} món).`, action: "Đọc lý do trả hàng trên sàn; kiểm hàng trước khi gửi, sửa mô tả / ảnh nếu khách nhận khác mong đợi." });
  const o = overview(d, days);
  if (o.change.revenue_pct != null && o.change.revenue_pct <= -15)
    out.push({ id: "giam:tong", level: "chu_y", kind: "doanh_thu_giam", impact_vnd: Math.round(-diag.delta_vnd * scale), title: `Doanh thu giảm ${num(Math.abs(o.change.revenue_pct))}% so với ${days} ngày trước`, detail: diag.biggest_drops.slice(0, 2).map((p) => `${p.name} trên ${p.channel_name} giảm ${vnd(-p.delta_vnd)}`).join("; ") || "Giảm đều ở nhiều sản phẩm.", action: "Hỏi Trợ lý “vì sao doanh thu giảm” để xem chi tiết từng sàn, từng sản phẩm." });
  else
    for (const c of o.channels)
      if (c.revenue_change_pct != null && c.revenue_change_pct <= -25 && c.prev_revenue_vnd >= 3_000_000)
        out.push({ id: `giam:${c.channel}`, level: "chu_y", kind: "doanh_thu_giam", channel: c.channel, impact_vnd: Math.round((c.prev_revenue_vnd - c.revenue_vnd) * scale), title: `${c.name}: doanh thu giảm ${num(Math.abs(c.revenue_change_pct))}%`, detail: `${vnd(c.revenue_vnd)} so với ${vnd(c.prev_revenue_vnd)} kỳ trước.`, action: `Kiểm tra quảng cáo, giá và đánh giá gần đây trên ${c.name}.` });

  // 6) Dữ liệu thiếu làm sai lãi: sàn chưa có phí, sản phẩm chưa có giá vốn.
  for (const c of o.channels)
    if (CHANNELS[c.channel].marketplace && c.revenue_vnd > 0 && c.fees_vnd === 0)
      out.push({ id: `chua_phi:${c.channel}`, level: "chu_y", kind: "chua_co_phi", channel: c.channel, impact_vnd: Math.round(c.revenue_vnd * 0.12 * scale), title: `${c.name} chưa có phí sàn — lãi đang bị tính cao`, detail: `File đơn không có cột phí và chưa khai biểu phí cho ${c.name}; ${vnd(c.revenue_vnd)} doanh thu đang tính như không mất phí.`, action: "Nhập file quyết toán của sàn, hoặc khai biểu phí (kèm ngày áp dụng) trong phần Biểu phí." });
  const sold = new Set(d.lines.filter((l) => counts(l.status) && l.placed_at.getTime() >= start && l.placed_at.getTime() < end).map((l) => l.sku));
  const noCost = d.products.filter((p) => p.cost_vnd == null && sold.has(p.sku));
  if (noCost.length)
    out.push({ id: "thieu_gia_von", level: "goi_y", kind: "thieu_gia_von", impact_vnd: 0, title: `${noCost.length} sản phẩm chưa có giá vốn`, detail: `Chưa tính được lãi cho: ${noCost.slice(0, 4).map((p) => p.name).join(", ")}${noCost.length > 4 ? "…" : ""}.`, action: "Nhập file sản phẩm có cột giá vốn / giá nhập." });

  // 7) Thuế: sắp chạm / vượt ngưỡng doanh thu.
  const tax = opts.tax;
  if (tax && tax.status !== "duoi_nguong")
    // Nhãn số tiền của cảnh báo là "mỗi tháng" → thuế ước tính cả năm chia 12; số cả năm ghi trong phần chi tiết.
    out.push({ id: "thue", level: "chu_y", kind: "thue", impact_vnd: tax.estimate ? Math.round(tax.estimate.total_vnd / 12) : 0, title: tax.status === "vuot_nguong" ? `Doanh thu năm ${tax.year} dự báo vượt ngưỡng ${vnd(tax.threshold_vnd)}` : `Doanh thu năm ${tax.year} sắp chạm ngưỡng thuế`, detail: `Từ đầu năm ${vnd(tax.ytd_revenue_vnd)} (${num(tax.threshold_used_pct)}% ngưỡng), dự báo cả năm ${vnd(tax.projected_revenue_vnd)}${tax.cross_date ? `, có thể chạm ngưỡng khoảng ${date(tax.cross_date)}` : ""}.${tax.estimate ? ` Thuế ước tính thô khoảng ${vnd(tax.estimate.total_vnd)}/năm.` : ""}`, action: "Chuẩn bị hóa đơn điện tử và khai thuế theo quý; xem phần Thuế để biết doanh thu nào sàn đã khấu trừ thay." });

  out.sort((a, b) => LEVEL_ORDER.indexOf(a.level) - LEVEL_ORDER.indexOf(b.level) || (b.impact_vnd ?? 0) - (a.impact_vnd ?? 0));
  const limit = opts.limit ?? 15;
  return {
    days,
    generated_at: d.now,
    counts: { khan: out.filter((a) => a.level === "khan").length, chu_y: out.filter((a) => a.level === "chu_y").length, goi_y: out.filter((a) => a.level === "goi_y").length },
    alerts: out.slice(0, limit),
    total: out.length,
  };
}
