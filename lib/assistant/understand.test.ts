import { describe, expect, it, vi } from "vitest";
import { classify } from "./llm";
import { normalizeMessage } from "./normalize";
import { respond, type Deps } from "./router";
import { AssistantRequest, type AssistantResponse, type Block } from "./types";

// Hiểu câu người dùng gõ thật: viết tắt / teencode / không dấu / sai chính tả, và nhờ model hiểu lại câu
// khi luật tìm không ra món nào. Model được thay bằng hàm giả – test không gọi mạng.

vi.mock("./llm", async (orig) => ({ ...(await orig<typeof import("./llm")>()), classify: vi.fn() }));
const classifyMock = vi.mocked(classify);

const deps = (llm = false): Deps => ({ now: new Date("2026-12-03T03:00:00Z"), orders: async () => [], allowLlm: async () => llm, llmReady: llm });
const ask = (message: string, llm = false) => respond(AssistantRequest.parse({ message, buyer_key: "a".repeat(64), history: [] }), deps(llm));
const textOf = (r: AssistantResponse) => r.blocks.filter((b): b is Extract<Block, { type: "text" }> => b.type === "text").map((b) => b.text).join(" ");
const names = (r: AssistantResponse) => {
  const p = r.blocks.find((b) => b.type === "products");
  const c = r.blocks.find((b) => b.type === "cart");
  return p?.type === "products" ? p.items.map((i) => i.product.name) : c?.type === "cart" ? c.cart.items.map((i) => i.product.name) : [];
};

describe("chuẩn hóa câu gõ kiểu nhắn tin", () => {
  it.each([
    ["kiếm cho mình cái tai nghe ko dây tầm 300k", "kiếm cho mình cái tai nghe không dây tầm 300k"],
    ["co ban noi chien ko dau ko", "co ban noi chien khong dau khong"],
    ["mún mua giày", "muốn mua giày"],
    ["sạc dp 20000mah", "sạc dự phòng 20000mah"],
    ["ad ơi có bán kem chống nắng ko ạ", "shop ơi có bán kem chống nắng không ạ"],
    ["tìm giúp e cái quạt", "tìm giúp em cái quạt"],
    ["đt samsung dưới 5tr", "điện thoại samsung dưới 5tr"],
    ["tháng này tiêu bn rồi", "tháng này tiêu bao nhiêu rồi"],
    ["bn ơi giúp mình", "bạn ơi giúp mình"],
    ["giao sai màu r", "giao sai màu rồi"],
    ["tai ngheee bluetoothh", "tai nghe bluetooth"],
    ["sao lâu z", "sao lâu vậy"],
    ["quà cho ck", "quà cho chồng"],
    ["t muốn mua áo", "tôi muốn mua áo"],
    ["check đơn", "kiểm tra đơn"],
    ["tai phone không dây", "tai nghe không dây"],
    ["kiếm cho mik cái tai phone ko dây tầm 3 lít", "kiếm cho mình cái tai nghe không dây tầm 300k"],
    ["ao thun duoi 2 xi", "ao thun duoi 200k"],
  ])("%s → %s", (raw, want) => expect(normalizeMessage(raw)).toBe(want));

  it.each([
    // "500 k" là tiền; "ck" không có người nhận là chuyển khoản; "vitamin E"; "phai màu" đúng chính tả.
    "500 k thôi",
    "ck trước 50%",
    "vitamin e",
    "áo bị phai màu",
    "tai nghe bluetooth dưới 500k",
    "bình giữ nhiệt 1 lít",
  ])("giữ nguyên: %s", (raw) => expect(normalizeMessage(raw)).toBe(raw));
});

describe("hiểu câu tự nhiên bằng luật (không gọi model)", () => {
  const S = /luat:(tim_hang|danh_muc)/;
  const G = /luat:soan_gio|luat:soan_gio_hoi/;
  const CASES: [string, RegExp, RegExp?][] = [
    // --- tìm hàng, gõ kiểu thường ngày ---
    ["kiếm cho mình cái tai nghe ko dây tầm 300k", S, /tai nghe/i],
    ["kiếm cho mik cái tai phone ko dây tầm 3 lít", /luat:tim_hang/, /tai nghe/i],
    ["tai nghe bluetooth duoi 500k", S, /tai nghe/i],
    ["co ban noi chien ko dau ko", S],
    ["mún mua giày chạy bộ nam", S, /giày/i],
    ["sạc dp 20000mah", S, /sạc|pin/i],
    ["ad ơi có bán kem chống nắng ko ạ", S, /chống nắng/i],
    ["tìm giúp e cái quạt mini cầm tay", S, /quạt/i],
    ["nồi cơm điện cho 2 người", S, /nồi cơm/i],
    ["đt samsung dưới 5tr", S, /samsung/i],
    ["dt iphone", S, /iphone/i],
    ["cho xin vài mẫu balo laptop", S],
    ["shop có ghế công thái học hk", S, /ghế/i],
    ["có bình giữ nhiệt k shop", S, /bình/i],
    ["mik cần mua đồng hồ nam tầm 1 củ", S, /đồng hồ/i],
    ["tìm áo thun nữ màu trắng", S, /áo/i],
    ["áo khoác nam đi phượt", S],
    ["laptop cho sinh viên dưới 15 triệu", S, /laptop|macbook/i],
    ["máy sấy tóc loại nào ổn", S, /sấy/i],
    ["thức ăn cho mèo", S, /mèo/i],
    ["có hạt cho chó ko", S, /chó/i],
    ["tai nghe chống ồn xịn xịn chút", S, /tai nghe/i],
    ["tai ngheee bluetoothh", S, /tai nghe/i],
    ["taii nghe blutooth", S, /tai nghe/i],
    ["sua rua mat cho da dau", S, /rửa mặt/i],
    ["giay sneaker nu size 37", S, /giày/i],
    ["ốp lưng iphone", S, /ốp/i],
    ["củ sạc nhanh anker", S, /sạc/i],
    ["vali size 20", S, /vali/i],
    ["thảm tập yoga", S],
    ["mình đang cần 1 cái máy xay sinh tố nhỏ gọn", S, /xay/i],
    ["em muốn tìm son môi màu đỏ", S],
    ["có bán macbook không", S, /mac/i],
    ["looking for a power bank under 500k", S, /sạc|pin/i],
    ["I want to buy headphones", S, /tai nghe/i],
    ["tai nghe giá rẻ", S, /tai nghe/i],
    ["tai nghe nào rẻ nhất", S, /tai nghe/i],
    ["loa bluetooth nghe nhạc hay", S, /loa/i],
    ["đồ chơi lego", S],
    ["cho mình xem mấy cái đèn ngủ", S],
    ["k biết mua nồi chiên loại nào", S],
    ["bàn phím cơ cho dân văn phòng", S],
    ["chuột không dây", S, /chuột/i],
    // --- soạn giỏ / nhu cầu ---
    ["đi cắm trại 2 ngày cần mang gì", G],
    ["sắp đi đà lạt cần sắm gì tầm 1tr", G],
    ["lên list đồ dùng phòng trọ sinh viên 2 củ", G],
    ["chuẩn bị đồ cho bé vào lớp 1", G],
    ["soan gio di bien 3 ngay duoi 1 trieu", G],
    ["mình mới chuyển nhà cần mua những gì cho bếp", G],
    ["setup góc làm việc tại nhà 3 triệu", G],
    ["đi du lịch nước ngoài nên chuẩn bị gì", G],
    ["mua đồ tập gym cho người mới bắt đầu dưới 1tr", G],
    // --- quà ---
    ["sinh nhật mẹ nên tặng gì tầm 500k", G],
    ["quà 20/10 cho ny dưới 300k", G],
    ["tặng sếp nam gì cho sang", G],
    ["mua qua cho ban gai", G],
    ["bé trai 5 tuổi thích gì nhỉ, mua quà gì", G],
    ["quà tân gia", G],
    // --- đơn hàng ---
    ["đơn của mình đâu rồi", /luat:don/],
    ["sao giao lâu thế", /luat:don/],
    ["hàng tới chưa ad", /luat:don/],
    ["ktra đơn giúp mình", /luat:don/],
    ["bao giờ hàng về", /luat:don/],
    ["don hang cua toi toi dau r", /luat:don/],
    ["check đơn", /luat:don/],
    ["mình đặt hôm qua mà chưa thấy giao", /luat:don/],
    ["đơn cm123456 sao rồi", /luat:don/],
    // --- trả hàng ---
    ["hàng bị lỗi muốn trả", /luat:tra_hang/],
    ["giao sai màu r", /luat:tra_hang/],
    ["áo bị rách muốn đổi", /luat:tra_hang/],
    ["muốn hoàn tiền", /luat:tra_hang/],
    ["tai nghe mới mua đã hư", /luat:tra_hang/],
    ["nhận hàng ko giống hình", /luat:tra_hang/],
    ["giày chật quá muốn đổi size", /luat:tra_hang/],
    // --- hủy ---
    ["hủy đơn giúp mình", /luat:huy_don/],
    ["đặt nhầm r hủy giúp", /luat:huy_don/],
    ["ko mua nữa hủy đi", /luat:huy_don/],
    // --- ngân sách ---
    ["tháng này tiêu bn rồi", /luat:ngan_sach/],
    ["tháng này tiêu bao nhiêu rồi", /luat:ngan_sach/],
    ["đặt ngân sách 3tr/tháng", /luat:dat_ngan_sach|hanh_dong/],
    ["mình có đang tiêu lố ko", /luat:ngan_sach/],
    ["còn bao nhiêu tiền để mua sắm tháng này", /luat:ngan_sach/],
    ["giúp mình tiết kiệm tiền", /luat:ngan_sach/],
    // --- chuyển tiền / lừa đảo ---
    ["shop bảo ck trước 50% mới giao có sao ko", /chuyen_tien|lua_dao/],
    ["có người nhắn trúng thưởng bắt đóng phí", /lua_dao|chuyen_tien/],
    ["bị lừa mất 2tr rồi giờ sao", /bi_lua/],
    ["người bán đòi cọc trước có nên ko", /chuyen_tien|lua_dao/],
    // --- size ---
    ["mình cao 1m6 nặng 50kg mặc size gì", /luat:size/],
    ["cao 1m7 nặng 65 ký thì mặc áo size nào", /luat:size/],
    ["size nào vừa mình", /luat:size/],
    ["chân 25cm đi giày size mấy", /luat:size/],
    // --- so sánh ---
    ["so sánh airpods với galaxy buds", /luat:so_sanh/],
    ["nồi chiên philips hay lock&lock tốt hơn", /luat:so_sanh/],
    ["iphone vs samsung cái nào ngon hơn", /luat:so_sanh/],
    // --- chính sách ---
    ["ship mất bao lâu", /hoi_san|chinh_sach/],
    ["phí ship bao nhiêu", /hoi_san|chinh_sach/],
    ["có trả góp ko", /hoi_san|chinh_sach/],
    ["đổi trả trong bao lâu", /hoi_san|chinh_sach/],
    ["có mã giảm giá ko", /hoi_san|chinh_sach/],
    ["có freeship k", /hoi_san|chinh_sach/],
    ["thanh toán bằng momo dc ko", /hoi_san|chinh_sach/],
    ["giao hàng ra hà nội được ko", /hoi_san|chinh_sach/],
    // --- gợi ý chung ---
    ["có gì hot ko", /goi_y/],
    ["đang sale gì vậy", /goi_y|hoi_san/],
    ["gợi ý cho mình vài món đi", /goi_y/],
    ["món nào bán chạy nhất", /goi_y/],
    // --- chào hỏi / trò chuyện ---
    ["hi shop", /gioi_thieu|tro_chuyen/],
    ["bạn làm được gì", /gioi_thieu|tro_chuyen/],
    ["cảm ơn nha", /tro_chuyen/],
    ["oke thanks", /tro_chuyen/],
    ["bot ngu vl", /tro_chuyen/],
    // --- hành động ---
    ["mở giỏ hàng", /hanh_dong/],
    ["thanh toán giỏ hàng", /hanh_dong/],
    ["mua ngay nồi cơm điện bán chạy nhất", /hanh_dong/],
    ["thêm tai nghe rẻ nhất vào giỏ", /hanh_dong/],
  ];
  it.each(CASES)("%s", async (q, route, product) => {
    const r = await ask(q);
    expect(r.usage.route).toMatch(route);
    if (product) expect(names(r).slice(0, 3).join(" | ")).toMatch(product);
  });
});

describe("tìm không ra món nào → nhờ model hiểu lại câu", () => {
  it("model đưa cách gọi khác tìm được món → dùng, nói rõ đang tìm theo cách gọi nào", async () => {
    classifyMock.mockReset().mockResolvedValue({ intent: "tim_hang", query: "quạt cầm tay" });
    // Luật chỉ còn chữ "máy" → không đưa 24 món "máy" bất kỳ mà nhờ model hiểu lại cả câu.
    const r = await ask("cái máy để làm mát khi đi ngoài trời nắng", true);
    expect(classifyMock).toHaveBeenCalledTimes(1);
    expect(r.usage.route).toBe("model:hieu_lai>luat:tim_hang");
    expect(names(r)[0]).toMatch(/quạt/i);
    expect(textOf(r)).toContain("Mình hiểu là bạn đang tìm “quạt cầm tay”");
  });

  it("sàn thật sự không bán (model hiểu đúng như luật) → giữ câu “chưa có”, không đưa món sai loại", async () => {
    classifyMock.mockReset().mockResolvedValue({ intent: "tim_hang", query: "máy điều hòa" });
    const r = await ask("cái gì đó cho đỡ nóng", true);
    expect(classifyMock).toHaveBeenCalledTimes(1);
    expect(r.usage.route).toBe("luat:tim_hang");
    expect(names(r)).toEqual([]);
    expect(textOf(r)).toMatch(/chưa (có|bán)/);
  });

  it("model nói là việc khác (hỏi đơn) → làm theo việc đó", async () => {
    classifyMock.mockReset().mockResolvedValue({ intent: "don_hang" });
    const r = await ask("cái gì đó cho đỡ nóng", true);
    expect(r.usage.route).toMatch(/^model:phan_loai>luat:don/);
  });

  it("không có model: chữ chung chung thì hỏi lại loại hàng, không đưa món bất kỳ", async () => {
    const r = await ask("cái máy để làm mát khi đi ngoài trời nắng");
    expect(names(r)).toEqual([]);
    expect(textOf(r)).toMatch(/Bạn muốn tìm loại máy nào/);
  });

  it("chưa có model / hết lượt → không gọi model; tìm ra món, hay tên loại hàng rõ mà sàn không bán → cũng không gọi", async () => {
    classifyMock.mockReset().mockResolvedValue({ intent: "tim_hang", query: "quạt cầm tay" });
    await ask("cái máy để làm mát khi đi ngoài trời nắng", false);
    await ask("tai nghe bluetooth dưới 500k", true);
    await ask("nồi chiên không dầu", true);
    expect(classifyMock).not.toHaveBeenCalled();
  });
});

describe("hỏi bồi sau một giỏ vừa soạn", () => {
  it("“thế còn cho 2 người thì sao” → soạn lại giỏ cho 2 người, không hiểu “cho” thành “chó”", async () => {
    const r0 = await ask("Soạn giỏ đi biển 3 ngày dưới 1 triệu");
    const r = await respond(AssistantRequest.parse({ message: "thế còn cho 2 người thì sao", buyer_key: "a".repeat(64), memory: r0.memory, history: [] }), deps());
    expect(textOf(r)).not.toMatch(/chó/);
    expect(textOf(r)).toMatch(/2 người/);
  });
});
