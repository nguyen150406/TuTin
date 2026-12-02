// Giá, phí giao, voucher của Chợ Mẫu (sàn mô phỏng). Hàm thuần: trình duyệt dùng để hiện tạm tính,
// server dùng lại đúng hàm này lúc đặt hàng nên số tiền hai bên luôn khớp.

export const SHIPPING = {
  tieu_chuan: { label: "Giao tiêu chuẩn", fee: 16_500, note: "Sàn mô phỏng: giao xong sau khoảng 1 phút", freeFrom: 300_000 },
  hoa_toc: { label: "Giao hỏa tốc", fee: 30_000, note: "Sàn mô phỏng: giao xong sau khoảng 20 giây", freeFrom: undefined },
} as const;
export type ShippingMethod = keyof typeof SHIPPING;

export const PAYMENTS = {
  vi_mo_phong: { label: "Ví Chợ Mẫu (mô phỏng)", note: "Không trừ tiền thật" },
  cod: { label: "Thanh toán khi nhận hàng", note: "Mô phỏng, không thu tiền thật" },
} as const;
export type PaymentMethod = keyof typeof PAYMENTS;

type Voucher = { code: string; label: string; minSubtotal: number; kind: "percent" | "fixed" | "freeship"; value: number; cap?: number };

export const VOUCHERS: Voucher[] = [
  { code: "CHOMAU10", label: "Giảm 10%, tối đa 50.000đ cho giỏ từ 150.000đ", minSubtotal: 150_000, kind: "percent", value: 10, cap: 50_000 },
  { code: "TUTIN50K", label: "Giảm 50.000đ cho giỏ từ 500.000đ", minSubtotal: 500_000, kind: "fixed", value: 50_000 },
  { code: "FREESHIP", label: "Miễn phí giao hàng mọi đơn", minSubtotal: 0, kind: "freeship", value: 0 },
];

export type QuoteLine = { unit_price: number; quantity: number };
export type QuotedLine = { subtotal: number; shipping: number; discount: number; total: number };
export type Quote = { lines: QuotedLine[]; subtotal: number; shipping: number; discount: number; total: number; voucher?: Voucher; voucher_error?: string };

const vnd = (n: number) => `${n.toLocaleString("de-DE")}đ`;

export function findVoucher(code: string | undefined): Voucher | undefined {
  const c = code?.trim().toUpperCase();
  return c ? VOUCHERS.find((v) => v.code === c) : undefined;
}

/**
 * Báo giá một lần thanh toán: mỗi dòng giỏ thành một đơn (như sàn thật tách đơn theo món/shop),
 * mỗi đơn tính phí giao riêng (đơn tiêu chuẩn từ 300.000đ được miễn phí). Voucher áp cho cả giỏ,
 * phần giảm chia cho các đơn theo tỉ lệ tiền hàng (đơn cuối nhận phần lẻ).
 */
export function quote(lines: QuoteLine[], method: ShippingMethod, voucherCode?: string): Quote {
  const ship = SHIPPING[method];
  const base = lines.map((l) => {
    const subtotal = l.unit_price * l.quantity;
    const shipping = ship.freeFrom !== undefined && subtotal >= ship.freeFrom ? 0 : ship.fee;
    return { subtotal, shipping };
  });
  const subtotal = base.reduce((s, l) => s + l.subtotal, 0);
  let voucher_error: string | undefined;
  let voucher = voucherCode?.trim() ? findVoucher(voucherCode) : undefined;
  if (voucherCode?.trim() && !voucher) voucher_error = "Mã không đúng hoặc đã hết hạn";
  if (voucher && subtotal < voucher.minSubtotal) {
    voucher_error = `Mã ${voucher.code} cần giỏ từ ${vnd(voucher.minSubtotal)}`;
    voucher = undefined;
  }
  if (voucher?.kind === "freeship") base.forEach((l) => (l.shipping = 0));
  const totalDiscount = !voucher || voucher.kind === "freeship" ? 0 : Math.min(subtotal, voucher.kind === "percent" ? Math.min(Math.round((subtotal * voucher.value) / 100), voucher.cap ?? Infinity) : voucher.value);
  let left = totalDiscount;
  const out = base.map((l, i) => {
    const d = i === base.length - 1 ? left : Math.floor((totalDiscount * l.subtotal) / Math.max(subtotal, 1));
    left -= d;
    return { subtotal: l.subtotal, shipping: l.shipping, discount: d, total: l.subtotal + l.shipping - d };
  });
  return {
    lines: out,
    subtotal,
    shipping: out.reduce((s, l) => s + l.shipping, 0),
    discount: totalDiscount,
    total: out.reduce((s, l) => s + l.total, 0),
    voucher,
    voucher_error,
  };
}

/** Mốc trạng thái đơn (giây sau khi đặt) theo cách giao – sàn mô phỏng nén thời gian để thử nhanh. */
export const STATUS_AFTER_S: Record<ShippingMethod, { xac_nhan: number; dang_giao: number; da_giao: number }> = {
  tieu_chuan: { xac_nhan: 15, dang_giao: 30, da_giao: 60 },
  hoa_toc: { xac_nhan: 5, dang_giao: 10, da_giao: 20 },
};
