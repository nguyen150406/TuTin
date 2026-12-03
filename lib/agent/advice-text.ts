// Nhận diện câu tư vấn ("cần mua X khoảng Y tiền") và đọc ngân sách bằng code. Hàm thuần, không import gì của máy chủ:
// trình duyệt dùng cùng hàm để chỉ gửi hồ sơ cá nhân kèm câu tư vấn (spec cá nhân hóa 03/12).

// Đơn vị / từ chỉ giá viết có dấu và không dấu ("duoi 1 trieu"). Không nhận "cu" (không dấu): "iphone 11 cu" là máy cũ.
// "2 triệu rưỡi" = 2,5 triệu; "3 trăm" = 300 nghìn; "tỷ" để nhận ra ngân sách vô lý. "16,7 triệu màu" là thông số màn hình,
// "10 tỷ lợi khuẩn" / "2 tỷ CFU" là tên men vi sinh.
export const NUM = String.raw`(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d+)?)\s*(triệu|trieu|tr|củ|trăm|tram|tỷ|tỉ|ty|k|nghìn|nghin|ngàn|ngan|vnđ|vnd|đ)?(\d)?(\s*(?:rưỡi|ruoi))?(?![\p{L}²])(?!\s*(?:màu|mau|lợi khuẩn|loi khuan|vi khuẩn|vi khuan|bào tử|bao tu|cfu)(?![\p{L}]))`;
const KW = String.raw`dưới|duoi|tối đa|toi da|không quá|khong qua|max|<=?|trên|tren|hơn|hon|khoảng|khoang|tầm|tam|cỡ|chừng|chung|~|ngân sách|ngan sach|giá|gia`;
/** "dưới 2 triệu", "duoi 2 trieu": chỉ có mức tối đa. */
export const UP_TO = /^(dưới|duoi|tối đa|toi da|không quá|khong qua|max|<)/;
const AT_LEAST = /^(trên|tren|hơn|hon)/;

const UNIT_VND: [RegExp, number][] = [
  [/^(tỷ|tỉ|ty)$/, 1_000_000_000],
  [/^(triệu|trieu|tr|củ)$/, 1_000_000],
  [/^(trăm|tram)$/, 100_000],
  [/^(k|nghìn|nghin|ngàn|ngan)$/, 1000],
];

/** "3 triệu" → 3.000.000; "500k" → 500.000; "1tr5" → 1.500.000; "2 triệu rưỡi" → 2.500.000; "2.500.000đ" → 2.500.000. */
function toVnd(num: string, unit: string | undefined, tail: string | undefined, half: string | undefined, answer: boolean): number | undefined {
  const u = (unit ?? "").toLowerCase();
  const mul = UNIT_VND.find(([re]) => re.test(u))?.[1];
  if (mul) {
    const extra = (mul >= 1_000_000 && tail ? Number(tail) / 10 : 0) + (half ? 0.5 : 0);
    return Math.round((parseFloat(num.replace(",", ".")) + extra) * mul);
  }
  // Trả lời câu "định chi khoảng bao nhiêu": "1.5" là 1,5 triệu, "300" là 300 nghìn.
  if (answer && /^\d+[.,]\d{1,2}$/.test(num)) return Math.round(parseFloat(num.replace(",", ".")) * 1_000_000);
  const plain = Number(num.replace(/[.,]/g, ""));
  if (plain >= 10_000) return plain;
  return answer && plain >= 10 ? plain * 1000 : undefined; // số trần nhỏ (20m², 4 lít) không phải tiền
}

export type Budget = { min?: number; max?: number; /** "khoảng 3 triệu" → 3.000.000 */ around?: number; text: string };

/** answer: chữ người dùng gõ khi TuTin hỏi ngân sách – số trần ("500000", "300") cũng là tiền. */
export function parseBudget(text: string, { answer = false }: { answer?: boolean } = {}): Budget | undefined {
  // NFC: vài bàn phím / trang chép ra chữ tổ hợp (dấu tách rời) làm mẫu có dấu không khớp.
  const t = text.normalize("NFC").toLowerCase();
  const range = t.match(new RegExp(String.raw`(?:(?:từ|tu)\s*)?${NUM}\s*(?:-|–|đến|den|tới|toi)\s*${NUM}`, "u"));
  if (range) {
    const a = toVnd(range[1], range[2] ?? range[6], range[3], range[4], answer);
    const b = toVnd(range[5], range[6], range[7], range[8], answer);
    if (a && b && b > a) return { min: a, max: b, text: range[0].trim() };
  }
  const m = t.match(new RegExp(String.raw`(?:(?<![\p{L}])(${KW}))?\s*${NUM}`, "gu"));
  for (const hit of m ?? []) {
    const p = hit.match(new RegExp(String.raw`(?:(?<![\p{L}])(${KW}))?\s*${NUM}`, "u"))!;
    const v = toVnd(p[2], p[3], p[4], p[5], answer);
    if (!v || (!p[3] && !p[1] && !answer)) continue; // "20" trần không đơn vị, không từ chỉ giá → bỏ
    if (v < 20_000 && !p[1]) continue; // "4K 60Hz" (độ phân giải) không phải ngân sách 4.000 đ
    // "dưới 2 triệu": người hỏi thường muốn món gần mức đó → bỏ món quá rẻ (< 25%), thường là hàng không tên.
    // Trừ lựa chọn "Dưới X (ngân sách tháng còn lại)": X là số tiền còn lại trong tháng, không phải mức muốn mua.
    if (p[1] && UP_TO.test(p[1])) return /còn lại/.test(t) ? { max: v, text: hit.trim() } : { min: Math.round(v * 0.25), max: v, text: hit.trim() };
    // "trên 800.000 đ" (lựa chọn nhanh khi TuTin hỏi ngân sách): chỉ có mức tối thiểu.
    if (p[1] && AT_LEAST.test(p[1])) return { min: v, text: hit.trim() };
    return { min: Math.round(v * 0.6), max: Math.round(v * 1.15), around: v, text: hit.trim() };
  }
  return undefined;
}

// Ranh giới từ cho tiếng Việt: \b của JS chỉ hiểu chữ ASCII ("gợi ý", "ốp" sẽ trượt).
const ADVICE_RE = /(?<![\p{L}\d])(cần mua|muốn mua|định mua|nên mua (gì|loại|cái|hãng|mẫu|máy|con)|nên chọn|tư vấn|gợi ý|loại nào|hãng nào|mẫu nào|cái nào|máy nào|nào tốt|nào đáng mua|nào ngon)(?![\p{L}\d])/iu;
/** Cùng các cụm trên, gõ không dấu ("can mua", "tu van"). */
const ADVICE_RE_PLAIN = /(?<![\p{L}\d])(can mua|muon mua|dinh mua|nen mua (gi|loai|cai|hang|mau|may|con)|nen chon|tu van|goi y|loai nao|hang nao|mau nao|cai nao|may nao|nao tot|nao dang mua|nao ngon)(?![\p{L}\d])/iu;

/** "mua áo nam", "tìm áo khoác nữ": bắt đầu bằng động từ mua / tìm rồi tới loại hàng (không phải "mua 1 tặng 1"). */
const VERB_START_RE = /^(?:mua|tìm mua|tìm|tim mua|tim|kiếm|săn)\s+\p{L}/iu;

/** Câu hỏi tư vấn (không có link): có ngân sách bằng tiền, hoặc hỏi "nên mua loại nào / tư vấn". */
export function isAdviceRequest(text: string): boolean {
  if (/https?:\/\/|\b[a-z0-9-]+\.(vn|com|net)\//i.test(text)) return false;
  const t = text.normalize("NFC").trim();
  if (t.length < 8 || t.length > 300) return false;
  return ADVICE_RE.test(t) || ADVICE_RE_PLAIN.test(t) || VERB_START_RE.test(t) || Boolean(parseBudget(t));
}
