import { env } from "@/lib/env";
import { TtlCache } from "./cache";
import { domainOf, JUNK_DOMAINS, matchDomain, retailerOf, SEARCH_DOMAINS } from "./retailers";

// Công cụ search_web (SAA-19, D29). Mặc định Tavily. Spike SAA-11 (docs/09 mục 2.1):
// câu tìm chỉ ghi tên sản phẩm (thêm chữ "giá" làm mất kết quả), lọc tên miền tier 1–2;
// không có kết quả → tìm không lọc rồi tự lọc trong code.

export type SearchHit = { title: string; url: string; snippet: string; domain: string; tier?: 1 | 2; seller?: string };

export class SearchError extends Error {
  constructor(
    message: string,
    readonly code: "thieu_key" | "loi_api" | "het_luot",
  ) {
    super(message);
  }
}

type Opts = { fetchImpl?: typeof fetch; apiKey?: string; provider?: "tavily" | "exa" };

const cache = new TtlCache<SearchHit[]>(30 * 60 * 1000, 300);

type RawHit = { title?: string; url?: string; content?: string; text?: string };

async function tavily(query: string, domains: string[] | undefined, max: number, key: string, f: typeof fetch): Promise<RawHit[]> {
  const res = await f("https://api.tavily.com/search", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      query,
      search_depth: "basic", // 1 lượt; đặt rõ để Tavily không tự nâng lên advanced (2 lượt)
      topic: "general",
      country: "vietnam",
      max_results: max,
      ...(domains ? { include_domains: domains } : {}),
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (res.status === 429 || res.status === 432) throw new SearchError("Hết lượt tìm kiếm", "het_luot");
  if (!res.ok) throw new SearchError(`Tavily trả ${res.status}`, "loi_api");
  const data = (await res.json()) as { results?: RawHit[] };
  return data.results ?? [];
}

async function exa(query: string, domains: string[] | undefined, max: number, key: string, f: typeof fetch): Promise<RawHit[]> {
  const res = await f("https://api.exa.ai/search", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-api-key": key },
    body: JSON.stringify({ query, numResults: max, ...(domains ? { includeDomains: domains } : {}), contents: { text: { maxCharacters: 300 } } }),
    signal: AbortSignal.timeout(10_000),
  });
  if (res.status === 429) throw new SearchError("Hết lượt tìm kiếm", "het_luot");
  if (!res.ok) throw new SearchError(`Exa trả ${res.status}`, "loi_api");
  const data = (await res.json()) as { results?: RawHit[] };
  return data.results ?? [];
}

function clean(raw: RawHit[], max: number, allowed?: string[]): SearchHit[] {
  const seen = new Set<string>();
  const out: SearchHit[] = [];
  for (const r of raw) {
    if (!r.url || !r.title) continue;
    // Tên miền "rác" (YouTube, Facebook…) chỉ giữ khi được hỏi đích danh (vd review độc lập có YouTube).
    if (matchDomain(r.url, JUNK_DOMAINS) && !(allowed && matchDomain(r.url, allowed))) continue;
    const key = r.url.split("#")[0];
    if (seen.has(key)) continue;
    seen.add(key);
    const retailer = retailerOf(r.url);
    out.push({
      title: r.title.slice(0, 160),
      url: r.url,
      snippet: (r.content ?? r.text ?? "").replace(/\s+/g, " ").slice(0, 300),
      domain: domainOf(r.url),
      tier: retailer?.tier,
      seller: retailer?.name ?? (domainOf(r.url) === "tiki.vn" ? "Tiki" : undefined),
    });
    if (out.length >= max) break;
  }
  return out;
}

/**
 * Tìm trang bán hàng / review. `domains` mặc định là danh sách tier 1–2 + Tiki.
 * Truyền `domains: []` để tìm không lọc; review độc lập (SAA-20) dùng REVIEW_DOMAINS.
 */
export async function searchWeb(query: string, options: { domains?: string[]; max?: number } = {}, opts: Opts = {}): Promise<SearchHit[]> {
  const q = query.replace(/\s+/g, " ").trim().slice(0, 200);
  if (!q) return [];
  const max = Math.min(Math.max(options.max ?? 5, 1), 5);
  const domains = options.domains ?? SEARCH_DOMAINS;
  const key = opts.apiKey ?? env().SEARCH_API_KEY;
  const provider = opts.provider ?? env().SEARCH_PROVIDER;
  if (!key) throw new SearchError("Chưa có SEARCH_API_KEY", "thieu_key");
  const f = opts.fetchImpl ?? fetch;
  const call = provider === "exa" ? exa : tavily;

  const cacheKey = `${provider}|${q}|${domains.join(",")}|${max}`;
  return cache.wrap(cacheKey, async () => {
    const restricted = domains.length ? domains : undefined;
    let hits = clean(await call(q, restricted, max, key, f), max, restricted);
    if (hits.length === 0 && restricted) {
      // Lọc tên miền ra 0 kết quả: tìm rộng rồi chỉ giữ tên miền trong danh sách.
      const wide = clean(await call(q, undefined, 10, key, f), 10, restricted);
      hits = wide.filter((h) => matchDomain(h.url, restricted)).slice(0, max);
    }
    return hits;
  });
}
