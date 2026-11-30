import type { TikiSearchItem } from "@/lib/tools/tiki";
import { rankCandidates } from "./advice";
import { normalize } from "./match";
import { KEYWORDS } from "./seller-questions";

// Hỏi lại khi tên quá chung chung (SAA-23, docs/02 mục 8 sự kiện ask): chỉ hỏi 1 câu, kèm tối đa 3 gợi ý bấm nhanh.
// "Chung chung" = gõ tên không kèm link, không có số (mẫu, dung tích…), nhận ra loại hàng, và bỏ tên loại hàng + chữ mô tả
// chung thì chỉ còn tối đa 2 chữ (thường là tên hãng: "tai nghe sony", "sữa rửa mặt paula choice") hoặc không còn gì.
// Còn từ 3 chữ trở lên ("kem chống nắng la roche posay anthelios") coi như đã nói mẫu: không hỏi.

const CATEGORY = KEYWORDS.map(([, re]) => new RegExp(re.source, "g"));

// Chữ mô tả chung, không chỉ ra mẫu nào (đã bỏ dấu, viết thường).
const GENERIC =
  /\b(khong day|co day|true wireless|wireless|bluetooth|chong on|chong nuoc|khong dau|thong minh|mini|gia re|re|chinh hang|hang|cao cap|tot nhat|tot|loai nao|nao|ban chay|hot|moi|xin|dep|chat luong|cho be|tre em|cho nam|cho nu|nam|nu|nguoi gia|gia dinh|van phong|choi game|gaming|the thao|du lich|sieu|loai|cai|chiec|mot|mua|can|muon|nen|san pham|sp|dien|nhe|lon|nho|cam tay|de ban|treo tuong|chay bo|hoc sinh|sinh vien|smart|pro|khong khi|nuoc|chen|bat|quan ao|toc|sinh to|trai cay|hoa qua|bui|tia uv)\b/g;

const MAX_WORDS = 7;
/** Tối đa bấy nhiêu chữ còn lại (tên hãng) vẫn coi là chung chung. */
const MAX_BRAND_WORDS = 2;

/** Bỏ tên loại hàng + chữ mô tả chung (đã bỏ dấu). Trả phần còn lại (thường là hãng / mẫu) và có nhận ra loại hàng không. */
function stripCategory(n: string): { rest: string[]; hadCategory: boolean } {
  let rest = n;
  let hadCategory = false;
  for (const re of CATEGORY) {
    const next = rest.replace(re, " ");
    if (next !== rest) hadCategory = true;
    rest = next;
  }
  return { rest: rest.replace(GENERIC, " ").split(" ").filter(Boolean), hadCategory };
}

/** Tên gõ tay có quá chung chung để kiểm một món cụ thể không (vd "tai nghe bluetooth", "nồi chiên không dầu", "tai nghe sony"). */
export function isVagueName(name: string): boolean {
  const n = normalize(name);
  if (!n || /\d/.test(n) || n.split(" ").length > MAX_WORDS) return false;
  const { rest, hadCategory } = stripCategory(n);
  if (!hadCategory) return false; // không nhận ra loại hàng: không đoán, cứ kiểm như bình thường
  return rest.length <= MAX_BRAND_WORDS;
}

/** Phần tên hãng người dùng gõ (đã bỏ dấu), để lọc gợi ý đúng hãng. */
export function brandWords(name: string): string[] {
  return stripCategory(normalize(name)).rest.filter((w) => w.length >= 3);
}

/**
 * Câu tìm đưa tên hãng lên trước khi người dùng gõ loại hàng trước ("sữa rửa mặt paula choice" → "paula choice sữa rửa mặt").
 * Tìm có lọc tên miền hay trả 0 kết quả với thứ tự loại hàng trước + tên hãng gõ sai ("paula choice" thay vì "Paula's Choice").
 * Không có đoạn loại hàng ở đầu thì trả nguyên câu.
 */
export function brandFirstQuery(q: string): string {
  const words = q.split(" ").filter(Boolean);
  let cut = 0;
  for (let k = 1; k < words.length && k <= 5; k++) {
    const { rest, hadCategory } = stripCategory(normalize(words.slice(0, k).join(" ")));
    if (hadCategory && rest.length === 0) cut = k;
  }
  return cut ? [...words.slice(cut), ...words.slice(0, cut)].join(" ") : q;
}

/** Câu hỏi lại cho tên chung chung. */
export function vagueQuestion(name: string): string {
  return `"${name.trim()}" có nhiều mẫu khác nhau. Bạn đang xem mẫu nào? Chọn một gợi ý hoặc gõ tên hãng và mẫu.`;
}

/** Bỏ đuôi quảng cáo của tên trên Tiki ("- Hàng chính hãng", "| Bảo hành 12 tháng"), cắt cho vừa nút bấm. */
export function shortProductName(name: string, max = 60): string {
  let s = name.split(/\s+[-–|]\s+|,\s+/)[0].replace(/\s*[([].*$/, "").replace(/\s+/g, " ").replace(/[\s:;,.]+$/, "").trim();
  if (s.length < 8) s = name.replace(/\s+/g, " ").trim();
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  return cut.slice(0, cut.lastIndexOf(" ") > 20 ? cut.lastIndexOf(" ") : max).trim();
}

/** Tối đa 3 gợi ý mẫu cụ thể từ kết quả tìm Tiki: bỏ phụ kiện, bỏ trùng, xếp theo điểm × số đánh giá. */
export function vagueSuggestions(items: TikiSearchItem[], query: string): string[] {
  const out: string[] = [];
  // Có tên hãng thì chỉ gợi ý món đúng hãng (Tiki hay trả hãng khác khi không có hàng của hãng đó).
  const brand = brandWords(query);
  for (const it of rankCandidates(items, query)) {
    if (brand.length && !brand.every((w) => normalize(it.name).includes(w))) continue;
    const s = shortProductName(it.name);
    if (!out.some((x) => normalize(x) === normalize(s))) out.push(s);
    if (out.length === 3) break;
  }
  return out;
}
