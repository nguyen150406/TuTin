// Chợ Mẫu – sàn thương mại điện tử MÔ PHỎNG để thử TuTin làm thay người mua (không thanh toán thật, không giao hàng thật).
// Hàng là dữ liệu sản phẩm thật lấy từ Tiki (products.ts); shop là tên hư cấu.
// Đơn có hai loại: đơn mẫu cố định (ngày giao tính lùi từ hôm nay để bản demo luôn có đơn còn hạn / quá hạn)
// và đơn người dùng tự đặt (sàn "giao ngay" để thử đổi trả).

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

export type Order = {
  /** Mã trong URL / API: "cm24051" (đơn mẫu, 5 số) hoặc "cm482913" (đơn tự đặt, 6 số). */
  id: string;
  code: string;
  product_id: string;
  product: string;
  /** Ảnh sản phẩm (đường dẫn CDN, xem imgUrl). */
  image?: string;
  shop: string;
  price_vnd: number;
  variant: [string, string][];
  includes?: string[];
  return_days: number;
  ordered_at: string;
  delivered_at: string;
  /** Ngày cuối được gửi yêu cầu trả hàng (tính cả ngày này). */
  return_until: string;
  returnable: boolean;
  /** Đơn mẫu có sẵn (không phải người dùng tự đặt). */
  sample: boolean;
};

/** Đơn người dùng tự đặt (bảng cho_mau_orders). */
export type OrderRow = { id: string; code: string; buyer_hash: string; product_id: string; variant: [string, string][]; price_vnd: number; created_at: Date };

export const ORDER_ID_RE = /^cm\d{5,6}$/;

function build(o: Omit<Order, "product" | "image" | "shop" | "return_until" | "returnable">, today: string, price?: number): Order {
  const p = productById(o.product_id);
  const return_until = addDaysIso(o.delivered_at, o.return_days);
  return {
    ...o,
    product: p?.name ?? "Sản phẩm đã ngừng bán",
    image: p?.img,
    shop: p ? shopFor(p) : "Chợ Mẫu",
    price_vnd: price ?? p?.price ?? o.price_vnd,
    return_until,
    returnable: return_until >= today,
  };
}

export function sampleOrderAt(s: SampleOrder, now: Date): Order {
  const today = vnDate(now);
  const delivered_at = addDaysIso(today, -s.delivered_days_ago);
  return build(
    { id: s.id, code: s.code, product_id: s.product_id, price_vnd: 0, variant: s.variant, includes: s.includes, return_days: s.return_days, ordered_at: addDaysIso(delivered_at, -2), delivered_at, sample: true },
    today,
  );
}

export function orderFromRow(r: Pick<OrderRow, "code" | "product_id" | "variant" | "price_vnd" | "created_at">, now: Date): Order {
  const day = vnDate(r.created_at);
  const p = productById(r.product_id);
  return build(
    { id: r.code.toLowerCase(), code: r.code, product_id: r.product_id, price_vnd: r.price_vnd, variant: r.variant, return_days: returnDaysFor(p?.cat ?? ""), ordered_at: day, delivered_at: day, sample: false },
    vnDate(now),
    r.price_vnd,
  );
}

export const listSampleOrders = (now: Date): Order[] => SAMPLE_ORDERS.map((s) => sampleOrderAt(s, now));

/** "Màu: Đen · Size: L" */
export const variantText = (o: Pick<Order, "variant">) => o.variant.map(([k, v]) => `${k}: ${v}`).join(" · ");

export const REASONS = {
  giao_sai: "Nhận sai sản phẩm / phân loại",
  hang_loi: "Hàng lỗi, hư hỏng",
  thieu_hang: "Giao thiếu hàng / phụ kiện",
  khac_mo_ta: "Hàng khác mô tả",
  khac: "Lý do khác",
} as const;
export type Reason = keyof typeof REASONS;

export const RESOLUTIONS = {
  doi_hang: "Đổi đúng sản phẩm",
  hoan_tien: "Trả hàng, hoàn tiền",
} as const;
export type Resolution = keyof typeof RESOLUTIONS;
