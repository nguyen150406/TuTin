// So khớp "cùng một món" (SAA-21, bản 1 chỉ bằng code). Bước kiểm chứng chỉ giữ "chỗ rẻ hơn"
// khi kết quả là `chac_chan` (docs/02 mục 6 bước 4). Bản sau thêm một lệnh LLM nhỏ cho ca khó.

export type MatchVerdict = "chac_chan" | "kha_chac" | "khac_mon";
export type MatchResult = { verdict: MatchVerdict; reason: string };

export function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/(\d),(\d)/g, "$1.$2") // 4,2 lít → 4.2
    .replace(/[^a-z0-9.+ ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const UNIT = /^(\d+(?:\.\d+)?)(gb|tb|ml|l|lit|g|kg|mg|w|mah|inch|cm|mm|vien|goi|hop)$/;

/** Thông số có đơn vị: dung lượng, dung tích, khối lượng, công suất… → "128gb", "4.2l". */
export function specs(s: string): Set<string> {
  const n = normalize(s).replace(/(\d)\s+(gb|tb|ml|lit|l|g|kg|mg|w|mah|inch|cm|mm|vien|goi|hop)\b/g, "$1$2");
  const out = new Set<string>();
  for (const t of n.split(" ")) {
    const m = t.match(UNIT);
    if (m) out.add(`${Number(m[1])}${m[2] === "lit" ? "l" : m[2]}`);
  }
  return out;
}

/** Mã mẫu: từ có cả chữ và số (ey401d15, wh1000xm5, a15) hoặc số đứng riêng (buds 6, iphone 16). */
export function modelTokens(s: string): Set<string> {
  const out = new Set<string>();
  for (const t of normalize(s).split(" ")) {
    if (UNIT.test(t)) continue;
    if (/[a-z]/.test(t) && /\d/.test(t) && t.length >= 2) out.add(t.replace(/\./g, ""));
    else if (/^\d{1,4}$/.test(t)) out.add(t);
  }
  return out;
}

const VARIANT_WORDS = ["pro", "max", "plus", "ultra", "lite", "mini", "play", "active", "se", "fe", "air"];
const BUNDLE = /\b(combo|set|bo \d|x ?\d+ hop|\d+ ?x)\b/;

function words(s: string): Set<string> {
  return new Set(normalize(s).split(" "));
}

/**
 * Từ quảng cáo / kết nối chung chung, không phân biệt món ("True Wireless Earbuds … Bluetooth 5.0 Hàng chính hãng"
 * so với "Tai nghe không dây …" – thấy 02/12). Chỉ bỏ khi so tỉ lệ từ chung (món không có mã mẫu).
 */
const FILLER = new Set(
  "hang chinh true wireless earbud earbuds bluetooth khong day tws new moi nguyen seal fullbox full box bao hanh thang nam gia re freeship sale hot ban quoc te cao cap chat luong".split(" "),
);
const meaningful = (ws: Set<string>) => {
  const kept = [...ws].filter((w) => w.length > 1 && !FILLER.has(w) && !/^\d+\.\d+$/.test(w));
  return kept.length ? kept : [...ws].filter((w) => w.length > 1);
};

/** Hàng cũ, trưng bày, tân trang ("Máy lọc … 4 Lite - Cũ", CellphoneS 1,4 triệu so với 2,49 triệu hàng mới – thấy 01/12). */
const USED = /(^|\s)(cu(?!\s+sac)|like ?new|da kich hoat|trung bay|qua su dung|refurbished|renewed|tan trang)(\s|$)/;
/** Mã hàng của nhà sản xuất (BHR5274GL, MQD83VN): bên bán ghi thêm thì không làm đổi món. */
const SKU = /^[a-z]{2,5}\d{3,}[a-z]{0,4}$/;
const COMPARISON = /(^|\s)(so sanh|vs)(\s|$)/;
/** Tên bắt đầu bằng phụ kiện ("Lõi lọc không khí Xiaomi 4 Lite") là phụ kiện của món, không phải món. */
const ACCESSORY_START = /^(loi loc|mang loc|bo loc|tam loc|phu kien|op lung|op |bao da|bao case|bao op|case |vo bao ve|vo op|vo case|tui dung|hop dung|mieng dan|kinh cuong luc|cuong luc|day deo|linh kien|cu sac|cap sac|sac )/;

export function matchProduct(original: string, candidate: string): MatchResult {
  const a = normalize(original);
  const b = normalize(candidate);
  if (!a || !b) return { verdict: "khac_mon", reason: "Thiếu tên để so" };
  // Trang so sánh hai món ("So sánh A và B", "A vs B") không phải trang bán A.
  if (COMPARISON.test(b) && !COMPARISON.test(a)) return { verdict: "khac_mon", reason: "Trang so sánh nhiều món, không phải trang bán" };
  if (ACCESSORY_START.test(b) && !ACCESSORY_START.test(a)) return { verdict: "khac_mon", reason: "Phụ kiện của món, không phải món" };
  if (USED.test(b) && !USED.test(a)) return { verdict: "khac_mon", reason: "Hàng cũ / trưng bày, không phải hàng mới" };

  const ma = modelTokens(a);
  const mb = modelTokens(b);
  const missingModel = [...ma].filter((t) => !mb.has(t));
  const extraModel = [...mb].filter((t) => !ma.has(t) && /[a-z]/.test(t) && !SKU.test(t));

  const sa = specs(a);
  const sb = specs(b);
  const conflictSpec = [...sa].some((x) => sb.size > 0 && !sb.has(x) && [...sb].some((y) => y.replace(/[\d.]/g, "") === x.replace(/[\d.]/g, "")));
  if (conflictSpec) return { verdict: "khac_mon", reason: `Khác thông số (${[...sa].join(", ")} so với ${[...sb].join(", ")})` };

  const wa = words(a);
  const wb = words(b);
  const variantDiff = VARIANT_WORDS.filter((v) => wa.has(v) !== wb.has(v));
  if (variantDiff.length) return { verdict: "khac_mon", reason: `Khác phiên bản (${variantDiff.join(", ")})` };

  if (BUNDLE.test(a) !== BUNDLE.test(b)) return { verdict: "kha_chac", reason: "Một bên là combo / bộ" };

  if (ma.size === 0) {
    // Không có mã mẫu (vd mỹ phẩm): so tỉ lệ từ chung.
    const ka = meaningful(wa);
    const kb = new Set(meaningful(wb));
    const ratio = ka.filter((w) => kb.has(w)).length / Math.max(1, ka.length);
    if (ratio >= 0.8 && (sa.size === 0 || [...sa].every((x) => sb.has(x)))) return { verdict: "kha_chac", reason: "Tên gần giống, không có mã mẫu để chắc chắn" };
    return { verdict: "khac_mon", reason: "Tên khác nhiều" };
  }
  if (missingModel.length) return { verdict: "khac_mon", reason: `Thiếu mã mẫu ${missingModel.join(", ")}` };
  if (extraModel.length) return { verdict: "kha_chac", reason: `Bên kia có thêm mã ${extraModel.join(", ")}` };
  if (sa.size && ![...sa].every((x) => sb.has(x))) return { verdict: "kha_chac", reason: "Bên kia không ghi thông số" };
  return { verdict: "chac_chan", reason: "Cùng mã mẫu và thông số" };
}
