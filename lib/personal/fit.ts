import { ageGroup, type AgeGroup, type Profile } from "./profile";

// Món có hợp người dùng không (giới tính, độ tuổi, sở thích) – luật trên tên sản phẩm, không cần model.

export type Gender = "nam" | "nu" | "unisex";

/** Giới tính món hàng nhắm tới, đọc từ tên ("Áo thun nữ", "Giày nam", "unisex"). "Việt Nam", "Nam Định" không tính. */
export function productGender(name: string): Gender | undefined {
  const t = name.toLowerCase();
  if (/unisex|nam\s*[-–/&,]?\s*nữ|nữ\s*[-–/&,]?\s*nam|cặp đôi|couple/u.test(t)) return "unisex";
  const nu = /(?<![\p{L}])(nữ|women|woman|girl|bé gái|phụ nữ|mẹ bầu|bà bầu|váy|đầm)(?![\p{L}])/u.test(t);
  const nam = /(?<![\p{L}])(nam|men|man|boy|bé trai)(?![\p{L}])(?!\s*(định|bộ|mỹ|phi|á|cực|kinh|hàn|sơn))/u.test(t.replace(/việt\s+nam|miền\s+nam|phương\s+nam|hướng\s+nam/gu, ""));
  if (nu && nam) return "unisex";
  return nu ? "nu" : nam ? "nam" : undefined;
}

export type AgeTarget = "tre_em" | "lon_tuoi";
export function productAge(name: string): AgeTarget | undefined {
  const t = name.toLowerCase();
  if (/(?<![\p{L}])(trẻ em|cho bé|bé trai|bé gái|em bé|sơ sinh|trẻ sơ sinh|kid|kids|baby|học sinh tiểu học|mầm non)(?![\p{L}])/u.test(t)) return "tre_em";
  if (/(?<![\p{L}])(người già|người cao tuổi|trung niên|người lớn tuổi|ông bà)(?![\p{L}])/u.test(t)) return "lon_tuoi";
  return undefined;
}

/** false = rõ ràng không hợp (khác giới tính, sai độ tuổi). undefined/true = không loại. */
export function fitsProfile(name: string, p: Profile | undefined, opts: { gender?: Gender; age?: AgeGroup } = {}): boolean {
  const g = opts.gender ?? p?.gender;
  const pg = productGender(name);
  if (g && g !== "unisex" && pg && pg !== "unisex" && pg !== g) return false;
  const age = opts.age ?? (p ? ageGroup(p) : undefined);
  const pa = productAge(name);
  if (pa === "tre_em" && age && age !== "tre_em") return false;
  if (age === "tre_em" && pa === "lon_tuoi") return false;
  return true;
}

/** Danh mục nên ưu tiên theo hồ sơ (cho "Dành cho bạn"). */
export function preferredCategories(p: Profile): string[] {
  const out: string[] = [];
  const by: Record<string, string[]> = {
    "Công nghệ": ["am-thanh", "phu-kien-so", "dien-thoai", "laptop"],
    "Thể thao": ["the-thao", "gym", "giay-dep"],
    "Làm đẹp": ["lam-dep", "cham-soc-ca-nhan"],
    "Nấu ăn": ["nha-bep", "gia-dung"],
    "Nhà cửa": ["noi-that", "trang-tri", "nha-tam", "gia-dung"],
    "Du lịch": ["balo-tui", "da-ngoai", "phu-kien-thoi-trang"],
    "Đọc sách": ["van-phong-pham", "trang-tri"],
    "Thú cưng": ["thu-cung"],
    "Con nhỏ": ["me-be", "do-choi"],
    "Sức khỏe": ["suc-khoe", "gym", "cham-soc-ca-nhan"],
  };
  for (const i of p.interests ?? []) out.push(...(by[i] ?? []));
  const g = ageGroup(p);
  if (g === "thanh_nien") out.push("thoi-trang", "am-thanh", "phu-kien-so");
  if (g === "trung_nien") out.push("nha-bep", "gia-dung", "suc-khoe");
  if (g === "lon_tuoi") out.push("suc-khoe", "gia-dung", "cham-soc-ca-nhan");
  if (!out.length) out.push("thoi-trang", "am-thanh", "nha-bep");
  return [...new Set(out)];
}
