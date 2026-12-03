import { CATEGORIES, PRODUCTS, discountOf, shopFor, type Product } from "@/lib/cho-mau/products";
import { accessoryOf, fold, hasPhrase, looseIndex, matchScore, phraseWordIndex, qualityOf, strictHas, variantsOf, vkey } from "@/lib/cho-mau/search";
import { fitsProfile, productAge, type Gender } from "@/lib/personal/fit";
import type { AgeGroup, Profile } from "@/lib/personal/profile";
import { letterOf, suggestSize } from "@/lib/personal/size";
import type { Mini, Pick } from "./types";

// Tra hàng cho trợ lý: tìm theo câu + khoảng giá + danh mục + hồ sơ, chấm điểm, chọn sẵn phân loại.

export const catName = (k: string) => CATEGORIES.find((c) => c.key === k)?.name ?? k;

export function mini(p: Product): Mini {
  return { id: p.id, name: p.name, img: p.img, price: p.price, list_price: p.list_price, rating: p.rating, reviews: p.reviews, sold: p.sold, cat: p.cat, shop: shopFor(p) };
}

const soldText = (n: number) => (n >= 1000 ? `${(n / 1000).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}k` : String(n));

/** "4,8★ (1,2k đánh giá) · đã bán 3k · giảm 20%". */
export function whyOf(p: Product, extra: string[] = []): string {
  const off = discountOf(p);
  return [
    p.rating ? `${p.rating.toLocaleString("vi-VN")}★${p.reviews ? ` (${soldText(p.reviews)} đánh giá)` : ""}` : "chưa có đánh giá",
    p.sold ? `đã bán ${soldText(p.sold)}` : undefined,
    off >= 10 ? `giảm ${off}%` : undefined,
    ...extra,
  ]
    .filter(Boolean)
    .join(" · ");
}

export type Who = { gender?: Gender; age?: AgeGroup; profile?: Profile };

const COLOR_WORDS = ["đen", "trắng", "xanh dương", "xanh lá", "xanh navy", "xanh", "đỏ", "hồng", "vàng", "xám", "ghi", "be", "nâu", "tím", "cam", "kem", "bạc"];

/**
 * Chọn sẵn phân loại: size theo số đo (của người nhận nếu mua tặng thì không đoán), màu theo câu người dùng
 * ("màu đen"), phân loại khác lấy giá trị đầu. Trả về các phân loại chưa chọn được.
 */
/** Tên loại quá chung ("áo", "giày"): ưu tiên danh mục thời trang thay vì "áo mưa balo", "áo bọc nệm". */
export function fashionCatsFor(query: string): string[] | undefined {
  const q = fold(query).trim();
  if (/^(ao|quan|vay|dam|ao quan|quan ao)( (nam|nu))?$/.test(q)) return ["thoi-trang"];
  if (/^(giay|dep|giay dep)( (nam|nu))?$/.test(q)) return ["giay-dep"];
  return undefined;
}

export function autoOptions(p: Product, who: Who, text = ""): { options: Record<string, string>; missing: string[]; notes: string[]; warn?: string } {
  let warn: string | undefined;
  const options: Record<string, string> = {};
  const missing: string[] = [];
  const notes: string[] = [];
  const t = fold(text);
  const wantColor = COLOR_WORDS.find((c) => hasPhrase(t, `mau ${fold(c)}`) || hasPhrase(t, fold(c)));
  // Chỉ nhận đúng dạng cỡ ("size L", "cỡ 38", "2xl"): "áo sơ mi" không phải "size mi", "cổ tròn" không phải "cỡ tròn".
  const wantSize = t.match(/\b(?:size\s*|sz\s*|sai\s+|co\s+|so\s+)(\d{2,3}(?:[.,]5)?|[1-6]?x{0,4}l|[1-6]?x{1,4}s|s|m|l|free\s?size)\b/)?.[1];
  for (const o of p.options) {
    const labels = o.values.map((v) => v.label);
    if (/size|cỡ|kích|số/iu.test(o.name)) {
      if (wantSize) {
        const hit = labels.find((l) => fold(l).trim() === wantSize) ?? labels.find((l) => hasPhrase(fold(l), wantSize)) ?? (letterOf(wantSize.toUpperCase()) ? labels.find((l) => letterOf(l) === letterOf(wantSize.toUpperCase())) : undefined);
        if (hit) {
          options[o.name] = hit;
          notes.push(`size ${hit} theo yêu cầu`);
          continue;
        }
      }
      // Cỡ người mua nói mà shop không có: nói rõ, không âm thầm chọn cỡ khác.
      if (wantSize) {
        missing.push(o.name);
        warn = `Shop không có size ${wantSize.toUpperCase()} (chỉ có ${labels.slice(0, 8).join(", ")}) – bạn chọn cỡ khác trong phiếu.`;
        continue;
      }
      const adv = who.profile ? suggestSize(o.name, labels, who.profile, { name: p.name, cat: p.cat }) : undefined;
      if (adv) {
        options[o.name] = adv.value;
        notes.push(`size ${adv.value} theo số đo`);
      } else if (labels.length === 1) options[o.name] = labels[0];
      else missing.push(o.name);
      continue;
    }
    if (wantColor && /màu|color|bảng màu/iu.test(o.name)) {
      const hit = labels.find((l) => hasPhrase(fold(l), fold(wantColor)));
      if (hit) {
        options[o.name] = hit;
        continue;
      }
    }
    // Không tự chọn phân loại "Combo 2 cái", "Set 3" (người mua chưa nói muốn mua theo bộ).
    options[o.name] = labels.find((l) => !/\b(combo|set|\d+\s*(cai|chiec|doi|bo|hop|goi|cuon))\b/.test(fold(l))) ?? labels[0];
  }
  return { options, missing, notes, ...(warn ? { warn } : {}) };
}

export function pickOf(p: Product, who: Who, text = "", extraWhy: string[] = [], quantity = 1): Pick {
  const a = autoOptions(p, who, text);
  return { product: mini(p), why: whyOf(p, [...extraWhy, ...a.notes]), options: a.options, missing: a.missing, quantity };
}

export type Find = {
  query?: string;
  /** Cụm bắt buộc có trong tên (một trong các cụm). */
  heads?: string[];
  /** Từ khóa ưu tiên (có thì cộng điểm). */
  prefer?: string[];
  /** Cụm không được có trong tên ("đầu gối" khi tìm gối ngủ). */
  avoid?: string[];
  cats?: string[];
  min?: number;
  max?: number;
  who?: Who;
  exclude?: Set<string>;
  /** Chỉ xét các món này (vị trí người dùng tự thêm vào giỏ: đã chọn sẵn món khớp đúng). */
  ids?: string[];
  sort?: "phu_hop" | "gia_thap" | "gia_cao" | "ban_chay" | "danh_gia" | "giam_gia";
};

export type Scored = { p: Product; score: number; rel: number; q: number };

const PET_WORDS = /mèo|chó|cún|thú cưng|hamster|cá cảnh|(^|\s)(meo|cun|pet|thu cung)(\s|$)/;

const KID_WEAR = new Set(["thoi-trang", "giay-dep"]);
const KID_WEAR_Q = /^(ao|quan|giay|dep|vay|dam|tat|vo|mu|non|do bo|bo do|quan ao)\b/;

/** Món khớp, đã chấm điểm (độ khớp × chất lượng), loại món không hợp giới tính / tuổi. */
export function findProducts(f: Find, limit = 30): Scored[] {
  const out: Scored[] = [];
  const heads = f.heads?.flatMap((h, i) => variantsOf(h).map((v, j) => ({ v, i, raw: j === 0 ? h : undefined })));
  for (const p of PRODUCTS) {
    if (f.exclude?.has(p.id)) continue;
    if (f.ids && !f.ids.includes(p.id)) continue;
    if (f.min !== undefined && p.price < f.min) continue;
    if (f.max !== undefined && p.price > f.max) continue;
    if (f.cats?.length && !f.cats.includes(p.cat) && !heads) continue;
    if (f.who && !fitsProfile(p.name, f.who.profile, { gender: f.who.gender, age: f.who.age })) continue;
    // Mua cho người ("sữa cho bé 1 tuổi") thì không lấy đồ thú cưng ("thức ăn cho mèo con … sữa").
    if (f.who?.age && p.cat === "thu-cung" && !PET_WORDS.test((f.query ?? "").toLowerCase())) continue;
    // Quần áo, giày cho trẻ em: chỉ lấy món ghi rõ cho bé / trẻ em ("quần" cho bé không ra "Quần Yonex" người lớn).
    if (f.who?.age === "tre_em" && (KID_WEAR.has(p.cat) || KID_WEAR_Q.test(fold(f.query ?? ""))) && productAge(p.name) !== "tre_em") continue;
    const name = fold(p.name);
    if (f.avoid?.some((a) => hasPhrase(name, a))) continue;
    let rel: number;
    if (heads) {
      let hit = heads.find((h) => hasPhrase(name, h.v) && (!h.raw || strictHas(p.name, h.raw)));
      // Không khớp liền cụm thì cho khớp rời (chữ chen giữa ≤ 3), điểm thấp hơn.
      const loose = !hit ? heads.find((h) => h.raw && looseIndex(name, h.v) >= 0 && strictHas(p.name, h.raw)) : undefined;
      hit ??= loose;
      if (!hit) continue;
      const pos = loose ? looseIndex(name, hit.v) : phraseWordIndex(name, hit.v);
      // Khác danh mục mà tên loại lại nằm sâu trong tên ("sữa rửa mặt … bí đao" cho chỗ "dao", "đậu nành đen" cho "đèn") → không phải món đó.
      if (f.cats?.length && !f.cats.includes(p.cat) && pos > 1) continue;
      // Tên bắt đầu bằng cụm cần tìm = đúng món chính; bắt đầu bằng "dây / ốp / giá đỡ…" = phụ kiện của món đó.
      rel = 3 - hit.i * 0.3 - (loose ? 0.8 : 0) + (f.cats?.length ? (f.cats.includes(p.cat) ? 1 : -1.5) : 0) + (pos >= 0 && pos <= 1 ? 0.8 : 0) - (accessoryOf(name, hit.v) ? 1.6 : 0);
      if (f.query) rel += Math.min(2, matchScore(p, f.query, catName(p.cat)) / 5);
    } else if (f.query) {
      rel = matchScore(p, f.query, catName(p.cat));
      if (rel <= 0) continue;
      if (f.cats?.length && f.cats.includes(p.cat)) rel += 1;
    } else rel = 1;
    for (const w of f.prefer ?? []) if (hasPhrase(name, w)) rel += 0.6;
    const q = qualityOf(p);
    out.push({ p, rel, q, score: rel * (0.4 + q) });
  }
  const sorters: Record<NonNullable<Find["sort"]>, (a: Scored, b: Scored) => number> = {
    phu_hop: (a, b) => b.score - a.score,
    gia_thap: (a, b) => a.p.price - b.p.price || b.score - a.score,
    gia_cao: (a, b) => b.p.price - a.p.price || b.score - a.score,
    ban_chay: (a, b) => b.p.sold - a.p.sold,
    danh_gia: (a, b) => b.q - a.q,
    giam_gia: (a, b) => discountOf(b.p) - discountOf(a.p) || b.score - a.score,
  };
  // Lọc món khớp quá yếu so với món khớp nhất (tìm "tai nghe" không lẫn "giá đỡ tai nghe" lên đầu).
  // Xếp theo giá / bán chạy thì lọc chặt hơn: "tai nghe rẻ nhất" không được ra "bộ vệ sinh tai nghe".
  const top = Math.max(0, ...out.map((x) => x.rel));
  const keep = !f.sort || f.sort === "phu_hop" ? 0.6 : 0.7;
  return out
    .filter((x) => x.rel >= top * keep)
    .sort(sorters[f.sort ?? "phu_hop"])
    .slice(0, limit);
}

/** Số lượng trong câu: "2 cái", "3 hộp" (1–10). */
export function qtyOf(text: string): number | undefined {
  const m = fold(text).match(/\b(\d{1,2})\s*(cai|chiec|hop|goi|doi|bo|cuon|chai|lo|tui|thung|cap|mon|san pham)\b/);
  const n = m ? Number(m[1]) : undefined;
  return n && n >= 1 && n <= 10 ? n : undefined;
}

/** Danh mục đoán từ câu ("tai nghe" → âm thanh) – để gợi ý khi không tìm thấy. */
export function guessCats(q: string): string[] {
  const hits = findProducts({ query: q }, 40);
  const n: Record<string, number> = {};
  for (const h of hits) n[h.p.cat] = (n[h.p.cat] ?? 0) + 1;
  return Object.entries(n)
    .sort((a, b) => b[1] - a[1])
    .map(([k]) => k)
    .slice(0, 3);
}

/**
 * Tên vài món có thật gần với một món sàn không bán: món có chữ trùng với tên / cách gọi của nó (đúng dấu),
 * thiếu thì thêm món bán chạy trong danh mục của nó. Đưa cho model chọn món thay thế.
 */
export function namesLike(texts: string[], cats: string[], limit = 10): string[] {
  const words = [...new Set(texts.join(" ").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 2 && !NEED_STOP.has(fold(w))))];
  const scored: { p: Product; s: number }[] = [];
  for (const p of PRODUCTS) {
    const n = fold(p.name);
    let s = 0;
    for (const w of words) if (hasPhrase(n, w) && strictHas(p.name, w)) s += cats.includes(p.cat) ? 1.2 : 1;
    if (s) scored.push({ p, s });
  }
  const out = scored.sort((a, b) => b.s - a.s || b.p.sold - a.p.sold).slice(0, limit).map((x) => x.p);
  if (out.length < limit)
    out.push(...PRODUCTS.filter((p) => cats.includes(p.cat) && !out.includes(p)).sort((a, b) => b.sold - a.sold).slice(0, limit - out.length));
  return out.map((p) => p.name.split(/\s+/).slice(0, 10).join(" "));
}

const NEED_STOP = new Set(
  "cho toi minh em anh chi can mua tim giup voi co khong nao cai chiec mot nhung cac loai hang san pham de la va hay thi o nhe a ah duoc muon dang nen gi tot re dep xin y bi khi lau nhieu rat qua lam sap di ve nay do the nhu sao ai roi nua cung con moi them phai se da cua tu den trong tren duoi hon ngay thang nam tuoi khoang tam het bao ok nha oi hai ba bon nguoi viec chuan sau truoc luc lan dau gium ban than nhi vay chut xiu trieu k nghin".split(" "),
);
// Cùng danh sách, có dấu: câu gõ có dấu thì "bàn" (bàn phím) không bị coi là "bạn", "đèn" không phải "đến", "tủ" không phải "từ".
const NEED_STOP_ACC = new Set(
  "cho tôi mình em anh chị cần mua tìm giúp với có không nào cái chiếc một những các loại hàng sản phẩm để là và hay thì ở nhé à ạ được muốn đang nên gì tốt rẻ đẹp xin ý bị khi lâu nhiều rất quá làm sắp đi về này đó thế như sao ai rồi nữa cũng còn mới thêm phải sẽ đã của từ đến trong trên dưới hơn ngày tháng năm tuổi khoảng tầm hết bao ok nha ơi hai ba bốn người việc chuẩn sau trước lúc lần đầu giùm bạn thân nhỉ vậy chút xíu triệu k nghìn ngàn"
    .split(" ")
    .map((w) => w.normalize("NFC")),
);
/** Lời đệm / từ không mang tên hàng. Câu có dấu thì so đúng dấu (chữ gõ không dấu trong câu đó vẫn so kiểu không dấu). */
function isStop(w: string, accented: boolean): boolean {
  const l = w.toLowerCase().normalize("NFC");
  const f = fold(l);
  if (!accented || f === l) return NEED_STOP.has(f);
  return NEED_STOP_ACC.has(l);
}

/**
 * Món trên sàn có tên chứa từ / cụm từ trong câu kể nhu cầu ("đau lưng khi ngồi" → đai lưng chống đau lưng,
 * ghế tựa lưng…). Đưa cho model lập giỏ làm gợi ý để kế hoạch bám vào hàng có thật.
 */
export function relatedProducts(text: string, limit = 15, minScore = 1): Product[] {
  const words = text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const ok = (w: string) => w.length >= 2 && !/^\d/.test(w) && !NEED_STOP.has(fold(w));
  const uni = [...new Set(words.filter(ok))];
  const bi: string[] = [];
  for (let i = 0; i + 1 < words.length; i++) if ((ok(words[i]) || ok(words[i + 1])) && !/^\d/.test(words[i]) && !/^\d/.test(words[i + 1])) bi.push(`${words[i]} ${words[i + 1]}`);
  if (!uni.length) return [];
  const out: { p: Product; s: number }[] = [];
  for (const p of PRODUCTS) {
    const n = fold(p.name);
    let s = 0;
    for (const b of bi) if (hasPhrase(n, b) && strictHas(p.name, b)) s += 3;
    for (const u of uni) if (hasPhrase(n, u) && strictHas(p.name, u)) s += 1;
    if (s >= minScore) out.push({ p, s });
  }
  const seen = new Set<string>();
  return out
    .sort((a, b) => b.s - a.s || qualityOf(b.p) - qualityOf(a.p))
    .filter((x) => {
      const k = fold(x.p.name).split(/\s+/).slice(0, 3).join(" ");
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .slice(0, limit)
    .map((x) => x.p);
}

export const relatedNames = (text: string, limit = 15) => relatedProducts(text, limit).map((p) => `${p.name.split(/\s+/).slice(0, 9).join(" ")} (${p.cat})`);

const NAME_NOISE = /^(new|arrival|arrivals|hot|deal|chinh|hang|combo|set|gift|tang|size|bg|hoa|toc|sale|freeship|mau|moi|date|loai|\d+[a-z]*)$/;
let firstWords: { v: Set<string>; f: Set<string> } | undefined;

/** Chữ đầu câu tìm có phải tên một loại hàng sàn bán ("nồi", "giày") không – so đúng dấu nếu người dùng gõ dấu. */
export function isTypeWord(query: string): boolean {
  if (!firstWords) {
    firstWords = { v: new Set(), f: new Set() };
    for (const p of PRODUCTS) {
      const w = p.name.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, " ").split(/\s+/).filter(Boolean);
      let i = 0;
      while (i < w.length && NAME_NOISE.test(fold(w[i]))) i++;
      if (!w[i]) continue;
      firstWords.v.add(vkey(w[i]));
      firstWords.f.add(fold(w[i]));
    }
  }
  const ws = query.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const accented = ws.some((w) => fold(w) !== w);
  const i = ws.findIndex((w) => !isStop(w, accented));
  if (i < 0) return false;
  const word = ws[i];
  return (accented ? firstWords.v.has(vkey(word)) : firstWords.f.has(fold(word))) || commonTypeAt(ws, i);
}

// Từ chung chung hoặc nhiều nghĩa, không tự nó là tên một loại hàng ("đồ", "bộ", "quà", "tập" trong "tập gym").
const GENERIC_TYPE = new Set(["do", "bo", "set", "combo", "qua", "hop", "goi", "mon", "dung", "phu", "kien", "tap"]);
// Loại hàng thường gặp dù sàn chưa bán (để báo "chưa có" thay vì soạn cả giỏ hay gọi model). So đúng dấu.
const COMMON_TYPES = new Set(
  "lều|quần|áo|váy|đầm|giày|dép|mũ|nón|kính|túi|ví|balo|ba lô|đèn|quạt|nồi|chảo|bình|ly|cốc|gối|chăn|nệm|thảm|võng|ghế|bàn|kệ|tủ|máy|sạc|pin|loa|chuột|bút|vở|sách|son|son môi|nước hoa|đồng hồ|tai nghe|ô|dù|ô dù|áo mưa|điện thoại|laptop|tivi|tủ lạnh|xe đạp|bàn phím|tã|bỉm|bình sữa|sữa bột|xe đẩy|nôi|núm ti|máy hút sữa|bát|chén|đĩa|bát đĩa|đũa|thìa|muỗng|thớt|dao|kéo|khăn|tất|vớ|găng tay|khẩu trang|ốp lưng|cáp|tạ|dầu gội|sữa tắm|kem chống|bàn chải|kem đánh|lược|gương|rèm|chổi|cây lau|bếp|lò|ấm|vali|ví da|thắt lưng|dây nịt|cặp|nhẫn|vòng tay|dây chuyền|bông tai"
    .split("|")
    .map((p) => p.split(" ").map(vkey).join(" ")),
);
/** Ở vị trí i có tên một loại hàng thường gặp không ("tai nghe", "son"). Chữ không dấu chỉ tính khi dài ≥ 4 ("laptop"). */
function commonTypeAt(ws: string[], i: number): boolean {
  const two = ws[i + 1] ? `${vkey(ws[i])} ${vkey(ws[i + 1])}` : "";
  if (two && COMMON_TYPES.has(two) && (fold(ws[i]) !== ws[i] || fold(ws[i + 1]) !== ws[i + 1])) return true;
  return COMMON_TYPES.has(vkey(ws[i])) && (fold(ws[i]) !== ws[i] || ws[i].length >= 4);
}
let typeIndex: { uni: Map<string, number>; bi: Map<string, number>; next: Map<string, Map<string, number>> } | undefined;
/** Khóa so khớp một chữ: chữ không dấu so không dấu, chữ có dấu so đúng dấu. */
const keysOf = (w: string) => [`f:${fold(w)}`, `v:${vkey(w)}`];
/** Câu gõ có dấu ở bất kỳ chữ nào thì so đúng dấu mọi chữ ("mang" ≠ "màng"); gõ không dấu cả câu thì so không dấu. */
const keyFor = (accented: boolean) => (w: string) => (accented ? `v:${vkey(w)}` : `f:${fold(w)}`);

/**
 * Câu có gọi tên một loại hàng cụ thể mà sàn bán không ("đồ chơi", "balo", "thức ăn", "kem") –
 * dựa trên một, hai chữ đầu của tên sản phẩm thật (ít nhất 2 món). Bỏ qua chữ chung chung như "đồ", "bộ".
 */
export function namesType(words: string[]): boolean {
  if (!typeIndex) {
    typeIndex = { uni: new Map(), bi: new Map(), next: new Map() };
    const add = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1);
    for (const p of PRODUCTS) {
      const w = p.name.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, " ").split(/\s+/).filter(Boolean);
      let i = 0;
      while (i < w.length && NAME_NOISE.test(fold(w[i]))) i++;
      if (!w[i]) continue;
      for (const k of new Set(keysOf(w[i]))) {
        add(typeIndex.uni, k);
        if (!typeIndex.next.has(k)) typeIndex.next.set(k, new Map());
        add(typeIndex.next.get(k)!, fold(w[i + 1] ?? ""));
      }
      if (w[i + 1]) for (const a of new Set(keysOf(w[i]))) for (const b of new Set(keysOf(w[i + 1]))) add(typeIndex.bi, `${a} ${b}`);
    }
  }
  const ws = words.map((w) => w.toLowerCase()).filter(Boolean);
  const acc = ws.some((w) => fold(w) !== w);
  const keyOf = keyFor(acc);
  // "đồ dùng nhà bếp", "dụng cụ học tập": chữ sau "đồ dùng / dụng cụ / vật dụng" là nơi dùng, cả cụm là một nhu cầu.
  const skip = new Set<number>();
  for (let i = 0; i + 1 < ws.length; i++) if (/^(do dung|dung cu|vat dung)$/.test(`${fold(ws[i])} ${fold(ws[i + 1])}`)) [i + 2, i + 3].forEach((k) => skip.add(k));
  // Chữ chỉ người ("sinh viên", "học sinh", "nhân viên", "năm nhất") không phải tên hàng ("viên uống", "nhất").
  for (let i = 0; i + 1 < ws.length; i++) if (/^(sinh vien|hoc sinh|nhan vien|giao vien|nam nhat|nam hai|nam ba|nam cuoi|tan sinh)$/.test(`${fold(ws[i])} ${fold(ws[i + 1])}`)) [i, i + 1].forEach((k) => skip.add(k));
  for (let i = 0; i < ws.length; i++) {
    if (skip.has(i)) continue;
    const f = fold(ws[i]);
    if (i + 1 < ws.length && !skip.has(i + 1)) {
      const f2 = fold(ws[i + 1]);
      if (!(GENERIC_TYPE.has(f) && GENERIC_TYPE.has(f2)) && !isStop(ws[i + 1], acc) && (typeIndex.bi.get(`${keyOf(ws[i])} ${keyOf(ws[i + 1])}`) ?? 0) >= 2) return true;
    }
    if (commonTypeAt(ws, i)) return true;
    if (isStop(ws[i], acc) || GENERIC_TYPE.has(f)) continue;
    // Một chữ chỉ tính là tên loại hàng khi chữ sau nó trong tên sản phẩm đa dạng ("áo thun / áo khoác"),
    // không phải nửa đầu của một từ ghép cố định ("đồng" luôn đi với "hồ", "thức" với "ăn").
    const n = typeIndex.uni.get(keyOf(ws[i])) ?? 0;
    const top = Math.max(0, ...(typeIndex.next.get(keyOf(ws[i]))?.values() ?? []));
    if (n >= 2 && top < n * 0.8) return true;
  }
  return false;
}

// ---------- Sửa lỗi gõ ----------
let vocab: Map<string, number> | undefined;

/** Khoảng cách sửa ≤ 1 (thay / thêm / bớt một chữ cái, hoặc đổi chỗ hai chữ cạnh nhau). */
function near1(a: string, b: string): boolean {
  if (a === b) return false;
  if (Math.abs(a.length - b.length) > 1) return false;
  if (a.length === b.length) {
    const d = [...a].map((c, i) => (c !== b[i] ? i : -1)).filter((i) => i >= 0);
    return d.length === 1 || (d.length === 2 && d[1] === d[0] + 1 && a[d[0]] === b[d[1]] && a[d[1]] === b[d[0]]);
  }
  const [s, l] = a.length < b.length ? [a, b] : [b, a];
  for (let i = 0; i < l.length; i++) if (l.slice(0, i) + l.slice(i + 1) === s) return true;
  return false;
}

/**
 * Sửa chữ gõ sai không có trong tên hàng nào ("tai ngje" → "tai nghe", "noi com dien" giữ nguyên).
 * Chỉ sửa khi có đúng một chữ gần nhất xuất hiện nhiều trong tên sản phẩm. Trả lại câu không dấu.
 */
export function autocorrect(q: string): string {
  if (!vocab) {
    vocab = new Map();
    for (const p of PRODUCTS) for (const w of new Set(fold(p.name).split(/[^a-z0-9]+/))) if (w.length >= 2) vocab.set(w, (vocab.get(w) ?? 0) + 1);
  }
  const words = fold(q).split(/\s+/).filter(Boolean);
  let changed = false;
  const out = words.map((w) => {
    if (w.length < 3 || /\d/.test(w) || vocab!.has(w) || NEED_STOP.has(w)) return w;
    const cands = [...vocab!.entries()].filter(([v, n]) => n >= 3 && near1(w, v)).sort((a, b) => b[1] - a[1]);
    if (!cands.length || (cands.length > 1 && cands[1][1] * 2 > cands[0][1])) return w;
    changed = true;
    return cands[0][0];
  });
  return changed ? out.join(" ") : q;
}

