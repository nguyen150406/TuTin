// Tìm hàng trên Chợ Mẫu: gõ không dấu vẫn ra, khớp theo từ (không khớp nửa chữ), có từ đồng nghĩa thường gặp.
// Hàm thuần, dùng chung cho ô tìm ở trình duyệt và cho trợ lý TuTin ở server.

/** Bỏ dấu, chữ thường: "Nồi Chiên" → "noi chien". */
export function fold(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

/** Từ đồng nghĩa (đã bỏ dấu): gõ bên trái thì tìm cả bên phải. */
const SYNONYMS: Record<string, string[]> = {
  "tai nghe": ["headphone", "earbuds", "earphone", "airpods", "buds", "tws"],
  "ao am": ["ao sweater", "ao ni", "ao len", "ao khoac", "hoodie", "ao gio", "ao giu nhiet", "ao thu dong"],
  "tat giu am": ["tat cao co", "vo cao co", "tat"],
  "dien thoai": ["smartphone", "iphone", "galaxy", "phone"],
  "may tinh xach tay": ["laptop", "notebook", "macbook"],
  laptop: ["notebook", "macbook", "may tinh xach tay"],
  "sac du phong": ["pin du phong", "power bank", "powerbank"],
  "pin du phong": ["sac du phong", "power bank", "powerbank"],
  "dong ho thong minh": ["smartwatch", "smart watch", "dong ho dinh vi"],
  smartwatch: ["dong ho thong minh"],
  "ao thun": ["ao phong", "t-shirt", "tshirt"],
  "ao phong": ["ao thun", "t-shirt"],
  "giay the thao": ["sneaker", "giay chay bo"],
  sneaker: ["giay the thao"],
  balo: ["ba lo", "backpack"],
  "chong on": ["anc", "khu on", "noise cancelling"],
  "ba lo": ["balo", "backpack"],
  "noi chien": ["noi chien khong dau", "air fryer"],
  "kem chong nang": ["sua chong nang", "gel chong nang", "xit chong nang", "sunscreen"],
  "sua rua mat": ["cleanser", "rua mat"],
  "binh nuoc": ["binh giu nhiet", "binh dung nuoc", "binh nuoc the thao"],
  "binh giu nhiet": ["binh nuoc", "ly giu nhiet", "coc giu nhiet"],
  "loa": ["speaker", "loa bluetooth"],
  "chuot": ["mouse"],
  "ban phim": ["keyboard"],
  "den": ["lamp", "led"],
  "tham yoga": ["tham tap", "yoga mat"],
  "ta": ["ta tay", "dumbbell"],
  "leu": ["leu cam trai", "tent"],
  "ghe": ["ghe xep", "chair"],
  "thuc an cho meo": ["hat cho meo", "pate meo", "cat food"],
  "thuc an cho cho": ["hat cho cho", "dog food"],
  "do choi": ["toy", "lego", "xep hinh"],
  "but": ["but bi", "but gel", "pen"],
  "so": ["so tay", "notebook", "vo"],
  "vali": ["va li", "luggage"],
  "may say toc": ["may say"],
  "ban chai dien": ["ban chai danh rang dien"],
  "khau trang": ["mask"],
  "goi": ["goi ngu", "pillow"],
  "chan": ["chan ga", "chan mong", "men"],
  "ky": ["keo"],
  // Người dùng gõ tiếng Anh.
  headphone: ["tai nghe"],
  headphones: ["tai nghe"],
  earphone: ["tai nghe"],
  earbuds: ["tai nghe"],
  airpods: ["tai nghe"],
  speaker: ["loa"],
  backpack: ["balo", "ba lo"],
  "power bank": ["sac du phong"],
  powerbank: ["sac du phong"],
  charger: ["sac", "cu sac"],
  shoes: ["giay"],
  sneakers: ["giay sneaker", "giay the thao"],
  watch: ["dong ho"],
  phone: ["dien thoai"],
  "t-shirt": ["ao thun"],
  tshirt: ["ao thun"],
  "running shoes": ["giay chay bo", "giay chay"],
  running: ["chay bo"],
  mouse: ["chuot"],
  keyboard: ["ban phim"],
  jacket: ["ao khoac"],
  dress: ["vay", "dam"],
  lipstick: ["son"],
  perfume: ["nuoc hoa"],
  tent: ["leu"],
  "rice cooker": ["noi com dien"],
  "air fryer": ["noi chien khong dau"],
  toy: ["do choi"],
  toys: ["do choi"],
  "coc giu nhiet": ["ly giu nhiet", "binh giu nhiet"],
  "ly giu nhiet": ["coc giu nhiet", "binh giu nhiet"],
  "ghe xep": ["ghe cam trai", "ghe da ngoai", "ghe ngoai troi", "ghe gap"],
  "ghe cam trai": ["ghe da ngoai", "ghe ngoai troi", "ghe xep"],
  "chan ga": ["bo ga", "ga thun", "drap", "ga nem"],
  "ga giuong": ["bo ga", "ga thun", "drap", "ga nem"],
};

const STOP = new Set(["cho", "toi", "minh", "em", "anh", "chi", "can", "mua", "tim", "giup", "voi", "co", "khong", "nao", "cai", "chiec", "mot", "nhung", "cac", "loai", "hang", "san", "pham", "de", "la", "va", "hay", "thi", "o", "nhe", "a", "ah", "duoc", "muon", "dang", "nen", "gi", "tot", "re", "dep", "xin", "y"]);

/** "không dầu", "không dây"… là đặc tính của hàng, không phải từ hỏi: giữ nguyên thành một cụm. */
const KHONG_ATTR = /\bkhong (dau|day|duong|gian|khoi|chi|vien|tham nuoc|tham|bpa|mui|on|ro ri|gay|loi|xuong|quai|nap|co day)\b/g;

// Chữ có dấu mà bỏ dấu thì trùng chữ đệm: "chó" ≠ "cho", "mưa" ≠ "mua" – gõ đúng dấu thì giữ làm từ khóa.
const KEEP_ACCENTED = new Set(["chó", "mưa"]);

/** "ô" (cái ô, ô che mưa) là tên hàng, không phải chữ "ở" bị bỏ – nhưng "ô tô" là xe. Đổi thành một từ riêng để không khớp nhầm "ô tô". */
const umbrella = (q: string) => q.toLowerCase().normalize("NFC").replace(/(?<![\p{L}])ô(?!\s*tô)(?![\p{L}])/gu, " oqdu ");

/** Tách từ khóa có nghĩa (đã bỏ dấu). */
export function keywords(q: string): string[] {
  const keep = new Set(q.toLowerCase().normalize("NFC").split(/[^\p{L}\p{N}]+/u).filter((w) => KEEP_ACCENTED.has(w)).map(fold));
  return fold(umbrella(q))
    .replace(/[^a-z0-9\s-]/g, " ")
    .replace(/\bgoi y\b/g, " ")
    .replace(KHONG_ATTR, (m) => m.replace(/ /g, "_"))
    .split(/\s+/)
    .filter((w) => w && (!STOP.has(w) || keep.has(w)))
    .map((w) => (w === "oqdu" ? "o du" : w.replace(/_/g, " ")));
}

/** Chữ đầu tên hàng là phụ kiện / đồ đi kèm ("Dây sạc đồng hồ…", "Ốp lưng iPhone…"). */
const ACCESSORY_LEAD = /^(tui chong soc|tui|balo|ba lo|ban phim|chuot|lot|day|cap|op|op lung|bao da|bao|tui dung|hop dung|mieng dan|kinh cuong luc|cuong luc|gia do|gia treo|de|chan de|chan ke|bo chuyen doi|cu sac|cuc sac|sac|phu kien|nap|vo boc|mieng|khay|bo dung cu|dung cu|bo ve sinh|nuoc ve sinh|nut|dem|dan|tem|mut|loi|cuon|thay the|linh kien|ke|moc|kep|bom|khoa|chuong|ao boc|ao goi|ao nem|ao trum|ao ghe|ao xe|dau thay|dau|bat phu|bat che|bat trum)\b/;

/** Bỏ phần đầu tên kiểu "[Hàng chính hãng]", "Combo 2", "Set" để biết món chính là gì. */
const leadOf = (foldedName: string) =>
  foldedName
    .replace(/^(\s*[[(【][^\])】]*[\])】]\s*)+/, "")
    .replace(/^(combo|set|bo|lo|cap|hop)\s+\d+\s*(cai|chiec|mon|hop|goi|cuon|chai)?\s*/, "")
    .replace(/^(chinh hang|hang chinh hang|hang nhap khau|new|moi|freeship|sale)\s+/, "")
    .trim();

/** Vị trí (theo từ) của cụm trong tên đã bỏ phần đầu: 0 = tên bắt đầu bằng cụm này; -1 = không có. */
export function phraseWordIndex(foldedName: string, phrase: string): number {
  const name = leadOf(foldedName);
  const m = wordRe(fold(phrase).trim()).exec(name);
  if (!m) return -1;
  const at = m.index + m[1].length;
  return name.slice(0, at).trim() ? name.slice(0, at).trim().split(/\s+/).length : 0;
}

/**
 * Các chữ của `phrase` xuất hiện theo thứ tự trong tên, tổng số chữ chen giữa không quá `gap`
 * ("màn chống muỗi" khớp "màn tuyn mùng chống muỗi"). Chỉ dùng cho cụm từ 3 chữ. Trả về vị trí chữ đầu, -1 nếu không khớp.
 */
export function looseIndex(foldedName: string, phrase: string, gap = 2): number {
  const want = fold(phrase).trim().split(/\s+/);
  // Cụm 2 chữ phải liền nhau ("đệm ghế" không khớp "đệm lót chân bàn ghế").
  if (want.length < 3) return -1;
  const words = foldedName.split(/[^a-z0-9]+/).filter(Boolean);
  for (let i = 0; i < words.length; i++) {
    if (words[i] !== want[0]) continue;
    let j = i;
    let k = 1;
    let extra = 0;
    while (k < want.length && j + 1 < words.length && extra <= gap) {
      j++;
      if (words[j] === want[k]) k++;
      else extra++;
    }
    if (k === want.length && extra <= gap) return i;
  }
  return -1;
}

/** Tên món bắt đầu bằng từ chỉ phụ kiện mà câu tìm không nhắc tới → nhiều khả năng là đồ đi kèm. */
export function accessoryOf(foldedName: string, foldedQuery: string): boolean {
  const m = leadOf(foldedName).match(ACCESSORY_LEAD);
  // Câu tìm có chính món đó (kể cả cách viết khác: "balo" ↔ "ba lô") thì không phải phụ kiện.
  // "củ sạc" khi tìm "sạc nhanh": chữ chính ("sạc") của phần đầu tên có trong câu tìm → đúng món.
  const lastWord = m?.[1].split(" ").pop() ?? "";
  return Boolean(m && ![m[1], ...(SYNONYMS[m[1]] ?? [])].some((v) => hasPhrase(foldedQuery, v)) && !(m[1].includes(" ") && /^(sac|cap|op)$/.test(lastWord) && hasPhrase(foldedQuery, lastWord)));
}

const wordRe = (w: string) => new RegExp(`(^|[^a-z0-9])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^a-z0-9])`);

/** Chữ đã bỏ dấu có chứa cụm `phrase` trọn từ không ("ao" khớp "áo thun", không khớp "bao"). */
export function hasPhrase(foldedText: string, phrase: string): boolean {
  const p = fold(phrase).trim();
  return p.length > 0 && wordRe(p).test(foldedText);
}

/** Các cách gọi khác của một cụm (gồm chính nó). */
export function variantsOf(phrase: string): string[] {
  const p = fold(phrase).trim();
  return [p, ...(SYNONYMS[p] ?? [])];
}

export type Searchable = { name: string; brand?: string; cat: string };

/**
 * Điểm khớp của một món với câu tìm: 0 = không khớp. Cả câu nằm trong tên → điểm cao nhất;
 * không thì mọi từ khóa phải có trong tên / thương hiệu / tên danh mục (gõ không dấu vẫn được).
 */
const TONES = /[\u0300\u0301\u0303\u0309\u0323]/g;

/** Khóa so chữ CÓ dấu, không phụ thuộc chỗ đặt dấu thanh ("hoà" = "hòa") nhưng phân biệt "hồ" ≠ "hố", "gối" ≠ "gói". */
export function vkey(w: string): string {
  const d = w.toLowerCase().normalize("NFD");
  return d.replace(TONES, "").normalize("NFC") + (d.match(TONES) ?? []).join("");
}
const wordsOf = (s: string) => s.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const keyCache = new Map<string, Set<string>>();
function nameKeys(name: string): Set<string> {
  let k = keyCache.get(name);
  if (!k) {
    k = new Set(wordsOf(name).map(vkey));
    if (keyCache.size > 5000) keyCache.clear();
    keyCache.set(name, k);
  }
  return k;
}

/** Mọi chữ CÓ dấu trong `phrase` đều có đúng dấu trong tên ("ví" không khớp "vị", "gối" không khớp "gói"). */
export function strictHas(name: string, phrase: string): boolean {
  const keys = nameKeys(name);
  return wordsOf(phrase).every((w) => fold(w) === w.toLowerCase() || keys.has(vkey(w)));
}

/** Chữ bỏ dấu trùng nhau nhưng khác hẳn loại hàng: tìm "balo" không ra "áo ba lỗ". */
const FALSE_FRIENDS: [RegExp, RegExp][] = [
  [/\b(balo|ba lo)\b/, /(?<![\p{L}])ba lỗ(?![\p{L}])/iu],
  // "sữa cho bé" là sữa uống, không phải sữa tắm / sữa rửa mặt / balo bỉm sữa.
  [/\bsua\b(?! (tam|rua|duong|chong nang))/, /(?<![\p{L}])(sữa (tắm|rửa|dưỡng|chống nắng)|bỉm sữa|keo sữa)(?![\p{L}])/iu],
];

export function matchScore(p: Searchable, q: string, catName = ""): number {
  for (const [fq, fn] of FALSE_FRIENDS) if (fq.test(fold(q)) && !fn.test(q.normalize("NFC")) && fn.test(p.name.normalize("NFC"))) return 0;
  const name = fold(p.name);
  const hay = `${name} ${fold(p.brand ?? "")} ${fold(catName)}`;
  const full = fold(umbrella(q)).trim();
  if (!full) return 1;
  const words = keywords(q);
  // Người dùng gõ có dấu thì chữ có dấu phải khớp đúng dấu (gõ "đồng hồ" không ra "đồng thau… hố ga").
  const parts = new Set((words.length ? words : [full]).flatMap((k) => k.split(" ")));
  const strict = new Map<string, string>();
  for (const w of wordsOf(q)) {
    const f = fold(w);
    if (f !== w.toLowerCase() && parts.has(f)) strict.set(f, vkey(w));
  }
  const strictOk = (w: string) => {
    const need = w.split(" ").filter((x) => strict.has(x));
    if (!need.length) return true;
    const keys = nameKeys(p.name);
    return need.every((x) => keys.has(strict.get(x)!));
  };
  const acc = accessoryOf(name, full) ? 5 : 0;
  // Cả cụm có trong tên: điểm cao nhất, thêm nếu tên bắt đầu bằng cụm đó (đúng món chính, không phải phụ kiện).
  const variants = variantsOf(words.join(" ") || full).concat(full);
  const pos = Math.min(...variants.map((v) => phraseWordIndex(name, v)).map((i) => (i < 0 ? 99 : i)));
  if (pos < 99 && (words.length ? words.every(strictOk) : strictOk(full))) return 10 + (pos <= 1 ? 3 : pos === 2 ? 1 : -3) - acc;
  // Khớp qua từ đồng nghĩa đã soạn sẵn ("ghế xếp" → "ghế cắm trại"): không đòi đúng dấu chữ không có trong từ đồng nghĩa.
  // Chỉ tính khi tên bắt đầu bằng từ đồng nghĩa (đúng loại hàng), không phải nhắc qua ở giữa tên.
  if ((SYNONYMS[fold(words.join(" ") || full).trim()] ?? []).some((v) => { const i = phraseWordIndex(name, v); return i >= 0 && i <= 1; })) return 12.5 - acc;
  if (!words.length) return 0;
  let s = 0;
  let miss = 0;
  let inName = 0;
  words.forEach((w, i) => {
    const direct = hasPhrase(name, w) && strictOk(w);
    const syn = !direct && (SYNONYMS[w] ?? []).some((v) => hasPhrase(name, v));
    if (direct) {
      s += 2;
      inName++;
    } else if (syn) {
      s += 1.5;
      inName++;
    } else if (hasPhrase(hay, w) && strictOk(w)) s += 1;
    else miss++;
    // Từ đầu tiên thường là tên món ("nồi", "áo", "tai nghe"): phải có trong tên, không chỉ trùng tên danh mục.
    if (i === 0 && !direct && !syn) miss += 10;
  });
  // Câu dài (≥ 3 từ) được thiếu một từ (vd "nồi cơm điện mini" vẫn ra nồi cơm điện), bị trừ điểm.
  if (miss > (words.length >= 3 ? 1 : 0) || inName < Math.ceil(words.length / 2)) return 0;
  // Đủ mọi từ trong tên (chỉ không liền nhau: "áo thun cổ tròn nam") gần bằng khớp cả cụm.
  // Tên món nằm tận cuối tên ("túi bọc quần áo treo tủ" khi tìm "tủ quần áo"): món khác loại, chỉ tính là gần đúng.
  if (!miss && inName === words.length) {
    const at = phraseWordIndex(name, words[0]);
    return (at > 4 ? 6.5 : 8 + (at <= 1 ? 1 : 0)) - acc;
  }
  return Math.max(0.1, (s - miss) / words.length + (variants.some((v) => hay.includes(v)) ? 2 : 0) - acc / 2.5);
}

/** Điểm chất lượng 0–1: sao (đã kéo về trung bình khi ít đánh giá) và độ bán chạy. */
export function qualityOf(p: { rating?: number; reviews?: number; rc?: number; sold: number }): number {
  const n = p.reviews ?? p.rc ?? 0;
  const r = p.rating ? (p.rating * n + 4.2 * 15) / (n + 15) : 3.9;
  const pop = Math.min(1, Math.log10(p.sold + 10) / 5);
  return Math.pow(r / 5, 2) * (0.65 + 0.35 * pop);
}
