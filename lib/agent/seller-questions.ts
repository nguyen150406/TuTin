import type { CheckResult } from "@/lib/schema/check";
import { normalize } from "./match";

// Câu hỏi gửi shop trước khi mua (SAA-35, docs/03 mục 3.4 phần 4): 3 câu theo ngành hàng, sao chép 1 chạm.
// Soạn bằng code từ mẫu cố định (không qua model): câu hỏi không cần nguồn, nhưng không được bịa thông tin về món hàng.
// Ngành hàng đoán từ tên món; loại TryOn (quần áo, giày, túi, kính, đồng hồ) dùng nhóm thời trang.

export type QuestionGroup = "dien_tu" | "my_pham" | "suc_khoe" | "gia_dung" | "thoi_trang" | "khac";

// Thứ tự quan trọng: "đồng hồ thông minh" là điện tử, "máy massage" là gia dụng, "sữa rửa mặt" là mỹ phẩm (không phải sữa uống).
export const KEYWORDS: [QuestionGroup, RegExp][] = [
  ["my_pham", /\b(kem (duong|chong nang|tri|nen|mat)|serum|toner|sua rua mat|tay trang|son (moi|kem|duong|li|thoi)|mat na|nuoc hoa|phan (nuoc|ma|phu)|my pham|duong da|duong am|tinh chat|dau goi|sua tam|xit khoang|kem body)\b/],
  ["suc_khoe", /\b(vien uong|thuc pham (bao ve|chuc nang)|tpcn|vitamin|collagen|omega|canxi|bo gan|giam can|sua (bot|cong thuc|tang chieu cao)|men vi sinh|thao duoc|dong trung|nhan sam|hong sam|tinh dau ca|glucosamine|thuc pham bo sung|tri (benh|dut diem))\b/],
  ["dien_tu", /\b(tai nghe|dien thoai|iphone|samsung galaxy|laptop|may tinh|macbook|ipad|may tinh bang|cu sac|cap sac|bo sac|sac (nhanh|du phong|khong day)|pin du phong|loa|chuot|ban phim|man hinh|tivi|smart tv|camera|dong ho thong minh|smartwatch|apple watch|airpods|o cung|usb|the nho|router|wifi|may anh|tay cam|console|playstation|bluetooth)\b/],
  ["gia_dung", /\b(noi (chien|com|ap suat|lau|inox|chong dinh)|bo noi|chao|may (xay|ep|loc|hut|giat|say|rua|massage|pha|lam)|quat|bep|lo (vi song|nuong)|am (sieu toc|dun)|binh (giu nhiet|nuoc)|robot hut bui|ban ui|ban la|tu lanh|dieu hoa|may lanh|den (led|ngu|ban|hoc)|cay lau|hut bui|dao (bep|cat|thai)|bo dao|thot|hop dung)\b/],
  ["thoi_trang", /\b(ao|quan (jean|tay|short|au|kaki|dui|lot|ong)|vay|dam|giay|dep|sandal|tui|balo|vi da|kinh mat|gong kinh|mu|non|that lung|dong ho|khan|tat)\b/],
];

export function questionGroup(name: string, category: CheckResult["product"]["category"]): QuestionGroup {
  const n = normalize(name);
  for (const [g, re] of KEYWORDS) if (re.test(n)) return g;
  return category !== "khac" ? "thoi_trang" : "khac";
}

const QUESTIONS: Record<QuestionGroup, string[]> = {
  dien_tu: [
    "Shop ơi, máy này là hàng chính hãng phân phối tại Việt Nam hay hàng xách tay ạ? Hộp còn nguyên seal không ạ?",
    "Bảo hành bao lâu, bảo hành ở trung tâm của hãng hay ở shop ạ? Shop gửi giúp mình chính sách bảo hành nhé.",
    "Shop có xuất hóa đơn không ạ? Nếu máy lỗi trong 7 ngày đầu thì shop đổi máy mới thế nào ạ?",
  ],
  my_pham: [
    "Shop ơi, sản phẩm có hạn sử dụng đến khi nào ạ? Shop chụp giúp mình hạn in trên vỏ hộp nhé.",
    "Hàng nhập chính ngạch hay xách tay ạ? Có tem phụ tiếng Việt ghi tên nhà nhập khẩu không ạ?",
    "Nếu da mình bị kích ứng hoặc hàng không đúng mô tả thì shop có cho đổi trả không ạ?",
  ],
  suc_khoe: [
    "Shop ơi, sản phẩm có số giấy công bố của Bộ Y tế không ạ? Shop gửi giúp mình số đó để mình tra nhé.",
    "Hạn sử dụng đến khi nào ạ? Hộp có tem phụ tiếng Việt ghi nhà sản xuất / nhập khẩu không ạ?",
    "Shop ghi rõ giúp mình thành phần và cách dùng nhé. Sản phẩm này có dùng thay thuốc chữa bệnh được không ạ?",
  ],
  gia_dung: [
    "Shop ơi, model chính xác của sản phẩm là gì ạ? Có phiếu bảo hành chính hãng kèm theo không ạ?",
    "Bảo hành bao lâu, bảo hành tại nhà hay phải mang ra trung tâm ạ?",
    "Nếu giao tới bị móp méo hoặc không chạy thì shop đổi trả thế nào, ai trả phí gửi lại ạ?",
  ],
  thoi_trang: [
    "Shop ơi, shop gửi giúp mình bảng size có số đo thật (cm) của mẫu này nhé?",
    "Ảnh trên trang có phải ảnh shop tự chụp hàng thật không ạ? Màu ngoài có giống ảnh không ạ?",
    "Nếu không vừa thì shop có cho đổi size không, đổi trong bao nhiêu ngày ạ?",
  ],
  khac: [
    "Shop ơi, sản phẩm này là hàng chính hãng không ạ? Shop có giấy tờ nguồn gốc hoặc hóa đơn nhập hàng không ạ?",
    "Sản phẩm được bảo hành bao lâu, và bảo hành ở đâu ạ?",
    "Nếu hàng nhận được không đúng mô tả thì shop có cho đổi trả không, trong bao nhiêu ngày ạ?",
  ],
};

/** 3 câu hỏi theo ngành hàng; không có khi kết luận Đừng mua (khuyên không mua thì không gợi ý hỏi thêm). */
export function sellerQuestions(result: Pick<CheckResult, "verdict" | "product">): string[] | undefined {
  if (result.verdict === "dung_mua") return undefined;
  return QUESTIONS[questionGroup(result.product.name, result.product.category)];
}
