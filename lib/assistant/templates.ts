import { fold } from "@/lib/cho-mau/search";
import type { Recipient } from "./parse";

// Kế hoạch giỏ có sẵn cho các nhu cầu hay gặp → soạn giỏ không cần gọi model (0 token).
// Nhu cầu lạ mới nhờ model lập kế hoạch (lib/assistant/llm.ts), cùng định dạng Slot.

export type Slot = {
  /** Tên vị trí trong giỏ: "Đèn cắm trại". */
  slot: string;
  /** Cụm phải có trong tên món (thử lần lượt). */
  heads: string[];
  prefer?: string[];
  /** Cụm không được có trong tên (chữ bỏ dấu dễ trùng: "gối" ≠ "đầu gối", "gói"). */
  avoid?: string[];
  cats?: string[];
  /** 1 = cần có, 2 = nên có, 3 = có thì tốt. */
  priority: 1 | 2 | 3;
  qty?: number;
  why?: string;
  /** Chỉ chọn trong các món này (người dùng nói "thêm đèn pin": đã lọc sẵn món đúng loại). */
  ids?: string[];
};

export type Plan = { need: string; slots: Slot[]; source: "mau" | "model"; recipient?: string };

/** `typed`: gõ có dấu thì câu phải có chữ này ("mùa mưa" ≠ "mua mùa này", "nóng" ≠ "nồng"). */
type Template = { id: string; match: RegExp; typed?: RegExp; need: string; slots: Slot[] };

function findTemplate(text: string, t: string): Template | undefined {
  const lower = text.normalize("NFC").toLowerCase();
  const accented = fold(lower) !== lower;
  return T.find((x) => x.match.test(t) && (!x.typed || !accented || x.typed.test(lower)));
}

const RAW: Template[] = [
  {
    id: "cam_trai",
    match: /cam trai|da ngoai|picnic|camping|glamping|di trai/,
    need: "Đồ đi cắm trại, dã ngoại",
    slots: [
      { slot: "Thảm / tấm trải", heads: ["tham picnic", "tham du lich", "tam trai", "tham"], cats: ["da-ngoai"], priority: 1, why: "ngồi nghỉ, ăn uống ngoài trời" },
      { slot: "Đèn cắm trại", heads: ["den cam trai", "den bao", "den mang xong", "den"], cats: ["da-ngoai", "trang-tri"], priority: 1, why: "chiếu sáng buổi tối" },
      { slot: "Túi ngủ", heads: ["tui ngu"], cats: ["da-ngoai"], priority: 2, why: "ngủ qua đêm ấm hơn" },
      { slot: "Bếp nướng / bếp mini", heads: ["bep nuong", "bep con", "bep"], cats: ["da-ngoai"], priority: 2, why: "nấu nướng tại chỗ" },
      { slot: "Ghế xếp", heads: ["ghe"], cats: ["da-ngoai"], priority: 3 },
      { slot: "Túi chống nước", heads: ["tui chong nuoc", "tui kho"], cats: ["da-ngoai"], priority: 3, why: "giữ điện thoại, đồ khô ráo" },
    ],
  },
  {
    id: "gym",
    match: /gym|tap the duc|tap tai nha|tap luyen|giam can|yoga|the hinh|tap ta/,
    need: "Dụng cụ tập luyện tại nhà",
    slots: [
      { slot: "Tạ tay", heads: ["ta tap tay", "ta tay", "ta don", "ta"], avoid: ["ta lot", "ta dan", "ta quan", "bim"], cats: ["gym"], priority: 1, why: "bài tập sức mạnh cơ bản" },
      { slot: "Dây nhảy", heads: ["day nhay"], cats: ["gym"], priority: 1, why: "khởi động, đốt mỡ" },
      { slot: "Găng tay tập", heads: ["bao tay", "gang tay"], cats: ["gym", "the-thao"], priority: 2 },
      { slot: "Con lăn / vòng tập", heads: ["con lan", "vong bong tap", "vong tap"], cats: ["gym"], priority: 2 },
      { slot: "Đai lưng / bảo vệ", heads: ["dai lung", "dai bao ve", "bo bao ve"], cats: ["gym", "the-thao"], priority: 3 },
      { slot: "Khăn thể thao", heads: ["khan the thao", "khan lanh"], cats: ["the-thao"], priority: 3 },
    ],
  },
  {
    // Bé vào lớp 1 / tiểu học: ba lô chống gù, tập, bút chì, hộp bút, thước – không lấy sổ bìa da hay kẹp tài liệu văn phòng.
    id: "tieu_hoc",
    match: /lop (1|2|3|4|5|mot|hai|ba)\b|tieu hoc|mam non|mau giao|vao lop|be di hoc|con di hoc/,
    need: "Đồ dùng cho bé đi học",
    slots: [
      { slot: "Ba lô chống gù", heads: ["ba lo chong gu", "ba lo hoc sinh", "ba lo mam non", "balo hoc sinh"], cats: ["van-phong-pham", "balo-tui"], priority: 1, why: "đỡ cột sống khi đeo hằng ngày" },
      { slot: "Tập kẻ ngang", heads: ["tap ke ngang", "tap"], avoid: ["tap gym", "tap the duc"], cats: ["van-phong-pham"], priority: 1, qty: 5 },
      { slot: "Bút chì", heads: ["but chi"], cats: ["van-phong-pham"], priority: 1 },
      { slot: "Hộp bút", heads: ["hop but", "tui but"], cats: ["van-phong-pham", "trang-tri"], priority: 2 },
      { slot: "Bộ thước", heads: ["bo thuoc", "thuoc ke", "thuoc eke"], cats: ["van-phong-pham"], priority: 2 },
      { slot: "Đèn bàn học", heads: ["den ban"], cats: ["trang-tri"], priority: 3, why: "học buổi tối đỡ mỏi mắt" },
    ],
  },
  {
    id: "lam_viec",
    match: /lam viec tai nha|work from home|wfh|goc lam viec|ban lam viec|setup ban|setup goc|hoc online|hoc truc tuyen|hoc tu xa|lam viec online|hop online/,
    need: "Góc làm việc tại nhà",
    slots: [
      { slot: "Ghế công thái học", heads: ["ghe cong thai"], cats: ["noi-that"], priority: 1, why: "ngồi lâu đỡ đau lưng" },
      { slot: "Chuột không dây", heads: ["chuot khong day", "chuot bluetooth", "chuot wireless", "chuot"], cats: ["phu-kien-so"], priority: 1 },
      { slot: "Giá / kệ màn hình", heads: ["ke man hinh", "gia treo man", "gia do"], cats: ["noi-that", "phu-kien-so"], priority: 2 },
      { slot: "Bàn phím", heads: ["ban phim"], cats: ["phu-kien-so"], priority: 2 },
      { slot: "Đèn bàn", heads: ["den ban"], cats: ["trang-tri"], priority: 3 },
      { slot: "Lót chuột", heads: ["lot chuot", "mieng lot chuot", "tam lot chuot"], cats: ["phu-kien-so"], priority: 3 },
    ],
  },
  {
    id: "em_be",
    match: /so sinh|em be|cho be|baby|me bau|bim sua|chao don be|cham be/,
    need: "Đồ chăm sóc em bé",
    slots: [
      { slot: "Sữa tắm gội cho bé", heads: ["sua tam goi", "bo tam goi", "sua tam", "bot tam"], cats: ["me-be"], priority: 1 },
      { slot: "Khăn tắm cho bé", heads: ["khan tam", "khan sua", "khan xo", "khan"], avoid: ["khan uot"], cats: ["me-be"], priority: 1 },
      { slot: "Miếng lót chống thấm", heads: ["mieng lot chong tham", "mieng lot"], cats: ["me-be"], priority: 2 },
      { slot: "Nước giặt cho bé", heads: ["nuoc giat"], cats: ["me-be"], priority: 2 },
      { slot: "Gối trẻ em", heads: ["goi tre em", "goi chong bet", "goi chong trao", "goi cho be", "goi em be"], avoid: ["bang ve sinh", "goi/", "dau goi"], cats: ["me-be"], priority: 3 },
      // Bé nhỏ: không lấy đồ lắp ráp / chi tiết nhỏ / nam châm (dễ nuốt), không lấy robot, xe điều khiển.
      { slot: "Đồ chơi cho bé", heads: ["kich thich thi giac", "xuc xac", "luc lac", "gau bong"], avoid: ["robot", "bien hinh", "xep hinh", "lap rap", "lap ghep", "chi tiet", "nam cham", "dieu khien", "co vua", "xe", "may bay", "sung"], cats: ["do-choi"], priority: 3 },
    ],
  },
  {
    // Mèo con: thức ăn cho mèo con (không lấy loại "Adult 1+"), chưa nên tắm bằng sữa tắm trị ve.
    id: "meo_con",
    match: /meo con|be meo|meo \d{1,2} (thang|tuan)|kitten/,
    need: "Đồ cho mèo con",
    slots: [
      { slot: "Thức ăn cho mèo con", heads: ["thuc an cho meo con", "do an cho meo con", "thuc an hat cho meo", "hat cho meo"], prefer: ["meo con", "junior", "kitten", "moi lua tuoi"], avoid: ["adult"], cats: ["thu-cung"], priority: 1, why: "loại cho mèo con / mọi lứa tuổi" },
      { slot: "Cát vệ sinh", heads: ["cat ve sinh"], cats: ["thu-cung"], priority: 1 },
      { slot: "Tã lót / miếng lót vệ sinh", heads: ["ta lot", "mieng lot ve sinh"], cats: ["thu-cung"], priority: 2 },
      { slot: "Bánh thưởng", heads: ["banh thuong"], cats: ["thu-cung"], priority: 3 },
    ],
  },
  {
    id: "meo",
    match: /nuoi meo|cho meo|con meo|\bmeo\b/,
    need: "Đồ cho mèo",
    slots: [
      { slot: "Thức ăn cho mèo", heads: ["thuc an hat cho meo", "thuc an cho meo", "do an cho meo", "hat cho meo", "pate"], prefer: ["meo"], avoid: ["meo con", "junior"], cats: ["thu-cung"], priority: 1 },
      { slot: "Cát vệ sinh", heads: ["cat ve sinh"], cats: ["thu-cung"], priority: 1 },
      { slot: "Sữa tắm cho mèo", heads: ["sua tam cho meo", "sua tam"], prefer: ["meo"], cats: ["thu-cung"], priority: 2 },
      { slot: "Bánh thưởng / snack", heads: ["banh thuong", "snack", "sup thuong"], cats: ["thu-cung"], priority: 3 },
    ],
  },
  {
    id: "cho",
    match: /nuoi cho|cho cho\b|con cho\b|\bcun\b|chu cho/,
    need: "Đồ cho chó",
    slots: [
      { slot: "Thức ăn cho chó", heads: ["thuc an hat cho cho", "thuc an cho cho", "hat cho cho"], prefer: ["cho"], cats: ["thu-cung"], priority: 1 },
      { slot: "Sữa tắm cho chó", heads: ["sua tam cho cho", "sua tam"], prefer: ["cho"], cats: ["thu-cung"], priority: 2 },
      { slot: "Xương gặm / bánh thưởng", heads: ["xuong", "banh thuong"], cats: ["thu-cung"], priority: 2 },
      { slot: "Tã lót chuồng", heads: ["ta lot"], cats: ["thu-cung"], priority: 3 },
    ],
  },
  {
    id: "nha_bep",
    match: /(do|dung cu|vat dung|do dung|set|bo do) (nha bep|lam bep|nau an|vao bep|bep)\b|tap nau an|moi vao bep|bep moi|sam do bep|(cho|de|giup) .{0,20}(nau an|nau nuong|vao bep|lam bep)\b/,
    need: "Đồ dùng nhà bếp",
    slots: [
      { slot: "Chảo chống dính", heads: ["chao chong dinh", "chao"], cats: ["nha-bep"], priority: 1 },
      { slot: "Nồi", heads: ["bo noi", "noi phu", "quanh inox", "noi"], avoid: ["noi com", "noi ap suat", "noi chien", "noi xong"], cats: ["nha-bep"], priority: 1 },
      { slot: "Bộ dao", heads: ["bo dao", "dao bep", "dao chat", "dao thai"], cats: ["nha-bep"], priority: 2 },
      { slot: "Ấm siêu tốc", heads: ["am sieu toc", "am dun nuoc"], cats: ["nha-bep"], priority: 2 },
      { slot: "Dụng cụ xay tỏi ớt", heads: ["dung cu xay toi", "dung cu xay thuc pham", "dung cu xay"], cats: ["nha-bep", "an-vat"], priority: 3 },
      { slot: "Máy xay", heads: ["may xay"], cats: ["nha-bep", "gia-dung"], priority: 3 },
    ],
  },
  {
    id: "dau_lung",
    match: /dau (lung|vai gay|co vai gay|co vai)|moi (lung|vai|vai gay|co vai gay)|ngoi (nhieu|lau) (bi )?(dau|moi)|thoai hoa cot song/,
    need: "Đồ giảm mỏi lưng, cổ vai gáy",
    slots: [
      { slot: "Máy massage", heads: ["may massage"], cats: ["suc-khoe"], priority: 1, why: "xoa bóp vùng mỏi" },
      { slot: "Gối tựa lưng", heads: ["goi tua lung", "tua lung", "goi tua"], priority: 2, why: "đỡ lưng khi ngồi lâu" },
      { slot: "Túi chườm nóng lạnh", heads: ["tui chuom", "goi chuom", "tui suoi"], priority: 2, why: "chườm nóng giảm đau cơ" },
      { slot: "Đai lưng", heads: ["dai lung"], priority: 3, why: "giữ thẳng lưng khi vận động" },
    ],
  },
  {
    id: "chong_muoi",
    match: /(nhieu|bi|dot|chong|diet|duoi|bat) muoi|muoi (nhieu|qua|dot|can)|sot xuat huyet/,
    need: "Đồ chống muỗi cho nhà",
    slots: [
      { slot: "Đèn bắt muỗi", heads: ["den bat muoi", "may bat muoi"], priority: 1, why: "bắt muỗi cả đêm, không mùi" },
      { slot: "Màn / mùng chống muỗi", heads: ["man tuyn", "mung chong muoi", "man day", "man"], avoid: ["man hinh"], cats: ["noi-that"], priority: 1, why: "ngủ không bị đốt" },
      { slot: "Xịt chống muỗi", heads: ["dung dich chong muoi", "chong muoi"], cats: ["cham-soc-ca-nhan"], priority: 2, why: "bôi / xịt khi ra ngoài" },
    ],
  },
  {
    id: "di_lam",
    match: /(moi|bat dau|sap) di lam|nguoi (moi )?di lam|nhan vien van phong moi|sinh vien moi ra truong|di lam van phong|dan van phong moi/,
    need: "Đồ cho người mới đi làm",
    slots: [
      { slot: "Balo", heads: ["balo laptop", "balo"], avoid: ["pickleball", "tennis", "cau long", "badminton", "the thao", "mam non", "chong gu", "doraemon", "bim", "sua", "ao", "robot", "tieu hoc", "tre em", "cho be"], cats: ["balo-tui"], priority: 1, why: "đựng laptop, giấy tờ" },
      { slot: "Hộp cơm", heads: ["hop com"], cats: ["nha-bep"], priority: 1, why: "mang cơm trưa, đỡ tốn tiền ăn ngoài" },
      { slot: "Áo sơ mi", heads: ["ao so mi"], cats: ["thoi-trang"], priority: 2, why: "mặc đi làm" },
      { slot: "Sổ tay", heads: ["so bia da", "so da", "so"], cats: ["van-phong-pham"], priority: 2, why: "ghi chép công việc" },
      { slot: "Chuột không dây", heads: ["chuot khong day"], priority: 3, why: "làm việc với laptop" },
    ],
  },
  {
    // Mùa mưa: đồ che mưa cho người, balo, xe. "đi mưa" không có ở đây vì trùng "đi mua".
    id: "mua_mua",
    match: /\b(mua mua|troi mua|chong mua|che mua|di duoi mua)\b/,
    typed: /mưa/u,
    need: "Đồ mùa mưa",
    slots: [
      { slot: "Áo mưa", heads: ["ao mua"], avoid: ["balo"], cats: ["da-ngoai"], priority: 1 },
      { slot: "Áo mưa balo / túi chống nước", heads: ["ao mua balo", "tui chong nuoc"], cats: ["da-ngoai", "balo-tui"], priority: 2, why: "giữ sách vở, laptop khô" },
      { slot: "Bạt phủ xe máy", heads: ["bat phu", "ao trum xe"], cats: ["phu-kien-xe"], priority: 3 },
    ],
  },
  {
    // Nóng bức: quạt, chiếu mát.
    id: "chong_nong",
    match: /\b(nong qua|nong buc|oi buc|oi qua|nong nuc|chong nong|giai nhiet|troi nong|mua nong|phong nong)\b/,
    typed: /nóng|oi|nực|nhiệt/u,
    need: "Đồ chống nóng",
    slots: [
      { slot: "Quạt", heads: ["quat phun suong", "quat mini tich dien", "quat tich dien", "quat sac", "quat"], avoid: ["lien treo", "hinh quat", "a80", "chong muoi"], cats: ["gia-dung", "trang-tri"], priority: 1 },
      { slot: "Chiếu mát", heads: ["chieu may", "chieu dieu hoa", "chieu"], prefer: ["chieu may", "dieu hoa"], avoid: ["chieu hau", "chieu sang"], cats: ["noi-that", "do-choi"], priority: 2, why: "nằm mát hơn nệm" },
    ],
  },
  {
    // Quà mừng cưới: đồ dùng cho gia đình mới, không phải gấu bông / tai nghe như quà sinh nhật.
    id: "qua_cuoi",
    match: /qua (dam |tiec |mung )?cuoi|qua .{0,12}(dam cuoi|tiec cuoi|dam hoi)|mung cuoi|qua tan hon|(tang|bieu|mua|qua|mung) gi .{0,25}(dam cuoi|tiec cuoi|dam hoi|le cuoi)|(dam cuoi|tiec cuoi|dam hoi|le cuoi) .{0,25}(tang|bieu|mung|qua) gi/,
    need: "Quà mừng cưới",
    slots: [
      { slot: "Bộ nồi chảo", heads: ["bo noi chao", "bo noi"], cats: ["nha-bep"], priority: 1, why: "đồ dùng hằng ngày cho gia đình mới" },
      { slot: "Ấm siêu tốc", heads: ["am sieu toc", "am dun nuoc"], cats: ["nha-bep"], priority: 1 },
      { slot: "Máy xay sinh tố", heads: ["may xay sinh to", "may xay"], avoid: ["an dam", "thit"], cats: ["nha-bep"], priority: 2 },
      { slot: "Bộ ga gối", heads: ["bo ga", "drap"], cats: ["noi-that"], priority: 2 },
      { slot: "Bộ dao kéo", heads: ["bo dao"], cats: ["nha-bep"], priority: 3 },
    ],
  },
  {
    // Đi dự đám cưới: trang phục cho chính người hỏi (slot theo giới tính, xem `weddingOutfit`).
    id: "di_dam_cuoi",
    match: /(do|mac|trang phuc|quan ao|outfit|dien)\b.{0,15}\b(di |du |an )?(dam cuoi|tiec cuoi|dam hoi|an cuoi|du tiec|di tiec)|\b(di|du) (an cuoi|dam cuoi|tiec cuoi|dam hoi)\b/,
    need: "Đồ đi đám cưới",
    slots: [],
  },
  {
    id: "qua_thay_co",
    match: /(tang|qua|bieu|cho) (cac |cho )?(thay co|thay giao|co giao|giao vien|thay|co chu nhiem)\b|thay co giao|ngay nha giao|20\/11|tri an thay co/,
    need: "Quà tặng thầy cô",
    slots: [
      { slot: "Sổ tay cao cấp", heads: ["so bia da", "so da", "so"], cats: ["van-phong-pham"], priority: 1, why: "món quà dùng hằng ngày" },
      { slot: "Trà", heads: ["tra hoa", "tra"], cats: ["an-vat"], priority: 1, why: "quà sức khỏe, lịch sự" },
      { slot: "Khăn lụa", heads: ["khan lua"], priority: 2, why: "quà tặng cô giáo" },
      { slot: "Máy massage cầm tay", heads: ["may massage cam tay", "may massage"], priority: 3, why: "đỡ mỏi sau giờ đứng lớp" },
    ],
  },
  {
    id: "nha_moi",
    match: /nha moi|phong tro|chuyen nha|don nha|ra o rieng|(o )?ky tuc( xa)?|ktx|thue tro|can ho moi|tan gia/,
    need: "Đồ cơ bản cho nhà mới / phòng trọ",
    slots: [
      { slot: "Nồi cơm điện", heads: ["noi com dien"], cats: ["nha-bep"], priority: 1 },
      { slot: "Ấm siêu tốc", heads: ["am sieu toc", "am dun nuoc"], cats: ["nha-bep"], priority: 1 },
      { slot: "Chảo chống dính", heads: ["chao chong dinh", "chao"], cats: ["nha-bep"], priority: 2 },
      { slot: "Bộ ga gối", heads: ["bo ga", "ga chong tham", "drap"], cats: ["noi-that"], priority: 2 },
      { slot: "Cây lau nhà", heads: ["cay lau nha", "bo lau nha"], cats: ["nha-tam"], priority: 2 },
      { slot: "Đèn / dây đèn trang trí", heads: ["den ban", "day den"], cats: ["trang-tri"], priority: 3 },
      { slot: "Móc treo đồ", heads: ["moc treo quan ao", "moc dan tuong", "cay treo quan ao", "gia treo quan ao", "moc treo"], avoid: ["voi hoa sen", "voi xit"], cats: ["nha-tam", "noi-that"], priority: 3 },
    ],
  },
  {
    id: "di_hoc",
    match: /di hoc|nhap hoc|tuu truong|sinh vien|hoc sinh|on thi|van phong pham|back to school/,
    need: "Đồ dùng đi học",
    slots: [
      { slot: "Balo", heads: ["balo hoc sinh", "ba lo hoc", "ba lo chong", "balo", "ba lo"], cats: ["van-phong-pham", "balo-tui"], priority: 1 },
      { slot: "Sổ / tập vở", heads: ["so lo xo", "so bia", "tap ke", "so"], cats: ["van-phong-pham"], priority: 1, qty: 2 },
      { slot: "Bút", heads: ["hop but", "but chi", "but"], cats: ["van-phong-pham"], priority: 1 },
      { slot: "Đèn bàn học", heads: ["den ban"], cats: ["trang-tri"], priority: 2, why: "học buổi tối đỡ mỏi mắt" },
      { slot: "Kẹp / túi tài liệu", heads: ["file tai lieu", "tui dung tai lieu", "cap dung tai lieu", "kep giay"], cats: ["van-phong-pham"], priority: 3 },
    ],
  },
  {
    // Đi biển: đồ chống nắng, chống nước quan trọng hơn vali.
    id: "di_bien",
    match: /di bien|tam bien|ra bien|bai bien|nghi mat|phu quoc|nha trang|vung tau|quy nhon|mui ne|con dao|phan thiet|cua lo|sam son|cat ba/,
    need: "Đồ đi biển",
    slots: [
      { slot: "Kem chống nắng", heads: ["kem chong nang"], cats: ["lam-dep", "cham-soc-ca-nhan"], priority: 1, why: "nắng biển gắt, nên chọn SPF 50+" },
      { slot: "Mũ / nón chống nắng", heads: ["mu tai beo", "mu chong nang", "mu di bien", "non"], cats: ["phu-kien-thoi-trang"], priority: 1 },
      { slot: "Túi chống nước", heads: ["tui chong nuoc"], cats: ["da-ngoai", "balo-tui"], priority: 2, why: "giữ điện thoại, giấy tờ khô khi xuống nước" },
      { slot: "Kính râm", heads: ["kinh ram", "kinh mat"], avoid: ["dien thoai", "may tinh", "anh sang xanh", "anh sang mau xanh", "can thi", "gong kinh"], cats: ["phu-kien-thoi-trang"], priority: 2 },
      { slot: "Dép / sandal", heads: ["dep", "sandal"], cats: ["giay-dep"], priority: 2, why: "đi trên cát nóng, lội nước" },
      { slot: "Sạc dự phòng", heads: ["sac du phong", "pin sac du phong"], cats: ["phu-kien-so"], priority: 3 },
    ],
  },
  {
    // Đi chỗ lạnh (Đà Lạt, Sa Pa, mùa đông): áo ấm trước kem chống nắng.
    id: "di_lanh",
    match: /da lat|sa ?pa|moc chau|ha giang|tam dao|y ty|mau son|mua dong(?! ?(ho|phuc)\b)|troi lanh|cho lanh|di lanh|ngam tuyet|san may/,
    need: "Đồ đi chỗ lạnh",
    slots: [
      { slot: "Áo ấm", heads: ["ao khoac", "ao gio", "ao sweater", "sweater", "hoodie", "ao len", "ao ni"], cats: ["thoi-trang", "the-thao"], priority: 1, why: "sáng tối ở vùng cao thường dưới 15°C" },
      { slot: "Tất / vớ", heads: ["tat", "vo"], cats: ["the-thao", "thoi-trang"], priority: 2 },
      { slot: "Sạc dự phòng", heads: ["sac du phong", "pin sac du phong"], cats: ["phu-kien-so"], priority: 2, why: "trời lạnh pin điện thoại tụt nhanh" },
      { slot: "Vali / balo", heads: ["vali", "balo du lich", "ba lo"], cats: ["balo-tui"], priority: 2 },
      { slot: "Dưỡng ẩm", heads: ["kem duong am", "duong am", "son duong", "kem duong"], avoid: ["duong trang", "trang da", "nang tong"], cats: ["lam-dep", "cham-soc-ca-nhan"], priority: 3, why: "gió lạnh làm khô da, nứt môi" },
    ],
  },
  {
    id: "du_lich",
    match: /du lich|di bien|cong tac|di choi xa|nghi mat|di may bay|travel|da lat|sa ?pa|phu quoc|nha trang|vung tau|ha long|hoi an|da nang|quy nhon|mui ne|con dao|ha giang|moc chau|tam dao|phan thiet/,
    need: "Đồ đi du lịch",
    slots: [
      { slot: "Vali / balo", heads: ["vali", "balo du lich", "ba lo"], cats: ["balo-tui"], priority: 1 },
      { slot: "Sạc dự phòng", heads: ["sac du phong", "pin sac du phong"], cats: ["phu-kien-so"], priority: 1 },
      { slot: "Kem chống nắng", heads: ["kem chong nang"], cats: ["lam-dep"], priority: 2 },
      { slot: "Mũ / nón chống nắng", heads: ["mu chong nang", "mu di bien", "non"], cats: ["phu-kien-thoi-trang"], priority: 2 },
      { slot: "Túi đựng đồ cá nhân", heads: ["tui dung do", "tui dung phu kien", "tui chong nuoc"], cats: ["balo-tui", "da-ngoai"], priority: 3 },
      { slot: "Kính râm", heads: ["kinh ram", "kinh mat"], avoid: ["dien thoai", "may tinh", "anh sang xanh", "anh sang mau xanh", "can thi", "gong kinh"], cats: ["phu-kien-thoi-trang"], priority: 3 },
    ],
  },
  {
    id: "skincare",
    match: /skincare|cham soc da|duong da|lam dep co ban|routine|da mun|da dau|(bi|nhieu|noi|tri|tham) mun|mun (nhieu|an|dau den|trung ca)/,
    need: "Bộ chăm sóc da cơ bản",
    slots: [
      { slot: "Sữa rửa mặt", heads: ["sua rua mat"], prefer: ["mun", "acnes"], cats: ["lam-dep"], priority: 1 },
      { slot: "Kem chống nắng", heads: ["kem chong nang"], prefer: ["mun", "da dau"], cats: ["lam-dep"], priority: 1 },
      { slot: "Kem dưỡng ẩm", heads: ["kem duong am", "kem duong"], cats: ["lam-dep"], priority: 2 },
      { slot: "Nước tẩy trang", heads: ["nuoc tay trang", "tay trang"], cats: ["lam-dep"], priority: 2 },
      { slot: "Mặt nạ", heads: ["mat na"], cats: ["lam-dep"], priority: 3 },
    ],
  },
  {
    id: "o_to",
    match: /o to|xe hoi|oto|xe 4 banh|xe 7 cho|xe 5 cho/,
    need: "Phụ kiện ô tô",
    slots: [
      { slot: "Nước hoa ô tô", heads: ["nuoc hoa o to", "tinh dau nuoc hoa o to"], cats: ["phu-kien-xe"], priority: 2 },
      { slot: "Rèm / bạt che nắng", heads: ["rem che nang", "bat che nang", "bat phu"], cats: ["phu-kien-xe"], priority: 1 },
      { slot: "Khăn lau xe", heads: ["khan lau o to", "khan lau"], cats: ["phu-kien-xe"], priority: 2 },
      { slot: "Gối tựa đầu", heads: ["goi tua dau", "goi tua lung"], priority: 3 },
      { slot: "Bơm lốp mini", heads: ["bom lop"], cats: ["phu-kien-xe"], priority: 1 },
    ],
  },
  {
    id: "xe",
    // "Đi phượt" ở Việt Nam thường là đi xe máy đường dài: đồ đi xe + giữ đồ khô, pin điện thoại.
    match: /xe may|di xe|chay grab|phuot/,
    need: "Phụ kiện đi xe",
    slots: [
      // Đi xe máy: không lấy mũ / bơm của xe đạp.
      { slot: "Mũ bảo hiểm", heads: ["non bao hiem", "mu bao hiem"], avoid: ["xe dap"], cats: ["phu-kien-xe"], priority: 1 },
      { slot: "Áo mưa", heads: ["ao mua"], priority: 1 },
      { slot: "Bơm lốp mini", heads: ["may bom lop", "bom lop", "bom"], avoid: ["xe dap", "be ca"], cats: ["phu-kien-xe"], priority: 2 },
      { slot: "Khăn / găng tay chống nắng", heads: ["khan trum", "khan che", "ong gang", "khau trang chong nang", "khan chong nang"], avoid: ["tap", "gym", "joker"], cats: ["the-thao", "phu-kien-xe", "phu-kien-thoi-trang"], priority: 3 },
      { slot: "Túi chống nước", heads: ["tui chong nuoc", "tui kho"], cats: ["da-ngoai"], priority: 3, why: "giữ điện thoại, giấy tờ khô ráo khi mưa" },
      { slot: "Sạc dự phòng", heads: ["sac du phong", "pin sac du phong"], cats: ["phu-kien-so"], priority: 3, why: "dùng bản đồ cả ngày" },
    ],
  },
];

/** Khớp trọn từ: "o to" không được khớp giữa "nào tốt", "tap ta" không khớp "tập tành". */
const T: Template[] = RAW.map((x) => ({ ...x, match: new RegExp(`(?<![a-z0-9])(?:${x.match.source})(?![a-z0-9])`, x.match.flags) }));

/** Quà tặng theo người nhận (không cần model). */
function giftSlots(r: Recipient | undefined): Slot[] {
  const g = r?.gender;
  const grp = r?.group;
  // Bé dưới 4 tuổi: không lấy đồ chơi có chi tiết nhỏ, nam châm (dễ nuốt).
  const small = r?.age !== undefined && r.age < 4 ? ["robot", "bien hinh", "xep hinh", "lap rap", "lap ghep", "chi tiet", "nam cham", "dieu khien", "co vua", "may bay", "sung"] : undefined;
  if (grp === "tre_em" && small)
    return [
      { slot: "Đồ chơi", heads: ["luc lac", "xuc xac", "kich thich thi giac", "bo do choi", "do choi"], avoid: small, cats: ["do-choi"], priority: 1 },
      { slot: "Gấu bông", heads: ["gau bong"], cats: ["do-choi"], priority: 2 },
    ];
  if (grp === "tre_em")
    return [
      { slot: "Đồ chơi", heads: ["do choi lap", "bo do choi", "do choi", "lego"], cats: ["do-choi"], priority: 1 },
      { slot: "Gấu bông", heads: ["gau bong"], cats: ["do-choi"], priority: 2 },
      { slot: "Tranh xếp hình", heads: ["tranh xep hinh", "xep hinh"], cats: ["do-choi"], priority: 3 },
    ];
  if (grp === "lon_tuoi" || grp === "trung_nien")
    return [
      { slot: "Máy massage", heads: ["may massage"], cats: ["suc-khoe"], priority: 1, why: "thư giãn cổ vai gáy" },
      g === "nam" ? { slot: "Ví da nam", heads: ["vi nam", "vi da"], cats: ["tui-xach"], priority: 2 } : { slot: "Khăn lụa / túi xách", heads: ["khan lua", "tui xach nu", "khan choang"], cats: ["phu-kien-thoi-trang", "tui-xach"], priority: 2 },
      { slot: "Đồ ăn bổ dưỡng", heads: ["yen", "hat macca", "hat dieu", "hop qua"], cats: ["an-vat"], priority: 2 },
      { slot: "Gối / túi chườm", heads: ["tui chuom", "goi massage", "goi tua lung", "goi ke co", "goi co"], avoid: ["dau goi", "bao goi", "bung kinh"], cats: ["suc-khoe", "noi-that"], priority: 3 },
    ];
  if (r?.relation === "sếp / đồng nghiệp")
    return [
      { slot: "Đồ để bàn làm việc", heads: ["binh giu nhiet", "ly giu nhiet", "may xong tinh dau", "may khuech tan tinh dau", "den ban"], cats: ["trang-tri", "nha-cua", "the-thao"], priority: 1, why: "dùng hằng ngày ở văn phòng" },
      { slot: "Hộp quà đồ ăn", heads: ["hop qua", "hat macca", "hat dieu", "yen"], cats: ["an-vat"], priority: 2 },
      { slot: "Sổ tay / bút", heads: ["so tay", "so bia da", "but ky", "but bi"], cats: ["van-phong-pham"], priority: 2 },
      g === "nu"
        ? { slot: "Khăn lụa / túi xách", heads: ["khan lua", "tui xach nu", "khan choang"], cats: ["phu-kien-thoi-trang", "tui-xach"], priority: 3 }
        : { slot: "Ví da", heads: ["vi nam", "vi da"], cats: ["tui-xach"], priority: 3 },
    ];
  if (g === "nu")
    return [
      { slot: "Túi xách", heads: ["tui xach nu", "tui deo cheo", "tui tote", "tui"], cats: ["tui-xach"], priority: 1 },
      { slot: "Gấu bông / quà xinh", heads: ["gau bong", "hop qua"], cats: ["do-choi", "an-vat"], priority: 2 },
      { slot: "Chăm sóc da", heads: ["kem duong", "mat na", "sua duong the"], cats: ["lam-dep", "cham-soc-ca-nhan"], priority: 2 },
      { slot: "Phụ kiện tóc", heads: ["kep toc", "cot toc", "cai toc"], cats: ["phu-kien-thoi-trang"], priority: 3 },
    ];
  if (g === "nam")
    return [
      { slot: "Ví da nam", heads: ["vi nam"], cats: ["tui-xach"], priority: 1 },
      { slot: "Tai nghe", heads: ["tai nghe bluetooth", "tai nghe"], cats: ["am-thanh"], priority: 2 },
      { slot: "Thắt lưng", heads: ["that lung"], cats: ["phu-kien-thoi-trang"], priority: 2 },
      { slot: "Bình giữ nhiệt / phụ kiện", heads: ["binh giu nhiet", "sac du phong"], priority: 3 },
    ];
  return [
    { slot: "Tai nghe / loa", heads: ["tai nghe bluetooth", "loa bluetooth"], cats: ["am-thanh"], priority: 1 },
    { slot: "Hộp quà đồ ăn", heads: ["hop qua", "hat macca", "hat dieu"], cats: ["an-vat"], priority: 2 },
    { slot: "Gấu bông / quà xinh", heads: ["gau bong", "pop mart"], cats: ["do-choi"], priority: 3 },
  ];
}

/**
 * Câu nói về quà tặng. Gõ có dấu thì xét đúng dấu: "quá" (rất) không phải "quà", "tăng" không phải "tặng".
 * Gõ không dấu thì xét chữ đã bỏ dấu.
 */
function giftLike(text: string, t: string): boolean {
  const lower = text.toLowerCase().normalize("NFC");
  if (/valentine|8\/3|20\/10|noel/.test(t)) return true;
  if (/(^|[^\p{L}])(quà|tặng|biếu|sinh nhật|kỷ niệm|kỉ niệm|giáng sinh|tết)(?![\p{L}])/u.test(lower)) return true;
  return fold(lower) === lower && /\b(qua|tang|bieu|sinh nhat|ky niem|giang sinh|tet)\b/.test(t);
}

/** Kế hoạch có sẵn khớp với câu, không có thì undefined (để model lập). */
function weddingOutfit(g?: "nam" | "nu"): Slot[] {
  if (g === "nam")
    return [
      { slot: "Áo sơ mi nam", heads: ["ao so mi nam"], cats: ["thoi-trang"], priority: 1, why: "lịch sự, hợp tiệc cưới" },
      { slot: "Giày da", heads: ["giay da", "giay tay", "giay luoi"], cats: ["giay-dep"], priority: 1 },
      { slot: "Thắt lưng da", heads: ["that lung nam", "day nit"], cats: ["phu-kien-thoi-trang"], priority: 2 },
      { slot: "Ví da nam", heads: ["vi nam"], cats: ["tui-xach"], priority: 3 },
      { slot: "Đồng hồ nam", heads: ["dong ho nam"], cats: ["dong-ho"], priority: 3 },
    ];
  if (g === "nu")
    return [
      { slot: "Đầm dự tiệc", heads: ["dam"], avoid: ["dam dac", "ngu", "bau"], cats: ["thoi-trang"], priority: 1, why: "hợp tiệc cưới" },
      { slot: "Giày / sandal nữ", heads: ["sandal nu", "giay nu", "giay cao got", "dep quai hau nu"], cats: ["giay-dep"], priority: 1 },
      { slot: "Túi xách nữ", heads: ["tui xach nu", "tui xach"], cats: ["tui-xach"], priority: 2 },
      { slot: "Đồng hồ nữ", heads: ["dong ho nu"], cats: ["dong-ho"], priority: 3 },
    ];
  // Chưa biết nam hay nữ: không đoán (áo nữ lẫn ví nam), doCompose sẽ hỏi lại.
  return [];
}

export function templatePlan(text: string, recipient?: Recipient, self?: "nam" | "nu"): Plan | undefined {
  const t = fold(text);
  let tpl = findTemplate(text, t);
  // "đồ đi đám cưới bạn thân, mình là nam": đồ cho chính người hỏi, người nhận (bạn thân) không phải người mặc.
  if (tpl?.id === "di_dam_cuoi") {
    const g = /\b(minh|toi|em|anh|chi|con)( la)? (nu|con gai)\b|\b(cho|danh cho|do) nu\b/.test(t) ? "nu" : /\b(minh|toi|em|anh|con)( la)? (nam|con trai)\b|\b(cho|danh cho|do) nam\b/.test(t) ? "nam" : self;
    return { need: tpl.need, slots: weddingOutfit(g), source: "mau" };
  }
  // "quà cho bé trai 5 tuổi", "đồ cho bé 6 tuổi": bé đã lớn → quà / đồ chơi, không phải đồ chăm sóc sơ sinh.
  if (tpl?.id === "em_be" && !/so sinh|me bau|bim sua|chao don be|cham be/.test(t) && ((recipient?.age ?? 0) >= 3 || giftLike(text, t))) tpl = undefined;
  if (tpl) return { need: tpl.need, slots: tpl.slots, source: "mau", recipient: recipient && (recipient.age !== undefined && recipient.age > 0 ? `${recipient.relation} ${recipient.age} tuổi` : recipient.relation) };
  // "con trai 10 tuổi thích gì", "mẹ nên mua gì": hỏi mua gì cho một người cụ thể → giỏ quà hợp người đó.
  if (giftLike(text, t) || (recipient?.group === "tre_em" && (recipient.age ?? 0) >= 3) || (recipient && /\b(thich gi|(nen )?(mua|tang|bieu) gi)\b/.test(t)) || (recipient?.group === "lon_tuoi" && /^(do|do dung|vat dung|mon|thu|qua) (gi |nao )?(cho|tang)\b/.test(t)))
    return { need: recipient ? `Quà cho ${recipient.relation}` : "Quà tặng", slots: giftSlots(recipient), source: "mau", recipient: recipient && (recipient.age !== undefined && recipient.age > 0 ? `${recipient.relation} ${recipient.age} tuổi` : recipient.relation) };
  return undefined;
}

// Mẫu mà phần khớp chỉ là hoàn cảnh dùng ("đi học", "cắm trại"), không phải đối tượng / đặc tính của món ("cho mèo", "da dầu").
const CONTEXT_ONLY = new Set(["di_lam", "nha_bep", "cam_trai", "gym", "tieu_hoc", "di_hoc", "lam_viec", "nha_moi", "di_bien", "di_lanh", "du_lich", "xe"]);

/**
 * Các chữ còn lại của câu sau khi bỏ phần khớp mẫu giỏ, giữ nguyên dấu ("đồ chơi cho mèo" → ["đồ", "chơi"]).
 * `contextOnly`: chỉ bỏ khi phần khớp là hoàn cảnh dùng ("balo đi học chống gù" → balo chống gù), còn lại giữ cả câu.
 */
export function templateRest(text: string, contextOnly = false): string[] {
  const words = text.normalize("NFC").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const folded = words.map(fold);
  const joined = folded.join(" ");
  const tpl = findTemplate(text, joined);
  if (!tpl) return [];
  if (contextOnly && !CONTEXT_ONLY.has(tpl.id)) return words;
  const cut = new Array<boolean>(joined.length).fill(false);
  for (const m of joined.matchAll(new RegExp(tpl.match.source, tpl.match.flags.replace("g", "") + "g")))
    for (let i = m.index; i < m.index + m[0].length; i++) cut[i] = true;
  const out: string[] = [];
  let pos = 0;
  words.forEach((w, i) => {
    if (!cut.slice(pos, pos + folded[i].length).some(Boolean)) out.push(w);
    pos += folded[i].length + 1;
  });
  return out;
}

export const TEMPLATE_IDS = T.map((x) => x.id);
