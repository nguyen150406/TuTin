// Chợ Mẫu – sàn thương mại điện tử MÔ PHỎNG để thử TuTin làm thay người mua (không thanh toán thật, không giao hàng thật).
// Hàng là dữ liệu sản phẩm thật lấy từ Tiki (products.ts); shop là tên hư cấu.
// Đơn có hai loại: đơn mẫu cố định (ngày giao tính lùi từ hôm nay để bản demo luôn có đơn còn hạn / quá hạn)
// và đơn người dùng tự đặt (sàn "giao ngay" để thử đổi trả).

import { STATUS_AFTER_S, type PaymentMethod, type ShippingMethod } from "./pricing";
import { productById, returnDaysFor, shopFor } from "./products";

export const STORE_NAME = "Chợ Mẫu";

type SampleOrder = {
  id: string;
  code: string;
  product_id: string;
  /** Phân loại đã chọn khi đặt: [thuộc tính, giá trị]. */
  variant: [string, string][];
  /** Trong hộp gồm (để đối chiếu giao thiếu). */
  includes?: string[];
  delivered_days_ago: number;
  return_days: number;
};

export const SAMPLE_ORDERS: SampleOrder[] = [
  { id: "cm24051", code: "CM24051", product_id: "277880869", variant: [["Bảng Màu", "Đen"], ["Kích cỡ", "L"]], delivered_days_ago: 2, return_days: 15 },
  { id: "cm24037", code: "CM24037", product_id: "279323604", variant: [["Màu", "Trắng"]], includes: ["Tai nghe", "Hộp sạc", "Cáp sạc", "Nút tai dự phòng"], delivered_days_ago: 4, return_days: 7 },
  { id: "cm23990", code: "CM23990", product_id: "278720408", variant: [["Màu", "Màu Trắng"]], includes: ["Thân nồi", "Lòng nồi", "Muỗng xới cơm", "Cốc đong gạo"], delivered_days_ago: 3, return_days: 7 },
  { id: "cm23912", code: "CM23912", product_id: "277499986", variant: [["Màu sắc", "Xanh dương"]], delivered_days_ago: 21, return_days: 15 },
];

/** Ngày YYYY-MM-DD theo giờ Việt Nam. */
export function vnDate(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(d);
}

export function addDaysIso(iso: string, days: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

export type OrderStatus = "cho_xac_nhan" | "da_xac_nhan" | "dang_giao" | "da_giao" | "da_huy";
export type OrderStep = { code: OrderStatus; label: string; at: string };

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  cho_xac_nhan: "Chờ shop xác nhận",
  da_xac_nhan: "Shop đã xác nhận, đang chuẩn bị hàng",
  dang_giao: "Đang giao hàng",
  da_giao: "Giao hàng thành công",
  da_huy: "Đã hủy",
};

export type Order = {
  /** Mã trong URL / API: "cm24051" (đơn mẫu, 5 số) hoặc "cm482913" (đơn tự đặt, 6 số). */
  id: string;
  code: string;
  product_id: string;
  product: string;
  /** Ảnh sản phẩm (đường dẫn CDN, xem imgUrl). */
  image?: string;
  shop: string;
  /** Danh mục sản phẩm (để tính chi tiêu theo danh mục). */
  cat: string;
  /** Đơn giá. */
  price_vnd: number;
  quantity: number;
  subtotal_vnd: number;
  shipping_vnd: number;
  discount_vnd: number;
  total_vnd: number;
  shipping_method: ShippingMethod;
  payment_method: PaymentMethod;
  voucher?: string;
  /** Các đơn đặt cùng một lần thanh toán có chung mã này. */
  checkout_id?: string;
  variant: [string, string][];
  includes?: string[];
  return_days: number;
  /** Ngày đặt (YYYY-MM-DD) và thời điểm đặt (ISO). */
  ordered_at: string;
  created_at: string;
  /** Ngày giao (dự kiến, hoặc đã giao khi status = da_giao). */
  delivered_at: string;
  /** Ngày cuối được gửi yêu cầu trả hàng (tính cả ngày này). */
  return_until: string;
  status: OrderStatus;
  status_label: string;
  steps: OrderStep[];
  /** Còn hủy được (shop chưa giao cho đơn vị vận chuyển). */
  can_cancel: boolean;
  cancel_reason?: string;
  received: boolean;
  /** Đã giao và còn trong hạn trả hàng. */
  returnable: boolean;
  /** Đơn mẫu có sẵn (không phải người dùng tự đặt). */
  sample: boolean;
};

/** Đơn người dùng tự đặt (bảng cho_mau_orders). */
export type OrderRow = {
  id: string;
  code: string;
  buyer_hash: string;
  product_id: string;
  variant: [string, string][];
  quantity: number;
  price_vnd: number;
  shipping_vnd: number;
  discount_vnd: number;
  shipping_method: ShippingMethod;
  payment_method: PaymentMethod;
  voucher: string | null;
  checkout_id: string | null;
  created_at: Date;
  cancelled_at: Date | null;
  cancel_reason: string | null;
  received_at: Date | null;
};

export const ORDER_ID_RE = /^cm\d{5,6}$/;

const iso = (t: number) => new Date(t).toISOString();

function product(id: string) {
  const p = productById(id);
  return { product: p?.name ?? "Sản phẩm đã ngừng bán", image: p?.img, shop: p ? shopFor(p) : "Chợ Mẫu", cat: p?.cat ?? "", price: p?.price };
}

export function sampleOrderAt(s: SampleOrder, now: Date): Order {
  const today = vnDate(now);
  const delivered_at = addDaysIso(today, -s.delivered_days_ago);
  const ordered_at = addDaysIso(delivered_at, -2);
  const p = product(s.product_id);
  const price = p.price ?? 0;
  const return_until = addDaysIso(delivered_at, s.return_days);
  const at = (d: string, h: number) => `${d}T${String(h - 7).padStart(2, "0")}:00:00.000Z`;
  return {
    id: s.id,
    code: s.code,
    product_id: s.product_id,
    product: p.product,
    image: p.image,
    shop: p.shop,
    cat: p.cat,
    price_vnd: price,
    quantity: 1,
    subtotal_vnd: price,
    shipping_vnd: 0,
    discount_vnd: 0,
    total_vnd: price,
    shipping_method: "tieu_chuan",
    payment_method: "vi_mo_phong",
    variant: s.variant,
    includes: s.includes,
    return_days: s.return_days,
    ordered_at,
    created_at: at(ordered_at, 9),
    delivered_at,
    return_until,
    status: "da_giao",
    status_label: ORDER_STATUS_LABEL.da_giao,
    steps: [
      { code: "cho_xac_nhan", label: "Đã đặt hàng", at: at(ordered_at, 9) },
      { code: "da_xac_nhan", label: ORDER_STATUS_LABEL.da_xac_nhan, at: at(ordered_at, 10) },
      { code: "dang_giao", label: ORDER_STATUS_LABEL.dang_giao, at: at(addDaysIso(ordered_at, 1), 8) },
      { code: "da_giao", label: ORDER_STATUS_LABEL.da_giao, at: at(delivered_at, 15) },
    ],
    can_cancel: false,
    received: true,
    returnable: return_until >= today,
    sample: true,
  };
}

export function orderFromRow(r: OrderRow, now: Date): Order {
  const p = product(r.product_id);
  const t0 = r.created_at.getTime();
  const after = STATUS_AFTER_S[r.shipping_method] ?? STATUS_AFTER_S.tieu_chuan;
  const all: OrderStep[] = [
    { code: "cho_xac_nhan", label: "Đã đặt hàng", at: iso(t0) },
    { code: "da_xac_nhan", label: ORDER_STATUS_LABEL.da_xac_nhan, at: iso(t0 + after.xac_nhan * 1000) },
    { code: "dang_giao", label: ORDER_STATUS_LABEL.dang_giao, at: iso(t0 + after.dang_giao * 1000) },
    { code: "da_giao", label: ORDER_STATUS_LABEL.da_giao, at: iso(t0 + after.da_giao * 1000) },
  ];
  const cut = r.cancelled_at ? r.cancelled_at.getTime() : now.getTime();
  const steps = all.filter((s) => Date.parse(s.at) <= cut);
  if (r.cancelled_at) steps.push({ code: "da_huy", label: r.cancel_reason ? `Đã hủy: ${r.cancel_reason}` : "Đã hủy", at: iso(r.cancelled_at.getTime()) });
  const status = steps.at(-1)!.code;
  const delivered_at = vnDate(new Date(t0 + after.da_giao * 1000));
  const return_days = returnDaysFor(p.cat);
  const return_until = addDaysIso(delivered_at, return_days);
  const subtotal = r.price_vnd * r.quantity;
  return {
    id: r.code.toLowerCase(),
    code: r.code,
    product_id: r.product_id,
    product: p.product,
    image: p.image,
    shop: p.shop,
    cat: p.cat,
    price_vnd: r.price_vnd,
    quantity: r.quantity,
    subtotal_vnd: subtotal,
    shipping_vnd: r.shipping_vnd,
    discount_vnd: r.discount_vnd,
    total_vnd: subtotal + r.shipping_vnd - r.discount_vnd,
    shipping_method: r.shipping_method,
    payment_method: r.payment_method,
    voucher: r.voucher ?? undefined,
    checkout_id: r.checkout_id ?? undefined,
    variant: r.variant,
    return_days,
    ordered_at: vnDate(r.created_at),
    created_at: iso(t0),
    delivered_at,
    return_until,
    status,
    status_label: steps.at(-1)!.label,
    steps,
    can_cancel: status === "cho_xac_nhan" || status === "da_xac_nhan",
    cancel_reason: r.cancel_reason ?? undefined,
    received: Boolean(r.received_at),
    returnable: status === "da_giao" && return_until >= vnDate(now),
    sample: false,
  };
}

export const listSampleOrders = (now: Date): Order[] => SAMPLE_ORDERS.map((s) => sampleOrderAt(s, now));

/** "Màu: Đen · Size: L" */
export const variantText = (o: Pick<Order, "variant">) => o.variant.map(([k, v]) => `${k}: ${v}`).join(" · ");

export { REASONS, RESOLUTIONS, type Reason, type Resolution } from "./labels";
