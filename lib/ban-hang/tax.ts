import { vnDayStart, type Line } from "./analytics";
import { CHANNELS, type Channel } from "./channels";

// Ước tính nghĩa vụ thuế của hộ / cá nhân kinh doanh từ doanh thu MỌI kênh (các sàn + QR MoMo + kênh khác).
// Đây là con số THAM KHẢO để người bán chuẩn bị, KHÔNG thay tư vấn thuế:
// - Từ 01/01/2026 bỏ thuế khoán, hộ kinh doanh tự khai theo doanh thu thật (Nghị quyết 198/2025/QH15).
// - Ngưỡng doanh thu không phải nộp thuế GTGT/TNCN: báo chí đưa tin Nghị định 68/2026 (sửa bởi Nghị định 141/2026)
//   nâng lên 1 tỷ đồng/năm; các nguồn chưa thống nhất nên người bán sửa được ngưỡng và tỉ lệ.
// - Sàn có chức năng thanh toán khấu trừ, nộp thuế thay cho người bán; số đã khấu trừ được trừ khi quyết toán.
//   Tiền khách trả thẳng qua QR MoMo / chuyển khoản thì không ai khấu trừ thay → người bán tự kê khai phần này.

export type TaxSettings = { threshold_vnd: number; vat_pct: number; pit_pct: number };
export const TAX_DEFAULTS: TaxSettings = { threshold_vnd: 1_000_000_000, vat_pct: 1, pit_pct: 0.5 };

const DAY = 86_400_000;
const counts = (s: Line["status"]) => s === "hoan_thanh" || s === "dang_xu_ly";
const vnParts = (t: number) => {
  const d = new Date(t + 7 * 3600_000);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() };
};
const yearStart = (y: number) => Date.UTC(y, 0, 1) - 7 * 3600_000;

export type TaxStatus = "duoi_nguong" | "gan_nguong" | "vuot_nguong";
export const TAX_STATUS_LABEL: Record<TaxStatus, string> = { duoi_nguong: "Dưới ngưỡng", gan_nguong: "Sắp chạm ngưỡng", vuot_nguong: "Vượt ngưỡng" };

/** Doanh thu từ đầu năm (giờ VN), dự báo cả năm, so với ngưỡng; ước tính thuế nếu vượt. */
export function taxEstimate(lines: Line[], now: Date, settings: Partial<TaxSettings> = {}) {
  const s = { ...TAX_DEFAULTS, ...settings };
  const { y } = vnParts(now.getTime());
  const start = yearStart(y);
  const end = yearStart(y + 1);
  const today = vnDayStart(now.getTime()) + DAY;
  const quarters = [0, 0, 0, 0];
  const byChannel = new Map<Channel, number>();
  let ytd = 0;
  let recent = 0;
  let first: number | null = null;
  const recentFrom = today - 90 * DAY;
  for (const l of lines) {
    const t = l.placed_at.getTime();
    if (t < start || t >= today || !counts(l.status)) continue;
    ytd += l.gross_vnd;
    quarters[Math.floor(vnParts(t).m / 3)] += l.gross_vnd;
    byChannel.set(l.channel, (byChannel.get(l.channel) ?? 0) + l.gross_vnd);
    if (t >= recentFrom) recent += l.gross_vnd;
    first = first == null ? t : Math.min(first, t);
  }
  // Dự báo phần còn lại của năm theo tốc độ 90 ngày gần nhất (hoặc từ ngày có dữ liệu đầu tiên nếu ít hơn 90 ngày).
  const daysLeft = Math.max(0, Math.round((end - today) / DAY));
  const window = first == null ? 0 : Math.max(1, Math.round((today - Math.max(first, recentFrom)) / DAY));
  const perDay = window ? recent / window : 0;
  const projected = Math.round(ytd + perDay * daysLeft);
  const status: TaxStatus = ytd >= s.threshold_vnd || projected >= s.threshold_vnd ? "vuot_nguong" : projected >= s.threshold_vnd * 0.8 ? "gan_nguong" : "duoi_nguong";
  const crossDate = ytd >= s.threshold_vnd ? null : perDay > 0 && projected >= s.threshold_vnd ? new Date(today + Math.ceil((s.threshold_vnd - ytd) / perDay) * DAY) : null;
  const base = Math.max(ytd, projected);
  const over = status === "vuot_nguong";
  const channels = [...byChannel.entries()]
    .map(([ch, v]) => ({ channel: ch, name: CHANNELS[ch].name, revenue_vnd: v, marketplace: CHANNELS[ch].marketplace }))
    .sort((a, b) => b.revenue_vnd - a.revenue_vnd);
  const offPlatform = channels.filter((c) => !c.marketplace).reduce((t, c) => t + c.revenue_vnd, 0);
  const dataFrom = first == null ? null : new Date(first);
  const partial = first != null && first - start > 20 * DAY;
  return {
    year: y,
    settings: s,
    ytd_revenue_vnd: ytd,
    projected_revenue_vnd: projected,
    threshold_vnd: s.threshold_vnd,
    threshold_used_pct: Math.round((ytd / s.threshold_vnd) * 1000) / 10,
    status,
    status_label: TAX_STATUS_LABEL[status],
    cross_date: crossDate,
    quarters: quarters.map((v, i) => ({ quarter: i + 1, revenue_vnd: v })),
    channels,
    marketplace_revenue_vnd: ytd - offPlatform,
    /** Doanh thu không qua sàn (QR MoMo, kênh khác): không có ai khấu trừ thuế thay. */
    off_platform_revenue_vnd: offPlatform,
    /** Ước tính thô nếu vượt ngưỡng: tỉ lệ × doanh thu dự báo cả năm. Cách tính chính thức có thể khác (vd chỉ tính phần vượt ngưỡng). */
    estimate: over ? { vat_vnd: Math.round((base * s.vat_pct) / 100), pit_vnd: Math.round((base * s.pit_pct) / 100), total_vnd: Math.round((base * (s.vat_pct + s.pit_pct)) / 100), on_revenue_vnd: base } : null,
    data_from: dataFrom,
    /** true = dữ liệu năm nay không bắt đầu từ đầu năm → doanh thu thật có thể cao hơn. */
    partial_year: partial,
    notes: [
      over
        ? "Doanh thu dự báo vượt ngưỡng: chuẩn bị khai thuế theo quý và dùng hóa đơn điện tử. Con số thuế ở đây là ước tính thô theo tỉ lệ trên doanh thu."
        : "Dưới ngưỡng: theo quy định mới thường chỉ cần thông báo doanh thu, chưa phát sinh thuế GTGT/TNCN — hãy kiểm lại với cơ quan thuế.",
      "Sàn có chức năng thanh toán khấu trừ và nộp thuế thay cho người bán; số đã khấu trừ được trừ khi quyết toán. Kiểm phần thuế đã khấu trừ trong file quyết toán của từng sàn.",
      ...(offPlatform > 0 ? ["Doanh thu qua QR MoMo / kênh ngoài sàn không có ai khấu trừ thay: người bán tự kê khai phần này."] : []),
      ...(partial && dataFrom ? [`Dữ liệu năm nay chỉ có từ ${dataFrom.toLocaleDateString("vi-VN")}: doanh thu cả năm thật có thể cao hơn số trên.`] : []),
    ],
    legal_basis: "Nghị quyết 198/2025/QH15 (bỏ thuế khoán từ 01/01/2026); ngưỡng doanh thu theo Nghị định 68/2026/NĐ-CP sửa bởi Nghị định 141/2026/NĐ-CP (theo báo chí — cần đối chiếu văn bản gốc / cơ quan thuế).",
  };
}
