import type { ScamSignal } from "@/lib/schema/check";

// Gợi ý dấu hiệu lừa đảo (SAA-30; spec 03/12 mục 4.1): code bắt các mẫu chữ / số rõ ràng rồi đưa agent dưới tên scam_hints.
// Agent tự đánh giá và quyết có dùng không. Chỉ gợi ý mức nặng mà agent bỏ qua mới bị verify gắn lại (sàn an toàn).
// Ưu tiên KHÔNG báo nhầm món chính hãng: chỉ bắt câu hứa hẹn rõ, bỏ qua câu phủ định
// ("không có tác dụng thay thế thuốc chữa bệnh" là câu bắt buộc trên nhãn thực phẩm chức năng).

export type RuleSignal = Omit<ScamSignal, "source_ids">;

export type RuleInput = {
  /** Tên sản phẩm (có thể lấy từ đường dẫn: không dấu, nối bằng gạch ngang). */
  name?: string;
  /** Chữ trang sản phẩm gốc / mô tả của người bán. */
  text?: string;
  tier?: number;
  price?: number;
  reviewCount?: number;
  /** Nội dung vài review trên sàn. */
  reviews?: string[];
  /** Giá đã kiểm chứng ở nhà bán lẻ tier 1–2 của cùng món. */
  refPrices?: number[];
};

const DIACRITIC = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;

/** Bỏ dấu tiếng Việt (đ → d). */
export function stripVi(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D");
}

const DISEASES = "ung thư|tiểu đường|đái tháo đường|gout|gút|cao huyết áp|huyết áp cao|tai biến|đột quỵ|viêm gan|xơ gan|suy thận|hiv|parkinson|alzheimer|vô sinh";

const CURE: string[] = [
  "chữa (?:khỏi|dứt điểm|tận gốc|bách bệnh)",
  "(?:trị|điều trị|đặc trị) (?:dứt điểm|tận gốc|khỏi hẳn)",
  "khỏi (?:hẳn|100%|hoàn toàn|vĩnh viễn)",
  // Không bắt "điều trị / hỗ trợ điều trị bệnh X": cách viết phổ biến trên hàng thật (đã soi 48 món Tiki).
  `(?:chữa|đẩy lùi|đánh bay|khỏi|hết hẳn|dứt) (?:bệnh |hẳn |luôn )?(?:${DISEASES})`,
  "thay thế (?:hoàn toàn )?thuốc",
  "(?:không cần|ngưng|bỏ) (?:dùng |uống )?thuốc",
  "cam kết khỏi|không khỏi hoàn tiền|hoàn tiền nếu không khỏi",
];

const OFF_PLATFORM: string[] = [
  "chuyển khoản (?:trước|riêng|qua zalo)",
  "(?:đặt hàng|mua hàng|giao dịch|thanh toán) (?:qua|bằng|trên) (?:zalo|facebook|messenger|fb)",
  "(?:mua|giao dịch|thanh toán|đặt) ngoài sàn",
  "(?:inbox|ib|nhắn tin|liên hệ|kết bạn|add) (?:shop )?(?:qua )?zalo (?:để )?(?:được )?(?:giá|đặt|mua|giảm)",
  "zalo[: ]*0\\d(?:[ .]?\\d){8}",
];

type Compiled = { vi: RegExp; ascii: RegExp };
const compile = (srcs: string[]): Compiled => {
  const src = srcs.map((s) => `(?:${s})`).join("|");
  return { vi: new RegExp(src, "gi"), ascii: new RegExp(stripVi(src), "gi") };
};
const CURE_RE = compile(CURE);
const OFF_RE = compile(OFF_PLATFORM);
// Phủ định ngay trước câu khớp, cách tối đa 3 từ: "không có tác dụng thay thế thuốc", "không yêu cầu chuyển khoản trước".
const NEGATION = /(?:không|chẳng|chưa|khong|chang|chua)(?:\s+[^\s]+){0,3}\s*$/i;

/** Câu khớp đầu tiên không bị phủ định ngay phía trước; trả đoạn trích ngắn quanh câu đó. */
function findClaim(raw: string, re: Compiled): string | undefined {
  const text = raw.replace(/[-_]+/g, " ").replace(/\s+/g, " ").normalize("NFC");
  // Chữ có dấu → mẫu có dấu (tránh "chưa khỏi" thành "chua khoi"); chữ không dấu (tên từ đường dẫn) → mẫu không dấu.
  const r = DIACRITIC.test(text) ? re.vi : re.ascii;
  const lower = text.toLowerCase();
  const same = lower.length === text.length; // vị trí khớp dùng lại được cho đoạn trích gốc
  r.lastIndex = 0;
  for (let m = r.exec(lower); m; m = r.exec(lower)) {
    const before = lower.slice(Math.max(0, m.index - 25), m.index);
    if (NEGATION.test(before)) continue;
    const start = Math.max(0, m.index - 30);
    const end = Math.min(text.length, m.index + m[0].length + 30);
    return `${start > 0 ? "…" : ""}${(same ? text : lower).slice(start, end).trim()}${end < text.length ? "…" : ""}`;
  }
  return undefined;
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const vnd = (n: number) => `${Math.round(n).toLocaleString("de-DE")} đ`;

export function scamRules(i: RuleInput): RuleSignal[] {
  const out: RuleSignal[] = [];
  const texts = [i.name, i.text].filter((t): t is string => Boolean(t));

  for (const t of texts) {
    const claim = findClaim(t, CURE_RE);
    if (claim) {
      out.push({ code: "hua_chua_benh", severity: "nang", evidence: `Quảng cáo hứa chữa bệnh: "${claim}"` });
      break;
    }
  }
  for (const t of texts) {
    const claim = findClaim(t, OFF_RE);
    if (claim) {
      out.push({ code: "chuyen_khoan_ngoai_san", severity: "nang", evidence: `Kéo người mua giao dịch ngoài sàn: "${claim}"` });
      break;
    }
  }

  // Mức "nhẹ": trên Tiki nhiều shop hãng / cửa hàng y tế thật cũng chưa có đánh giá (soi thật: Omron, iHealth…);
  // model có thể nâng lên "vừa" khi có thêm dấu hiệu khác.
  if (i.tier === 4 && i.reviewCount !== undefined && i.reviewCount < 50 && i.price && i.price >= 1_000_000) {
    out.push({ code: "it_danh_gia_gia_cao", severity: "nhe", evidence: `Shop thường, ${i.reviewCount} đánh giá, giá ${vnd(i.price)}` });
  }

  const refs = i.refPrices ?? [];
  const claimsGenuine = texts.some((t) => /chính hãng|chinh hang|authentic/i.test(t));
  if (claimsGenuine && i.tier === 4 && i.price && refs.length >= 2) {
    const med = median(refs);
    if (i.price < med * 0.6) {
      out.push({ code: "tu_nhan_chinh_hang", severity: "vua", evidence: `Tự nhận chính hãng nhưng giá ${vnd(i.price)} thấp hơn 40% so với ${vnd(med)} ở nhà bán lẻ lớn` });
    }
  }

  // Giá thấp hơn một nửa giá trung vị ở ≥ 3 nhà bán lẻ lớn bán đúng món (trước 03/12 verify tự gắn; nay là gợi ý).
  if (i.price && refs.length >= 3) {
    const med = median(refs);
    if (i.price < med * 0.5) out.push({ code: "gia_thap_bat_thuong", severity: "vua", evidence: `Giá ${vnd(i.price)} thấp hơn một nửa giá trung vị ${vnd(med)} ở nhà bán lẻ lớn` });
  }

  // Review lặp nguyên văn (≥ 3 bài giống hệt, đủ dài) – dấu hiệu review mua.
  const counts = new Map<string, number>();
  for (const r of i.reviews ?? []) {
    const k = stripVi(r.toLowerCase()).replace(/[^a-z0-9]+/g, " ").trim();
    if (k.length >= 15) counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const dup = [...counts.values()].reduce((a, b) => Math.max(a, b), 0);
  if (dup >= 3) out.push({ code: "review_dang_ngo", severity: "vua", evidence: `${dup} review giống hệt nhau` });

  return out;
}
