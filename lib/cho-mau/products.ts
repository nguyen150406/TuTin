import file from "@/data/cho-mau/products.json";

// Hàng bày bán trên Chợ Mẫu (sàn mô phỏng): dữ liệu sản phẩm thật lấy từ Tiki (scripts/cho-mau/crawl-tiki.mjs),
// gồm tên, giá lúc lấy, ảnh (CDN Tiki), phân loại, thông số. Người bán thật KHÔNG hiển thị: mỗi món gán một shop hư cấu.

export type OptionValue = { label: string; img?: string };
export type ProductOption = { name: string; values: OptionValue[] };

export type Product = {
  id: string;
  name: string;
  brand?: string;
  cat: string;
  price: number;
  list_price?: number;
  rating?: number;
  reviews: number;
  sold: number;
  /** Ảnh đại diện (đường dẫn trên CDN Tiki, xem imgUrl). */
  img: string;
  gallery: string[];
  options: ProductOption[];
  specs: [string, string][];
  about?: string;
  /** url_key trên tiki.vn – để TuTin kiểm món gốc. */
  tiki?: string;
};

export type Category = { key: string; name: string };

type ProductsFile = { source: string; fetched_at: string; categories: Category[]; products: Product[] };

const data = file as unknown as ProductsFile;

export const CATEGORIES: Category[] = data.categories;
export const PRODUCTS: Product[] = data.products;
export const PRODUCTS_FETCHED_AT = data.fetched_at;

const byId = new Map(PRODUCTS.map((p) => [p.id, p]));
export const productById = (id: string) => byId.get(id);

/** Shop hư cấu theo danh mục – không trùng tên người bán / chuỗi bán lẻ có thật. */
const SHOPS: Record<string, string[]> = {
  "thoi-trang": ["Tiệm Áo Mộc", "Xưởng May Cỏ Lau", "Nhà Vải Sợi Gai"],
  "giay-dep": ["Giày Dép Bước Êm", "Tiệm Giày Phố Nhỏ"],
  "dien-thoai": ["Điện Thoại Sao Mai", "Máy Tốt Bình Minh"],
  "am-thanh": ["Phụ Kiện Số Bình An", "Âm Thanh Gió Nam"],
  "phu-kien-so": ["Phụ Kiện Số Bình An", "Linh Kiện Ngõ Mười"],
  laptop: ["Máy Tính Ba Lá", "Laptop Đồi Thông"],
  "nha-bep": ["Gia Dụng Nhà Nam", "Bếp Ấm Cô Ba"],
  "gia-dung": ["Gia Dụng Nhà Nam", "Điện Máy Bến Đò"],
  "lam-dep": ["Tiệm Đẹp Mỗi Ngày", "Mỹ Phẩm Hoa Sen Nhỏ"],
  "balo-tui": ["Balo Lữ Khách", "Túi Xách Chim Sẻ"],
  "dong-ho": ["Đồng Hồ Kim Giây", "Tiệm Giờ Xưa"],
  "the-thao": ["Thể Thao Chạy Sớm", "Đồ Tập Bền Bỉ"],
};

export function shopFor(p: Pick<Product, "id" | "cat">): string {
  const pool = SHOPS[p.cat] ?? ["Tạp Hóa Chợ Mẫu"];
  const n = [...p.id].reduce((s, ch) => (s * 31 + ch.charCodeAt(0)) % 1_000_003, 7);
  return pool[n % pool.length];
}

/** Hạn gửi yêu cầu trả hàng (ngày) theo danh mục – chính sách của sàn mô phỏng. */
export function returnDaysFor(cat: string): number {
  return ["thoi-trang", "giay-dep", "balo-tui", "the-thao"].includes(cat) ? 15 : 7;
}

export const discountOf = (p: Pick<Product, "price" | "list_price">) => (p.list_price && p.list_price > p.price ? Math.round((1 - p.price / p.list_price) * 100) : 0);

/** Thẻ sản phẩm gọn cho trang danh sách (gửi xuống trình duyệt để tìm / lọc tại chỗ). */
export type ProductCard = Pick<Product, "id" | "name" | "cat" | "price" | "list_price" | "rating" | "sold" | "img"> & { brand?: string };

export const toCard = (p: Product): ProductCard => ({ id: p.id, name: p.name, cat: p.cat, price: p.price, list_price: p.list_price, rating: p.rating, sold: p.sold, img: p.img, brand: p.brand });

/** Món cùng danh mục, gần giá nhất. */
export function similarTo(p: Product, n = 8): Product[] {
  return PRODUCTS.filter((x) => x.cat === p.cat && x.id !== p.id)
    .sort((a, b) => Math.abs(a.price - p.price) - Math.abs(b.price - p.price))
    .slice(0, n);
}
