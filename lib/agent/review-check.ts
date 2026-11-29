import type { CheckResult, Source } from "@/lib/schema/check";
import type { TikiReview } from "@/lib/tools/tiki";
import { Ledger } from "./ledger";
import { normalize } from "./match";

// Soi review Tiki bằng code (SAA-29): trong các đánh giá TuTin đọc được, đánh dấu đánh giá đáng ngờ rồi tính lại điểm.
// Đáng ngờ = lặp lại nguyên văn, chung chung (5★ mà ≤ 3 chữ), chưa xác nhận mua hàng, hoặc dồn vào một ngày bất thường.
// Chỉ là mẫu (Tiki trả tối đa 20 đánh giá nổi bật), nên câu hiển thị luôn nói rõ "trong N đánh giá TuTin đọc".

export type SuspectKind = "lap_lai" | "chung_chung" | "chua_mua" | "don_ngay";
export type ReviewCheck = { read: number; suspicious: number; kinds: Partial<Record<SuspectKind, number>>; avg_all: number; avg_clean?: number };

const MIN_READ = 5;
const KIND_TEXT: Record<SuspectKind, string> = {
  lap_lai: "lặp lại nguyên văn",
  chung_chung: "chỉ vài chữ chung chung",
  chua_mua: "chưa xác nhận đã mua",
  don_ngay: "dồn vào cùng một ngày",
};

const avg = (xs: number[]) => Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10;

export function reviewCheck(reviews: TikiReview[]): ReviewCheck | undefined {
  const rs = reviews.filter((r) => r.rating >= 1 && r.rating <= 5);
  if (rs.length < MIN_READ) return undefined;

  const text = rs.map((r) => normalize(r.content));
  const count = new Map<string, number>();
  for (const t of text) if (t.length >= 8) count.set(t, (count.get(t) ?? 0) + 1);
  const days = new Map<string, number>();
  for (const r of rs) if (r.date) days.set(r.date.slice(0, 10), (days.get(r.date.slice(0, 10)) ?? 0) + 1);
  const burst = new Set([...days].filter(([, n]) => n >= 5 && n >= rs.length * 0.3).map(([d]) => d));

  const kinds: ReviewCheck["kinds"] = {};
  const clean: number[] = [];
  rs.forEach((r, i) => {
    const t = text[i];
    const kind: SuspectKind | undefined =
      (count.get(t) ?? 0) >= 2 ? "lap_lai"
      : r.rating === 5 && t.split(" ").filter(Boolean).length <= 3 ? "chung_chung"
      : !r.purchased ? "chua_mua"
      : r.date && burst.has(r.date.slice(0, 10)) ? "don_ngay"
      : undefined;
    if (kind) kinds[kind] = (kinds[kind] ?? 0) + 1;
    else clean.push(r.rating);
  });
  const suspicious = rs.length - clean.length;
  return { read: rs.length, suspicious, kinds, avg_all: avg(rs.map((r) => r.rating)), avg_clean: clean.length >= 3 ? avg(clean) : undefined };
}

const star = (n: number) => `${n.toLocaleString("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}★`;

/** Một câu cho người dùng, vd "Trong 20 đánh giá TuTin đọc trên Tiki, 4 đánh giá đáng ngờ (3 chưa xác nhận đã mua, 1 lặp lại nguyên văn). Bỏ đi thì điểm còn 4,2★ (cả 20: 4,6★)." */
export function reviewCheckText(c: ReviewCheck): string {
  if (!c.suspicious) return `Trong ${c.read} đánh giá TuTin đọc trên Tiki, chưa thấy đánh giá đáng ngờ (điểm trung bình ${star(c.avg_all)}).`;
  const parts = (Object.entries(c.kinds) as [SuspectKind, number][]).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${n} ${KIND_TEXT[k]}`);
  const head = `Trong ${c.read} đánh giá TuTin đọc trên Tiki, ${c.suspicious} đánh giá đáng ngờ (${parts.join(", ")}).`;
  return c.avg_clean !== undefined ? `${head} Bỏ đi thì điểm còn ${star(c.avg_clean)} (cả ${c.read}: ${star(c.avg_all)}).` : head;
}

/**
 * Gắn kết quả soi review vào thẻ: điểm sau khi bỏ đánh giá đáng ngờ do code tính (ghi đè số model tự viết), nguồn là trang Tiki.
 * Không có trang Tiki trong sổ bằng chứng thì bỏ qua (không có nguồn thì không hiện).
 */
export function attachReviewCheck(result: CheckResult, check: ReviewCheck | undefined, tikiUrl: string | undefined, ledger: Ledger): void {
  if (!check || !tikiUrl) return;
  let src = result.sources.find((s) => Ledger.key(s.url) === Ledger.key(tikiUrl));
  const at = ledger.fetchedAt(tikiUrl);
  if (!src && at) {
    src = { id: `s${result.sources.length + 1}`, title: result.product.name, url: tikiUrl, kind: "san", fetched_at: at } satisfies Source;
    while (result.sources.some((s) => s.id === src!.id)) src.id = `${src.id}b`;
    result.sources.push(src);
  }
  if (!src) return;
  const prev = result.review_insight;
  result.review_insight = {
    on_platform: prev?.on_platform,
    independent_summary: prev?.independent_summary,
    adjusted_rating: check.avg_clean,
    checked: reviewCheckText(check),
    source_ids: [...new Set([...(prev?.source_ids ?? []), src.id])],
  };
}
