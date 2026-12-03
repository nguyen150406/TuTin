// Nhận diện câu tư vấn ("cần mua X khoảng Y tiền") và đọc ngân sách bằng code. Hàm thuần, không import gì của máy chủ:
// trình duyệt dùng cùng hàm để chỉ gửi hồ sơ cá nhân kèm câu tư vấn (spec cá nhân hóa 03/12).

export const NUM = String.raw`(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d+)?)\s*(triệu|tr|củ|k|nghìn|ngàn|đ|vnđ)?(\d)?(?![\p{L}²])`;

/** "3 triệu" → 3.000.000; "500k" → 500.000; "1tr5" → 1.500.000; "2.500.000đ" → 2.500.000. */
function toVnd(num: string, unit: string | undefined, tail: string | undefined): number | undefined {
  const u = (unit ?? "").toLowerCase();
  if (/^(triệu|tr|củ)$/.test(u)) return Math.round((parseFloat(num.replace(",", ".")) + (tail ? Number(tail) / 10 : 0)) * 1_000_000);
  if (/^(k|nghìn|ngàn)$/.test(u)) return Math.round(parseFloat(num.replace(",", ".")) * 1000);
  const plain = Number(num.replace(/[.,]/g, ""));
  return plain >= 10_000 ? plain : undefined; // số trần nhỏ (20m², 4 lít) không phải tiền
}

export type Budget = { min?: number; max?: number; /** "khoảng 3 triệu" → 3.000.000 */ around?: number; text: string };

export function parseBudget(text: string): Budget | undefined {
  const t = text.toLowerCase();
  const range = t.match(new RegExp(String.raw`(?:từ\s*)?${NUM}\s*(?:-|–|đến|tới)\s*${NUM}`, "u"));
  if (range) {
    const a = toVnd(range[1], range[2] ?? range[5], range[3]);
    const b = toVnd(range[4], range[5], range[6]);
    if (a && b && b > a) return { min: a, max: b, text: range[0].trim() };
  }
  const m = t.match(new RegExp(String.raw`(dưới|tối đa|không quá|max|<=?|trên|hơn|khoảng|tầm|cỡ|chừng|~|ngân sách|giá)?\s*${NUM}`, "gu"));
  for (const hit of m ?? []) {
    const p = hit.match(new RegExp(String.raw`(dưới|tối đa|không quá|max|<=?|trên|hơn|khoảng|tầm|cỡ|chừng|~|ngân sách|giá)?\s*${NUM}`, "u"))!;
    const v = toVnd(p[2], p[3], p[4]);
    if (!v || (!p[3] && !p[1])) continue; // "20" trần không đơn vị, không từ chỉ giá → bỏ
    if (v < 20_000 && !p[1]) continue; // "4K 60Hz" (độ phân giải) không phải ngân sách 4.000 đ
    // "dưới 2 triệu": người hỏi thường muốn món gần mức đó → bỏ món quá rẻ (< 25%), thường là hàng không tên.
    if (p[1] && /^(dưới|tối đa|không quá|max|<)/.test(p[1])) return { min: Math.round(v * 0.25), max: v, text: hit.trim() };
    // "trên 800.000 đ" (lựa chọn nhanh khi TuTin hỏi ngân sách): chỉ có mức tối thiểu.
    if (p[1] && /^(trên|hơn)/.test(p[1])) return { min: v, text: hit.trim() };
    return { min: Math.round(v * 0.6), max: Math.round(v * 1.15), around: v, text: hit.trim() };
  }
  return undefined;
}

// Ranh giới từ cho tiếng Việt: \b của JS chỉ hiểu chữ ASCII ("gợi ý", "ốp" sẽ trượt).
const ADVICE_RE = /(?<![\p{L}\d])(cần mua|muốn mua|định mua|nên mua (gì|loại|cái|hãng|mẫu|máy|con)|nên chọn|tư vấn|gợi ý|loại nào|hãng nào|mẫu nào|cái nào|máy nào|nào tốt|nào đáng mua|nào ngon)(?![\p{L}\d])/iu;

/** "mua áo nam", "tìm áo khoác nữ": bắt đầu bằng động từ mua / tìm rồi tới loại hàng (không phải "mua 1 tặng 1"). */
const VERB_START_RE = /^(?:mua|tìm mua|tìm|kiếm|săn)\s+\p{L}/iu;

/** Câu hỏi tư vấn (không có link): có ngân sách bằng tiền, hoặc hỏi "nên mua loại nào / tư vấn". */
export function isAdviceRequest(text: string): boolean {
  if (/https?:\/\/|\b[a-z0-9-]+\.(vn|com|net)\//i.test(text)) return false;
  const t = text.trim();
  if (t.length < 8 || t.length > 300) return false;
  return ADVICE_RE.test(t) || VERB_START_RE.test(t) || Boolean(parseBudget(t));
}
