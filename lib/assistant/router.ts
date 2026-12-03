import { variantText, type OrderStatus } from "@/lib/cho-mau/catalog";
import { quote, SHIPPING, VOUCHERS } from "@/lib/cho-mau/pricing";
import { CATEGORIES, PRODUCTS, discountOf, productById, returnDaysFor, shopFor, similarTo, type Product } from "@/lib/cho-mau/products";
import { accessoryOf, fold, keywords, phraseWordIndex, qualityOf, variantsOf } from "@/lib/cho-mau/search";
import { ACCEPT_AFTER_MS, SHIP_BACK_DAYS, type OrderView } from "@/lib/cho-mau/service";
import { budgetState, budgetTips, daysInMonth, spendingOf, vnMonth } from "@/lib/personal/budget";
import { hasBody, profileSummary, type Profile } from "@/lib/personal/profile";
import { suggestSize } from "@/lib/personal/size";
import { autocorrect, catName, fashionCatsFor, findProducts, isTypeWord, mini, namesType, pickOf, relatedProducts, type Find, type Scored, type Who } from "./catalog";
import { act, navCommand } from "./act";
import { composeCart, slotAvailable } from "./compose";
import { answerAboutProduct, classify, Meter, planWithModel, type Classified } from "./llm";
import { normalizeMessage } from "./normalize";
import { budgetOf, orderCodeOf, parseBody, parseMoney, parseRecipient, vndShort, type Recipient } from "./parse";
import { templatePlan, templateRest, type Plan } from "./templates";
import type { AssistantRequest, AssistantResponse, Block, ClientAction, ComposedCart, Memory, OrderLite, Pick } from "./types";

// Bộ điều phối trợ lý TuTin trong sàn: LUẬT TRƯỚC, MODEL SAU.
// Phần lớn câu hỏi (tìm hàng, soạn giỏ cho nhu cầu quen, size, đơn hàng, ngân sách, so sánh, giỏ hàng)
// trả lời bằng dữ liệu + luật, 0 token. Chỉ gọi model khi: nhu cầu lạ cần lập kế hoạch giỏ, hỏi chi tiết
// về một món, hoặc câu không hiểu được bằng luật. Kiểm link / tin nhắn chuyển tiền / đổi trả giao cho
// bộ máy kiểm chứng sẵn có (/api/check) – trình duyệt chạy, khối "check".

export type Deps = {
  now: Date;
  /** Đơn của máy này (cần buyer_key). */
  orders: () => Promise<OrderView[]>;
  /** Còn được gọi model không (hạn mức theo IP / ngân sách ngày). */
  allowLlm: () => Promise<boolean>;
  llmReady: boolean;
};

type Out = {
  blocks: Block[];
  memory?: Memory;
  route: string;
  /** Tìm hàng mà sàn không có món nào khớp câu này – được nhờ model hiểu lại câu (chỉ dùng trong server). */
  miss?: string;
};

const v = (n: number) => `${Math.round(n).toLocaleString("de-DE")}đ`;
const text = (t: string): Block => ({ type: "text", text: t });
const suggest = (...items: string[]): Block => ({ type: "suggest", items: items.filter(Boolean).slice(0, 4) });

// ---------- Nhận diện bằng luật (trên chữ đã bỏ dấu) ----------

const RE = {
  url: /https?:\/\/\S+|www\.\S+|\b[\w-]+\.(?:vn|com|net|shop|store)\/\S*|shp\.ee\/\S+|vt\.tiktok\.com\/\S+/i,
  hello: /^(xin )?chao( ban| tutin| shop)?\W*$|^(hi|hello|alo|hey|ê|e)\b.{0,12}$|ban (la ai|lam (duoc )?gi|giup (duoc )?gi|co the lam gi)|^(help|tro giup|huong dan)\W*$/,
  thanks: /^(cam on|thank|thanks|tuyet|hay qua|good)\b.{0,20}$|^(ok|oke|okela|duoc)\b.{0,8}\b(cam on|thank|thanks)\b/,
  budget: /ngan sach|chi tieu|tieu (bao nhieu|het|nhieu|qua)|da tieu|da mua (bao nhieu|het)|con (bao nhieu|lai bao nhieu)( tien)?|han muc|tiet kiem (tien|chi tieu|hon)|giup (toi|minh|em) tiet kiem|qua tay|vuot (ngan sach|muc)|thang nay (mua|tieu|het)|(tieu|xai|chi) lo\b|lo ngan sach|tieu hoang|(tieu|xai|chi) (qua |hoi )?(nhieu|tay) (qua|khong|chua|roi)|xai (bao nhieu|het)/,
  setBudget: /(dat|dat lai|set|dieu chinh|doi|gioi han|dat muc|tang|giam).{0,24}(ngan sach|han muc)|(ngan sach|han muc).{0,16}(la|moi thang|mot thang|thang nay|thanh|xuong|len)\s*\d|(nhac|bao|canh bao)\b.{0,30}\b(tieu|chi|xai|dung)\b.{0,20}\d{2,3}\s*(%|phan tram)/,
  ret: /khong (tra|doi)( hang)? nua|huy yeu cau|tra hang|tra lai|doi hang|doi size|doi mau|doi sang|hoan tien|giao sai|sai (mau|size|co|mau ma|hang|phan loai)|bi loi|hang loi|hu hong|bi hu|bi vo|bi rach|bi moc|bi bung|thieu (hang|phu kien|mon|do)|khong giong (hinh|mo ta|anh)|khac mo ta|khieu nai|(muon|can|cho|duoc) tra( lai)?( hang| ve| shop)?$|(muon|can|xin) tra\b(?! (tien|gop|truoc|sau|bao nhieu|phi))|khong dung (hang|mau|size)|(moi mua|vua mua|mua ve|moi nhan|vua nhan|moi dung|dung duoc).{0,25}\b(da |bi |thi |lai )?(hu|hong|loi|vo|nut|be|chet|khong (chay|len|hoat dong|sac|dung duoc|len nguon|ket noi))\b|\b(da|bi) hu\b/,
  cancel: /huy don|huy dat|huy mon|khong muon mua nua|dat nham|bo don|khong mua nua/,
  received: /(da|vua|moi) nhan (duoc )?hang|xac nhan (da )?nhan|nhan duoc (hang )?roi|hang (da )?(toi|den|ve) roi|(toi|minh|em) nhan (duoc )?(hang|do|don) roi/,
  orders: /don (hang|cua toi|cua minh|cua em|vua dat|moi dat|gan nhat|dang giao|nao)|toi dau( roi)?|giao chua|hang (van |sao )?(chua|chang) (toi|den|ve|giao|thay)|chua (nhan duoc|thay) hang|sao (giao )?lau (the|vay|qua)|giao lau (qua|the|vay)|bao gio (toi|giao|nhan|den)|khi nao (toi|giao|nhan|den)|giao (luc|khi|hom) nao|(toi|den|giao) chua\b|theo doi don|trang thai|kiem tra don|xem don|lich su mua|(bao gio|khi nao|chung nao|may hom nua) hang (moi )?(ve|toi|den|giao)|hang (bao gio|khi nao|chung nao) (moi )?(ve|toi|den|giao)|chua thay (giao|hang|ship|don|shipper)|\bdat (tu |tu hom |hom )?(hom qua|hom kia|may hom|tuan truoc|lau roi|may ngay|\d ngay)( truoc| roi)?\b.{0,30}\b(chua|khong|sao|ma)\b/,
  pay: /chuyen khoan|chuyen tien|chuyen (coc|truoc)\b|\bck\b|\bstk\b|so tai khoan|dat coc|coc truoc|tien coc|\botp\b|ma xac (nhan|thuc)|nap tien|quet ma|ma qr|link thanh toan|trung thuong|nhan qua mien phi|phi (giu hang|kich hoat|mo khoa)|tai khoan ngan hang|thanh toan truoc|lua dao|scam|(nop|dong) (thue|phi) (de |moi |thi )?(nhan|lay)|(nhan|lay) (qua|thuong|giai).{0,30}(nop|dong) (thue|phi)/,
  size: /\bsize\b|\bsai?z\b|\bco nao\b|mac (vua|size|co|so|duoc)|so (may|bao nhieu)|vua khong|chon size|giay so|\bcỡ\b|\bco (s|m|l|xl)\b/,
  compare: /so sanh|khac (gi|nhau)|cai nao (tot|hon|ngon|ben|dang)|nen chon (cai|mon|loai) nao|\bvs\b|hay hon|so voi (cac )?(loai|mon|cai|hang|noi|may) (khac|tuong tu|cung loai)|(loai|mon|cai) (nao|khac) tot hon|\bcompare\b|\b(hay|hoac)\b.{2,40}\b(tot|ngon|ben|xin|on|dang tien|dang mua|manh|em) hon\b/,
  deep: /kiem tra (gia|do tin cay|mon nay|san pham nay|sau|ky)|so gia|gia (o|tren) (cho|noi|san) khac|(re|thap) hon (o|tren) (cho|noi|san|shop|trang|web) khac|(cho|noi|san|shop) khac (co )?(ban )?(re|thap) hon|(o|tren) (tiki|shopee|lazada|tiktok)( shop)? (co )?(re|bao nhieu|gia)|co bi (lua|dat)|gia (co )?that khong|hang that|hang gia|chinh hang khong/,
  worth: /dang (mua|tien)|co nen mua|nen mua khong|co tot khong|co on khong|co ben khong|chat luong (the nao|ra sao|sao)|review|danh gia (the nao|ra sao|sao)|co xin khong|mua duoc khong|nen lay khong|(gia|mon|cai)( nay)? (co )?(dat|chat|mac) (khong|qua|vay|the)|gia (nay )?(co )?(hop ly|on|re) khong|co bi hot khong/,
  // Nhờ gợi ý chung, không gọi tên món: "gợi ý cho mình vài món", "có gì hot", "món nào bán chạy nhất", "deal hôm nay".
  recommend: /^(goi y|de xuat|recommend)( cho (minh|toi|em|tui|to))?( (vai|mot so|it|may|vai ba))?( (mon|san pham|thu|do|mon do|mon hang))?( (hay|tot|dep|hot|di|nhe|voi|gi|nao|duoc|khong))*\W*$|co (gi|mon gi|san pham gi|hang gi) (hot|moi|hay|dang giam|giam gia|re)|(mon|san pham|hang|cai|thu) (nao|gi) (dang )?(hot|ban chay|duoc mua nhieu|pho bien|dang giam)|ban chay nhat|hot nhat|dang hot|\bdeal\b|flash ?sale|(giam gia|khuyen mai|sale) (sau|nhieu|manh|soc|lon)|nen mua gi\W*$|mua gi (bay gio|bgio|hom nay|di)\W*$|^(cho (minh|toi|em|tui) )?(xem|coi|tim)? ?(do|mon|hang|san pham|nhung mon|cac mon)( nao)? (dang )?(giam gia|khuyen mai|sale|giam)( nhieu| sau| manh)?( nhat)?\W*$|goi y (do|mon|vai mon) (cho|hop voi) (minh|toi|em|tui)\b|^(dang |co )?(sale|giam gia|khuyen mai) (gi|nhung gi|mon gi|mon nao|cai gi)( vay| the| nhi| a| khong)?\W*$/,
  // Hỏi chính sách sàn: mã giảm, phí giao, thời gian giao, trả hàng, cách thanh toán (0 token).
  policy: /(giao|ship|van chuyen)( hang)? (co )?(mat|ton|tinh|lay) (phi|tien)|(mat|ton) phi (giao|ship)|(giao|ship)( hang)? (co )?(mien phi|free)|ma giam|voucher|coupon|(dung|ap|chon|nhap) ma (nao|gi)|\bma nao (loi|tot|re)|ma (khuyen mai|uu dai)|(chuong trinh|dang co|co gi) khuyen mai|khuyen mai (gi|nao)|phi (giao|ship|van chuyen)|tien (ship|giao hang)|mien phi (giao|ship|van chuyen)|free ?ship|(giao|ship)( hang)? (mat |trong )?(bao lau|may ngay|bao nhieu ngay|nhanh khong)|bao lau (thi |moi )?(giao|nhan|toi|den|co hang)|giao (hang )?(toi|den|ve|ra) .{1,30}(mat |trong )?(bao lau|may ngay|may hom)|(doi|sua|thay) dia chi( giao| nhan)?|giao hoa toc|(cach|hinh thuc|phuong thuc) thanh toan|thanh toan (bang (gi|cach nao)|the nao|kieu gi|cach nao|qua (gi|dau))|tra gop|\bcod\b|chinh sach (san|doi|tra|hoan|giao|cua san|cho mau|khac)|chinh sach\W*$/,
  retPolicy: /(doi|tra)( hang)?( duoc)? (trong )?(bao lau|may ngay|bao nhieu ngay)|chinh sach (doi|tra|hoan)|(duoc|co duoc|cho) (doi|tra)( hang)? khong|tra hang (the nao|nhu the nao|ra sao)|muon tra hang thi (lam sao|sao)/,
  cart: /ma giam|voucher|ma khuyen mai|thieu gi|toi uu|giam (gia|tien|bot)|mien phi (giao|ship)|freeship|phi (giao|ship)/,
  compose: /(can|nen) (mang|chuan bi|mua|sam|co) (theo )?(nhung )?gi\b|mang (theo )?nhung gi|soan (ca |lai |mot |1 )?gio|soan (giup|giup minh|cho minh)|len (gio|danh sach|list)|combo|tron bo|tron goi|bo do (de|cho)|chuan bi (do|cho|di)|sam (do|sua|tet|cho)|can (nhung )?gi (de|khi|cho)|mua (gi|nhung gi) (de|khi|cho)|qua (tang|sinh nhat|cho|tet|noel|8\/3|20\/10)|\btang (me|bo|ba|ban|vo|chong|con|ong|sep|dong nghiep|nguoi yeu|em|chi|anh)|nen mua gi|goi y (vai|mot so|nhieu) mon|setup/,
  cheaper: /re hon|gia thap hon|mac qua|dat qua|gia mem hon|it tien hon|tiet kiem hon|\bcheaper\b|too expensive/,
  better: /tot hon|xin hon|cao cap hon|chat luong hon|loai xin|mac hon cung duoc|nang cap|^better( one)?$/,
  other: /^(cai |mon |loai )?(khac|nua)\b|^(show )?(more|others?|something else)$|loai khac|mau khac|xem them|them (nua|mon)|con (gi|nua|loai nao) khong|goi y khac|doi (mon|cai) khac/,
  women: /\b(cho |cua |danh cho )?(nu|con gai|phu nu)\b/,
  men: /\b(cho |cua |danh cho )?(nam|con trai|dan ong)\b/,
  search: /\b(tim|co ban|cho xin|xem (may|vai)|(khong|chua) biet (nen )?(mua|chon|lay)|co (cai|mon|loai)|muon mua|can mua|can tim|goi y|nen mua|loai nao|mua (cai|mon|chiec|doi|bo)|ban (cai|mon)|xem)\b/,
  qa: /\?|co (duoc|phai|bi)|bao lau|the nao|ra sao|dung (duoc|cho)|pin|chong nuoc|chat lieu|bao hanh|kich thuoc|nang bao nhieu|cong suat|xuat xu|co kem|bao nhieu (w|gb|ml|lit|cm|kg)|hop gom|phu kien|giat may|may giat/,
};

/** Câu có nhắc "giỏ" (giỏ hàng). Gõ có dấu thì không lẫn với "giờ" ("có hẹn giờ không"). */
function saysGio(msg: string): boolean {
  const l = msg.toLowerCase().normalize("NFC");
  return /(^|[^\p{L}])giỏ(?![\p{L}])/u.test(l) || (fold(l) === l && /\bgio\b/.test(l));
}

const has = (re: RegExp, t: string) => re.test(t);

// ---------- Tiện ích ----------

function orderLite(o: OrderView): OrderLite {
  return {
    id: o.id,
    code: o.code,
    product: o.product,
    img: o.image,
    total: o.total_vnd,
    status: o.status,
    status_label: o.status_label,
    can_cancel: o.can_cancel,
    returnable: o.returnable && !(o.return && o.return.status !== "da_huy"),
    return_label: o.return ? `${o.return.code}: ${o.return.status_label}` : undefined,
    delivered_at: o.delivered_at,
    return_until: o.return_until,
  };
}

const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

function selfWho(profile: Profile | undefined, t: string): Who {
  const g = has(/\b(cho|cua|danh cho) (nu|con gai|phu nu)\b|\bnu\b/, t) ? "nu" : has(/\b(cho|cua|danh cho) (nam|con trai|dan ong)\b|\bnam\b/, t) ? "nam" : undefined;
  return { profile, gender: g };
}

function recipientWho(r: Recipient): Who {
  return { gender: r.gender, age: r.group };
}

const SMALL_PARTS = /\b(robot|bien hinh|xep hinh|lap rap|lap ghep|chi tiet|nam cham|dieu khien|co vua|sung|may bay)\b/;
const hasPhraseFold = (name: string, phrase: string) => new RegExp(`(^|[^a-z0-9])${fold(phrase)}([^a-z0-9]|$)`).test(fold(name));

/**
 * Câu tìm không ra món nào: còn nghi luật đọc sai không? Câu bắt đầu bằng tên một loại hàng có thật trên sàn
 * ("nồi chiên không dầu", "son môi màu đỏ") thì luật đã hiểu đúng, chỉ là sàn không bán → không tốn lượt model.
 */
function unsure(q: string): string | undefined {
  return q && !isTypeWord(q) ? q : undefined;
}

/** Câu tìm sau khi bỏ phần giá, lời đệm. */
function cleanQuery(msg: string): string {
  // "không dầu", "không dây"… là đặc tính hàng, không phải lời hỏi: cất đi rồi trả lại sau khi lọc lời đệm.
  const kept: string[] = [];
  return msg
    .replace(/(?<![\p{L}])(?:không\s+(dầu|dây|đường|gian|khói|khí|chì|viền|thấm nước|mùi|ồn|lõi|xương|quai|nắp)|(?:chạy|đi)\s+bộ)(?![\p{L}])/giu, (m) => ` \u0001${String.fromCharCode(97 + kept.push(m) - 1)}\u0001 `)
    .replace(/^\s*(tìm|tim|kiếm|kiem|cho (tôi|toi|mình|minh|em) xem)\s+/iu, " ")
    // "tôi là nữ 25 tuổi, …": tự giới thiệu, không phải tên hàng (giới tính / tuổi đã đọc riêng).
    .replace(/(?<![\p{L}])(tôi|toi|mình|minh|em|tui|tớ)\s+(là\s+|la\s+)?(con\s+)?(nam|nữ|nu|trai|gái|gai)(\s*,?\s*\d{1,2}\s*(tuổi|tuoi))?(?![\p{L}])\s*,?/giu, " ")
    // "… rồi đặt luôn", "… xong thanh toán": lời lệnh nối sau tên món.
    .replace(/(?<![\p{L}])(rồi|roi|xong|sau đó|sau do)\s+(đặt|dat|mua|chốt|chot|thanh toán|thanh toan)(?![\p{L}]).*$/iu, " ")
    // Câu tiếng Anh ngắn: "I want to buy headphones under 500k" → "headphones" (từ điển đồng nghĩa lo phần còn lại).
    .replace(/^\s*(please\s+)?(i\s*(want|need|would like|'d like|wanna)(\s+to)?(\s+(buy|find|get|see))?|(can|could) you\s+(find|show|recommend)(\s+me)?|(show|find|get|recommend)\s+me|(i'?m\s+)?looking for|buy|search(\s+for)?)\s+(a|an|some|the)?\s*/iu, " ")
    .replace(/(?<![\p{L}])(t-?shirts?)(?![\p{L}])/giu, " áo thun ")
    .replace(/(?<![\p{L}])(head ?phones?|ear ?phones?|ear ?buds?)(?![\p{L}])/giu, " tai nghe ")
    .replace(/(?<![\p{L}])(back ?packs?)(?![\p{L}])/giu, " balo ")
    .replace(/(?<![\p{L}])(for\s+)?(school|students?)(?![\p{L}])/giu, " học sinh ")
    .replace(/(?<![\p{L}])(power ?banks?)(?![\p{L}])/giu, " sạc dự phòng ")
    .replace(/(?<![\p{L}])(for\s+)?(men|men's|male)(?![\p{L}'])/giu, " nam ")
    .replace(/(?<![\p{L}])(for\s+)?(women|women's|female|ladies)(?![\p{L}'])/giu, " nữ ")
    .replace(/(?<![\p{L}])(under|below|around|about|less than|up to|over|above|cheap|cheapest|best|good|please|for|people|persons?|million|thousand)(?![\p{L}])/giu, " ")
    .replace(/(?<![\p{L}])(để|de)\s+(học|làm|đi|dùng|tập|chơi|nấu|tặng|xài|mang|đọc|ngủ)(?![\p{L}]).*$/giu, " ")
    // "balo đi làm", "giày đi học": hoàn cảnh dùng ở cuối câu, không phải tên hàng.
    .replace(/(?<![\p{L}])(đi|di)\s+(làm|lam|học|hoc)(?![\p{L}])\s*[?.!]*\s*$/iu, " ")
    .replace(/(?<![\p{L}])(bán chạy|ban chay|phổ biến|pho bien|nhiều người mua|nhieu nguoi mua|đánh giá cao|danh gia cao|giá thấp|gia thap|giá rẻ|gia re)(?![\p{L}])/giu, " ")
    .replace(/(?<![\p{L}])(thông tin( về)?|thong tin( ve)?|so sánh|soạn giỏ|soạn|giỏ hàng|free ?ship|miễn phí (giao|ship)( hàng)?|mien phi (giao|ship)( hang)?|(đang )?(giảm giá|khuyến mãi|sale)|(dang )?(giam gia|khuyen mai))(?![\p{L}])/giu, " ")
    .replace(/\b(cho|tặng|biếu|tang|bieu|hộ|giùm|giúp|ho|gium|giup)\s+(mẹ|má|bố|ba|ông|bà|vợ|chồng|con|bé|bạn gái|bạn trai|bạn thân|bạn|người yêu|em gái|em trai|em|anh trai|anh|chị gái|chị|sếp|đồng nghiệp)(\s+(trai|gái))?(\s+\d{1,2}\s*tuổi)?/giu, " ")
    // "bàn phím cơ cho dân văn phòng", "máy massage cho người già": phần "cho + người dùng" không phải tên hàng.
    .replace(/(?<![\p{L}])(cho|dành cho|danh cho)\s+(dân|người|sinh viên|học sinh|nhân viên|gia đình|game thủ|gamer|dan|nguoi|sinh vien|hoc sinh|nhan vien|gia dinh|game thu)(?![\p{L}]).*$/giu, " ")
    .replace(/(?<![\p{L}\d])\d{1,2}\s*(cái|chiếc|hộp|gói|đôi|bộ|cuộn|chai|lọ|túi|thùng|cặp|món|người|nguoi|cai|chiec|hop|goi|doi|bo|cuon|chai|lo|tui|thung|cap|mon)(?![\p{L}])/giu, " ")
    .replace(/(?<![\p{L}])(size|sz|cỡ|số)\s*(\d{2}|[1-6]?x{0,4}l|[1-6]?x{1,4}s|s|m|l)(?![\p{L}\d])/giu, " ")
    .replace(/(dưới|trên|tầm|khoảng|từ|đến|tới|không quá|tối đa|ngân sách|giá|chỉ có|có|budget|duoi|tren|tam|khoang|khong qua|toi da|ngan sach|gia)?\s*(?<![\d.,])\d+(?:[.,]\d+)*(?!\d)\s*(k|ngàn|nghìn|tr|triệu|củ|m|đ|đồng|vnd|ngan|nghin|trieu|cu|dong)?(\s*\d{1,3})?(?![\p{L}])/giu, " ")
    .replace(/(?<![\p{L}])(tìm|giúp|mình|tôi|em|cho|với|nhé|nha|ạ|ơi|muốn|cần|mua|xem|gợi ý|có|không|nào|loại|cái|chiếc|đôi|bộ|hộ|giùm|tutin|shop|bán|kiếm|đang|nên|thử|hãy|đi|vài|một|những|các|nhất|tốt|đẹp|rẻ|xịn|ngon|chất lượng|hàng|sản phẩm|xin|mẫu|mấy|biết|ơi)(?![\p{L}])/giu, " ")
    .replace(/[?!.,]+/g, " ")
    .replace(/\u0001([a-z])\u0001/g, (_, c: string) => kept[c.charCodeAt(0) - 97] ?? "")
    .replace(/\s+/g, " ")
    // "tai nghe tai nghe tai nghe": cụm lặp lại chỉ giữ một lần.
    .replace(/(?<![\p{L}])(\p{L}[\p{L}\d ]{0,28}?)(?: \1)+(?![\p{L}])/giu, "$1")
    .trim();
}

function money(t: string): { min?: number; max?: number } {
  const r = parseMoney(t);
  if (!r) return {};
  return { min: r.min, max: r.max ?? (r.approx ? Math.round(r.approx * 1.1) : undefined) };
}

// ---------- Trả lời ----------

function help(req: AssistantRequest, p?: Product): Out {
  const page = req.context.page;
  const chips =
    page === "product" && p
      ? ["Mình nên lấy size nào?", "Món này có đáng mua không?", "So sánh với món tương tự", "Kiểm tra giá và độ tin cậy"]
      : page === "cart"
        ? ["Giỏ này dùng mã nào lợi nhất?", "Có món nào rẻ hơn mà vẫn tốt?", "Giỏ này có vượt ngân sách không?"]
        : page === "order" || page === "orders"
          ? ["Đơn của tôi tới đâu rồi?", "Hàng giao sai, muốn trả", "Tháng này tôi tiêu bao nhiêu?"]
          : ["Soạn giỏ đi cắm trại 2 người dưới 1,5 triệu", "Quà sinh nhật cho mẹ tầm 500k", "Tìm tai nghe bluetooth dưới 500k", "Tháng này tôi tiêu bao nhiêu?"];
  return {
    route: "luat:gioi_thieu",
    blocks: [
      text(
        "Mình là TuTin, trợ lý mua sắm đứng về phía bạn. Mình làm được:\n• Tìm hàng theo ngân sách, chọn size theo số đo của bạn\n• Soạn cả giỏ cho một nhu cầu (đi cắm trại, quà tặng, góc học tập…) vừa túi tiền\n• So sánh, đánh giá món đang xem, kiểm tra giá và độ tin cậy\n• Theo dõi đơn, hủy đơn, soạn yêu cầu đổi trả\n• Kiểm tin nhắn đòi chuyển khoản trước khi bạn chuyển tiền\n• Theo dõi ngân sách mua sắm hàng tháng",
      ),
      suggest(...chips),
    ],
  };
}

// Cách gọi danh mục thường gặp khi nói về chi tiêu.
const CAT_ALIAS: Record<string, string> = { "quan ao": "thoi-trang", "do mac": "thoi-trang", "my pham": "lam-dep", "do an": "an-vat", "an uong": "an-vat", "giay": "giay-dep", "sach vo": "van-phong-pham", "do dien tu": "phu-kien-so", "cho meo": "thu-cung", "cho cho": "thu-cung" };

/** Danh mục được nhắc trong câu ("ngân sách ăn vặt 500k" → an-vat). */
function catMention(t: string): (typeof CATEGORIES)[number] | undefined {
  const has2 = (p: string) => new RegExp(`(^|[^a-z0-9])${p}([^a-z0-9]|$)`).test(t);
  for (const c of CATEGORIES)
    for (const part of fold(c.name).split(",").map((x) => x.trim()))
      for (const v of new Set([part, part.replace(/^do /, "")])) if ((v.includes(" ") || v.length >= 5) && has2(v)) return c;
  for (const [a, key] of Object.entries(CAT_ALIAS)) if (has2(a)) return CATEGORIES.find((c) => c.key === key);
  return undefined;
}

async function doBudget(req: AssistantRequest, deps: Deps, t: string): Promise<Out> {
  // Hạn mức riêng cho một danh mục: "ngân sách ăn vặt 500k", "giới hạn quần áo 1 triệu mỗi tháng".
  const catB = catMention(t);
  const catAmount = budgetOf(req.message);
  if (catB && catAmount && catAmount >= 10_000 && /ngan sach|han muc|gioi han/.test(t)) {
    const cur = req.budget?.cats?.[catB.key];
    return {
      route: "luat:dat_ngan_sach",
      blocks: [
        text(`Đặt hạn mức riêng ${v(catAmount)} mỗi tháng cho mục “${catB.name}”${cur ? ` (đang là ${v(cur)})` : ""} nhé? Giỏ và trang thanh toán sẽ báo trước nếu đơn làm vượt. Hạn mức chỉ lưu trên máy này.`),
        { type: "actions", items: [{ label: `Đặt ${vndShort(catAmount)}/tháng cho ${catB.name}`, action: { kind: "set_cat_budget", cat: catB.key, limit: catAmount }, tone: "primary" }, { label: "Mở trang ngân sách", action: { kind: "go", href: "/ngan-sach" }, tone: "quiet" }] },
      ],
    };
  }
  // Tắt ngân sách: "xóa ngân sách", "bỏ hạn mức ăn vặt".
  if (/^(xoa|xoá|bo|tat|huy|go)( het)? (ngan sach|han muc|gioi han)/.test(t)) {
    if (catB && !req.budget?.cats?.[catB.key]) return { route: "luat:ngan_sach", blocks: [text(`Mục “${catB.name}” chưa có hạn mức riêng nào để bỏ.`), suggest("Tháng này tôi tiêu bao nhiêu?")] };
    if (!catB && !req.budget?.monthly) return { route: "luat:ngan_sach", blocks: [text("Bạn chưa đặt ngân sách tháng nào. Muốn đặt thì nói “đặt ngân sách 3 triệu mỗi tháng”."), suggest("Đặt ngân sách 3 triệu mỗi tháng")] };
    return {
      route: "luat:dat_ngan_sach",
      blocks: [
        text(catB ? `Bỏ hạn mức ${v(req.budget!.cats![catB.key])}/tháng của mục “${catB.name}” nhé?` : `Tắt ngân sách tháng ${v(req.budget!.monthly!)} nhé? Mình sẽ không nhắc khi giỏ vượt mức nữa.`),
        { type: "actions", items: [{ label: catB ? `Bỏ hạn mức ${catB.name}` : "Tắt ngân sách tháng", action: { kind: "clear_budget", cat: catB?.key }, tone: "primary" }, { label: "Mở trang ngân sách", action: { kind: "go", href: "/ngan-sach" }, tone: "quiet" }] },
      ],
    };
  }
  // "nhắc tôi khi tiêu tới 70%": đổi ngưỡng nhắc (50–100%).
  const wp = t.match(/(?:nhac|bao|canh bao)\b.{0,30}?\b(\d{2,3})\s*(?:%|phan tram)/)?.[1];
  if (wp) {
    const pct = Number(wp);
    if (pct < 50 || pct > 100) return { route: "luat:ngan_sach", blocks: [text("Mức nhắc chọn trong khoảng 50% tới 100% ngân sách tháng nhé.")] };
    return {
      route: "luat:dat_ngan_sach",
      blocks: [text(`Đổi mức nhắc thành ${pct}% ngân sách tháng nhé?${req.budget?.monthly ? ` Với ngân sách ${v(req.budget.monthly)}, mình sẽ nhắc khi chi tới ${v(Math.round((req.budget.monthly * pct) / 100))}.` : " Bạn chưa đặt ngân sách tháng – đặt luôn để mức nhắc có tác dụng."}`), { type: "actions", items: [{ label: `Nhắc ở ${pct}%`, action: { kind: "set_warn", pct }, tone: "primary" }, ...(req.budget?.monthly ? [] : [{ label: "Đặt ngân sách 3 triệu/tháng", action: { kind: "set_budget" as const, monthly: 3_000_000 }, tone: "quiet" as const }])] }],
    };
  }
  // Đặt ngân sách: "đặt ngân sách 3 triệu mỗi tháng".
  if (has(RE.setBudget, t)) {
    const amount = budgetOf(req.message);
    if (amount && amount >= 50_000) {
      return {
        route: "luat:dat_ngan_sach",
        blocks: [
          text(`Đặt ngân sách mua sắm ${v(amount)} mỗi tháng nhé? Mình sẽ nhắc khi bạn dùng tới ${req.budget?.warn_pct ?? 80}% và soạn giỏ vừa phần còn lại. Ngân sách chỉ lưu trên máy này.`),
          { type: "actions", items: [{ label: `Đặt ${vndShort(amount)}/tháng`, action: { kind: "set_budget", monthly: amount }, tone: "primary" }, { label: "Mở trang ngân sách", action: { kind: "go", href: "/ngan-sach" }, tone: "quiet" }] },
        ],
      };
    }
  }
  const orders = await deps.orders().catch(() => []);
  const month = vnMonth(deps.now);
  const s = spendingOf(orders, month);
  const pendingTotal = req.context.page === "cart" || saysGio(req.message) ? cartTotal(req) : 0;
  const pending = { total: pendingTotal, byCat: {} as Record<string, number> };
  const st = budgetState(req.budget, s, deps.now, pending);
  const tips = budgetTips(st, s, catName);
  const cats = Object.entries(s.byCat)
    .sort((a, b) => b[1] - a[1])
    .map(([key, spent]) => ({ key, name: catName(key), spent }));
  // "soạn giỏ trong ngân sách còn lại": hỏi nhu cầu, giữ tổng trong phần còn lại.
  if (/soan (gio|do)|goi y (mua|mon)/.test(t)) {
    if (!st.limit) return { route: "luat:ngan_sach", blocks: [text("Bạn chưa đặt ngân sách tháng. Đặt trước (vd “đặt ngân sách 3 triệu mỗi tháng”) rồi mình soạn giỏ vừa phần còn lại, hoặc nói luôn nhu cầu kèm số tiền."), suggest("Đặt ngân sách 3 triệu mỗi tháng", "Quà cho mẹ tầm 500k")] };
    if ((st.remaining ?? 0) < 50_000) return { route: "luat:ngan_sach", blocks: [text(`Ngân sách tháng ${st.remaining! < 0 ? `đã vượt ${v(-st.remaining!)}` : `chỉ còn ${v(st.remaining!)}`} – chưa đủ để soạn giỏ. Bạn có thể nâng ngân sách, hoặc để sang tháng sau.`), suggest("Đặt lại ngân sách", "Tôi tiêu nhiều nhất vào đâu?")] };
    return { route: "luat:ngan_sach", blocks: [text(`Ngân sách tháng còn ${v(st.remaining!)}. Bạn cần soạn giỏ cho việc gì? Mình giữ tổng trong ${v(st.remaining!)}.`), suggest("Quà cho mẹ", "Đồ dùng nhà bếp", "Đồ đi biển")] };
  }
  // "mỗi ngày nên tiêu bao nhiêu", "có đang tiêu quá tay không": trả lời thẳng bằng số.
  const perDayQ = /moi ngay|1 ngay|mot ngay|hang ngay/.test(t);
  const paceQ = /qua tay|nhieu qua|qua muc|co sao khong|on khong|nhanh qua|co bi vuot/.test(t);
  const elapsed = daysInMonth(st.month) - st.daysLeft + 1;
  const extra = !st.limit
    ? ""
    : perDayQ
      ? (st.remaining ?? 0) > 0
        ? ` Còn ${st.daysLeft} ngày, mỗi ngày tiêu khoảng ${v(Math.floor((st.remaining ?? 0) / st.daysLeft / 1000) * 1000)} là vừa.`
        : " Đã hết ngân sách tháng này – nên dừng mua thêm tới tháng sau."
      : paceQ
        ? ` ${(st.pct ?? 0) > Math.round((elapsed / daysInMonth(st.month)) * 100) + 10 ? `Đang tiêu nhanh hơn kế hoạch: đã dùng ${st.pct}% ngân sách khi tháng mới qua ${Math.round((elapsed / daysInMonth(st.month)) * 100)}%.` : `Vẫn trong kế hoạch: đã dùng ${st.pct}% ngân sách, tháng đã qua ${Math.round((elapsed / daysInMonth(st.month)) * 100)}%.`}`
        : "";
  const lead = st.limit
    ? `Tháng ${Number(month.slice(5))} bạn đã chi ${v(st.spent)} / ${v(st.limit)}${pendingTotal ? `, cộng giỏ hiện tại ${v(pendingTotal)}` : ""} – ${st.remaining! >= 0 ? `còn ${v(st.remaining!)}` : `vượt ${v(-st.remaining!)}`}.`
    : `${/con (lai )?(bao nhieu|bn|nhieu khong)|con du|con lai/.test(t) ? "Bạn chưa đặt ngân sách tháng nên mình chưa tính được còn bao nhiêu. " : ""}Tháng ${Number(month.slice(5))} bạn đã chi ${v(st.spent)} trên Chợ Mẫu (${s.orders.length} đơn, không tính đơn đã hủy).`;
  // "tiêu nhiều nhất vào đâu": nói luôn mục chi nhiều nhất.
  const top = /nhieu nhat|vao dau|vao (cai|muc|khoan) gi|cho (cai|muc|khoan) gi|muc nao/.test(t) ? cats[0] : undefined;
  const lead1 = lead + extra;
  const lead2 = top ? `${lead1} Chi nhiều nhất cho mục “${top.name}”: ${v(top.spent)}${st.spent ? ` (${Math.round((top.spent / st.spent) * 100)}%)` : ""}.` : lead;
  return {
    route: "luat:ngan_sach",
    blocks: [text(top ? lead2 : lead1), { type: "budget", state: st, tips, cats }, st.limit ? suggest("Soạn giỏ trong ngân sách còn lại", "Đặt lại ngân sách", "Món nào làm tôi tiêu nhiều nhất?") : suggest("Đặt ngân sách 3 triệu mỗi tháng", "Đặt ngân sách 5 triệu mỗi tháng")],
  };
}

function cartLines(req: AssistantRequest) {
  return req.cart.filter((l) => l.selected !== false).flatMap((l) => {
    const p = productById(l.product_id);
    return p ? [{ ...l, p }] : [];
  });
}

const cartTotal = (req: AssistantRequest) => cartLines(req).reduce((s, l) => s + l.p.price * l.quantity, 0);

async function doOrders(req: AssistantRequest, deps: Deps, t: string, kind: "status" | "return" | "cancel" | "received"): Promise<Out> {
  if (!req.buyer_key) return { route: "luat:don", blocks: [text("Mình chưa đọc được đơn trên máy này. Bạn mở trang Đơn mua thử nhé.")] };
  const orders = await deps.orders().catch(() => undefined);
  if (!orders) return { route: "luat:don", blocks: [text("Chợ Mẫu đang bận, mình chưa đọc được đơn. Bạn thử lại sau ít phút nhé.")] };
  const code = orderCodeOf(req.message) ?? req.context.order_id ?? (has(/don (nay|do|vua roi)|no\b/, t) ? req.memory?.order_id : undefined);
  const target = code ? orders.find((o) => o.id === code) : undefined;
  if (code && !target) return { route: "luat:don", blocks: [text(`Mình không thấy đơn ${code.toUpperCase()} trên máy này. Đây là các đơn gần đây của bạn:`), { type: "orders", orders: orders.slice(0, 4).map(orderLite) }] };
  // "hủy đơn mới nhất", "trả hàng đơn vừa nhận": lấy đơn gần nhất hợp lệ, không hỏi lại.
  const latest = has(/\b(moi nhat|gan nhat|gan day nhat|vua (nhan|giao|mua|dat|roi)|cuoi cung|sau cung|hom qua|luc nay|ban nay)\b/, t);
  const newest = <T extends { created_at: string }>(xs: T[]) => [...xs].sort((a, b) => b.created_at.localeCompare(a.created_at));

  if (kind === "cancel") {
    const list = target ? [target] : newest(orders.filter((o) => o.can_cancel));
    if (!list.length) return { route: "luat:huy_don", blocks: [text("Không có đơn nào còn hủy được: đơn đã giao cho đơn vị vận chuyển thì không hủy được nữa. Nếu hàng có vấn đề khi nhận, mình giúp bạn soạn yêu cầu trả hàng.")] };
    const o = list[0];
    if (!o.can_cancel) return { route: "luat:huy_don", memory: { order_id: o.id }, blocks: [text(`Đơn ${o.code} đang ở bước "${o.status_label}" nên không hủy được nữa.${o.status === "da_giao" && o.returnable ? " Hàng có vấn đề thì mình giúp bạn trả hàng nhé." : ""}`), { type: "orders", orders: [orderLite(o)] }] };
    if (list.length > 1 && !target && !latest)
      return { route: "luat:huy_don", blocks: [text("Bạn muốn hủy đơn nào?"), { type: "orders", orders: list.slice(0, 5).map(orderLite), pick: "Hủy đơn" }] };
    const reason = has(/re hon|cho khac/, t) ? "Tìm được chỗ khác rẻ hơn" : has(/nham/, t) ? "Đặt nhầm" : has(/doi (size|mau|phan loai|so luong)/, t) ? "Muốn đổi phân loại / số lượng" : "Đổi ý, không muốn mua nữa";
    return {
      route: "luat:huy_don",
      memory: { order_id: o.id },
      blocks: [
        text(`Hủy đơn ${o.code} (${o.product.slice(0, 60)}${o.product.length > 60 ? "…" : ""}, ${v(o.total_vnd)})? Đơn đang "${o.status_label.toLowerCase()}" nên vẫn hủy được.`),
        { type: "actions", items: [{ label: "Hủy đơn này", action: { kind: "cancel_order", order_id: o.id, reason }, tone: "danger" }, { label: "Giữ lại", action: { kind: "ask", text: "Thôi giữ đơn" }, tone: "quiet" }] },
      ],
    };
  }

  if (kind === "received") {
    const o = target ?? orders.find((x) => x.status === "da_giao" && !x.received && !x.sample);
    if (!o) return { route: "luat:da_nhan", blocks: [text("Không có đơn nào đang chờ bạn xác nhận đã nhận hàng.")] };
    if (o.status !== "da_giao") return { route: "luat:da_nhan", blocks: [text(`Đơn ${o.code} chưa giao xong (${o.status_label.toLowerCase()}).`), { type: "orders", orders: [orderLite(o)] }] };
    return { route: "luat:da_nhan", memory: { order_id: o.id }, blocks: [text(`Xác nhận đã nhận đơn ${o.code}? Bạn vẫn trả hàng được tới hết ngày ${ddmm(o.return_until)} nếu có vấn đề.`), { type: "actions", items: [{ label: "Đã nhận hàng", action: { kind: "confirm_received", order_id: o.id }, tone: "primary" }] }] };
  }

  if (kind === "return") {
    // "hủy yêu cầu trả hàng", "thôi không trả nữa": hủy được khi shop chưa đồng ý.
    if (has(/\b(huy|rut lai|bo) (yeu cau )?(tra hang|doi hang|yeu cau)|thoi khong (tra|doi)( hang)? nua|khong (tra|doi) (hang )?nua/, t)) {
      const withRet = target?.return && target.return.status !== "da_huy" ? [target] : orders.filter((x) => x.return && x.return.status !== "da_huy");
      const r0 = withRet[0];
      if (!r0?.return) return { route: "luat:tra_hang", blocks: [text("Bạn chưa có yêu cầu trả hàng nào đang chờ xử lý.")] };
      if (withRet.length > 1 && !target) return { route: "luat:tra_hang", blocks: [text("Bạn muốn hủy yêu cầu trả hàng của đơn nào? Mở đơn đó rồi nhắn “hủy yêu cầu trả hàng”."), { type: "orders", orders: withRet.slice(0, 5).map(orderLite) }] };
      const rv = r0.return;
      if (rv.status === "dong_y") return { route: "luat:tra_hang", memory: { order_id: r0.id }, blocks: [text(`Yêu cầu ${rv.code} của đơn ${r0.code} đã được shop đồng ý nên không hủy được nữa. Nếu không gửi hàng trả, yêu cầu sẽ tự đóng sau hạn gửi.`)] };
      return {
        route: "luat:tra_hang",
        memory: { order_id: r0.id },
        blocks: [text(`Hủy yêu cầu ${rv.code} (${rv.reason_label.toLowerCase()}) của đơn ${r0.code}? Shop chưa đồng ý nên vẫn hủy được; hủy rồi bạn vẫn gửi lại yêu cầu được nếu còn hạn trả.`), { type: "actions", items: [{ label: "Hủy yêu cầu trả hàng", action: { kind: "cancel_return", return_id: rv.id }, tone: "danger" }, { label: "Giữ yêu cầu", action: { kind: "ask", text: "Thôi giữ yêu cầu" }, tone: "quiet" }] }],
      };
    }
    const returnable = newest(orders.filter((o) => o.status === "da_giao" && o.returnable && !(o.return && o.return.status !== "da_huy")));
    const o = target ?? (returnable.length === 1 || (latest && returnable.length) ? returnable[0] : undefined);
    if (!o) {
      if (!returnable.length) return { route: "luat:tra_hang", blocks: [text("Hiện không có đơn nào còn trong hạn trả hàng. Đơn chưa giao thì bạn có thể hủy; đơn đã quá hạn thì nên liên hệ shop trực tiếp.")] };
      return {
        route: "luat:tra_hang",
        // Giữ lại lời kể vấn đề ("đổi size áo", "giao sai màu") để lượt sau chỉ cần đưa mã đơn.
        memory: { intent: "tra_hang", query: req.message.slice(0, 200) },
        blocks: [text("Bạn muốn trả hàng cho đơn nào? Chọn đơn, rồi mô tả vấn đề (giao sai màu, lỗi chỗ nào, có video mở hộp không) để mình kiểm và soạn yêu cầu."), { type: "orders", orders: returnable.slice(0, 5).map(orderLite), pick: "Trả hàng đơn" }],
      };
    }
    if (o.status !== "da_giao") {
      return {
        route: "luat:tra_hang",
        memory: { order_id: o.id },
        blocks: [
          text(`Đơn ${o.code} chưa giao xong (${o.status_label.toLowerCase()}), nên chưa gửi yêu cầu trả hàng được.${o.can_cancel ? " Nếu không muốn nhận nữa, bạn có thể hủy ngay bây giờ." : " Khi nhận hàng có vấn đề, quay lại đây mình soạn yêu cầu giúp."}`),
          ...(o.can_cancel ? [{ type: "actions" as const, items: [{ label: "Hủy đơn này", action: { kind: "cancel_order" as const, order_id: o.id, reason: "Đổi ý, không muốn mua nữa" }, tone: "danger" as const }] }] : []),
        ],
      };
    }
    if (o.return && o.return.status !== "da_huy") return { route: "luat:tra_hang", memory: { order_id: o.id }, blocks: [text(`Đơn ${o.code} đã có yêu cầu ${o.return.code}: ${o.return.status_label}.`), { type: "orders", orders: [orderLite(o)] }] };
    if (!o.returnable) return { route: "luat:tra_hang", memory: { order_id: o.id }, blocks: [text(`Đơn ${o.code} đã quá hạn trả hàng (hết ngày ${ddmm(o.return_until)}). Bạn vẫn có thể nhắn shop; nếu là lỗi sản xuất, hỏi về bảo hành của hãng.`)] };
    // Đủ chi tiết thì giao cho agent sau mua kiểm và soạn yêu cầu; chưa đủ thì hỏi thêm.
    const detail = req.message.replace(/cm\s?\d{5,6}/gi, "").replace(/(trả hàng|đổi hàng|hoàn tiền|đơn|muốn|giúp|mình|tôi)/giu, "").trim();
    const problem = /giao sai|sai (mau|size|co|so|hang|phan loai|mau ma)|\bloi\b|hong|\bhu\b|\bvo\b|rach|moc|bung|thieu|khac mo ta|khong giong|nham|khong (dung|vua|chay|len)|het han|bi (do|ban|tray|xuoc|meo)|doi (size|mau|co|so|sang)|(rong|chat|nho|to|dai|ngan) qua|khong vua/.test(fold(detail));
    if (detail.length < 14 && !problem) {
      const v0 = variantText(o);
      return {
        route: "luat:tra_hang",
        memory: { order_id: o.id, intent: "tra_hang" },
        blocks: [
          text(`Đơn ${o.code}: ${o.product.length > 70 ? `${o.product.slice(0, 70).trimEnd()}…` : o.product}${v0 ? ` (${v0})` : ""}, giao ngày ${ddmm(o.delivered_at)}, còn hạn trả tới ${ddmm(o.return_until)}. Hàng bị sao vậy bạn?`),
          suggest(`Đơn ${o.code} giao sai màu`, `Đơn ${o.code} giao sai size`, `Đơn ${o.code} hàng bị lỗi, hỏng`, `Đơn ${o.code} giao thiếu phụ kiện`),
        ],
      };
    }
    return {
      route: "luat:tra_hang",
      memory: { order_id: o.id },
      blocks: [
        text(`Mình sẽ đối chiếu đơn ${o.code} với điều bạn mô tả, rồi soạn sẵn yêu cầu trả hàng để bạn xem lại trước khi gửi.`),
        { type: "check", input: fold(req.message).includes(o.code.toLowerCase()) ? req.message : `Đơn ${o.code}: ${req.message}`, hints: { task: "sau_mua", cho_mau_order: o.id, order_paid: true }, label: "Kiểm đơn và soạn yêu cầu trả hàng" },
      ],
    };
  }

  // Trạng thái đơn
  if (target) {
    const o = target;
    const next =
      o.status === "da_giao"
        ? o.return
          ? `Yêu cầu ${o.return.code}: ${o.return.status_label}.`
          : o.returnable
            ? `Đã giao ngày ${ddmm(o.delivered_at)}; còn trả hàng được tới hết ngày ${ddmm(o.return_until)}.`
            : `Đã giao ngày ${ddmm(o.delivered_at)}; đã hết hạn trả hàng.`
        : o.status === "da_huy"
          ? "Đơn đã hủy, không bị tính vào chi tiêu."
          : `Dự kiến giao ${ddmm(o.delivered_at)} (sàn mô phỏng: chỉ vài chục giây).${o.can_cancel ? " Vẫn hủy được." : ""}`;
    return { route: "luat:don", memory: { order_id: o.id }, blocks: [text(`Đơn ${o.code}: ${o.status_label}. ${next}`), { type: "orders", orders: [orderLite(o)] }, suggest(o.returnable ? `Đơn ${o.code} có vấn đề, muốn trả hàng` : "", o.can_cancel ? `Hủy đơn ${o.code}` : "", "Tháng này tôi tiêu bao nhiêu?")] };
  }
  const active = orders.filter((o) => o.status !== "da_giao" && o.status !== "da_huy");
  const list = (active.length ? active : orders).slice(0, 4);
  if (!list.length) return { route: "luat:don", blocks: [text("Bạn chưa có đơn nào trên máy này."), suggest("Soạn giỏ đi cắm trại dưới 1,5 triệu", "Tìm tai nghe dưới 500k")] };
  return {
    route: "luat:don",
    blocks: [text(active.length ? `Bạn có ${active.length} đơn đang xử lý:` : "Các đơn gần đây của bạn:"), { type: "orders", orders: list.map(orderLite) }],
  };
}

function doSize(req: AssistantRequest, t: string, p: Product | undefined): Out {
  const body0 = parseBody(req.message);
  // "mình cao 1m58 nặng 48kg, nữ": lưu cả giới tính nếu nói rõ.
  const g = /(?<![\p{L}])(nữ|con gái|phụ nữ)(?![\p{L}])/iu.test(req.message) ? "nu" : /(?<![\p{L}])(nam|con trai|đàn ông)(?![\p{L}])/iu.test(req.message) ? "nam" : undefined;
  const body = { ...body0, ...(g && Object.keys(body0).length ? { gender: g as "nam" | "nu" } : {}) };
  const merged: Profile = { ...(req.profile ?? {}), ...body };
  const wantsSave = /cap nhat|\bluu\b|ho so|ghi nho|nho giup/.test(t);
  const saveAction = Object.keys(body).length ? [{ label: "Lưu số đo vào hồ sơ", action: { kind: "save_profile" as const, patch: body }, tone: wantsSave ? ("primary" as const) : ("quiet" as const) }] : [];
  if (!p) {
    if (!hasBody(merged)) return { route: "luat:size", blocks: [text("Cho mình xin số đo để chọn size nhé (chỉ lưu trên máy bạn):"), { type: "profile_form", resend: req.message }] };
    const shirt = suggestSize("Size", ["S", "M", "L", "XL", "2XL", "3XL"], merged, { name: "Áo thun", cat: "thoi-trang" });
    const shoe = merged.foot_cm ? suggestSize("Size", ["36", "37", "38", "39", "40", "41", "42", "43", "44"], merged, { name: "Giày", cat: "giay-dep" }) : undefined;
    return {
      route: "luat:size",
      blocks: [
        text(
          [shirt ? `Áo / quần theo bảng size phổ biến: ${shirt.value} (${shirt.reason.replace(/\s*Shop không ghi bảng size[^.]*\.?/u, "").replace(/^Bảng size phổ biến \(([^)]*)\):\s*/u, (_, w: string) => (w === "chung" ? "" : `bảng ${w}: `)).replace(/\.\s*$/u, "")}).` : undefined, shoe ? `Giày: ${shoe.value} (${shoe.reason}).` : undefined, "Mở một món cụ thể, mình sẽ đọc bảng size riêng của shop đó để chọn chính xác hơn."]
            .filter(Boolean)
            .join("\n"),
        ),
        ...(saveAction.length ? [{ type: "actions" as const, items: saveAction }] : []),
      ],
    };
  }
  const opt = p.options.find((o) => /size|cỡ|kích|số/iu.test(o.name));
  if (!opt) return { route: "luat:size", blocks: [text(`Món này không có phân loại size${p.options.length ? ` (chỉ chọn ${p.options.map((o) => o.name.toLowerCase()).join(", ")})` : ""}.`)] };
  if (!hasBody(merged)) return { route: "luat:size", blocks: [text(`Để chọn size cho "${p.name.slice(0, 50)}…", mình cần vài số đo (chỉ lưu trên máy bạn):`), { type: "profile_form", product_id: p.id, resend: req.message }] };
  const values = opt.values.map((x) => x.label);
  const advice = suggestSize(opt.name, values, merged, { name: p.name, cat: p.cat });
  if (!advice) {
    const shoe = /giày|dép|sandal|sneaker/iu.test(p.name) || p.cat === "giay-dep";
    return {
      route: "luat:size",
      blocks: [
        text(shoe && !merged.foot_cm ? "Món này là giày: cho mình chiều dài bàn chân (đo từ gót tới ngón dài nhất, cm) để quy ra size EU." : `Bảng size của món này (${values.slice(0, 8).join(", ")}) không ghi số đo nên mình chưa dám chọn. Bạn xem bảng size trong ảnh, hoặc nhắn số đo vòng ngực / eo cho mình.`),
        ...(shoe && !merged.foot_cm ? [{ type: "profile_form" as const, product_id: p.id, resend: req.message }] : []),
      ],
    };
  }
  return {
    route: "luat:size",
    blocks: [
      { type: "size", product: mini(p), option: opt.name, advice, values },
      {
        type: "actions",
        items: [
          { label: `Thêm ${opt.name.toLowerCase()} ${advice.value} vào giỏ`, action: { kind: "add_to_cart", lines: [{ product_id: p.id, options: { ...pickOf(p, { profile: merged }).options, [opt.name]: advice.value }, quantity: 1 }] }, tone: "primary" },
          ...saveAction,
        ],
      },
    ],
  };
}

function evaluate(p: Product): Out {
  const sim = similarTo(p, 12);
  const prices = sim.map((s) => s.price).sort((a, b) => a - b);
  const median = prices.length ? prices[Math.floor(prices.length / 2)] : undefined;
  const st = p.stars;
  const total = st ? st.reduce((a, b) => a + b, 0) : 0;
  const bad = st && total ? Math.round(((st[3] + st[4]) / total) * 100) : undefined;
  const off = p.list_price && p.list_price > p.price ? Math.round((1 - p.price / p.list_price) * 100) : 0;
  const lines: string[] = [];
  let score = 0;
  if (p.rating && p.reviews >= 20) {
    lines.push(`Đánh giá ${p.rating.toLocaleString("vi-VN")}★ từ ${p.reviews.toLocaleString("vi-VN")} lượt${bad !== undefined ? `, ${bad}% chê (1–2★)` : ""}.`);
    score += p.rating >= 4.6 ? 2 : p.rating >= 4.2 ? 1 : -1;
    if (bad !== undefined && bad >= 12) score -= 1;
  } else lines.push(p.reviews ? `Mới có ${p.reviews} đánh giá, còn ít để tin chắc.` : "Chưa có đánh giá nào.");
  if (p.sold >= 1000) {
    lines.push(`Đã bán ${p.sold.toLocaleString("vi-VN")}, nhiều người mua.`);
    score += 1;
  }
  if (median) {
    const diff = Math.round(((p.price - median) / median) * 100);
    lines.push(diff <= -15 ? `Giá thấp hơn khoảng ${-diff}% so với món cùng loại trên sàn.` : diff >= 25 ? `Giá cao hơn khoảng ${diff}% so với món cùng loại – trả thêm thì nên có lý do (thương hiệu, bảo hành).` : "Giá ngang mặt bằng món cùng loại trên sàn.");
    if (diff >= 40) score -= 1;
  }
  if (off >= 50) lines.push(`Giảm ${off}% là mức giảm sâu: giá gốc có thể đã bị đẩy lên, nên so giá nơi khác.`);
  const neg = (p.rv ?? []).filter((r) => r.s <= 3).sort((a, b) => a.s - b.s)[0];
  const pos = (p.rv ?? []).filter((r) => r.s >= 5)[0];
  if (pos) lines.push(`Người mua khen: “${pos.t.slice(0, 120)}${pos.t.length > 120 ? "…" : ""}”`);
  if (neg) lines.push(`Có người chê (${neg.s}★): “${neg.t.slice(0, 120)}${neg.t.length > 120 ? "…" : ""}”`);
  const verdict = !p.rating || p.reviews < 20 ? "Chưa đủ dữ liệu để kết luận" : score >= 3 ? "Đáng mua" : score >= 1 ? "Ổn, cân nhắc theo nhu cầu" : "Nên cân nhắc kỹ";
  const pick = pickOf(p, {});
  return {
    route: "luat:danh_gia_nhanh",
    blocks: [
      text(`${verdict}.\n${lines.join("\n")}`),
      {
        type: "actions",
        items: [
          ...(pick.missing.length ? [] : [{ label: "Thêm vào giỏ", action: { kind: "add_to_cart" as const, lines: [{ product_id: p.id, options: pick.options, quantity: 1 }] }, tone: "primary" as const }]),
          { label: "Kiểm tra sâu: so giá nơi khác", action: { kind: "ask", text: "Kiểm tra giá và độ tin cậy" }, tone: "quiet" },
        ],
      },
      { type: "text", text: "Đánh giá nhanh này dùng dữ liệu trên sàn (0 lượt gọi AI). Kiểm tra sâu sẽ đọc món gốc và tìm giá ở nơi bán khác." },
    ],
  };
}

/**
 * "so sánh airpods 4 và galaxy buds", "nồi cơm elmich vs bear", "laptop asus hay msi tốt hơn":
 * tách câu theo "và / vs / hay / với", mỗi vế lấy món có tên chứa đủ chữ của vế đó.
 * Vế sau thiếu loại hàng ("bear") thì mượn loại hàng của vế đầu ("nồi cơm điện bear").
 */
function namedSides(msg: string, who0: Who): Product[] {
  const rcp = parseRecipient(msg);
  const who = rcp && (rcp.gender || rcp.group) ? recipientWho(rcp) : who0;
  // Chữ gốc có dấu của từng từ ("quần" ≠ "quấn"): người dùng gõ có dấu thì so tên món theo đúng dấu.
  const orig = msg.normalize("NFC").toLowerCase().split(/[^\p{L}\d]+/u).filter(Boolean);
  const t = fold(msg)
    .replace(/\bso voi\b/g, " vs ")
    .replace(/\b(cho|tang|bieu|danh cho)\s+(me|ma|bo|ba|ong|vo|chong|con|be|ban gai|ban trai|ban than|ban|nguoi yeu|em|anh|chi|sep)(\s+(trai|gai))?(\s+\d{1,2}\s*tuoi)?\b/g, " ")
    .replace(/\b(so sanh|giua|giup|minh|toi|cho|xem|nen (mua|chon|lay)|(cai|loai|mon|con|chiec) nao|(tot|ngon|ben|xin|on|dang tien|dang mua|re|manh|em) hon|hon|khac (gi|nhau)|the nao|ra sao|thi sao|nhi|a|vay|di|nhe|nha)\b/g, " ")
    // Chữ chung chung không phải tên hàng ("so sánh giá với các loại khác").
    .replace(/\b(gia|loai|khac|cac|nhung|mon|cai|hang|san pham|tuong tu|cung loai|shop|cua hang)\b/g, " ")
    .replace(/[?!.]/g, " ");
  const sides = t.split(/\s(?:va|vs|voi|hay|hoac|or|and)\s|\s*[,/]\s*/).map((x) => x.replace(/\s+/g, " ").trim()).filter((x) => keywords(x).length);
  if (sides.length < 2 || sides.length > 3) return [];
  // "nên mua áo hay quần": hỏi loại hàng, không phải so hai món cụ thể.
  if (sides.every((x) => keywords(x).length === 1 && isTypeWord(x))) return [];
  const head = keywords(sides[0]).slice(0, -1).join(" ");
  const nameHas = (name: string, k: string) => {
    const typed = orig.filter((w) => fold(w) === k && w !== k);
    if (!typed.length) return fold(name).includes(k);
    const words = name.normalize("NFC").toLowerCase().split(/[^\p{L}\d]+/u);
    return typed.some((w) => words.includes(w));
  };
  const picks: Product[] = [];
  for (const [i, side] of sides.entries()) {
    const need = keywords(side);
    const tries = i > 0 && head && !side.includes(head) ? [`${head} ${side}`, side] : [side];
    const hit = tries
      .flatMap((q) => findProducts({ query: q, who }, 8).filter((x) => !accessoryOf(fold(x.p.name), fold(q))))
      .find((x) => !picks.some((p) => p.id === x.p.id) && need.every((k) => nameHas(x.p.name, k)));
    if (!hit) return [];
    picks.push(hit.p);
  }
  return picks;
}

function compare(req: AssistantRequest, t: string, ctxProduct: Product | undefined): Out {
  const shown = (req.memory?.shown ?? []).map((id) => productById(id)).filter(Boolean) as Product[];
  // "so sánh 2 cái đầu", "ba món đầu tiên": n món đầu danh sách vừa xem.
  const firstN = fold(req.message).match(/\b(2|3|hai|ba) (cai|mon|loai|san pham) dau( tien)?\b/)?.[1];
  const nFirst = firstN ? ({ "2": 2, hai: 2, "3": 3, ba: 3 } as Record<string, number>)[firstN] : 0;
  const idxs = nFirst ? [...Array(nFirst).keys()].filter((i) => i < shown.length) : [...fold(req.message).matchAll(/\b(\d)\b/g)].map((m) => Number(m[1]) - 1).filter((i) => i >= 0 && i < shown.length);
  let items: Product[] = [];
  const saysIndex = nFirst > 0 || /\b(mon|cai|so)\s*\d\b/.test(fold(req.message));
  const named = saysIndex || ctxProduct ? [] : namedSides(req.message, selfWho(req.profile, t));
  if (idxs.length >= 2 && saysIndex) items = idxs.map((i) => shown[i]);
  else if (named.length >= 2) items = named;
  else if (idxs.length >= 2) items = idxs.map((i) => shown[i]);
  else if (saysIndex && !ctxProduct && shown.length < 2) items = [];
  else if (ctxProduct) {
    const sim = similarTo(ctxProduct, 20)
      .filter((s) => Math.abs(s.price - ctxProduct.price) / ctxProduct.price < 0.6)
      .sort((a, b) => qualityOf(b) - qualityOf(a));
    items = [ctxProduct, ...sim.slice(0, 2)];
  } else if (shown.length >= 2) items = shown.slice(0, 3);
  else {
    const q = cleanQuery(req.message);
    // "so sánh giá với các loại khác" khi chưa xem món nào: không có tên hàng thì không tìm bừa chữ "giá".
    if (keywords(q.replace(/(?<![\p{L}])(giá|gia|loại|loai|khác|khac|các|cac|món|mon|cái|cai|hàng|hang|sản phẩm|san pham|tương tự|tuong tu|cùng loại|cung loai)(?![\p{L}])/giu, " ")).length)
      items = findProducts({ query: q, ...money(req.message), who: selfWho(req.profile, t) }, 3).map((x) => x.p);
  }
  if (items.length < 2) return { route: "luat:so_sanh", blocks: [text("Bạn mở một món rồi bấm “So sánh với món tương tự”, hoặc tìm hàng trước rồi nói “so sánh món 1 và 2” nhé.")] };
  const minI = (a: number[]) => a.indexOf(Math.min(...a));
  const maxI = (a: number[]) => a.indexOf(Math.max(...a));
  const rows: { label: string; values: string[]; best?: number }[] = [
    { label: "Giá", values: items.map((p) => v(p.price)), best: minI(items.map((p) => p.price)) },
    { label: "Đánh giá", values: items.map((p) => (p.rating ? `${p.rating.toLocaleString("vi-VN")}★ (${p.reviews.toLocaleString("vi-VN")})` : "chưa có")), best: maxI(items.map((p) => qualityOf(p))) },
    { label: "Đã bán", values: items.map((p) => p.sold.toLocaleString("vi-VN")), best: maxI(items.map((p) => p.sold)) },
    { label: "Đổi trả", values: items.map((p) => `${returnDaysFor(p.cat)} ngày`) },
    { label: "Shop", values: items.map((p) => shopFor(p)) },
  ];
  // Thông số chung của cả các món (tối đa 4 dòng).
  const keys = items[0].specs.map(([k]) => k).filter((k) => items.every((p) => p.specs.some(([k2]) => k2 === k)));
  for (const k of keys.slice(0, 4)) rows.push({ label: k, values: items.map((p) => p.specs.find(([k2]) => k2 === k)![1].slice(0, 40)) });
  const qs = items.map((p) => qualityOf(p));
  const value = items.map((p, i) => qs[i] / Math.log10(p.price + 10));
  const bestQ = maxI(qs);
  const bestV = maxI(value);
  const short = (p: Product) => `“${p.name.slice(0, 40)}${p.name.length > 40 ? "…" : ""}”`;
  const verdict =
    bestQ === bestV ? `${short(items[bestQ])} vừa được đánh giá tốt nhất vừa đáng tiền nhất trong nhóm này.` : `Ưu tiên chất lượng: ${short(items[bestQ])}. Ưu tiên giá tốt: ${short(items[bestV])}.`;
  return { route: "luat:so_sanh", memory: { ...req.memory, shown: items.map((p) => p.id) }, blocks: [{ type: "compare", items: items.map(mini), rows, verdict }] };
}

/**
 * Hỏi về phân loại của món đang xem: "có size XL không", "có màu đen không", "có những màu nào".
 * Trả lời từ bảng phân loại của shop, không cần model. undefined = không phải câu hỏi phân loại.
 */
function optionAnswer(p: Product, t: string, msg: string): Out | undefined {
  // "có màu trắng không" mà shop không chia màu: nói rõ, không trích mô tả.
  const colorAsk = t.match(/\bco (?:mau )?(den|trang|do|xanh|vang|hong|tim|xam|nau|be|kem|bac|xanh duong|xanh la|xanh than)\b.{0,10}\bkhong\W*$|\bmau (den|trang|do|xanh|vang|hong|tim|xam|nau|be|kem|bac)\b.{0,10}\bkhong\W*$/);
  if (colorAsk && !p.options.some((o) => /màu|color/iu.test(o.name))) {
    const c = colorAsk[1] ?? colorAsk[2];
    const inName = new RegExp(`(^|[^a-z0-9])(mau )?${c}([^a-z0-9]|$)`).test(fold(p.name));
    return { route: "luat:phan_loai", blocks: [text(`Món này shop không chia theo màu${inName ? ` – tên món có ghi “${c}”` : " nên chỉ có một màu như ảnh"}.${p.options.length ? ` Phân loại shop có: ${p.options.map((o) => `${o.name.toLowerCase()} (${o.values.map((x) => x.label).slice(0, 5).join(", ")})`).join("; ")}.` : ""}`), suggest("So sánh với món tương tự", "Món tương tự rẻ hơn")] };
  }
  if (!p.options.length) return undefined;
  // Xin tư vấn size theo số đo ("cao 1m75 nặng 70kg lấy size gì") là việc của phần chọn size.
  if (Object.keys(parseBody(msg)).length || /(lay|mac|nen|vua|hop|chon|mua) (size|co|so)\b|size (nao|gi) (vua|hop)/.test(t)) return undefined;
  const asksAvail = /\bco\b.{1,30}\bkhong\W*$|con .{1,30}khong\W*$/.test(t);
  const asksList = /(nhung|cac|may|co) (mau|size|co|kich co|phan loai|loai) (nao|gi)|(mau|size|kich co|phan loai) (nao|gi)|bao nhieu (mau|size)|co (may|bao nhieu) (mau|size)/.test(t);
  if (!asksAvail && !asksList) return undefined;
  // "có" bỏ dấu cũng là "co": chỉ coi là "cỡ" khi đi với giá trị size ("có size L", "cỡ 40", "số 38").
  const optWord = (name: string) => (/size|cỡ|kích/iu.test(name) ? /\b(size|sz|kich co|kich thuoc)\b|\b(co|so) (nao|gi|\d{2}|[1-6]?x{0,4}l|[1-6]?x{1,4}s|s|m|l)\b/ : /màu/iu.test(name) ? /\bmau\b/ : new RegExp(`\\b${fold(name)}\\b`));
  const target = p.options.find((o) => optWord(o.name).test(t)) ?? (asksAvail ? p.options.find((o) => o.values.some((x) => new RegExp(`(^|[^a-z0-9])${fold(x.label).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z0-9]|$)`).test(t))) : undefined);
  if (!target) return undefined;
  const labels = target.values.map((x) => x.label);
  const list = labels.length > 12 ? `${labels.slice(0, 12).join(", ")}… (${labels.length} loại)` : labels.join(", ");
  const name = target.name.toLowerCase().replace(/^(chọn|chon|lựa chọn)\s+/u, "");
  if (asksAvail) {
    // "XXL" = "2XL", "XXXL" = "3XL": so theo một cách viết.
    const nz = (x: string) => x.toLowerCase().replace(/\b(x{2,5})(l|s)\b/g, (_m, xs: string, e: string) => `${xs.length}x${e}`);
    const hit = target.values.find((x) => new RegExp(`(^|[^a-z0-9])${nz(fold(x.label)).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z0-9]|$)`).test(nz(t)));
    if (hit) return { route: "luat:phan_loai", blocks: [text(`Có, món này có ${name} ${hit.label}. Bạn chọn ${name} ngay trên trang rồi thêm vào giỏ nhé.`), suggest(`Thêm món này vào giỏ ${target.name}: ${hit.label}`, /size|cỡ|kích/iu.test(target.name) ? "Mình nên lấy size nào?" : "Món này có đáng mua không?")] };
    // Hỏi một giá trị cụ thể mà không có ("có size XXL không") → nói rõ và đưa danh sách có.
    const val = (t.match(/\b(?:size|sz|mau|so)\s+([a-z0-9]+(?:\s[a-z0-9]+)?)\s+khong/) ?? t.match(/\bco\s+(?!mau|size)([a-z0-9]+)\s+khong/))?.[1];
    // Hiện lại đúng chữ người dùng gõ (có dấu): "màu “đen”".
    const shown = val ? (msg.normalize("NFC").split(/\s+/).filter((w) => val.split(" ").includes(fold(w).replace(/[^a-z0-9]/g, ""))).join(" ") || val) : "";
    const askedVal = /size|cỡ|kích/iu.test(target.name) ? shown.toUpperCase() : shown;
    // "có màu khác không": hỏi các lựa chọn khác, không phải màu tên “khác”.
    if (val && !/^(khac|nao|gi|nua)\b/.test(val)) return { route: "luat:phan_loai", blocks: [text(`Món này không có ${name} “${askedVal}”. Các ${name} shop đang bán: ${list}.`), suggest(/size|cỡ|kích/iu.test(target.name) ? "Mình nên lấy size nào?" : "So sánh với món tương tự", "Món tương tự rẻ hơn")] };
  }
  const subjective = /dep|hop|nen chon|nen lay/.test(t) && /mau/.test(t);
  return {
    route: "luat:phan_loai",
    blocks: [text(`Món này có ${labels.length} ${name}: ${list}.${subjective ? " Màu nào đẹp thì tùy bạn – bấm từng màu trên trang để xem ảnh thật của shop." : ""}`), suggest(/size|cỡ|kích/iu.test(target.name) ? "Mình nên lấy size nào?" : "Món này có đáng mua không?", "Món tương tự rẻ hơn")],
  };
}

/** Món cùng loại rẻ hơn món đang xem, chất lượng không kém nhiều. */
function cheaperSimilar(req: AssistantRequest, t: string, p: Product): Out {
  const who = selfWho(req.profile, t);
  // Cùng loại = cùng 2 chữ đầu tên ("tai nghe", "nồi cơm"), cùng danh mục; thiếu thì lấy món cùng mục gần giá.
  const head = fold(p.name).replace(/^(\s*[[(【][^\])】]*[\])】]\s*)+/, "").split(/[^a-z0-9]+/).filter(Boolean).slice(0, 2).join(" ");
  const sim = findProducts({ query: head, cats: [p.cat], max: p.price - 1, who }, 30).filter((x) => x.rel >= 8 && x.p.cat === p.cat).map((x) => x.p);
  const better = sim.sort((a, b) => qualityOf(b) - qualityOf(a) || a.price - b.price).slice(0, 4);
  if (!better.length) return { route: "luat:re_hon", memory: { ...req.memory, shown: [p.id] }, blocks: [text(`Chợ Mẫu chưa có món cùng loại nào rẻ hơn “${p.name.slice(0, 50)}…” (${v(p.price)}). Muốn rẻ hơn thì dùng mã giảm lúc thanh toán – mình tự chọn mã lợi nhất.`), suggest("Món này có đáng mua không?", "Mã giảm giá nào đang có?")] };
  return {
    route: "luat:re_hon",
    memory: { intent: "goi_y", shown: better.map((x) => x.id) },
    blocks: [text(`Các món cùng loại rẻ hơn “${p.name.slice(0, 50)}…” (${v(p.price)}):`), { type: "products", items: better.map((x) => pickOf(x, who, req.message)) }, suggest("So sánh món 1 và 2", "Mua món 1")],
  };
}

async function productQA(req: AssistantRequest, deps: Deps, p: Product, meter: Meter): Promise<Out> {
  // Thông số có sẵn trả lời được thì khỏi gọi model.
  // Bỏ lời hỏi ("bao nhiêu", "làm bằng gì") trước khi so với tên thông số ("công suất bao nhiêu" → "công suất").
  const asked = fold(req.message).replace(/\b(bao nhieu|bao lau|bao gio|o dau|la gi|lam bang gi|bang gi|the nao|ra sao|cua no|cua mon nay|mon nay|cai nay|may|nao|khong|ko|la|gi|duoc|vay|a|nhi|the|shop oi|oi)\b/g, " ");
  const words = keywords(asked).filter((w) => w.length >= 3);
  const need = Math.max(1, Math.ceil(words.length / 2));
  const specHits = p.specs.filter(([k, val]) => words.filter((w) => fold(`${k} ${val}`).includes(w)).length >= need);
  if (specHits.length && specHits.length <= 3 && words.length <= 4) {
    return { route: "luat:thong_so", blocks: [text(`Theo thông số shop ghi: ${specHits.map(([k, val]) => `${k}: ${val}`).join("; ")}.`), suggest("Món này có đáng mua không?", "So sánh với món tương tự")] };
  }
  const t = fold(req.message);
  // Nồi cơm "nấu được mấy người ăn": suy từ dung tích (1L ≈ 2–3 người, 1.8L ≈ 4–6 người).
  const lit = p.specs.find(([k]) => /dung tích/iu.test(k))?.[1].match(/(\d+(?:[.,]\d+)?)\s*l/i)?.[1] ?? p.name.match(/(\d(?:[.,]\d)?)\s*l(?:ít)?\b/i)?.[1];
  if (/\b(may|bao nhieu) nguoi\b|\bnguoi an\b|du cho (may|bao nhieu)/.test(t) && /nồi cơm/iu.test(p.name) && lit) {
    const L = Number(lit.replace(",", "."));
    const ppl = L <= 0.8 ? "1–2" : L <= 1.2 ? "2–3" : L <= 1.5 ? "3–4" : L <= 1.8 ? "4–6" : L <= 2.2 ? "6–8" : "8 trở lên";
    return { route: "luat:thong_so", blocks: [text(`Nồi ${L.toLocaleString("vi-VN")} lít thường nấu vừa cho khoảng ${ppl} người ăn một bữa (ước tính chung theo dung tích, không phải số shop ghi).`), suggest("Món này có đáng mua không?", "So sánh với món tương tự")] };
  }
  // "bảo hành bao lâu": trích mô tả nếu shop có ghi; không ghi thì nói thật kèm hạn đổi trả của sàn.
  if (/\bbao hanh\b/.test(t)) {
    const raw = `${p.specs.map(([k, val]) => `${k}: ${val}`).join(". ")}. ${p.about ?? ""}`.normalize("NFC").replace(/\s+/g, " ");
    const at = fold(raw).length === raw.length ? fold(raw).search(/bao hanh/) : -1;
    const snip = at >= 0 ? raw.slice(Math.max(0, raw.lastIndexOf(" ", Math.max(0, at - 30))), at + 70).trim() : "";
    return {
      route: "luat:bao_hanh",
      blocks: [text(`${snip ? `Mô tả của shop ghi: “…${snip}…”.` : "Shop không ghi thời gian bảo hành trong mô tả – bạn nên hỏi shop trước khi đặt."} Trên Chợ Mẫu, món này đổi trả được trong ${returnDaysFor(p.cat)} ngày kể từ khi nhận hàng.`), suggest("Món này có đáng mua không?", "Chính sách đổi trả thế nào?")],
    };
  }
  // "còn hàng không": sàn mô phỏng không hết hàng – trả lời thẳng, không cần model.
  // "shop này uy tín không": nói về shop (hư cấu) và bảo vệ người mua trong sàn, không trích mô tả hàng.
  if (/\b(shop|cua hang|nguoi ban|ben ban)\b.{0,20}\b(uy tin|dang tin|tin duoc|lua|that khong|tot khong|ok khong|on khong|chuan khong)/.test(t)) {
    const shop = shopFor(p);
    const count = PRODUCTS.filter((x) => shopFor(x) === shop).length;
    return {
      route: "luat:shop",
      blocks: [
        text(`Món này của shop “${shop}” (shop hư cấu của Chợ Mẫu, đang bán ${count} món). Bản thân món được ${p.rating ? `${p.rating.toLocaleString("vi-VN")}★ từ ${p.reviews.toLocaleString("vi-VN")} lượt đánh giá` : "chưa có đánh giá"}${p.sold ? `, đã bán ${p.sold.toLocaleString("vi-VN")}` : ""}. Đặt và trả tiền trong sàn thì được bảo vệ: giao sai, hỏng, không giao đều trả hàng / hoàn tiền được trong ${returnDaysFor(p.cat)} ngày. Đừng chuyển khoản riêng cho shop ngoài sàn.`),
        suggest("Món này có đáng mua không?", "So sánh với món tương tự"),
      ],
    };
  }
  if (/\b(con hang|het hang|con ban|con (khong|ko)|co hang)\b/.test(t) && !/\b(size|mau|co|so)\b/.test(t.replace(/\bco hang\b/, "")))
    return { route: "luat:ton_kho", blocks: [text("Còn hàng. Chợ Mẫu là sàn mô phỏng: món nào đang hiện trên sàn đều đặt được, shop xác nhận trong vài giây."), suggest("Thêm vào giỏ", "Món này có đáng mua không?")] };
  // "áo có co giãn không", "có chống nước không": mô tả của shop ghi đúng cụm đó thì trích lại, 0 token.
  // "lòng nồi có chống dính không" → "chống dính"; "áo có co giãn không" → "co giãn".
  const yn = (t.match(/(?:^|\s)co\s+(.{3,30}?)\s+(?:khong|ko|hok|k)\W*$/)?.[1] ?? t.match(/^(?:(?:ao|vai|may|no|cai|mon|san pham|hang|giay|tui|noi|tai nghe|loa|den)(?: nay)?\s+)?(.{3,30}?)\s+(?:khong|ko|hok|k)\W*$/)?.[1])
    ?.replace(/^(co|bi|duoc)\s+/, "")
    .trim();
  if (yn && yn.split(" ").length <= 4 && !/\b(duoc|nen|dang|bao|may|nao|gi|sao|the)\b/.test(yn)) {
    const raw = `${p.name}. ${p.specs.map(([k, val]) => `${k}: ${val}`).join(". ")}. ${p.about ?? ""}`.normalize("NFC");
    const low = fold(raw);
    // Cách ghi khác của cùng đặc tính ("chống ồn" ↔ "ANC"); "hẹn giờ nấu" thử cả "hẹn giờ".
    // "lòng nồi chống dính" → thử cả "nồi chống dính", "chống dính" (bỏ dần chữ chỉ bộ phận ở đầu).
    const yw = yn.split(" ");
    const short = yw.length >= 3 ? [yw.slice(0, -1).join(" "), yw.slice(1).join(" "), ...(yw.length >= 4 ? [yw.slice(2).join(" ")] : [])] : [];
    const hit = [yn, ...(SYN_ATTR[yn] ?? []), ...short]
      .map((w) => ({ w, at: low.length === raw.length ? low.search(new RegExp(`(^|[^a-z0-9])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z0-9]|$)`)) : -1 }))
      .find((x) => x.at >= 0);
    if (hit) {
      const at = hit.at + (low[hit.at] === hit.w[0] ? 0 : 1);
      const neg = /\bkhong\s*$/.test(low.slice(Math.max(0, at - 8), at));
      const from = Math.max(0, raw.lastIndexOf(" ", Math.max(0, at - 40)));
      const snip = raw.slice(from, Math.min(raw.length, at + hit.w.length + 50)).replace(/\s+/g, " ").trim();
      // Hỏi về lỗi ("có bị phai màu không"): mô tả nhắc tới mà không phủ định thì chỉ trích, không tự nói "Có".
      const defect = /\b(bi|phai mau|xu long|ra mau|bong troc|ri set|nong qua|mui hoi|hoi (qua|lam))\b/.test(t);
      return { route: "luat:mo_ta", blocks: [text(`${neg ? "Không – mô tả của shop ghi" : defect ? "Mô tả của shop có nhắc" : "Có – mô tả của shop ghi"}: “…${snip}…”.`), suggest("Món này có đáng mua không?", "So sánh với món tương tự")] };
    }
  }
  if (deps.llmReady && (await deps.allowLlm())) {
    const a = await answerAboutProduct(p, req.message, meter);
    if (a) return { route: meter.cached ? "cache:hoi_dap" : "model:hoi_dap", blocks: [text(a), suggest("Món này có đáng mua không?", "Mình nên lấy size nào?", "Kiểm tra giá và độ tin cậy")] };
  }
  // Không có trong thông số / mô tả và không gọi được model: nói thật, không dán cả đoạn mô tả quảng cáo.
  return {
    route: "luat:mo_ta",
    blocks: [
      text(`Thông số và mô tả của shop không ghi rõ điều này nên mình không đoán.${p.specs.length ? ` Shop có ghi: ${p.specs.slice(0, 4).map(([k, val]) => `${k}: ${val}`).join("; ")}.` : ""} Bạn có thể hỏi shop trước khi đặt; nhận hàng không đúng mô tả thì trả được trong ${returnDaysFor(p.cat)} ngày.`),
      suggest("Món này có đáng mua không?", "So sánh với món tương tự"),
    ],
  };
}

/** Chính sách Chợ Mẫu: trả lời đúng mục được hỏi (hỏi chung thì nói cả), số liệu lấy từ bảng giá của sàn. */
function policy(req: AssistantRequest, t: string, p?: Product): Out {
  const asked = {
    voucher: /ma giam|voucher|coupon|khuyen mai|uu dai/.test(t),
    ship: /phi (giao|ship|van chuyen)|tien (ship|giao)|mien phi|free ?ship|(giao|ship|van chuyen)( hang)? (co )?(mat|ton|tinh|lay) (phi|tien)|(mat|ton) phi (giao|ship)|(giao|ship)( hang)? (co )?(mien phi|free)/.test(t),
    time: /bao lau|may (ngay|hom)|nhanh khong|hoa toc/.test(t) && !/(doi|tra)( hang)?( duoc)? (trong )?(bao lau|may ngay)/.test(t),
    ret: has(RE.retPolicy, t) || /chinh sach (doi|tra|hoan)/.test(t),
    pay: /thanh toan|tra gop|\bcod\b/.test(t),
    addr: /(doi|sua|thay) dia chi/.test(t),
  };
  const all = !Object.values(asked).some(Boolean);
  const std = SHIPPING.tieu_chuan;
  const lines: string[] = [];
  if (all || asked.voucher)
    lines.push(`Mã giảm đang có (mỗi lần thanh toán dùng 1 mã, mình tự chọn mã lợi nhất cho giỏ của bạn):\n${VOUCHERS.map((x) => `• ${x.code}: ${x.label.charAt(0).toLowerCase()}${x.label.slice(1)}`).join("\n")}`);
  if (all || asked.ship) {
    const here = p ? ` Món đang xem giá ${v(p.price)}: ${p.price >= (std.freeFrom ?? Infinity) ? "giao tiêu chuẩn miễn phí" : `phí giao tiêu chuẩn ${v(std.fee)}, hoặc dùng mã FREESHIP`}.` : "";
    lines.push(`Phí giao: tiêu chuẩn ${v(std.fee)} mỗi đơn, miễn phí cho đơn từ ${v(std.freeFrom ?? 0)}; hỏa tốc ${v(SHIPPING.hoa_toc.fee)}. Mỗi món là một đơn riêng.${here}`);
  }
  if (all || asked.time) lines.push("Thời gian giao (sàn mô phỏng, rút ngắn để bạn thử trọn quy trình): tiêu chuẩn khoảng 1 phút, hỏa tốc khoảng 20 giây. Đơn tự chạy qua Chờ xác nhận → Đang giao → Giao hàng thành công.");
  if (all || asked.ret) {
    const here = p ? ` Món đang xem được trả trong ${returnDaysFor(p.cat)} ngày.` : "";
    lines.push(`Trả hàng: ${returnDaysFor("thoi-trang")} ngày sau khi nhận với quần áo, giày dép, túi, đồ thể thao; ${returnDaysFor("dien-tu")} ngày với các món khác.${here} Bạn chỉ cần nói mã đơn và lỗi (vd “CM24051 giao sai màu”), mình kiểm hạn và soạn sẵn yêu cầu.`);
  }
  if (asked.addr)
    lines.push("Địa chỉ giao hàng: bạn nhập ở bước thanh toán, máy này nhớ cho lần sau. Đơn đã đặt thì sàn chưa cho sửa địa chỉ – nếu đơn còn “Chờ shop xác nhận”, bạn hủy rồi đặt lại với địa chỉ mới (nói “hủy đơn gần nhất”, mình làm giúp).");
  if (all || asked.pay) lines.push("Thanh toán: Ví Chợ Mẫu hoặc trả khi nhận hàng – đều là mô phỏng, không trừ tiền thật. Không chuyển khoản riêng cho shop; ai đòi vậy, dán tin nhắn vào đây để mình soi.");
  const next = asked.addr ? suggest("Đơn của tôi tới đâu rồi", "Hủy đơn gần nhất") : asked.ret ? suggest("Đơn của tôi tới đâu rồi", "CM24051 giao sai màu") : suggest("Soạn giỏ đi cắm trại dưới 1,5 triệu", "Tìm tai nghe bluetooth dưới 500k", all ? "" : "Chính sách khác của sàn");
  return { route: "luat:chinh_sach", blocks: [text(`${all ? "Chính sách của Chợ Mẫu (sàn mô phỏng):\n" : ""}${lines.join("\n\n")}`), next] };
}

/**
 * Sửa giỏ hàng thật bằng lời: "xóa tai nghe khỏi giỏ", "tăng nồi cơm lên 2", "đổi áo sang size L", "bỏ món đắt nhất trong giỏ",
 * "xóa hết giỏ". Việc hoàn tác được thì làm luôn (khối "do"); xóa cả giỏ thì chờ bấm.
 */
function cartCommand(req: AssistantRequest, t: string): Out | undefined {
  const cart = req.cart ?? [];
  if (!cart.length) return undefined;
  const items = cart.map((l) => ({ l, p: productById(l.product_id) })).filter((x): x is { l: (typeof cart)[number]; p: Product } => Boolean(x.p));
  const short = (p: Product) => `“${p.name.slice(0, 40)}${p.name.length > 40 ? "…" : ""}”`;
  // Lấy lại chữ có dấu người dùng gõ cho phần đã bỏ dấu ("quat" → "quạt").
  const said = (folded: string) => {
    const ws = req.message.normalize("NFC").split(/\s+/);
    for (let i = 0; i < ws.length; i++)
      for (let j = i + 1; j <= ws.length; j++) if (fold(ws.slice(i, j).join(" ")).replace(/[^a-z0-9 ]/g, "").trim() === folded.trim()) return ws.slice(i, j).join(" ");
    return folded;
  };
  const done = (text0: string, remove: string[], add: { product_id: string; options: Record<string, string>; quantity: number }[]): Out => ({
    route: "hanh_dong:sua_gio",
    blocks: [{ type: "do", action: { kind: "edit_cart", remove, add, done: text0 }, done: text0 }, suggest("Thanh toán giỏ hàng", "Giỏ này dùng mã nào lợi nhất?")],
  });
  // Tìm món trong giỏ theo lời người dùng ("nồi cơm", "tai nghe", "món đắt nhất").
  const pick = (target: string) => {
    const ft = fold(target).replace(/\b(trong|o|khoi|cua) gio( hang)?\b/g, " ").trim();
    target = target.replace(/(?<![\p{L}])(trong|ở|o|khỏi|khoi|của|cua) (giỏ|gio)( (hàng|hang))?(?![\p{L}])/giu, " ");
    if (/(dat|mac) nhat/.test(ft)) return items.reduce((a, b) => (b.p.price * b.l.quantity > a.p.price * a.l.quantity ? b : a));
    if (/re nhat/.test(ft)) return items.reduce((a, b) => (b.p.price < a.p.price ? b : a));
    const n = ft.match(/\b(?:mon|cai) (?:thu )?(\d)\b/)?.[1];
    if (n) return items[Number(n) - 1];
    const kw = keywords(target.replace(/(?<![\p{L}])(món|mon|cái|cai|chiếc|chiec|sản phẩm|san pham)(?![\p{L}])/giu, " "));
    if (!kw.length) return undefined;
    return items.find((x) => kw.every((k) => hasPhraseFold(x.p.name, k)));
  };
  // Chỉ coi là sửa giỏ khi đang ở trang giỏ, câu có chữ "giỏ", hoặc lệnh số lượng / đổi cỡ nhắm đúng một món đang trong giỏ.
  const saysCart = req.context.page === "cart" || saysGio(req.message);
  // Xóa hết giỏ: chờ người dùng bấm.
  if (saysCart && /^(xoa|bo|don|lam trong|huy)( het| sach| toan bo| tat ca| moi thu)( (mon|do))?( (trong|khoi|o))? gio( hang)?\W*$|^(xoa|don) (sach|trong) gio( hang)?\W*$/.test(t))
    return {
      route: "hanh_dong:sua_gio",
      blocks: [text(`Xóa cả ${items.length} món khỏi giỏ hàng nhé?`), { type: "actions", items: [{ label: "Xóa hết giỏ", action: { kind: "edit_cart", remove: items.map((x) => x.p.id), add: [], done: "Đã xóa hết giỏ hàng." }, tone: "danger" }, { label: "Giữ lại", action: { kind: "ask", text: "Thôi giữ giỏ" }, tone: "quiet" }] }],
    };
  // Đổi cỡ: "đổi áo sang size L".
  const sz = t.match(/^(?:doi|chuyen|sua) (.{1,40}?) (?:sang|thanh|qua|lay) (?:size\s*|co\s+|so\s+)(\d{2}(?:[.,]5)?|[1-6]?x{0,4}l|[1-6]?x{1,4}s|s|m|l)\b/);
  if (sz && (saysCart || pick(sz[1]))) {
    const it = pick(sz[1]);
    if (!it) return { route: "hanh_dong:sua_gio", blocks: [text(`Trong giỏ không có “${said(sz[1])}”. Giỏ đang có: ${items.map((x) => short(x.p)).join(", ")}.`)] };
    const opt = it.p.options.find((o) => /size|cỡ|kích|số/iu.test(o.name));
    const nz = (x: string) => fold(x).replace(/\b(x{2,5})(l|s)\b/g, (_m, xs: string, e: string) => `${xs.length}x${e}`).trim();
    const val = opt?.values.find((x) => nz(x.label) === nz(sz[2]) || nz(x.label).split(/[^a-z0-9]+/).includes(nz(sz[2])));
    if (!opt || !val) return { route: "hanh_dong:sua_gio", blocks: [text(`${short(it.p)} ${opt ? `không có size ${sz[2].toUpperCase()} (chỉ có ${opt.values.map((x) => x.label).slice(0, 8).join(", ")})` : "không có phân loại size"}.`)] };
    return done(`Đã đổi ${short(it.p)} sang size ${val.label} trong giỏ.`, [it.p.id], [{ product_id: it.p.id, options: { ...it.l.options, [opt.name]: val.label }, quantity: it.l.quantity }]);
  }
  // Số lượng: "tăng nồi cơm lên 2", "giảm số lượng tai nghe xuống 1", "để nồi cơm 3 cái".
  const qm = t.match(/^(?:tang|giam|doi|sua|chinh|de|lay)(?: so luong)? (.{1,40}?)(?: trong gio( hang)?)? (?:len|xuong|thanh|con|ve)? ?(\d{1,2})(?: (?:cai|chiec|hop|goi|doi|bo|chai|lo|tui|mon))?(?: thoi)?(?: (?:trong|o) gio( hang)?)?\W*$/);
  if (qm && (saysCart || /^(tang|giam)( so luong)? /.test(t))) {
    const it = pick(qm[1]);
    const n = Number(qm[3]);
    if (it && n >= 1 && n <= 10) return done(`Đã để ${short(it.p)} số lượng ${n} trong giỏ.`, [it.p.id], [{ product_id: it.p.id, options: it.l.options, quantity: n }]);
    if (it) return { route: "hanh_dong:sua_gio", blocks: [text("Mỗi món trong giỏ được từ 1 tới 10 cái.")] };
  }
  // Xóa một món: "xóa tai nghe khỏi giỏ", "bỏ món đắt nhất trong giỏ".
  const rm = t.match(/^(?:xoa|bo|loai|bot|go)(?: bot| di)? (.{1,40}?) (?:khoi|ra khoi|trong|o)( cai)? gio( hang)?(?: di| giup| nhe| nha| luon)*\W*$/);
  if (rm && saysCart) {
    const it = pick(rm[1]);
    if (!it) return { route: "hanh_dong:sua_gio", blocks: [text(`Trong giỏ không có “${said(rm[1])}”. Giỏ đang có: ${items.map((x) => short(x.p)).join(", ")}.`)] };
    return done(`Đã bỏ ${short(it.p)} khỏi giỏ.`, [it.p.id], []);
  }
  return undefined;
}

async function cartReview(req: AssistantRequest, deps: Deps, t = ""): Promise<Out> {
  const lines = cartLines(req);
  if (!lines.length) return { route: "luat:gio", blocks: [text("Giỏ của bạn đang trống (hoặc chưa chọn món nào để mua)."), suggest("Soạn giỏ đi cắm trại dưới 1,5 triệu", "Quà sinh nhật cho mẹ tầm 500k")] };
  const ql = lines.map((l) => ({ unit_price: l.p.price, quantity: l.quantity }));
  const base = quote(ql, "tieu_chuan");
  const best = VOUCHERS.map((vc) => ({ vc, q: quote(ql, "tieu_chuan", vc.code) }))
    .filter((x) => !x.q.voucher_error)
    .map((x) => ({ ...x, save: base.total - x.q.total }))
    .sort((a, b) => b.save - a.save)[0];
  // "giỏ có gì", "trong giỏ gồm những món nào": kể tên từng món.
  const list = /co (gi|nhung gi|mon gi|nhung mon nao)|gom (nhung )?(gi|mon nao)|nhung mon nao|liet ke|mon gi trong gio/.test(t) ? lines.map((l, i) => `${i + 1}. ${l.p.name.slice(0, 60)}${l.p.name.length > 60 ? "…" : ""}${l.quantity > 1 ? ` ×${l.quantity}` : ""} – ${v(l.p.price * l.quantity)}`) : [];
  const out: string[] = [...list, `Giỏ có ${lines.length} món, tiền hàng ${v(base.subtotal)}, ${base.shipping ? `phí giao ${v(base.shipping)} (mỗi món là một đơn; đơn từ ${v(SHIPPING.tieu_chuan.freeFrom)} được miễn phí giao)` : "được miễn phí giao"}.`];
  const blocks: Block[] = [];
  if (/hoa toc|giao nhanh/.test(t)) {
    const fast = quote(ql, "hoa_toc");
    out.push(`Giao hỏa tốc: phí ${v(fast.shipping)} (${v(SHIPPING.hoa_toc.fee)} mỗi đơn, mỗi món một đơn) → tổng ${v(fast.total)}, nhanh hơn giao thường khoảng vài chục giây trên sàn mô phỏng.`);
  }
  if (best && best.save > 0) out.push(`Dùng mã ${best.vc.code} tiết kiệm ${v(best.save)} → còn ${v(best.q.total)}.`);
  else {
    const near = VOUCHERS.filter((vc) => vc.minSubtotal > base.subtotal).sort((a, b) => a.minSubtotal - b.minSubtotal)[0];
    if (near) out.push(`Thêm ${v(near.minSubtotal - base.subtotal)} nữa là dùng được mã ${near.code} (${near.label.toLowerCase()}).`);
  }
  // Ngân sách
  if (req.budget?.monthly) {
    const orders = await deps.orders().catch(() => []);
    const st = budgetState(req.budget, spendingOf(orders, vnMonth(deps.now)), deps.now, { total: best?.save ? best.q.total : base.total, byCat: {} });
    out.push(st.level === "over" ? `⚠ Đặt giỏ này sẽ vượt ngân sách tháng ${v(-(st.remaining ?? 0))}.` : `Sau khi đặt, ngân sách tháng còn ${v(st.remaining ?? 0)} (${st.pct}% đã dùng).`);
  }
  // Món có lựa chọn rẻ hơn mà chất lượng tương đương
  const swaps: Pick[] = [];
  const swapActs: { label: string; action: ClientAction; tone: "quiet" }[] = [];
  for (const l of lines) {
    const head = keywords(l.p.name).slice(0, 2).join(" ");
    const alt = findProducts({ query: head, cats: [l.p.cat], max: Math.round(l.p.price * 0.8), exclude: new Set(lines.map((x) => x.p.id)) }, 10).find((x) => x.q >= qualityOf(l.p) - 0.02 && x.rel >= 2);
    if (!alt) continue;
    const pk = pickOf(alt.p, { profile: req.profile }, "", [`rẻ hơn ${v(l.p.price - alt.p.price)} so với “${l.p.name.slice(0, 28)}…”`]);
    swaps.push(pk);
    if (swapActs.length < 2 && !pk.missing.length)
      swapActs.push({
        label: `Đổi “${l.p.name.slice(0, 22).trimEnd()}…” sang món rẻ hơn (−${vndShort(l.p.price - alt.p.price)})`,
        action: { kind: "edit_cart", remove: [l.p.id], add: [{ product_id: alt.p.id, options: pk.options, quantity: l.quantity }], done: `Đã đổi “${l.p.name.slice(0, 40)}…” sang “${alt.p.name.slice(0, 40)}…” trong giỏ, rẻ hơn ${v((l.p.price - alt.p.price) * l.quantity)}.` },
        tone: "quiet",
      });
  }
  // "bỏ bớt món nào để vừa 1 triệu": bỏ ít món nhất để tiền hàng không quá mức đó.
  const pm = /\b(bot|vua|xuong|duoi|con|giam)\b/.test(t) ? parseMoney(t) : undefined;
  const target = pm ? (pm.approx ?? pm.max) : undefined;
  let trim: Block | undefined;
  if (target && base.subtotal > target && lines.length <= 12) {
    let bestKeep = -1;
    let bestSum = -1;
    for (let mask = 0; mask < 1 << lines.length; mask++) {
      let sum = 0;
      let n = 0;
      lines.forEach((l, i) => {
        if (mask & (1 << i)) {
          sum += l.p.price * l.quantity;
          n++;
        }
      });
      const keepN = bestKeep < 0 ? -1 : lines.filter((_, i) => bestKeep & (1 << i)).length;
      // Bỏ ít món nhất; cùng số món thì giữ tổng lớn nhất.
      if (sum <= target && (n > keepN || (n === keepN && sum > bestSum))) {
        bestSum = sum;
        bestKeep = mask;
      }
    }
    const drop = lines.filter((_, i) => !(bestKeep & (1 << i)));
    if (bestKeep >= 0 && drop.length && drop.length < lines.length) {
      out.push(`Để tiền hàng không quá ${v(target)}: bỏ ${drop.map((l) => `“${l.p.name.slice(0, 40).trimEnd()}…” (${v(l.p.price * l.quantity)})`).join(", ")} → còn ${lines.length - drop.length} món, ${v(bestSum)}.`);
      trim = { type: "actions", items: [{ label: `Bỏ ${drop.length} món này khỏi giỏ`, action: { kind: "edit_cart", remove: drop.map((l) => l.p.id), add: [], done: `Đã bỏ ${drop.length} món khỏi giỏ. Tiền hàng còn ${v(bestSum)}.` }, tone: "primary" }] };
    } else if (bestKeep < 0 || !drop.length) out.push(`Món rẻ nhất trong giỏ đã hơn ${v(target)}, bỏ bớt cũng không vừa – thử xem các món rẻ hơn bên dưới.`);
  }
  const actions: Block = {
    type: "actions",
    items: [...(best && best.save > 0 ? [{ label: `Dùng mã ${best.vc.code}`, action: { kind: "use_voucher" as const, code: best.vc.code }, tone: "primary" as const }] : []), { label: "Thanh toán", action: { kind: "go", href: "/thanh-toan" }, tone: "quiet" }],
  };
  if (has(RE.cheaper, t) && swaps.length) out.unshift(`${swaps.length} món trong giỏ có lựa chọn rẻ hơn mà đánh giá tương đương (bên dưới) – bấm “Đổi” là mình sửa giỏ luôn.`);
  blocks.push(text(out.join("\n")), ...(trim ? [trim] : []), actions);
  if (swaps.length) blocks.push({ type: "products", title: "Có lựa chọn rẻ hơn mà đánh giá tương đương", items: swaps.slice(0, 3) }, ...(swapActs.length ? [{ type: "actions" as const, items: swapActs }] : []));
  else if (has(RE.cheaper, t)) blocks.push(text("Các món trong giỏ đều đã là lựa chọn tốt trong tầm giá – Chợ Mẫu chưa có món cùng loại rẻ hơn mà đánh giá tương đương."));
  return { route: "luat:gio", blocks, memory: { shown: swaps.map((s) => s.product.id) } };
}

type CartEdit = { kind: "drop" | "swap"; index: number } | { kind: "add"; slot: Plan["slots"][number] };

async function doCompose(req: AssistantRequest, deps: Deps, t: string, meter: Meter, opts: { plan?: Plan; budget?: number; edit?: CartEdit } = {}): Promise<Out> {
  // Hỏi tiếp trên giỏ cũ ("500k", "bỏ ghế") thì người nhận lấy từ câu gốc ("quà cho mẹ").
  const recipient = parseRecipient(req.message) ?? (opts.plan && req.memory?.query ? parseRecipient(req.memory.query) : undefined);
  const who: Who = recipient ? recipientWho(recipient) : selfWho(req.profile, t);
  let budget = opts.budget ?? budgetOf(req.message);
  let source: ComposedCart["budget_source"] = budget ? "message" : "none";
  if (!budget && req.budget?.monthly) {
    const orders = await deps.orders().catch(() => []);
    const st = budgetState(req.budget, spendingOf(orders, vnMonth(deps.now)), deps.now);
    if ((st.remaining ?? 0) > 50_000) {
      budget = st.remaining;
      source = "monthly";
    }
  }
  const tpl = opts.plan ? undefined : templatePlan(req.message, recipient, req.profile?.gender);
  // "mèo nhà mình bị rụng lông": kể một vấn đề cụ thể thì mẫu giỏ chung chung không đúng ý → để model lập kế hoạch,
  // mẫu chỉ làm dự phòng khi không gọi được model.
  const problem = Boolean(tpl) && /\b(bi (rung|ngua|om|benh|dau|non|mun|kho|hoi|tieu chay|tao bon)|rung long|hay om|mat ngu|kho ngu|bieng an|luoi an|hoi chan|tao bon)\b/.test(t) && !has(RE.compose, t);
  // Mẫu viết riêng cho đúng vấn đề đó (đau lưng, mụn, muỗi) thì dùng luôn, không cần model.
  let plan = opts.plan ?? (problem && !/mỏi lưng|chăm sóc da|chống muỗi/u.test(tpl?.need ?? "") ? undefined : tpl);
  let route = "luat:soan_gio";
  // Mẫu cần biết giới tính người mặc (đồ đi đám cưới) mà câu và hồ sơ đều chưa nói → hỏi, không đoán.
  if (plan && !plan.slots.length) {
    const b = budget ? ` ${vndShort(budget)}` : "";
    return { route: "luat:soan_gio_hoi", blocks: [text(`${plan.need} cho nam hay nữ? Mình chọn áo, giày, phụ kiện cho hợp.`), suggest(`${plan.need} cho nam${b}`, `${plan.need} cho nữ${b}`)] };
  }
  if (!plan) {
    if (deps.llmReady && (await deps.allowLlm())) {
      const mp = await planWithModel(
        req.message,
        { budget, who: recipient ? `${recipient.relation}${recipient.age ? ` ${recipient.age} tuổi` : ""}` : req.profile ? profileSummary(req.profile) : undefined, available: (s) => slotAvailable(s, who) },
        meter,
      );
      if (mp) {
        plan = { need: mp.need, slots: mp.slots, source: "model", recipient: recipient?.relation };
        route = meter.cached ? "cache:soan_gio" : "model:soan_gio";
      }
    }
  }
  // Model chỉ ra được 0–1 món cho vấn đề đã kể thì dùng mẫu giỏ (nhiều món đúng chủ đề hơn).
  if (problem && tpl && (!plan || plan.slots.length < 2)) {
    plan = tpl;
    route = "luat:soan_gio";
  }
  if (!plan && !keywords(cleanQuery(req.message)).length) {
    return {
      route: "luat:soan_gio_hoi",
      blocks: [text("Bạn cần soạn giỏ cho việc gì, và định chi khoảng bao nhiêu? Ví dụ: đi cắm trại 2 người dưới 1,5 triệu, quà sinh nhật cho mẹ tầm 500k, đồ dùng phòng trọ mới 2 triệu."), suggest("Đi cắm trại 2 người dưới 1,5 triệu", "Quà cho mẹ tầm 500k", "Đồ phòng trọ mới 2 triệu", "Góc làm việc tại nhà 3 triệu")],
    };
  }
  if (!plan) {
    // Không lập được kế hoạch (model bận / lỗi): đưa vài món có tên gần với nhu cầu ("mụn" → sữa rửa mặt ngăn mụn).
    const rel = relatedProducts(req.message, 6, 2).filter((p) => !budget || p.price <= budget);
    if (rel.length)
      return {
        route: "luat:lien_quan",
        memory: { intent: "tim_hang", query: cleanQuery(req.message), shown: rel.map((p) => p.id), lines: [] },
        blocks: [text("Mình chưa soạn được cả giỏ lúc này. Đây là vài món trên Chợ Mẫu liên quan tới điều bạn kể:"), { type: "products", items: rel.map((p) => pickOf(p, who, req.message)) }, suggest("Rẻ hơn", "So sánh món 1 và 2")],
      };
    return doSearch(req, t, { reason: "Mình chưa hiểu rõ nhu cầu để soạn cả giỏ, đây là các món khớp nhất:" });
  }
  if (!budget) {
    return {
      route,
      memory: { intent: "soan_gio", plan, query: req.message.slice(0, 200) },
      blocks: [text(askBudgetText(plan, who)), suggest("Dưới 500k", "Khoảng 1 triệu", "Khoảng 2 triệu", "Không giới hạn, chọn loại tốt")],
    };
  }
  const skip = new Set(opts.plan ? (req.memory?.skip ?? []) : []);
  let note = "";
  // Sửa giỏ bằng lời: các món khác giữ nguyên (không tự đổi cả giỏ khi chỉ bỏ / đổi một món).
  const held = new Map<string, string>();
  const mm = req.memory;
  if (opts.edit && mm?.slots && mm.shown) mm.slots.forEach((name, k) => mm.shown?.[k] && held.set(name, mm.shown[k]));
  const pinned = (p: Plan, except?: string): Plan => ({ ...p, slots: p.slots.map((sl) => (sl.slot !== except && held.has(sl.slot.slice(0, 60)) ? { ...sl, ids: [held.get(sl.slot.slice(0, 60))!] } : sl)) });
  let except: string | undefined;
  if (opts.edit) {
    const e = opts.edit;
    if (e.kind === "add") {
      const slots = [...plan.slots.filter((x) => fold(x.slot) !== fold(e.slot.slot))];
      // Giỏ tối đa 7 vị trí: thêm món mới thì bỏ vị trí ít cần nhất (ưu tiên thấp nhất, nằm cuối).
      while (slots.length >= 7) {
        const worst = slots.reduce((wi, x, k) => (x.priority >= slots[wi].priority ? k : wi), 0);
        slots.splice(worst, 1);
      }
      plan = { ...plan, slots: [...slots, e.slot] };
    } else {
      const sl = plan.slots[e.index];
      const before = composeCart(plan, { budget, who, text: req.message, budgetSource: source, exclude: skip });
      const cur = before.items.find((it) => it.slot === sl.slot);
      if (e.kind === "drop") {
        plan = { ...plan, slots: plan.slots.filter((_, k) => k !== e.index) };
        note = cur ? `Đã bỏ “${sl.slot.toLowerCase()}” khỏi giỏ. ` : `Giỏ vốn chưa có “${sl.slot.toLowerCase()}”, mình bỏ hẳn khỏi kế hoạch. `;
      } else if (!cur) {
        return {
          route: "luat:soan_gio",
          memory: req.memory,
          blocks: [text(`Giỏ hiện chưa có “${sl.slot.toLowerCase()}” (${before.missing.find((m) => m.slot === sl.slot)?.reason.toLowerCase() ?? "chưa chọn được"}). Bạn muốn tăng ngân sách để thêm món này không?`), suggest(`Tăng lên ${vndShort(Math.round((budget * 1.5) / 50_000) * 50_000)}`)],
        };
      } else {
        skip.add(cur.product.id);
        except = sl.slot;
        note = `Đã đổi “${cur.product.name.slice(0, 40)}…”. `;
      }
    }
  }
  const cart = composeCart(held.size ? pinned(plan, except) : plan, { budget, who, text: req.message, budgetSource: source, exclude: skip });
  if (opts.edit?.kind === "add") {
    const name = opts.edit.slot.slot;
    const got = cart.items.find((it) => it.slot === name);
    const why = cart.missing.find((m) => m.slot === name)?.reason;
    note = got ? `Đã thêm “${got.product.name.slice(0, 40)}…” (${v(got.product.price)}) vào giỏ. ` : `Chưa thêm được “${name.toLowerCase()}”: ${(why ?? "chưa chọn được món phù hợp").replace(/^(?!Chợ)./u, (c) => c.toLowerCase())}. `;
  }
  if (opts.edit?.kind === "swap") {
    const sl = plan.slots[opts.edit.index];
    const now = cart.items.find((it) => it.slot === sl.slot);
    note = now ? `${note.replace(/\. $/, "")} sang “${now.product.name.slice(0, 40)}…” (${v(now.product.price)}). ` : `${note}Chợ Mẫu hết lựa chọn khác cho “${sl.slot.toLowerCase()}” trong ngân sách này. `;
  }
  const lead = note + (cart.items.length
    ? `Giỏ “${plan.need}”${cart.recipient ? ` (cho ${cart.recipient})` : ""}: ${cart.items.length} món, tổng ${v(cart.total)}${budget ? ` / ngân sách ${v(budget)}${source === "monthly" ? " (phần còn lại của ngân sách tháng)" : ""}` : ""}.`
    : cart.missing.every((m) => m.reason.startsWith("Chợ Mẫu chưa có"))
      ? `Chợ Mẫu chưa bán món phù hợp cho nhu cầu “${plan.need.toLowerCase()}”. Bạn thử gọi tên món cụ thể để mình tìm nhé.`
      : `Với ${v(budget)} mình chưa soạn được giỏ “${plan.need.toLowerCase()}” – các món cần thiết đều vượt ngân sách.`);
  const noneSold = !cart.items.length && cart.missing.every((m) => m.reason.startsWith("Chợ Mẫu chưa có"));
  return {
    route,
    memory: { intent: "soan_gio", plan, budget, query: (opts.plan && req.memory?.query ? req.memory.query : req.message).slice(0, 200), skip: skip.size ? [...skip].slice(-20) : undefined, shown: cart.items.map((i) => i.product.id), slots: cart.items.map((i) => i.slot.slice(0, 60)), lines: cart.items.map((i) => ({ product_id: i.product.id, options: i.options, quantity: i.quantity })) },
    blocks: noneSold
      ? [text(lead), suggest("Tai nghe bluetooth dưới 500k", "Soạn giỏ đi cắm trại dưới 1,5 triệu")]
      : [text(lead), { type: "cart", cart }, suggest(cart.items.length ? "Rẻ hơn nữa" : "", cart.items.length ? "Chọn loại tốt hơn" : "", budget ? `Tăng lên ${vndShort(Math.round((budget * 1.5) / 50_000) * 50_000)}` : "")],
  };
}

/** "Mình sẽ soạn giỏ … gồm: a, b, c (Chợ Mẫu chưa bán d). Bạn định chi khoảng bao nhiêu?" */
function askBudgetText(plan: Plan, who: Who): string {
  const ok = plan.slots.filter((s) => slotAvailable(s, who)).map((s) => s.slot.toLowerCase());
  const no = plan.slots.filter((s) => !slotAvailable(s, who)).map((s) => s.slot.toLowerCase());
  if (!ok.length) return `Chợ Mẫu chưa bán các món cho nhu cầu “${plan.need.toLowerCase()}” (${no.join(", ")}). Bạn thử nói cụ thể món cần tìm nhé.`;
  return `Mình sẽ soạn giỏ “${plan.need.toLowerCase()}” gồm ${ok.length} món: ${ok.join(", ")}${no.length ? ` (Chợ Mẫu chưa bán ${no.join(", ")})` : ""}. Bạn định chi khoảng bao nhiêu?`;
}

/** "áo thun hay áo sơ mi", "nồi cơm điện hoặc ấm siêu tốc" → hai vế đều là tên loại hàng; "loa hay bass mạnh" (hay = nghe hay) thì không. */
function altSides(q: string): [string, string, string] | undefined {
  const m = q.match(/^(\S.{0,30}?) (?:hay là|hay|hoặc là|hoặc|hoac) (\S.{0,30})$/u);
  return m && [m[1], m[2]].every((x) => keywords(x).length && namesType(x.trim().split(/\s+/))) ? [m[0], m[1], m[2]] : undefined;
}

function doSearch(req: AssistantRequest, t: string, opts: { reason?: string; f?: Partial<Find>; memoryBase?: Memory; corrected?: boolean } = {}): Out {
  // Gõ sai ("tai ngje bluetooth") mà không ra món khớp: thử sửa chữ rồi tìm lại, nói rõ là đã hiểu thành gì.
  if (!opts.corrected && !opts.reason) {
    const q0 = opts.f?.query ?? cleanQuery(req.message);
    const strong = q0 ? findProducts({ query: q0 }, 3).some((x) => x.rel >= 8) : true;
    const fixed = strong ? q0 : autocorrect(q0);
    if (fixed !== q0 && findProducts({ query: fixed }, 3).some((x) => x.rel >= 8)) {
      const r = doSearch(req, t, { ...opts, f: { ...opts.f, query: fixed }, corrected: true });
      const tb = r.blocks.find((b) => b.type === "text");
      if (tb && tb.type === "text") tb.text = `Mình hiểu là “${fixed}”. ${tb.text}`;
      return r;
    }
  }
  // "nên mua áo hay quần cho bé": hai loại hàng → tìm từng loại, mỗi loại vài món để bạn so.
  const alt = opts.reason ? undefined : altSides(opts.f?.query ?? cleanQuery(req.message));
  if (alt) {
    const rs = [alt[1], alt[2]].map((side) => doSearch(req, t, { ...opts, f: { ...opts.f, query: side.trim() }, corrected: true }));
    const lists = rs.map((r) => r.blocks.flatMap((b) => (b.type === "products" ? b.items : [])));
    const sides = [alt[1].trim(), alt[2].trim()];
    if (!lists.every((l) => l.length)) {
      const k = lists.findIndex((l) => l.length);
      const r1 = parseRecipient(req.message);
      const who0 = r1 ? ` cho ${r1.relation}${r1.age ? ` ${r1.age} tuổi` : ""}` : "";
      if (k < 0) return { route: "luat:tim_hang", miss: sides.every((x) => isTypeWord(x)) ? undefined : sides.join(" hay "), memory: { intent: "tim_hang", query: sides.join(" hay "), shown: [] }, blocks: [text(`Chợ Mẫu chưa có “${sides[0]}” hay “${sides[1]}”${who0}. Bạn thử tên khác, hoặc nói nhu cầu để mình soạn giỏ từ những món sàn đang có.`), suggest("Quà cho mẹ tầm 500k", "Tai nghe bluetooth dưới 500k")] };
      const r = rs[k];
      const tb = r.blocks.find((b) => b.type === "text");
      if (tb && tb.type === "text") tb.text = `Chợ Mẫu chưa có “${sides[1 - k]}”${who0}, chỉ có “${sides[k]}”. ${tb.text}`;
      return r;
    }
    const items = [...lists[0].slice(0, 3), ...lists[1].slice(0, 3)];
    const n0 = Math.min(3, lists[0].length);
    const ctx0 = rs[0].memory?.ctx;
    return {
        route: "luat:tim_hang",
        memory: { ...rs[0].memory, intent: "tim_hang", query: sides.join(" hay "), shown: items.map((i) => i.product.id) },
        blocks: [text(`Mình đưa cả hai loại${ctx0 ? ` ${ctx0}` : ""} để bạn so: món 1–${n0} là “${sides[0]}”, món ${n0 + 1}–${items.length} là “${sides[1]}”. Muốn biết món nào đáng tiền hơn thì bấm so sánh bên dưới.`), { type: "products", items }, suggest(`So sánh món 1 và ${n0 + 1}`, "Rẻ hơn")],
    };
  }
  const m = money(req.message);
  // Chỉ còn một chữ chung chung ("cái máy để làm mát khi đi nắng" → "máy"): đừng đưa 24 món "máy" bất kỳ – hỏi lại loại hàng
  // (có model thì model hiểu lại cả câu).
  const q1 = fold(opts.f?.query ?? cleanQuery(req.message)).trim();
  if (!opts.reason && !opts.f?.query && /^(may|do|cai|hang|thu|mon|bo|set|chiec|dung cu|thiet bi|vat dung|do dung)$/.test(q1) && req.message.trim().split(/\s+/).length >= 3)
    return {
      route: "luat:tim_hang",
      miss: q1,
      blocks: [text(`Bạn muốn tìm loại ${q1 === "may" ? "máy" : "đồ"} nào? Nói rõ tên loại hàng (vd “quạt cầm tay”, “máy xay sinh tố”, “bình giữ nhiệt”) để mình tìm đúng.`), suggest("Quạt cầm tay", "Máy xay sinh tố", "Bình giữ nhiệt")],
    };
  // "loa hay bass mạnh": "hay" ở đây là khen, không phải tên hàng.
  const q = (opts.f?.query ?? cleanQuery(req.message)).replace(/(?<![\p{L}])(hay|hoặc)(?![\p{L}])/gu, " ").replace(/\s+/g, " ").trim();
  // "áo cho mẹ", "giày tặng vợ": lọc theo người nhận (không dùng hồ sơ của chính người hỏi).
  const r0 = parseRecipient(req.message);
  const rcp = r0 && (r0.gender || r0.group) ? r0 : undefined;
  const self = selfWho(req.profile, t);
  const who: Who = rcp ? { ...recipientWho(rcp), ...(self.gender ? { gender: self.gender } : {}) } : self;
  const sort: Find["sort"] = has(/re nhat|gia thap nhat|re thoi/, t) ? "gia_thap" : has(/ban chay|pho bien|nhieu nguoi mua/, t) ? "ban_chay" : has(/danh gia cao|tot nhat|chat luong nhat/, t) ? "danh_gia" : has(/giam gia|khuyen mai|dang sale|\bsale\b|giam (sau|nhieu)/, t) ? "giam_gia" : "phu_hop";
  // "balo cho học sinh", "bàn phím cho dân văn phòng": phần người dùng bị bỏ khỏi câu tìm nhưng vẫn ưu tiên món ghi rõ.
  const aud = req.message.normalize("NFC").match(/(?<![\p{L}])(?:cho|dành cho)\s+(?:dân\s+)?(học sinh|sinh viên|văn phòng|game thủ|gamer|người già|người cao tuổi|gia đình|nhân viên văn phòng)(?![\p{L}])/iu)?.[1];
  const f: Find = { query: q, min: m.min, max: m.max, who, sort, ...(aud && !opts.f?.prefer ? { prefer: [fold(aud)] } : {}), ...opts.f };
  let found = q ? findProducts(f, 24) : [];
  if (aud && f.sort === "phu_hop") found = [...found.filter((x) => hasPhraseFold(x.p.name, aud)), ...found.filter((x) => !hasPhraseFold(x.p.name, aud))];
  // "áo", "giày nữ": món thời trang lên trước áo mưa balo, áo bọc nệm.
  const fc = fashionCatsFor(q);
  if (fc && f.sort === "phu_hop") found = [...found.filter((x) => fc.includes(x.p.cat)), ...found.filter((x) => !fc.includes(x.p.cat))];
  // "giày nữ size 37": chỉ giữ món shop có bán đúng size đó (nếu có món như vậy).
  const sizeAsked = fold(req.message).match(/\b(?:size\s*|sz\s*|co\s+|so\s+)(\d{2}(?:[.,]5)?|[1-6]?x{0,4}l|[1-6]?x{1,4}s|s|m|l)\b/)?.[1];
  const hasSize = (p: Product) => p.options.some((o) => /size|cỡ|kích|số/iu.test(o.name) && o.values.some((x) => fold(x.label).trim() === sizeAsked || fold(x.label).split(/[^a-z0-9]+/).includes(sizeAsked!)));
  const sizeKept = sizeAsked && found.some((x) => hasSize(x.p)) ? (found = found.filter((x) => hasSize(x.p)), true) : false;
  const ctx = [rcp ? `cho ${rcp.relation}${rcp.age ? ` ${rcp.age} tuổi` : ""}` : "", sizeAsked ? `size ${sizeAsked.toUpperCase()}` : ""].filter(Boolean).join(" ").slice(0, 60) || undefined;
  // Bé dưới 4 tuổi: bỏ đồ chơi có chi tiết nhỏ, nam châm, lắp ráp (dễ nuốt) – như khi soạn giỏ cho bé.
  const toddler = rcp?.age !== undefined && rcp.age < 4 && found.some((x) => x.p.cat === "do-choi");
  if (toddler) found = found.filter((x) => x.p.cat !== "do-choi" || !SMALL_PARTS.test(fold(x.p.name)));
  if (!found.length && who.profile) found = findProducts({ ...f, who: { gender: who.gender } }, 24);
  if (!found.length && (f.max || f.min) && !opts.reason) {
    const loose = findProducts({ ...f, min: undefined, max: undefined, who: { gender: who.gender } }, 24);
    if (loose.length) {
      const cheapest = loose.reduce((a, b) => (a.p.price < b.p.price ? a : b));
      return {
        route: "luat:tim_hang",
        memory: { intent: "tim_hang", query: q, shown: [cheapest.p.id] },
        blocks: [text(`Chưa có “${q}” trong khoảng giá này. Rẻ nhất Chợ Mẫu đang bán là ${v(cheapest.p.price)}:`), { type: "products", items: [pickOf(cheapest.p, who, req.message)] }],
      };
    }
  }
  // "áo khoác nữ mùa đông" không có → đưa các món cùng loại ("áo khoác") đang bán, nói rõ là chưa khớp đủ.
  // Bỏ dần chữ cuối (tối đa 2 chữ, giữ ≥ 2 chữ): "tai nghe người già" → "tai nghe"; "máy lọc không khí phòng ngủ"
  // dừng ở "máy lọc không khí", không lùi về "máy lọc" (ra máy lọc nước).
  const qw = q.split(/\s+/);
  let head = "";
  let near: Scored[] = [];
  for (let n = qw.length - 1; !found.length && n >= Math.max(2, qw.length - 2) && !near.length; n--) {
    head = qw.slice(0, n).join(" ");
    near = findProducts({ ...f, query: head, min: undefined, max: undefined }, 12).filter((x) => x.rel >= 8);
  }
  // "bếp từ tiết kiệm điện", "nồi cơm chính hãng": bỏ đặc tính ở cuối rồi tìm lại loại hàng.
  if (!found.length && !near.length) {
    const bare = q.replace(/(?<![\p{L}])(loại nào|loai nao|tiết kiệm (điện|nước|pin)|tiet kiem (dien|nuoc|pin)|chính hãng|chinh hang|giá rẻ|gia re|bền|ben|tốt nhất|tot nhat|tốt|tot|xịn|xin|cao cấp|cao cap|bass (mạnh|manh|to|hay|sâu|sau)|bass|âm thanh (hay|to|lớn)|am thanh (hay|to|lon)|pin (trâu|trau|lâu|lau|khỏe|khoe)|nghe hay)(?![\p{L}])/giu, " ").replace(/\s+/g, " ").trim();
    if (bare && bare !== q && keywords(bare).length) {
      head = bare;
      near = findProducts({ ...f, query: bare, min: undefined, max: undefined }, 12).filter((x) => x.rel >= 8);
    }
  }
  // Hai chữ mà chữ sau chỉ là chất liệu / màu / cỡ ("nồi inox", "ghế gỗ", "áo đen") → đưa các món cùng loại đang bán.
  const attr2 = qw.length === 2 && /^(inox|go|nhua|thep|nhom|su|gom|thuy tinh|da|vai|cotton|len|mini|nho|lon|to|den|trang|do|xanh|vang|hong|tim|xam|nau|kem|bac)$/.test(fold(qw[1]));
  const sameKind = () => findProducts({ ...f, query: qw[0], min: undefined, max: undefined }, 12).filter((x) => x.rel >= 8 && phraseWordIndex(fold(x.p.name), fold(qw[0])) === 0);
  if (!found.length && attr2) {
    head = qw[0];
    near = sameKind();
  }
  if (!found.length && (keywords(q).length >= 3 || (attr2 && near.length))) {
    if (near.length)
      return {
        route: "luat:tim_hang",
        memory: { intent: "tim_hang", query: head, shown: near.slice(0, 6).map((x) => x.p.id) },
        blocks: [text(`Chợ Mẫu chưa có món khớp đủ “${q}”. Đây là các món “${head}” đang bán:`), { type: "products", items: near.slice(0, 6).map((x) => pickOf(x.p, who, req.message)) }, suggest("Rẻ hơn", "So sánh món 1 và 2")],
      };
  }
  if (!found.length) {
    // Quần áo / giày cho bé mà sàn chỉ có cỡ người lớn: nói rõ lý do.
    if (q && rcp?.group === "tre_em" && /^(ao|quan|giay|dep|vay|dam|tat|vo|mu|non)\b/.test(fold(q)) && findProducts({ query: q }, 3).length)
      return { route: "luat:tim_hang", memory: { intent: "tim_hang", query: q, shown: [] }, blocks: [text(`Chợ Mẫu chưa có “${q}” dành cho bé – các món đang bán đều là cỡ người lớn.`), suggest("Soạn giỏ quà cho bé tầm 500k", "Đồ chơi cho bé")] };
    return {
      route: "luat:tim_hang",
      miss: unsure(q),
      blocks: [text(q ? `Chợ Mẫu chưa có món nào khớp “${q}”${ctx && rcp ? ` ${ctx}` : ""}. Bạn thử gọi tên khác (vd “tai nghe”, “nồi cơm điện”), hoặc nói nhu cầu để mình soạn giỏ.` : "Bạn muốn tìm món gì?"), suggest("Tai nghe bluetooth dưới 500k", "Nồi cơm điện", "Quà cho mẹ tầm 500k")],
    };
  }
  // Khớp đúng quá ít ("kem chống nắng da dầu" chỉ 1 món) → thêm vài món cùng loại (theo 2–3 từ đầu) để có cái mà chọn.
  const kwq = keywords(q);
  let widened = false;
  if (found.length < 3 && kwq.length >= 3) {
    const ids = new Set(found.map((x) => x.p.id));
    const cats = new Set(found.map((x) => x.p.cat));
    const more = findProducts({ ...f, query: kwq.slice(0, kwq.length >= 4 ? 3 : 2).join(" ") }, 12).filter((x) => !ids.has(x.p.id) && x.rel >= 10 && (!cats.size || cats.has(x.p.cat)));
    if (more.length) {
      found = [...found, ...more];
      widened = true;
    }
  }
  const partial = !found.some((x) => x.rel >= 8) && kwq.join(" ").split(" ").length >= 2;
  // Gần đúng thì chỉ giữ món có tên loại hàng ở đầu tên ("nước hoa nam" không ra "viên giặt hương nước hoa").
  if (partial) {
    // Tên loại = 2 chữ đầu ("nước hoa", "áo khoác"), trừ khi chữ thứ hai chỉ là đối tượng ("áo nữ").
    const ws0 = kwq.join(" ").split(" ");
    const w0 = ws0.length >= 2 && !/^(nam|nu|tre|em|be|nguoi|gia|cho)$/.test(ws0[1]) ? ws0.slice(0, 2).join(" ") : ws0[0];
    found = found.filter((x) => {
      const at = phraseWordIndex(fold(x.p.name), w0);
      return at >= 0 && at <= 2;
    });
    const kind = !found.length && attr2 && !opts.reason && !opts.f?.exclude ? sameKind() : [];
    if (kind.length)
      return {
        route: "luat:tim_hang",
        memory: { intent: "tim_hang", query: qw[0], shown: kind.slice(0, 6).map((x) => x.p.id) },
        blocks: [text(`Chợ Mẫu chưa có món khớp đủ “${q}”. Đây là các món “${qw[0]}” đang bán:`), { type: "products", items: kind.slice(0, 6).map((x) => pickOf(x.p, who, req.message)) }, suggest("Rẻ hơn", "So sánh món 1 và 2")],
      };
    if (!found.length)
      return opts.reason || opts.f?.exclude
        ? { route: "luat:tim_hang", blocks: [] }
        : {
            route: "luat:tim_hang",
            miss: unsure(q),
            memory: { intent: "tim_hang", query: q, shown: [] },
            blocks: [text(`Chợ Mẫu chưa bán “${q}”. Bạn thử gọi tên khác, hoặc nói nhu cầu để mình soạn giỏ từ những món sàn đang có.`), suggest("Tai nghe bluetooth dưới 500k", "Quà cho mẹ tầm 500k")],
          };
  }
  // Chỉ toàn đồ đi kèm ("xe đạp" → bơm xe đạp, mũ bảo hiểm xe đạp): nói rõ sàn chưa bán chính món đó.
  const fq = fold(q);
  const onlyExtras = !opts.f?.query && kwq.length <= 3 && found.some((x) => accessoryOf(fold(x.p.name), fq)) && found.every((x) => accessoryOf(fold(x.p.name), fq) || (!partial && x.rel < 8));
  // Mua cho bé: có món ghi rõ dành cho bé thì chỉ đưa các món đó ("sữa cho bé" không ra sữa rửa mặt).
  let forKid = false;
  if (!onlyExtras && parseRecipient(req.message)?.group === "tre_em" && !found.every((x) => ["do-choi", "me-be"].includes(x.p.cat))) {
    // So đúng dấu trên tên món ("cổ bẻ" không phải "bé").
    const kid = found.filter((x) => /(?<![\p{L}])(bé|em bé|trẻ em|trẻ sơ sinh|sơ sinh|baby|kid|kids|mầm non|thiếu nhi)(?![\p{L}])/iu.test(x.p.name.normalize("NFC")));
    if (kid.length && kid.length < found.length) {
      found = kid;
      forKid = true;
    }
    // Quần áo / giày chỉ có cỡ người lớn thì nói thật, không đưa áo người lớn cho bé.
    if (!kid.length && found.filter((x) => ["thoi-trang", "giay-dep"].includes(x.p.cat)).length > found.length / 2)
      return {
        route: "luat:tim_hang",
        memory: { intent: "tim_hang", query: q, shown: [] },
        blocks: [text(`Chợ Mẫu chưa có “${q}” dành cho bé – các món đang bán đều là cỡ người lớn.`), suggest("Soạn giỏ quà cho bé tầm 500k", "Đồ chơi cho bé")],
      };
  }
  // Lượt tiếp ("rẻ hơn", "loại khác") mà chỉ còn món gần giống: không đưa đồ dùng kèm (bộ vệ sinh tai nghe khi hỏi tai nghe rẻ hơn).
  if (opts.reason && !found.some((x) => x.rel >= 8)) {
    found = found.filter((x) => !accessoryOf(fold(x.p.name), fold(q)));
    if (!found.length) return { route: "luat:tim_hang", blocks: [] };
  }
  const items = found.slice(0, 6).map((x) => pickOf(x.p, who, req.message));
  const range = `${f.max ? ` dưới ${vndShort(f.max + (f.max % 1000 === 999 ? 1 : 0))}` : f.min ? ` trên ${vndShort(f.min)}` : ""}${forKid ? " dành cho bé" : ""}`;
  const weak = !found.some((x) => x.rel >= 8);
  const lead = (weak && opts.reason && opts.f?.query ? `Không còn “${q}” nào${range}, đây là các món gần giống nhất:` : opts.reason) ?? `${onlyExtras ? `Chợ Mẫu chưa bán “${q}”, chỉ có các món dùng kèm` : partial ? `Chưa có món khớp đủ “${q}”, đây là các món gần nhất` : widened ? `Món khớp đúng “${q}” còn ít, mình thêm vài món cùng loại` : `${found.length > 6 ? `Có ${found.length} món` : `${found.length} món`} khớp “${q}”`}${range}${rcp && !opts.reason ? ` cho ${rcp.relation}${rcp.age ? ` ${rcp.age} tuổi` : ""}` : ""}${who.profile?.gender && !who.gender ? " (đã lọc theo hồ sơ của bạn)" : ""}${sizeKept ? `, có size ${sizeAsked!.toUpperCase()}` : ""}${toddler ? " (đã bỏ đồ chơi có chi tiết nhỏ, nam châm – không hợp bé dưới 4 tuổi)" : ""}. Đây là ${items.length} món đáng xem nhất (${sort === "giam_gia" ? "giảm nhiều nhất trước" : sort === "ban_chay" ? "bán chạy nhất trước" : sort === "danh_gia" ? "đánh giá cao nhất trước" : `đánh giá + bán chạy${sort === "gia_thap" ? ", giá thấp trước" : ""}`}):`;
  return {
    route: "luat:tim_hang",
    memory: { intent: "tim_hang", query: q, min: m.min ?? opts.f?.min, max: m.max ?? opts.f?.max, gender: who.gender === "unisex" ? undefined : who.gender, ...(ctx ? { ctx } : {}), shown: items.map((i) => i.product.id), lines: [], ...opts.memoryBase },
    blocks: [text(lead), { type: "products", items, more: `/?q=${encodeURIComponent(q)}` }, suggest("Rẻ hơn", "So sánh món 1 và 2", items.some((i) => i.missing.some((m) => /size|cỡ|kích/iu.test(m))) ? "Mình nên lấy size nào?" : "Loại khác")],
  };
}

/** Món nổi bật cho người dùng: hợp hồ sơ / giới tính / tuổi nói trong câu, mỗi danh mục một món. */
function recommend(req: AssistantRequest, t: string): Out {
  const mode = has(/giam|sale|deal|khuyen mai/, t) ? "deal" : has(/ban chay|hot|pho bien|mua nhieu/, t) ? "hot" : "best";
  const ageM = t.match(/(\d{1,2})\s*tuoi/);
  const age = ageM ? Number(ageM[1]) : undefined;
  const who: Who = { ...selfWho(req.profile, t), age: age === undefined ? undefined : age < 14 ? "tre_em" : age < 35 ? "thanh_nien" : age < 55 ? "trung_nien" : "lon_tuoi" };
  const m = money(req.message);
  // Không nói giá thì gợi ý món dễ mua (≤ 3 triệu), không đưa điện thoại 30 triệu lên đầu.
  const pool = findProducts({ who, min: m.min, max: m.max ?? 3_000_000 }, 2000).filter((x) => mode !== "deal" || discountOf(x.p) >= 10);
  // Biết giới tính thì ưu tiên món ghi rõ dành cho giới đó và các mục hay mua (thời trang, làm đẹp / đồng hồ, phụ kiện số).
  const g = who.gender ?? req.profile?.gender;
  const affine =
    g === "nu"
      ? ["thoi-trang", "lam-dep", "phu-kien-thoi-trang", "tui-xach", "giay-dep", "cham-soc-ca-nhan"]
      : g === "nam"
        ? ["thoi-trang", "giay-dep", "dong-ho", "phu-kien-so", "the-thao", "am-thanh", "gym"]
        : ["am-thanh", "phu-kien-so", "lam-dep", "gia-dung", "nha-bep", "thoi-trang", "giay-dep", "balo-tui"];
  const gWord = g === "nu" ? /(?<![\p{L}])(nữ|phụ nữ|bạn gái)(?![\p{L}])/iu : g === "nam" ? /(?<![\p{L}])(nam|đàn ông)(?![\p{L}])/iu : undefined;
  const boost = (x: Scored) => (gWord?.test(x.p.name) ? 1.6 : 1) * (affine.length ? (affine.includes(x.p.cat) ? 1.3 : 0.8) : 1);
  const key = (x: Scored) => boost(x) * (mode === "deal" ? discountOf(x.p) + x.q * 10 : mode === "hot" ? Math.log10(x.p.sold + 10) * 10 : x.q * Math.log10(x.p.sold + 10));
  // Mỗi danh mục một món, lấy trước ở các mục hợp người dùng, thiếu mới lấy mục khác.
  const seen = new Set<string>();
  const sorted = pool.sort((a, b) => key(b) - key(a));
  const one = (x: Scored) => (seen.has(x.p.cat) ? false : (seen.add(x.p.cat), true));
  const picks = [...sorted.filter((x) => affine.includes(x.p.cat)).filter(one), ...sorted.filter((x) => !affine.includes(x.p.cat)).filter(one)].slice(0, 6);
  if (!picks.length) return { route: "luat:goi_y", blocks: [text("Chợ Mẫu chưa có món nào hợp điều kiện này."), suggest("Tìm tai nghe bluetooth dưới 500k", "Soạn giỏ theo nhu cầu")] };
  const forYou = who.gender || who.age || req.profile?.gender ? " hợp với bạn" : "";
  const lead =
    mode === "deal"
      ? `Các món đang giảm nhiều nhất trên Chợ Mẫu${forYou} (mỗi danh mục một món):`
      : mode === "hot"
        ? `Các món bán chạy nhất Chợ Mẫu${forYou} (mỗi danh mục một món):`
        : `Vài món nổi bật${forYou} – đánh giá cao, bán chạy, mỗi danh mục một món. Nói thêm nhu cầu (vd “đi biển”, “quà cho mẹ”) để mình soạn đúng hơn:`;
  return {
    route: "luat:goi_y",
    memory: { intent: "goi_y", shown: picks.map((x) => x.p.id) },
    blocks: [text(lead), { type: "products", items: picks.map((x) => pickOf(x.p, who, req.message)) }, suggest(mode === "deal" ? "Món bán chạy nhất" : "Món đang giảm giá sâu", "So sánh món 1 và 2", "Soạn giỏ theo nhu cầu")],
  };
}

/** Danh mục mà câu tìm gọi tên (bỏ "đồ / đồ dùng" ở đầu): "đồ ăn vặt buổi phim" → an-vat. */
function categoryOf(q: string): (typeof CATEGORIES)[number] | undefined {
  const fq = fold(q).trim();
  if (!fq) return undefined;
  const cands = [fq, fq.replace(/^(do dung|dung cu|vat dung|do)\s+/, "")];
  for (const c of CATEGORIES)
    for (const part of fold(c.name).split(",").map((x) => x.trim()))
      if (part.includes(" ") && cands.some((x) => x === part || x.startsWith(`${part} `))) return c;
  return undefined;
}

/** Món nổi bật của một danh mục (đánh giá cao trước), nhớ lại để "rẻ hơn", "loại khác" hỏi tiếp được. */
function catBrowse(req: AssistantRequest, t: string, c: (typeof CATEGORIES)[number], opts: { max?: number; exclude?: Set<string>; sort?: Find["sort"] } = {}): Out {
  const m = money(req.message);
  // Hỏi tiếp trong cùng mục thì giữ trần giá và giới tính người dùng đã nói ("đồ nữ" → "rẻ hơn" vẫn là đồ nữ).
  const prev = req.memory?.intent === "danh_muc" && req.memory.cat === c.key ? req.memory : undefined;
  const userMax = m.max ?? prev?.max;
  const max = opts.max ?? userMax;
  const min = m.min;
  const self = selfWho(req.profile, t);
  const who: Who = { ...self, gender: self.gender ?? prev?.gender };
  const found = findProducts({ cats: [c.key], min, max, who, exclude: opts.exclude, sort: opts.sort ?? "danh_gia" }, 40).filter((x) => x.p.cat === c.key);
  if (!found.length)
    return { route: "luat:danh_muc", memory: req.memory, blocks: [text(opts.exclude || opts.max ? `Mục “${c.name}” không còn món nào ${opts.max ? "rẻ hơn" : "khác"} nữa${userMax ? ` trong tầm giá dưới ${vndShort(userMax)}` : ""}.` : `Mục “${c.name}” chưa có món nào${max ? ` dưới ${vndShort(max)}` : ""}.`), suggest(userMax ? "Bỏ giới hạn giá" : "", "So sánh món 1 và 2", "Soạn cả giỏ theo nhu cầu")] };
  const items = found.slice(0, 6).map((x) => pickOf(x.p, who, req.message));
  const lead = opts.max ? `Các món rẻ hơn trong mục “${c.name}”:` : opts.exclude ? `Thêm vài món trong mục “${c.name}”:` : `Mục “${c.name}” có ${found.length} món${max ? ` dưới ${vndShort(max)}` : ""}. Đây là ${items.length} món được đánh giá cao nhất:`;
  const ids = items.map((i) => i.product.id);
  return {
    route: "luat:danh_muc",
    // skip: mọi món đã đưa trong mục này, để "loại khác" nhiều lần không lặp lại.
    memory: { intent: "danh_muc", cat: c.key, max: userMax, gender: who.gender === "unisex" ? undefined : who.gender, shown: ids, skip: [...new Set([...(prev?.skip ?? []), ...ids])].slice(-20) },
    blocks: [text(lead), { type: "products", items, more: `/?dm=${c.key}` }, suggest("Rẻ hơn", "So sánh món 1 và 2", "Loại khác")],
  };
}

/** Hỏi tiếp ("rẻ hơn", "loại khác") mà hết món: nói rõ là đã xem hết, giữ nguyên danh sách cũ để "so sánh món 1 và 2" vẫn đúng. */
function orNoMore(s: Out, mem: Memory, what: string): Out {
  if (s.blocks.some((b) => b.type === "products")) return s;
  return {
    route: "luat:tim_hang",
    memory: mem,
    blocks: [text(`Chợ Mẫu không còn món “${mem.query}” nào ${what} ngoài các món mình vừa đưa${mem.max ? ` (trong tầm giá dưới ${vndShort(mem.max)})` : ""}.`), suggest("So sánh món 1 và 2", mem.max ? "Bỏ giới hạn giá" : "", "Soạn cả giỏ theo nhu cầu")],
  };
}

/** Vị trí trong kế hoạch giỏ mà người dùng nhắc tới ("ghế" → "Ghế xếp"). */
function slotIndexFor(plan: Plan, target: string): number {
  const tw = fold(target)
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !/^(khac|di|nhe|nha|ra|cai|mon|loai|giup|minh|nay|do|kia|the|nua|luon|voi|di|gio|trong|khoi)$/.test(w));
  if (!tw.length) return -1;
  let best = -1;
  let bestS = 0;
  plan.slots.forEach((sl, i) => {
    const hay = fold([sl.slot, ...sl.heads].join(" "));
    const sc = tw.filter((w) => new RegExp(`(^|[^a-z0-9])${w}([^a-z0-9]|$)`).test(hay)).length / tw.length;
    if (sc > bestS) {
      bestS = sc;
      best = i;
    }
  });
  return bestS >= 0.5 ? best : -1;
}

const COLOR = /^(?:mau |loai mau |mau sac )?(trang|den|do|xanh|xanh duong|xanh la|xanh navy|navy|hong|vang|xam|ghi|nau|be|kem|tim|cam|bac|vang dong)$/;

/**
 * Lọc tiếp danh sách vừa tìm: "size 37", "màu trắng", "cái nào chống ồn", "loại không dây".
 * Không phải lọc (gọi tên loại hàng mới) thì trả undefined để tìm như thường.
 */
function refine(req: AssistantRequest, t: string, mem: Memory): Out | undefined {
  const q = mem.query!;
  const rest = t
    .replace(/^(the |con |vay |the con )?(co )?(cai|loai|mon|chiec|hang|mau) (nao|gi) (co |la |thi )?/, "")
    .replace(/^co (mau|size|co|loai) /, "$1 ")
    .replace(/\b(thi sao|duoc khong|khong|ko|nhi|nhe|vay|the|a|di|giup minh|cho minh|xem)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!rest || rest.split(" ").length > 5) return undefined;
  // Kể số đo ("cao 1m70 nặng 65kg") là xin chọn size, không phải lọc.
  if (Object.keys(parseBody(req.message)).length) return undefined;
  const who = selfWho(req.profile, t);
  const pool = findProducts({ query: q, min: mem.min, max: mem.max, who: { ...who, gender: who.gender ?? mem.gender } }, 40).filter((x) => x.rel >= 8);
  if (!pool.length) return undefined;
  const show = (items: Scored[], lead: string, memQuery = q): Out => ({
    route: "luat:tim_hang",
    memory: { ...mem, query: memQuery, shown: items.slice(0, 6).map((x) => x.p.id) },
    blocks: [text(lead), { type: "products", items: items.slice(0, 6).map((x) => pickOf(x.p, who, req.message)) }, suggest("Rẻ hơn", "So sánh món 1 và 2", "Mua món 1")],
  });
  // Cỡ: chỉ món có đúng cỡ đó trong bảng phân loại.
  const size = rest.match(/^(?:size\s*|sz\s*|co\s+|so\s+)(\d{2}|\d?x{0,3}[sml])$/)?.[1];
  if (size) {
    const has = pool.filter((x) => x.p.options.some((o) => /size|cỡ|kích|số/iu.test(o.name) && o.values.some((v) => fold(v.label).split(/[^a-z0-9]+/).includes(size))));
    return has.length
      ? show(has, `Các món “${q}” có cỡ ${size.toUpperCase()}:`)
      : { route: "luat:tim_hang", memory: mem, blocks: [text(`Chưa có món “${q}” nào có cỡ ${size.toUpperCase()} trong bảng phân loại của shop.`), suggest("Loại khác", "Bỏ giới hạn giá")] };
  }
  // Màu: tên món hoặc bảng phân loại có màu đó.
  const color = rest.match(COLOR)?.[1];
  if (color) {
    // Lấy lại đúng chữ màu người dùng gõ (có dấu): "có màu trắng không" → "trắng".
    const words = req.message.normalize("NFC").split(/\s+/);
    const nw = color.split(" ").length;
    let shownColor = color;
    for (let i = 0; i + nw <= words.length; i++) {
      const w = words.slice(i, i + nw).join(" ").replace(/[^\p{L} ]/gu, "");
      if (fold(w) === color) { shownColor = w; break; }
    }
    const re = new RegExp(`(^|[^a-z0-9])${color}([^a-z0-9]|$)`);
    const has = pool.filter((x) => re.test(fold(x.p.name)) || x.p.options.some((o) => /màu/iu.test(o.name) && o.values.some((v) => re.test(fold(v.label)))));
    return has.length
      ? show(has, `Các món “${q}” có màu ${shownColor.replace(/^màu\s+/iu, "")}:`)
      : { route: "luat:tim_hang", memory: mem, blocks: [text(`Chưa có món “${q}” nào ghi rõ màu ${shownColor.replace(/^màu\s+/iu, "")}.`), suggest("Loại khác", "So sánh món 1 và 2")] };
  }
  // Đặc tính ("chống ồn", "không dây", "chống nước"): lọc trong các món cùng loại, không đi tìm loại hàng mới.
  const restWords = cleanQuery(req.message).split(/\s+/).filter(Boolean);
  const attr = restWords.join(" ");
  // "không dây", "không ồn" là đặc tính dù chữ sau ("dây") cũng là tên hàng.
  if (!restWords.length || (namesType(restWords) && !/^(không|khong)\s/iu.test(attr))) return undefined;
  const fa = fold(attr);
  // "không dây" mà tên ghi "có dây" thì loại; từ đồng nghĩa chỉ xét trên tên (thông số "Bluetooth: Không" không tính).
  const neg = fa.match(/^khong (.+)$/)?.[1];
  const hit = pool.filter((x) => {
    if (neg && hasPhraseFold(x.p.name, `co ${neg}`)) return false;
    const hay = `${x.p.name} ${x.p.specs.map(([a, b]) => `${a} ${b}`).join(" ")}`;
    return hasPhraseFold(hay, fa) || (SYN_ATTR[fa] ?? []).some((s2) => hasPhraseFold(x.p.name, s2));
  });
  if (hit.length) return show(hit, `Các món “${q}” có ghi “${attr}”:`, `${q} ${attr}`);
  // Không khớp gì: chỉ nói "chưa có" khi câu trông như một đặc tính; còn lại để các bước sau hiểu.
  if (!/^(chong|khong|co|pin|bao hanh|chinh hang|chat lieu|nho gon|gon|nhe|ben|xin|cao cap|bluetooth|wifi|sac nhanh|mini|loai|kieu|dang|form|vai|inox|go|nhua|da that|cotton|tiet kiem dien|im lang|em|mem)\b/.test(fa)) return undefined;
  return { route: "luat:tim_hang", memory: mem, blocks: [text(`Trong các món “${q}” trên Chợ Mẫu, chưa có món nào ghi rõ “${attr}”.`), suggest("Loại khác", "So sánh món 1 và 2")] };
}

/** Đặc tính hay được gọi bằng tên khác trong tên hàng. */
const SYN_ATTR: Record<string, string[]> = { "chong on": ["anc", "khu tieng on", "khu on"], "khong day": ["bluetooth", "wireless"], "chong nuoc": ["ipx4", "ipx5", "ipx6", "ipx7", "ip67", "ip68", "khang nuoc"] };

/**
 * Câu chỉ chỉnh giỏ vừa soạn ("tăng lên 1,5 triệu", "1 triệu 2 thôi", "rẻ hơn nữa", "chọn loại tốt hơn"):
 * bỏ tiền và lời chỉnh đi thì không còn gì. Còn chữ khác (tên hàng, người nhận, dịp) là yêu cầu mới.
 */
function adjustOnly(t: string): boolean {
  const rest = t
    .replace(new RegExp(RE.cheaper.source, "g"), " ")
    .replace(new RegExp(RE.better.source, "g"), " ")
    .replace(/\d+(?:[.,]\d+)*/g, " ")
    .replace(/\b(k|nghin|ngan|tr|trieu|cu|lit|xi|d|dong|vnd|ty|ruoi|mot|hai|bon|tu|sau|bay|chin|muoi|tram)\b/g, " ")
    .replace(/\b(tang|giam|nang|ha|len|xuong|con|thoi|duoi|tren|tam|khoang|tro xuong|tro lai|do lai|toi da|ngan sach|budget|gio( hang)?|ca gio|nay|doi|thanh|sang|muc|nua|them|bot|it|nhieu|loai|cai|mon|chon|khong gioi han|thoai mai|bao nhieu cung duoc|gia|tien|chi|co|thi|di|nhe|nha|a|oi|vay|the|duoc|khong|ko|minh|lai|voi|giup|thu|xem|nhi|ok|oke|vang)\b/g, " ")
    .replace(/[^a-z]+/g, " ")
    .trim();
  return !rest;
}

/** Câu hỏi tiếp gọi tên một loại hàng khác danh sách đang xem ("tai nghe rẻ hơn 500k" khi đang xem áo thun): là tìm mới, không lọc lại. */
function namesOtherType(msg: string, query?: string): boolean {
  const kw = keywords(cleanQuery(msg));
  if (!kw.length || !namesType(kw)) return false;
  const q = new Set(keywords(query ?? ""));
  return !kw.some((w) => q.has(w));
}

const ORD: Record<string, number> = { mot: 1, "dau tien": 1, dau: 1, hai: 2, ba: 3, bon: 4, tu: 4, nam: 5, sau: 6, bay: 7, tam: 8 };
const ORD_RE = /(?<![\p{L}\p{N}])(?:cái|món|số|loại|chiếc|sản phẩm|con|cai|mon|so|loai|chiec|san pham)\s*(?:thứ\s*|thu\s*)?(\d{1,2}|một|hai|ba|bốn|tư|năm|sáu|bảy|tám|đầu tiên|đầu|cuối cùng|cuối|mot|bon|tu|sau|bay|tam|dau tien|dau|cuoi cung|cuoi)(?![\p{L}\p{N}])/iu;
const PRONOUN_RE = /(?<![\p{L}])(nó|món này|cái này|món đó|cái đó|món ấy|cái ấy|sản phẩm này|sản phẩm đó|no|mon nay|cai nay|mon do|cai do|san pham nay|san pham do)(?![\p{L}])/iu;
/** Câu hỏi về món (không phải lệnh mua / sửa giỏ / so sánh / mở trang). */
const asksAbout = (t: string) =>
  !/^(mua|dat|chot|them|bo|xoa|doi|thay|lay|mo|xem chi tiet|xem trang)\b|so sanh|\b(vao|vo) gio\b/.test(t) &&
  // "sao không có kính râm" hỏi về giỏ (thiếu món), không phải về một món.
  !/^(sao|tai sao|vi sao|sao lai) (khong|chua|ko) (co|them|chon)\b|^(khong|chua|ko) co\b/.test(t) &&
  (has(RE.qa, t) || has(RE.worth, t) || /\bco\b.{1,40}\b(khong|ko|chua)\W*$|\b(thi sao|ra sao|the nao|sao|ok khong|on khong|uy tin|chinh hang|that khong|gia that|giam gia|mau|size|co so|ship|giao)\b/.test(t)) &&
  !/\b(cai|mon|loai) nao\b/.test(t);

/**
 * Câu hỏi tiếp trỏ vào một món vừa đưa ra: "món 1 bảo hành bao lâu", "cái thứ 2 thì sao", "nó có chống nước không",
 * "cái mũ có màu khác không" (món trong giỏ vừa soạn). Trả lại câu hỏi như đang đứng ở trang món đó.
 */
function withReferent(req: AssistantRequest, t: string): AssistantRequest | undefined {
  const mem = req.memory;
  const ids = mem?.shown ?? [];
  if (!ids.length || !asksAbout(t)) return undefined;
  const msg = req.message.normalize("NFC");
  let p: Product | undefined;
  let rest = msg;
  const om = msg.match(ORD_RE);
  if (om) {
    const w = fold(om[1]);
    // "món nam" (đồ nam) không phải "món năm".
    if (w === "nam" && !/năm/iu.test(om[1])) return undefined;
    const k = /\d/.test(w) ? Number(w) : w.startsWith("cuoi") ? ids.length : ORD[w];
    p = k ? productById(ids[k - 1] ?? "") : undefined;
    if (!p) return undefined;
    rest = msg.replace(ORD_RE, " ");
  } else if (PRONOUN_RE.test(msg) && (ids.length === 1 || mem?.intent === "hoi_mon" || mem?.intent === "size")) {
    p = productById(ids[0]);
    rest = msg.replace(PRONOUN_RE, " món này ");
  } else if (mem?.intent === "soan_gio" && mem.slots?.length) {
    // Gọi tên một vị trí trong giỏ vừa soạn ("cái mũ", "kem chống nắng", "dép").
    const k = mem.slots.findIndex((name) => {
      const alts = name.split("/").map((x) => fold(x).trim()).filter(Boolean);
      const heads = [...alts, alts[0]?.split(" ")[0] ?? ""].filter((x) => x.length >= 2 && !/^(do|bo|mon|cai)$/.test(x));
      return heads.some((h) => new RegExp(`(^|[^a-z0-9])${h}([^a-z0-9]|$)`).test(t));
    });
    if (k >= 0) p = productById(ids[k] ?? "");
  }
  if (!p || (req.context.page === "product" && req.context.product_id === p.id)) return undefined;
  rest = rest.replace(/\s+/g, " ").trim();
  // "cái thứ 2 thì sao", "món 1 sao" → đánh giá nhanh món đó.
  if (!rest || /^(thì |thi )?(sao|thế nào|the nao|ra sao|ok không|ok khong|ổn không|on khong|được không|duoc khong)\s*\??$/iu.test(rest)) rest = "món này có đáng mua không";
  return { ...req, message: rest, context: { ...req.context, page: "product", product_id: p.id } };
}

/** "vậy còn loa thì sao", "thế còn bố thì sao": đổi đối tượng của câu trước, giữ ràng buộc cũ (giá, người nhận). */
function swapSubject(req: AssistantRequest, t: string): AssistantRequest | undefined {
  const mem = req.memory;
  if (!mem?.intent) return undefined;
  const m = t.match(/^(?:vay |the |the thi |vay thi |con )*con (.+?)(?: thi sao| thi the nao| thi| nua| sao)\s*\??$/) ?? t.match(/^(?:vay |the )(.+?) thi sao\s*\??$/);
  const x = m?.[1]?.trim();
  if (!x || x.split(" ").length > 5 || /^(hang|khong|gi|bao nhieu)\b/.test(x)) return undefined;
  const raw = req.message.normalize("NFC").replace(/^\s*(vậy|thế|vay|the)?\s*(thì|thi)?\s*(còn|con)\s+/iu, "").replace(/\s+(thì sao|thì thế nào|thì|nữa|sao|thi sao|thi the nao|thi|nua)\s*\??\s*$/iu, "").trim();
  if (!raw) return undefined;
  // "thế còn cho 2 người thì sao": đổi số người của giỏ vừa soạn, không phải tên hàng ("cho" không dấu không phải "chó").
  if (/^(cho\s+)?\d{1,2}\s*(người|nguoi|người lớn|nguoi lon|bé|be|đứa|dua)(?![\p{L}])/iu.test(raw))
    return mem.intent === "soan_gio" ? { ...req, message: /^cho\s/iu.test(raw) ? raw : `cho ${raw}` } : undefined;
  const rcp = parseRecipient(`cho ${raw}`);
  if (rcp && (rcp.group || rcp.gender) && !namesType(keywords(raw)) && !findProducts({ query: raw }, 3).some((h) => h.rel >= 10)) {
    if (mem.intent === "soan_gio" && (mem.plan as Plan | undefined)?.recipient) return { ...req, message: `cho ${raw}` };
    if (mem.intent === "tim_hang" && mem.query) return { ...req, message: `${mem.query} cho ${raw}`, memory: undefined };
    return undefined;
  }
  const isType = namesType(keywords(raw)) || isTypeWord(raw) || findProducts({ query: raw }, 3).some((h) => h.rel >= 10);
  if (isType && (mem.intent === "tim_hang" || mem.intent === "danh_muc")) {
    const price = mem.max ? ` dưới ${vndShort(mem.max + 1)}` : mem.min ? ` trên ${vndShort(mem.min)}` : "";
    return { ...req, message: `tìm ${raw}${price}`, memory: undefined };
  }
  if (isType && mem.intent === "soan_gio") return { ...req, message: `sao không có ${raw}` };
  return undefined;
}

function followUp(req: AssistantRequest, deps: Deps, t: string, meter: Meter): Promise<Out> | Out | undefined {
  const mem = req.memory;
  if (!mem?.intent) return undefined;
  const short = req.message.length <= 60;
  // "xem chi tiết món 2", "mở món 1" → mở trang món đó.
  const open = t.match(/^(?:xem |mo )?(?:chi tiet|thong tin|trang|xem|mo)\s+(?:cua\s+)?(?:mon|cai|so|san pham)\s*(?:thu\s*)?(\d|mot|hai|ba|bon|nam|sau)\b/)?.[1];
  if (open && mem.shown?.length) {
    const k = /\d/.test(open) ? Number(open) : ({ mot: 1, hai: 2, ba: 3, bon: 4, nam: 5, sau: 6 } as Record<string, number>)[open];
    const p = k ? productById(mem.shown[k - 1] ?? "") : undefined;
    if (p) return { route: "hanh_dong:mo_trang", memory: mem, blocks: [{ type: "do", action: { kind: "go", href: `/sp/${p.id}` }, done: `Đã mở “${p.name.slice(0, 60)}${p.name.length > 60 ? "…" : ""}”.` }, suggest("Món này có đáng mua không?", "Mình nên lấy size nào?", "Thêm món này vào giỏ")] };
  }
  // "cái thứ 2 có tốt không", "món 1 có đáng mua không" → đánh giá nhanh đúng món trong danh sách vừa đưa.
  const nth = t.match(/\b(?:cai|mon|so|loai|chiec)\s*(?:thu\s*)?(\d|mot|hai|ba|bon|tu|nam|sau|dau tien)\b/)?.[1];
  if (nth && mem.shown?.length && (has(RE.worth, t) || /\b(tot|ben|on|xin) (khong|ko)\b/.test(t))) {
    const k = /\d/.test(nth) ? Number(nth) : ({ mot: 1, "dau tien": 1, hai: 2, ba: 3, bon: 4, tu: 4, nam: 5, sau: 6 } as Record<string, number>)[nth];
    const p = k ? productById(mem.shown[k - 1] ?? "") : undefined;
    if (p) return { ...evaluate(p), memory: mem };
  }
  if (mem.intent === "soan_gio" && mem.plan) {
    const plan = mem.plan as Plan;
    const b = budgetOf(req.message);
    // Chỉ đổi ngân sách / độ sang của giỏ vừa soạn khi câu không nêu nhu cầu mới: "quà cho em gái dưới 1 triệu",
    // "soạn giỏ cắm trại 2 triệu", "tìm tai nghe rẻ hơn 500k" là yêu cầu mới, để các bước sau hiểu.
    const bare = short && adjustOnly(t);
    if (b && bare) return doCompose(req, deps, t, meter, { plan, budget: b });
    if (bare && has(RE.cheaper, t) && mem.budget) return doCompose(req, deps, t, meter, { plan, budget: Math.round((mem.budget * 0.7) / 10_000) * 10_000 });
    if (bare && has(RE.better, t) && mem.budget) return doCompose(req, deps, t, meter, { plan, budget: Math.round((mem.budget * 1.5) / 10_000) * 10_000 });
    if (bare && has(/khong gioi han|loai tot(?! hon)|thoai mai|bao nhieu cung duoc/, t)) return doCompose(req, deps, t, meter, { plan, budget: 50_000_000 });

    // Hỏi về chính giỏ vừa soạn: tổng tiền, vì sao thiếu một món, đi mấy người.
    const lines = (mem.lines ?? []).map((l) => ({ p: productById(l.product_id), q: l.quantity })).filter((x): x is { p: Product; q: number } => Boolean(x.p));
    if (short && lines.length && /\b(tong|het|ca gio|tat ca)\b.*\b(bao nhieu|nhieu tien|may tien)\b|^bao nhieu tien\b|\bhet bao nhieu\b/.test(t)) {
      const total = lines.reduce((sum, x) => sum + x.p.price * x.q, 0);
      return { route: "luat:soan_gio", memory: mem, blocks: [text(`Giỏ “${plan.need}” ${lines.length} món, tổng ${v(total)}${mem.budget ? ` / ngân sách ${v(mem.budget)} (còn ${v(Math.max(0, mem.budget - total))})` : ""}. Phí giao và mã giảm tính ở phiếu đặt hàng.`), suggest("Đặt luôn giỏ này", "Rẻ hơn nữa")] };
    }
    const miss = t.match(/^(?:sao|tai sao|sao lai|vi sao)\s+(?:khong|chua|ko)\s+(?:co|them|chon)\s+(.+?)(?:\s+(?:vay|the|a|nhi|ha))?\s*\??$/)?.[1] ?? t.match(/^(?:khong|chua|ko)\s+co\s+(.+?)\s+(?:a|ha|sao|vay)\s*\??$/)?.[1];
    if (short && miss && keywords(miss).length) {
      const said = req.message.normalize("NFC").replace(/^.*?(?:có|co|thêm|them|chọn|chon)\s+/iu, "").replace(/\s+(vậy|thế|à|nhỉ|hả|vay|the|a|nhi|ha)?\s*\??\s*$/iu, "").trim() || miss;
      const at = (mem.slots ?? []).findIndex((name) => fold(name).split("/").some((alt) => alt.trim() && (hasPhraseFold(miss, alt.trim()) || hasPhraseFold(alt, miss))));
      if (at >= 0) {
        const inSlot = productById(mem.shown?.[at] ?? "");
        return { route: "luat:soan_gio", memory: mem, blocks: [text(`Giỏ có “${mem.slots![at].toLowerCase()}” rồi${inSlot ? `: “${inSlot.name.slice(0, 50)}${inSlot.name.length > 50 ? "…" : ""}” (${v(inSlot.price)})` : ""}.`), suggest(`Đổi ${said} khác`, "Đặt luôn giỏ này")] };
      }
      const left = mem.budget ? mem.budget - lines.reduce((sum, x) => sum + x.p.price * x.q, 0) : undefined;
      return { route: "luat:soan_gio", memory: mem, blocks: [text(`Giỏ vừa soạn chưa có “${said}”: ${left !== undefined && left < 150_000 ? `ngân sách chỉ còn ${v(Math.max(0, left))}, mình ưu tiên các món cần hơn` : "mình chưa xếp món này vào nhu cầu bạn nói"}. Muốn có thì nói “thêm ${said}”${mem.budget ? `, hoặc tăng ngân sách` : ""}.`), suggest(`Thêm ${said}`, ...(mem.budget ? [`Tăng lên ${vndShort(Math.round((mem.budget * 1.5) / 10_000) * 10_000)}`] : []))] };
    }
    const people = t.match(/^(?:cho |di |gom |danh cho )?(\d{1,2}|hai|ba|bon|nam|sau) (nguoi|nguoi lon|ban|dua)\b/)?.[1];
    if (short && people && lines.length) {
      const n = /\d/.test(people) ? Number(people) : ({ hai: 2, ba: 3, bon: 4, nam: 5, sau: 6 } as Record<string, number>)[people];
      const total = lines.reduce((sum, x) => sum + x.p.price * x.q, 0);
      return { route: "luat:soan_gio", memory: mem, blocks: [text(`Giỏ soạn theo từng món cho 1 người. Đi ${n} người thì món dùng riêng (mũ, dép, kem chống nắng…) tăng số lượng trong phiếu đặt hàng; nhân ${n} cả giỏ khoảng ${v(total * n)}.`), suggest("Đặt luôn giỏ này", ...(mem.budget ? [`Tăng lên ${vndShort(Math.round((mem.budget * n) / 10_000) * 10_000)}`] : []))] };
    }
    // Giỏ quà: kể thêm sở thích người nhận ("mẹ thích nấu ăn") → soạn lại theo sở thích, giữ ngân sách.
    if (short && plan.recipient && mem.query && /\b(thich|me|ghien|hay|dam me|so thich)\b/.test(t) && /\bthich|ghien|hay (nau|doc|di|choi|tap|uong|lam)|dam me|so thich\b/.test(t)) {
      return doCompose({ ...req, message: `${mem.query} ${req.message}`, memory: undefined }, deps, t, meter, { budget: budgetOf(req.message) ?? mem.budget });
    }

    // Sửa giỏ vừa soạn bằng lời: "bỏ ghế", "đổi lều khác", "thêm đèn pin".
    // Gõ có dấu thì xét đúng dấu: "bộ nồi" không phải "bỏ nồi", "đôi giày" không phải "đổi giày".
    const raw = req.message.trim().toLowerCase().normalize("NFC");
    const accented = fold(raw) !== raw;
    const verbOk = !accented || /^(bỏ|xóa|xoá|bớt|không cần|không lấy|loại|đổi|thay|thêm|bổ sung|cho thêm|lấy thêm|mua thêm)(?![\p{L}])/u.test(raw);
    if (mem.budget && short && verbOk) {
      const drop = t.match(/^(?:bo|xoa|bot|khong can|khong lay|loai)\s+(?:mon |cai )?(.+)$/);
      const swap = t.match(/^(?:doi|thay)\s+(?:mon |cai )?(.+?)(?:\s+(?:khac|loai khac|cai khac|mon khac))?(?:\s+(?:di|nhe|nha|giup|voi))?$/);
      const add = t.match(/^(?:them|bo sung|cho them|lay them|mua them)\s+(?:mot |1 |cai |mon )?(.+?)(?:\s+(?:nua|di|nhe|nha|voi))?$/);
      if (drop || swap) {
        const what = (drop ?? swap)![1];
        // "đổi món 2", "bỏ món thứ 3": theo thứ tự món trong giỏ vừa hiện.
        const n = what.match(/^(?:so |thu |so thu )?(\d{1,2}|mot|hai|ba|bon|tu|nam|sau|bay|dau tien|cuoi)$/)?.[1];
        const words: Record<string, number> = { mot: 1, "dau tien": 1, hai: 2, ba: 3, bon: 4, tu: 4, nam: 5, sau: 6, bay: 7 };
        const k = n === undefined ? undefined : n === "cuoi" ? (mem.slots?.length ?? 0) : /\d/.test(n) ? Number(n) : words[n];
        if (k !== undefined) {
          const name = mem.slots?.[k - 1];
          const at = name ? plan.slots.findIndex((sl) => sl.slot.slice(0, 60) === name) : -1;
          if (at >= 0) return doCompose(req, deps, t, meter, { plan, budget: mem.budget, edit: { kind: drop ? "drop" : "swap", index: at } });
          return { route: "luat:soan_gio", memory: mem, blocks: [text(`Giỏ vừa soạn chỉ có ${mem.slots?.length ?? mem.shown?.length ?? 0} món, không có món ${k}.`), suggest("Đặt luôn giỏ này", "Rẻ hơn nữa")] };
        }
        const i = slotIndexFor(plan, what);
        if (i >= 0) return doCompose(req, deps, t, meter, { plan, budget: mem.budget, edit: { kind: drop ? "drop" : "swap", index: i } });
        // "bỏ món đắt nhất", "đổi cái rẻ nhất": theo giá các món trong giỏ vừa hiện.
        const ext = what.match(/^(dat|mac|re) nhat$/)?.[1];
        const ids = mem.shown ?? [];
        if (ext && ids.length && mem.slots?.length === ids.length) {
          const prices = ids.map((id) => productById(id)?.price ?? 0);
          const pick = ext === "re" ? prices.indexOf(Math.min(...prices)) : prices.indexOf(Math.max(...prices));
          const at = plan.slots.findIndex((sl) => sl.slot.slice(0, 60) === mem.slots![pick]);
          if (at >= 0) return doCompose(req, deps, t, meter, { plan, budget: mem.budget, edit: { kind: drop ? "drop" : "swap", index: at } });
        }
        // Gọi tên món không có trong giỏ ("đổi bình nước khác" khi giỏ không có bình nước): nói rõ, gợi ý thêm.
        const said = req.message.trim().replace(/^(bỏ|xóa|xoá|bớt|không cần|không lấy|loại|đổi|thay|bo|xoa|bot|khong can|khong lay|loai|doi|thay)\s+(món |cái |mon |cai )?/iu, "").replace(/\s+(khác|loại khác|cái khác|món khác|khac|loai khac|cai khac|mon khac)?\s*(đi|nhé|nha|giúp|với|di|nhe|giup|voi)?\s*[.!?]*$/iu, "").trim();
        if (said && keywords(said).length && !ext && !n) {
          const names = (mem.slots ?? []).slice(0, 8).join(", ");
          return { route: "luat:soan_gio", memory: mem, blocks: [text(`Giỏ vừa soạn không có “${said}”${names ? ` (giỏ gồm: ${names})` : ""}.${swap ? ` Muốn thêm thì nói “thêm ${said}”.` : ""}`), suggest(...(swap ? [`Thêm ${said}`] : []), "Đặt luôn giỏ này")] };
        }
      }
      if (add && !/\b(vao|vo) gio\b/.test(t)) {
        const what = cleanQuery(req.message.replace(/^\s*(thêm|bổ sung|cho thêm|lấy thêm|mua thêm|them|bo sung|cho them|lay them|mua them)\s+/iu, ""));
        const head = fold(what);
        if (head && keywords(what).length && keywords(what).length <= 4) {
          // Chỉ lấy món đúng loại: khớp cả cụm, tên loại nằm ở đầu tên ("đèn pin" không ra "bơm lốp … có đèn pin").
          const w0 = keywords(what).join(" ").split(" ")[0];
          // Giỏ đã có vị trí cùng loại ("thêm nón" khi đã có "Mũ / nón chống nắng"): nói rõ, không thêm món lạc đề (nón len đi biển).
          const alias: Record<string, string[]> = { non: ["mu"], mu: ["non"], balo: ["ba lo"], ba: ["balo"], dep: ["sandal"], sandal: ["dep"], kinh: ["kinh ram", "kinh mat"] };
          const kws = keywords(what).length === 1 ? [w0, ...(alias[w0] ?? [])] : [keywords(what).join(" ")];
          const dupAt = (mem.slots ?? []).findIndex((name, k) => kws.some((x) => hasPhraseFold(name, x) || phraseWordIndex(fold(productById(mem.shown?.[k] ?? "")?.name ?? ""), fold(x)) === 0));
          if (dupAt >= 0) {
            const inSlot = productById(mem.shown?.[dupAt] ?? "");
            return { route: "luat:soan_gio", memory: mem, blocks: [text(`Giỏ đã có “${mem.slots![dupAt].toLowerCase()}”${inSlot ? `: “${inSlot.name.slice(0, 50)}${inSlot.name.length > 50 ? "…" : ""}” (${v(inSlot.price)})` : ""}. Muốn loại khác thì nói “đổi ${what} khác”; cần 2 cái thì đặt giỏ rồi tăng số lượng trong phiếu.`), suggest(`Đổi ${what} khác`, "Đặt luôn giỏ này")] };
          }
          const ok = findProducts({ query: what }, 24).filter((h) => h.rel >= 10 && !accessoryOf(fold(h.p.name), head) && phraseWordIndex(fold(h.p.name), w0) <= 2);
          if (!ok.length) return { route: "luat:soan_gio", memory: mem, blocks: [text(`Chợ Mẫu chưa bán “${what}” nên mình chưa thêm được vào giỏ.`), suggest("Đặt luôn giỏ này", "Chọn loại tốt hơn")] };
          return doCompose(req, deps, t, meter, { plan, budget: mem.budget, edit: { kind: "add", slot: { slot: what.charAt(0).toUpperCase() + what.slice(1), heads: [head], priority: 2, ids: ok.slice(0, 12).map((h) => h.p.id) } } });
        }
      }
    }
  }
  // Giỏ quà: nói thêm về người nhận ("mẹ mình 60 tuổi", "cho bạn trai") → soạn lại theo người nhận mới, giữ ngân sách.
  if (mem.intent === "soan_gio" && mem.plan && mem.budget && mem.query && (mem.plan as Plan).recipient && short && /\b\d{1,2}\s*tuoi\b|^(cho|tang|qua cho|doi sang|doi thanh)\b/.test(t)) {
    const rcp = parseRecipient(/^(cho|tang)\b/.test(t) ? req.message : `cho ${req.message}`);
    if (rcp) return doCompose({ ...req, message: `${mem.query.replace(/(?<![\p{L}])(\d{1,2}\s*tuổi)(?![\p{L}])/giu, " ").replace(/(?<![\p{L}])(cho|tặng)\s+\p{L}+(\s+(trai|gái))?/giu, " ")} cho ${req.message.replace(/^\s*(cho|tặng)\s+/iu, "")}`, memory: undefined }, deps, t, meter, { budget: budgetOf(req.message) ?? mem.budget });
  }
  if (mem.intent === "danh_muc" && mem.cat && short && !namesOtherType(req.message)) {
    const c = CATEGORIES.find((x) => x.key === mem.cat);
    const shown = new Set(mem.shown ?? []);
    if (c && has(RE.cheaper, t)) {
      const prices = (mem.shown ?? []).map((id) => productById(id)?.price ?? 0).filter(Boolean);
      return catBrowse(req, t, c, { max: prices.length ? Math.min(...prices) - 1 : undefined, sort: "phu_hop" });
    }
    if (c && has(RE.other, t)) return catBrowse(req, t, c, { exclude: new Set([...shown, ...(mem.skip ?? [])]) });
    if (c && has(/bo gioi han( gia)?|khong gioi han|gia nao cung duoc/, t)) return catBrowse({ ...req, memory: { ...mem, max: undefined } }, t, c);
  }
  if (mem.intent === "tim_hang" && mem.query && short && !namesOtherType(req.message, mem.query)) {
    const shown = new Set(mem.shown ?? []);
    const base: Partial<Find> = { query: mem.query, min: mem.min, max: mem.max };
    // Câu gốc rút gọn (tên hàng + người nhận + size) để lượt sau vẫn lọc đúng ("loại khác" vẫn là đồ chơi cho bé 2 tuổi).
    const again = `${mem.query}${mem.ctx ? ` ${mem.ctx}` : ""}`;
    if (has(RE.cheaper, t)) {
      const prices = (mem.shown ?? []).map((id) => productById(id)?.price ?? 0).filter(Boolean);
      const cap = prices.length ? Math.min(...prices) : mem.max;
      const r = doSearch({ ...req, message: again }, t, { f: { ...base, max: cap ? cap - 1 : undefined, sort: "phu_hop" }, reason: `Các món “${mem.query}” rẻ hơn:` });
      // Danh sách có một món rẻ bất thường (áo mưa giấy 14k giữa các áo 100–300k): lấy mức giữa làm mốc, bỏ món đã xem.
      if (!r.blocks.some((b) => b.type === "products") && prices.length >= 3) {
        const mid = [...prices].sort((a, b) => a - b)[Math.floor(prices.length / 2)];
        const r2 = doSearch({ ...req, message: again }, t, { f: { ...base, max: mid - 1, sort: "gia_thap", exclude: shown }, reason: `Các món “${mem.query}” giá dưới ${vndShort(mid)} khác các món vừa xem:` });
        if (r2.blocks.some((b) => b.type === "products")) return r2;
      }
      return orNoMore(r, mem, "rẻ hơn");
    }
    // "cái nào tốt hơn", "nên chọn cái nào": so sánh các món đang xem, không tìm lại.
    if (shown.size >= 2 && has(/\b(cai|mon|loai|con|chiec) nao\b.*\bhon\b|nen (chon|lay|mua) (cai|mon|loai)? ?nao/, t) && !has(RE.cheaper, t)) {
      const top = [...shown].map((id) => productById(id)).filter((p): p is Product => !!p).sort((a, b) => qualityOf(b) - qualityOf(a)).slice(0, 3);
      return compare({ ...req, memory: { ...mem, shown: top.map((p) => p.id) } }, t, undefined);
    }
    if (has(RE.better, t)) return orNoMore(doSearch({ ...req, message: again }, t, { f: { ...base, max: undefined, sort: "danh_gia", exclude: shown }, reason: `Các món “${mem.query}” được đánh giá cao nhất:` }), mem, "tốt hơn");
    if (has(RE.other, t)) return orNoMore(doSearch({ ...req, message: again }, t, { f: { ...base, exclude: shown }, reason: `Thêm vài món “${mem.query}” khác:` }), mem, "khác");
    if (has(/bo gioi han( gia)?|khong gioi han|gia nao cung duoc|bao nhieu cung duoc/, t)) return doSearch({ ...req, message: again }, t, { f: { ...base, min: undefined, max: undefined } });
    // "cho bé", "tặng mẹ" sau khi tìm: tìm lại đúng món đó cho người nhận (không chuyển sang soạn giỏ).
    const rcpF = /^(cho|tang|danh cho|mua cho|qua cho) /.test(t) && req.message.length < 30 ? parseRecipient(req.message) : undefined;
    if (rcpF && (rcpF.group || !/^(nam|nu)$/.test(fold(rcpF.relation))) && !keywords(cleanQuery(req.message)).length) return doSearch({ ...req, message: `${mem.query} ${req.message}` }, t, { f: base });
    const g = has(/\b(nu|con gai)\b/, t) ? "nu" : has(/\b(nam|con trai)\b/, t) ? "nam" : undefined;
    if (g && req.message.length < 25) return doSearch({ ...req, message: `${mem.query} ${g === "nu" ? "nữ" : "nam"}${mem.ctx ? ` ${mem.ctx}` : ""}` }, t, { f: base });
    // "cái nào rẻ nhất", "loại nào tốt nhất", "cái nào bán chạy nhất": xếp lại danh sách đang xem.
    const order: Find["sort"] | undefined = has(/re nhat|gia thap nhat/, t) ? "gia_thap" : has(/ban chay nhat|nhieu nguoi mua nhat/, t) ? "ban_chay" : has(/tot nhat|xin nhat|danh gia cao nhat|ngon nhat|ben nhat/, t) ? "danh_gia" : undefined;
    if (order && !keywords(cleanQuery(req.message)).length) {
      // Xếp lại đúng các món đang xem (đã lọc màu / cỡ / đặc tính), không tìm lại từ đầu.
      const cur = (mem.shown ?? []).map((id) => productById(id)).filter((p): p is Product => Boolean(p));
      if (cur.length >= 2) {
        const sorted = [...cur].sort(order === "gia_thap" ? (a, b) => a.price - b.price : order === "ban_chay" ? (a, b) => b.sold - a.sold : (a, b) => qualityOf(b) - qualityOf(a));
        const who = selfWho(req.profile, t);
        const top = sorted[0];
        const why = order === "gia_thap" ? `rẻ nhất là “${top.name.slice(0, 50)}…” (${v(top.price)})` : order === "ban_chay" ? `bán chạy nhất là “${top.name.slice(0, 50)}…” (đã bán ${top.sold.toLocaleString("vi-VN")})` : `được đánh giá tốt nhất là “${top.name.slice(0, 50)}…”${top.rating ? ` (${top.rating.toLocaleString("vi-VN")}★, ${top.reviews} đánh giá)` : ""}`;
        return { route: "luat:tim_hang", memory: { ...mem, shown: sorted.map((p) => p.id) }, blocks: [text(`Trong ${cur.length} món vừa xem, ${why}. Cả danh sách xếp lại:`), { type: "products", items: sorted.map((p) => pickOf(p, who, req.message)) }, suggest("Mua món 1", "So sánh món 1 và 2", "Món 1 có đáng mua không?")] };
      }
      return doSearch({ ...req, message: again }, t, { f: { ...base, sort: order } });
    }
    const r = refine(req, t, mem);
    if (r) return r;
    const m = money(req.message);
    if ((m.max || m.min) && keywords(cleanQuery(req.message)).length === 0) return doSearch({ ...req, message: again }, t, { f: { ...base, ...m } });
  }
  return undefined;
}

/** Câu ngắn trùng câu gợi ý cũ: "Thôi giữ đơn". */
/** Câu hỏi về chính sàn / TuTin (sàn thật không, dữ liệu lưu đâu, đặt hàng thế nào): trả lời bằng luật, 0 token. */
function faq(t: string): Out | undefined {
  // "bao giờ có sale": giá giảm hiện sẵn trên từng món, mã giảm dùng được mọi lúc.
  if (/(bao gio|khi nao|luc nao|may gio) (co |thi co )?(sale|giam gia|khuyen mai|flash ?sale)|(co|dang) (chuong trinh|dot) (sale|giam gia|khuyen mai) (gi|nao|khong)/.test(t))
    return { route: "luat:hoi_san", blocks: [text(`Giá giảm hiện sẵn trên từng món (giá gạch ngang), không cần chờ đợt sale. Mã giảm dùng được mọi lúc: ${VOUCHERS.map((vc) => `${vc.code} – ${vc.label.charAt(0).toLowerCase()}${vc.label.slice(1)}`).join("; ")}. Lúc thanh toán mình tự chọn mã lợi nhất.`), suggest("Món đang giảm giá sâu", "Tai nghe bluetooth dưới 500k")] };
  // "thanh toán bằng thẻ được không": sàn mô phỏng chỉ có ví mô phỏng và trả khi nhận hàng.
  if (/(thanh toan|tra tien|tra)( bang| qua)? (the|visa|master|atm|chuyen khoan|momo|zalopay|vnpay|qr)\b/.test(t))
    return { route: "luat:hoi_san", blocks: [text("Chợ Mẫu là sàn mô phỏng nên có 2 cách trả tiền, đều không trừ tiền thật: Ví Chợ Mẫu (mô phỏng) và trả khi nhận hàng (COD). Chưa nhận thẻ ngân hàng. Dù ở sàn nào, đừng chuyển khoản riêng cho shop ngoài sàn."), suggest("Hướng dẫn đặt hàng", "Phí giao hàng bao nhiêu?")] };
  // "có giao ra Hà Nội không", "giao tỉnh được không".
  if (/(co )?giao (hang )?(ra|ve|toi|den|o|di|len|xuong|vao) .{2,25}(khong|duoc khong|chua)\W*$|giao (toan quoc|tinh|cac tinh|ngoai tinh|di tinh)/.test(t) && !/\bcm\s?\d{5,6}\b|don (hang )?(cua toi|nay|vua dat)/.test(t))
    return { route: "luat:hoi_san", blocks: [text(`Chợ Mẫu giao (mô phỏng) toàn quốc, địa chỉ nào cũng đặt được. Giao tiêu chuẩn ${v(SHIPPING.tieu_chuan.fee)}, miễn phí cho đơn từ ${v(SHIPPING.tieu_chuan.freeFrom)}; có giao hỏa tốc. Đơn thử chạy hết các bước trong vài phút, không giao hàng thật.`), suggest("Phí giao hỏa tốc bao nhiêu?", "Hướng dẫn đặt hàng")] };
  // "làm sao biết hàng giả": dấu hiệu cần soi + công cụ kiểm tra có sẵn.
  if (/\b(hang|do|san pham) (gia|nhai|fake|kem chat luong)\b|hang that hay (gia|fake)\b|(phan biet|nhan biet|biet|tranh) (hang )?(gia|that|fake|nhai)\b/.test(t) && !/gia (bao nhieu|re|cao|tot)/.test(t))
    return {
      route: "luat:hoi_san",
      blocks: [
        text("Dấu hiệu nên cẩn thận:\n• Giá rẻ bất thường so với món cùng loại (rẻ hơn 40–50% trở lên)\n• Ít đánh giá, hoặc đánh giá toàn 5★ ngắn giống nhau; chê nhiều về “không giống ảnh”, “hàng nhái”\n• Tên ghi “loại 1”, “rep”, “like auth”, không có chữ “chính hãng”\n• Shop đòi chuyển khoản riêng ngoài sàn\nMở một món rồi hỏi “món này có đáng mua không?” – mình so giá với món cùng loại và đọc đánh giá chê giúp. Món ở sàn khác thì dán link vào trang Kiểm tra."),
        suggest("Kiểm tra một link Tiki / Shopee", "Shop bảo chuyển khoản trước có sao không?"),
      ],
    };
  // "viết đánh giá ở đâu": sàn mô phỏng chưa có mục đánh giá; số sao trên trang lấy từ Tiki.
  if (/(viet|gui|de lai|cho|chấm|cham) (danh gia|review|sao)\b|danh gia (san pham|shop|don hang|don)( nay)? (the nao|o dau|sao|bang cach nao|kieu gi)|lam sao (de )?danh gia/.test(t))
    return { route: "luat:hoi_san", blocks: [text("Chợ Mẫu là sàn mô phỏng nên chưa có mục viết đánh giá. Số sao và lượt đánh giá trên trang sản phẩm lấy từ Tiki ngày 03/12/2026. Hàng có vấn đề thì nói mã đơn và lỗi – mình soạn sẵn yêu cầu trả hàng cho bạn."), suggest("Đơn của tôi tới đâu rồi")] };
  if (/(san|cho mau|trang|web)( nay)? (co )?(that|lua dao|uy tin)( khong)?|(tien|thanh toan) (co )?(bi )?tru (tien )?that|co tru tien (that )?khong|co giao (hang )?that khong|mo phong la (gi|sao)/.test(t))
    return { route: "luat:hoi_san", blocks: [text("Chợ Mẫu là sàn mô phỏng để thử TuTin: không trừ tiền, không giao hàng thật. Ảnh, giá, đánh giá sản phẩm lấy từ Tiki ngày 03/12/2026; tên shop là hư cấu. Đơn đặt thử vẫn chạy đủ bước (chờ xác nhận → đang giao → giao thành công) để bạn thử theo dõi, hủy, trả hàng."), suggest("Soạn giỏ đi cắm trại dưới 1,5 triệu", "Chính sách của sàn")] };
  if (/(du lieu|thong tin|so do|ho so|lich su( chat)?|tin nhan)( cua (toi|minh|em))? (co )?(an toan|bi lo|luu (o )?dau|duoc luu)|(ban|tutin|san) (co )?(luu|giu|doc|ban) (thong tin|du lieu|tin nhan)|bao mat|rieng tu/.test(t))
    return { route: "luat:hoi_san", blocks: [text("Hồ sơ, số đo, ngân sách, giỏ hàng và lịch sử trò chuyện chỉ lưu trên máy bạn. Mỗi câu hỏi gửi kèm phần cần dùng lên máy chủ để trả lời; câu khó được chuyển tới dịch vụ AI. Máy chủ không lưu hồ sơ, không ghi nhật ký nội dung trò chuyện – chỉ nhớ tạm kết quả AI (theo mã băm của câu hỏi, tối đa 6 giờ) để trả lời nhanh câu giống nhau. Muốn xóa hết trên máy: Tôi → “Xóa dữ liệu trên máy”."), suggest("Mở hồ sơ", "Bạn làm được gì?")] };
  if (/^(xoa|xoá|lam moi|bat dau lai|reset)( het)? (lich su|cuoc tro chuyen|doan chat|chat|tin nhan)/.test(t))
    return { route: "luat:hoi_san", blocks: [text("Bấm nút ↻ (Cuộc trò chuyện mới) trên đầu khung chat để xóa cuộc trò chuyện này và bắt đầu lại. Giỏ hàng, hồ sơ, ngân sách vẫn giữ.")] };
  if (/(lam (sao|the nao|cach nao)|cach|huong dan)( de)? (dat hang|mua hang|mua|thanh toan|su dung|dung (san|tutin|web))|^huong dan( su dung)?\W*$/.test(t))
    return {
      route: "luat:hoi_san",
      blocks: [text("Hai cách:\n• Nhờ mình: nói “mua ngay tai nghe dưới 300k” hoặc “soạn giỏ đi biển 1 triệu” – mình tìm, chọn size, áp mã lợi nhất rồi soạn sẵn phiếu; bạn chỉ bấm Đặt hàng.\n• Tự làm: tìm món → chọn phân loại → Thêm vào giỏ → Giỏ hàng → Thanh toán (nhập địa chỉ, chọn giao thường / hỏa tốc, mã giảm) → Đặt hàng. Đơn hiện ở mục Đơn mua."), suggest("Mua ngay tai nghe rẻ nhất dưới 300k", "Soạn giỏ đi biển 1 triệu")],
    };
  if (/(lien he|goi|nhan tin|chat voi|so dien thoai( cua)?) (shop|nguoi ban|cua hang|tong dai|cskh|cham soc khach hang|hotline)|^(tong dai|hotline|cskh)\W*$/.test(t))
    return { route: "luat:hoi_san", blocks: [text("Chợ Mẫu là sàn mô phỏng nên shop là hư cấu, không có số liên hệ. Đơn có vấn đề thì nói mã đơn và lỗi (vd “CM24051 giao sai màu”) – mình kiểm hạn trả và soạn sẵn yêu cầu trả hàng cho bạn."), suggest("Đơn của tôi tới đâu rồi", "CM24051 giao sai màu")] };
  // "hoàn tiền bao lâu": quy trình trả hàng của sàn mô phỏng (số liệu từ lib/cho-mau/service).
  if (/hoan tien (bao lau|khi nao|may ngay|mat bao lau|the nao|ve dau|ra sao)|bao lau (thi |moi )?(duoc )?hoan( tien)?|tien (hoan )?(ve|tra lai) (khi nao|bao lau)|khi nao (thi )?(duoc )?hoan tien/.test(t))
    return {
      route: "luat:hoi_san",
      blocks: [text(`Trả hàng trên Chợ Mẫu (mô phỏng, rút ngắn thời gian): gửi yêu cầu → shop xem xét → khoảng ${Math.round(ACCEPT_AFTER_MS / 60_000)} phút sau shop đồng ý; bạn gửi hàng trả trong ${SHIP_BACK_DAYS} ngày, shop nhận lại hàng thì hoàn tiền (hoặc gửi món mới nếu bạn chọn đổi hàng). Đây là sàn mô phỏng nên không có tiền thật được hoàn.`), suggest("Đơn của tôi tới đâu rồi", "CM24051 giao sai màu")],
    };
  if (/(shipper|shop|ben giao|nguoi giao)( co)? goi (truoc|dien)|goi (dien )?truoc khi giao/.test(t))
    return { route: "luat:hoi_san", blocks: [text("Chợ Mẫu là sàn mô phỏng nên không có shipper thật gọi điện. Đơn tự chạy qua Chờ xác nhận → Đang giao → Giao hàng thành công trong vài chục giây; bạn theo dõi ở mục Đơn mua."), suggest("Đơn của tôi tới đâu rồi")] };
  return undefined;
}

function smallTalk(t: string, msg = t): Out | undefined {
  if (has(/^thoi giu don/, t)) return { route: "luat:tro_chuyen", blocks: [text("Ok, đơn vẫn giữ nguyên nhé.")] };
  if (has(/^thoi giu yeu cau/, t)) return { route: "luat:tro_chuyen", blocks: [text("Ok, yêu cầu trả hàng vẫn giữ nguyên nhé.")] };
  if (has(RE.thanks, t)) return { route: "luat:tro_chuyen", blocks: [text("Không có gì! Cần tìm hay kiểm gì nữa cứ nhắn mình nhé.")] };
  if (has(/^(ok|oke|okela|okay|okie|duoc|duoc roi|uh|uhm|u|vang|da|ok roi|hieu roi|bat dau|thoi|thoi khong can|khong can nua|de sau|de minh nghi them|de toi nghi them|khong mua nua)\W*$/, t))
    return { route: "luat:tro_chuyen", blocks: [text(/^(thoi|khong|de)/.test(t) ? "Vâng, khi nào cần cứ nhắn mình nhé. Giỏ và danh sách vừa xem vẫn còn đó." : "Ok! Bạn cần mình làm gì tiếp?"), suggest("Mở giỏ hàng", "Đơn của tôi tới đâu rồi", "Soạn giỏ theo nhu cầu")] };
  // Chỉ gửi biểu tượng (👍, ❤️) hoặc dấu câu.
  if (/^[^\p{L}\p{N}]+$/u.test(t.trim()) && t.trim()) return { route: "luat:tro_chuyen", blocks: [text("Ok! Bạn cần mình làm gì tiếp?"), suggest("Mở giỏ hàng", "Đơn của tôi tới đâu rồi", "Soạn giỏ theo nhu cầu")] };
  // Bực vì trả lời chưa đúng: xin lỗi, mời nói lại cụ thể – không cãi, không bán hàng.
  // "ngủ" bỏ dấu cũng là "ngu" ("đèn ngủ", "buồn ngủ quá"): gõ có dấu thì xét đúng chữ; không dấu thì phải có lời nói thẳng.
  const rawMsg = msg.normalize("NFC").toLowerCase();
  const typedAccent = fold(rawMsg) !== rawMsg;
  const insult = typedAccent
    ? /(?<![\p{L}])(ngu|ngốc|dốt|dở hơi|vô dụng|vô tích sự|tệ quá|kém quá)(?![\p{L}])/u.test(rawMsg)
    : has(/\b(may|ban|bot|tutin|mi|tro ly) (ngu|ngoc|dot|te|kem|vo dung)\b|\b(ngu|ngoc|dot) (vl|vcl|nhu bo|the nhi)\b|\bvo dung\b|\bvo tich su\b/, t);
  if (insult && t.split(" ").length <= 8)
    return { route: "luat:tro_chuyen", blocks: [text("Xin lỗi vì mình chưa giúp được như bạn muốn. Bạn nói lại món cần tìm hoặc việc cần làm (vd “tìm tai nghe dưới 500k”, “đơn CM24051 giao sai màu”), mình làm ngay.")] };
  // Gặp nhân viên / tổng đài: sàn mô phỏng không có – nói rõ và chỉ việc mình làm được.
  if (has(/\b(gap|noi chuyen voi|goi|lien he|ket noi) (nhan vien|nguoi that|tong dai|cham soc khach hang|cskh|admin|quan ly)\b|\b(so )?hotline\b|\btong dai\b/, t))
    return { route: "luat:tro_chuyen", blocks: [text("Chợ Mẫu là sàn mô phỏng nên không có tổng đài hay nhân viên thật. Việc về đơn hàng, trả hàng, hủy đơn, mã giảm mình làm được ngay trong khung chat này – bạn cứ nói việc cần làm."), suggest("Đơn của tôi tới đâu rồi", "Trả hàng", "Mã giảm giá nào đang có?")] };
  // Tài khoản / mật khẩu: Chợ Mẫu không cần đăng nhập.
  if (has(/\b(mat khau|dang nhap|dang ky|tao tai khoan|quen mat khau|doi mat khau|password)\b/, t))
    return { route: "luat:tro_chuyen", blocks: [text("Chợ Mẫu không cần tài khoản hay mật khẩu: giỏ hàng, đơn mua, hồ sơ và ngân sách gắn với trình duyệt trên máy này. Muốn xóa hết thì vào Tôi → “Xóa dữ liệu trên máy”."), suggest("Mở hồ sơ")] };
  // Nói chuyện thời tiết ("hôm nay trời đẹp ghê", "nóng quá"): đáp vui, gợi ý món hợp trời – không cần model.
  const wx = t.match(/^(hom nay |nay |o day |ngoai troi )?(troi )?(dep|nang|nong|oi buc|oi|mua|lanh|ret|gio|am u)( to| nhieu| nong)?( qua| ghe| that| the| vay| nhi| lam| vl| ghe gom| dua)*\W*$/);
  if (wx && (wx[2] || /qua|ghe|that|lam/.test(t)) && !/^(dep|gio)\b/.test(t)) {
    const w = wx[3];
    const [say, ...sg] =
      /mua|am u/.test(w) ? ["Trời mưa thì nhớ mang áo mưa, giữ điện thoại khô nhé. Cần thì mình tìm áo mưa hay túi chống nước cho bạn.", "Áo mưa dưới 200k", "Túi chống nước"]
      : /lanh|ret|gio/.test(w) ? ["Trời lạnh nhớ giữ ấm cổ và chân nhé. Cần áo ấm hay tất thì mình tìm giúp.", "Áo ấm dưới 500k", "Tất giữ ấm"]
      : /nang|nong|oi/.test(w) ? ["Nắng nóng nhớ uống đủ nước nhé. Cần quạt mini hay kem chống nắng thì mình tìm giúp.", "Quạt cầm tay dưới 300k", "Kem chống nắng dưới 300k"]
      : ["Trời đẹp thế này đi dạo hay dã ngoại là hợp đó! Muốn thì mình soạn sẵn giỏ đồ dã ngoại cho bạn.", "Soạn giỏ đi cắm trại 2 người dưới 1,5 triệu"];
    return { route: "luat:tro_chuyen", blocks: [text(say), suggest(...sg)] };
  }
  // Ngoài phạm vi rõ ràng (thời tiết, tính toán, tin tức…): nói thẳng mình chỉ lo mua sắm.
  if (has(/\b(thoi tiet|du bao|bong da|ty so|tin tuc|gia vang|chung khoan|xo so|ke chuyen|lam tho|viet code|lap trinh|giai (bai|toan)|dich (cau|giup|sang))\b|^\s*\d+\s*[-+*/x:]\s*\d+\s*(bang|=|la)?\s*(may|bao nhieu|\?)?\W*$/, t))
    return { route: "luat:ngoai_pham_vi", blocks: [text("Câu này nằm ngoài việc của mình – TuTin chỉ lo mua sắm trên Chợ Mẫu: tìm hàng, soạn giỏ theo ngân sách, chọn size, đặt hàng, theo dõi đơn, đổi trả và soi tin nhắn đòi chuyển tiền."), suggest("Soạn giỏ đi cắm trại dưới 1,5 triệu", "Tai nghe bluetooth dưới 500k")] };
  // Tâm sự ngắn ("buồn quá", "mệt ghê"): đáp lời tử tế, không cố bán hàng, không cần model.
  if (has(/^(toi |minh |em |tui )?(dang |thay )?(buon ngu|buon|chan|met|stress|co don|cang thang|ap luc|that tinh|nan|bun)( qua| that| ghe| vai| lam| the| nhi)*\W*$/, t))
    return { route: "luat:tro_chuyen", blocks: [text("Nghe bạn có vẻ mệt. Nghỉ một chút, uống cốc nước rồi tính tiếp nhé. Nếu muốn tự thưởng một món nhỏ thì mình tìm giúp – còn không thì cứ nhắn khi cần, mình ở đây."), suggest("Gợi ý quà nhỏ tự thưởng dưới 200k", "Đồ ăn vặt dưới 100k")] };
  return undefined;
}

// ---------- Điều phối ----------

export async function respond(req0: AssistantRequest, deps: Deps): Promise<AssistantResponse> {
  const started = performance.now();
  const meter = new Meter();
  // Câu gõ kiểu nhắn tin ("ko", "dc", "mik", "đt") → chữ đầy đủ trước khi luật đọc.
  const message = normalizeMessage(req0.message);
  const req = message && message !== req0.message ? { ...req0, message } : req0;
  let out = await dispatch(req, deps, meter);
  // Luật tưởng là tìm hàng mà không ra món nào → nhờ model hiểu lại câu (một lượt nhỏ) trước khi báo "chưa có".
  if (out.miss && deps.llmReady && meter.calls === 0) out = (await reread(req, deps, meter)) ?? out;
  // Lượt không đưa ra món nào thì giữ danh sách cũ: "so sánh món 1 và 2" vẫn chỉ đúng các món người dùng vừa thấy.
  let memory = out.memory;
  if (memory && !memory.shown?.length && req.memory?.shown?.length && !out.blocks.some((b) => b.type === "products" || b.type === "cart" || b.type === "compare"))
    memory = { ...memory, shown: req.memory.shown };
  return {
    blocks: out.blocks,
    memory,
    usage: {
      route: out.route,
      llm_calls: meter.calls,
      tokens_in: meter.usage.input_tokens,
      tokens_out: meter.usage.output_tokens,
      ms: Math.round(performance.now() - started),
      model: meter.model,
      cached: meter.cached || undefined,
    },
  };
}

async function dispatch(req: AssistantRequest, deps: Deps, meter: Meter): Promise<Out> {
  const msg = req.message;
  const t = fold(msg);
  const ctxProduct = req.context.product_id ? productById(req.context.product_id) : undefined;

  const st = smallTalk(t, msg);
  if (st) return st;
  if (has(RE.hello, t)) return help(req, ctxProduct);
  const fq = faq(t);
  if (fq) return fq;

  // 1. Link → bộ máy kiểm chứng (đọc món gốc, so giá, soi lừa đảo).
  const url = msg.match(RE.url)?.[0];
  if (url && !has(RE.pay, t)) {
    return { route: "kiem_chung:link", blocks: [text("Mình sẽ đọc link này, đối chiếu giá ở nơi bán uy tín và soi dấu hiệu đáng ngờ."), { type: "check", input: msg, label: "Kiểm tra link sản phẩm" }] };
  }

  // Câu hỏi tiếp dựa vào lượt trước: trỏ vào một món vừa đưa ("món 2 bảo hành bao lâu"), hay đổi đối tượng ("vậy còn loa thì sao").
  const ref = withReferent(req, t);
  if (ref) {
    const out = await dispatch(ref, deps, meter);
    const p = productById(ref.context.product_id ?? "");
    const first = out.blocks[0];
    // Nói rõ đang trả lời về món nào trong danh sách vừa đưa; giữ danh sách cũ để hỏi tiếp món khác.
    if (p && first?.type === "text") out.blocks[0] = { ...first, text: `Về “${p.name.slice(0, 60)}${p.name.length > 60 ? "…" : ""}”:\n${first.text}` };
    return { ...out, memory: out.memory?.intent && out.memory.intent !== "hoi_mon" ? out.memory : { ...req.memory, ...(out.memory ?? {}), shown: req.memory?.shown, slots: req.memory?.slots, intent: req.memory?.intent } };
  }
  const swapped = swapSubject(req, t);
  if (swapped) return dispatch(swapped, deps, meter);

  // 2. Đơn hàng: trả hàng / hủy / đã nhận / trạng thái.
  const code = orderCodeOf(msg);
  // Vừa hỏi "trả hàng cho đơn nào?" → người dùng đưa mã đơn: tiếp tục trả hàng, kèm vấn đề đã kể ở lượt trước.
  const pend = req.memory?.intent === "tra_hang" && !req.memory.order_id ? req.memory : undefined;
  if (pend && code && msg.replace(/cm\s?\d{5,6}/gi, "").replace(/(?<![\p{L}])(đơn|don|trả hàng|tra hang|này|nay|nhé|nha|ạ)(?![\p{L}])/giu, "").trim().length < 12) {
    const m2 = `${msg} ${pend.query ?? ""}`.trim();
    return doOrders({ ...req, message: m2 }, deps, fold(m2), "return");
  }
  if (has(RE.retPolicy, t) && !code && req.context.page !== "order") return policy(req, t, ctxProduct);
  if (has(RE.ret, t) && !(has(RE.pay, t) && !code && req.context.page !== "order")) return doOrders(req, deps, t, "return");
  if (has(RE.cancel, t)) return doOrders(req, deps, t, "cancel");
  if (has(RE.received, t)) return doOrders(req, deps, t, "received");

  // 3. Chuyển tiền / nghi lừa đảo → agent thanh toán.
  // Đã bị lừa, mất tiền: việc cần làm ngay (không cần model).
  if (has(/\b(bi|da bi|vua bi|minh bi|toi bi) (lua|scam|chiem doat|lua dao)\b|\b(mat|bay) (het )?tien (roi|oan|vi)|\blay lai (duoc )?tien\b.*\b(lua|scam)\b|\b(shop|nguoi ban|ben ban|no) (lua|lua dao|scam)\b.*\b(khong|chua|chang) (giao|gui|tra)|da (chuyen|ck|chuyen khoan)\b.*\b(khong|chua) (giao|gui|tra loi|lien lac)|\b(chan|block) (so|zalo|lien lac|minh|toi)\b.*\b(chuyen|ck|tien)\b|\blo (chuyen|ck|chuyen khoan|gui) (tien|khoan|roi)\b|\bchuyen (nham|lon) (tien|tai khoan|stk)\b|\b(da|lo) (chuyen|ck|chuyen khoan) (tien |khoan )?roi\b.{0,30}\b(lam sao|lam gi|phai lam|giup)/, t)) {
    return {
      route: "luat:bi_lua",
      blocks: [
        text(
          "Bình tĩnh, làm ngay theo thứ tự này:\n1. Gọi tổng đài ngân hàng / ví bạn đã dùng để chuyển: báo giao dịch lừa đảo, đề nghị tra soát và phong tỏa tài khoản nhận. Báo càng sớm càng có cơ hội giữ lại tiền.\n2. Giữ bằng chứng: ảnh chụp tin nhắn, số tài khoản và tên người nhận, biên lai chuyển tiền, link trang bán.\n3. Trình báo công an nơi gần nhất, mang theo các bằng chứng trên.\n4. Nếu mua qua sàn: báo cho sàn để khóa shop.\nCẩn thận: ai tự nhận “lấy lại tiền giúp” rồi đòi phí thường là lừa đảo lần hai.",
        ),
        suggest("Soi giúp một tin nhắn đòi chuyển tiền"),
      ],
    };
  }
  if (has(RE.pay, t)) {
    const detailed = msg.length >= 60 || /\d{6,}/.test(msg) || url;
    // Chiêu quen thuộc nói gọn ("trúng thưởng bắt đóng phí", "nhận quà phải nộp thuế", "đặt cọc giữ hàng") → cảnh báo ngay, không cần model.
    const known = /(trung thuong|trung giai|nhan qua|qua tang|qua tri an|hoan tien|hoan phi).{0,40}(dong|nop|chuyen|tra|mat) (phi|tien|thue|truoc)|(dong|nop) (phi|thue).{0,30}(nhan|lay) (qua|thuong|giai|hang)|(phi|tien) (kich hoat|mo khoa|giu hang|xac minh)/.test(t);
    if (known && !/\d{6,}/.test(msg) && !url)
      return {
        route: "luat:lua_dao",
        blocks: [
          text("Đây là chiêu lừa quen thuộc: không có giải thưởng, quà tặng hay khoản hoàn tiền thật nào bắt bạn đóng phí / nộp thuế / chuyển tiền trước mới nhận.\n• Đừng chuyển tiền, đừng bấm link, đừng đọc mã OTP cho ai\n• Chặn số, báo cáo tin nhắn rác\n• Lỡ chuyển rồi: gọi ngay tổng đài ngân hàng để yêu cầu phong tỏa giao dịch\nCó số tài khoản hay link trong tin nhắn thì dán cả vào đây, mình kiểm giúp."),
          suggest("Tôi lỡ chuyển tiền rồi, phải làm sao?"),
        ],
      };
    if (!detailed)
      return {
        route: "luat:chuyen_tien",
        blocks: [
          text("Trước khi chuyển tiền cho ai, bạn dán nguyên tin nhắn (kèm số tài khoản, tên người nhận, link nếu có) vào đây – mình soi dấu hiệu lừa đảo và kiểm tài khoản giúp.\nLưu ý: trên Chợ Mẫu bạn luôn thanh toán trong trang thanh toán của sàn; shop đòi chuyển khoản riêng là dấu hiệu đáng ngờ."),
          suggest("Shop nhắn: chuyển khoản trước 500k vào STK 0123456789 để giữ hàng, ưu đãi chỉ hôm nay"),
        ],
      };
    return { route: "kiem_chung:chuyen_tien", blocks: [text("Mình sẽ soi tin nhắn này: dấu hiệu lừa đảo, tài khoản nhận tiền, link lạ."), { type: "check", input: msg, hints: { task: "thanh_toan" }, label: "Kiểm yêu cầu chuyển tiền" }] };
  }

  // Lệnh làm việc: mở trang, thanh toán giỏ, mua ngay, thêm giỏ, mua lại, yêu thích.
  const nav = navCommand(t);
  if (nav) return nav;
  const ce = cartCommand(req, t);
  if (ce) return ce;
  if (!has(RE.setBudget, t) && !has(RE.budget, t)) {
    const composeLike = has(RE.compose, t) || (Boolean(templatePlan(msg, parseRecipient(msg))) && !namesType(templateRest(msg)));
    // "mua áo cho mẹ": chọn theo người nhận, không theo hồ sơ của người hỏi.
    const r0 = parseRecipient(msg);
    const actWho = r0 && (r0.gender || r0.group) ? { ...recipientWho(r0), ...(selfWho(undefined, t).gender ? { gender: selfWho(undefined, t).gender } : {}) } : selfWho(req.profile, t);
    const a = await act(req, t, actWho, { orders: deps.orders, now: deps.now, skipBuy: composeLike });
    if (a) return a;
  }

  if (code || has(RE.orders, t)) return doOrders(req, deps, t, "status");

  // 4. Ngân sách
  if (has(RE.budget, t) || has(RE.setBudget, t)) return doBudget(req, deps, t);

  // Ở giỏ: "có món nào rẻ hơn mà vẫn tốt", "bỏ bớt món nào để vừa 1 triệu" → xem lại giỏ thật, sửa giỏ được bằng một nút.
  if ((req.context.page === "cart" || req.context.page === "checkout" || saysGio(msg)) && cartLines(req).length && (has(RE.cheaper, t) || /\b(bo bot|bot (mon|di|lai)|cho vua|de vua|vua (ngan sach|tui tien)|xuong duoi|giam (tong|bot)|tong (cong|tien|gio|don)|het bao nhieu|bao nhieu tien|hoa toc|ma nao)\b/.test(t)))
    return cartReview(req, deps, t);

  // Chính sách sàn. Đang ở giỏ / thanh toán (hoặc nói "giỏ") thì tính luôn trên giỏ thật.
  // "tai nghe freeship" là tìm hàng, không phải hỏi chính sách.
  const pq = has(RE.policy, t) ? cleanQuery(msg) : "";
  if (has(RE.policy, t) && !has(RE.compose, t) && !(ctxProduct && /bao hanh/.test(t)) && !(pq && isTypeWord(pq) && findProducts({ query: keywords(pq).slice(0, 2).join(" ") }, 3).some((h) => h.rel >= 10))) {
    if (((req.context.page === "cart" || req.context.page === "checkout") && cartLines(req).length) || saysGio(msg)) return cartReview(req, deps, t);
    return policy(req, t, ctxProduct);
  }

  // 5. Hỏi tiếp câu trước (rẻ hơn, loại khác, đổi ngân sách…)
  // Đang xem một món khác danh sách vừa tìm, hoặc hỏi thẳng về món đang xem ("bảo hành bao lâu", "có chống nước không"):
  // trả lời về món trên trang, không lọc lại danh sách cũ.
  const staleList = Boolean(ctxProduct) && (req.memory?.intent === "tim_hang" || req.memory?.intent === "danh_muc") && !(req.memory?.shown ?? []).includes(ctxProduct!.id);
  const pageQ = Boolean(ctxProduct) && (has(RE.qa, t) || /\bco\b.{1,40}\bkhong\W*$/.test(t)) && !has(RE.compare, t);
  const fu = staleList || pageQ ? undefined : followUp(req, deps, t, meter);
  if (fu) return fu;

  // 6. Về món đang xem
  // "giày chạy bộ nam size 42": đã nói sẵn size và gọi tên món → đang tìm hàng, không hỏi số đo.
  // Trên trang sản phẩm: hỏi phân loại ("có size XL không", "có màu nào") và tìm món tương tự rẻ hơn.
  if (ctxProduct) {
    const oa = optionAnswer(ctxProduct, t, msg);
    if (oa) return oa;
    if (has(RE.cheaper, t) && !keywords(cleanQuery(msg).replace(/(?<![\p{L}])(rẻ|hơn|re|hon|cái|món|nào|giá|thấp|tương tự|giống|cùng loại)(?![\p{L}])/giu, " ")).length) return cheaperSimilar(req, t, ctxProduct);
  }
  const statedSize = /\b(size\s*|sz\s*|co\s+|so\s+)(\d{2}|[1-6]?x{0,4}l|[1-6]?x{1,4}s|s|m|l)\b/.test(t) && !ctxProduct && isTypeWord(cleanQuery(msg));
  // "mình cao 1m58 nặng 48kg, nữ", "cập nhật chiều cao…": chỉ nói số đo (không gọi tên món) → gợi ý size chung + lưu hồ sơ.
  const bodyOnly = Object.keys(parseBody(msg)).length >= 2 && !keywords(cleanQuery(msg).replace(/(?<![\p{L}])(cao|nặng|nang|cân|can|nặng|vòng|vong|eo|ngực|nguc|mông|mong|chân|chan|cm|kg|m\d*|nam|nữ|nu|cập nhật|cap nhat|lưu|luu|hồ sơ|ho so|số đo|so do|chiều|chieu|cân nặng|tuổi|tuoi)(?![\p{L}])/giu, " ").replace(/\d+/g, " ")).length;
  if (!statedSize && (has(RE.size, t) || bodyOnly || (Object.keys(parseBody(msg)).length >= 2 && (ctxProduct || req.memory?.intent === "size" || req.memory?.shown?.length)))) {
    const p = ctxProduct ?? (req.memory?.shown?.[0] ? productById(req.memory.shown[0]) : undefined);
    const out = doSize(req, t, p);
    return { ...out, memory: { ...out.memory, intent: "size" } };
  }
  if (has(RE.compare, t) || (/^nen (mua|chon|lay) [^,]{2,40} (hay|hoac) [^,]{2,40}$/.test(t) && namedSides(msg, selfWho(req.profile, t)).length >= 2)) return compare(req, t, ctxProduct);
  if (ctxProduct && has(RE.deep, t)) {
    const input = ctxProduct.tiki ? `https://tiki.vn/${ctxProduct.tiki}.html` : ctxProduct.name;
    return { route: "kiem_chung:mon", blocks: [text(`Mình sẽ đọc món gốc, tìm giá ở nơi bán uy tín khác và soi đánh giá cho “${ctxProduct.name.slice(0, 60)}…”. Mất khoảng 30–60 giây.`), { type: "check", input, label: "Kiểm tra giá và độ tin cậy" }] };
  }
  if (ctxProduct && has(RE.worth, t)) return evaluate(ctxProduct);

  // 7. Giỏ hàng
  if ((req.context.page === "cart" || req.context.page === "checkout" || saysGio(msg)) && (has(RE.cart, t) || saysGio(msg)) && !has(RE.compose, t)) return cartReview(req, deps, t);

  // "đồ nam", "quần áo nữ", "gợi ý đồ cho nam": cả mục thời trang theo giới tính (không ra "cờ vua có nam châm").
  if (/^(do|quan ao|trang phuc|thoi trang)( danh cho)? (nam|nu)$/.test(fold(cleanQuery(msg)))) return catBrowse(req, t, CATEGORIES.find((c) => c.key === "thoi-trang")!);

  // Gợi ý chung (không nói loại hàng, không phải quà / nhu cầu có mẫu) → món nổi bật hợp hồ sơ, mỗi danh mục một món.
  if (has(RE.recommend, t) && !namesType(cleanQuery(msg).split(/\s+/)) && !templatePlan(msg, parseRecipient(msg))) return recommend(req, t);

  // Đang xem một món mà hỏi về nó ("có chống nước không", "pin bao lâu") → trả lời về món đó, không đi tìm hàng khác.
  if (ctxProduct && (has(RE.qa, t) || /\bco\b.{1,40}\bkhong\W*$/.test(t)) && !has(RE.search, t) && !has(RE.compose, t)) return productQA(req, deps, ctxProduct, meter);

  // 8. Soạn giỏ / tìm hàng
  const recipient = parseRecipient(msg);
  const q = cleanQuery(msg);
  const hits = q ? findProducts({ query: q, ...money(msg) }, 5) : [];
  // "tặng mẹ khăn tắm", "tặng bố cái ví": quà đã gọi tên món → tìm món đó hợp người nhận, kèm gợi ý soạn cả giỏ quà.
  const gp = templatePlan(msg, recipient);
  if (gp && /^Quà/u.test(gp.need) && !templateRest(msg).length && !/soan|gio\b|combo|tron bo|nhung (gi|mon)|vai mon|goi y|mua gi|thich gi/.test(t) && !/^(qua|mon qua|do|set|hop)\b/.test(fold(q)) && namesType(q.split(/\s+/).filter(Boolean))) {
    const s = doSearch(req, t);
    const any = s.blocks.some((b) => b.type === "products");
    return { ...s, blocks: [...s.blocks.filter((b) => b.type !== "suggest"), suggest(`Soạn cả giỏ ${gp.need.toLowerCase()}`, ...(any ? ["Rẻ hơn", "So sánh món 1 và 2"] : []))] };
  }
  if (has(RE.compose, t)) return doCompose(req, deps, t, meter);
  if (templatePlan(msg, recipient)) {
    // Khớp mẫu giỏ nhưng thật ra đang tìm một loại hàng cụ thể ("kem chống nắng cho da dầu", "đồ chơi cho mèo",
    // "balo đi học chống gù"): ngoài phần khớp mẫu còn gọi tên một loại hàng, hoặc chưa nói ngân sách mà tìm ra
    // nhiều món khớp rõ → tìm hàng, kèm gợi ý soạn cả giỏ.
    const kw = keywords(q);
    const head = kw.slice(0, Math.min(3, kw.length)).join(" ");
    const headHits = kw.length >= 2 || (kw.length === 1 && !/^(do|qua|bo|set|mon)$/.test(kw[0])) ? findProducts({ query: head }, 40).filter((h) => h.rel >= 10).length : 0;
    // "đồ cho người mới đi làm": chỉ còn chữ chung chung ("đồ", "món") → không coi là đang tìm một loại hàng.
    const GENERIC = /^(đồ|do|dùng|dung|món|mon|thứ|thu|cho|các|cac|những|nhung|gì|gi|cần|can|mua|sắm|sam|hàng|hang|vài|vai|ít|it)$/iu;
    const generic = keywords(q).every((k) => k.split(" ").every((w) => GENERIC.test(w)));
    const strong = !generic && (headHits >= 3 || hits.filter((h) => h.rel >= 8).length >= 2);
    const restW = templateRest(msg);
    const named = namesType(restW) && !restW.every((w) => GENERIC.test(w));
    if (!named && (!strong || budgetOf(msg))) return doCompose(req, deps, t, meter);
    const plan = templatePlan(msg, recipient)!;
    let s: Out | undefined;
    if (named) {
      // "balo đi học chống gù": cả câu chỉ khớp lơ mơ ("balo học sinh") thì tìm lại bỏ phần hoàn cảnh ("balo chống gù").
      const restQ = cleanQuery(templateRest(msg, true).join(" "));
      const top = (query: string) => Math.max(0, ...findProducts({ query }, 5).map((h) => h.rel));
      // Bỏ dần tối đa 2 chữ cuối (giữ ≥ 2 chữ) như khi tìm hàng: "sữa rửa mặt cho da dầu" vẫn có sữa rửa mặt để đưa.
      // Chữ bị bỏ là đối tượng dùng ("đồ chơi cho mèo", "sữa cho bé") thì không bỏ – bỏ đi là ra món cho người khác.
      const loose = (query: string) => {
        const w = query.split(/\s+/).filter(Boolean);
        let best = 0;
        for (let n = w.length; n >= Math.min(w.length, Math.max(2, w.length - 2)) && best < 8; n--) {
          if (/\b(meo|cho|cun|thu cung|pet|hamster|ca canh|be|tre em|tre so sinh|so sinh|nguoi gia|ba bau|me bau)\b/.test(fold(w.slice(n).join(" ")))) break;
          best = Math.max(best, top(w.slice(0, n).join(" ")));
        }
        return best;
      };
      const full = top(q);
      const rest = restQ && restQ !== q ? top(restQ) : 0;
      // Sàn không bán loại hàng đó cho đúng đối tượng ("đồ chơi cho mèo") → nói thật, không đưa đồ chơi trẻ em.
      if (full < 8 && rest < 8 && loose(q) < 8 && (!restQ || restQ === q || loose(restQ) < 8))
        return {
          route: "luat:tim_hang",
          miss: unsure(q),
          memory: { intent: "tim_hang", query: q, shown: [] },
          blocks: [text(`Chợ Mẫu chưa bán “${msg.length <= 60 ? msg.trim().replace(/[?.!…]+$/u, "").replace(/^(mua|đặt|lấy|tìm|kiếm|tim|kiem|dat|lay)\s+(giúp|giup|cho)?\s*(mình|minh|tôi|toi|em)?\s*/iu, "") : q}”. Mình có thể soạn giỏ ${plan.need.toLowerCase()} từ những món sàn đang có.`), suggest(`Soạn cả giỏ ${plan.need.toLowerCase()}`)],
        };
      if (full < 8) s = doSearch(req, t, { f: { query: restQ } });
    }
    s ??= doSearch(req, t);
    const shown = s.blocks.some((b) => b.type === "products");
    return { ...s, blocks: [...s.blocks.filter((b) => b.type !== "suggest"), shown ? suggest(`Soạn cả giỏ ${plan.need.toLowerCase()}`, "Rẻ hơn", "So sánh món 1 và 2") : suggest(`Soạn cả giỏ ${plan.need.toLowerCase()}`)] };
  }
  // Gọi tên cả một danh mục ("đồ ăn vặt cho buổi xem phim", "đồ thú cưng dưới 200k") mà không có món nào tên khớp
  // → món nổi bật của mục đó. Nói "tầm 2 triệu" (ngân sách cho cả bộ) thì để soạn giỏ.
  if (!hits.some((h) => h.rel >= 8) && !parseMoney(msg)?.approx) {
    const c = categoryOf(q);
    if (c) return catBrowse(req, t, c);
  }
  if ((hits.length && (has(RE.search, t) || keywords(q).length <= 5)) || altSides(q)) return doSearch(req, t);
  // Có ngân sách mà không món nào vừa giá: gọi tên loại hàng sàn có bán ("giày chạy bộ nam dưới 2 triệu") → tìm hàng
  // (báo không có món trong tầm giá, đưa món rẻ nhất); còn lại mới coi là nhu cầu để soạn giỏ.
  if (budgetOf(msg) && !hits.length && keywords(q).length >= 2) {
    if (isTypeWord(q) && findProducts({ query: q }, 3).some((h) => h.rel >= 8)) return doSearch(req, t);
    return doCompose(req, deps, t, meter);
  }

  // 9. Câu hỏi về món đang xem (cần model nếu thông số không trả lời được)
  if (ctxProduct && (has(RE.qa, t) || msg.length < 120)) return productQA(req, deps, ctxProduct, meter);

  // Câu ngắn bắt đầu bằng tên một loại hàng ("nồi chiên không dầu") mà sàn không có → báo chưa có, không cần model.
  const kw0 = keywords(q);
  if (!hits.length && kw0.length && kw0.length <= 6 && !has(RE.qa, t) && (isTypeWord(q) || variantsOf(kw0.join(" ")).length > 1)) return doSearch(req, t);

  // Chỉ nói số tiền ("500k") mà chưa nói mua gì: hỏi lại, gợi ý sẵn câu có số tiền đó.
  const onlyMoney = budgetOf(msg);
  if (onlyMoney && !kw0.length) {
    const m = vndShort(onlyMoney);
    return { route: "luat:hoi_them", blocks: [text(`Bạn muốn mua gì trong tầm ${m}? Nói tên món hoặc nhu cầu, mình tìm hay soạn cả giỏ vừa số tiền đó.`), suggest(`Quà cho mẹ tầm ${m}`, `Tai nghe bluetooth dưới ${m}`, `Soạn giỏ đồ dùng nhà bếp ${m}`)] };
  }
  // Gõ sai chính tả tên hàng ("taii nghe bluetoth"): sửa được thì tìm luôn, khỏi gọi model.
  if (!hits.length && kw0.length && kw0.length <= 5 && !has(RE.qa, t)) {
    const fixed = autocorrect(q);
    if (fixed !== q && findProducts({ query: fixed }, 3).some((h) => h.rel >= 8)) return doSearch(req, t);
  }

  // 10. Luật không hiểu → model phân loại (1 lượt nhỏ), rồi xử lý bằng luật.
  if (deps.llmReady && (await deps.allowLlm())) {
    const c = await classify(msg, req.history, req.context.page, meter, seenOf(req.memory));
    if (c) return fromClassified(c, req, deps, meter);
  }
  if (hits.length) return doSearch(req, t);
  return fallback(req, ctxProduct);
}

/**
 * Luật đọc câu thành tên một loại hàng mà sàn không có món nào khớp ("đồ giữ ấm cho bé đi học", "cái để sạc
 * điện thoại trên xe máy"): hỏi model người mua thật ra muốn gì. Model đưa ra cách gọi khác tìm được món thì
 * dùng (nói rõ đang tìm theo cách gọi nào); không thì giữ câu trả lời "chưa có" của luật – không đưa món sai loại.
 */
async function reread(req: AssistantRequest, deps: Deps, meter: Meter): Promise<Out | undefined> {
  if (req.message.trim().length < 4 || !(await deps.allowLlm())) return undefined;
  const c = await classify(req.message, req.history, req.context.page, meter, seenOf(req.memory));
  if (!c) return undefined;
  const t = fold(req.message);
  const tag = (o: Out): Out => ({ ...o, route: `${meter.cached ? "cache" : "model"}:hieu_lai>${o.route}` });
  if (c.intent === "tim_hang") {
    const q = c.query?.trim();
    const asked = cleanQuery(req.message);
    if (!q || fold(q) === fold(asked)) return undefined;
    const m = money(req.message);
    // Chỉ nhận khi cách gọi của model khớp rõ món trên sàn (không nhận món "gần giống" – dễ sai loại).
    if (!findProducts({ query: q }, 3).some((h) => h.rel >= 8)) return undefined;
    const s = doSearch(req, t, { f: { query: q, min: c.min_price ?? m.min, max: c.max_price ?? m.max } });
    if (!s.blocks.some((b) => b.type === "products")) return undefined;
    const first = s.blocks.findIndex((b) => b.type === "text");
    const lead = `Mình hiểu là bạn đang tìm “${q}”.`;
    if (first >= 0) {
      const b = s.blocks[first] as Extract<Block, { type: "text" }>;
      s.blocks[first] = { ...b, text: `${lead} ${b.text}` };
    } else s.blocks.unshift(text(lead));
    return tag(s);
  }
  // Thật ra là việc khác (soạn giỏ, hỏi đơn, đổi trả…) → xử lý theo ý model hiểu; vẫn không ra gì thì giữ câu của luật.
  if (c.intent === "tro_chuyen") return undefined;
  const again = await fromClassified(c, req, deps, meter);
  return again.miss || again.route.endsWith("luat:chua_hieu") || (again.route.endsWith("luat:tim_hang") && !again.blocks.some((b) => b.type === "products")) ? undefined : again;
}

/** Câu luật không hiểu (và không gọi được model): nói thật là chưa hiểu, gợi ý việc làm được ở trang này. */
function fallback(req: AssistantRequest, p?: Product): Out {
  const h = help(req, p);
  return {
    route: "luat:chua_hieu",
    blocks: [text("Mình chưa hiểu ý bạn. Mình chuyên việc mua sắm trên Chợ Mẫu: tìm hàng, soạn giỏ theo ngân sách, chọn size, đặt hàng, theo dõi đơn, đổi trả và kiểm tin nhắn đòi chuyển tiền. Bạn thử nói cụ thể hơn, ví dụ “tìm tai nghe bluetooth dưới 500k”."), h.blocks[1]],
  };
}

/** Tóm tắt thứ đang hiện trên màn hình từ lượt trước – để model hiểu "món 2", "nó", "còn … thì sao". */
function seenOf(mem: Memory | undefined): string {
  if (!mem) return "";
  const names = (mem.shown ?? []).slice(0, 8).map((id, i) => {
    const p = productById(id);
    return p ? `${i + 1}) ${p.name.slice(0, 70)} – ${v(p.price)}${mem.slots?.[i] ? ` [${mem.slots[i]}]` : ""}` : "";
  }).filter(Boolean);
  const plan = mem.plan as Plan | undefined;
  return [
    mem.intent === "soan_gio" && plan ? `Giỏ vừa soạn: “${plan.need}”${plan.recipient ? ` cho ${plan.recipient}` : ""}${mem.budget ? `, ngân sách ${v(mem.budget)}` : ""}` : "",
    mem.query && mem.intent !== "soan_gio" ? `Câu tìm trước: “${mem.query}”${mem.max ? ` dưới ${v(mem.max)}` : ""}` : "",
    names.length ? `Danh sách món:\n${names.join("\n")}` : "",
  ].filter(Boolean).join("\n").slice(0, 1200);
}

async function fromClassified(c: Classified, req: AssistantRequest, deps: Deps, meter: Meter): Promise<Out> {
  const t = fold(req.message);
  const tag = (o: Out): Out => ({ ...o, route: `${meter.cached ? "cache" : "model"}:phan_loai>${o.route}` });
  // Model chỉ ra món trong danh sách vừa đưa ("món 2", "nó") → hỏi như đang ở trang món đó.
  const picked = c.item ? productById(req.memory?.shown?.[c.item - 1] ?? "") : undefined;
  if (picked && (c.intent === "hoi_mon" || c.intent === "size")) {
    const q = { ...req, message: c.standalone || req.message, context: { ...req.context, page: "product" as const, product_id: picked.id } };
    return tag(c.intent === "size" ? doSize(q, fold(q.message), picked) : await productQA(q, deps, picked, meter));
  }
  // Model viết lại câu cho đủ ý → luật xử lý câu đó (không gọi model thêm).
  if (c.standalone && fold(c.standalone) !== t && c.intent !== "tro_chuyen") {
    const again = await dispatch({ ...req, message: c.standalone.slice(0, 300) }, { ...deps, llmReady: false }, meter);
    if (again.route !== "luat:chua_hieu") return tag(again);
  }
  switch (c.intent) {
    case "tim_hang": {
      // Model nói "tìm hàng" mà không chỉ ra được món nào ("hôm nay trời đẹp ghê") → coi như trò chuyện.
      if (!c.query?.trim()) return tag(chat(c.reply));
      const s = doSearch(req, t, { f: { query: c.query, min: c.min_price, max: c.max_price } });
      // Câu kể một vấn đề ("đau lưng khi ngồi lâu") mà không có đúng món đó → lập giỏ vài món giải quyết vấn đề.
      if (!s.blocks.some((b) => b.type === "products") && req.message.trim().split(/\s+/).length >= 6) return tag(await doCompose(req, deps, t, meter, { budget: c.max_price }));
      return tag(s);
    }
    case "soan_gio":
      return tag(await doCompose({ ...req, message: c.need ?? req.message }, deps, t, meter, { budget: c.max_price }));
    case "hoi_mon": {
      const p = req.context.product_id ? productById(req.context.product_id) : undefined;
      return p ? tag(await productQA(req, deps, p, meter)) : tag(help(req));
    }
    case "so_sanh":
      return tag(compare(req, t, req.context.product_id ? productById(req.context.product_id) : undefined));
    case "don_hang":
      return tag(await doOrders(req, deps, t, "status"));
    case "tra_hang":
      return tag(await doOrders(req, deps, t, "return"));
    case "huy_don":
      return tag(await doOrders(req, deps, t, "cancel"));
    case "chuyen_tien":
      return tag({ route: "kiem_chung:chuyen_tien", blocks: [{ type: "check", input: req.message, hints: { task: "thanh_toan" }, label: "Kiểm yêu cầu chuyển tiền" }] });
    case "ngan_sach":
      return tag(await doBudget(req, deps, t));
    case "size":
      return tag(doSize(req, t, req.context.product_id ? productById(req.context.product_id) : undefined));
    default:
      return tag(chat(c.reply));
  }
}

function chat(reply?: string): Out {
  return { route: "tro_chuyen", blocks: [text(reply ?? "Mình chuyên giúp mua sắm: tìm hàng, soạn giỏ, chọn size, kiểm giá, đổi trả và quản lý ngân sách. Bạn cần gì nào?"), suggest("Soạn giỏ đi cắm trại dưới 1,5 triệu", "Tìm tai nghe bluetooth dưới 500k", "Tháng này tôi tiêu bao nhiêu?")] };
}

export const _test = { RE, cleanQuery, PRODUCTS_COUNT: PRODUCTS.length, CATEGORIES_COUNT: CATEGORIES.length };
export type { OrderStatus };
