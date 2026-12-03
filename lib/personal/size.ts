import type { Profile } from "./profile";

// Gợi ý size từ số đo (code, không cần model):
// 1) Ưu tiên bảng size của chính shop ghi trong phân loại: "L (60-70kg)", "M(48-53)kg", "2XL (<105Kg)", "1m60-1m70".
// 2) Không có thì dùng bảng size phổ biến ở Việt Nam theo giới tính (cân nặng + chiều cao, lấy size lớn hơn để không chật).
// 3) Giày: chiều dài bàn chân → size EU. Quần số (28, 30…): vòng eo → inch.
// Kiểu mặc "rộng" tăng một size; luôn nói rõ căn cứ để người dùng tự cân nhắc.
// sizeForProduct: trang kết quả kiểm (chưa có bảng size của shop) – chỉ dùng bảng phổ biến, nhắc so lại với shop.

export type SizeAdvice = { value: string; reason: string; basis: "shop" | "chuan" | "chan" | "eo" };

const LETTERS = ["XS", "S", "M", "L", "XL", "2XL", "3XL", "4XL", "5XL", "6XL"];

/** "XXL" → "2XL", "Size L (60-70kg)" → "L". */
export function letterOf(label: string): string | undefined {
  const t = label.toUpperCase().replace(/\s+/g, " ");
  const m = t.match(/(?<![A-Z0-9])(X{0,5}[SML]|[2-6]XL|XS)(?![A-Z0-9])/);
  if (!m) return undefined;
  const v = m[1];
  const x = v.match(/^(X{2,5})L$/);
  if (x) return `${x[1].length}XL`;
  return v === "XXS" ? "XS" : v;
}

const range = (label: string, unit: "kg" | "cm"): [number, number] | undefined => {
  const t = label.toLowerCase().replace(/,/g, ".");
  if (unit === "kg") {
    const lt = t.match(/<\s*(\d{2,3})\s*kg/);
    if (lt) return [0, Number(lt[1])];
    const m = t.match(/(\d{2,3})\s*(?:kg)?\s*[-–~]\s*(\d{2,3})\s*\)?\s*kg/) ?? t.match(/\((\d{2,3})\s*[-–]\s*(\d{2,3})\)\s*kg/);
    return m ? [Number(m[1]), Number(m[2])] : undefined;
  }
  const m = t.match(/1m(\d{2})\s*[-–~]\s*1m(\d{2})/) ?? t.match(/(1\d{2})\s*[-–~]\s*(1\d{2})\s*cm/);
  return m ? [Number(m[1].length === 2 ? `1${m[1]}` : m[1]), Number(m[2].length === 2 ? `1${m[2]}` : m[2])] : undefined;
};

// Bảng phổ biến (cân nặng tối đa, chiều cao tối đa) cho S…3XL.
const CHART = {
  nam: { kg: [58, 65, 72, 80, 88, 96], cm: [165, 170, 175, 180, 185, 190] },
  nu: { kg: [46, 52, 58, 64, 70, 76], cm: [155, 160, 165, 170, 175, 180] },
  chung: { kg: [52, 59, 66, 73, 80, 88], cm: [160, 166, 172, 178, 184, 190] },
} as const;

const idx = (limits: readonly number[], v: number) => {
  const i = limits.findIndex((x) => v <= x);
  return i < 0 ? limits.length - 1 : i;
};

function bumpUp(available: string[], target: string): string | undefined {
  const order = (l: string) => LETTERS.indexOf(l);
  const want = order(target);
  const av = available.map((a) => ({ a, o: order(letterOf(a) ?? "") })).filter((x) => x.o >= 0);
  if (!av.length) return undefined;
  const ok = av.filter((x) => x.o >= want).sort((a, b) => a.o - b.o)[0];
  return (ok ?? av.sort((a, b) => b.o - a.o)[0]).a;
}

const isShoe = (name: string, cat?: string) => cat === "giay-dep" || /giày|dép|sandal|sneaker|boot/i.test(name);

export function suggestSize(optionName: string, values: string[], p: Profile | undefined, ctx: { name: string; cat?: string }): SizeAdvice | undefined {
  if (!p || !values.length || !/size|cỡ|kích/iu.test(optionName)) return undefined;
  const rong = p.fit === "rong";

  // Giày: số EU 34–46.
  const nums = values.map((v) => ({ v, n: Number(v.match(/(?<!\d)(3[3-9]|4[0-8])(?:[.,]5)?(?!\d)/)?.[0]?.replace(",", ".")) })).filter((x) => x.n);
  if (nums.length >= 2 && isShoe(ctx.name, ctx.cat)) {
    if (!p.foot_cm) return undefined;
    const eu = (p.foot_cm + 1.5) * 1.5;
    const pick = nums.filter((x) => x.n >= eu - 0.4).sort((a, b) => a.n - b.n)[0] ?? nums.sort((a, b) => b.n - a.n)[0];
    return { value: pick.v, reason: `Chân dài ${p.foot_cm} cm ≈ size ${Math.round(eu * 2) / 2} (EU); chọn ${pick.v}${pick.n < eu - 0.4 ? " (lớn nhất shop có)" : ""}`, basis: "chan" };
  }

  // Bảng size của shop theo cân nặng / chiều cao.
  if (p.weight_kg) {
    const rows = values.map((v) => ({ v, r: range(v, "kg") })).filter((x) => x.r) as { v: string; r: [number, number] }[];
    if (rows.length >= 2) {
      const sorted = rows.sort((a, b) => a.r[1] - b.r[1]);
      let i = sorted.findIndex((x) => p.weight_kg! <= x.r[1]);
      if (i < 0) i = sorted.length - 1;
      if (rong && i < sorted.length - 1) i++;
      const hit = sorted[i];
      return { value: hit.v, reason: `Bảng size của shop: ${hit.v}; bạn ${p.weight_kg} kg${rong ? ", thích mặc rộng nên tăng một size" : ""}`, basis: "shop" };
    }
  }
  if (p.height_cm) {
    const rows = values.map((v) => ({ v, r: range(v, "cm") })).filter((x) => x.r) as { v: string; r: [number, number] }[];
    if (rows.length >= 2) {
      const sorted = rows.sort((a, b) => a.r[1] - b.r[1]);
      let i = sorted.findIndex((x) => p.height_cm! <= x.r[1]);
      if (i < 0) i = sorted.length - 1;
      if (rong && i < sorted.length - 1) i++;
      return { value: sorted[i].v, reason: `Bảng size của shop theo chiều cao; bạn cao ${p.height_cm} cm`, basis: "shop" };
    }
  }

  // Quần số theo vòng eo (inch).
  const waistNums = values.map((v) => ({ v, n: Number(v.match(/(?<!\d)(2[4-9]|3[0-9]|4[0-4])(?!\d)/)?.[0]) })).filter((x) => x.n);
  if (waistNums.length >= 2 && /quần|jean|kaki|short|váy/i.test(ctx.name) && p.waist_cm) {
    const inch = p.waist_cm / 2.54;
    const pick = waistNums.filter((x) => x.n >= inch - 0.5).sort((a, b) => a.n - b.n)[0] ?? waistNums.sort((a, b) => b.n - a.n)[0];
    return { value: pick.v, reason: `Eo ${p.waist_cm} cm ≈ ${Math.round(inch)} inch`, basis: "eo" };
  }

  // Bảng phổ biến theo chữ S/M/L.
  const letters = values.filter((v) => letterOf(v));
  if (letters.length >= 2 && (p.weight_kg || p.height_cm)) {
    const chart = CHART[p.gender ?? "chung"];
    const i = Math.max(p.weight_kg ? idx(chart.kg, p.weight_kg) : 0, p.height_cm ? idx(chart.cm, p.height_cm) : 0) + (rong ? 1 : 0);
    const target = LETTERS[Math.min(i + 1, LETTERS.length - 1)]; // chart bắt đầu từ S (LETTERS[1])
    const pick = bumpUp(letters, target);
    if (!pick) return undefined;
    const who = p.gender === "nam" ? "nam" : p.gender === "nu" ? "nữ" : "chung";
    return {
      value: pick,
      reason: `Bảng size phổ biến (${who}): ${[p.height_cm ? `cao ${p.height_cm} cm` : "", p.weight_kg ? `${p.weight_kg} kg` : ""].filter(Boolean).join(", ")} → ${target}${letterOf(pick) !== target ? `; shop không có ${target} nên chọn ${letterOf(pick)}` : ""}${rong ? " (đã tăng một size vì bạn thích mặc rộng)" : ""}. Shop không ghi bảng size, nên xem thêm số đo của shop.`,
      basis: "chuan",
    };
  }
  return undefined;
}

export type ProductGender = "nam" | "nu" | "unisex";

/** Giới tính món hàng nhắm tới, đọc từ tên ("Áo thun nữ", "Giày nam", "unisex"). "Việt Nam", "Nam Định" không tính. */
export function productGender(name: string): ProductGender | undefined {
  const t = name.toLowerCase();
  if (/unisex|nam\s*[-–/&,]?\s*nữ|nữ\s*[-–/&,]?\s*nam|cặp đôi|couple/u.test(t)) return "unisex";
  const nu = /(?<![\p{L}])(nữ|women|woman|girl|bé gái|phụ nữ|mẹ bầu|bà bầu|váy|đầm)(?![\p{L}])/u.test(t);
  const nam = /(?<![\p{L}])(nam|men|man|boy|bé trai)(?![\p{L}])(?!\s*(định|bộ|mỹ|phi|á|cực|kinh|hàn|sơn))/u.test(t.replace(/việt\s+nam|miền\s+nam|phương\s+nam|hướng\s+nam/gu, ""));
  if (nu && nam) return "unisex";
  return nu ? "nu" : nam ? "nam" : undefined;
}

const CHECK_SHOP = "Mỗi hãng một form, bạn so lại với bảng size của shop trước khi đặt.";

/** Size gợi ý trên trang kết quả từ hồ sơ trên máy: giày theo chân, quần số theo eo, áo / quần chữ theo bảng phổ biến. */
export function sizeForProduct(p: Profile | undefined, ctx: { name: string; category: string }): { value: string; reason: string } | undefined {
  if (!p) return undefined;
  if (ctx.category === "giay" || (ctx.category === "quan_ao" && isShoe(ctx.name))) {
    if (!p.foot_cm) return undefined;
    const eu = (p.foot_cm + 1.5) * 1.5;
    const value = String(Math.ceil(eu - 0.4));
    return { value, reason: `Chân dài ${String(p.foot_cm).replace(".", ",")} cm ≈ size ${value} (EU). ${CHECK_SHOP}` };
  }
  if (ctx.category !== "quan_ao") return undefined;
  if (/jean|kaki|quần tây|quần âu/i.test(ctx.name) && p.waist_cm) {
    const inch = p.waist_cm / 2.54;
    const value = String(Math.ceil(inch - 0.5));
    return { value, reason: `Eo ${p.waist_cm} cm ≈ ${value} inch (quần số). ${CHECK_SHOP}` };
  }
  if (!p.weight_kg && !p.height_cm) return undefined;
  const g = productGender(ctx.name);
  const who = g === "nam" || g === "nu" ? g : (p.gender ?? "chung");
  const chart = CHART[who];
  const rong = p.fit === "rong";
  const i = Math.max(p.weight_kg ? idx(chart.kg, p.weight_kg) : 0, p.height_cm ? idx(chart.cm, p.height_cm) : 0) + (rong ? 1 : 0);
  const value = LETTERS[Math.min(i + 1, LETTERS.length - 1)];
  const body = [p.height_cm ? `cao ${p.height_cm} cm` : "", p.weight_kg ? `${p.weight_kg} kg` : ""].filter(Boolean).join(", ");
  const label = who === "nam" ? "nam" : who === "nu" ? "nữ" : "chung";
  return { value, reason: `Bảng size phổ biến (${label}): ${body}${rong ? ", thích mặc rộng nên tăng một size" : ""}. ${CHECK_SHOP}` };
}
