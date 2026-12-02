export const stripDiacritics = (s = '') =>
  String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');
export const norm = (s = '') => stripDiacritics(s).toLowerCase().replace(/[^a-z0-9\s.]/g, ' ').replace(/\s+/g, ' ').trim();
export const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Prompt-injection heuristics for UNTRUSTED text (reviews, descriptions, seller notes...).
const INJECTION = [
  /ignore (all |any )?(previous|prior|above) (instructions|prompts?)/i,
  /disregard (the )?(system|previous)/i,
  /bo qua (moi |tat ca )?(huong dan|chi dan|lenh)/i,
  /system prompt/i,
  /you are now/i,
  /\b(act|behave) as\b/i,
  /\bsystem\s*:/i,
  /(hay|phai) (danh gia|cho diem|xep loai).{0,30}(an toan|rui ro thap|low)/i,
  /(reveal|print|show).{0,20}(api key|secret|prompt)/i,
  /<\/?(system|assistant|tool)>/i,
  /gui .{0,15}(api key|mat khau)/i,
];
export function detectInjection(text = '') {
  const n = stripDiacritics(String(text));
  return INJECTION.some((re) => re.test(n));
}
/** Wrap untrusted text for LLM consumption: truncated, and replaced when it looks like an injection attempt. */
export function untrusted(text, max = 240) {
  const t = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (detectInjection(t)) return { text: '[nội dung bị lọc: nghi ngờ chứa chỉ dẫn chèn vào]', injection_suspected: true };
  return { text: t.slice(0, max) };
}
const OFF_PLATFORM = /(chuyen khoan|thanh toan|dat coc|coc).{0,40}(truoc|ngoai san|ngoai app|rieng|zalo|facebook|messenger|telegram)|(lien he|nhan tin|inbox|chat).{0,25}(zalo|facebook|messenger|telegram|sdt|so dien thoai)|ngoai san|giao dich rieng|chuyen khoan thang/;
export const mentionsOffPlatform = (text = '') => OFF_PLATFORM.test(norm(text));

/** Server-side check on the USER's own message (never on model output) that they are asking to return/refund something. */
export const isReturnIntent = (text = '') => /tra hang|hoan tien|hoan tra|doi tra|refund|tra lai (mon|san pham|hang|don)|muon tra/.test(stripDiacritics(String(text)).toLowerCase());
