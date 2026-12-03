import { describe, expect, it } from "vitest";
import type { ChatRequest, ChatResponse, LlmClient } from "@/lib/llm";
import type { CheckEvent } from "@/lib/schema/events";
import type { TikiProduct, TikiSearchItem } from "@/lib/tools/tiki";
import { budgetTiers, fallbackQuery, isAdviceRequest, parseBudget, rankCandidates, runAdvice, stripMoney } from "./advice";
import type { RunDeps } from "./runner";

describe("isAdviceRequest / parseBudget (SAA-33)", () => {
  it.each([
    ["Mình cần mua máy lọc không khí cho phòng 20m², khoảng 3 triệu", true],
    ["tai nghe chống ồn dưới 2tr", true],
    ["Nên mua nồi chiên không dầu loại nào cho gia đình 4 người?", true],
    ["Tư vấn giúp mình máy hút bụi", true],
    ["Nồi chiên không dầu Philips HD9252 4.1 lít", false],
    ["Tai nghe Redmi Buds 6 Play", false],
    ["Cáp chuyển đổi USB-C sang HDMI 4K 60Hz Ugreen dùng cho MacBook", false],
    ["https://tiki.vn/x-p1.html khoảng 3 triệu", false],
    // "mua / tìm + loại hàng" (không có cần / muốn) vẫn là hỏi chọn món, không phải kiểm một món cụ thể.
    ["mua áo nam", true],
    ["Tìm áo khoác nữ đi làm", true],
    ["tìm mua giày chạy bộ", true],
    ["Áo thun nam Cotton Compact Premium", false],
  ])("%s → %s", (t, want) => {
    expect(isAdviceRequest(t)).toBe(want);
  });

  it("đọc ngân sách theo nhiều cách viết", () => {
    expect(parseBudget("khoảng 3 triệu")).toMatchObject({ min: 1_800_000, max: 3_450_000 });
    expect(parseBudget("dưới 2tr")).toMatchObject({ min: 500_000, max: 2_000_000 });
    expect(parseBudget("tầm 500k")).toMatchObject({ max: 575_000 });
    expect(parseBudget("tối đa 1tr5")).toMatchObject({ max: 1_500_000 });
    expect(parseBudget("từ 2 đến 4 triệu")).toMatchObject({ min: 2_000_000, max: 4_000_000 });
    expect(parseBudget("ngân sách 2.500.000đ")).toMatchObject({ max: 2_875_000 });
    expect(parseBudget("máy lọc cho phòng 20m2, 4 người")).toBeUndefined();
  });

  it("bỏ tiền khỏi câu tìm của model, giữ thông số", () => {
    expect(stripMoney("máy lọc không khí 3 triệu")).toBe("máy lọc không khí");
    expect(stripMoney("tai nghe chống ồn dưới 2tr")).toBe("tai nghe chống ồn");
    expect(stripMoney("nồi chiên 5 lít")).toBe("nồi chiên 5 lít");
    expect(stripMoney("bàn phím cơ giá rẻ")).toBe("bàn phím cơ");
  });

  it("câu tìm dự phòng bỏ ngân sách và chữ đệm", () => {
    const t = "Mình cần mua máy lọc không khí khoảng 3 triệu";
    expect(fallbackQuery(t, parseBudget(t))).toBe("máy lọc không khí");
  });
});

const item = (id: string, name: string, price: number, rating = 4.7, reviews = 300): TikiSearchItem => ({ id, name, url: `https://tiki.vn/p${id}.html`, price_vnd: price, rating, review_count: reviews });

describe("rankCandidates", () => {
  it("bỏ phụ kiện, ngoài ngân sách, trùng món; xếp theo điểm × số đánh giá", () => {
    const out = rankCandidates(
      [
        item("1", "Máy lọc không khí Xiaomi 4 Lite", 2_990_000, 4.8, 2000),
        item("2", "Màng lọc thay thế cho máy lọc Xiaomi", 390_000, 4.9, 5000),
        item("3", "Máy lọc không khí Sharp FP-J30E", 4_500_000, 4.9, 800),
        item("4", "Máy lọc không khí Levoit Core 300S", 3_200_000, 4.7, 300),
        item("5", "Máy lọc không khí Xiaomi 4 Lite bản quốc tế", 2_950_000, 4.6, 100),
      ],
      "máy lọc không khí",
      parseBudget("khoảng 3 triệu"),
    );
    expect(out.map((x) => x.id)).toEqual(["1", "4"]);
  });
});

function fakeLlm(replies: Record<string, unknown>): LlmClient & { requests: ChatRequest[] } {
  const requests: ChatRequest[] = [];
  return {
    provider: "groq",
    model: "fake",
    parallelTools: false,
    requests,
    async chat(req): Promise<ChatResponse> {
      requests.push(req);
      const name = (req.toolChoice as { name: string }).name;
      if (!(name in replies)) throw new Error("model lỗi");
      return { message: { role: "assistant", content: "", tool_calls: [{ id: "c1", name, arguments: JSON.stringify(replies[name]) }] }, stop: "tool_calls", usage: { input_tokens: 50, output_tokens: 10 }, model: "fake", ms: 1 };
    },
  };
}

const product = (id: string, name: string, price: number, official: boolean, rating = 4.8, reviews = 500): TikiProduct => ({
  id,
  name,
  url: `https://tiki.vn/p${id}.html`,
  price_vnd: price,
  rating,
  review_count: reviews,
  seller: { name: official ? "Tiki Trading" : "Shop ABC", official },
  authentic: official,
  in_stock: true,
  reviews: [],
  review_days: {},
  fetched_at: new Date().toISOString(),
});

const CPS = "https://cellphones.com.vn/may-loc-khong-khi-xiaomi-4-lite.html";
const tools: RunDeps["tools"] = {
  tikiSearch: async () => [item("1", "Máy lọc không khí Xiaomi 4 Lite", 2_990_000, 4.8, 2000), item("4", "Máy lọc không khí Levoit Core 300S", 3_200_000, 4.7, 300), item("2", "Màng lọc thay thế", 390_000)],
  tikiProduct: async (id) => (id === "1" ? product("1", "Máy lọc không khí Xiaomi 4 Lite", 2_990_000, true, 4.8, 2000) : product("4", "Máy lọc không khí Levoit Core 300S", 3_200_000, false, 4.7, 300)),
  searchWeb: async (q) => (q.includes("Xiaomi") ? [{ title: "Máy lọc không khí Xiaomi 4 Lite", url: CPS, snippet: "", domain: "cellphones.com.vn", tier: 2, seller: "CellphoneS" }] : []),
  readPage: async (url) => ({ url, status: 200, title: "Máy lọc không khí Xiaomi 4 Lite", product: { name: "Máy lọc không khí Xiaomi 4 Lite", price_vnd: 2_790_000 }, text: "", fetched_at: new Date().toISOString() }),
};

describe("runAdvice", () => {
  it("hiểu nhu cầu → chọn món → thẩm định; giá / người bán / nơi rẻ hơn do code lấy", async () => {
    const events: CheckEvent[] = [];
    const llm = fakeLlm({ understand_need: { search_query: "máy lọc không khí", need_summary: "Máy lọc không khí phòng 20m², khoảng 3 triệu", assumptions: [] }, pick_options: { picks: [0, 1] } });
    const out = await runAdvice("Mình cần mua máy lọc không khí cho phòng 20m², khoảng 3 triệu", (e) => events.push(e), { llm, tools });
    expect(out.status).toBe("result");
    const a = out.advice!;
    expect(a.need_summary).toContain("20m²");
    expect(a.options).toHaveLength(2);
    const [first, second] = a.options;
    expect(first.verdict).toBe("nen_mua");
    expect(first.product.seller_tier).toBe(1);
    expect(first.cheaper[0]).toMatchObject({ seller: "CellphoneS", price: { vnd: 2_790_000 } });
    expect(second.verdict).toBe("can_nhac");
    expect(second.reasons[0].text).toContain("chưa có nhãn gian hàng chính hãng");
    expect(events.find((e) => e.event === "result")).toBeTruthy();
    expect(events[0]).toMatchObject({ event: "plan" });
  });

  it("lựa chọn có ảnh Tiki (chỉ https), món không có ảnh thì không có image_urls", async () => {
    const withImages: RunDeps["tools"] = {
      ...tools,
      tikiProduct: async (id) =>
        id === "1"
          ? { ...product("1", "Máy lọc không khí Xiaomi 4 Lite", 2_990_000, true, 4.8, 2000), images: ["http://x.vn/a.jpg", "https://salt.tikicdn.com/ts/a.jpg"] }
          : product("4", "Máy lọc không khí Levoit Core 300S", 3_200_000, false, 4.7, 300),
    };
    const llm = fakeLlm({ understand_need: { search_query: "máy lọc không khí", need_summary: "Máy lọc không khí, khoảng 3 triệu", assumptions: [] }, pick_options: { picks: [0, 1] } });
    const out = await runAdvice("Mình cần mua máy lọc không khí cho phòng 20m², khoảng 3 triệu", () => {}, { llm, tools: withImages });
    const opt1 = out.advice!.options.find((o) => o.product.name.includes("Xiaomi"))!;
    const opt4 = out.advice!.options.find((o) => o.product.name.includes("Levoit"))!;
    expect(opt1.product.image_urls).toEqual(["https://salt.tikicdn.com/ts/a.jpg"]);
    expect(opt4.product.image_urls).toBeUndefined();
  });

  it("model lỗi → code tự đọc nhu cầu và chọn theo điểm", async () => {
    const out = await runAdvice("tư vấn máy lọc không khí dưới 4 triệu", () => {}, { llm: fakeLlm({}), tools });
    expect(out.status).toBe("result");
    expect(out.advice!.options.length).toBeGreaterThan(0);
    expect(out.trace.join("\n")).toContain("code tự đọc");
  });

  it("không có món hợp → lỗi khong_co_lua_chon (tư vấn, không phải 'không tìm thấy món này')", async () => {
    const events: CheckEvent[] = [];
    const out = await runAdvice("cần mua máy lọc không khí dưới 100k", (e) => events.push(e), { llm: fakeLlm({}), tools });
    expect(out.status).toBe("error");
    expect(events.some((e) => e.event === "error" && e.data.code === "khong_co_lua_chon")).toBe(true);
  });
});

// ---------- F6: hỏi lại ngân sách / nhu cầu, dùng hồ sơ (spec cá nhân hóa 03/12) ----------

describe("parseBudget: 'trên X' là mức tối thiểu", () => {
  it("Trên 800.000 đ → min 800.000, không có max", () => {
    const b = parseBudget("Trên 800.000 đ");
    expect(b).toMatchObject({ min: 800_000 });
    expect(b?.max).toBeUndefined();
    expect(parseBudget("400.000 đ – 800.000 đ")).toMatchObject({ min: 400_000, max: 800_000 });
    expect(parseBudget("Dưới 1.250.000 đ (ngân sách còn lại)")).toMatchObject({ max: 1_250_000 });
  });
});

const PHONES = [
  item("11", "Tai nghe Bluetooth Soundcore R50i", 399_000, 4.8, 3000),
  item("12", "Tai nghe Bluetooth QCY T13", 199_000, 4.7, 5000),
  item("13", "Tai nghe Bluetooth Redmi Buds 6 Play", 299_000, 4.8, 2500),
  item("14", "Tai nghe Bluetooth JBL Wave Beam", 1_290_000, 4.8, 900),
  item("15", "Tai nghe Bluetooth Soundpeats Air4", 790_000, 4.7, 700),
  item("16", "Tai nghe Bluetooth Baseus Bowie", 590_000, 4.6, 600),
];
const phoneTools: RunDeps["tools"] = {
  tikiSearch: async () => PHONES,
  tikiProduct: async (id) => {
    const it = PHONES.find((p) => p.id === id)!;
    return product(id, it.name, it.price_vnd, true, it.rating, it.review_count);
  },
  searchWeb: async () => [],
  readPage: async (url) => ({ url, status: 404, title: "", text: "", fetched_at: new Date().toISOString() }),
};
const understand = (extra: Record<string, unknown> = {}) => ({ search_query: "tai nghe bluetooth", need_summary: "Tai nghe bluetooth", assumptions: [], ...extra });

describe("runAdvice F6: hỏi lại", () => {
  it("chưa nói ngân sách → hỏi 'chi khoảng bao nhiêu' với 3 mức lấy từ giá thật, chưa thẩm định món nào", async () => {
    const events: CheckEvent[] = [];
    let detail = 0;
    const tools = { ...phoneTools, tikiProduct: async (id: string) => (detail++, phoneTools.tikiProduct!(id)) };
    const out = await runAdvice("Tư vấn giúp mình tai nghe bluetooth", (e) => events.push(e), { llm: fakeLlm({ understand_need: understand(), pick_options: { picks: [0] } }), tools });
    expect(out.status).toBe("ask");
    const ask = events.find((e) => e.event === "ask");
    expect(ask).toMatchObject({ event: "ask", data: { kind: "ngan_sach", quick_replies: ["Dưới 400.000 đ", "400.000 đ – 800.000 đ", "Trên 800.000 đ"] } });
    for (const r of (ask as Extract<CheckEvent, { event: "ask" }>).data.quick_replies) expect(parseBudget(r)).toBeTruthy();
    expect(detail).toBe(0);
    // Như lượt hỏi tên: sau ask phải có done để luồng SSE đóng.
    expect(events.at(-1)).toMatchObject({ event: "done" });
  });

  it("trả lời 'Dưới 400.000 đ' → chỉ chọn món trong mức đó", async () => {
    const llm = fakeLlm({ understand_need: understand(), pick_options: { picks: [0, 1, 2] } });
    const out = await runAdvice("Tư vấn giúp mình tai nghe bluetooth", () => {}, { llm, tools: phoneTools }, { answers: ["Dưới 400.000 đ"] });
    expect(out.status).toBe("result");
    expect(out.advice!.options.every((o) => (o.product.price?.vnd ?? 0) <= 400_000)).toBe(true);
    expect(llm.requests[0].messages[0].content).toContain("Dưới 400.000 đ");
  });

  it("trả lời không có số ('Chưa có ngân sách') → tư vấn tiếp, không hỏi lại ngân sách", async () => {
    const events: CheckEvent[] = [];
    const out = await runAdvice("Tư vấn giúp mình tai nghe bluetooth", (e) => events.push(e), { llm: fakeLlm({ understand_need: understand(), pick_options: { picks: [0] } }), tools: phoneTools }, { answers: ["Chưa có ngân sách"] });
    expect(out.status).toBe("result");
    expect(events.some((e) => e.event === "ask")).toBe(false);
  });

  it("nhu cầu quá chung → hỏi thêm mục đích (tối đa 2 câu tổng cộng), rồi tư vấn", async () => {
    const clarify = { question: "Bạn dùng tai nghe chủ yếu để làm gì?", options: ["Chạy bộ, tập thể thao", "Nghe gọi, họp online", "Nghe nhạc hằng ngày"] };
    const events: CheckEvent[] = [];
    const llm = fakeLlm({ understand_need: understand({ clarify }), pick_options: { picks: [0] } });
    const asked = await runAdvice("tai nghe bluetooth dưới 1 triệu nên mua loại nào", (e) => events.push(e), { llm, tools: phoneTools });
    expect(asked.status).toBe("ask");
    expect(events.find((e) => e.event === "ask")).toMatchObject({ data: { kind: "nhu_cau", question: clarify.question, quick_replies: clarify.options } });
    expect(events.at(-1)).toMatchObject({ event: "done" });
    // Đã trả lời 1 câu (ngân sách có sẵn trong câu hỏi) → không hỏi nữa dù model vẫn muốn hỏi.
    const done = await runAdvice("tai nghe bluetooth dưới 1 triệu nên mua loại nào", () => {}, { llm, tools: phoneTools }, { answers: ["Chạy bộ, tập thể thao"] });
    expect(done.status).toBe("result");
    // Chưa nói ngân sách: hỏi ngân sách rồi mới tới mục đích; sau 2 câu thì thôi.
    const two = await runAdvice("Tư vấn giúp mình tai nghe bluetooth", () => {}, { llm, tools: phoneTools }, { answers: ["Dưới 400.000 đ", "Chạy bộ"] });
    expect(two.status).toBe("result");
  });

  it("hồ sơ chỉ vào lời nhắc chọn món, không vào kết quả", async () => {
    const llm = fakeLlm({ understand_need: understand(), pick_options: { picks: [0] } });
    const out = await runAdvice("tai nghe bluetooth dưới 1 triệu", () => {}, { llm, tools: phoneTools }, { profile: { gender: "nu", birth_year: 1990, interests: ["Thể thao"] } });
    expect(out.status).toBe("result");
    const pick = llm.requests.find((r) => (r.toolChoice as { name: string }).name === "pick_options")!;
    expect(pick.messages[0].content).toContain("nữ");
    expect(pick.messages[0].content).toContain("quan tâm thể thao");
    const understandReq = llm.requests.find((r) => (r.toolChoice as { name: string }).name === "understand_need")!;
    expect(understandReq.messages[0].content).not.toContain("quan tâm thể thao");
    expect(JSON.stringify(out.advice)).not.toContain("quan tâm thể thao");
    expect(out.trace.join("\n")).not.toContain("thể thao");
  });
});

describe("hồ sơ có giới tính: không ghi giả định 'chưa rõ giới tính' (mâu thuẫn với 'Đã chọn theo hồ sơ: nữ')", () => {
  const GENDER = "Chưa rõ kiểu dáng và giới tính, chọn mẫu áo khoác nam nữ phổ biến bán chạy";
  const COLOR = "Chưa nói màu: chọn màu dễ phối";
  const reply = () => ({ understand_need: { search_query: "áo khoác", need_summary: "Áo khoác dưới 500k", assumptions: [GENDER, COLOR] }, pick_options: { picks: [0] } });

  it("có hồ sơ: lời nhắc dặn không giả định giới tính, và code bỏ giả định đó nếu model vẫn ghi", async () => {
    const llm = fakeLlm(reply());
    const out = await runAdvice("cần mua áo khoác dưới 500k", () => {}, { llm, tools: phoneTools }, { profile: { gender: "nu" } });
    expect(out.status).toBe("result");
    const understandReq = llm.requests.find((r) => (r.toolChoice as { name: string }).name === "understand_need")!;
    expect(understandReq.messages[0].content).toContain("Không ghi giả định về giới tính");
    expect(out.advice!.assumptions).not.toContain(GENDER);
    expect(out.advice!.assumptions).toContain(COLOR);
  });

  it("không có hồ sơ (hoặc mua cho người khác): giữ nguyên giả định của model", async () => {
    const out = await runAdvice("cần mua áo khoác dưới 500k", () => {}, { llm: fakeLlm(reply()), tools: phoneTools });
    expect(out.advice!.assumptions).toContain(GENDER);
    const gift = await runAdvice("cần mua áo khoác dưới 500k tặng bạn", () => {}, { llm: fakeLlm(reply()), tools: phoneTools }, { profile: { gender: "nu" } });
    expect(gift.advice!.assumptions).toContain(GENDER);
  });
});

describe("tư vấn quần áo: giữ người mặc, mức giá không trùng", () => {
  it("model bỏ chữ 'nam' trong câu tìm → code giữ lại người mặc", async () => {
    const queries: string[] = [];
    const tools = { ...phoneTools, tikiSearch: async (q: string) => (queries.push(q), PHONES) };
    const llm = fakeLlm({ understand_need: { search_query: "áo thời trang", need_summary: "Áo nam", assumptions: [] }, pick_options: { picks: [0] } });
    await runAdvice("cần mua áo nam", () => {}, { llm, tools });
    expect(queries[0]).toMatch(/(^|\s)nam(\s|$)/);
  });

  it("giá dồn vào một mức (nhiều món 300.000 đ) vẫn ra các mức khác nhau để hỏi ngân sách", () => {
    const prices = [99_000, 110_000, 199_000, 289_000, 299_000, 304_000, 305_000, 308_000, 308_000, 309_000, 310_000, 320_000, 350_000];
    const tiers = budgetTiers(prices);
    expect(tiers).toBeDefined();
    expect(new Set(tiers).size).toBe(tiers!.length);
    expect(tiers!.length).toBeGreaterThanOrEqual(2);
  });
});

describe("tư vấn quần áo: lời khuyên theo loại hàng", () => {
  const SHIRT = item("21", "Áo thun nam Cotton Compact Premium", 155_000, 4.8, 191);
  const shirtTools: RunDeps["tools"] = {
    tikiSearch: async () => [SHIRT],
    tikiProduct: async () => ({ ...product("21", SHIRT.name, 155_000, false, 4.8, 191), seller: { name: "MRM Manlywear Official", official: false } }),
    searchWeb: async () => [],
    readPage: async (url) => ({ url, status: 404, title: "", text: "", fetched_at: new Date().toISOString() }),
  };
  it("shop thường bán áo: nhắc hỏi size / đổi trả (không phải bảo hành); tên shop có 'Official' vẫn nói rõ chưa có nhãn chính hãng", async () => {
    const llm = fakeLlm({ understand_need: { search_query: "áo thun nam", need_summary: "Áo thun nam dưới 200k", assumptions: [] }, pick_options: { picks: [0] } });
    const out = await runAdvice("cần mua áo thun nam dưới 200k", () => {}, { llm, tools: shirtTools });
    const o = out.advice!.options[0];
    expect(o.headline).toMatch(/đổi trả/);
    expect(o.headline).not.toMatch(/bảo hành/);
    expect(o.reasons[0].text).toContain("chưa có nhãn gian hàng chính hãng");
    expect(o.product.category).toBe("quan_ao");
  });
});
