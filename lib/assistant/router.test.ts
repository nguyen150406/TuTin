import { describe, expect, it } from "vitest";
import { PRODUCTS } from "@/lib/cho-mau/products";
import type { OrderView } from "@/lib/cho-mau/service";
import { respond } from "./router";
import { AssistantRequest, type AssistantResponse, type Block } from "./types";

// Trợ lý TuTin theo luật (không gọi model): mỗi câu đi đúng đường và trả đúng loại khối.

const now = new Date("2026-12-03T03:00:00Z");
const ago = (min: number) => new Date(now.getTime() - min * 60_000).toISOString();
const shirt = PRODUCTS.find((p) => p.cat === "thoi-trang" && p.options.some((o) => /size/i.test(o.name)))!;
const plain = PRODUCTS.find((p) => p.options.length === 0 && p.price > 100_000)!;

function order(over: Partial<OrderView>): OrderView {
  const p = over.product_id ? PRODUCTS.find((x) => x.id === over.product_id)! : plain;
  return {
    id: "cm100001", code: "CM100001", product_id: p.id, product: p.name, image: p.img, shop: "Tiệm Áo Mộc", cat: p.cat,
    price_vnd: p.price, quantity: 1, subtotal_vnd: p.price, shipping_vnd: 16_500, discount_vnd: 0, total_vnd: p.price + 16_500,
    shipping_method: "tieu_chuan", payment_method: "vi_mo_phong", variant: [], return_days: 7, ordered_at: "2026-12-03",
    created_at: ago(0.2), delivered_at: "2026-12-03", return_until: "2026-12-10", status: "cho_xac_nhan", status_label: "Chờ shop xác nhận",
    steps: [], can_cancel: true, received: false, returnable: false, sample: false, ...over,
  };
}

const ORDERS = [
  order({}),
  order({ id: "cm100002", code: "CM100002", created_at: ago(30), status: "da_giao", status_label: "Giao hàng thành công", can_cancel: false, returnable: true }),
  order({ id: "cm24051", code: "CM24051", created_at: ago(60 * 24 * 3), status: "da_giao", status_label: "Giao hàng thành công", can_cancel: false, returnable: true, sample: true, received: true }),
];

const deps = { now, orders: async () => ORDERS, allowLlm: async () => false, llmReady: false };
const ask = (message: string, extra: Partial<AssistantRequest> = {}) => respond(AssistantRequest.parse({ message, buyer_key: "a".repeat(64), ...extra }), deps);
const types = (r: AssistantResponse) => r.blocks.map((b) => b.type);
const block = <T extends Block["type"]>(r: AssistantResponse, t: T) => r.blocks.find((b): b is Extract<Block, { type: T }> => b.type === t);
const textOf = (r: AssistantResponse) => r.blocks.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n");

describe("TuTin – nhận diện ý định bằng luật (0 lượt model)", () => {
  const cases: [string, string, Block["type"]?][] = [
    ["chào", "luat:gioi_thieu", "suggest"],
    ["tìm tai nghe bluetooth dưới 500k", "luat:tim_hang", "products"],
    ["nồi chiên không dầu", "luat:tim_hang"],
    ["soạn giỏ đi cắm trại 2 người dưới 1,5 triệu", "luat:soan_gio", "cart"],
    ["quà sinh nhật cho mẹ tầm 500k", "luat:soan_gio", "cart"],
    ["soạn giỏ", "luat:soan_gio_hoi", "suggest"],
    ["mình cao 1m65 nặng 55kg nên mặc size gì", "luat:size"],
    ["đơn CM100001 sao rồi", "luat:don", "orders"],
    ["hủy đơn CM100001", "luat:huy_don", "actions"],
    ["hàng giao sai, muốn trả", "luat:tra_hang", "orders"],
    ["đơn CM100002 giao sai màu, muốn trả", "luat:tra_hang", "check"],
    ["đã nhận được hàng", "luat:da_nhan", "actions"],
    ["tháng này tôi tiêu bao nhiêu", "luat:ngan_sach", "budget"],
    ["đặt ngân sách 3 triệu mỗi tháng", "luat:dat_ngan_sach", "actions"],
    ["shop bắt chuyển khoản trước có sao không", "luat:chuyen_tien"],
    ["Shop nhắn: chuyển khoản trước 500k vào STK 0123456789 để giữ hàng, ưu đãi chỉ hôm nay", "kiem_chung:chuyen_tien", "check"],
    ["https://tiki.vn/abc-p123.html có uy tín không", "kiem_chung:link", "check"],
    ["mở giỏ hàng", "hanh_dong:mo_trang", "do"],
    ["mua ngay tai nghe rẻ nhất dưới 300k", "hanh_dong:mua_ngay", "checkout"],
    ["so sánh tai nghe dưới 500k", "luat:so_sanh", "compare"],
    ["thời tiết hôm nay thế nào", "luat:ngoai_pham_vi"],
    ["kem chống nắng cho da dầu", "luat:tim_hang", "products"],
    // Gọi tên một loại hàng cụ thể thì tìm hàng, không soạn cả giỏ theo mẫu ("mèo", "đi học").
    ["đồ chơi cho mèo", "luat:tim_hang"],
    ["balo đi học chống gù", "luat:tim_hang", "products"],
    ["đồ cho mèo", "luat:soan_gio", "suggest"],
    ["đồ cho xe máy", "luat:soan_gio", "suggest"],
  ];
  for (const [msg, route, type] of cases)
    it(`${msg} → ${route}`, async () => {
      const r = await ask(msg);
      expect(r.usage.route).toBe(route);
      expect(r.usage.llm_calls).toBe(0);
      if (type) expect(types(r)).toContain(type);
    });
});

describe("TuTin – chất lượng tìm hàng và soạn giỏ", () => {
  it("balo chống gù: tìm ra đúng ba lô chống gù, sàn chưa bán đồ chơi cho mèo thì nói thật", async () => {
    const r = await ask("balo đi học chống gù");
    expect(block(r, "products")!.items[0].product.name.toLowerCase()).toContain("chống gù");
    const m = await ask("đồ chơi cho mèo");
    expect(block(m, "cart")).toBeUndefined();
    expect(textOf(m)).toMatch(/chưa bán “đồ chơi cho mèo”/i);
    const buy = await ask("mua ngay balo đi học chống gù");
    expect(block(buy, "checkout")!.lines[0].product.name.toLowerCase()).toContain("chống gù");
  });

  it("không lấy phụ kiện thay cho món chính, không lẫn chữ bỏ dấu (hồ ≠ hố, gối ≠ gói)", async () => {
    const r = await ask("tìm đồng hồ thông minh");
    const names = block(r, "products")!.items.map((i) => i.product.name.toLowerCase());
    expect(names.every((n) => n.includes("đồng hồ"))).toBe(true);
    const buy = await ask("mua ngay tai nghe rẻ nhất dưới 300k");
    expect(block(buy, "checkout")!.lines[0].product.name.toLowerCase()).toMatch(/^tai nghe/);
  });

  it("sàn không bán thì nói thẳng, không thêm nhầm món khác vào giỏ", async () => {
    const r = await ask("thêm bình giữ nhiệt vào giỏ");
    expect(types(r)).not.toContain("do");
    expect(textOf(r)).toContain("chưa bán “bình giữ nhiệt”");
  });

  it("giỏ soạn không vượt ngân sách, mỗi món một vị trí, có món thay thế", async () => {
    for (const msg of ["soạn giỏ đi cắm trại 2 người dưới 1,5 triệu", "mua đồ cho bé 2 tuổi 1tr", "đồ tập gym cho nữ 800k", "chuẩn bị đi học lại, có 300k"]) {
      const c = block(await ask(msg), "cart")!.cart;
      expect(c.total).toBeLessThanOrEqual(c.budget!);
      expect(c.items.length).toBeGreaterThanOrEqual(3);
      expect(new Set(c.items.map((i) => i.product.id)).size).toBe(c.items.length);
      expect(c.items.some((i) => i.alternatives.length > 0)).toBe(true);
    }
  });

  it("đồ cho bé không lẫn băng vệ sinh; nhà mới không lẫn giá vòi sen", async () => {
    const be = block(await ask("mua đồ cho bé 2 tuổi 1tr"), "cart")!.cart;
    expect(be.items.some((i) => /băng vệ sinh/i.test(i.product.name))).toBe(false);
    const nha = block(await ask("mình mới chuyển nhà, cần sắm đồ cơ bản tầm 2 triệu"), "cart")!.cart;
    expect(nha.items.some((i) => /vòi hoa sen/i.test(i.product.name))).toBe(false);
  });

  it("chưa nói ngân sách: hỏi ngân sách; có ngân sách tháng thì dùng phần còn lại", async () => {
    const r = await ask("soạn giỏ đi cắm trại");
    expect(types(r)).toEqual(["text", "suggest"]);
    const withBudget = await ask("soạn giỏ đi cắm trại", { budget: { monthly: 3_000_000 } });
    const c = block(withBudget, "cart")!.cart;
    expect(c.budget_source).toBe("monthly");
    expect(c.total).toBeLessThanOrEqual(3_000_000);
  });
});

describe("TuTin – làm việc từ đầu đến cuối", () => {
  it("soạn giỏ → 'đặt luôn giỏ này' ra phiếu đặt hàng đủ món", async () => {
    const r1 = await ask("soạn giỏ đi cắm trại 2 người dưới 1,5 triệu");
    const r2 = await ask("đặt luôn giỏ này", { memory: r1.memory });
    const co = block(r2, "checkout")!;
    expect(co.lines.length).toBe(block(r1, "cart")!.cart.items.length);
    const r3 = await ask("thêm hết vào giỏ", { memory: r1.memory });
    expect(block(r3, "do")!.action.kind).toBe("add_to_cart");
  });

  it("tìm → 'rẻ hơn' → 'mua món 2' dùng đúng danh sách vừa hiện", async () => {
    const r1 = await ask("tìm tai nghe bluetooth");
    const r2 = await ask("rẻ hơn", { memory: r1.memory });
    const shown = block(r2, "products")!.items;
    expect(Math.max(...shown.map((i) => i.product.price))).toBeLessThanOrEqual(Math.max(...block(r1, "products")!.items.map((i) => i.product.price)));
    const r3 = await ask("mua món 2", { memory: r2.memory });
    expect(block(r3, "checkout")!.lines[0].product.id).toBe(shown[1].product.id);
  });

  it("đang xem áo có size + hồ sơ số đo → thêm vào giỏ tự chọn size", async () => {
    const r = await ask("thêm vào giỏ", { context: { page: "product", product_id: shirt.id }, profile: { gender: "nam", height_cm: 172, weight_kg: 66 } });
    const d = block(r, "do");
    if (d && d.action.kind === "add_to_cart") expect(Object.keys(d.action.lines[0].options).length).toBe(shirt.options.length);
    else expect(types(r)).toContain("suggest");
  });

  it("thanh toán giỏ: dùng các dòng đang chọn, gợi ý mã có lợi", async () => {
    const r = await ask("thanh toán giỏ hàng", { cart: [{ product_id: plain.id, options: {}, quantity: 2, selected: true }] });
    const co = block(r, "checkout")!;
    expect(co.from_cart).toBe(true);
    expect(co.lines[0].quantity).toBe(2);
  });

  it("mua lại đơn cũ đúng món", async () => {
    const r = await ask("mua lại đơn CM100002");
    expect(block(r, "checkout")!.lines[0].product.id).toBe(ORDERS[1].product_id);
  });

  it("đặt ngân sách thấp rồi mua: phiếu đặt hàng cảnh báo vượt ngân sách", async () => {
    const r = await ask(`mua ngay ${plain.name.split(" ").slice(0, 4).join(" ")}`, { budget: { monthly: 100_000 } });
    const co = block(r, "checkout");
    if (co) expect(co.budget_note ?? "").toMatch(/vượt|⚠/);
  });

  it("đơn mẫu không tính vào chi tiêu tháng", async () => {
    const r = await ask("tháng này tôi tiêu bao nhiêu");
    const b = block(r, "budget")!;
    expect(b.state.spent).toBe(ORDERS[0].total_vnd + ORDERS[1].total_vnd);
  });
});

describe("TuTin – trả hàng qua chat", () => {
  it("chip 'Đơn … giao sai màu' đủ ý → chạy kiểm tra và soạn yêu cầu (không hỏi lại)", async () => {
    const r = await ask("Đơn CM100002 giao sai màu");
    expect(types(r)).toContain("check");
    const c = block(r, "check")!;
    expect(c.hints).toMatchObject({ task: "sau_mua", cho_mau_order: "cm100002", order_paid: true });
    const vague = await ask("Đơn CM100002 muốn trả hàng");
    expect(types(vague)).toEqual(["text", "suggest"]);
  });
});

describe("Đọc số tiền trong câu", async () => {
  const { budgetOf, parseMoney } = await import("./parse");
  it.each([
    ["tầm 500k", 500_000],
    ["khoảng 1 triệu rưỡi", 1_500_000],
    ["2 củ rưỡi", 2_500_000],
    ["hai triệu", 2_000_000],
    ["dưới 1tr5", 1_500_000],
    ["5 trăm k thôi", 500_000],
    ["trăm rưỡi", undefined],
    ["1 trăm rưỡi", 150_000],
    ["800 ngàn", 800_000],
    ["800 ngan", 800_000],
    ["1.200.000đ", 1_200_000],
    ["1,5 triệu", 1_500_000],
    ["2 người 3 ngày", undefined],
  ])("%s", (s, v) => expect(budgetOf(s)).toBe(v));
  it("khoảng giá", () => expect(parseMoney("từ 200k đến 500k")).toEqual({ min: 200_000, max: 500_000 }));
});

describe("TuTin – trang sản phẩm", () => {
  const cooker = PRODUCTS.find((p) => p.id === "278720408")!;
  const ctx = { context: { page: "product" as const, product_id: cooker.id } };
  it("“có hẹn giờ không” không bị hiểu là giỏ hàng", async () => {
    const r = await ask("có hẹn giờ nấu không", ctx);
    expect(r.usage.route).not.toBe("luat:gio");
  });
  it("“so với loại khác thì sao” → bảng so sánh với món tương tự", async () => {
    const r = await ask("so với loại khác thì sao", ctx);
    expect(r.usage.route).toBe("luat:so_sanh");
    expect(block(r, "compare")?.items[0].id).toBe(cooker.id);
  });
  it("gõ không dấu “gio hang” vẫn là giỏ", async () => {
    const r = await ask("xem gio hang dung ma nao loi nhat");
    expect(r.usage.route).toBe("luat:gio");
  });
});

describe("TuTin – hội thoại nhiều lượt", () => {
  // Gửi lần lượt như trình duyệt: memory của lượt trước (không có thì giữ cái cũ), lịch sử 8 câu gần nhất.
  async function chat(...msgs: string[]) {
    let memory: AssistantRequest["memory"];
    const out: AssistantResponse[] = [];
    for (const m of msgs) {
      const r = await ask(m, { memory });
      memory = r.memory ?? memory;
      out.push(r);
    }
    return out;
  }
  it("hết món “loại khác” thì nói đã xem hết, “so sánh món 1 và 2” vẫn so đúng danh sách vừa thấy", async () => {
    const [, cheaper, other, cmp] = await chat("tìm tai nghe bluetooth dưới 500k", "rẻ hơn", "loại khác", "so sánh món 1 và 2");
    expect(textOf(other)).toMatch(/không còn/);
    expect(textOf(other)).not.toMatch(/chưa bán/);
    const ids = block(cheaper, "products")!.items.slice(0, 2).map((i) => i.product.id);
    expect(block(cmp, "compare")!.items.map((i) => i.id)).toEqual(ids);
  });
  it("“chọn loại tốt hơn” chỉ nâng ngân sách 1,5 lần, không thành “không giới hạn”", async () => {
    const [, first, better] = await chat("quà cho mẹ", "500k", "chọn loại tốt hơn");
    expect(block(first, "cart")!.cart.budget).toBe(500_000);
    expect(block(better, "cart")!.cart.budget).toBe(750_000);
  });
  it("sửa giỏ bằng lời: bỏ / đổi / thêm; sàn chưa bán thì nói thật, không thêm bừa", async () => {
    const [c0, drop, swap, addNo, addOk] = await chat("soạn giỏ đi cắm trại 2 người 2 triệu", "bỏ ghế", "đổi bếp khác", "thêm đèn pin", "thêm kem chống nắng");
    const slots = (r: AssistantResponse) => block(r, "cart")!.cart.items.map((i) => i.slot);
    const bep = (r: AssistantResponse) => block(r, "cart")!.cart.items.find((i) => /bếp/i.test(i.slot))?.product.id;
    expect(slots(c0).some((x) => /ghế/i.test(x))).toBe(true);
    expect(slots(drop).some((x) => /ghế/i.test(x))).toBe(false);
    expect(textOf(drop)).toMatch(/Đã bỏ/);
    expect(bep(swap)).not.toBe(bep(drop));
    expect(textOf(swap)).toMatch(/Đã đổi/);
    expect(textOf(addNo)).toMatch(/chưa bán “đèn pin”/);
    expect(block(addOk, "cart")!.cart.items.some((i) => i.product.name.toLowerCase().includes("kem chống nắng"))).toBe(true);
    expect(block(addOk, "cart")!.cart.total).toBeLessThanOrEqual(2_000_000);
  });
  it("“đổi món 1”, “bỏ món 2” theo thứ tự trong giỏ; các món khác giữ nguyên", async () => {
    const [c0, swap, drop, none] = await chat("quà sinh nhật cho bạn gái 500k", "đổi món 1", "bỏ món 2", "xóa món thứ 9");
    const ids = (r: AssistantResponse) => block(r, "cart")!.cart.items.map((i) => i.product.id);
    const a = ids(c0);
    const b = ids(swap);
    expect(b[0]).not.toBe(a[0]);
    expect(b.slice(1)).toEqual(a.slice(1));
    expect(ids(drop)).toEqual([b[0], ...b.slice(2)]);
    expect(textOf(none)).toMatch(/không có món 9/);
  });
  it("duyệt “đồ nữ” rồi “rẻ hơn” / “loại khác”: vẫn là đồ nữ, không lặp món đã xem", async () => {
    const [first, cheaper, other, other2] = await chat("đồ nữ", "rẻ hơn", "loại khác", "loại khác");
    const seen = new Set<string>();
    for (const r of [first, cheaper, other, other2]) {
      for (const i of block(r, "products")?.items ?? []) {
        expect(/(?<![\p{L}])nam(?![\p{L}])/u.test(i.product.name.toLowerCase()) && !/nữ|unisex/iu.test(i.product.name)).toBe(false);
        if (r !== cheaper) {
          expect(seen.has(i.product.id)).toBe(false);
          seen.add(i.product.id);
        }
      }
    }
  });
  it("lọc tiếp danh sách vừa tìm: “cái nào chống ồn”, “loại không dây”, “size 37”, “màu trắng”", async () => {
    const [, anc] = await chat("tìm tai nghe", "cái nào chống ồn");
    expect(textOf(anc)).toMatch(/“tai nghe” có ghi “chống ồn”/);
    const [, wl] = await chat("tìm tai nghe", "loại không dây");
    const wln = block(wl, "products")!.items.map((i) => i.product.name.toLowerCase());
    expect(wln.length).toBeGreaterThan(0);
    expect(wln.some((n) => n.includes("có dây"))).toBe(false);
    const [, s37, white] = await chat("tìm giày nữ", "size 37", "màu trắng");
    expect(textOf(s37)).toMatch(/có cỡ 37/);
    expect(block(s37, "products")!.items.every((i) => PRODUCTS.find((p) => p.id === i.product.id)!.options.some((o) => o.values.some((x) => /\b37\b/.test(x.label))))).toBe(true);
    expect(textOf(white)).toMatch(/màu trắng/);
  });
  it("“cái nào rẻ nhất / tốt nhất” xếp lại đúng các món đang xem; “cái thứ 2 có tốt không” đánh giá đúng món 2", async () => {
    const [first, cheap] = await chat("áo thun nam", "cái nào rẻ nhất");
    const ids = new Set(block(first, "products")!.items.map((i) => i.product.id));
    const prices = block(cheap, "products")!.items.map((i) => i.product.price);
    expect(block(cheap, "products")!.items.every((i) => ids.has(i.product.id))).toBe(true);
    expect(prices).toEqual([...prices].sort((a, b) => a - b));
    const [list, ev] = await chat("tìm nồi cơm điện", "cái thứ 2 có tốt không");
    expect(ev.usage.route).toBe("luat:danh_gia_nhanh");
    const second = block(list, "products")!.items[1].product.id;
    expect(JSON.stringify(ev.blocks)).toContain(second);
  });
  it("giỏ quà: nói thêm tuổi người nhận → soạn lại cho đúng người, giữ ngân sách", async () => {
    const [, , older] = await chat("quà cho mẹ", "500k", "mẹ mình 60 tuổi");
    expect(older.usage.route).toBe("luat:soan_gio");
    expect(block(older, "cart")!.cart.recipient).toBe("mẹ 60 tuổi");
    expect(block(older, "cart")!.cart.budget).toBe(500_000);
  });
  it("nói số đo ngay sau khi tìm áo → chọn size cho món vừa xem, không đem số đo đi tìm hàng", async () => {
    const [, size] = await chat("áo thun nam", "mình cao 1m70 nặng 65kg");
    expect(size.usage.route).toBe("luat:size");
  });
});

describe("TuTin – các câu người dùng thật hay gõ", () => {
  const names = (r: AssistantResponse) => block(r, "products")?.items.map((i) => i.product.name.toLowerCase()) ?? [];
  it("trên trang sản phẩm: hỏi phân loại trả lời từ bảng phân loại; hỏi số đo vẫn là chọn size", async () => {
    const sized = PRODUCTS.find((p) => p.options.some((o) => /size/i.test(o.name) && o.values.some((x) => x.label === "XL")))!;
    const on = { context: { page: "product" as const, product_id: sized.id } };
    const yes = await ask("có size XL không", on);
    expect(yes.usage.route).toBe("luat:phan_loai");
    expect(textOf(yes)).toMatch(/^Có, món này có size XL/);
    const no = await ask("có size 9XL không", on);
    expect(textOf(no)).toMatch(/không có size “9XL”/);
    expect((await ask("mình cao 1m75 nặng 70kg lấy size gì", on)).usage.route).toBe("luat:size");
  });
  it("trên trang sản phẩm: “có cái nào rẻ hơn không” → món cùng loại rẻ hơn, không đi tìm chữ “hơn”", async () => {
    const ear = PRODUCTS.find((p) => /^tai nghe bluetooth/i.test(p.name) && p.price > 400_000)!;
    const r = await ask("có cái nào rẻ hơn không", { context: { page: "product", product_id: ear.id } });
    expect(r.usage.route).toBe("luat:re_hon");
    const items = block(r, "products")!.items;
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((i) => i.product.price < ear.price && /tai nghe/i.test(i.product.name))).toBe(true);
  });
  it("soạn giỏ: ký túc xá → đồ phòng ở; đi phượt → đồ đi xe máy; bé sơ sinh không có đồ chơi lắp ráp / xe", async () => {
    const ktx = block(await ask("sinh viên năm nhất ở ký túc xá 2 triệu"), "cart")!.cart;
    expect(ktx.need).toMatch(/phòng trọ/);
    const trip = block(await ask("đi phượt xe máy 800k"), "cart")!.cart;
    expect(trip.need).toMatch(/đi xe/);
    expect(trip.total).toBeLessThanOrEqual(800_000);
    const baby = block(await ask("đồ cho em bé sơ sinh 2 triệu"), "cart")!.cart;
    expect(baby.items.some((i) => /robot|xếp hình|đất nặn|xe buýt|điều khiển/iu.test(i.product.name))).toBe(false);
  });
  it("chữ ghép không lẫn: “sữa cho bé” không ra sữa tắm / keo sữa; “sạc nhanh iphone” ra củ sạc (không gọi là đồ dùng kèm)", async () => {
    expect(names(await ask("sữa cho bé")).some((x) => /sữa tắm|keo sữa|bỉm sữa/.test(x))).toBe(false);
    const ch = await ask("sạc nhanh iphone");
    expect(names(ch)[0]).toMatch(/sạc/);
    expect(textOf(ch)).not.toMatch(/dùng kèm/);
    // Thêm món "cùng loại" chỉ trong cùng danh mục: đồng hồ thông minh không kèm đồng hồ để bàn.
    expect(names(await ask("đồng hồ thông minh")).some((x) => /để bàn|bấm giờ/.test(x))).toBe(false);
  });
  it("“balo” không ra “áo ba lỗ”; gõ đúng “áo ba lỗ” vẫn ra; “balo cho học sinh” đưa balo học sinh lên đầu", async () => {
    expect(names(await ask("balo")).some((x) => x.includes("ba lỗ"))).toBe(false);
    expect(names(await ask("áo ba lỗ nam")).some((x) => x.includes("ba lỗ"))).toBe(true);
    expect(names(await ask("balo cho học sinh"))[0]).toMatch(/học sinh/);
  });
  it("tắt ngân sách / bỏ hạn mức mục bằng lời → nút làm luôn; chưa đặt thì nói rõ", async () => {
    const budget = { monthly: 3_000_000, cats: { "an-vat": 500_000 } };
    expect(block(await ask("xóa ngân sách", { budget }), "actions")!.items[0].action).toEqual({ kind: "clear_budget", cat: undefined });
    expect(block(await ask("bỏ hạn mức ăn vặt", { budget }), "actions")!.items[0].action).toEqual({ kind: "clear_budget", cat: "an-vat" });
    expect(textOf(await ask("xóa ngân sách"))).toMatch(/chưa đặt ngân sách/);
    expect(textOf(await ask("tôi tiêu nhiều nhất vào đâu", { budget }))).toMatch(/Chi nhiều nhất cho mục/);
  });
  it("“chuyển cọc qua ví … giữ hàng” là tin đòi chuyển tiền, không phải tìm hàng", async () => {
    expect((await ask("shop nhắn: anh chuyển cọc 500k qua momo 0987654321 em giữ hàng nhé")).usage.route).toMatch(/chuyen_tien/);
    expect((await ask("bên bán bảo chuyển trước 50% mới gửi hàng")).usage.route).toMatch(/chuyen_tien/);
  });
  it("hỏi về sàn / dữ liệu / cách đặt hàng / liên hệ shop → trả lời bằng luật, 0 model", async () => {
    for (const q of ["sàn này có thật không", "tiền có bị trừ thật không", "dữ liệu của tôi có an toàn không", "làm sao để đặt hàng", "liên hệ shop", "xóa lịch sử chat"]) {
      const r = await ask(q);
      expect(r.usage.route).toBe("luat:hoi_san");
      expect(r.usage.llm_calls).toBe(0);
    }
    expect(textOf(await ask("sàn này có thật không"))).toMatch(/không trừ tiền/);
  });
  it("“giao tới Hà Nội mất mấy ngày”, “đổi địa chỉ giao hàng”, “vừa nhận hàng rồi” đi đúng việc", async () => {
    expect((await ask("giao tới Hà Nội mất mấy ngày")).usage.route).toBe("luat:chinh_sach");
    const addr = await ask("đổi địa chỉ giao hàng");
    expect(addr.usage.route).toBe("luat:chinh_sach");
    expect(textOf(addr)).toMatch(/Địa chỉ giao hàng/);
    expect((await ask("tôi vừa nhận hàng rồi")).usage.route).toBe("luat:da_nhan");
  });
  it("“gợi ý cho mình”, “có gì hot”, “deal hôm nay” → gợi ý bằng luật, mỗi danh mục một món, giá dễ mua", async () => {
    for (const q of ["gợi ý cho mình vài món", "có gì hot", "deal hôm nay"]) {
      const r = await ask(q);
      expect(r.usage.route).toBe("luat:goi_y");
      const items = block(r, "products")!.items;
      expect(items.length).toBeGreaterThanOrEqual(4);
      expect(new Set(items.map((i) => i.product.cat)).size).toBe(items.length);
      expect(items.every((i) => i.product.price <= 3_000_000)).toBe(true);
    }
    const deal = block(await ask("deal hôm nay"), "products")!.items;
    expect(deal.every((i) => (i.product.list_price ?? 0) > i.product.price)).toBe(true);
  });
  it("gợi ý theo giới tính nói trong câu: nữ không ra món ghi “nam” (trừ món unisex)", async () => {
    const r = await ask("mình nữ 25 tuổi nên mua gì");
    expect(r.usage.route).toBe("luat:goi_y");
    const n = names(r);
    expect(n.some((x) => /(?<![\p{L}])nữ(?![\p{L}])/u.test(x))).toBe(true);
    expect(n.filter((x) => /(?<![\p{L}])nam(?![\p{L}])/u.test(x) && !/nữ|unisex/u.test(x))).toEqual([]);
  });
  it("“gợi ý đồ cho nam”, “đồ nữ” → mục thời trang đúng giới tính, không ra “cờ vua có nam châm”", async () => {
    const men = await ask("gợi ý đồ cho nam");
    expect(men.usage.route).toBe("luat:danh_muc");
    expect(block(men, "products")!.items.every((i) => i.product.cat === "thoi-trang")).toBe(true);
    expect(names(men).filter((x) => /(?<![\p{L}])nữ(?![\p{L}])/u.test(x) && !/nam|unisex/u.test(x))).toEqual([]);
    const women = names(await ask("cho mình xem đồ nữ"));
    expect(women.filter((x) => /(?<![\p{L}])nam(?![\p{L}])/u.test(x) && !/nữ|unisex/u.test(x))).toEqual([]);
  });
  it("gõ sai chính tả (“tai ngje bluetooth”) → tự sửa và nói rõ đã hiểu là gì", async () => {
    const r = await ask("tai ngje bluetooth");
    expect(r.usage.route).toBe("luat:tim_hang");
    expect(textOf(r)).toMatch(/Mình hiểu là “tai nghe bluetooth”/);
    expect(names(r).every((x) => x.includes("tai nghe"))).toBe(true);
  });
  it("gõ tiếng Anh (“headphone”, “power bank”) vẫn ra đúng loại hàng", async () => {
    expect(names(await ask("headphone")).some((x) => x.includes("tai nghe"))).toBe(true);
    expect(names(await ask("power bank")).some((x) => x.includes("sạc dự phòng"))).toBe(true);
  });
  it("“tai nghe bán chạy nhất” là tìm tai nghe xếp theo lượt bán, không phải duyệt cả danh mục", async () => {
    const r = await ask("tai nghe bán chạy nhất");
    expect(r.usage.route).toBe("luat:tim_hang");
    const sold = block(r, "products")!.items.map((i) => i.product.sold);
    expect(sold).toEqual([...sold].sort((a, b) => b - a));
  });
  it("quà cho sếp: giỏ quà công sở, không có gấu bông; “năm mới” không bị hiểu là sếp nam", async () => {
    const r = await ask("quà tặng sếp nam tầm 1 triệu");
    const cart = block(r, "cart")!.cart;
    expect(cart.need).toMatch(/sếp/);
    expect(cart.items.some((i) => /gấu bông/i.test(i.product.name))).toBe(false);
  });
  it("mẫu giỏ khớp trọn từ: “bình giữ nhiệt nào tốt” không thành giỏ đi xe (“o to” trong “nào tốt”)", async () => {
    const r = await ask("bình giữ nhiệt nào tốt");
    expect(r.usage.route).toBe("luat:tim_hang");
    expect(textOf(r)).not.toMatch(/đi xe/);
  });
  it("đi Đà Lạt → giỏ du lịch bằng luật, 0 model", async () => {
    const r = await ask("chuẩn bị đi Đà Lạt 3 ngày 2 đêm khoảng 2 triệu");
    expect(r.usage.route).toBe("luat:soan_gio");
    expect(block(r, "cart")!.cart.total).toBeLessThanOrEqual(2_000_000);
  });
  it("hỏi chính sách sàn (mã giảm, phí giao, hạn trả, thanh toán) trả lời bằng luật, đúng bảng giá", async () => {
    const vc = await ask("mã giảm giá nào đang có");
    expect(vc.usage.route).toBe("luat:chinh_sach");
    expect(textOf(vc)).toMatch(/CHOMAU10/);
    expect(textOf(await ask("phí ship bao nhiêu"))).toMatch(/16\.500đ/);
    expect(textOf(await ask("được trả hàng trong mấy ngày"))).toMatch(/15 ngày/);
    expect(textOf(await ask("thanh toán bằng gì"))).toMatch(/trả khi nhận hàng/);
    expect(textOf(await ask("Chính sách khác của sàn"))).toMatch(/Trả hàng: 15 ngày/);
    // Gọi tên món kèm chữ khuyến mãi là tìm hàng, không phải hỏi chính sách.
    const s = await ask("tai nghe freeship");
    expect(s.usage.route).toBe("luat:tim_hang");
    expect(textOf(s)).toMatch(/khớp “tai nghe”/);
    expect(textOf(await ask("tìm tai nghe đang giảm giá"))).toMatch(/giảm nhiều nhất trước/);
  });
  it("quà sinh nhật cho bé không cần chữ “cho”; quà cho mẹ 60 tuổi không có túi chườm đau bụng kinh", async () => {
    expect(textOf(await ask("con trai 5 tuổi sinh nhật nên mua gì"))).toMatch(/đồ chơi/);
    const cart = block(await ask("mua quà cho mẹ 60 tuổi tầm 500k"), "cart")!.cart;
    expect(cart.items.some((i) => /kinh/i.test(i.product.name))).toBe(false);
  });
  it("kem chống nắng không lẫn mũ / khẩu trang chống nắng", async () => {
    const n = names(await ask("có kem chống nắng nào cho da dầu không"));
    expect(n.length).toBeGreaterThan(0);
    expect(n.every((x) => x.includes("kem chống nắng"))).toBe(true);
  });
  it("số đo kỹ thuật không bị đọc thành tiền; “ông bà” không bị hiểu là “bố”", async () => {
    expect(textOf(await ask("sạc dự phòng 20000mah"))).not.toMatch(/khoảng giá/);
    expect(block(await ask("quà tết cho ông bà 2 triệu"), "cart")!.cart.need).toMatch(/ông bà/);
    expect(block(await ask("quà cho bà ngoại 1 triệu"), "cart")!.cart.need).toMatch(/bà$/);
    expect(block(await ask("qua cho ba 500k"), "cart")!.cart.need).toMatch(/bố/);
  });
  it("“đồ dùng nhà bếp … 3 triệu” là nhu cầu → soạn giỏ; “bàn phím cơ cho dân văn phòng” → tìm bàn phím", async () => {
    expect((await ask("đồ dùng nhà bếp cho người mới ra ở riêng 3 triệu")).usage.route).toBe("luat:soan_gio");
    const n = names(await ask("bàn phím cơ cho dân văn phòng"));
    expect(n.length).toBeGreaterThan(0);
    expect(n.every((x) => x.includes("bàn phím"))).toBe(true);
  });
  it("gần đúng thì không đưa món khác loại; mua cho bé thì lọc đồ dành cho bé hoặc nói thật", async () => {
    expect(names(await ask("nước hoa nam dưới 1 triệu")).some((x) => /viên giặt|nước xả/.test(x))).toBe(false);
    expect(textOf(await ask("tìm áo khoác nữ dưới 500k"))).toMatch(/chưa bán “áo khoác nữ”/);
    expect(names(await ask("sữa cho bé 1 tuổi")).every((x) => x.includes("bé"))).toBe(true);
    expect(textOf(await ask("áo cho bé gái 3 tuổi"))).toMatch(/cỡ người lớn/);
    expect(textOf(await ask("tã cho bé 6 tháng"))).toMatch(/chưa bán/);
    expect(names(await ask("đồ chơi cho bé")).length).toBeGreaterThan(3);
  });
  it("gọi tên cả danh mục → món nổi bật của mục; “đèn ngủ” sàn chưa bán thì nói thật", async () => {
    const r = await ask("đồ ăn vặt cho buổi xem phim");
    expect(r.usage.route).toBe("luat:danh_muc");
    expect(block(r, "products")!.items.every((i) => i.product.cat === "an-vat")).toBe(true);
    const pet = await ask("đồ thú cưng dưới 200k");
    expect(block(pet, "products")!.items.every((i) => i.product.cat === "thu-cung" && i.product.price <= 200_000)).toBe(true);
    expect(textOf(await ask("đèn ngủ"))).toMatch(/chưa bán “đèn ngủ”/);
  });
  it("hạn mức riêng cho danh mục bằng lời: “ngân sách ăn vặt 500k” → nút đặt hạn mức mục Đồ ăn vặt", async () => {
    const r = await ask("ngân sách ăn vặt 500k", { budget: { monthly: 3_000_000 } });
    const a = block(r, "actions")!.items[0].action;
    expect(a).toEqual({ kind: "set_cat_budget", cat: "an-vat", limit: 500_000 });
    expect(block(await ask("đặt ngân sách tháng 5 triệu"), "actions")!.items[0].action).toEqual({ kind: "set_budget", monthly: 5_000_000 });
  });
  it("đang xem một món mà hỏi “có chống nước không” → trả lời về món đó, không đi tìm hàng", async () => {
    const r = await ask("có chống nước không", { context: { page: "product", product_id: plain.id } });
    expect(r.blocks.some((b) => b.type === "products" && b.items.length > 1)).toBe(false);
  });
  it("sàn chỉ có đồ dùng kèm thì nói rõ chưa bán món chính", async () => {
    expect(textOf(await ask("xe đạp cho bé"))).toMatch(/chưa bán “xe đạp”/);
  });
  it("đã nói sẵn size thì tìm hàng, không hỏi số đo; “2 hộp” không lọt vào câu tìm", async () => {
    expect((await ask("giày chạy bộ nam size 42")).usage.route).toBe("luat:tim_hang");
    expect(names(await ask("mua 2 hộp sữa rửa mặt")).every((n) => n.includes("sữa rửa mặt"))).toBe(true);
  });
  it("“chó” không bị bỏ như chữ “cho”: thức ăn cho chó không ra thức ăn cho mèo", async () => {
    const n = names(await ask("thức ăn cho chó"));
    expect(n.length).toBeGreaterThan(0);
    expect(n.every((x) => x.includes("chó"))).toBe(true);
  });
  it("“2 triệu đồng” không bị coi là tên hàng (“đồng hồ”)", async () => {
    expect((await ask("đồ cắm trại 2 triệu đồng")).usage.route).toBe("luat:soan_gio");
  });
  it("gõ không dấu “duoi 1 trieu” vẫn là giá", async () => {
    expect(names(await ask("noi com dien duoi 1 trieu")).every((n) => n.includes("nồi cơm điện"))).toBe(true);
  });
});

describe("TuTin – tiết kiệm lượt model", () => {
  let asked = 0;
  const spy = { ...deps, llmReady: true, allowLlm: async () => (asked++, false) };
  const ask2 = (message: string) => respond(AssistantRequest.parse({ message, buyer_key: "a".repeat(64) }), spy);
  it("loại hàng sàn chưa bán, câu dài vừa (“máy lọc không khí cho phòng ngủ”, “son môi màu đỏ”) → không hỏi model", async () => {
    asked = 0;
    expect((await ask2("máy lọc không khí cho phòng ngủ")).usage.route).toBe("luat:tim_hang");
    expect((await ask2("son môi màu đỏ")).usage.route).toBe("luat:tim_hang");
    expect(asked).toBe(0);
  });
  it("tên một loại hàng sàn không bán → báo chưa có, không hỏi model", async () => {
    asked = 0;
    const r = await ask2("nồi chiên không dầu");
    expect(r.usage.route).toBe("luat:tim_hang");
    expect(asked).toBe(0);
  });
  it("câu lạ không phải tên hàng ('mấy giờ rồi') mới cần model", async () => {
    asked = 0;
    await ask2("mấy giờ rồi");
    expect(asked).toBe(1);
  });
  it("“mở trang ngân sách” là lệnh mở trang", async () => {
    const r = await ask("mở trang ngân sách");
    expect(r.usage.route).toBe("hanh_dong:mo_trang");
  });
});

describe("TuTin – câu tìm lạ: tiếng Anh, lặp chữ, mua cho người khác", () => {
  it("câu tiếng Anh ngắn vẫn tìm đúng, “under 500k” là giá trần", async () => {
    const r = await ask("I want to buy headphones under 500k");
    expect(r.usage.route).toBe("luat:tim_hang");
    const items = block(r, "products")!.items;
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((i) => /tai nghe/iu.test(i.product.name) && i.product.price <= 500_000)).toBe(true);
    const shirt = block(await ask("I want to buy a t-shirt for men under 200k"), "products")!.items;
    expect(shirt.length).toBeGreaterThan(0);
    expect(shirt.every((i) => /áo thun/iu.test(i.product.name) && i.product.price <= 200_000)).toBe(true);
  });
  it("lặp cùng một cụm nhiều lần → chỉ nhắc cụm đó một lần", async () => {
    const r = await ask("tai nghe tai nghe tai nghe tai nghe");
    expect(textOf(r)).toContain("“tai nghe”");
  });
  it("“áo cho mẹ” không gợi ý áo nam; lời dẫn nói rõ mua cho ai", async () => {
    const r = await ask("áo cho mẹ");
    expect(block(r, "products")!.items.some((i) => /(?<![\p{L}])nam(?![\p{L}])/iu.test(i.product.name) && !/nữ/iu.test(i.product.name))).toBe(false);
    expect(textOf(r)).toContain("cho mẹ");
  });
  it("đồ chơi cho bé 3 tuổi: bỏ món chi tiết nhỏ, nam châm, robot", async () => {
    const r = await ask("đồ chơi cho bé 3 tuổi");
    const items = block(r, "products")!.items;
    expect(items.length).toBeGreaterThan(0);
    expect(items.some((i) => /robot|xếp hình|nam châm|điều khiển|cờ vua/iu.test(i.product.name))).toBe(false);
    expect(textOf(r)).toContain("chi tiết nhỏ");
  });
  it("tên loại hàng thường gặp sàn chưa bán (“bộ bát đĩa”) → báo chưa có, không nói “chưa hiểu”", async () => {
    const r = await ask("bộ bát đĩa");
    expect(r.usage.route).toBe("luat:tim_hang");
    expect(textOf(r)).toContain("bát đĩa");
  });
});

describe("TuTin – đơn hàng nói tự nhiên, giỏ đi biển", () => {
  it("“muốn đổi size áo” → hỏi đơn nào; đưa mã đơn ở lượt sau → soạn yêu cầu với đúng vấn đề đã kể", async () => {
    const r1 = await ask("tôi muốn đổi size áo");
    expect(r1.usage.route).toBe("luat:tra_hang");
    const r2 = await ask("CM100002", { memory: r1.memory });
    const chk = block(r2, "check");
    expect(chk?.input).toContain("đổi size áo");
    expect(chk?.hints?.cho_mau_order).toBe("cm100002");
    // Bấm nút "Trả hàng đơn CM100002" trong danh sách đơn cũng giữ vấn đề đã kể.
    const r3 = await ask("Trả hàng đơn CM100002", { memory: r1.memory });
    expect(block(r3, "check")?.input).toContain("đổi size áo");
  });
  it("“áo rộng quá muốn trả” là trả hàng; “trả góp” không phải", async () => {
    expect((await ask("áo rộng quá muốn trả")).usage.route).toBe("luat:tra_hang");
    expect((await ask("tôi muốn trả góp")).usage.route).not.toBe("luat:tra_hang");
  });
  it("“hàng chưa tới”, “sao giao lâu thế” → xem đơn, không tìm hàng", async () => {
    expect((await ask("hàng chưa tới")).usage.route).toBe("luat:don");
    expect((await ask("sao giao lâu thế")).usage.route).toBe("luat:don");
  });
  it("đi biển: giỏ có kem chống nắng và mũ trước vali", async () => {
    const c = block(await ask("đi biển 2 người dưới 800k"), "cart")!.cart;
    expect(c.need).toBe("Đồ đi biển");
    expect(c.items.some((i) => /kem chống nắng/iu.test(i.product.name))).toBe(true);
    expect(c.total).toBeLessThanOrEqual(800_000);
  });
  it("mua ngay không tự chọn phân loại “Combo 2 cái”", async () => {
    const r = await ask("mua 2 cái áo thun nam size L");
    const line = block(r, "checkout")?.lines[0];
    expect(Object.values(line?.options ?? {}).some((x) => /combo/iu.test(x))).toBe(false);
  });
  it("tìm “giày nữ size 37” rồi “mua món 1” → phiếu đã chọn size 37", async () => {
    const r1 = await ask("tìm giày nữ size 37");
    expect(textOf(r1)).toContain("size 37");
    const r2 = await ask("mua món 1", { memory: r1.memory });
    expect(Object.values(block(r2, "checkout")?.lines[0]?.options ?? {})).toContain("37");
  });
});

describe("TuTin – trang sản phẩm: lệnh mua kèm phân loại", () => {
  const tee = PRODUCTS.find((p) => /áo thun nam/i.test(p.name) && p.options.some((o) => o.values.some((x) => x.label === "XL")))!;
  const onPage = { context: { page: "product" as const, product_id: tee.id } };
  it("“mua 2 cái size XL” → phiếu đặt 2 cái size XL, không hỏi số đo", async () => {
    const r = await ask("mua 2 cái size XL", onPage);
    expect(r.usage.route).toBe("hanh_dong:mua_ngay");
    const line = block(r, "checkout")!.lines[0];
    expect(line.quantity).toBe(2);
    expect(Object.values(line.options)).toContain("XL");
  });
  it("“có màu khác không” → liệt kê các màu, không nói “không có màu khác”", async () => {
    const r = await ask("có màu khác không", onPage);
    expect(r.usage.route).toBe("luat:phan_loai");
    expect(textOf(r)).not.toContain("không có màu");
  });
  it("“có rẻ hơn ở chỗ khác không” → kiểm giá nơi khác", async () => {
    expect((await ask("có rẻ hơn ở chỗ khác không", onPage)).usage.route).toBe("kiem_chung:mon");
  });
});

describe("TuTin – hỏi đáp về món đang xem bằng mô tả của shop (0 token)", () => {
  const tee = PRODUCTS.find((p) => /áo thun nam/i.test(p.name) && /co giãn/iu.test(p.about ?? "") && /không bong tróc/iu.test(p.about ?? ""));
  const onPage = (id: string) => ({ context: { page: "product" as const, product_id: id } });
  it("“còn hàng không” → trả lời thẳng", async () => {
    const r = await ask("còn hàng không", onPage(PRODUCTS[0].id));
    expect(r.usage.route).toBe("luat:ton_kho");
  });
  it.runIf(Boolean(tee))("“có co giãn không” → Có, trích mô tả; “có bị bong tróc không” → Không (mô tả ghi “không bong tróc”)", async () => {
    const a = await ask("áo có co giãn không", onPage(tee!.id));
    expect(textOf(a)).toMatch(/^Có – mô tả của shop ghi: .*co giãn/u);
    const b = await ask("có bị bong tróc không", onPage(tee!.id));
    expect(textOf(b)).toMatch(/^Không – .*không bong tróc/u);
  });
});

describe("TuTin – lệnh mua đủ chi tiết trong một câu", () => {
  it("“mua áo cho mẹ tầm 300k giao hỏa tốc trả tiền khi nhận” → áo thời trang không ghi nam, hỏa tốc + COD", async () => {
    const r = await ask("mua áo cho mẹ tầm 300k giao hỏa tốc trả tiền khi nhận");
    expect(r.usage.route).toBe("hanh_dong:mua_ngay");
    const c = block(r, "checkout")!;
    expect(c.shipping_method).toBe("hoa_toc");
    expect(c.payment_method).toBe("cod");
    const p = c.lines[0].product;
    expect(p.cat).toBe("thoi-trang");
    expect(/(?<![\p{L}])nam(?![\p{L}])/iu.test(p.name) && !/nữ/iu.test(p.name)).toBe(false);
    expect(p.price).toBeLessThanOrEqual(330_000);
    expect(textOf(r)).toContain("giao hỏa tốc, trả tiền khi nhận hàng");
  });
  it("“mua tai nghe bluetooth rẻ nhất rồi thanh toán luôn” → mua ngay món đó, không thanh toán giỏ", async () => {
    const r = await ask("mua tai nghe bluetooth rẻ nhất rồi thanh toán luôn");
    expect(r.usage.route).toBe("hanh_dong:mua_ngay");
    expect(block(r, "checkout")!.lines[0].product.name).toMatch(/tai nghe/iu);
  });
  it("“mua khăn tắm” vẫn là khăn tắm (“tầm” chỉ bỏ khi đứng trước số tiền)", async () => {
    const r = await ask("mua khăn tắm");
    expect(block(r, "checkout")?.lines[0].product.name).toMatch(/khăn tắm/iu);
  });
});

describe("TuTin – trò chuyện ngắn và gõ sai, không cần model", () => {
  let asked = 0;
  const spy = { ...deps, llmReady: true, allowLlm: async () => (asked++, false) };
  const ask2 = (message: string) => respond(AssistantRequest.parse({ message, buyer_key: "a".repeat(64) }), spy);
  it("“tôi buồn quá” → đáp lời tử tế bằng luật", async () => {
    asked = 0;
    const r = await ask2("tôi buồn quá");
    expect(r.usage.route).toBe("luat:tro_chuyen");
    expect(asked).toBe(0);
  });
  it("“taii nghe bluetoth” → tự sửa thành “tai nghe bluetooth” và tìm, không hỏi model", async () => {
    asked = 0;
    const r = await ask2("taii nghe bluetoth");
    expect(r.usage.route).toBe("luat:tim_hang");
    expect(textOf(r)).toContain("Mình hiểu là");
    expect(asked).toBe(0);
  });
});

describe("TuTin – sửa giỏ thật trên trang giỏ", () => {
  const ear = PRODUCTS.find((p) => p.id === "279323613");
  const rice = PRODUCTS.find((p) => p.id === "278720408");
  const onCart = () => ({ context: { page: "cart" as const }, cart: [{ product_id: ear!.id, options: {}, quantity: 1 }, { product_id: rice!.id, options: {}, quantity: 1 }] });
  it.runIf(Boolean(ear && rice))("“có món nào rẻ hơn mà vẫn tốt” → nút đổi món trong giỏ (edit_cart)", async () => {
    const r = await ask("có món nào rẻ hơn mà vẫn tốt", onCart());
    expect(r.usage.route).toBe("luat:gio");
    const acts = r.blocks.flatMap((b) => (b.type === "actions" ? b.items : []));
    const swap = acts.find((a) => a.action.kind === "edit_cart" && a.action.add.length);
    expect(swap).toBeTruthy();
  });
  it.runIf(Boolean(ear && rice))("“bỏ bớt món nào để vừa 1 triệu” → bỏ ít món nhất, còn lại không quá 1 triệu", async () => {
    const r = await ask("bỏ bớt món nào để vừa 1 triệu", onCart());
    const act = r.blocks.flatMap((b) => (b.type === "actions" ? b.items : [])).find((a) => a.action.kind === "edit_cart" && !a.action.add.length);
    expect(act?.action.kind === "edit_cart" && act.action.remove.length).toBe(1);
    const left = [ear!, rice!].filter((p) => act?.action.kind === "edit_cart" && !act.action.remove.includes(p.id));
    expect(left.reduce((s, p) => s + p.price, 0)).toBeLessThanOrEqual(1_000_000);
  });
});

describe("TuTin – hỏi về quy trình sàn ở trang đơn", () => {
  const ord = { context: { page: "order" as const, order_id: "cm24051" } };
  it("“hoàn tiền bao lâu” → nói quy trình trả hàng của sàn, không mở luồng trả hàng", async () => {
    const r = await ask("hoàn tiền bao lâu", ord);
    expect(r.usage.route).toBe("luat:hoi_san");
    expect(textOf(r)).toContain("hoàn tiền");
  });
  it("“shop có gọi trước khi giao không” → trả lời bằng luật", async () => {
    expect((await ask("shop có gọi trước khi giao không", ord)).usage.route).toBe("luat:hoi_san");
  });
});

describe("TuTin – trang thanh toán và hồ sơ", () => {
  const ear = PRODUCTS.find((p) => p.id === "279323613") ?? PRODUCTS[0];
  const co = { context: { page: "checkout" as const }, cart: [{ product_id: ear.id, options: {}, quantity: 1 }] };
  it("“dùng mã nào lợi nhất”, “tổng cộng bao nhiêu tiền”, “giao hỏa tốc thì bao nhiêu” → tính trên giỏ thật", async () => {
    expect((await ask("dùng mã nào lợi nhất", co)).usage.route).toBe("luat:gio");
    expect((await ask("tổng cộng bao nhiêu tiền", co)).usage.route).toBe("luat:gio");
    expect(textOf(await ask("giao hỏa tốc thì bao nhiêu", co))).toContain("Giao hỏa tốc: phí");
  });
  it("“đặt hàng giúp mình” → phiếu thanh toán giỏ", async () => {
    expect((await ask("đặt hàng giúp mình", co)).usage.route).toBe("hanh_dong:thanh_toan_gio");
  });
  it("chỉ nói số đo (“mình cao 1m58 nặng 48kg, nữ”) → gợi ý size chung + nút lưu hồ sơ kèm giới tính", async () => {
    const r = await ask("mình cao 1m58 nặng 48kg, nữ");
    expect(r.usage.route).toBe("luat:size");
    const save = r.blocks.flatMap((b) => (b.type === "actions" ? b.items : [])).find((a) => a.action.kind === "save_profile");
    expect(save?.action.kind === "save_profile" && save.action.patch).toMatchObject({ height_cm: 158, weight_kg: 48, gender: "nu" });
  });
});

describe("TuTin – giỏ đi chỗ lạnh", () => {
  it("“đi Đà Lạt 3 ngày dưới 1 triệu” → có áo ấm, không vượt ngân sách", async () => {
    const c = block(await ask("đi Đà Lạt 3 ngày dưới 1 triệu"), "cart")!.cart;
    expect(c.need).toBe("Đồ đi chỗ lạnh");
    expect(c.items[0].slot).toBe("Áo ấm");
    expect(c.total).toBeLessThanOrEqual(1_000_000);
  });
});

describe("TuTin – so sánh theo tên món", () => {
  const names = (r: AssistantResponse) => block(r, "compare")?.items.map((i) => i.name) ?? [];
  it("“so sánh airpods 4 và galaxy buds” → bảng so sánh đúng hai món", async () => {
    const n = names(await ask("so sánh airpods 4 và galaxy buds"));
    expect(n).toHaveLength(2);
    expect(n[0]).toMatch(/AirPods 4/);
    expect(n[1]).toMatch(/Galaxy Buds/);
  });
  it("“nồi cơm điện elmich vs bear” → vế sau mượn loại hàng của vế đầu", async () => {
    const n = names(await ask("nồi cơm điện elmich vs bear"));
    expect(n.every((x) => /Nồi cơm điện/i.test(x))).toBe(true);
    expect(n[1]).toMatch(/Bear/);
  });
  it("“laptop asus hay msi tốt hơn”, “nên mua airpods 4 hay redmi buds 8” → so sánh", async () => {
    expect(names(await ask("laptop asus hay msi tốt hơn")).join(" ")).toMatch(/Asus.*MSI/);
    expect((await ask("nên mua airpods 4 hay redmi buds 8")).usage.route).toBe("luat:so_sanh");
  });
  it("chữ chung chung (“so sánh giá với các loại khác”) khi chưa xem món nào → không so bừa", async () => {
    const r = await ask("so sánh giá với các loại khác");
    expect(types(r)).toEqual(["text"]);
  });
  it("sau khi tìm: “cái nào tốt hơn” so các món đang xem; “mua cái tốt hơn” mua món được đánh giá cao nhất trong đó", async () => {
    const r1 = await ask("tai nghe bluetooth dưới 1 triệu");
    const r2 = await ask("cái nào tốt hơn", { memory: r1.memory });
    expect(r2.usage.route).toBe("luat:so_sanh");
    const shown = block(r2, "compare")!.items;
    const r3 = await ask("mua cái tốt hơn", { memory: r2.memory });
    const bought = block(r3, "checkout")!.lines[0].product.id;
    expect(shown.map((i) => i.id)).toContain(bought);
    expect(r3.usage.route).toBe("hanh_dong:mua_ngay");
  });
});

describe("TuTin – không mua bừa khi khớp yếu", () => {
  it("“mua sữa cho bé 1 tuổi” (sàn chưa bán sữa) → nói thật, không mua đồ ăn cho mèo hay hạt điều", async () => {
    const r = await ask("mua sữa cho bé 1 tuổi");
    expect(types(r)).not.toContain("checkout");
    expect(textOf(r)).toMatch(/chưa bán “sữa cho bé 1 tuổi”/);
  });
  it("“mua khăn tắm cho mẹ” → không mua khăn tắm cho bé", async () => {
    const r = await ask("mua khăn tắm cho mẹ");
    expect(block(r, "checkout")?.lines.some((l) => /cho bé/i.test(l.product.name)) ?? false).toBe(false);
  });
  it("“headphones under 500k”, “backpack for school” → lời dẫn nói tiếng Việt", async () => {
    expect(textOf(await ask("headphones under 500k"))).toMatch(/“tai nghe” dưới 500k/);
    expect(textOf(await ask("I want to buy a backpack for school"))).toMatch(/balo học sinh/);
  });
});

describe("TuTin – sửa giỏ theo giá, đã bị lừa, hỏi còn bao nhiêu", () => {
  it("“bỏ món đắt nhất” bỏ đúng món giá cao nhất trong giỏ vừa soạn", async () => {
    const r1 = await ask("soạn giỏ đi cắm trại 2 người dưới 1,5 triệu");
    const c1 = block(r1, "cart")!.cart;
    const top = c1.items.reduce((a, b) => (b.product.price > a.product.price ? b : a));
    const c2 = block(await ask("bỏ món đắt nhất", { memory: r1.memory }), "cart")!.cart;
    expect(c2.items.map((i) => i.product.id)).not.toContain(top.product.id);
    expect(c2.items.length).toBe(c1.items.length - 1);
  });
  it("đổi món không có trong giỏ → nói rõ giỏ gồm gì, gợi ý thêm", async () => {
    const r1 = await ask("đồ dùng cho con vào lớp 1 tầm 800k");
    const r2 = await ask("đổi bình nước khác", { memory: r1.memory });
    expect(textOf(r2)).toMatch(/không có “bình nước”/);
    expect(r2.usage.route).toBe("luat:soan_gio");
  });
  it("“tôi bị lừa rồi phải làm sao”, “shop chặn zalo sau khi mình chuyển tiền” → việc cần làm ngay", async () => {
    for (const m of ["tôi bị lừa rồi phải làm sao", "shop chặn zalo sau khi mình chuyển tiền"]) {
      const r = await ask(m);
      expect(r.usage.route).toBe("luat:bi_lua");
      expect(textOf(r)).toMatch(/ngân hàng/);
    }
  });
  it("“còn bao nhiêu tiền” khi chưa đặt ngân sách → nói rõ chưa đặt", async () => {
    expect(textOf(await ask("còn bao nhiêu tiền"))).toMatch(/chưa đặt ngân sách/);
  });
});

describe("TuTin – hỏi về món đang xem bằng luật", () => {
  const on = (re: RegExp) => ({ context: { page: "product" as const, product_id: PRODUCTS.find((p) => re.test(p.name))!.id } });
  it("“công suất bao nhiêu”, “lòng nồi chống dính không” → đọc thông số", async () => {
    expect(textOf(await ask("công suất bao nhiêu", on(/Nồi cơm điện Elmich 1.8L/)))).toContain("700W");
    expect(textOf(await ask("lòng nồi chống dính không", on(/Nồi cơm điện Elmich 1.8L/)))).toMatch(/chống dính/);
  });
  it("“nấu được mấy người ăn” → ước theo dung tích, nói rõ là ước tính", async () => {
    const r = await ask("nấu được mấy người ăn", on(/Nồi cơm điện Elmich 1.8L/));
    expect(textOf(r)).toMatch(/4–6 người.*ước tính/);
  });
  it("“bảo hành bao lâu” khi shop không ghi → nói thật + hạn đổi trả", async () => {
    const r = await ask("bảo hành bao lâu", on(/Apple AirPods 4/));
    expect(r.usage.route).toBe("luat:bao_hanh");
    expect(textOf(r)).toMatch(/không ghi thời gian bảo hành.*đổi trả được trong \d+ ngày/);
  });
  it("“có size XXL không” khi shop ghi 2XL → có", async () => {
    expect(textOf(await ask("có size XXL không", on(/Áo thun nam ngắn tay vải thun lạnh/)))).toMatch(/^Có, món này có size 2XL/);
  });
});

describe("TuTin – lệnh làm trọn từ một câu", () => {
  it("“tìm tai nghe bluetooth dưới 500k rồi đặt luôn” → phiếu đặt hàng món trong tầm giá", async () => {
    const r = await ask("tìm tai nghe bluetooth dưới 500k rồi đặt luôn");
    expect(r.usage.route).toBe("hanh_dong:mua_ngay");
    expect(block(r, "checkout")!.lines[0].product.price).toBeLessThanOrEqual(500_000);
  });
  it("không có món trong tầm giá → nói rõ, không đặt món vượt giá, không soạn giỏ bừa", async () => {
    const r = await ask("tìm giày chạy bộ nam size 42 dưới 2 triệu rồi đặt luôn");
    expect(r.usage.route).toBe("luat:tim_hang");
    expect(types(r)).not.toContain("checkout");
    expect(textOf(r)).toMatch(/Chưa có “giày chạy bộ nam” trong khoảng giá này/);
  });
  it("“thêm 2 cái áo thun nam size L vào giỏ rồi thanh toán” → thêm giỏ + phiếu thanh toán cả giỏ", async () => {
    const ear = PRODUCTS.find((p) => /Apple AirPods 4/.test(p.name))!;
    const r = await ask("thêm 2 cái áo thun nam size L vào giỏ rồi thanh toán", { cart: [{ product_id: ear.id, options: {}, quantity: 1 }] });
    expect(r.usage.route).toBe("hanh_dong:them_gio_thanh_toan");
    expect(types(r)).toEqual(["do", "checkout"]);
    expect(block(r, "checkout")!.lines).toHaveLength(2);
  });
  it("giữ số đời máy: “mua tai nghe airpods 4 dùng mã giảm giá tốt nhất” → đúng AirPods 4", async () => {
    expect(block(await ask("mua tai nghe airpods 4 dùng mã giảm giá tốt nhất"), "checkout")!.lines[0].product.name).toMatch(/AirPods 4/);
    const fav = await ask("lưu tai nghe airpods 4 vào yêu thích");
    expect(fav.usage.route).toBe("hanh_dong:yeu_thich");
  });
  it("“trả hàng đơn mới nhất vì bị lỗi” → chọn đơn gần nhất còn hạn, không hỏi lại", async () => {
    const r = await ask("trả hàng đơn mới nhất vì bị lỗi");
    expect(textOf(r)).toMatch(/đơn CM100002/);
  });
});

describe("TuTin – trò chuyện ngoài lề bằng luật", () => {
  it("chỉ gửi 👍, chửi (“mày ngu quá”), hỏi nhân viên / mật khẩu, chỉ nói số tiền → đáp đúng, không gọi model", async () => {
    expect((await ask("👍")).usage.route).toBe("luat:tro_chuyen");
    expect(textOf(await ask("mày ngu quá"))).toMatch(/^Xin lỗi/);
    expect(textOf(await ask("tôi muốn nói chuyện với nhân viên"))).toMatch(/không có tổng đài/);
    expect(textOf(await ask("đổi mật khẩu thế nào"))).toMatch(/không cần tài khoản/);
    expect(textOf(await ask("500k"))).toMatch(/mua gì trong tầm 500k/);
  });
  it("“đèn ngủ”, “buồn ngủ quá” không bị hiểu là chửi", async () => {
    expect(textOf(await ask("đèn ngủ"))).not.toMatch(/Xin lỗi/);
    expect(textOf(await ask("buồn ngủ quá"))).not.toMatch(/Xin lỗi/);
  });
  it("“giao hàng có mất phí không” → phí giao của sàn", async () => {
    expect(textOf(await ask("giao hàng có mất phí không"))).toMatch(/^Phí giao: tiêu chuẩn/);
  });
  it("“đồ nhà bếp 500k” → giỏ nhà bếp, không lẫn dao cạo hay sữa rửa mặt bí đao", async () => {
    const c = block(await ask("đồ nhà bếp 500k"), "cart")!.cart;
    expect(c.need).toBe("Đồ dùng nhà bếp");
    expect(c.items.every((i) => i.product.cat === "nha-bep" || i.product.cat === "an-vat" || i.product.cat === "gia-dung")).toBe(true);
    expect(c.total).toBeLessThanOrEqual(500_000);
  });
});

describe("TuTin – giỏ đúng người, đúng xe", () => {
  it("“quà cho bé trai 5 tuổi 300k” → quà / đồ chơi, không phải đồ chăm sóc sơ sinh", async () => {
    const c = block(await ask("quà cho bé trai 5 tuổi 300k"), "cart")!.cart;
    expect(c.need).toBe("Quà cho bé trai");
    expect(c.items.every((i) => i.product.cat === "do-choi")).toBe(true);
  });
  it("“quà cho bé 2 tuổi” → không có đồ chơi chi tiết nhỏ", async () => {
    const c = block(await ask("quà cho bé 2 tuổi 300k"), "cart")!.cart;
    expect(c.items.some((i) => /xếp hình|lắp ráp|robot|nam châm/i.test(i.product.name))).toBe(false);
  });
  it("“đồ cho xe máy 500k” → không lấy mũ / bơm xe đạp, không lấy găng tay tập gym", async () => {
    const c = block(await ask("đồ cho xe máy 500k"), "cart")!.cart;
    expect(c.items.some((i) => /xe đạp|tập gym|tập xà/i.test(i.product.name))).toBe(false);
  });
});

describe("TuTin – chuyện thời tiết, tìm đồ ấm", () => {
  it("“hôm nay trời đẹp ghê”, “trời mưa to quá” → đáp bằng luật, gợi ý món hợp trời", async () => {
    const r = await ask("hôm nay trời đẹp ghê");
    expect(r.usage.route).toBe("luat:tro_chuyen");
    expect(textOf(await ask("trời mưa to quá"))).toMatch(/áo mưa/);
    expect(textOf(await ask("đẹp quá"))).not.toMatch(/Trời đẹp/);
  });
  it("“áo ấm dưới 500k” → áo sweater / áo nỉ; “áo mưa” không lẫn bạt phủ xe", async () => {
    const r = await ask("Áo ấm dưới 500k");
    expect(block(r, "products")!.items.length).toBeGreaterThan(0);
    expect(block(await ask("Áo mưa dưới 200k"), "products")!.items.some((i) => /^Bạt/i.test(i.product.name))).toBe(false);
  });
});

describe("TuTin – đang xem món khác danh sách vừa tìm", () => {
  it("vừa tìm áo mưa rồi mở nồi cơm, hỏi “bảo hành bao lâu”, “rẻ hơn” → nói về nồi cơm đang xem", async () => {
    const r1 = await ask("Áo mưa dưới 200k");
    const cooker = { context: { page: "product" as const, product_id: PRODUCTS.find((p) => /Nồi cơm điện Elmich 1.8L/.test(p.name))!.id }, memory: r1.memory };
    expect((await ask("bảo hành bao lâu", cooker)).usage.route).toBe("luat:bao_hanh");
    expect(textOf(await ask("công suất bao nhiêu", cooker))).toContain("700W");
    expect((await ask("có cái nào rẻ hơn không", cooker)).usage.route).toBe("luat:re_hon");
  });
});

describe("TuTin – trang đơn: giao lúc nào, mua lại đổi size, hủy yêu cầu trả hàng", () => {
  const ord = { context: { page: "order" as const, order_id: "cm24051" } };
  it("“đơn này giao lúc nào” → trạng thái đơn", async () => {
    expect((await ask("đơn này giao lúc nào", ord)).usage.route).toBe("luat:don");
  });
  it("“viết đánh giá ở đâu” → nói rõ sàn mô phỏng chưa có mục đánh giá", async () => {
    expect(textOf(await ask("viết đánh giá ở đâu", ord))).toMatch(/chưa có mục viết đánh giá/);
  });
  it("“hủy yêu cầu trả hàng” → nút hủy yêu cầu khi shop chưa đồng ý", async () => {
    const o = ORDERS.find((x) => x.id === "cm24051")!;
    const withRet = { ...o, return: { id: "r1", code: "TH1001", status: "da_gui", status_label: "Đã gửi", reason_label: "Giao sai màu" } } as unknown as OrderView;
    const r = await respond(AssistantRequest.parse({ message: "hủy yêu cầu trả hàng", buyer_key: "a".repeat(64), ...ord }), { ...deps, orders: async () => [withRet] });
    const a = r.blocks.flatMap((b) => (b.type === "actions" ? b.items : [])).find((x) => x.action.kind === "cancel_return");
    expect(a?.action).toEqual({ kind: "cancel_return", return_id: "r1" });
  });
});

describe("TuTin – quản lý ngân sách bằng lời", () => {
  const ap = PRODUCTS.find((x) => /AirPods 4/i.test(x.name))!;
  const spent = { ...ORDERS[1], id: "cm9", code: "CM9", product_id: ap.id, product: ap.name, cat: ap.cat, total_vnd: 2_500_000, status: "da_giao", created_at: "2026-12-02T03:00:00Z", ordered_at: "2026-12-02" } as OrderView;
  const bd = { ...deps, orders: async () => [spent] };
  const budget = { monthly: 3_000_000, warn_pct: 80 };
  const say = (message: string) => respond(AssistantRequest.parse({ message, buyer_key: "a".repeat(64), budget }), bd);

  it("“soạn giỏ trong ngân sách còn lại” hỏi nhu cầu, nói rõ phần còn lại", async () => {
    const r = await say("soạn giỏ trong ngân sách còn lại");
    expect(textOf(r)).toMatch(/còn 500\.000đ.*cho việc gì/);
    expect(block(r, "suggest")?.items).toContain("Quà cho mẹ");
  });
  it("“nhắc tôi khi tiêu tới 70%” đề nghị đổi mức nhắc, chờ người dùng bấm", async () => {
    const r = await say("nhắc tôi khi tiêu tới 70%");
    expect(r.usage.route).toBe("luat:dat_ngan_sach");
    expect(textOf(r)).toMatch(/2\.100\.000đ/);
    expect(block(r, "actions")?.items[0].action).toEqual({ kind: "set_warn", pct: 70 });
    expect(textOf(await say("báo tôi khi chi tới 30%"))).toMatch(/50% tới 100%/);
  });
  it("“mỗi ngày nên tiêu bao nhiêu” chia phần còn lại cho số ngày còn lại", async () => {
    const r = await say("mỗi ngày nên tiêu bao nhiêu");
    expect(textOf(r)).toMatch(/Còn 29 ngày, mỗi ngày tiêu khoảng 17\.000đ/);
  });
  it("“có đang tiêu quá tay không” so % đã tiêu với % tháng đã qua", async () => {
    expect(textOf(await say("tôi có đang tiêu quá tay không"))).toMatch(/nhanh hơn kế hoạch: đã dùng 83%/);
  });
  it("mua ngay món làm vượt ngân sách: câu trả lời nói luôn, không chỉ ghi trong phiếu", async () => {
    const r = await say("mua tai nghe airpods 4");
    expect(r.usage.route).toBe("hanh_dong:mua_ngay");
    expect(textOf(r)).toMatch(/Lưu ý: Đơn này làm bạn vượt ngân sách tháng/);
  });
});

describe("TuTin – quà gọi tên món, hai loại hàng, n món đầu", () => {
  const names = (r: AssistantResponse) => block(r, "products")?.items.map((i) => i.product.name) ?? [];
  it("“tặng bố cái ví” tìm ví nam cho bố, kèm gợi ý soạn cả giỏ quà", async () => {
    const r = await ask("tặng bố cái ví");
    expect(r.usage.route).toBe("luat:tim_hang");
    expect(names(r).length).toBeGreaterThan(0);
    expect(names(r).every((x) => /^ví/i.test(x))).toBe(true);
    expect(block(r, "suggest")?.items[0]).toBe("Soạn cả giỏ quà cho bố");
    expect(textOf(await ask("tặng bạn thân đồng hồ"))).toMatch(/“đồng hồ”/);
  });
  it("“áo thun hay áo sơ mi nam” đưa cả hai loại, nói rõ món nào thuộc loại nào", async () => {
    const r = await ask("áo thun hay áo sơ mi nam");
    expect(textOf(r)).toMatch(/món 1–3 là “áo thun”, món 4–6 là “áo sơ mi nam”/);
    expect(names(r).slice(3).every((x) => /sơ mi/i.test(x))).toBe(true);
  });
  it("quần áo cho bé mà sàn chỉ có cỡ người lớn: nói thật, không đưa quần người lớn", async () => {
    expect(textOf(await ask("nên mua áo hay quần cho bé"))).toMatch(/chưa có “áo” hay “quần” cho bé/);
    expect(textOf(await ask("giày cho bé 5 tuổi"))).toMatch(/cỡ người lớn/);
  });
  it("“so sánh 2 cái đầu” lấy 2 món đầu danh sách vừa xem; chưa có danh sách thì không so bừa", async () => {
    const s = await ask("tai nghe bluetooth");
    const r = await ask("so sánh 2 cái đầu", { memory: s.memory });
    expect(block(r, "compare")?.items.map((i) => i.id)).toEqual(s.memory!.shown!.slice(0, 2));
    expect(block(await ask("so sánh 2 cái đầu"), "compare")).toBeUndefined();
  });
  it("“con trai 10 tuổi thích gì” soạn quà hợp bé trai", async () => {
    expect(textOf(await ask("con trai 10 tuổi thích gì"))).toMatch(/quà cho bé trai/);
  });
});

describe("TuTin – cỡ người mua nói", () => {
  const opts = (r: AssistantResponse) => block(r, "checkout")?.lines[0]?.options ?? {};
  it("“áo sơ mi nam size L”: chữ “sơ mi” không bị hiểu là cỡ, size L được chọn sẵn", async () => {
    const r = await ask("mua áo sơ mi nam size L");
    expect(Object.values(opts(r))).toContain("L");
    expect(textOf(r)).toMatch(/size L theo yêu cầu/);
  });
  it("“nồi cơm điện” không bị hiểu là “cỡ M”", async () => {
    const r = await ask("nồi cơm điện hoặc ấm siêu tốc");
    expect(textOf(r)).not.toMatch(/size M/);
  });
  it("“áo thun nam cỡ M”: chọn món shop có cỡ M; size 6XL cũng hiểu", async () => {
    expect(textOf(await ask("mua áo thun nam cỡ M"))).toMatch(/size M theo yêu cầu/);
    expect(textOf(await ask("mua áo thun nam size 6XL"))).toMatch(/size 6XL theo yêu cầu/);
  });
});

describe("TuTin – sửa giỏ hàng bằng lời", () => {
  const ear = PRODUCTS.find((p) => /tai nghe bluetooth/i.test(p.name))!;
  const rice = PRODUCTS.find((p) => /nồi cơm điện/i.test(p.name))!;
  const shirt = PRODUCTS.find((p) => /^Áo sơ mi nam ngắn tay trơn basic/i.test(p.name))!;
  const cart: { product_id: string; options: Record<string, string>; quantity: number }[] = [
    { product_id: ear.id, options: {}, quantity: 1 },
    { product_id: rice.id, options: {}, quantity: 1 },
    { product_id: shirt.id, options: { Màu: "trắng", Size: "M" }, quantity: 1 },
  ];
  const say = (message: string) => ask(message, { cart });
  const edit = (r: AssistantResponse) => {
    const d = block(r, "do");
    return d?.action.kind === "edit_cart" ? d.action : undefined;
  };
  it("“xóa tai nghe khỏi giỏ” bỏ đúng món, làm luôn", async () => {
    const r = await say("xóa tai nghe khỏi giỏ");
    expect(edit(r)).toMatchObject({ remove: [ear.id], add: [] });
  });
  it("“tăng số lượng nồi cơm lên 2”, “bỏ món đắt nhất trong giỏ”", async () => {
    expect(edit(await say("tăng số lượng nồi cơm lên 2"))?.add).toEqual([{ product_id: rice.id, options: {}, quantity: 2 }]);
    expect(edit(await say("bỏ món đắt nhất trong giỏ"))?.remove).toEqual([rice.id]);
  });
  it("“đổi áo trong giỏ sang size XXL” giữ màu, đổi cỡ thành 2XL", async () => {
    expect(edit(await say("đổi áo trong giỏ sang size XXL"))?.add[0].options).toEqual({ Màu: "trắng", Size: "2XL" });
  });
  it("“xóa hết giỏ” chờ người dùng bấm; món không có trong giỏ thì nói rõ", async () => {
    const r = await say("xóa hết giỏ");
    expect(block(r, "do")).toBeUndefined();
    expect(block(r, "actions")?.items[0].action).toMatchObject({ kind: "edit_cart", remove: [ear.id, rice.id, shirt.id] });
    expect(textOf(await say("bỏ quạt khỏi giỏ"))).toMatch(/Trong giỏ không có “quạt”/);
  });
  it("“giỏ hàng của tôi có gì” kể tên từng món", async () => {
    expect(textOf(await say("giỏ hàng của tôi có gì"))).toMatch(/1\. Tai nghe/);
  });
});

describe("TuTin – trang món: shop, còn hàng, màu, giá", () => {
  const ap = PRODUCTS.find((x) => /AirPods 4/i.test(x.name))!;
  const rice = PRODUCTS.find((x) => /^Nồi cơm điện Elmich 1.8L/i.test(x.name))!;
  const on = (p: { id: string }, message: string) => ask(message, { context: { page: "product", product_id: p.id } });
  it("“shop này uy tín không” nói về shop hư cấu và bảo vệ trong sàn", async () => {
    const r = await on(ap, "shop này uy tín không");
    expect(r.usage.route).toBe("luat:shop");
    expect(textOf(r)).toMatch(/shop hư cấu.*Đừng chuyển khoản riêng/);
  });
  it("“có hàng không”, “có màu trắng không” (món không chia màu), “giá này có đắt không”", async () => {
    expect((await on(ap, "có hàng không")).usage.route).toBe("luat:ton_kho");
    expect(textOf(await on(ap, "có màu trắng không"))).toMatch(/không chia theo màu/);
    expect((await on(ap, "giá này có đắt không")).usage.route).toBe("luat:danh_gia_nhanh");
  });
  it("không có trong thông số và không gọi model: nói thật, không dán mô tả quảng cáo", async () => {
    const t = textOf(await on(rice, "nặng bao nhiêu"));
    expect(t).toMatch(/không ghi rõ điều này/);
    expect(t).not.toMatch(/Mô tả của shop:/);
  });
});

describe("TuTin – giỏ soạn sẵn: thêm món đã có", () => {
  it("“thêm nón” khi giỏ đi biển đã có mũ chống nắng: nói rõ, không thêm nón len", async () => {
    const c = await ask("soạn giỏ đi biển 1 triệu");
    const r = await ask("thêm nón", { memory: c.memory });
    expect(textOf(r)).toMatch(/Giỏ đã có “mũ \/ nón chống nắng”/);
    expect(block(r, "cart")).toBeUndefined();
    expect(block(c, "cart")!.cart.items.every((i) => !/điện thoại|máy tính/i.test(i.product.name) || i.slot !== "Kính râm")).toBe(true);
  });
});

describe("TuTin – nhu cầu đời thường, hỏi sàn", () => {
  it("“tôi hay bị đau lưng”, “đồ cho người mới đi làm”, “tặng thầy cô 20/11”, “quà tân gia” → giỏ đúng nhu cầu", async () => {
    expect(textOf(await ask("tôi hay bị đau lưng"))).toMatch(/giảm mỏi lưng/);
    expect(textOf(await ask("đồ cho người mới đi làm"))).toMatch(/người mới đi làm/);
    expect(textOf(await ask("có gì để tặng thầy cô 20/11 không"))).toMatch(/thầy cô/);
    expect(textOf(await ask("mình muốn mua quà tân gia"))).toMatch(/nhà mới/);
  });
  it("“bếp từ loại nào tiết kiệm điện” không bị hiểu là ngân sách, đưa bếp từ đang bán", async () => {
    const r = await ask("bếp từ loại nào tiết kiệm điện");
    expect(r.usage.route).toBe("luat:tim_hang");
    expect(block(r, "products")!.items.every((i) => /bếp/i.test(i.product.name))).toBe(true);
  });
  it("“mua hộ mẹ cái máy sấy tóc” tìm máy sấy tóc", async () => {
    expect(block(await ask("mua hộ mẹ cái máy sấy tóc"), "products")!.items[0].product.name).toMatch(/máy sấy tóc/i);
  });
  it("hỏi sàn: sale, thanh toán thẻ, giao tỉnh, hàng giả – trả lời bằng luật", async () => {
    for (const m of ["bao giờ có sale", "thanh toán bằng thẻ được không", "có giao ra Hà Nội không", "làm sao để biết hàng giả"]) expect((await ask(m)).usage.route).toBe("luat:hoi_san");
  });
});

describe("TuTin – chiêu lừa nói gọn, đã nhận hàng", () => {
  it("“trúng thưởng bắt đóng phí”, “nhận quà phải nộp thuế” → cảnh báo ngay, không soạn giỏ quà", async () => {
    for (const m of ["có người nhắn trúng thưởng iphone bắt đóng phí 500k", "nhận quà tri ân phải nộp thuế 200k"]) {
      const r = await ask(m);
      expect(r.usage.route).toBe("luat:lua_dao");
      expect(textOf(r)).toMatch(/Đừng chuyển tiền/);
    }
  });
  it("“tôi lỡ chuyển tiền rồi”, “chuyển nhầm tiền” → việc cần làm ngay", async () => {
    expect((await ask("tôi lỡ chuyển tiền rồi, phải làm sao?")).usage.route).toBe("luat:bi_lua");
    expect((await ask("chuyển nhầm tiền cho shop")).usage.route).toBe("luat:bi_lua");
  });
  it("“tôi nhận được hàng rồi” → nút xác nhận đã nhận cho đơn vừa giao", async () => {
    const r = await ask("tôi nhận được hàng rồi");
    expect(block(r, "actions")?.items[0].action.kind).toBe("confirm_received");
  });
});

describe("TuTin – vấn đề có mẫu riêng thì không cần model", () => {
  it("đau lưng, mụn, muỗi → giỏ theo mẫu bằng luật", async () => {
    const llm = { ...deps, llmReady: true, allowLlm: async () => true };
    for (const [m, need] of [
      ["tôi bị đau lưng khi ngồi làm việc lâu, có gì giúp không, tầm 1 triệu", /mỏi lưng/],
      ["da mặt mình bị mụn nhiều, dưới 600k", /chăm sóc da/],
      ["nhà nhiều muỗi quá, có cách nào không, khoảng 400k", /chống muỗi/],
    ] as const) {
      const r = await respond(AssistantRequest.parse({ message: m, buyer_key: "a".repeat(64) }), llm);
      expect(r.usage.route).toBe("luat:soan_gio");
      expect(block(r, "cart")!.cart.need).toMatch(need);
    }
  });
});

describe("TuTin – đám cưới, đi biển, tìm tiếp cho người nhận", () => {
  it("quà cưới → đồ dùng gia đình mới; đồ đi đám cưới theo giới tính, chưa biết thì hỏi", async () => {
    const gift = block(await ask("đi đám cưới tặng gì 1 triệu"), "cart")!.cart;
    expect(gift.need).toBe("Quà mừng cưới");
    expect(gift.items.map((i) => i.slot)).toContain("Ấm siêu tốc");
    const men = block(await ask("chuẩn bị đồ đi đám cưới bạn thân, mình là nam, tầm 2 triệu"), "cart")!.cart;
    expect(men.need).toBe("Đồ đi đám cưới");
    expect(men.items.map((i) => i.slot)).toEqual(expect.arrayContaining(["Áo sơ mi nam", "Giày da"]));
    expect(men.items.every((i) => !/nữ/i.test(i.product.name) || /nam/i.test(i.product.name))).toBe(true);
    const women = block(await ask("đồ đi đám cưới cho nữ 1,5 triệu"), "cart")!.cart;
    expect(women.items.map((i) => i.slot)).toContain("Đầm dự tiệc");
    const q = await ask("mặc gì đi đám cưới 1 triệu");
    expect(q.usage.route).toBe("luat:soan_gio_hoi");
    expect(block(q, "suggest")?.items).toEqual(["Đồ đi đám cưới cho nam 1 triệu", "Đồ đi đám cưới cho nữ 1 triệu"]);
  });
  it("“đi cuối tuần” không bị hiểu là đám cưới", async () => {
    expect(block(await ask("đi cuối tuần này nên mang gì 500k"), "cart")?.cart.need ?? "").not.toMatch(/cưới/);
  });
  it("giỏ đi biển 1 triệu có dép trước sạc dự phòng", async () => {
    const c = block(await ask("soạn giỏ đi biển dưới 1 triệu"), "cart")!.cart;
    expect(c.items.map((i) => i.slot)).toContain("Dép / sandal");
  });
  it("“loa bass mạnh” → các loa đang bán, nói rõ chưa khớp đủ", async () => {
    const r = await ask("loa bass mạnh");
    expect(textOf(r)).toMatch(/chưa có món khớp đủ/);
    expect(block(r, "products")!.items.every((i) => /^loa/i.test(i.product.name))).toBe(true);
  });
  it("tìm xong nói “cho bé” / “tặng mẹ” → tìm lại món đó cho người nhận, không soạn giỏ", async () => {
    const r1 = await ask("tìm áo thun");
    const r2 = await ask("cho bé", { memory: r1.memory });
    expect(r2.usage.route).toBe("luat:tim_hang");
    expect(textOf(r2)).toMatch(/dành cho bé/);
    const n1 = await ask("tìm nồi cơm điện");
    const n2 = await ask("tặng mẹ", { memory: n1.memory });
    expect(n2.usage.route).toBe("luat:tim_hang");
    expect(textOf(n2)).toMatch(/nồi cơm điện.*cho mẹ/);
  });
});

describe("TuTin – câu đời thường ngoài bộ thử", () => {
  it("người nhận nói trước chữ “tặng”, người yêu, người già → giỏ quà đúng người", async () => {
    for (const [m, need] of [
      ["con mình 8 tuổi thích lego, tặng gì", /quà cho bé/],
      ["ny mình thích gì nhỉ", /quà cho người yêu/],
      ["đồ dùng cho người già", /quà cho người lớn tuổi/],
      ["mua gì cho mẹ 500k", /Quà cho mẹ/],
    ] as const) {
      const r = await ask(m);
      expect(r.usage.route).toBe("luat:soan_gio");
      expect(textOf(r)).toMatch(need);
    }
  });
  it("mùa mưa, nóng bức, học online → giỏ theo mẫu; “mua mùa này”, “nồng” không bị nhầm", async () => {
    expect(block(await ask("chuẩn bị đồ cho mùa mưa 300k"), "cart")!.cart.need).toBe("Đồ mùa mưa");
    expect(block(await ask("phòng ngủ nóng quá 500k"), "cart")!.cart.need).toBe("Đồ chống nóng");
    expect(block(await ask("học online cần mua gì 2 triệu"), "cart")!.cart.need).toBe("Góc làm việc tại nhà");
    expect(block(await ask("mua gì cho mẹ nấu ăn ngon 1 triệu"), "cart")!.cart.need).toBe("Đồ dùng nhà bếp");
    const hot = await ask("mua mùa này có gì hot");
    expect(hot.usage.route).not.toBe("hanh_dong:mua_ngay");
    expect(hot.usage.route).not.toBe("luat:soan_gio");
    expect((await ask("mùi nồng quá")).usage.route).not.toBe("luat:soan_gio");
  });
});

describe("hỏi câu mới sau một lượt: không bị kéo về giỏ / danh sách cũ", () => {
  const cartOf = (r: AssistantResponse) => block(r, "cart")?.cart;

  it("sau giỏ đi biển: câu có nhu cầu mới thì soạn / tìm mới, câu chỉ nói tiền thì đổi ngân sách giỏ cũ", async () => {
    const beach = await ask("Soạn giỏ đi biển 3 ngày dưới 1 triệu");
    expect(cartOf(beach)?.need).toBe("Đồ đi biển");
    const next = (m: string) => ask(m, { memory: beach.memory });

    const gift = cartOf(await next("quà cho em gái dưới 1 triệu"));
    expect(gift?.need).toMatch(/Quà/);
    expect(gift?.budget).toBe(1_000_000);
    expect(cartOf(await next("soạn giỏ đi cắm trại 2 triệu"))?.need).toMatch(/cắm trại/);
    expect(cartOf(await next("tặng mẹ 500k"))?.need).toMatch(/mẹ/);
    const search = await next("tìm tai nghe dưới 500k");
    expect(types(search)).toContain("products");
    expect(cartOf(search)).toBeUndefined();

    for (const [m, budget] of [["tăng lên 1,5 triệu", 1_500_000], ["1tr5", 1_500_000], ["giỏ này 800k thôi", 800_000], ["Rẻ hơn nữa", 700_000], ["Chọn loại tốt hơn", 1_500_000]] as const) {
      const c = cartOf(await next(m));
      expect(c?.need, m).toBe("Đồ đi biển");
      expect(c?.budget, m).toBe(budget);
    }
  });

  it("đổi người nhận giỏ quà kèm ngân sách mới: lấy ngân sách mới", async () => {
    const mom = await ask("quà sinh nhật cho mẹ 500k");
    const dad = cartOf(await ask("cho bố 800k", { memory: mom.memory }));
    expect(dad?.need).toMatch(/bố/);
    expect(dad?.budget).toBe(800_000);
  });

  it("đang xem áo thun mà hỏi loại hàng khác (“tai nghe rẻ hơn 500k”): tìm loại mới, không lọc lại áo", async () => {
    const shirts = await ask("tìm áo thun nam");
    const r = await ask("tai nghe rẻ hơn 500k", { memory: shirts.memory });
    const items = block(r, "products")?.items ?? [];
    expect(items.length).toBeGreaterThan(0);
    expect(items.some((it) => /tai nghe/i.test(it.product.name))).toBe(true);
    expect(items.some((it) => /áo/i.test(it.product.name))).toBe(false);
    const black = await ask("màu đen", { memory: shirts.memory });
    expect(textOf(black)).toMatch(/áo thun nam/);
  });
});

describe("hỏi bồi theo ngữ cảnh lượt trước (memory gửi lại mỗi lượt)", () => {
  const cartOf = (r: AssistantResponse) => block(r, "cart")?.cart;
  const route = (r: AssistantResponse) => r.usage.route;

  it("sau danh sách tìm: “món 1 bảo hành bao lâu”, “cái thứ 2 thì sao”, “có màu trắng không”, “vậy còn loa thì sao”", async () => {
    const list = await ask("tìm tai nghe bluetooth dưới 500k");
    const ids = list.memory!.shown!;
    const name = (id: string) => PRODUCTS.find((p) => p.id === id)!.name.slice(0, 30);

    const w = await ask("món 1 bảo hành bao lâu", { memory: list.memory });
    expect(route(w)).toBe("luat:bao_hanh");
    expect(textOf(w)).toContain(name(ids[0]));
    // Hỏi tiếp món khác ngay sau đó: danh sách cũ vẫn còn trong memory.
    const second = await ask("cái thứ 2 thì sao", { memory: w.memory });
    expect(route(second)).toBe("luat:danh_gia_nhanh");
    expect(textOf(second)).toContain(name(ids[1]));

    const white = await ask("có màu trắng không", { memory: list.memory });
    expect(textOf(white)).toMatch(/có màu trắng:/);
    expect(textOf(white)).not.toMatch(/màu có màu/);

    const speakers = await ask("vậy còn loa thì sao", { memory: list.memory });
    expect(block(speakers, "products")?.items[0].product.name).toMatch(/loa/i);
    expect(speakers.memory?.max).toBeLessThanOrEqual(500_000);
  });

  it("sau giỏ soạn: hỏi về một món trong giỏ, tổng tiền, vì sao thiếu món", async () => {
    const beach = await ask("Soạn giỏ đi biển 3 ngày dưới 1 triệu");
    const c = cartOf(beach)!;
    const hat = c.items.find((i) => /mũ|nón/i.test(i.slot))!;
    const h = await ask("cái mũ có màu khác không", { memory: beach.memory });
    expect(route(h)).toBe("luat:phan_loai");
    expect(textOf(h)).toContain(hat.product.name.slice(0, 30));

    const total = await ask("tổng bao nhiêu tiền", { memory: beach.memory });
    expect(textOf(total)).toContain(c.total.toLocaleString("vi-VN"));

    const have = await ask(`sao không có ${c.items[0].slot.split("/")[0].trim().toLowerCase()}`, { memory: beach.memory });
    expect(textOf(have)).toMatch(/^Giỏ có/);
    const missing = c.missing[0]?.slot.split("/")[0].trim().toLowerCase();
    if (missing) {
      const m = await ask(`sao không có ${missing}`, { memory: beach.memory });
      expect(textOf(m)).toMatch(/chưa có/);
      expect(block(m, "suggest")?.items[0]).toMatch(/^Thêm /);
    }
  });

  it("giỏ quà: “vậy còn bố thì sao” đổi người nhận, “mẹ thích nấu ăn” soạn lại theo sở thích", async () => {
    const mom = await ask("quà sinh nhật cho mẹ 500k");
    const dad = cartOf(await ask("vậy còn bố thì sao", { memory: mom.memory }));
    expect(dad?.recipient ?? dad?.need).toMatch(/bố/);
    const cook = cartOf(await ask("mẹ thích nấu ăn", { memory: mom.memory }));
    expect(cook?.recipient).toMatch(/mẹ/);
    expect(cook?.need).toMatch(/bếp|nấu/i);
    expect(cook?.budget).toBe(500_000);
  });
});
