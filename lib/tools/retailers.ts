// Danh sách người bán theo mức tin cậy (docs/02 mục 7.2). Người làm Web & hồ sơ duyệt danh sách này.
// Tier 1: trang chính thức của hãng. Tier 2: nhà bán lẻ lớn có cửa hàng thật. Sàn (tier 1/3/4) xét theo shop, không theo tên miền.

/** path: trang hãng toàn cầu chỉ tính phần Việt Nam (mi.com/in là giá rupee, không phải VND – thấy 01/12). */
export type Retailer = { domain: string; name: string; tier: 1 | 2; readable: boolean; path?: RegExp };

export const RETAILERS: Retailer[] = [
  // Tier 2 – nhà bán lẻ lớn (spike SAA-11, docs/09)
  { domain: "thegioididong.com", name: "Thế Giới Di Động", tier: 2, readable: true },
  { domain: "dienmayxanh.com", name: "Điện Máy Xanh", tier: 2, readable: true },
  { domain: "fptshop.com.vn", name: "FPT Shop", tier: 2, readable: true },
  { domain: "cellphones.com.vn", name: "CellphoneS", tier: 2, readable: true },
  { domain: "hoanghamobile.com", name: "Hoàng Hà Mobile", tier: 2, readable: true },
  { domain: "hasaki.vn", name: "Hasaki", tier: 2, readable: true },
  { domain: "pharmacity.vn", name: "Pharmacity", tier: 2, readable: true },
  { domain: "bachhoaxanh.com", name: "Bách Hóa Xanh", tier: 2, readable: true },
  // Bị chặn khi đọc trang (403 / Cloudflare): chỉ dùng link từ kết quả tìm kiếm, không lấy giá (D30)
  { domain: "nhathuoclongchau.com.vn", name: "Nhà thuốc Long Châu", tier: 2, readable: false },
  { domain: "guardian.com.vn", name: "Guardian", tier: 2, readable: false },
  // Tier 1 – trang chính thức của hãng (bổ sung dần)
  { domain: "mi.com", name: "Xiaomi Việt Nam", tier: 1, readable: true, path: /^\/vn(\/|$)/i },
  { domain: "samsung.com", name: "Samsung Việt Nam", tier: 1, readable: true, path: /^\/vn(\/|$)/i },
  { domain: "apple.com", name: "Apple Việt Nam", tier: 1, readable: true, path: /^\/vn(\/|$)/i },
  { domain: "sony.com.vn", name: "Sony Việt Nam", tier: 1, readable: true },
  { domain: "laroche-posay.vn", name: "La Roche-Posay Việt Nam", tier: 1, readable: true },
];

/** Tiki được tìm qua API riêng (tiki_search) nhưng vẫn cho search_web trả về trang Tiki. */
export const SEARCH_DOMAINS = [...RETAILERS.map((r) => r.domain), "tiki.vn"];
/** Bỏ trang hãng toàn cầu (mi.com, samsung.com, apple.com): kết quả tìm hay toàn trang Mỹ / Ấn Độ chiếm hết chỗ. */
export const LOCAL_SEARCH_DOMAINS = [...RETAILERS.filter((r) => !r.path).map((r) => r.domain), "tiki.vn"];

/** Không đọc trang (D30): trang trống / bị chặn, hoặc điều khoản cấm. */
export const NO_READ_DOMAINS = ["shopee.vn", "tiktok.com", ...RETAILERS.filter((r) => !r.readable).map((r) => r.domain)];

/** Kết quả tìm kiếm không dùng làm nguồn. */
/** Review độc lập (SAA-20): diễn đàn, báo công nghệ / tiêu dùng. Không lấy YouTube: Tavily ưu tiên video mà đoạn trích gần như trống, không tóm tắt khen / chê được. */
export const REVIEW_DOMAINS = ["tinhte.vn", "voz.vn", "genk.vn", "vnreview.vn", "vnexpress.net", "dantri.com.vn", "tuoitre.vn", "thanhnien.vn", "znews.vn", "webtretho.com"];

export const JUNK_DOMAINS = ["tavily.com", "facebook.com", "youtube.com", "tiktok.com", "instagram.com", "pinterest.com", "x.com", "twitter.com"];

export function domainOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\.|^m\./, "");
  } catch {
    return "";
  }
}

export function matchDomain(url: string, list: string[]): string | undefined {
  const h = domainOf(url);
  return list.find((d) => h === d || h.endsWith(`.${d}`));
}

export function retailerOf(url: string): Retailer | undefined {
  const d = matchDomain(url, RETAILERS.map((r) => r.domain));
  const r = d ? RETAILERS.find((x) => x.domain === d) : undefined;
  if (!r?.path) return r;
  try {
    return r.path.test(new URL(url).pathname) ? r : undefined;
  } catch {
    return undefined;
  }
}
