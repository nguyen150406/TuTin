// Đọc số tiền trong chữ tiếng Việt bằng code (rules-first: LLM không tự tính tiền).
// "500k" → 500.000; "1tr5" → 1.500.000; "1tr250" → 1.250.000; "2 triệu" → 2.000.000; "500.000đ" → 500.000;
// "1,2 tr" → 1.200.000; "1.250.000" (không ghi đơn vị, có nhóm nghìn) → 1.250.000.

export type MoneyMention = { vnd: number; text: string; index: number };

const RE = /(?<![\p{L}\d])(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d{1,2})?)\s*(triệu|trieu|tr|củ|cu|k|nghìn|nghin|ngàn|ngan|đồng|dong|đ|vnđ|vnd)(\d{1,3})?(?![\p{L}\d])/giu;
/** Số có nhóm nghìn mà không ghi đơn vị ("chuyển 1.250.000 nhé"): trong tin nhắn chuyển tiền gần như luôn là tiền đồng. */
const GROUPED = /(?<![\p{L}\d.,])\d{1,3}(?:([.,])\d{3})(?:\1\d{3})*(?![\d%]|[.,]\d)/gu;

export function parseMoney(text: string): MoneyMention[] {
  const out: MoneyMention[] = [];
  RE.lastIndex = 0;
  for (let m = RE.exec(text); m; m = RE.exec(text)) {
    const [full, num, unitRaw, tail] = m;
    const unit = unitRaw.toLowerCase();
    const grouped = /^\d{1,3}(?:[.,]\d{3})+$/.test(num);
    const base = grouped ? Number(num.replace(/[.,]/g, "")) : Number(num.replace(",", "."));
    if (!Number.isFinite(base) || base <= 0) continue;
    const mult = /^(triệu|trieu|tr|củ|cu)$/.test(unit) ? 1_000_000 : /^(k|nghìn|nghin|ngàn|ngan)$/.test(unit) ? 1_000 : 1;
    // Phần lẻ viết liền sau đơn vị: "1tr5" = 1,5 triệu, "1tr250" = 1,25 triệu, "1tr05" = 1,05 triệu.
    const vnd = Math.round(base * mult + (tail && mult > 1 ? Number(`0.${tail}`) * mult : 0));
    if (vnd < 1_000 || vnd > 10_000_000_000) continue;
    out.push({ vnd, text: full.trim(), index: m.index });
  }
  GROUPED.lastIndex = 0;
  for (let m = GROUPED.exec(text); m; m = GROUPED.exec(text)) {
    const start = m.index;
    if (out.some((o) => start >= o.index && start < o.index + o.text.length)) continue;
    const vnd = Number(m[0].replace(/[.,]/g, ""));
    if (vnd < 1_000 || vnd > 10_000_000_000) continue;
    out.push({ vnd, text: m[0], index: start });
  }
  return out.sort((a, b) => a.index - b.index);
}

/** Số tiền trong mã QR có khớp số đã nói không: bằng một số, hoặc bằng tổng vài số ("áo 350k, ship 30k" → 380k). */
export function amountMentioned(amount: number, mentions: MoneyMention[]): boolean {
  const vals = mentions.slice(0, 8).map((m) => m.vnd);
  for (let mask = 1; mask < 1 << vals.length; mask++) {
    let sum = 0;
    for (let i = 0; i < vals.length; i++) if (mask & (1 << i)) sum += vals[i];
    if (sum === amount) return true;
  }
  return false;
}

export const formatVnd = (n: number) => `${Math.round(n).toLocaleString("de-DE")}đ`;
