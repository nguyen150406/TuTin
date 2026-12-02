// Chợ Mẫu – sàn thương mại điện tử MÔ PHỎNG để thử TuTin làm thay người mua (không có hàng thật, không thanh toán thật).
// Đơn hàng là dữ liệu mẫu cố định; ngày giao tính lùi từ hôm nay để bản demo luôn có đơn còn hạn / quá hạn.
// Tên shop, tên hàng là hư cấu, không gắn với thương hiệu hay sàn thật nào.

export const STORE_NAME = "Chợ Mẫu";

export type Illo = "shirt" | "headphones" | "fryer" | "bag";

export type CatalogOrder = {
  id: string;
  code: string;
  product: string;
  illo: Illo;
  shop: string;
  price_vnd: number;
  /** Phân loại đã chọn khi đặt: [thuộc tính, giá trị]. */
  variant: [string, string][];
  /** Trong hộp gồm (để đối chiếu giao thiếu). */
  includes?: string[];
  delivered_days_ago: number;
  return_days: number;
};

export const CATALOG: CatalogOrder[] = [
  { id: "cm24051", code: "CM24051", product: "Áo thun cotton unisex", illo: "shirt", shop: "Tiệm Áo Mộc", price_vnd: 189_000, variant: [["Màu", "Đen"], ["Size", "L"]], delivered_days_ago: 2, return_days: 15 },
  { id: "cm24037", code: "CM24037", product: "Tai nghe không dây nhét tai", illo: "headphones", shop: "Phụ Kiện Số Bình An", price_vnd: 450_000, variant: [["Màu", "Trắng"]], includes: ["Tai nghe", "Hộp sạc", "Cáp sạc"], delivered_days_ago: 4, return_days: 7 },
  { id: "cm23990", code: "CM23990", product: "Nồi chiên không dầu 4,5 lít", illo: "fryer", shop: "Gia Dụng Nhà Nam", price_vnd: 1_290_000, variant: [["Dung tích", "4,5 lít"]], includes: ["Thân nồi", "Khay chiên", "Sách hướng dẫn"], delivered_days_ago: 9, return_days: 15 },
  { id: "cm23912", code: "CM23912", product: "Túi vải canvas", illo: "bag", shop: "Tiệm Áo Mộc", price_vnd: 129_000, variant: [["Màu", "Kem"]], delivered_days_ago: 21, return_days: 15 },
];

/** Ngày YYYY-MM-DD theo giờ Việt Nam. */
export function vnDate(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(d);
}

export function addDaysIso(iso: string, days: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

export type Order = Omit<CatalogOrder, "delivered_days_ago"> & {
  delivered_at: string;
  /** Ngày cuối được gửi yêu cầu trả hàng (tính cả ngày này). */
  return_until: string;
  returnable: boolean;
};

export function orderAt(o: CatalogOrder, now: Date): Order {
  const today = vnDate(now);
  const delivered_at = addDaysIso(today, -o.delivered_days_ago);
  const return_until = addDaysIso(delivered_at, o.return_days);
  return {
    id: o.id,
    code: o.code,
    product: o.product,
    illo: o.illo,
    shop: o.shop,
    price_vnd: o.price_vnd,
    variant: o.variant,
    includes: o.includes,
    return_days: o.return_days,
    delivered_at,
    return_until,
    returnable: return_until >= today,
  };
}

export function findOrder(id: string, now: Date): Order | undefined {
  const o = CATALOG.find((x) => x.id === id);
  return o ? orderAt(o, now) : undefined;
}

export function listOrders(now: Date): Order[] {
  return CATALOG.map((o) => orderAt(o, now));
}

/** "Màu: Đen · Size: L" */
export const variantText = (o: Pick<CatalogOrder, "variant">) => o.variant.map(([k, v]) => `${k}: ${v}`).join(" · ");

export const REASONS = {
  giao_sai: "Nhận sai sản phẩm / phân loại",
  hang_loi: "Hàng lỗi, không hoạt động",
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
