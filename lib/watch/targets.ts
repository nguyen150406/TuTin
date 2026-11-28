import type { CheckResult } from "@/lib/schema/check";

// Chọn nơi bán để canh giá từ kết quả kiểm tra (SAA-34, docs/02 mục 10). Chạy được cả ở trình duyệt (form điền sẵn giá).
// Chỉ nơi uy tín (mức 1–3) và đọc lại được: Shopee / TikTok Shop chặn đọc tự động (D30) nên bỏ.

export type Target = { url: string; seller: string; price_vnd?: number };

const UNREADABLE = /(^|\.)(shopee\.vn|shp\.ee|shope\.ee|tiktok\.com)$/i;
export const MAX_TARGETS = 5;

function readable(url: string): boolean {
  try {
    return !UNREADABLE.test(new URL(url).hostname);
  } catch {
    return false;
  }
}

export function watchTargets(r: CheckResult): Target[] {
  const out: Target[] = [];
  const add = (t: Target) => {
    if (readable(t.url) && !out.some((x) => x.url === t.url)) out.push(t);
  };
  for (const c of r.cheaper) add({ url: c.url, seller: c.seller, price_vnd: c.price.vnd });
  const p = r.product;
  if (p.url && p.seller_tier && p.seller_tier <= 3) add({ url: p.url, seller: p.seller_name ?? p.name, price_vnd: p.price?.vnd });
  return out.slice(0, MAX_TARGETS);
}

/** Giá thấp nhất hiện có ở các nơi canh. */
export function lowestPrice(targets: Target[]): number | undefined {
  const prices = targets.map((t) => t.price_vnd).filter((v): v is number => typeof v === "number" && v > 0);
  return prices.length ? Math.min(...prices) : undefined;
}

/** Giá gợi ý điền sẵn: thấp hơn giá tốt nhất 5%, làm tròn xuống nghìn đồng. */
export function suggestedTarget(targets: Target[]): number | undefined {
  const low = lowestPrice(targets);
  return low ? Math.max(1000, Math.floor((low * 0.95) / 1000) * 1000) : undefined;
}
