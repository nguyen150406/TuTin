import { TtlCache } from "./cache";
import { FetchError, safeFetch, type SafeFetchOptions } from "./http";

// Công cụ Tiki (SAA-16). Dùng endpoint công khai mà trang Tiki gọi – KHÔNG phải API có tài liệu,
// có thể đổi bất cứ lúc nào (docs/02 mục 7). Gọi nhẹ, có cache, lỗi thì agent chọn đường khác.

export type TikiReview = { rating: number; date: string; content: string; purchased: boolean };

export type TikiProduct = {
  id: string;
  name: string;
  url: string;
  price_vnd: number;
  list_price_vnd?: number;
  rating?: number;
  review_count: number;
  sold?: number;
  seller?: { name: string; official: boolean };
  authentic: boolean;
  in_stock: boolean;
  reviews: TikiReview[];
  /** Mô tả của người bán (đã bỏ HTML, cắt ngắn) – cho luật dấu hiệu lừa đảo, không đưa cho model. */
  description?: string;
  /** Thông số "Tên: giá trị" (vd "Kích thước: 60 x 99 x 39 mm") – bằng chứng cho TryOn (docs/02 mục 14.3). */
  specs?: string[];
  /** Ảnh sản phẩm (tối đa 4, https). */
  images?: string[];
  /** Số review có ngày theo từng ngày (để luật review_dang_ngo xem review có dồn ngày không). */
  review_days: Record<string, number>;
  fetched_at: string;
};

export type TikiSearchItem = { id: string; name: string; url: string; price_vnd: number; rating?: number; review_count: number };

type Opts = Pick<SafeFetchOptions, "fetchImpl" | "resolve">;

const cache = new TtlCache<unknown>(10 * 60 * 1000);
const BASE = "https://tiki.vn/api/v2";

async function getJson(url: string, opts: Opts): Promise<Record<string, unknown>> {
  return cache.wrap(url, async () => {
    const res = await safeFetch(url, { ...opts, accept: "application/json", timeoutMs: 6000 });
    if (res.status !== 200) throw new FetchError(`Tiki trả ${res.status}`, "http", res.status);
    // Tiki đôi khi trả trang HTML kiểm tra bot (vẫn 200) cho client không phải trình duyệt, nhất là API tìm kiếm.
    if (!res.contentType.includes("json")) throw new FetchError("Tiki tạm chặn truy cập tự động", "http", res.status);
    try {
      return JSON.parse(res.body) as Record<string, unknown>;
    } catch {
      throw new FetchError("Tiki trả dữ liệu hỏng", "http", res.status);
    }
  }) as Promise<Record<string, unknown>>;
}

const htmlText = (h: string) =>
  h
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

function specsOf(v: unknown): string[] | undefined {
  const out: string[] = [];
  for (const group of Array.isArray(v) ? v : []) {
    for (const a of ((group as Record<string, unknown>).attributes as Record<string, unknown>[] | undefined) ?? []) {
      const name = typeof a.name === "string" ? a.name.trim() : "";
      const value = typeof a.value === "string" ? htmlText(a.value) : "";
      if (name && value) out.push(`${name}: ${value.slice(0, 200)}`);
    }
  }
  return out.length ? out.slice(0, 40) : undefined;
}

function imagesOf(p: Record<string, unknown>): string[] | undefined {
  const list = ((p.images as Record<string, unknown>[] | undefined) ?? []).map((i) => i.large_url ?? i.base_url).filter((u): u is string => typeof u === "string");
  if (!list.length && typeof p.thumbnail_url === "string") list.push(p.thumbnail_url);
  const ok = list.filter((u) => u.startsWith("https://")).slice(0, 4);
  return ok.length ? ok : undefined;
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const str = (v: unknown) => (typeof v === "string" ? v : undefined);

/** Seller id 1 = Tiki Trading (Tiki tự bán, tier 1 theo docs/02 mục 7.2). */
const TIKI_TRADING_ID = 1;

export async function tikiProduct(id: string, opts: Opts = {}, reviewLimit = 20): Promise<TikiProduct> {
  if (!/^\d+$/.test(id)) throw new FetchError("Mã Tiki không hợp lệ", "url_khong_hop_le");
  const [p, r] = await Promise.all([
    getJson(`${BASE}/products/${id}`, opts),
    getJson(`${BASE}/reviews?product_id=${id}&limit=${reviewLimit}&page=1&sort=score%7Cdesc,id%7Cdesc,stars%7Call`, opts).catch(
      () => ({}) as Record<string, unknown>,
    ),
  ]);
  const seller = p.current_seller as Record<string, unknown> | undefined;
  const badges = (p.badges_new as { code?: string }[] | undefined) ?? [];
  const reviews: TikiReview[] = ((r.data as Record<string, unknown>[] | undefined) ?? []).map((x) => ({
    rating: num(x.rating) ?? 0,
    date: num(x.created_at) ? new Date((x.created_at as number) * 1000).toISOString() : "",
    content: (str(x.content) ?? "").replace(/\s+/g, " ").trim().slice(0, 200),
    purchased: Boolean((x.created_by as Record<string, unknown> | undefined)?.purchased),
  }));
  const review_days: Record<string, number> = {};
  for (const rv of reviews) if (rv.date) review_days[rv.date.slice(0, 10)] = (review_days[rv.date.slice(0, 10)] ?? 0) + 1;
  const urlKey = str(p.url_key) ?? str(p.url_path);
  return {
    id,
    name: str(p.name) ?? "",
    url: urlKey ? `https://tiki.vn/${urlKey.replace(/\.html$/, "")}.html` : `https://tiki.vn/p${id}.html`,
    price_vnd: num(p.price) ?? 0,
    list_price_vnd: num(p.list_price) ?? num(p.original_price),
    rating: num(p.rating_average),
    review_count: num(p.review_count) ?? 0,
    sold: num(p.all_time_quantity_sold),
    seller: seller ? { name: str(seller.name) ?? "", official: num(seller.id) === TIKI_TRADING_ID } : undefined,
    authentic: badges.some((b) => b.code === "is_authentic"),
    in_stock: str(p.inventory_status) === "available",
    reviews,
    review_days,
    description: htmlText(str(p.description) ?? str(p.short_description) ?? "").slice(0, 3000) || undefined,
    specs: specsOf(p.specifications),
    images: imagesOf(p),
    fetched_at: new Date().toISOString(),
  };
}

export async function tikiSearch(keyword: string, opts: Opts = {}, limit = 5): Promise<TikiSearchItem[]> {
  const q = keyword.trim().slice(0, 120);
  if (!q) return [];
  const data = await getJson(`${BASE}/products?limit=${limit}&q=${encodeURIComponent(q)}`, opts);
  return ((data.data as Record<string, unknown>[] | undefined) ?? []).slice(0, limit).map((x) => ({
    id: String(x.id),
    name: str(x.name) ?? "",
    url: `https://tiki.vn/${str(x.url_key) ?? `p${x.id}`}.html`,
    price_vnd: num(x.price) ?? 0,
    rating: num(x.rating_average),
    review_count: num(x.review_count) ?? 0,
  }));
}
