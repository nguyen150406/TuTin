// Các sàn người bán đang bán. Tên sàn chỉ để người bán gắn nhãn dữ liệu của chính họ; không dùng logo của sàn.

// "momo" = tiền khách trả thẳng qua mã QR MoMo của shop (bán qua Facebook, Zalo, tại chỗ…): không qua sàn nên sàn
// không khấu trừ thuế thay, người bán tự kê khai phần này.
export const CHANNEL_KEYS = ["shopee", "tiktok", "lazada", "tiki", "momo", "khac"] as const;
export type Channel = (typeof CHANNEL_KEYS)[number];

export const CHANNELS: Record<Channel, { name: string; color: string; marketplace: boolean }> = {
  shopee: { name: "Shopee", color: "#e8562f", marketplace: true },
  tiktok: { name: "TikTok Shop", color: "#1d2a33", marketplace: true },
  lazada: { name: "Lazada", color: "#3b3fb6", marketplace: true },
  tiki: { name: "Tiki", color: "#0b74c4", marketplace: true },
  momo: { name: "QR MoMo (ngoài sàn)", color: "#a50064", marketplace: false },
  khac: { name: "Kênh khác", color: "#7b8791", marketplace: false },
};

export const isChannel = (s: unknown): s is Channel => typeof s === "string" && (CHANNEL_KEYS as readonly string[]).includes(s);

export const ORDER_STATUSES = ["hoan_thanh", "dang_xu_ly", "huy", "tra_hang"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export const STATUS_LABEL: Record<OrderStatus, string> = { hoan_thanh: "Hoàn thành", dang_xu_ly: "Đang xử lý", huy: "Đã hủy", tra_hang: "Trả hàng / hoàn tiền" };

/** Biểu phí của một sàn (tỉ lệ trên tiền hàng). Trường trống = chưa khai (suy từ file quyết toán nếu có). */
export type FeeSchedule = {
  commission_pct: number | null;
  payment_pct: number | null;
  payment_fixed_vnd: number | null;
  service_pct: number | null;
  service_cap_vnd: number | null;
  seller_pays_shipping: boolean;
};

/** Phí lẽ ra phải trả theo biểu phí cho một đơn hoàn thành có tiền hàng `gross`. */
export function feesFor(f: FeeSchedule, gross: number) {
  const commission = Math.round(gross * (f.commission_pct ?? 0));
  const payment = Math.round(gross * (f.payment_pct ?? 0) + (f.payment_fixed_vnd ?? 0));
  const service = f.service_pct ? Math.min(f.service_cap_vnd || Infinity, Math.round(gross * f.service_pct)) : 0;
  return { commission, payment, service, total: commission + payment + service };
}
