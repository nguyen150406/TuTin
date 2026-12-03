import { isAdviceRequest } from "@/lib/agent/advice-text";

// Menu trái của người mua (spec 03/12, phương án A): một nguồn nhãn, mô tả, link cho cả menu lẫn tiêu đề trang.
// Bốn mục đầu nằm trên trang chủ `/`, đổi bằng `?muc=` (không tải lại trang); các mục còn lại là trang riêng.

export type HomeSection = "kiem" | "tu_van" | "chuyen_tien" | "doi_tra";
export type BuyerSection = HomeSection | "nguoi_than" | "ho_so" | "ngan_sach" | "da_kiem";
export type BuyerNavItem = { key: BuyerSection; label: string; desc: string; href: string; ai?: boolean };

const ITEMS: Record<BuyerSection, BuyerNavItem> = {
  kiem: { key: "kiem", label: "Kiểm một món", desc: "Dán link, gõ tên hoặc gửi ảnh chụp. TuTin xem có nên mua và mua ở đâu rẻ mà uy tín.", href: "/" },
  tu_van: { key: "tu_van", label: "Tư vấn mua sắm", desc: "Nói cần mua gì, tầm giá bao nhiêu. TuTin chọn 3 món đã thẩm định, hợp hồ sơ của bạn.", href: "/?muc=tu-van", ai: true },
  chuyen_tien: { key: "chuyen_tien", label: "Trước khi chuyển tiền", desc: "Dán đoạn chat hoặc thêm ảnh mã QR. TuTin soi dấu hiệu lừa đảo trước khi bạn bấm chuyển.", href: "/?muc=chuyen-tien" },
  doi_tra: { key: "doi_tra", label: "Đổi trả, khiếu nại", desc: "Kể lại bạn đặt gì và nhận được gì. TuTin chỉ ra chỗ lệch và soạn sẵn khiếu nại.", href: "/?muc=doi-tra" },
  nguoi_than: { key: "nguoi_than", label: "Người thân", desc: "Mời con cháu nhận email khi bạn gặp tin nhắn đáng ngờ.", href: "/nguoi-than" },
  ho_so: { key: "ho_so", label: "Hồ sơ", desc: "Số đo, sở thích để TuTin gợi ý size và tư vấn đúng gu. Chỉ lưu trên máy này.", href: "/ho-so" },
  ngan_sach: { key: "ngan_sach", label: "Ngân sách", desc: "Hạn mức tháng và các khoản đã mua. TuTin nhắc trên từng kết quả.", href: "/ngan-sach" },
  da_kiem: { key: "da_kiem", label: "Đã kiểm", desc: "Các món bạn đã kiểm khi đăng nhập tài khoản TuTin.", href: "/tai-khoan?next=/" },
};

/** Người thân chỉ hiện khi máy chủ gửi được email (familyEnabled). */
export function buyerNav({ family }: { family: boolean }): { group: string; items: BuyerNavItem[] }[] {
  const safety: BuyerSection[] = family ? ["chuyen_tien", "doi_tra", "nguoi_than"] : ["chuyen_tien", "doi_tra"];
  return [
    { group: "Mua hàng", items: [ITEMS.kiem, ITEMS.tu_van] },
    { group: "An toàn", items: safety.map((k) => ITEMS[k]) },
    { group: "Của tôi", items: [ITEMS.ho_so, ITEMS.ngan_sach, ITEMS.da_kiem] },
  ];
}

export function navItem(key: BuyerSection): BuyerNavItem {
  return ITEMS[key];
}

const SLUG: Record<Exclude<HomeSection, "kiem">, string> = { tu_van: "tu-van", chuyen_tien: "chuyen-tien", doi_tra: "doi-tra" };

export function isHomeSection(key: BuyerSection): key is HomeSection {
  return key === "kiem" || key in SLUG;
}

/** `?muc=tu-van` → tu_van; không có / lạ → kiem. */
export function sectionFromSearch(search: string): HomeSection {
  const muc = new URLSearchParams(search).get("muc");
  const hit = (Object.keys(SLUG) as (keyof typeof SLUG)[]).find((k) => SLUG[k] === muc);
  return hit ?? "kiem";
}

export function sectionHref(s: HomeSection): string {
  return s === "kiem" ? "/" : `/?muc=${SLUG[s]}`;
}

/** Ô của mục Tư vấn: "áo khoác cho mẹ" → "Cần mua áo khoác cho mẹ" để máy chủ chạy tư vấn, không kiểm một món. */
export function adviceInput(text: string): string {
  const t = text.trim();
  if (!t || /https?:\/\/|\b[a-z0-9-]+\.(vn|com|net)\//i.test(t) || isAdviceRequest(t)) return t;
  return `Cần mua ${t}`;
}

/** Dải menu cuộn ngang (điện thoại): vị trí cuộn để mục đang mở lọt vào khung nhìn; đã thấy trọn thì giữ nguyên. */
export function stripScroll(scrollLeft: number, viewWidth: number, itemLeft: number, itemWidth: number, pad = 16): number {
  if (itemLeft >= scrollLeft && itemLeft + itemWidth <= scrollLeft + viewWidth) return scrollLeft;
  return Math.max(0, itemLeft - pad);
}

/**
 * Trang chủ vừa hiện (lần đầu, hoặc Next hiện lại trang cũ còn giữ trạng thái khi quay về từ trang khác):
 * `?q=` chạy ngay; `?id=` lấy lại lượt đang có; còn lại về ô nhập của mục theo `?muc=` (bỏ kết quả cũ còn trong bộ nhớ).
 */
export function homeEntry(search: string): { kind: "q"; q: string } | { kind: "resume" | "fresh"; section: HomeSection } {
  const sp = new URLSearchParams(search);
  const q = sp.get("q")?.trim();
  if (q) return { kind: "q", q };
  return { kind: sp.get("id") ? "resume" : "fresh", section: sectionFromSearch(search) };
}
