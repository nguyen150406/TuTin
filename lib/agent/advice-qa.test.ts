import { describe, expect, it } from "vitest";
import type { ChatRequest, ChatResponse, LlmClient } from "@/lib/llm";
import type { CheckEvent } from "@/lib/schema/events";
import type { TikiProduct, TikiSearchItem } from "@/lib/tools/tiki";
import { errorView } from "@/lib/ui/check-state";
import { fallbackQuery, keepWho, parseBudget, productHead, runAdvice } from "./advice";
import type { RunDeps } from "./runner";

// Lỗi tìm được khi QA chế độ tư vấn (03/12): câu gõ thật, Gemini lỗi / quá giờ, dữ liệu Tiki lộn xộn.

const item = (id: string, name: string, price: number, rating = 4.7, reviews = 300): TikiSearchItem => ({ id, name, url: `https://tiki.vn/p${id}.html`, price_vnd: price, rating, review_count: reviews });

const product = (it: TikiSearchItem, seller = { name: "Tiki Trading", official: true }): TikiProduct => ({
  id: it.id,
  name: it.name,
  url: it.url,
  price_vnd: it.price_vnd,
  rating: it.rating,
  review_count: it.review_count,
  seller,
  authentic: seller.official,
  in_stock: true,
  reviews: [],
  review_days: {},
  fetched_at: new Date().toISOString(),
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

function toolsFor(items: TikiSearchItem[], seller?: { name: string; official: boolean }): RunDeps["tools"] & { queries: string[] } {
  const queries: string[] = [];
  return {
    queries,
    tikiSearch: async (q) => (queries.push(q), items),
    tikiProduct: async (id) => product(items.find((x) => x.id === id)!, seller),
    searchWeb: async () => [],
    readPage: async (url) => ({ url, status: 404, title: "", text: "", fetched_at: new Date().toISOString() }),
  };
}

describe("câu không dấu (model lỗi, code tự đọc)", () => {
  it("câu tìm dự phòng bỏ chữ đệm và ngân sách không dấu", () => {
    const t = "can mua tai nghe duoi 1 trieu";
    expect(fallbackQuery(t, parseBudget(t))).toBe("tai nghe");
  });

  it("tóm tắt ghi đúng 'tối đa' cho 'duoi 1 trieu'", async () => {
    const tools = toolsFor([item("1", "Tai nghe Bluetooth QCY T13", 299_000), item("2", "Tai nghe Soundcore R50i", 399_000), item("3", "Tai nghe JBL Wave", 900_000)]);
    const out = await runAdvice("can mua tai nghe duoi 1 trieu", () => {}, { llm: fakeLlm({}), tools });
    expect(out.status).toBe("result");
    expect(tools.queries[0]).toBe("tai nghe");
    expect(out.advice!.need_summary).toContain("tối đa 1.000.000 đ");
  });

  it("'ao khoac nu' (không dấu) giữ người mặc là nữ, không thêm chữ thừa", () => {
    expect(keepWho("tim ao khoac nu", "áo khoác")).toBe("áo khoác nữ");
    expect(keepWho("tim ao khoac nu", "áo khoác nữ")).toBe("áo khoác nữ");
  });
});

describe("chỉ chọn đúng loại hàng, đúng người dùng (kể cả khi model lỗi / chọn bừa)", () => {
  // Tiki thật 03/12 cho "giày chạy bộ nam": lẫn máy chạy bộ, đai chạy bộ, giày nữ.
  const SHOES = [
    item("1", "Giày Nam Skechers 54667-PERFORMANCE-BKRD", 945_000, 0, 0),
    item("2", "Máy Chạy Bộ,Máy Đi Bộ Trên Không Cỡ Lớn DNS008 Đại Nam Sport Chịu Lực 150kg Hàng Việt Nam", 1_499_000, 5, 2),
    item("3", "Máy chạy bộ đi bộ trên không thiết kế mới KM607 tiện ích tại chỗ tại nhà", 1_699_000, 0, 0),
    item("4", "Đai Chạy Bộ Đa Năng Hàng Chính Hãng", 635_000, 4.6, 41),
    item("5", "GIÀY CHẠY BỘ VÀ ĐI BỘ ĐỊA HÌNH CHO NỮ SPEEDCROSS 6 W", 1_380_000, 4.5, 10),
    item("6", "Giày chạy bộ nam Biti's Hunter Running", 890_000, 4.8, 120),
    item("7", "GIÀY CHẠY BỘ THÀNH PHỐ Nữ/Unisex ON CLOUDMONSTER 2", 1_900_000, 0, 0),
  ];

  it("model lỗi: 'giày chạy bộ nam dưới 2 triệu' không ra máy chạy bộ, đai chạy bộ, giày nữ", async () => {
    const out = await runAdvice("cần mua giày chạy bộ nam size 42 dưới 2 triệu", () => {}, { llm: fakeLlm({}), tools: toolsFor(SHOES) });
    expect(out.status).toBe("result");
    const names = out.advice!.options.map((o) => o.product.name);
    expect(names.length).toBeGreaterThan(0);
    for (const n of names) expect(n).toMatch(/giày/i);
    expect(names).not.toContain(SHOES[4].name); // giày nữ
    expect(names).toContain(SHOES[5].name);
  });

  it("model chọn bừa cả máy chạy bộ: code vẫn bỏ món sai loại", async () => {
    const llm = fakeLlm({ understand_need: { search_query: "giày chạy bộ nam", need_summary: "Giày chạy bộ nam dưới 2 triệu", assumptions: [] }, pick_options: { picks: [0, 1, 2] } });
    const out = await runAdvice("cần mua giày chạy bộ nam dưới 2 triệu", () => {}, { llm, tools: toolsFor(SHOES) });
    for (const o of out.advice!.options) expect(o.product.name).toMatch(/giày/i);
  });

  it("hỏi đồ nữ không ra đồ ghi rõ 'nam'", async () => {
    const JACKETS = [
      item("21", "Áo khoác nữ dù BUECLION GIRL đẹp phong cách", 220_750, 4.5, 30),
      item("22", "Áo Khoác Nam Áo Khoác Dù Dày Nam Trơn Cao Cấp", 199_000, 4.5, 539),
      item("23", "Áo khoác dù lửa túi hộp unisex – Áo khoác nam nữ", 383_500, 4.2, 12),
      item("24", "ÁO KHOÁC DÙ NỮ 2 LỚP CÓ NÓN", 226_000, 5, 1),
    ];
    const out = await runAdvice("tìm áo khoác nữ dưới 500k", () => {}, { llm: fakeLlm({}), tools: toolsFor(JACKETS) });
    const names = out.advice!.options.map((o) => o.product.name);
    expect(names).not.toContain(JACKETS[1].name);
    expect(names).toContain(JACKETS[2].name);
  });

  it.each([
    ["giày chạy bộ nam", "giày"],
    ["áo khoác nữ", "áo khoác"],
    ["máy lọc không khí", "máy lọc"],
    ["tai nghe chống ồn", "tai nghe"],
    ["đồ chơi cho bé 3 tuổi", "đồ chơi"],
    ["sữa cho bé 1 tuổi", "sữa"],
    ["laptop sinh viên", "laptop"],
    ["quà sinh nhật cho mẹ", undefined],
  ])("loại hàng của '%s' là %s", (q, head) => {
    expect(productHead(q)).toBe(head);
  });

  it("câu không rõ loại ('quà sinh nhật cho mẹ') không bị lọc mất hết", async () => {
    const GIFTS = [item("31", "Nước hoa nữ Charme 50ml", 450_000), item("32", "Túi xách nữ da thật", 520_000), item("33", "Khăn lụa tơ tằm", 390_000)];
    const out = await runAdvice("mua quà sinh nhật cho mẹ 500k", () => {}, { llm: fakeLlm({}), tools: toolsFor(GIFTS) });
    expect(out.status).toBe("result");
    expect(out.advice!.options.length).toBe(3);
  });
});

describe("trả lời câu hỏi ngân sách bằng số trần", () => {
  const PHONES = [
    item("11", "Tai nghe Bluetooth Soundcore R50i", 399_000, 4.8, 3000),
    item("12", "Tai nghe Bluetooth QCY T13", 199_000, 4.7, 5000),
    item("14", "Tai nghe Bluetooth JBL Wave Beam", 1_290_000, 4.8, 900),
    item("15", "Tai nghe Bluetooth Soundpeats Air4", 790_000, 4.7, 700),
  ];
  const understand = { search_query: "tai nghe bluetooth", need_summary: "Tai nghe bluetooth", assumptions: [] };

  it("gõ '400' sau câu hỏi ngân sách → chỉ chọn món quanh 400.000 đ", async () => {
    const llm = fakeLlm({ understand_need: understand, pick_options: { picks: [0, 1, 2] } });
    const out = await runAdvice("Tư vấn giúp mình tai nghe bluetooth", () => {}, { llm, tools: toolsFor(PHONES) }, { answers: ["400"] });
    expect(out.status).toBe("result");
    expect(out.advice!.options.map((o) => o.product.price?.vnd)).toEqual([399_000]);
  });

  it("bấm 'Dưới 2.000.000 đ (ngân sách tháng còn lại)' → món rẻ (199k–790k) vẫn được chọn, không bị bỏ vì 'quá rẻ'", async () => {
    const reply = "Dưới 2.000.000 đ (ngân sách tháng còn lại)";
    expect(parseBudget(reply, { answer: true })?.min).toBeUndefined();
    const llm = fakeLlm({ understand_need: understand, pick_options: { picks: [0, 1, 2] } });
    const out = await runAdvice("Tư vấn giúp mình tai nghe bluetooth", () => {}, { llm, tools: toolsFor(PHONES) }, { answers: [reply] });
    expect(out.status).toBe("result");
    expect(out.advice!.options.length).toBe(3);
  });

  it("câu có sẵn ngân sách: câu trả lời mục đích 'phòng 25 m2' không bị đọc thành tiền", async () => {
    const llm = fakeLlm({ understand_need: understand, pick_options: { picks: [0, 1, 2] } });
    const out = await runAdvice("tai nghe bluetooth dưới 1 triệu", () => {}, { llm, tools: toolsFor(PHONES) }, { answers: ["Dùng ở phòng 25 m2"] });
    expect(out.status).toBe("result");
    expect(out.advice!.options.every((o) => (o.product.price?.vnd ?? 0) <= 1_000_000)).toBe(true);
    expect(out.advice!.options.length).toBeGreaterThan(1);
  });
});

describe("lỗi khi tư vấn nói đúng nguyên nhân", () => {
  const errorOf = (events: CheckEvent[]) => events.find((e): e is Extract<CheckEvent, { event: "error" }> => e.event === "error")?.data;

  it("Tiki không trả lời (chặn / quá giờ) → lỗi hệ thống (có Thử lại), không bảo người dùng sửa câu", async () => {
    const events: CheckEvent[] = [];
    const tools = { ...toolsFor([]), tikiSearch: async () => Promise.reject(new Error("Tiki tạm chặn truy cập tự động")) };
    const out = await runAdvice("cần mua tai nghe dưới 1 triệu", (e) => events.push(e), { llm: fakeLlm({}), tools });
    expect(out.status).toBe("error");
    expect(errorOf(events)?.code).toBe("loi_he_thong");
  });

  it("đọc chi tiết mọi món đều lỗi → lỗi hệ thống, không nói 'chưa đủ tin cậy'", async () => {
    const events: CheckEvent[] = [];
    const tools = { ...toolsFor([item("1", "Tai nghe QCY T13", 299_000)]), tikiProduct: async () => Promise.reject(new Error("Tiki trả 429")) };
    await runAdvice("cần mua tai nghe dưới 1 triệu", (e) => events.push(e), { llm: fakeLlm({}), tools });
    expect(errorOf(events)?.code).toBe("loi_he_thong");
  });

  it("có món nhưng không món nào trong ngân sách ('dưới 10k') → nói rõ là do mức giá", async () => {
    const events: CheckEvent[] = [];
    await runAdvice("cần mua tai nghe dưới 10k", (e) => events.push(e), { llm: fakeLlm({}), tools: toolsFor([item("1", "Tai nghe QCY T13", 299_000)]) });
    const err = errorOf(events)!;
    expect(err.code).toBe("khong_co_lua_chon");
    expect(err.message).toContain("10.000 đ");
  });

  it("Tiki không có món nào → khong_co_lua_chon (không phải 'không tìm thấy món này ở đâu khác')", async () => {
    const events: CheckEvent[] = [];
    await runAdvice("cần mua abcxyz qwerty dưới 1 triệu", (e) => events.push(e), { llm: fakeLlm({}), tools: toolsFor([]) });
    expect(errorOf(events)?.code).toBe("khong_co_lua_chon");
    expect(errorView("khong_co_lua_chon", "cần mua abcxyz qwerty").title).not.toContain("ở đâu khác");
  });
});

describe("hồ sơ (giới tính) khi câu hỏi quần áo / giày không nói người mặc", () => {
  const JACKETS = [
    item("41", "Áo Khoác Nam Áo Khoác Dù Dày Nam Trơn Cao Cấp", 199_000, 4.5, 539),
    item("42", "Áo Khoác Nam Dù Hai Lớp Lót Nỉ", 189_000, 4.5, 251),
    item("43", "Áo khoác nữ dù BUECLION GIRL đẹp phong cách", 220_750, 4.5, 30),
    item("44", "ÁO KHOÁC DÙ NỮ 2 LỚP CÓ NÓN", 226_000, 5, 21),
  ];

  it("hồ sơ nữ + 'cần mua áo khoác' → tìm áo khoác nữ, không ra đồ nam (kể cả khi model lỗi)", async () => {
    const tools = toolsFor(JACKETS);
    const out = await runAdvice("cần mua áo khoác dưới 500k", () => {}, { llm: fakeLlm({}), tools }, { profile: { gender: "nu" } });
    expect(tools.queries[0]).toMatch(/nữ/);
    const names = out.advice!.options.map((o) => o.product.name);
    expect(names.length).toBeGreaterThan(0);
    for (const n of names) expect(n).not.toMatch(/Nam/);
    // Hồ sơ không lộ ra tóm tắt (kết quả chia sẻ được) hay trace.
    expect(out.advice!.need_summary).not.toMatch(/nữ/);
    expect(out.trace.join("\n")).not.toMatch(/nữ/);
  });

  it("đã có giới tính trong hồ sơ thì không hỏi lại 'nam hay nữ' (thấy trên màn 390px)", async () => {
    const events: CheckEvent[] = [];
    const clarify = { question: "Bạn cần tìm áo khoác cho nam hay nữ?", options: ["Áo khoác nam", "Áo khoác nữ"] };
    const llm = fakeLlm({ understand_need: { search_query: "áo khoác", need_summary: "Áo khoác dưới 500k", assumptions: [], clarify }, pick_options: { picks: [0] } });
    const out = await runAdvice("cần mua áo khoác dưới 500k", (e) => events.push(e), { llm, tools: toolsFor(JACKETS) }, { profile: { gender: "nu" } });
    expect(out.status).toBe("result");
    expect(events.some((e) => e.event === "ask")).toBe(false);
    expect(llm.requests[0].messages[0].content).toMatch(/Không hỏi nam hay nữ/);
    // Không có hồ sơ thì vẫn hỏi được.
    const asked = await runAdvice("cần mua áo khoác dưới 500k", () => {}, { llm, tools: toolsFor(JACKETS) });
    expect(asked.status).toBe("ask");
  });

  it("mua cho người khác ('cho bố') thì theo câu hỏi, không theo hồ sơ", async () => {
    const tools = toolsFor(JACKETS);
    await runAdvice("cần mua áo khoác cho bố dưới 500k", () => {}, { llm: fakeLlm({}), tools }, { profile: { gender: "nu" } });
    expect(tools.queries[0]).not.toMatch(/nữ/);
  });

  it("món không phải quần áo / giày (tai nghe) không thêm giới tính vào câu tìm", async () => {
    const tools = toolsFor([item("1", "Tai nghe QCY T13", 299_000)]);
    await runAdvice("cần mua tai nghe dưới 1 triệu", () => {}, { llm: fakeLlm({}), tools }, { profile: { gender: "nu" } });
    expect(tools.queries[0]).toBe("tai nghe");
  });
});

describe("model trả hơi sai mẫu (dài quá, chọn 4 món) vẫn dùng được", () => {
  const PHONES = [
    item("11", "Tai nghe Bluetooth Soundcore R50i", 399_000, 4.8, 3000),
    item("12", "Tai nghe Bluetooth QCY T13", 199_000, 4.7, 5000),
    item("13", "Tai nghe Bluetooth Redmi Buds 6 Play", 299_000, 4.8, 2500),
    item("15", "Tai nghe Bluetooth Soundpeats Air4", 790_000, 4.7, 700),
  ];

  it("tóm tắt dài hơn 140 ký tự, 4 giả định → cắt bớt, không bỏ cả câu trả lời của model", async () => {
    const llm = fakeLlm({
      understand_need: { search_query: "tai nghe bluetooth chống ồn", need_summary: `Tai nghe bluetooth chống ồn ${"rất ".repeat(40)}tốt`, assumptions: ["a", "b", "c", "d"] },
      pick_options: { picks: [3, 2, 1, 0] },
    });
    const out = await runAdvice("cần mua tai nghe bluetooth", () => {}, { llm, tools: toolsFor(PHONES) }, { answers: ["Chưa có ngân sách"] });
    expect(out.trace.join("\n")).not.toContain("code tự đọc");
    expect(out.advice!.need_summary.startsWith("Tai nghe bluetooth chống ồn")).toBe(true);
    expect(out.advice!.need_summary.length).toBeLessThanOrEqual(140);
    // Model chọn 4 món (số thứ tự trong danh sách xếp theo điểm: QCY, R50i, Redmi, Soundpeats): lấy 3 món đầu model chọn.
    expect(out.trace.join("\n")).not.toContain("model không chọn");
    expect(out.advice!.options.map((o) => o.product.name).sort()).toEqual([PHONES[0].name, PHONES[2].name, PHONES[3].name].sort());
  });

  it("Gemini ghi \"clarify\": null (thấy trên server local 03/12) → vẫn dùng câu trả lời, không tự đọc câu không dấu", async () => {
    const queries: string[] = [];
    const tools = { ...toolsFor(PHONES), tikiSearch: async (q: string) => (queries.push(q), PHONES) };
    const llm = fakeLlm({ understand_need: { search_query: "tai nghe bluetooth", need_summary: "Cần mua tai nghe bluetooth dưới 1 triệu.", assumptions: null, clarify: null }, pick_options: { picks: [0] } });
    const out = await runAdvice("can mua tai nghe bluetooth duoi 1 trieu", () => {}, { llm, tools });
    expect(out.trace.join("\n")).not.toContain("code tự đọc");
    expect(queries[0]).toBe("tai nghe bluetooth");
    expect(out.advice!.need_summary).toBe("Cần mua tai nghe bluetooth dưới 1 triệu.");
  });

  it("model chọn rõ là không món nào hợp (picks: []) → báo chưa có lựa chọn, không tự đưa 3 món sai loại", async () => {
    const events: CheckEvent[] = [];
    const llm = fakeLlm({ understand_need: { search_query: "tai nghe bluetooth", need_summary: "Tai nghe bluetooth", assumptions: [] }, pick_options: { picks: [] } });
    const out = await runAdvice("cần mua tai nghe bluetooth dưới 1 triệu", (e) => events.push(e), { llm, tools: toolsFor(PHONES) });
    expect(out.status).toBe("error");
    expect(events.find((e) => e.event === "error")).toMatchObject({ data: { code: "khong_co_lua_chon" } });
    expect(events.some((e) => e.event === "result")).toBe(false);
  });

  it("câu hỏi lại có lựa chọn dài hơn 60 ký tự vẫn hỏi được", async () => {
    const events: CheckEvent[] = [];
    const clarify = { question: "Bạn dùng tai nghe chủ yếu để làm gì?", options: ["Chạy bộ, tập thể thao ngoài trời mỗi sáng sớm và cuối tuần cùng bạn bè", "Nghe gọi"] };
    const llm = fakeLlm({ understand_need: { search_query: "tai nghe bluetooth", need_summary: "Tai nghe bluetooth", assumptions: [], clarify }, pick_options: { picks: [0] } });
    const out = await runAdvice("tai nghe bluetooth dưới 1 triệu nên mua loại nào", (e) => events.push(e), { llm, tools: toolsFor(PHONES) });
    expect(out.status).toBe("ask");
    const ask = events.find((e): e is Extract<CheckEvent, { event: "ask" }> => e.event === "ask")!;
    expect(ask.data.kind).toBe("nhu_cau");
    expect(ask.data.quick_replies.every((r) => r.length <= 60)).toBe(true);
  });
});

describe("chữ trên thẻ gọn gàng", () => {
  it("tên Tiki có khoảng trắng thừa ở đầu / cuối (thấy 03/12) được cắt; bước 'Thẩm định' không có hai dấu cách", async () => {
    const events: CheckEvent[] = [];
    const tools = toolsFor([item("1", " Áo khoác nữ dù BUECLION GIRL  ", 220_750, 4.6, 40)]);
    const out = await runAdvice("tìm áo khoác nữ dưới 500k", (e) => events.push(e), { llm: fakeLlm({}), tools });
    expect(out.advice!.options[0].product.name).toBe("Áo khoác nữ dù BUECLION GIRL");
    const labels = events.flatMap((e) => (e.event === "step" ? [e.data.label] : []));
    expect(labels.some((l) => l.startsWith("Thẩm định Áo khoác"))).toBe(true);
    expect(labels.every((l) => !/\s{2}/.test(l))).toBe(true);
  });

  it("model lỗi: tóm tắt do code viết bắt đầu bằng chữ hoa", async () => {
    const out = await runAdvice("cần mua tai nghe dưới 1 triệu", () => {}, { llm: fakeLlm({}), tools: toolsFor([item("1", "Tai nghe QCY T13", 299_000)]) });
    expect(out.advice!.need_summary).toBe("Tai nghe, tối đa 1.000.000 đ");
  });

  it("món 'Nên mua' không ghi 'đáng cân nhắc' (trùng chữ nhãn Cân nhắc)", async () => {
    const out = await runAdvice("cần mua tai nghe dưới 1 triệu", () => {}, { llm: fakeLlm({}), tools: toolsFor([item("1", "Tai nghe QCY T13", 299_000, 4.8, 500)]) });
    const o = out.advice!.options[0];
    expect(o.verdict).toBe("nen_mua");
    expect(o.headline).not.toMatch(/cân nhắc/i);
  });
});

describe("không ghi chữ người dùng gõ vào trace (trace vào log check_done và DB)", () => {
  it("câu tìm / tìm rộng không có trong trace", async () => {
    const tools = toolsFor([item("1", "Que thử thai Quickstick", 25_000, 4.8, 900)]);
    const llm = fakeLlm({ understand_need: { search_query: "que thử thai 2 vạch", need_summary: "Que thử thai", assumptions: [] }, pick_options: { picks: [0] } });
    const out = await runAdvice("cần mua que thử thai 2 vạch dưới 100k", () => {}, { llm, tools });
    expect(out.status).toBe("result");
    expect(out.trace.join("\n")).not.toMatch(/que thử thai/i);
  });
});

describe("shop thường có chữ 'Official Store' / 'Mall' trong tên", () => {
  it.each(["BG Việt Nam Official Store", "Thế Giới Đồ Chơi Trẻ Em Chính Hãng Official Store", "Gia Dụng Mall"])("'%s': thẻ vẫn nói rõ chưa có nhãn chính hãng", async (name) => {
    const tools = toolsFor([item("1", "Máy chạy bộ KM607", 1_699_000, 4.6, 80)], { name, official: false });
    const out = await runAdvice("cần mua máy chạy bộ dưới 2 triệu", () => {}, { llm: fakeLlm({}), tools });
    const o = out.advice!.options[0];
    expect(o.reasons[0].text).toContain("chưa có nhãn gian hàng chính hãng");
    expect(o.headline).toMatch(/Shop thường/);
  });
});
