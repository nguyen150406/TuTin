import type { AgeGroup, Profile } from "@/lib/personal/profile";
import { fold } from "@/lib/cho-mau/search";

// Đọc số tiền, người nhận, số đo, mã đơn trong câu tiếng Việt – bằng luật, không cần model.

/** "500k" | "1tr5" | "1,5 triệu" | "2 củ" | "1.200.000đ" | "800 nghìn" → số đồng. */
function moneyAt(numRaw: string, unitRaw: string | undefined, tail: string | undefined): number | undefined {
  const unit = fold(unitRaw ?? "").trim();
  let n: number;
  if ((!unit || /^(d|dong|vnd)$/.test(unit)) && /^\d{1,3}([.,]\d{3})+$/.test(numRaw)) n = Number(numRaw.replace(/[.,]/g, ""));
  else n = Number(numRaw.replace(",", "."));
  if (!Number.isFinite(n)) return undefined;
  if (/^(k|ngan|nghin|ng)$/.test(unit)) n *= 1_000;
  else if (/^(tr|trieu|cu|m)$/.test(unit)) {
    n *= 1_000_000;
    if (tail) n += Number(tail) * (tail.length === 1 ? 100_000 : tail.length === 2 ? 10_000 : 1_000);
  } else if (/^(ty|ti)$/.test(unit)) n *= 1_000_000_000;
  else if (/^(d|dong|vnd)$/.test(unit) || !unit) {
    if (n < 1000) return undefined; // "2 người", "3 món" không phải tiền
  }
  return Math.round(n);
}

// Số phải đứng trọn ("20000mah" không bị cắt thành "2000" đồng).
const MONEY_RE = /(?<![\d.,])(\d+(?:[.,]\d+)*)(?!\d)\s*(k|ngan|nghin|ng|tr|trieu|cu|m|ty|ti|d|dong|vnd)?(?:\s*(\d{1,3})(?![\d.,]))?(?![a-z])/g;

const NUM_WORDS: Record<string, number> = { mot: 1, hai: 2, ba: 3, bon: 4, nam: 5, sau: 6, bay: 7, tam: 8, chin: 9, muoi: 10 };

/** Cách nói tiền bằng chữ → số: "hai triệu" → "2 trieu", "1 triệu rưỡi" → "1,5 trieu", "5 trăm" → "500k". */
function spellMoney(t: string): string {
  return t
    .replace(/(\d+(?:[.,]\d+)?)\s*(million|mil)\b/g, "$1 trieu")
    .replace(/(\d+)\s*thousand\b/g, "$1k")
    .replace(/\b(mot|hai|ba|bon|nam|sau|bay|tam|chin|muoi)\s+(trieu|tram|chuc|cu)\b/g, (_, w: string, u: string) => `${NUM_WORDS[w]} ${u}`)
    .replace(/(\d+)\s*(trieu|tr|cu)\s*ruoi\b/g, (_, n: string, u: string) => `${n},5 ${u}`)
    .replace(/(\d+)\s*tram\s*ruoi\b/g, (_, n: string) => `${Number(n) * 100 + 50}k`)
    .replace(/(\d+)\s*tram(\s*(k|ngan|nghin))?\b/g, (_, n: string) => `${Number(n) * 100}k`)
    .replace(/(\d+)\s*chuc(\s*(k|ngan|nghin))?\b/g, (_, n: string) => `${Number(n) * 10}k`);
}

export type MoneyRange = { min?: number; max?: number; approx?: number };

/** Khoảng tiền trong câu: "dưới 1 triệu", "từ 200k đến 500k", "tầm 300k", "ngân sách 2tr", "hai triệu rưỡi". */
export function parseMoney(text: string): MoneyRange | undefined {
  const t = spellMoney(fold(text));
  const found: { v: number; i: number }[] = [];
  for (const m of t.matchAll(MONEY_RE)) {
    // Đuôi "1tr5": chỉ khi đơn vị là triệu.
    const unit = m[2];
    const tail = unit && /^(tr|trieu|cu|m)$/.test(unit) ? m[3] : undefined;
    const v = moneyAt(m[1], unit, tail);
    if (v && v >= 1000 && v <= 2_000_000_000) found.push({ v, i: m.index ?? 0 });
  }
  if (!found.length) return undefined;
  if (found.length >= 2 && /(tu|khoang|tam)\s.*(den|toi|-)/.test(t)) {
    const [a, b] = [found[0].v, found[1].v].sort((x, y) => x - y);
    return { min: a, max: b };
  }
  const v = found[0].v;
  const before = t.slice(0, found[0].i).slice(-24).trim();
  if (/(duoi|toi da|khong qua|it hon|re hon|ngan sach|budget|chi co|\bco|trong vong|gioi han|under|below|less than|up to|max|<)\s*$/.test(before) || /(ngan sach|toi da|duoi|khong qua)/.test(before)) return { max: v };
  if (/(tren|it nhat|toi thieu|over|above|at least|>)\s*$/.test(before)) return { min: v };
  return { approx: v, max: Math.round(v * 1.1) };
}

/** Ngân sách (trần) từ câu, nếu có. */
export function budgetOf(text: string): number | undefined {
  const r = parseMoney(text);
  return r ? (r.approx ?? r.max ?? r.min) : undefined;
}

export type Recipient = { relation: string; gender?: "nam" | "nu"; age?: number; group?: AgeGroup };

const RELATIONS: [RegExp, Omit<Recipient, "relation"> & { label: string }][] = [
  [/\b(ong ba|ông bà|ong ba noi|ong ba ngoai)\b/, { label: "ông bà", group: "lon_tuoi" }],
  [/\b(nguoi gia|người già|nguoi lon tuoi|người lớn tuổi|nguoi cao tuoi|người cao tuổi)\b/, { label: "người lớn tuổi", group: "lon_tuoi" }],
  [/\b(bo me|ba me|ba ma|bố mẹ|cha me)\b/, { label: "bố mẹ", group: "trung_nien" }],
  [/\b(me|ma|mẹ|má|mami)\b/, { label: "mẹ", gender: "nu", group: "trung_nien" }],
  [/\b(bo|ba|bố|cha|papa)\b/, { label: "bố", gender: "nam", group: "trung_nien" }],
  [/\b(ong|ông|ong noi|ong ngoai)\b/, { label: "ông", gender: "nam", group: "lon_tuoi" }],
  [/\b(ba noi|ba ngoai|bà)\b/, { label: "bà", gender: "nu", group: "lon_tuoi" }],
  [/\b(vo|vợ|ban gai|người yêu nữ|ny nu|crush nu)\b/, { label: "bạn gái / vợ", gender: "nu", group: "thanh_nien" }],
  [/\b(chong|chồng|ban trai)\b/, { label: "bạn trai / chồng", gender: "nam", group: "thanh_nien" }],
  [/\b(con gai|be gai|em be gai)\b/, { label: "bé gái", gender: "nu", group: "tre_em" }],
  [/\b(con trai|be trai)\b/, { label: "bé trai", gender: "nam", group: "tre_em" }],
  [/\b(em gai|chi gai|chi)\b/, { label: "chị / em gái", gender: "nu" }],
  [/\b(em trai|anh trai)\b/, { label: "anh / em trai", gender: "nam" }],
  [/\b(be|con|em be|so sinh|tre em|tre nho)\b/, { label: "bé", group: "tre_em" }],
  [/\b(sep|sếp|giam doc|truong phong|dong nghiep|đồng nghiệp|doi tac|khach hang)\b/, { label: "sếp / đồng nghiệp" }],
  [/\b(nguoi yeu|người yêu|ny|crush|nguoi thuong|người thương)\b/, { label: "người yêu", group: "thanh_nien" }],
  [/\b(ban than|ban)\b/, { label: "bạn" }],
];

/** Người nhận khi mua cho người khác: "quà cho mẹ 50 tuổi", "đồ cho bé trai 5 tuổi". */
export function parseRecipient(text: string): Recipient | undefined {
  const t = fold(text);
  // "con trai 5 tuổi sinh nhật nên mua gì": không có chữ "cho / tặng" nhưng nói sinh nhật ai → xét cả câu.
  if (!/\b(cho|tang|tặng|qua|biếu|bieu|mua giup|mua ho|sinh nhat|thich gi|nen mua gi|mua gi)\b/.test(t)) return undefined;
  const parts = t.split(/\b(cho|tang|qua|bieu)\b/);
  const after = parts.length > 1 ? parts.slice(1).join(" ") : t;
  const rawAll = text.toLowerCase().normalize("NFC");
  const typedAccents = fold(rawAll) !== rawAll;
  for (const [re, r] of RELATIONS) {
    const reF = new RegExp(fold(re.source));
    if (reF.test(after)) {
      // Gõ có dấu: "bà" là bà, không phải "ba" (bố); "bố"/"ba" không phải "bà".
      if (typedAccents && r.label === "bố" && !/(?<![\p{L}])(bố|ba|cha|papa)(?![\p{L}])/u.test(rawAll)) continue;
      if (typedAccents && r.label === "mẹ" && !/(?<![\p{L}])(mẹ|má|mami)(?![\p{L}])/u.test(rawAll)) continue;
      // "sinh nhật mình còn 3 ngày": "còn" không phải "con".
      if (typedAccents && r.label === "bé" && !/(?<![\p{L}])(bé|con|em bé|sơ sinh|trẻ em|trẻ nhỏ)(?![\p{L}])/u.test(rawAll)) continue;
      const ageM = after.match(/(\d{1,2})\s*(tuoi|t\b)/) ?? after.match(/(\d{1,2})\s*thang/);
      const age = ageM ? (/thang/.test(ageM[0]) ? 0 : Number(ageM[1])) : undefined;
      const group: AgeGroup | undefined = age !== undefined ? (age < 14 ? "tre_em" : age < 35 ? "thanh_nien" : age < 55 ? "trung_nien" : "lon_tuoi") : r.group;
      // "sếp nam", "bạn nữ": người nhận chưa rõ giới tính thì đọc chữ nam / nữ (gõ có dấu thì "năm" không phải "nam").
      const raw = text.toLowerCase().normalize("NFC");
      const accented = fold(raw) !== raw;
      const said = (w: string) => (accented ? new RegExp(`(?<![\\p{L}])${w}(?![\\p{L}])`, "u").test(raw) : new RegExp(`\\b${fold(w)}\\b`).test(after));
      const gender = r.gender ?? (said("nam") ? "nam" : said("nữ") ? "nu" : undefined);
      return { relation: r.label, gender, age, group };
    }
  }
  // "con mình 8 tuổi thích lego, tặng gì": người nhận nói trước chữ "tặng" → đọc cả câu, chỉ khi có tuổi rõ.
  const kid = t.match(/\b(con|be|chau)( trai| gai)?( (minh|toi|em|nha minh|nha toi))? (\d{1,2}) tuoi\b/);
  if (kid && Number(kid[5]) < 14) {
    const gender = kid[2]?.trim() === "trai" ? "nam" : kid[2]?.trim() === "gai" ? "nu" : undefined;
    return { relation: gender === "nam" ? "bé trai" : gender === "nu" ? "bé gái" : "bé", gender, age: Number(kid[5]), group: "tre_em" };
  }
  return undefined;
}

/** Số đo gõ trong câu: "cao 1m65 nặng 55kg", "chân 24cm", "mình là nữ". */
export function parseBody(text: string): Partial<Profile> {
  const t = fold(text);
  const out: Partial<Profile> = {};
  const h = t.match(/(?:cao\s*)?(1)\s*m\s*(\d{1,2})\b/) ?? t.match(/cao\s*(\d{3})\s*(?:cm)?/);
  if (h) {
    const cm = h.length === 3 && h[2] !== undefined && h[1] === "1" ? 100 + Number(h[2].padEnd(2, "0")) : Number(h[1]);
    if (cm >= 80 && cm <= 220) out.height_cm = cm;
  }
  const w = t.match(/(?:nang|can nang)?\s*(\d{2,3})\s*(?:kg|ky|kí|ki|can)\b/);
  if (w && Number(w[1]) >= 15 && Number(w[1]) <= 200) out.weight_kg = Number(w[1]);
  const f = t.match(/(?:chan|ban chan)\s*(?:dai)?\s*(\d{2}(?:[.,]\d)?)\s*cm/);
  if (f) out.foot_cm = Number(f[1].replace(",", "."));
  const waist = t.match(/eo\s*(\d{2,3})/);
  if (waist) out.waist_cm = Number(waist[1]);
  if (/\b(minh|toi|em|tui|to)\s*(la)?\s*nu\b|\bcon gai\b/.test(t)) out.gender = "nu";
  else if (/\b(minh|toi|em|tui|to)\s*(la)?\s*nam\b|\bcon trai\b/.test(t)) out.gender = "nam";
  return out;
}

/** Mã đơn Chợ Mẫu trong câu: "CM24051", "đơn cm482913". */
export function orderCodeOf(text: string): string | undefined {
  return text.match(/\bcm\s?(\d{5,6})\b/i)?.[1] ? `cm${text.match(/\bcm\s?(\d{5,6})\b/i)![1]}` : undefined;
}

export const vndShort = (n: number) =>
  n >= 1_000_000 ? `${(n / 1_000_000).toLocaleString("vi-VN", { maximumFractionDigits: 2 })} triệu` : n >= 1000 ? `${Math.round(n / 1000).toLocaleString("vi-VN")}k` : `${n}đ`;
