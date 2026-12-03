import type { CheckResult, Source } from "@/lib/schema/check";
import type { TikiReview } from "@/lib/tools/tiki";
import { Ledger } from "./ledger";
import { normalize } from "./match";

// F1 lọc đánh giá ảo (spec 03/12 mục 5): code đánh số các đánh giá Tiki đã đọc (r1, r2…) kèm gợi ý dễ thấy
// (lặp nguyên văn, 5★ chỉ vài chữ, chưa xác nhận mua, dồn vào một ngày). Agent đọc và gắn nhãn đáng ngờ kèm lý do.
// Code tính điểm sau lọc từ nhãn đó, chỉ nhận id có thật. Agent không gắn nhãn thì dùng gợi ý của code.
// Chỉ là mẫu (Tiki trả tối đa 20 đánh giá nổi bật), nên câu hiển thị luôn nói "Đọc N đánh giá".

export type ReviewHint = "lap_lai" | "chung_chung" | "chua_mua" | "don_ngay";
export type ReviewItem = { id: string; rating: number; date?: string; purchased: boolean; text: string; hints: ReviewHint[] };
export type ReviewLabel = { id: string; dang_ngo: boolean; ly_do?: string };
export type ReviewSummary = {
  read: number;
  suspicious: number;
  avg_all: number;
  adjusted_rating?: number;
  flagged: { quote: string; why: string }[];
  /** Nhãn do agent gắn hay lấy từ gợi ý của code (agent không gửi nhãn). */
  by: "agent" | "goi_y";
};

const MIN_READ = 5;
const MIN_CLEAN = 3;
const TEXT_MAX = 200;
const FLAGGED_MAX = 3;
const QUOTE_MAX = 120;
const NO_TEXT = "(chỉ chấm sao, không viết gì)";

export const HINT_TEXT: Record<ReviewHint, string> = {
  lap_lai: "Lặp lại nguyên văn",
  chung_chung: "Chỉ vài chữ chung chung",
  chua_mua: "Chưa xác nhận đã mua",
  don_ngay: "Dồn vào cùng một ngày",
};

const avg = (xs: number[]) => Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10;
const star = (n: number) => `${n.toLocaleString("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}★`;
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

export function reviewItems(reviews: TikiReview[]): ReviewItem[] {
  const rs = reviews.filter((r) => r.rating >= 1 && r.rating <= 5);
  const text = rs.map((r) => normalize(r.content));
  const count = new Map<string, number>();
  for (const t of text) if (t.length >= 8) count.set(t, (count.get(t) ?? 0) + 1);
  const day = (r: TikiReview) => r.date?.slice(0, 10);
  const days = new Map<string, number>();
  for (const r of rs) if (day(r)) days.set(day(r)!, (days.get(day(r)!) ?? 0) + 1);
  const burst = new Set([...days].filter(([, n]) => n >= 5 && n >= rs.length * 0.3).map(([d]) => d));

  return rs.map((r, i) => {
    const t = text[i];
    const hints: ReviewHint[] = [];
    if ((count.get(t) ?? 0) >= 2) hints.push("lap_lai");
    // Chỉ chấm sao, không viết gì: người mua thật hay làm vậy → không tính là "chung chung" (thấy trên Tiki 03/12).
    const words = t.split(" ").filter(Boolean).length;
    if (r.rating === 5 && words >= 1 && words <= 3) hints.push("chung_chung");
    if (!r.purchased) hints.push("chua_mua");
    if (day(r) && burst.has(day(r)!)) hints.push("don_ngay");
    return { id: `r${i + 1}`, rating: r.rating, date: day(r), purchased: r.purchased, text: r.content.slice(0, TEXT_MAX), hints };
  });
}

export function summarizeReviews(items: ReviewItem[], labels?: ReviewLabel[]): ReviewSummary | undefined {
  if (items.length < MIN_READ) return undefined;
  const ids = new Set(items.map((i) => i.id));
  const why = new Map<string, string>();
  if (labels) {
    for (const l of labels) if (l.dang_ngo && ids.has(l.id) && !why.has(l.id)) why.set(l.id, l.ly_do?.trim() || "Agent thấy đáng ngờ");
  } else {
    for (const i of items) if (i.hints.length) why.set(i.id, HINT_TEXT[i.hints[0]]);
  }
  const clean = items.filter((i) => !why.has(i.id)).map((i) => i.rating);
  return {
    read: items.length,
    suspicious: why.size,
    avg_all: avg(items.map((i) => i.rating)),
    adjusted_rating: clean.length >= MIN_CLEAN ? avg(clean) : undefined,
    flagged: items
      .filter((i) => why.has(i.id))
      .slice(0, FLAGGED_MAX)
      .map((i) => ({ quote: clip(i.text.replace(/\s+/g, " ").trim(), QUOTE_MAX) || NO_TEXT, why: clip(why.get(i.id)!, QUOTE_MAX) })),
    by: labels ? "agent" : "goi_y",
  };
}

/**
 * "Đọc 20 đánh giá trên Tiki · 4 đáng ngờ · bỏ ra thì 20 đánh giá này từ 4,6★ còn 4,2★".
 * Điểm ở đây là của mẫu đã đọc, có thể khác điểm sàn (vd 4,3★ so với 4,8★), nên luôn nói rõ "N đánh giá này"
 * và không in điểm của mẫu khi không có gì đáng ngờ.
 */
export function reviewSummaryText(s: ReviewSummary): string {
  const head = `Đọc ${s.read} đánh giá trên Tiki`;
  if (!s.suspicious) return `${head} · chưa thấy đánh giá đáng ngờ`;
  const base = `${head} · ${s.suspicious} đáng ngờ`;
  if (s.adjusted_rating === undefined) return base;
  // Làm tròn ra cùng một số ("từ 4,3★ còn 4,3★", bản thật 03/12) → nói thẳng là điểm không đổi.
  if (star(s.avg_all) === star(s.adjusted_rating)) return `${base} · bỏ ra thì điểm của ${s.read} đánh giá này vẫn ${star(s.avg_all)}`;
  return `${base} · bỏ ra thì ${s.read} đánh giá này từ ${star(s.avg_all)} còn ${star(s.adjusted_rating)}`;
}

const FEW = (n: number) => `Mới đọc được ${n} đánh giá trên Tiki, chưa đủ để lọc đánh giá ảo.`;
const NONE = "TuTin chưa đọc được nội dung đánh giá của người mua, nên chưa lọc được đánh giá ảo.";

/** Id nguồn của trang Tiki trong kết quả; chưa có thì thêm (giờ đọc do server ghi). */
function sourceFor(result: CheckResult, url: string, ledger: Ledger): string | undefined {
  const hit = result.sources.find((s) => Ledger.key(s.url) === Ledger.key(url));
  if (hit) return hit.id;
  const at = ledger.fetchedAt(url);
  if (!at) return undefined;
  const src: Source = { id: `s${result.sources.length + 1}`, title: `${result.product.name} – Tiki`, url, kind: "san", fetched_at: at };
  while (result.sources.some((s) => s.id === src.id)) src.id = `${src.id}b`;
  result.sources.push(src);
  return src.id;
}

/**
 * Gắn kết quả lọc đánh giá vào thẻ (sau verify). Số liệu do code tính, ghi đè mọi số model tự viết.
 * Không có đánh giá thì ghi thật "chưa đọc được", để người dùng không tưởng là đánh giá sạch.
 */
export function attachReviewCheck(result: CheckResult, items: ReviewItem[], labels: ReviewLabel[] | undefined, url: string | undefined, ledger: Ledger): void {
  const prev = result.review_insight;
  const keep = { on_platform: prev?.on_platform, independent_summary: prev?.independent_summary };
  const sid = url && items.length ? sourceFor(result, url, ledger) : undefined;
  if (!sid) {
    result.review_insight = { ...keep, checked: NONE, source_ids: prev?.source_ids ?? [] };
    return;
  }
  const source_ids = [...new Set([...(prev?.source_ids ?? []), sid])];
  const s = summarizeReviews(items, labels);
  if (!s) {
    result.review_insight = { ...keep, read: items.length, checked: FEW(items.length), source_ids };
    return;
  }
  result.review_insight = {
    ...keep,
    read: s.read,
    suspicious: s.suspicious,
    avg_all: s.avg_all,
    adjusted_rating: s.adjusted_rating,
    flagged: s.flagged.length ? s.flagged : undefined,
    checked: reviewSummaryText(s),
    source_ids,
  };
}
