// Nhãn dùng chung cho server và trình duyệt (không kéo theo dữ liệu sản phẩm vào gói của trình duyệt).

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

/** Tên danh mục (bản sao gọn của data/cho-mau/products.json – test kiểm hai bên khớp). */
export const CAT_NAMES: Record<string, string> = {
  "thoi-trang": "Thời trang",
  "giay-dep": "Giày dép",
  "dien-thoai": "Điện thoại",
  "am-thanh": "Tai nghe, loa",
  "phu-kien-so": "Phụ kiện số",
  laptop: "Laptop",
  "nha-bep": "Nhà bếp",
  "gia-dung": "Gia dụng",
  "lam-dep": "Làm đẹp",
  "balo-tui": "Balo, vali",
  "dong-ho": "Đồng hồ",
  "the-thao": "Thể thao",
  gym: "Gym, yoga",
  "da-ngoai": "Dã ngoại",
  "me-be": "Mẹ và bé",
  "do-choi": "Đồ chơi",
  "van-phong-pham": "Văn phòng phẩm",
  "noi-that": "Nội thất, phòng ngủ",
  "trang-tri": "Đèn, trang trí",
  "nha-tam": "Nhà tắm, vệ sinh",
  "cham-soc-ca-nhan": "Chăm sóc cá nhân",
  "suc-khoe": "Sức khỏe",
  "thu-cung": "Thú cưng",
  "an-vat": "Đồ ăn vặt, quà",
  "phu-kien-thoi-trang": "Phụ kiện thời trang",
  "tui-xach": "Túi xách",
  "phu-kien-xe": "Phụ kiện xe",
};

export const catLabel = (k: string) => CAT_NAMES[k] ?? k;
