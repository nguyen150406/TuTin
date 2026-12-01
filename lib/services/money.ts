// Đọc số tiền trong chữ tiếng Việt bằng code (rules-first: LLM không tự tính tiền).
// "500k" → 500.000; "1tr5" → 1.500.000; "2 triệu" → 2.000.000; "500.000đ" → 500.000; "1,2 tr" → 1.200.000.

export type MoneyMention = { vnd: number; text: string; index: number };

const RE = /(?<![\p{L}\d])(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d{1,2})?)\s*(triệu|trieu|tr|củ|cu|k|nghìn|nghin|ngàn|ngan|đồng|dong|đ|vnđ|vnd)(\d)?(?![\p{L}])/giu;

export function parseMoney(text: string): MoneyMention[] {
  const out: MoneyMention[] = [];
  RE.lastIndex = 0;
  for (let m = RE.exec(text); m; m = RE.exec(text)) {
    const [full, num, unitRaw, tailDigit] = m;
    const unit = unitRaw.toLowerCase();
    const grouped = /^\d{1,3}(?:[.,]\d{3})+$/.test(num);
    const base = grouped ? Number(num.replace(/[.,]/g, "")) : Number(num.replace(",", "."));
    if (!Number.isFinite(base) || base <= 0) continue;
    let vnd: number;
    if (/^(triệu|trieu|tr|củ|cu)$/.test(unit)) vnd = base * 1_000_000 + (tailDigit ? Number(tailDigit) * 100_000 : 0);
    else if (/^(k|nghìn|nghin|ngàn|ngan)$/.test(unit)) vnd = base * 1_000;
    else vnd = base; // đ / đồng / vnđ
    vnd = Math.round(vnd);
    if (vnd < 1_000 || vnd > 10_000_000_000) continue;
    out.push({ vnd, text: full.trim(), index: m.index });
  }
  return out;
}

export const formatVnd = (n: number) => `${Math.round(n).toLocaleString("de-DE")}đ`;
