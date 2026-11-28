import type { MatchVerdict } from "./match";

// Sổ bằng chứng của một lượt kiểm (docs/02 mục 6): mọi URL công cụ trả về, chữ trang đã đọc,
// giá có cấu trúc, kết quả so khớp. Bước kiểm chứng chỉ tin những gì nằm trong sổ này.

export type StructuredOffer = {
  url: string;
  name?: string;
  price_vnd?: number;
  max_price_vnd?: number;
  rating?: number;
  review_count?: number;
  seller?: string;
  /** Tier do server tính (retailers.ts / Tiki Trading), không lấy từ LLM. */
  tier?: 1 | 2 | 3 | 4;
  source: "tiki" | "read_page" | "affiliate";
};

export class Ledger {
  readonly urls = new Map<string, { fetched_at: string; title?: string }>();
  readonly pages = new Map<string, string>();
  readonly offers = new Map<string, StructuredOffer>();
  readonly matches = new Map<string, MatchVerdict>();

  static key(url: string): string {
    try {
      const u = new URL(url);
      u.hash = "";
      // Bỏ tham số theo dõi để URL agent chép lại vẫn khớp.
      for (const p of [...u.searchParams.keys()]) if (/^(utm_|spm|gclid|fbclid|ref|src)/i.test(p)) u.searchParams.delete(p);
      return u.toString().replace(/\/$/, "");
    } catch {
      return url;
    }
  }

  addUrl(url: string, title?: string, at = new Date().toISOString()): void {
    const k = Ledger.key(url);
    if (!this.urls.has(k)) this.urls.set(k, { fetched_at: at, title });
  }

  addPage(url: string, text: string): void {
    this.addUrl(url);
    this.pages.set(Ledger.key(url), text);
  }

  addOffer(o: StructuredOffer): void {
    this.addUrl(o.url, o.name);
    this.offers.set(Ledger.key(o.url), o);
  }

  addMatch(url: string, v: MatchVerdict): void {
    this.matches.set(Ledger.key(url), v);
  }

  has(url: string): boolean {
    return this.urls.has(Ledger.key(url));
  }

  fetchedAt(url: string): string | undefined {
    return this.urls.get(Ledger.key(url))?.fetched_at;
  }

  offer(url: string): StructuredOffer | undefined {
    return this.offers.get(Ledger.key(url));
  }

  match(url: string): MatchVerdict | undefined {
    return this.matches.get(Ledger.key(url));
  }

  /** Giá có được chứng minh cho URL này không: dữ liệu có cấu trúc (±1%) hoặc con số có trong chữ trang. */
  priceProven(url: string, vnd: number): boolean {
    const o = this.offer(url);
    if (o?.price_vnd && Math.abs(o.price_vnd - vnd) <= o.price_vnd * 0.01) return true;
    if (o?.max_price_vnd && vnd >= (o.price_vnd ?? 0) && vnd <= o.max_price_vnd) return true;
    const text = this.pages.get(Ledger.key(url));
    if (!text) return false;
    const dotted = vnd.toLocaleString("de-DE"); // 269000 → "269.000"
    const comma = vnd.toLocaleString("en-US"); // "269,000"
    return text.includes(dotted) || text.includes(comma) || new RegExp(`(^|\\D)${vnd}(\\D|$)`).test(text);
  }
}
