import { fold } from "@/lib/cho-mau/search";

// Chuẩn hóa câu gõ kiểu nhắn tin trước khi luật đọc: viết tắt / teencode ("ko", "dc", "mik", "bn", "đt"),
// chữ kéo dài ("ngheee"), gõ sai quen thuộc ("blutooth"). Chỉ thay những chữ chắc nghĩa trong ngữ cảnh mua sắm;
// chữ còn mập mờ ("hong" = hỏng / hồng / không, "vs" = với / so với) giữ nguyên.
// Câu gõ không dấu thì thay bằng chữ không dấu – để các luật phân biệt "bà" / "ba", "còn" / "con" theo cách người dùng gõ vẫn đúng.

const L = "(?<![\\p{L}\\p{N}])";
const R = "(?![\\p{L}\\p{N}])";

type Rule = [RegExp, string, string];

/** [mẫu, thay khi câu có dấu, thay khi câu không dấu] */
const rule = (src: string, accented: string, plain: string = fold(accented)): Rule => [new RegExp(src, "giu"), accented, plain];
const word = (alts: string, accented: string, plain?: string): Rule => rule(`${L}(?:${alts})${R}`, accented, plain);

const RULES: Rule[] = [
  // Phủ định: "ko", "k", "hok", "khum", "hông". "k" đứng sau số là nghìn ("500 k") nên không đụng.
  word("ko|k0|kh|hok|hk|khum|khôg|khog|hông|hổng|hem|kô", "không"),
  rule(`(?<![\\p{L}\\p{N}]|\\d\\s)k${R}(?!\\s*(?:đ|d|vnd|đồng)${R})`, "không"),
  word("dc|đc|dk|đk|đươc|đuợc", "được"),
  word("j", "gì"),
  // "sao lâu z", "giá bn v": "z" / "v" cuối câu là "vậy".
  rule(`(?<=\\s)(?:z|v|zậy|zị)(?=\\s*(?:[?!.,]|$))`, "vậy"),
  word("ntn|nthe nao|như nào", "như thế nào"),
  word("bnhiu|bnhieu|bao nhiu|bao nhju|bnhiêu", "bao nhiêu"),
  // "bn": sau tiêu / giá / hết / còn… là "bao nhiêu"; đầu câu hay trước "ơi / có / giúp" là "bạn".
  rule(`(?<=(?:tiêu|tieu|giá|gia|hết|het|mất|mat|còn|con|là|la|size|số|so|tuổi|tuoi|được|duoc|tốn|ton|xài|xai)\\s+)bn${R}`, "bao nhiêu"),
  rule(`(?:^|(?<=[.,!?]\\s*))bn(?=\\s+(?:ơi|oi|có|co|giúp|giup|là|la|cho|tìm|tim|biết|biet|ạ|a)${R})|${L}bn(?=\\s+ơi${R})`, "bạn"),
  word("mik|mk|mjk|mìn|mềnh|mh", "mình"),
  word("mún|muún", "muốn"),
  word("kím|kiém", "kiếm"),
  word("rùi|gòi|ròi|rầu", "rồi"),
  rule(`(?<![\\p{L}\\p{N}]|\\d\\s)r${R}`, "rồi"),
  // "e muốn mua", "giúp e": "e" đứng riêng là "em" (trừ "vitamin E").
  rule(`(?<!vitamin\\s)${L}e${R}`, "em"),
  rule(`^t(?=\\s+(?:muốn|muon|cần|can|đang|dang|mua|tìm|tim|hỏi|hoi|là|la|có|co|định|dinh)${R})`, "tôi"),
  word("nhìu|nhiu", "nhiều"),
  word("thik|thít|thick", "thích"),
  word("bít|bik|bjk", "biết"),
  word("trc|trườc", "trước"),
  word("ms", "mới"),
  word("cx|cũg|cug", "cũng"),
  word("ngta", "người ta"),
  rule(`(?<![\\p{L}\\p{N}]|\\d\\s)ng${R}`, "người"),
  word("đag|dag|đg", "đang"),
  word("lm", "làm"),
  word("sp|sf", "sản phẩm"),
  word("sđt|sdt", "số điện thoại"),
  word("đt|dt|đth|dth|đthoai|dthoai|đt di động", "điện thoại"),
  word("ktra|kiem tr|kiểm tr|check", "kiểm tra"),
  word("ad|add|admin|ad shop", "shop"),
  word("tks|thks|thanks|thank you|thank|thx|cám ơn|camon|cmon", "cảm ơn"),
  word("wá|qá", "quá"),
  word("lun|luon luon", "luôn"),
  word("thui|thoy", "thôi"),
  word("hum nay|hnay|hôm nai", "hôm nay"),
  word("hqua|hôm wa", "hôm qua"),
  word("iu", "yêu"),
  // "phai màu" là đúng chính tả (phai = bạc màu) nên chỉ thay "fai".
  word("fai", "phải"),
  word("vk", "vợ"),
  // "ck" là "chồng" khi đứng sau cho / tặng / của; còn lại để nguyên (chuyển khoản).
  rule(`(?<=(?:cho|tặng|tang|của|cua|với|voi|biếu|bieu|quà|qua)\\s+)ck${R}`, "chồng"),
  word("bme", "bố mẹ"),
  word("hsinh|hs", "học sinh"),
  word("sv|sviên", "sinh viên"),
  word("bth|bthg|bìh thườg", "bình thường"),
  // Sạc / pin "dp" là dự phòng; "tai nghe bt", "loa bt" là bluetooth.
  rule(`(?<=(?:sạc|sac|pin)\\s+)dp${R}`, "dự phòng"),
  rule(`(?<=(?:tai nghe|loa|chuột|chuot|bàn phím|ban phim)\\s+)bt${R}`, "bluetooth", "bluetooth"),
  word("blutooth|bluetoot|bluetooh|blutut|bluetut|bluetoothh|blue tooth|bluetoth|bluetooht|blutoth", "bluetooth", "bluetooth"),
  word("tainghe|tai phone|tai fone|tai phôn|tai fôn", "tai nghe"),
  word("ib|inbox", "nhắn tin"),
  word("zl", "zalo", "zalo"),
  word("nhaa+|nhoa|nhen|nghen", "nha"),
];

const MONEY_SLANG = /(?<=(?:tầm|tam|khoảng|khoang|dưới|duoi|trên|tren|tối đa|toi da|giá|gia|có|co|ngân sách|ngan sach|budget|từ|tu|đến|den|tới|toi|hơn|hon)\s+)(\d{1,2})\s*(?:lít|lit|xị|xi)(?![\p{L}\p{N}])/giu;

/** Câu có gõ dấu tiếng Việt không (có thì thay bằng chữ có dấu). */
const accentedText = (s: string) => fold(s) !== s.toLowerCase();

export function normalizeMessage(msg: string): string {
  // Chữ kéo dài: "ngheee" → "nghe", "đẹppp" → "đẹp" (3 chữ giống nhau liền trở lên; "oo" trong "bluetooth" giữ nguyên).
  let s = msg.normalize("NFC").replace(/(\p{L})\1{2,}/gu, "$1");
  const acc = accentedText(s);
  for (const [re, a, p] of RULES) s = s.replace(re, acc ? a : p);
  // Tiền kiểu lóng: "tầm 3 lít", "dưới 5 xị" = 300k, 500k (chỉ khi đứng sau chữ nói giá – "bình 1 lít" là dung tích).
  s = s.replace(MONEY_SLANG, (_, n: string) => `${Number(n) * 100}k`);
  return s.replace(/[ \t]+/g, " ").trim();
}
