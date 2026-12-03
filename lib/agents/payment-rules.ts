import { stripVi } from "@/lib/agent/scam-rules";
import type { Severity } from "@/lib/schema/check";

// Context-Aware Scam Detection – phần luật (Architecture mục 4.3; Data Strategy mục 6.2 "từ khóa chỉ là tín hiệu").
// Chạy trên chữ ĐÃ CHE PII. Mỗi luật trả đoạn trích nguyên văn làm bằng chứng. Bỏ qua câu phủ định ngay trước
// ("không cần chuyển khoản trước", "shop không bao giờ xin OTP"). LLM bổ sung tín hiệu ngữ cảnh (payment-scam.ts),
// nhưng không gỡ được tín hiệu luật đã bắt.

export type PaymentSignalCode =
  | "off_platform_transfer"
  | "deposit_request"
  | "discount_for_transfer"
  | "urgency_pressure"
  | "otp_request"
  | "credential_request"
  | "refund_fee"
  | "unverified_support_channel"
  | "shipper_payment_request"
  | "prepaid_order_conflict"
  | "prize_lure"
  | "remote_app_install"
  | "task_job_scam"
  | "authority_impersonation"
  | "account_lock_threat"
  | "relative_emergency"
  | "personal_info_request"
  | "investment_lure"
  | "fee_to_receive"
  | "suspicious_link"
  | "qr_mismatch"
  | "money_request";

export const SIGNAL_TEXT: Record<PaymentSignalCode, { text: string; severity: Severity }> = {
  off_platform_transfer: { text: "Yêu cầu chuyển khoản / giao dịch ngoài sàn", severity: "nang" },
  deposit_request: { text: "Đòi đặt cọc trước", severity: "vua" },
  discount_for_transfer: { text: "Dụ giảm giá nếu chuyển khoản riêng", severity: "vua" },
  urgency_pressure: { text: "Hối thúc, tạo áp lực thời gian", severity: "vua" },
  otp_request: { text: "Xin mã OTP / mã xác nhận", severity: "nang" },
  credential_request: { text: "Xin mật khẩu, mã PIN hoặc thông tin thẻ", severity: "nang" },
  refund_fee: { text: "Đòi đóng phí / chuyển tiền để được hoàn tiền", severity: "nang" },
  unverified_support_channel: { text: "Xưng nhân viên sàn / CSKH nhưng liên hệ qua kênh lạ", severity: "vua" },
  shipper_payment_request: { text: "Shipper đòi chuyển khoản", severity: "vua" },
  prepaid_order_conflict: { text: "Đơn đã thanh toán nhưng vẫn bị đòi trả tiền", severity: "nang" },
  prize_lure: { text: "Báo trúng thưởng / quà tặng kèm yêu cầu", severity: "vua" },
  remote_app_install: { text: "Bảo cài ứng dụng lạ / điều khiển từ xa", severity: "nang" },
  task_job_scam: { text: "Việc online phải nạp tiền / làm nhiệm vụ", severity: "nang" },
  authority_impersonation: { text: "Xưng cơ quan nhà nước, đòi chuyển tiền", severity: "nang" },
  account_lock_threat: { text: "Dọa khóa tài khoản / phạt", severity: "vua" },
  relative_emergency: { text: "Xưng người thân gặp nạn, cần tiền gấp", severity: "vua" },
  personal_info_request: { text: "Xin ảnh CCCD / thông tin cá nhân", severity: "vua" },
  investment_lure: { text: "Hứa lợi nhuận cao, chắc chắn", severity: "vua" },
  fee_to_receive: { text: "Đòi nộp phí trước để nhận quà / nhận hàng / nhận tiền", severity: "nang" },
  suspicious_link: { text: "Link đáng ngờ", severity: "vua" },
  qr_mismatch: { text: "Mã QR không khớp với điều đã nói", severity: "vua" },
  money_request: { text: "Có yêu cầu chuyển tiền", severity: "nhe" },
};

// Mẫu viết CÓ DẤU; bản không dấu sinh tự động (stripVi). Giữ mẫu hẹp để không báo nhầm.
const RULES: Partial<Record<PaymentSignalCode, string[]>> = {
  off_platform_transfer: [
    "chuyển khoản (?:trước|riêng|ngoài|thẳng|trực tiếp|qua zalo)",
    "(?:ck|chuyển khoản|thanh toán) (?:trước|riêng)(?: cho (?:shop|mình|em|chị|anh))?",
    "(?:đặt hàng|mua hàng|giao dịch|thanh toán|chốt đơn) (?:qua|bằng|trên) (?:zalo|facebook|messenger|fb|telegram)",
    "(?:mua|giao dịch|thanh toán|đặt|chốt) (?:hàng )?ngoài sàn",
    "(?:hủy|huỷ) đơn (?:trên|ở) (?:sàn|shopee|lazada|tiktok|tiki)",
    "không (?:cần |phải )?(?:đặt|mua|thanh toán) (?:qua|trên) (?:sàn|app|shopee|lazada|tiktok)",
    "(?:inbox|ib|nhắn tin|liên hệ|kết bạn|add) (?:shop )?(?:qua )?zalo (?:để )?(?:được )?(?:giá|đặt|mua|giảm|chốt)",
    // Giả CSKH kéo sang Zalo để "hoàn tiền / xử lý đơn": sàn thật chỉ hỗ trợ trong app.
    "(?:inbox|ib|nhắn tin|nhắn|liên hệ|kết bạn|add|chuyển sang|qua) (?:qua )?zalo(?! ?pay)[^.\\n]{0,60}(?:hoàn tiền|hoàn lại tiền|nhận tiền|bồi thường|xử lý đơn|hỗ trợ đơn)",
  ],
  deposit_request: ["(?:chuyển |đóng |gửi )?(?:tiền )?(?:đặt )?cọc(?: trước)?", "đặt cọc"],
  discount_for_transfer: [
    "(?:giảm|bớt|chiết khấu|rẻ hơn|tặng thêm)[^.\\n]{0,40}(?:nếu|khi) (?:chuyển khoản|ck|thanh toán trước|mua ngoài)",
    "(?:chuyển khoản|ck)[^.\\n]{0,30}(?:được |sẽ )?(?:giảm|bớt|chiết khấu)",
  ],
  urgency_pressure: [
    "(?:trong vòng|trong) \\d{1,3} ?(?:phút|giờ|tiếng)",
    "(?:gấp|ngay bây giờ|ngay lập tức|khẩn cấp|chỉ còn hôm nay|hết hạn trong)",
    "(?:nếu không|không thì)[^.\\n]{0,40}(?:hủy|huỷ|mất|khóa|khoá|phạt)",
  ],
  otp_request: [
    "(?:gửi|đọc|cung cấp|báo|nhắn|cho)(?: lại| giúp| cho)?(?: (?:em|mình|chị|anh|shop|bên em))? (?:mã |ma )?(?:otp|xác nhận|xác thực|kích hoạt)",
    "(?:mã|ma) (?:otp|xác nhận|xác thực)[^.\\n]{0,30}(?:gửi|đọc|cung cấp|báo|nhắn)(?: lại)? (?:cho|giúp)",
  ],
  credential_request: [
    "(?:gửi|cung cấp|cho|nhập|báo)[^.\\n]{0,20}(?:mật khẩu|mã pin|số thẻ|mã cvv|cvv|thông tin thẻ|tài khoản đăng nhập)",
    "đăng nhập (?:giúp|hộ|vào link)",
  ],
  refund_fee: [
    "(?:hoàn tiền|hoàn trả|bồi thường|nhận lại tiền)[^.\\n]{0,60}(?:phí|chuyển khoản|chuyển|nạp|đóng|kích hoạt|xác minh)",
    // "chuyển 300k phí xác minh vào STK … để em hoàn tiền": cho phép đại từ giữa "để" và "hoàn tiền".
    "(?:phí|chuyển|nạp|đóng)[^.\\n]{0,60}(?:để|mới) (?:(?:em|mình|bên em|bên mình|shop|chị|anh) )?(?:được )?(?:hoàn tiền|hoàn lại tiền|nhận tiền hoàn|bồi thường)",
  ],
  unverified_support_channel: [
    "(?:nhân viên|cskh|chăm sóc khách hàng|bộ phận|tổng đài|admin)[^.\\n]{0,30}(?:shopee|lazada|tiki|tiktok|sàn)",
    "(?:shopee|lazada|tiki|tiktok)[^.\\n]{0,15}(?:cskh|hỗ trợ|chăm sóc khách hàng)",
  ],
  shipper_payment_request: [
    // "Trả khi nhận hàng" (COD), "giao hàng miễn phí", "thu phí ship khi giao" là bình thường, không phải đòi chuyển khoản.
    "(?:shipper|bưu tá|bên vận chuyển|nhân viên giao|người giao)[^.\\n]{0,60}(?:chuyển khoản|ck|chuyển tiền|thanh toán(?! (?:khi|lúc|sau khi) (?:nhận|giao|có hàng))|(?<!miễn )phí(?![^.\\n]{0,25}(?:khi|lúc) (?:nhận|giao))|thu thêm|trả thêm|đóng thêm)",
    "giao hàng[^.\\n]{0,60}(?:chuyển khoản|ck|chuyển tiền|thu thêm|trả thêm|đóng thêm)",
    "(?:chuyển khoản|ck)[^.\\n]{0,40}(?:shipper|bên giao hàng|tiền ship)",
  ],
  prize_lure: ["(?:trúng thưởng|trúng giải|quà tri ân|quà tặng miễn phí|khách hàng may mắn|nhận quà)"],
  remote_app_install: ["(?:cài|tải|download)(?: đặt)? (?:app|ứng dụng|phần mềm)", "\\.apk\\b", "(?:anydesk|teamviewer|ultraviewer)"],
  task_job_scam: ["(?:làm nhiệm vụ|nhận nhiệm vụ|việc nhẹ lương cao|cộng tác viên online|like dạo|đơn ảo|nạp tiền làm)"],
  authority_impersonation: ["(?:công an|cảnh sát|viện kiểm sát|tòa án|toà án)[^.\\n]{0,80}(?:chuyển tiền|chuyển khoản|tạm giữ|phong tỏa|phong toả|tài khoản)"],
  account_lock_threat: ["(?:khóa|khoá|đình chỉ|vô hiệu hóa|vô hiệu hoá) (?:tài khoản|thẻ|ví)", "tài khoản (?:của bạn )?(?:sẽ )?bị (?:khóa|khoá|phạt)"],
  relative_emergency: ["(?:cấp cứu|tai nạn|nằm viện|bị bắt|đổi số mới)[^.\\n]{0,60}(?:chuyển|gửi|tiền)", "(?:mẹ|bố|ba|má|con|cháu) ơi[^.\\n]{0,40}(?:chuyển gấp|gửi gấp|cần tiền)"],
  personal_info_request: ["(?:gửi|chụp|cung cấp)[^.\\n]{0,20}(?:cccd|cmnd|căn cước|ảnh chân dung|ảnh khuôn mặt|mặt trước mặt sau)"],
  // Quà / tiền hoàn / bưu kiện "bị giữ" phải nộp phí trước mới nhận. Phí ship trả khi nhận hàng không tính.
  fee_to_receive: [
    "(?:nộp|đóng|chuyển|gửi|nạp)(?: trước)?[^.\\n]{0,30}(?:phí|thuế)[^.\\n]{0,50}(?:để|mới|thì|rồi)(?: (?:em|mình|bên em|shop|chị|anh|bạn))?(?: được| sẽ được| mới được)? (?:nhận|rút|lấy|giải ngân|kích hoạt|mở khóa|mở khoá)",
    "phí (?:lưu kho|lưu hàng|nhận quà|nhận thưởng|nhận giải|giải ngân|rút tiền|mở khóa|mở khoá|kích hoạt|thông quan|hải quan)",
    "(?:trúng thưởng|trúng giải|nhận quà|nhận thưởng|quà tri ân|khách hàng may mắn)[^\\n]{0,120}?(?<!(?:không|chẳng|chưa|đừng|ko)(?: [^\\s,.;!?]+){0,2} )(?:nộp|đóng)[^.\\n]{0,20}(?:phí|thuế|tiền)",
  ],
  investment_lure: ["(?:lợi nhuận|lãi|hoa hồng)[^.\\n]{0,20}\\d{1,3} ?%[^.\\n]{0,20}(?:mỗi ngày|một ngày|/ngày|mỗi tuần)", "(?:cam kết|chắc chắn) (?:lãi|lời|có lời)"],
  money_request: ["(?:chuyển khoản|chuyển tiền|ck|thanh toán|stk|số tài khoản|nạp tiền)"],
};

type Compiled = { code: PaymentSignalCode; re: RegExp };

/**
 * Mẫu chấp nhận cả chữ có dấu ĐÚNG lẫn chữ không dấu, theo từng chữ cái: "cọc" → "c[ọo]c".
 * Nhờ vậy "coc" (gõ không dấu) vẫn khớp, còn "cốc" (cái cốc) hay "nắp" (khác "nạp") thì không.
 */
const tolerant = (src: string) =>
  [...src]
    .map((ch) => {
      const base = stripVi(ch);
      return base !== ch && /\p{L}/u.test(ch) ? `[${ch}${base}]` : ch;
    })
    .join("");

const COMPILED: Compiled[] = (Object.entries(RULES) as [PaymentSignalCode, string[]][]).map(([code, srcs]) => {
  const src = tolerant(srcs.map((s) => `(?:${s})`).join("|"));
  // Chặn cả hai đầu theo ranh giới từ: "ck" không khớp trong "check", "coc" không khớp trong "coca".
  return { code, re: new RegExp(`(?<![\\p{L}\\d])(?:${src})(?![\\p{L}\\d])`, "giu") };
});

// Phủ định đứng ngay trước, cách ≤ 3 từ và KHÔNG qua dấu câu hay từ nối "mà / nhưng / thì / nên"
// ("chưa nhận hàng, shipper bảo chuyển khoản", "chưa nhận hàng mà shipper bảo chuyển khoản" vẫn bắt).
const NEGATION = /(?<![\p{L}\d])(?:không|chẳng|chưa|đừng|khong|chang|chua|ko|k)(?:\s+(?!(?:mà|ma|nhưng|nhung|thì|thi|nên|nen|lại|lai)(?:\s|$))[^\s,.;!?]+){0,3}\s*$/iu;

export type RuleHit = { code: PaymentSignalCode; index: number; length: number };

/** Chạy luật trên chữ đã che. Mỗi mã lấy lần khớp đầu tiên không bị phủ định. */
export function detectPaymentSignals(masked: string): RuleHit[] {
  const lower = masked.normalize("NFC").toLowerCase();
  const out: RuleHit[] = [];
  for (const c of COMPILED) {
    c.re.lastIndex = 0;
    for (let m = c.re.exec(lower); m; m = c.re.exec(lower)) {
      if (m[0].length === 0) {
        c.re.lastIndex++;
        continue;
      }
      const before = lower.slice(Math.max(0, m.index - 30), m.index);
      if (NEGATION.test(before) && c.code !== "money_request") continue;
      out.push({ code: c.code, index: m.index, length: m[0].length });
      break;
    }
  }
  return out;
}
