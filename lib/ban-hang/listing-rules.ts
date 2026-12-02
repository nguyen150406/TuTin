// Bộ kiểm nội dung niêm yết (thuần, dùng được cả ở trình duyệt để kiểm lại khi người bán sửa chữ).
// Giới hạn tiêu đề 120 ký tự là mức TuTin chọn để an toàn – quy định cụ thể của từng sàn có thể khác.

export const TITLE_MAX = 120;
export const LISTING_CHANNELS = ["shopee", "tiktok", "lazada", "tiki"] as const;
export type ListingChannel = (typeof LISTING_CHANNELS)[number];

const strip = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase();

// [mã, mức, regex trên chữ không dấu, giải thích, gợi ý, chỉ áp cho trường]
const RULES: [string, Severity, RegExp, string, string, string?][] = [
  ["HANG_NHAI", "CRITICAL", /\b(fake|replica|rep ?1:1|like ?auth|super ?fake|hang nhai|hang gia|f1|copy hang)\b/g, "Từ ngữ gợi ý hàng giả/nhái – sàn gỡ niêm yết và có thể khóa shop.", "Xóa hoàn toàn; chỉ bán hàng có nguồn gốc rõ ràng."],
  ["NGOAI_SAN", "HIGH", /(zalo|facebook\.com|fb\.com|messenger|telegram|lien he (ngoai|truc tiep)|chuyen khoan truoc|inbox (zalo|fb)|(\+?84|0)\d{2}[\s.-]?\d{3}[\s.-]?\d{3,4})/g, "Thông tin liên hệ / giao dịch ngoài sàn thường bị cấm trong nội dung niêm yết.", "Xóa số điện thoại, Zalo, link mạng xã hội; dùng chat trong ứng dụng sàn."],
  ["CHUA_BENH", "HIGH", /\b(chua (khoi|benh|tri)|dieu tri|dac tri|tri (dut|mun|nam|tan nhang|benh)|thuoc chua|than duoc|giam can (cap toc|nhanh)|tang chieu cao|thai doc|diet (100|99)|khang khuan 99)/g, "Công dụng chữa bệnh/điều trị cho sản phẩm không phải thuốc là quảng cáo sai quy định.", "Dùng mô tả trung tính như “hỗ trợ làm sạch”, “giúp da trông mịn hơn”."],
  ["TUYET_DOI", "MEDIUM", /\b(tot nhat|so 1|so mot|re nhat|duy nhat|hoan hao|tuyet doi|vinh vien|100 ?%|than ky|dinh nhat|khong the tot hon)\b/g, "Ngôn từ tuyệt đối/so sánh không có căn cứ dễ bị đánh vi phạm quảng cáo.", "Thay bằng thông tin cụ thể, kiểm chứng được."],
  ["CHUNG_NHAN", "MEDIUM", /\b(chinh hang|auth(entic)?|fda|bo y te cap phep|chung nhan iso|nhap khau chinh ngach)\b/g, "Khẳng định chính hãng/chứng nhận cần giấy tờ chứng minh khi sàn yêu cầu.", "Chỉ giữ nếu bạn có hóa đơn/giấy chứng nhận."],
  ["KM_TIEU_DE", "LOW", /\b(sale|giam gia|freeship|mien phi van chuyen|khuyen mai|flash ?sale|hot ?deal|xa kho)\b|\d+ ?%/g, "Tiêu đề không nên chứa khuyến mãi/giá.", "Chuyển thông tin khuyến mãi sang chương trình ưu đãi của shop.", "title"],
];
export type Severity = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";
export type Issue = { rule: string; severity: Severity; field: string; terms: string[]; explanation: string; suggestion: string };

export function checkListing({ title = "", description = "" }: { title?: string; description?: string }) {
  const issues: Issue[] = [];
  for (const [field, raw] of Object.entries({ title, description })) {
    const text = strip(String(raw));
    for (const [rule, severity, re, explanation, suggestion, only] of RULES) {
      if (only && only !== field) continue;
      const m = text.match(re);
      if (m) issues.push({ rule, severity, field, terms: [...new Set(m.map((x) => x.trim()))].slice(0, 5), explanation, suggestion });
    }
  }
  const t = title.trim();
  if (t.length < 20) issues.push({ rule: "TIEU_DE_NGAN", severity: "LOW", field: "title", terms: [], explanation: `Tiêu đề quá ngắn (${t.length} ký tự) – khó được tìm thấy.`, suggestion: "Nên có loại sản phẩm + thương hiệu + đặc điểm chính." });
  if (t.length > TITLE_MAX) issues.push({ rule: "TIEU_DE_DAI", severity: "LOW", field: "title", terms: [], explanation: `Tiêu đề dài ${t.length} ký tự (TuTin khuyên tối đa ${TITLE_MAX}).`, suggestion: "Rút gọn, bỏ từ lặp; kiểm lại giới hạn hiện hành của sàn." });
  const letters = t.replace(/[^A-Za-zÀ-ỹ]/g, "");
  if (letters.length > 10 && letters.replace(/[^A-ZÀ-Ỹ]/g, "").length / letters.length > 0.6) issues.push({ rule: "VIET_HOA", severity: "LOW", field: "title", terms: [], explanation: "Viết hoa toàn bộ tiêu đề dễ bị coi là spam.", suggestion: "Chỉ viết hoa chữ cái đầu và tên thương hiệu." });
  if (/\p{Extended_Pictographic}/u.test(t)) issues.push({ rule: "EMOJI", severity: "LOW", field: "title", terms: [], explanation: "Tiêu đề chứa biểu tượng cảm xúc.", suggestion: "Bỏ emoji khỏi tiêu đề." });
  if (description.trim().length < 120) issues.push({ rule: "MO_TA_NGAN", severity: "LOW", field: "description", terms: [], explanation: "Mô tả quá ngắn, thiếu thông tin cho khách.", suggestion: "Bổ sung đặc điểm, thông số, hướng dẫn sử dụng, bảo quản." });
  const order: Record<Severity, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
  issues.sort((a, b) => order[a.severity] - order[b.severity]);
  const penalty = issues.reduce((s, i) => s + { CRITICAL: 60, HIGH: 25, MEDIUM: 10, LOW: 4 }[i.severity], 0);
  return { score: Math.max(0, 100 - penalty), blocking: issues.some((i) => i.severity === "CRITICAL"), issues };
}

