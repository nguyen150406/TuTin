import { TtlCache } from "./cache";
import { FetchError, safeFetch, type SafeFetchOptions } from "./http";
import { matchDomain, NO_READ_DOMAINS } from "./retailers";

// Công cụ read_page (SAA-19, D30). Có ld+json Product → dữ liệu có cấu trúc (tên, giá, điểm);
// không có → chữ trang đã làm sạch, cắt ~3.000 ký tự. Không đọc Shopee / TikTok / trang hay chặn.

export type PageProduct = {
  name?: string;
  price_vnd?: number;
  max_price_vnd?: number;
  rating?: number;
  review_count?: number;
  brand?: string;
  in_stock?: boolean;
};

export type PageResult = {
  url: string;
  status: number;
  title?: string;
  product?: PageProduct;
  /** Chữ trên trang (đã bỏ script / style / thẻ), để kiểm chứng giá có xuất hiện trong trang. */
  text: string;
  /** Chữ dài hơn (≤ 15.000 ký tự) – chỉ lưu làm bằng chứng cho TryOn (bảng size hay nằm cuối trang), không gửi model. */
  long_text?: string;
  /** Ảnh sản phẩm từ ld+json / og:image (https, tối đa 4). */
  images?: string[];
  fetched_at: string;
};

export class PageError extends Error {
  constructor(
    message: string,
    readonly code: "khong_doc_ten_mien_nay" | "bi_chan" | "het_gio" | "khong_phai_html" | "loi_tai",
  ) {
    super(message);
  }
}

const TEXT_LIMIT = 3000;
const LONG_TEXT_LIMIT = 15_000;

/** Ảnh sản phẩm: ld+json Product.image (chuỗi / mảng / ImageObject) rồi og:image. Chỉ https. */
export function extractImages(html: string, pageUrl: string): string[] | undefined {
  const found: string[] = [];
  const push = (v: unknown) => {
    if (typeof v === "string") found.push(v);
    else if (Array.isArray(v)) v.forEach(push);
    else if (v && typeof v === "object" && typeof (v as Ld).url === "string") found.push((v as Ld).url as string);
  };
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const ld = findProduct(JSON.parse(m[1].trim()));
      if (ld) push(ld.image);
    } catch {
      continue;
    }
  }
  const og = html.match(/<meta[^>]+property=["']og:image(?::secure_url)?["'][^>]*content=["']([^"']+)["']/i) ?? html.match(/<meta[^>]+content=["']([^"']+)["'][^>]*property=["']og:image["']/i);
  if (og) found.push(decodeEntities(og[1]));
  const out: string[] = [];
  for (const raw of found) {
    try {
      const u = new URL(raw.trim(), pageUrl);
      if (u.protocol === "https:" && !out.includes(u.toString())) out.push(u.toString());
    } catch {
      /* bỏ địa chỉ hỏng */
    }
  }
  return out.length ? out.slice(0, 4) : undefined;
}
const cache = new TtlCache<PageResult>(15 * 60 * 1000, 200);

const decodeEntities = (s: string) =>
  s
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));

/** "4.990.000 ₫", "269000", "2,836,000đ" → số đồng. */
export function parseVnd(v: unknown): number | undefined {
  if (typeof v === "number") return Number.isFinite(v) && v > 0 ? Math.round(v) : undefined;
  if (typeof v !== "string") return undefined;
  const s = v.trim();
  if (/^\d+(\.\d{1,2})?$/.test(s)) return Math.round(Number(s)) || undefined; // "269000" hoặc "269000.00"
  const digits = s.replace(/[^\d]/g, "");
  const n = Number(digits);
  return digits && n > 0 ? n : undefined;
}

type Ld = Record<string, unknown>;

function findProduct(node: unknown): Ld | undefined {
  if (!node || typeof node !== "object") return undefined;
  if (Array.isArray(node)) {
    for (const x of node) {
      const hit = findProduct(x);
      if (hit) return hit;
    }
    return undefined;
  }
  const o = node as Ld;
  const type = o["@type"];
  if (type === "Product" || (Array.isArray(type) && type.includes("Product"))) return o;
  if (o["@graph"]) return findProduct(o["@graph"]);
  return undefined;
}

export function extractProduct(html: string): PageProduct | undefined {
  let ld: Ld | undefined;
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      ld = findProduct(JSON.parse(m[1].trim()));
    } catch {
      continue;
    }
    if (ld) break;
  }
  const out: PageProduct = {};
  if (ld) {
    const offersRaw = ld.offers;
    const offers = (Array.isArray(offersRaw) ? offersRaw[0] : offersRaw) as Ld | undefined;
    const rating = ld.aggregateRating as Ld | undefined;
    const brand = ld.brand as Ld | string | undefined;
    out.name = typeof ld.name === "string" ? decodeEntities(ld.name).trim() : undefined;
    out.price_vnd = parseVnd(offers?.price ?? offers?.lowPrice);
    out.max_price_vnd = parseVnd(offers?.highPrice);
    out.rating = rating ? Number(rating.ratingValue) || undefined : undefined;
    out.review_count = rating ? Number(rating.reviewCount ?? rating.ratingCount) || undefined : undefined;
    out.brand = typeof brand === "string" ? brand : typeof brand?.name === "string" ? brand.name : undefined;
    const avail = typeof offers?.availability === "string" ? offers.availability : undefined;
    out.in_stock = avail ? /InStock|PreOrder/i.test(avail) : undefined;
  }
  // Lazada: giá nằm trong dữ liệu theo dõi của trang (spike SAA-11).
  if (!out.price_vnd) {
    const m = html.match(/"pdt_price"\s*:\s*"([^"]+)"/);
    if (m) out.price_vnd = parseVnd(m[1]);
  }
  if (out.max_price_vnd && out.price_vnd && out.max_price_vnd <= out.price_vnd) delete out.max_price_vnd;
  return Object.values(out).some((v) => v !== undefined) ? out : undefined;
}

export function htmlToText(html: string): string {
  return decodeEntities(
    html
      .replace(/<(script|style|noscript|svg|template)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<br\s*\/?>|<\/(p|div|li|h\d|tr)>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/[ \t\f\v]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

export function isBlockPage(html: string, status: number): boolean {
  if (status === 403 || status === 429 || status === 503) return true;
  return /<title>\s*(Security Check|Just a moment|Access denied|Attention Required)/i.test(html) || /captcha_container|cf-challenge/i.test(html);
}

export async function readPage(url: string, opts: Pick<SafeFetchOptions, "fetchImpl" | "resolve" | "timeoutMs"> = {}): Promise<PageResult> {
  const blockedDomain = matchDomain(url, NO_READ_DOMAINS);
  if (blockedDomain) throw new PageError(`Không đọc trang ${blockedDomain} (D30)`, "khong_doc_ten_mien_nay");

  const hit = cache.get(url);
  if (hit) return hit;

  let res;
  try {
    res = await safeFetch(url, { ...opts, accept: "text/html,application/xhtml+xml" });
  } catch (e) {
    throw new PageError(e instanceof FetchError ? e.message : String(e), e instanceof FetchError && e.code === "het_gio" ? "het_gio" : "loi_tai");
  }
  if (isBlockPage(res.body, res.status)) throw new PageError(`Trang chặn đọc tự động (HTTP ${res.status})`, "bi_chan");
  if (res.status >= 400) throw new PageError(`HTTP ${res.status}`, "loi_tai");
  if (res.contentType && !/html|xml/i.test(res.contentType)) throw new PageError(`Không phải trang web (${res.contentType})`, "khong_phai_html");

  const title = res.body.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  const full = htmlToText(res.body);
  const result: PageResult = {
    url: res.url,
    status: res.status,
    title: title ? decodeEntities(title).replace(/\s+/g, " ").trim().slice(0, 200) : undefined,
    product: extractProduct(res.body),
    text: full.slice(0, TEXT_LIMIT),
    fetched_at: new Date().toISOString(),
  };
  if (full.length > TEXT_LIMIT) result.long_text = full.slice(0, LONG_TEXT_LIMIT);
  result.images = extractImages(res.body, res.url);
  cache.set(url, result);
  return result;
}
