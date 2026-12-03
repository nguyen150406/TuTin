import { beforeEach, describe, expect, it } from "vitest";
import { LlmError, type ChatRequest, type ChatResponse, type LlmClient, type ToolCall } from "@/lib/llm";
import type { CheckEvent } from "@/lib/schema/events";
import { hostCooling, resetHostHealth } from "@/lib/tools/host-health";
import { PageError } from "@/lib/tools/read-page";
import type { SearchHit } from "@/lib/tools/search-web";
import type { TikiProduct } from "@/lib/tools/tiki";
import { cacheKeyOf, depthFor, pickRetailers, refineTypedName, runCheck, searchQuery, shortQuery, type RunDeps } from "./runner";
import { compare, pricesInText, toolDefs } from "./tools";

const TIKI = "https://tiki.vn/tai-nghe-redmi-buds-6-play-p279323604.html";
const FPT = "https://fptshop.com.vn/phu-kien/tai-nghe-redmi-buds-6-play";
const CPS = "https://cellphones.com.vn/tai-nghe-redmi-buds-6-play.html";

const tikiProduct = async (): Promise<TikiProduct> => ({
  id: "279323604",
  name: "Tai nghe Bluetooth Xiaomi Redmi Buds 6 Play",
  url: TIKI,
  price_vnd: 302000,
  rating: 4.8,
  review_count: 120,
  seller: { name: "Tiki Trading", official: true },
  authentic: true,
  in_stock: true,
  reviews: [],
  review_days: {},
  fetched_at: new Date().toISOString(),
});

const HITS: SearchHit[] = [
  { title: "Tai nghe Redmi Buds 6 Play", url: FPT, snippet: "", domain: "fptshop.com.vn", tier: 2, seller: "FPT Shop" },
  { title: "Tai nghe Redmi Buds 6 Play", url: CPS, snippet: "", domain: "cellphones.com.vn", tier: 2, seller: "CellphoneS" },
];

const PAGES: Record<string, { name: string; price?: number; text: string }> = {
  [FPT]: { name: "Tai nghe Bluetooth Xiaomi Redmi Buds 6 Play", price: 269000, text: "Giá 269.000 ₫" },
  [CPS]: { name: "Tai nghe Xiaomi Redmi Buds 6 Play", text: "Redmi Buds 6 Play\nGiá 275.000 ₫\nBảo hành 12 tháng" },
};

const tools: RunDeps["tools"] = {
  tikiProduct,
  searchWeb: async () => HITS,
  tikiSearch: async () => [],
  readPage: async (url) => {
    const p = PAGES[url] ?? { name: "Trang khác", text: "" };
    return { url, status: 200, title: p.name, product: p.price ? { name: p.name, price_vnd: p.price } : undefined, text: p.text, fetched_at: new Date().toISOString() };
  },
};

let callSeq = 0;
const call = (name: string, args: unknown): ToolCall => ({ id: `c${++callSeq}`, name, arguments: JSON.stringify(args) });

/** Model giả: trả lần lượt các lượt gọi công cụ đã soạn sẵn, ghi lại request. */
function fakeLlm(turns: (ToolCall[] | Error)[], onChat?: () => void, provider: LlmClient["provider"] = "groq"): LlmClient & { requests: ChatRequest[] } {
  const requests: ChatRequest[] = [];
  let i = 0;
  return {
    provider,
    model: "fake",
    parallelTools: false,
    requests,
    async chat(req): Promise<ChatResponse> {
      onChat?.();
      requests.push(structuredClone({ ...req, signal: undefined }));
      const t = turns[Math.min(i++, turns.length - 1)];
      if (t instanceof Error) throw t;
      return {
        message: { role: "assistant", content: "", tool_calls: t.length ? t : undefined },
        stop: t.length ? "tool_calls" : "end",
        usage: { input_tokens: 100, output_tokens: 20 },
        model: "fake",
        ms: 1,
      };
    },
  };
}

const SUBMIT = call("submit_result", {
  product: { name: "Redmi Buds 6 Play", platform: "tiki", category: "khac", url: TIKI, price: { vnd: 302000 } },
  verdict: "nen_mua",
  headline: "Tiki tự bán, FPT Shop đang rẻ hơn 33.000 đ",
  reasons: [
    { text: "Tiki Trading bán, có nhãn chính hãng", source_ids: ["s1"] },
    { text: "FPT Shop bán 269.000 đ", source_ids: ["s2"] },
  ],
  scam_signals: [],
  cheaper: [
    { seller: "CellphoneS", tier: 2, price: { vnd: 275000 }, url: CPS, trust_reason: "Nhà bán lẻ lớn", source_id: "s3" },
    { seller: "FPT Shop", tier: 2, price: { vnd: 269000 }, url: FPT, trust_reason: "Nhà bán lẻ lớn", source_id: "s2" },
  ],
  alternatives: [],
  sources: [
    { id: "s1", title: "Tiki", url: TIKI, kind: "san" },
    { id: "s2", title: "FPT Shop", url: FPT, kind: "nha_ban_le" },
    { id: "s3", title: "CellphoneS", url: CPS, kind: "nha_ban_le" },
  ],
  confidence: "cao",
});

async function run(llm: LlmClient, text = `Xem giúp ${TIKI}`, extra: Partial<RunDeps> = {}, nameHint?: string) {
  const events: CheckEvent[] = [];
  const out = await runCheck({ text, nameHint }, (e) => events.push(e), { llm, tools, ...extra });
  return { out, events, types: events.map((e) => e.event) };
}

/** Lượt kiểm tra chính (có công cụ submit_result), bỏ qua lượt "lọc tên" khi người dùng gõ tên. */
const mainReq = (llm: { requests: ChatRequest[] }) => {
  const r = llm.requests.find((x) => x.tools?.some((t) => t.name === "submit_result"));
  if (!r) throw new Error("không có lượt kiểm tra chính");
  return r;
};

const resultOf = (events: CheckEvent[]) => {
  const e = events.find((x) => x.event === "result");
  if (e?.event !== "result" || e.data.mode !== "tham_dinh") throw new Error("không có kết quả thẩm định");
  return e.data;
};

beforeEach(() => resetHostHealth());

describe("runCheck (SAA-22)", () => {
  it("gom bằng chứng bằng code, model nộp ngay ở vòng 1, kiểm chứng giữ đúng chỗ rẻ hơn", async () => {
    const llm = fakeLlm([[SUBMIT]]);
    const { out, events, types } = await run(llm);
    expect(out.status).toBe("result");
    expect(out.submitted).toBe(true);
    expect(out.rounds).toBe(1);
    expect(types[0]).toBe("step");
    expect(types.indexOf("plan")).toBeLessThan(types.indexOf("result"));
    expect(types.slice(-2)).toEqual(["result", "done"]);
    const r = resultOf(events);
    expect(r.verdict).toBe("nen_mua");
    expect(r.partial).toBe(false);
    expect(r.cheaper.map((c) => c.price.vnd)).toEqual([269000, 275000]);
    expect(r.product.seller_tier).toBe(1);
    expect(r.seller_questions).toBeUndefined(); // agent không viết câu hỏi → không có câu mẫu của code
    // Tin nhắn đầu có dữ liệu Tiki + nhà bán lẻ đã so khớp; giá CPS đọc từ chữ trang.
    const first = llm.requests[0].messages[0].content;
    expect(first).toContain("302000");
    expect(first).toContain('"match":"chac_chan"');
    expect(first).toContain("275.000 ₫");
    expect(first).toContain("rẻ hơn sản phẩm gốc 33.000 đ");
    expect(llm.requests[0].toolChoice).toBe("auto");
    expect(llm.requests[0].tools?.map((t) => t.name)).toContain("submit_result"); // link: không có lượt lọc tên
    // Mọi bước đều gắn plan_step_id.
    expect(events.every((e) => e.event !== "step" || e.data.plan_step_id)).toBe(true);
  });

  it("link Tiki có đủ đánh giá → agent gắn nhãn, code tính điểm sau lọc, nguồn là trang Tiki (F1)", async () => {
    const withReviews: RunDeps["tools"] = {
      ...tools,
      tikiProduct: async () => ({
        ...(await tikiProduct()),
        reviews: [
          { rating: 5, content: "Tuyệt vời, rất đáng tiền nhé mọi người", purchased: true, date: "2026-11-01T08:00:00.000Z" },
          { rating: 5, content: "Tuyệt vời, rất đáng tiền nhé mọi người", purchased: true, date: "2026-11-02T08:00:00.000Z" },
          { rating: 4, content: "Âm bass ổn, mic gọi điện hơi nhỏ", purchased: true, date: "2026-11-03T08:00:00.000Z" },
          { rating: 4, content: "Pin đủ dùng cả ngày, đeo lâu hơi mỏi", purchased: true, date: "2026-11-04T08:00:00.000Z" },
          { rating: 5, content: "Kết nối nhanh, nghe nhạc rõ, giá hợp lý", purchased: true, date: "2026-11-05T08:00:00.000Z" },
        ],
      }),
    };
    const args = JSON.parse(SUBMIT.arguments);
    const labeled = call("submit_result", { ...args, review_labels: [{ id: "r1", dang_ngo: true, ly_do: "Lặp nguyên văn" }, { id: "r2", dang_ngo: true, ly_do: "Lặp nguyên văn" }, { id: "r42", dang_ngo: true }] });
    const llm = fakeLlm([[labeled]]);
    const { events } = await run(llm, undefined, { tools: withReviews });
    const first = llm.requests[0].messages[0].content;
    expect(first).toContain("reviews_to_label");
    expect(first).toContain('"id":"r1"');
    const r = resultOf(events);
    expect(r.review_insight?.checked).toBe("Đọc 5 đánh giá trên Tiki · 2 đáng ngờ · bỏ ra thì 5 đánh giá này từ 4,6★ còn 4,3★");
    expect(r.review_insight?.adjusted_rating).toBe(4.3);
    expect(r.review_insight?.flagged?.[0]).toEqual({ quote: "Tuyệt vời, rất đáng tiền nhé mọi người", why: "Lặp nguyên văn" });
    const src = r.sources.find((s) => r.review_insight?.source_ids.includes(s.id));
    expect(src?.url).toBe(TIKI);
  });

  it("agent tự viết câu hỏi cho shop; Gemini chạy reasoning_effort medium, Groq để mặc định", async () => {
    const args = JSON.parse(SUBMIT.arguments);
    const qs = ["Shop ơi, tai nghe bảo hành mấy tháng ạ?", "Hộp còn nguyên seal không ạ?"];
    const gem = fakeLlm([[call("submit_result", { ...args, seller_questions: qs })]], undefined, "gemini");
    const { events } = await run(gem);
    expect(resultOf(events).seller_questions).toEqual(qs);
    expect(gem.requests[0].effort).toBe("medium");
    const groq = fakeLlm([[SUBMIT]]);
    await run(groq);
    expect(groq.requests[0].effort).toBeUndefined();
  });

  it("model không ghi nơi rẻ hơn → code không tự thêm (agent quyết)", async () => {
    const args = JSON.parse(SUBMIT.arguments);
    const { events } = await run(fakeLlm([[call("submit_result", { ...args, cheaper: [] })]]));
    expect(resultOf(events).cheaper).toEqual([]);
  });

  it("món từ 1 triệu → tìm review độc lập song song, đưa model tóm tắt; món rẻ thì không (SAA-20)", async () => {
    const queries: { q: string; review: boolean }[] = [];
    const REVIEW = "https://tinhte.vn/thread/danh-gia-redmi-buds-6-play.1";
    const mk = (price: number): RunDeps["tools"] => ({
      ...tools,
      tikiProduct: async () => ({ ...(await tikiProduct()), price_vnd: price }),
      searchWeb: async (q, o) => {
        const review = Boolean(o?.domains?.includes("tinhte.vn"));
        queries.push({ q, review });
        return review ? [{ title: "Đánh giá Redmi Buds 6 Play: pin trâu, bass hơi yếu", url: REVIEW, snippet: "Pin 30 giờ, bass hơi yếu", domain: "tinhte.vn" }] : HITS;
      },
    });
    const llm = fakeLlm([[SUBMIT]]);
    const { events } = await run(llm, undefined, { tools: mk(1_500_000) });
    expect(queries.filter((x) => x.review).map((x) => x.q)).toEqual(["Tai nghe Bluetooth Xiaomi Redmi Buds 6 Play đánh giá"]);
    expect(llm.requests[0].messages[0].content).toContain("independent_reviews");
    expect(llm.requests[0].messages[0].content).toContain(REVIEW);
    expect(events.some((e) => e.event === "step" && e.data.label === "Tìm review độc lập" && e.data.status === "done")).toBe(true);

    queries.length = 0;
    const cheap = fakeLlm([[SUBMIT]]);
    await run(cheap, undefined, { tools: mk(302_000) });
    expect(queries.some((x) => x.review)).toBe(false);
    expect(cheap.requests[0].messages[0].content).not.toContain("independent_reviews");
  });

  it("có kết quả trong cache 24h → trả luôn, không gọi model / công cụ", async () => {
    const llm = fakeLlm([[SUBMIT]]);
    const keys: string[] = [];
    const cached = { ...(await run(fakeLlm([[SUBMIT]]))).out.result! };
    const { out, types } = await run(llm, TIKI, { cache: async (k) => (keys.push(k), cached) });
    expect(keys).toEqual(["v3:tiki:279323604"]);
    expect(out.cached).toBe(true);
    expect(llm.requests).toHaveLength(0);
    expect(types.slice(-2)).toEqual(["result", "done"]);
    expect(types).not.toContain("plan");
  });

  it("kết quả cache không đúng mẫu hiện tại (bản cũ lưu trước khi sửa) → coi như không có cache, kiểm lại (bản thật 03/12)", async () => {
    const old = (await run(fakeLlm([[SUBMIT]]))).out.result!;
    // Bản 03/12 trước bff8fbf lưu câu trích rỗng; giao diện kiểm mẫu, thấy sai thì hiện "Có lỗi phía TuTin".
    const bad = { ...old, review_insight: { checked: "Đọc 5 đánh giá trên Tiki · 2 đáng ngờ", flagged: [{ quote: "", why: "Không có nội dung" }], source_ids: [] } };
    const llm = fakeLlm([[SUBMIT]]);
    const { out } = await run(llm, TIKI, { cache: async () => bad });
    expect(out.cached).toBeFalsy();
    expect(llm.requests.length).toBeGreaterThan(0);
    expect(out.status).toBe("result");
  });

  it("chỉ trả cache (hết lượt / hạn mức): có cache vẫn trả; không có thì báo lỗi, không gọi model", async () => {
    const cacheOnly = { code: "het_luot" as const, message: "Hết lượt" };
    const cached = { ...(await run(fakeLlm([[SUBMIT]]))).out.result! };
    const hit = await run(fakeLlm([[SUBMIT]]), TIKI, { cacheOnly, cache: async () => cached });
    expect(hit.out.cached).toBe(true);
    expect(hit.types.slice(-2)).toEqual(["result", "done"]);

    const llm = fakeLlm([[SUBMIT]]);
    const miss = await run(llm, TIKI, { cacheOnly, cache: async () => undefined });
    expect(miss.out.status).toBe("error");
    expect(miss.out.searches).toBe(0);
    expect(llm.requests).toHaveLength(0);
    expect(miss.events.find((e) => e.event === "error")?.data).toEqual({ code: "het_luot", message: "Hết lượt" });
  });

  it("đếm token theo model và số lần tìm kiếm (tính chi phí)", async () => {
    const { out } = await run(fakeLlm([[SUBMIT]]));
    expect(out.usageByModel).toEqual({ fake: { input_tokens: 100, output_tokens: 20 } });
    expect(out.searches).toBeGreaterThan(0);
  });

  it("gợi ý dấu hiệu lừa đảo (scam_hints): đưa agent; agent bỏ qua gợi ý nặng → viết lại một lần, vẫn gắn, không nen_mua", async () => {
    const scamTools: RunDeps["tools"] = {
      ...tools,
      tikiProduct: async () => ({
        ...(await tikiProduct()),
        seller: { name: "Shop Thảo Dược", official: false },
        description: "Viên uống thảo dược giúp chữa khỏi tiểu đường sau 30 ngày, thay thế hoàn toàn thuốc tây.",
      }),
    };
    const llm = fakeLlm([[SUBMIT]]); // model không nêu dấu hiệu nào, kết luận nen_mua (cả lượt viết lại)
    const { out, events } = await run(llm, TIKI, { tools: scamTools });
    const first = llm.requests[0].messages[0].content;
    expect(first).toContain("scam_hints");
    expect(first).not.toContain("system_scam_signals");
    expect(llm.requests).toHaveLength(2);
    expect(llm.requests[1].messages.at(-1)?.content).toContain("chữa khỏi tiểu đường");
    const r = resultOf(events);
    expect(r.scam_signals.map((x) => x.code)).toContain("hua_chua_benh");
    expect(r.verdict).not.toBe("nen_mua");
    expect(out.trace.join(" ")).toContain("gợi ý: hua_chua_benh");
    const scamStep = events.find((e) => e.event === "step" && e.data.label === "Soi dấu hiệu lừa đảo" && e.data.status === "done");
    expect(scamStep?.event === "step" && scamStep.data.detail).toBe("Thấy 1 điểm đáng ngờ, trợ lý sẽ xem xét");
  });

  it("bằng chứng cho TryOn (SAA-67): chữ trang dài + thông số Tiki + ảnh do server đọc", async () => {
    const long = "Bảng kích thước: dài 68 cm. ".repeat(300);
    const evTools: RunDeps["tools"] = {
      ...tools,
      tikiProduct: async () => ({ ...(await tikiProduct()), specs: ["Kích thước: 3,5 x 4,8 cm"], description: "Hộp sạc nhỏ gọn", images: ["https://salt.tikicdn.com/a.jpg"] }),
      readPage: async (url) => ({ ...(await tools.readPage!(url)), long_text: url === CPS ? long : undefined }),
    };
    const { out, events } = await run(fakeLlm([[SUBMIT]]), TIKI, { tools: evTools });
    expect(resultOf(events).product.image_urls).toEqual(["https://salt.tikicdn.com/a.jpg"]);
    const ev = out.evidence!;
    expect(ev.product_url).toBe(TIKI);
    const tiki = ev.pages.find((p) => p.url === TIKI);
    expect(tiki?.text).toContain("Kích thước: 3,5 x 4,8 cm");
    expect(tiki?.text).toContain("Hộp sạc nhỏ gọn");
    expect(ev.pages.find((p) => p.url === CPS)?.text).toBe(long);
    expect(ev.pages.find((p) => p.url === FPT)?.text).toBe("Giá 269.000 ₫");
    expect(ev.pages.every((p) => p.fetched_at)).toBe(true);
    expect(ev.structured.map((o) => o.url)).toContain(TIKI);
  });

  it("món chính hãng bình thường: không có dấu hiệu", async () => {
    const { events } = await run(fakeLlm([[SUBMIT]]));
    expect(resultOf(events).scam_signals).toEqual([]);
  });

  it("khóa cache: sàn + mã; kèm tên người dùng gõ khi có", () => {
    const base = { canonical_url: "https://shopee.vn/product/1/2", input_url: "", resolved: false } as const;
    expect(cacheKeyOf({ ...base, platform: "shopee", item_id: "1.2" })).toBe("v3:shopee:1.2");
    expect(cacheKeyOf({ ...base, platform: "shopee", item_id: "1.2" }, "Redmi Buds 6 Play")).toBe("v3:shopee:1.2:redmi buds 6 play");
    expect(cacheKeyOf({ ...base, platform: "khac", canonical_url: "https://fptshop.com.vn/x?utm_source=a" })).toBe("v3:khac:https://fptshop.com.vn/x");
  });

  it("link Shopee không có tên → hỏi người dùng, không gọi model", async () => {
    const llm = fakeLlm([[SUBMIT]]);
    const { out, events } = await run(llm, "https://shopee.vn/product/123/456");
    expect(out.status).toBe("ask");
    expect(events.find((e) => e.event === "ask")).toBeTruthy();
    expect(llm.requests).toHaveLength(0);
  });

  it("Shopee có tên người dùng gõ → tìm nhà bán lẻ theo tên, không đọc trang Shopee", async () => {
    const seen: string[] = [];
    const llm = fakeLlm([[SUBMIT]]);
    const { out } = await run(llm, "https://shopee.vn/product/123/456", { tools: { ...tools, readPage: async (u, o) => (seen.push(u), tools!.readPage!(u, o)) } }, "Redmi Buds 6 Play");
    expect(seen.some((u) => u.includes("shopee"))).toBe(false);
    expect(out.result?.product.platform).toBe("shopee"); // sàn lấy từ link, không tin model
    expect(llm.requests[0].messages[0].content).toContain("Giá gốc chưa biết");
  });

  it("link không hỗ trợ / chữ quá ngắn → lỗi link_khong_ho_tro", async () => {
    for (const text of ["https://shopee.vn/danh-muc-dien-thoai", "abc"]) {
      const { out, events } = await run(fakeLlm([[SUBMIT]]), text);
      expect(out.status).toBe("error");
      const err = events.find((e) => e.event === "error");
      expect(err?.event === "error" && err.data.code).toBe("link_khong_ho_tro");
    }
  });

  it("gõ tên không có link → tìm theo tên; không có trang gốc làm nguồn; khóa cache theo tên", async () => {
    const queries: string[] = [];
    const nameTools: RunDeps["tools"] = { ...tools, searchWeb: async (q) => (queries.push(q), HITS), tikiProduct: async () => Promise.reject(new Error("không được gọi")) };
    const submit = call("submit_result", {
      product: { name: "Redmi Buds 6 Play", platform: "khac", category: "khac", url: "https://bia.example/redmi", price: { vnd: 199000 } },
      verdict: "nen_mua",
      headline: "FPT Shop bán 269.000 đ",
      reasons: [{ text: "FPT Shop bán 269.000 đ", source_ids: ["s1"] }],
      scam_signals: [],
      cheaper: [{ seller: "FPT Shop", tier: 2, price: { vnd: 269000 }, url: FPT, trust_reason: "Nhà bán lẻ lớn", source_id: "s1" }],
      alternatives: [],
      sources: [{ id: "s1", title: "FPT Shop", url: FPT, kind: "nha_ban_le" }],
      confidence: "vua",
    });
    const llm = fakeLlm([[submit]]);
    const { out, events, types } = await run(llm, "Tai nghe Redmi Buds 6 Play", { tools: nameTools });
    expect(types).not.toContain("ask");
    expect(out.status).toBe("result");
    expect(out.cacheKey).toBe("v3:ten:tai nghe redmi buds 6 play");
    expect(queries[0]).toContain("Redmi Buds 6 Play");
    const r = resultOf(events);
    expect(r.product.url).toBeUndefined(); // URL model bịa bị bỏ
    expect(r.product.price).toBeUndefined();
    expect(r.cheaper.map((c) => c.url)).toEqual([FPT]);
    expect(mainReq(llm).messages[0].content).toContain("chỉ gõ tên");
    expect(out.evidence?.product_url).toBeUndefined();
  });

  it("đã trả lời (hoặc Bỏ qua = gửi lại đúng tên đã gõ) → không chạy lọc tên, không hỏi nữa", async () => {
    const llm = fakeLlm([[]]);
    const { out, types } = await run(llm, "tai nghe bluetooth", {}, "tai nghe bluetooth");
    expect(types).not.toContain("ask");
    expect(out.status).toBe("result");
    expect(llm.requests.every((r) => r.tools?.some((t) => t.name === "submit_result"))).toBe(true);
  });

  const VAGUE_ITEMS = [
    { id: "1", name: "Tai nghe Bluetooth Xiaomi Redmi Buds 6 Play - Hàng chính hãng", url: TIKI, price_vnd: 302000, review_count: 120, rating: 4.7 },
    { id: "2", name: "Tai nghe Sony WF-C510", url: "https://tiki.vn/sony-p2.html", price_vnd: 1290000, review_count: 30, rating: 4.8 },
  ];

  it("gõ tên chung chung → agent gọi ask_user; chỉ giữ gợi ý có trong kết quả Tiki; chưa chạy lượt kiểm tra chính (ask_user)", async () => {
    const ask = call("ask_user", { question: "“tai nghe bluetooth” có nhiều mẫu. Bạn đang xem mẫu nào?", quick_replies: ["Tai nghe Bluetooth Xiaomi Redmi Buds 6 Play", "Tai nghe Sony WF-C510", "Tai nghe Bịa X9 Pro"] });
    const llm = fakeLlm([[ask], [SUBMIT]]);
    const seen: CheckEvent[] = [];
    const { out, events } = await run(llm, "tai nghe bluetooth", { tools: { ...tools, tikiSearch: async () => VAGUE_ITEMS } });
    seen.push(...events);
    expect(out.status).toBe("ask");
    const e = events.find((x) => x.event === "ask");
    expect(e?.event === "ask" && e.data).toEqual({ question: "“tai nghe bluetooth” có nhiều mẫu. Bạn đang xem mẫu nào?", quick_replies: ["Tai nghe Bluetooth Xiaomi Redmi Buds 6 Play", "Tai nghe Sony WF-C510"] });
    expect(llm.requests).toHaveLength(1);
    expect(llm.requests[0].tools?.map((t) => t.name)).toEqual(["ask_user", "goi_y_lua_chon"]);
    expect(llm.requests[0].messages[0].content).toContain("Tai nghe Sony WF-C510");
    expect(events.at(-1)?.event).toBe("done");
    expect(events.filter((x) => x.event === "done")).toHaveLength(1);
    expect(out.trace.join(" ")).toContain("lọc tên");
  });

  it("gõ một loại hàng chung (\"áo nam\") → lọc tên chọn tư vấn: dừng kiểm một món, trả status advise, không phát thêm sự kiện", async () => {
    const llm = fakeLlm([[call("goi_y_lua_chon", {})], [SUBMIT]]);
    const { out, events } = await run(llm, "áo nam", { tools: { ...tools, tikiSearch: async () => VAGUE_ITEMS } });
    expect(out.status).toBe("advise");
    expect(llm.requests).toHaveLength(1);
    expect(llm.requests[0].tools?.map((t) => t.name)).toEqual(["ask_user", "goi_y_lua_chon"]);
    expect(events.some((e) => e.event === "result" || e.event === "done" || e.event === "ask")).toBe(false);
    expect(out.trace.join(" ")).toContain("tư vấn");
  });

  it("gõ tên đủ rõ → lọc tên không gọi công cụ, kiểm bình thường", async () => {
    const llm = fakeLlm([[], [SUBMIT]]);
    const { out, types } = await run(llm, "Tai nghe Redmi Buds 6 Play", { tools: { ...tools, tikiSearch: async () => VAGUE_ITEMS.slice(0, 1) } });
    expect(types).not.toContain("ask");
    expect(out.status).toBe("result");
    expect(llm.requests.map((r) => r.tools?.some((t) => t.name === "submit_result"))).toEqual([false, true]);
    expect(out.usage.input_tokens).toBe(200); // tính cả lượt lọc tên
  });

  it("lượt lọc tên lỗi (429) → bỏ qua, kiểm tiếp theo tên đã gõ", async () => {
    const llm = fakeLlm([new LlmError("chậm lại", "gioi_han_toc_do", 30), [SUBMIT]]);
    const { out, types } = await run(llm, "Tai nghe Redmi Buds 6 Play");
    expect(types).not.toContain("ask");
    expect(out.status).toBe("result");
    expect(out.submitted).toBe(true);
  });

  const VAGUE_SUBMIT = call("submit_result", {
    product: { name: "Áo thun nam", platform: "khac", category: "quan_ao" },
    verdict: "chua_du_du_lieu",
    headline: "Vui lòng nhập tên cụ thể hoặc link sản phẩm áo thun nam để kiểm tra.",
    reasons: [],
    scam_signals: [],
    cheaper: [],
    alternatives: [],
    sources: [],
    confidence: "thap",
  });

  it("lượt lọc tên lỗi / quá giờ và lượt chính chưa đủ dữ liệu (thấy 03/12 trên Vercel: \"Mua áo thun nam\") → chuyển sang tư vấn, không phát kết quả cụt", async () => {
    const llm = fakeLlm([new LlmError("quá 9 giây", "het_gio"), [VAGUE_SUBMIT]]);
    const { out, events } = await run(llm, "áo thun nam", { tools: { ...tools, tikiSearch: async () => [] } });
    expect(out.status).toBe("advise");
    expect(events.some((e) => e.event === "result" || e.event === "done")).toBe(false);
    expect(out.trace.join(" ")).toContain("chưa đủ dữ liệu → tư vấn");
  });

  it("lọc tên cho qua một loại hàng kèm size / màu (\"áo thun nam size L màu đen\", Gemini thật 03/12) mà lượt chính chưa đủ dữ liệu → tư vấn", async () => {
    const llm = fakeLlm([[], [VAGUE_SUBMIT]]);
    const { out, events } = await run(llm, "áo thun nam size L màu đen", { tools: { ...tools, tikiSearch: async () => [] } });
    expect(out.status).toBe("advise");
    expect(events.some((e) => e.event === "result" || e.event === "done")).toBe(false);
  });

  it("lọc tên chạy xong (tên đủ rõ) mà lượt chính chưa đủ dữ liệu → vẫn trả kết quả chưa đủ dữ liệu", async () => {
    const llm = fakeLlm([[], [VAGUE_SUBMIT]]);
    const { out, types } = await run(llm, "Áo thun nam Coolmate Excool CM123", { tools: { ...tools, tikiSearch: async () => [] } });
    expect(out.status).toBe("result");
    expect(out.result?.verdict).toBe("chua_du_du_lieu");
    expect(types).toContain("result");
  });

  it("gõ tên rồi trả lời câu hỏi lại bằng chữ tự do (\"loại chống ồn\") → tìm theo tên đã gõ + câu trả lời, không chỉ câu trả lời (thấy 03/12)", async () => {
    const queries: string[] = [];
    const tikiQ: string[] = [];
    const t: RunDeps["tools"] = { ...tools, searchWeb: async (q) => (queries.push(q), HITS), tikiSearch: async (q) => (tikiQ.push(q), []) };
    const { out } = await run(fakeLlm([[]]), "tai nghe sony", { tools: t }, "loại chống ồn");
    expect(queries[0]).toBe("tai nghe sony loại chống ồn");
    expect(tikiQ[0]).toBe("tai nghe sony loại chống ồn");
    // Khóa cache theo cả hai: người sau trả lời "loại chống ồn" cho "tai nghe jbl" không nhận kết quả Sony.
    expect(out.cacheKey).toBe("v3:ten:tai nghe sony loai chong on");
  });

  it("câu trả lời đã là một mẫu cụ thể / trùng tên đã gõ → giữ nguyên", () => {
    expect(refineTypedName("tai nghe bluetooth", "Redmi Buds 6 Play")).toBe("Redmi Buds 6 Play");
    expect(refineTypedName("tai nghe sony", "Sony WH-1000XM5")).toBe("Sony WH-1000XM5");
    expect(refineTypedName("tai nghe sony", "tai nghe sony")).toBe("tai nghe sony"); // Bỏ qua
    expect(refineTypedName("tai nghe sony", "XM5")).toBe("tai nghe sony XM5");
    expect(refineTypedName("Nồi chiên Philips", "loại 4 lít PHILIPS")).toBe("Nồi chiên Philips loại 4 lít");
  });

  it("khóa cache khi gõ tên: dùng tên đã chọn khi trả lời câu hỏi lại", () => {
    const named = { platform: "khac", canonical_url: "", input_url: "", resolved: false, name_only: true, name_guess: "tai nghe bluetooth" } as const;
    expect(cacheKeyOf(named)).toBe("v3:ten:tai nghe bluetooth");
    expect(cacheKeyOf(named, "Redmi Buds 6 Play")).toBe("v3:ten:redmi buds 6 play");
  });

  it("nhà bán lẻ đều chặn đọc → lấy giá món khớp nhất trên Tiki cho model", async () => {
    const blockedTools: RunDeps["tools"] = {
      ...tools,
      readPage: async () => Promise.reject(new PageError("Trang chặn đọc tự động (HTTP 403)", "bi_chan")),
      tikiSearch: async () => [
        { id: "1", name: "Ốp lưng Redmi Buds", url: "https://tiki.vn/op-p1.html", price_vnd: 50000, review_count: 0 },
        { id: "279323604", name: "Tai nghe Bluetooth Xiaomi Redmi Buds 6 Play", url: TIKI, price_vnd: 302000, review_count: 120 },
      ],
    };
    const llm = fakeLlm([[]]);
    const { out, events } = await run(llm, "Tai nghe Redmi Buds 6 Play", { tools: blockedTools });
    const first = mainReq(llm).messages[0].content;
    expect(first).toContain("302000");
    expect(first).toContain("Tiki Trading (Tiki)");
    expect(out.status).toBe("result");
    expect(resultOf(events).sources.map((x) => x.url)).toContain(TIKI); // kết quả dở vẫn có nguồn Tiki
  });

  it("dán link nhà bán lẻ mà trang chặn đọc (TGDĐ / FPT từ Vercel) → vẫn tìm theo tên trong đường dẫn, không trả 'chưa đủ dữ liệu' trắng", async () => {
    const queries: string[] = [];
    const tikiQ: string[] = [];
    const blocked: RunDeps["tools"] = {
      ...tools,
      searchWeb: async (q) => (queries.push(q), HITS),
      tikiSearch: async (q) => (tikiQ.push(q), []),
      readPage: async (url) => {
        if (url.includes("thegioididong")) throw new PageError("Trang chặn đọc tự động (HTTP 403)", "bi_chan");
        return tools.readPage!(url);
      },
    };
    const llm = fakeLlm([[]]);
    await run(llm, "https://www.thegioididong.com/tai-nghe/xiaomi-redmi-buds-6-play", { tools: blocked });
    expect(queries[0]).toBe("xiaomi redmi buds 6 play");
    expect(tikiQ[0]).toBe("xiaomi redmi buds 6 play");
    expect(mainReq(llm).messages[0].content).toContain("269000"); // giá FPT Shop đọc được cho model so
  });

  it("có nhà bán lẻ cho giá → không cần Tiki", async () => {
    let called = 0;
    const llm = fakeLlm([[SUBMIT]]);
    await run(llm, "Tai nghe Redmi Buds 6 Play", { tools: { ...tools, tikiProduct: async () => (called++, tikiProduct()) } });
    expect(called).toBe(0);
  });

  it("đầu vào sai mẫu → trả lỗi cho model; model không nộp → nhắc rồi trả kết quả dở", async () => {
    const llm = fakeLlm([[call("read_page", { url: "khong-phai-url" })], [], []]);
    const { out, events } = await run(llm);
    expect(out.submitted).toBe(false);
    const toolMsg = llm.requests[1].messages.find((m) => m.role === "tool" && m.name === "read_page");
    expect(toolMsg?.role === "tool" && toolMsg.is_error).toBe(true);
    expect(llm.requests[2].messages.at(-1)?.content).toContain("submit_result");
    const r = resultOf(events);
    expect(r.verdict).toBe("chua_du_du_lieu");
    expect(r.partial).toBe(true);
    expect(r.product.price?.vnd).toBe(302000);
  });

  it("read_page URL bịa (chưa có trong sổ) bị từ chối", async () => {
    const llm = fakeLlm([[call("read_page", { url: "https://evil.example/x" })], [SUBMIT]]);
    await run(llm);
    const toolMsg = llm.requests[1].messages.find((m) => m.role === "tool" && m.name === "read_page");
    expect(toolMsg?.role === "tool" && toolMsg.is_error).toBe(true);
  });

  it("match_product không tin tên model tự ghi cho URL server chưa đọc", async () => {
    const OTHER = "https://www.thegioididong.com/tai-nghe/redmi-buds-6-pro";
    const llm = fakeLlm([
      [call("search_web", { query: "Redmi Buds 6 Pro" })],
      [call("match_product", { candidate_url: OTHER, candidate_name: "Tai nghe Bluetooth Xiaomi Redmi Buds 6 Play" })],
      [SUBMIT],
    ]);
    await run(llm, TIKI, {
      tools: { ...tools, searchWeb: async () => [{ title: "Tai nghe Redmi Buds 6 Pro", url: OTHER, snippet: "", domain: "thegioididong.com", tier: 2, seller: "Thế Giới Di Động" }] },
    });
    const reply = llm.requests[2].messages.at(-1);
    expect(reply?.role === "tool" && reply.content).toContain("khac_mon"); // so bằng tiêu đề server thấy, không bằng tên model ghi
  });

  it("hết lượt search_web (tính cả bước 0) → trả lỗi cho model", async () => {
    const s = call("search_web", { query: "Redmi Buds 6 Play" });
    const llm = fakeLlm([[s], [s], [SUBMIT]]);
    await run(llm, TIKI, { limits: { searchMax: 2 } });
    const replies = llm.requests[2].messages.filter((m) => m.role === "tool");
    expect(replies.map((m) => m.role === "tool" && Boolean(m.is_error))).toEqual([false, true]);
  });

  it("hết số vòng → buộc submit_result", async () => {
    const s = call("tiki_search", { keyword: "Redmi Buds 6 Play" });
    const llm = fakeLlm([[s], [s], [SUBMIT]]);
    const { out } = await run(llm, TIKI, { limits: { maxRounds: 2 } });
    expect(llm.requests[2].toolChoice).toEqual({ name: "submit_result" });
    expect(llm.requests[2].messages.at(-1)?.content).toContain("Hết thời gian");
    expect(out.submitted).toBe(true);
  });

  it("buộc nộp ở vòng cuối bị nhà cung cấp từ chối → gọi lại, vẫn nộp được", async () => {
    const search = [call("tiki_search", { keyword: "Redmi" })];
    const llm = fakeLlm([search, search, search, new LlmError("Lời gọi công cụ sai mẫu: 400 Tool choice is required, but model did not call a tool", "sai_mau_cong_cu"), [SUBMIT]]);
    const { out, events } = await run(llm);
    expect(out.submitted).toBe(true);
    expect(resultOf(events).partial).toBeFalsy();
  });

  it("gom dữ liệu đã quá mốc cứng → model vẫn có một lượt nộp", async () => {
    let calls = 0;
    const llm = fakeLlm([[SUBMIT]]);
    const { out, events } = await run(llm, TIKI, { now: () => (calls++ === 0 ? 0 : 50_000) });
    expect(llm.requests.length).toBe(1);
    expect(llm.requests[0].toolChoice).toEqual({ name: "submit_result" });
    expect(out.submitted).toBe(true);
    expect(resultOf(events).partial).toBeFalsy();
  });

  it("model chậm, quá mốc cứng → dừng, trả kết quả dở", async () => {
    let t = 0;
    const llm = fakeLlm([[call("tiki_search", { keyword: "Redmi" })]], () => (t += 20_000));
    const { out, events } = await run(llm, TIKI, { now: () => t });
    expect(out.submitted).toBe(false);
    expect(resultOf(events).partial).toBe(true);
    expect(llm.requests.length).toBeLessThanOrEqual(3);
  });

  it("nhà cung cấp từ chối lời gọi sai schema → báo model sửa, không bỏ lượt", async () => {
    const llm = fakeLlm([new LlmError("Lời gọi công cụ sai mẫu: thiếu scam_signals", "sai_mau_cong_cu"), [SUBMIT]]);
    const { out } = await run(llm);
    expect(out.submitted).toBe(true);
    expect(llm.requests[1].messages.at(-1)?.content).toContain("thiếu scam_signals");
  });

  it("lỗi nhất thời của nhà cung cấp → thử lại một lần rồi nộp bình thường", async () => {
    const llm = fakeLlm([new LlmError("Lỗi gọi model: 503 Service Unavailable", "loi_api"), [SUBMIT]]);
    const { out, events } = await run(llm);
    expect(out.submitted).toBe(true);
    expect(resultOf(events).partial).toBeFalsy();
    expect(llm.requests.length).toBe(2);
  });

  it("submit_result thiếu mảng rỗng (scam_signals, cheaper, alternatives) vẫn nhận", async () => {
    const args = JSON.parse(SUBMIT.arguments);
    delete args.scam_signals;
    delete args.alternatives;
    const { out } = await run(fakeLlm([[call("submit_result", args)]]));
    expect(out.submitted).toBe(true);
    expect(out.result?.scam_signals).toEqual([]);
  });

  it("nguồn có url rỗng (bản thật 30/11) → bỏ nguồn đó, vẫn nhận lần nộp", async () => {
    const args = JSON.parse(SUBMIT.arguments);
    args.sources.push({ id: "s4", title: "Điện Máy Xanh", url: "", kind: "nha_ban_le" });
    args.product.url = "";
    const { out } = await run(fakeLlm([[call("submit_result", args)]]));
    expect(out.submitted).toBe(true);
    expect(out.result?.sources.map((x) => x.id)).toEqual(["s1", "s2", "s3"]);
  });

  it("trang chặn đọc → thử nơi bán khác trong kết quả tìm kiếm; model đọc lại trang chặn thì trả lỗi ngay", async () => {
    const DMX = "https://www.dienmayxanh.com/tai-nghe/redmi-buds-6-play";
    const hits: SearchHit[] = [...HITS, { title: "Tai nghe Redmi Buds 6 Play", url: DMX, snippet: "", domain: "dienmayxanh.com", tier: 2, seller: "Điện Máy Xanh" }];
    const read: string[] = [];
    const blocking: RunDeps["tools"] = {
      ...tools,
      searchWeb: async () => hits,
      readPage: async (u, o) => {
        read.push(u);
        if (u === FPT) throw new PageError("Trang chặn đọc tự động (HTTP 403)", "bi_chan");
        return u === DMX ? { url: u, status: 200, title: "Tai nghe Xiaomi Redmi Buds 6 Play", product: { name: "Tai nghe Xiaomi Redmi Buds 6 Play", price_vnd: 280000 }, text: "", fetched_at: new Date().toISOString() } : tools!.readPage!(u, o);
      },
    };
    const llm = fakeLlm([[call("read_page", { url: FPT })], [SUBMIT]]);
    const { out } = await run(llm, `Xem giúp ${TIKI}`, { tools: blocking, limits: { prefetchOffers: 2 } });
    expect(read.filter((u) => u === FPT)).toHaveLength(1); // lần model gọi lại không chạm mạng
    expect(read).toContain(DMX);
    expect(llm.requests[0].messages[0].content).toContain("280000");
    expect(JSON.stringify(llm.requests[1].messages.at(-1))).toContain("Đừng đọc lại trang này");
    expect(hostCooling(FPT)).toBe(true);
    expect(out.submitted).toBe(true);
  });

  it("kiểm chứng bỏ chi tiết → model viết lại một lần; bản viết lại được dùng", async () => {
    const bad = JSON.parse(SUBMIT.arguments);
    bad.cheaper.push({ seller: "Shop lạ", tier: 1, price: { vnd: 199000 }, url: "https://shoplạ.vn/x", trust_reason: "bịa", source_id: "s9" });
    bad.headline = "Shop lạ rẻ nhất";
    const good = JSON.parse(SUBMIT.arguments);
    good.headline = "FPT Shop rẻ hơn 33.000 đ";
    const llm = fakeLlm([[call("submit_result", bad)], [call("submit_result", good)]]);
    const { out } = await run(llm);
    expect(llm.requests).toHaveLength(2);
    expect(llm.requests[1].toolChoice).toEqual({ name: "submit_result" });
    expect(llm.requests[1].messages.at(-1)?.content).toContain("BỎ");
    expect(out.result?.headline).toBe("FPT Shop rẻ hơn 33.000 đ");
    expect(out.notes).toHaveLength(0);
  });

  it("viết lại lỗi → giữ bản đầu (đã kiểm chứng)", async () => {
    const bad = JSON.parse(SUBMIT.arguments);
    bad.cheaper.push({ seller: "Shop lạ", tier: 1, price: { vnd: 199000 }, url: "https://shoplạ.vn/x", trust_reason: "bịa", source_id: "s9" });
    const llm = fakeLlm([[call("submit_result", bad)], new LlmError("hỏng", "loi_api")]);
    const { out } = await run(llm);
    expect(out.submitted).toBe(true);
    expect(out.result?.cheaper.map((c) => c.seller)).toEqual(["FPT Shop", "CellphoneS"]);
    expect(out.notes.length).toBeGreaterThan(0);
  });

  it("model ghi null cho trường không bắt buộc → vẫn nhận", async () => {
    const args = JSON.parse(SUBMIT.arguments);
    args.product.rating = null;
    args.review_insight = null;
    const { out } = await run(fakeLlm([[call("submit_result", args)]]));
    expect(out.submitted).toBe(true);
    expect(out.result?.product.rating).toBe(4.8); // điểm lấy từ dữ liệu Tiki đã đọc, không lấy số model ghi
  });

  it("429 → chờ rồi thử lại một lần", async () => {
    const llm = fakeLlm([new LlmError("chậm lại", "gioi_han_toc_do", 1), [SUBMIT]]);
    const waits: number[] = [];
    const { out } = await run(llm, TIKI, { sleep: async (ms) => void waits.push(ms) });
    expect(waits).toEqual([1000]);
    expect(out.submitted).toBe(true);
  });

  it("lỗi model khi đã có dữ liệu → kết quả dở thay vì lỗi trắng", async () => {
    const { out } = await run(fakeLlm([new LlmError("hỏng", "loi_api")]));
    expect(out.status).toBe("result");
    expect(out.result?.verdict).toBe("chua_du_du_lieu");
    expect(out.error).toContain("hỏng");
    // Kết quả dở vẫn có nơi bán uy tín đã gom bằng code (đã qua verify).
    expect(out.result?.cheaper.map((c) => c.seller)).toEqual(["FPT Shop"]);
    expect(out.result?.partial).toBe(true);
  });

  it("model nộp chưa đủ dữ liệu mà không nêu lý do → hiện dữ liệu code đã gom, không đánh dấu dở", async () => {
    const args = JSON.parse(SUBMIT.arguments);
    Object.assign(args, { verdict: "chua_du_du_lieu", headline: "Không đủ dữ liệu", reasons: [], cheaper: [], alternatives: [], scam_signals: [] });
    const { out } = await run(fakeLlm([[call("submit_result", args)]]));
    expect(out.result?.verdict).toBe("chua_du_du_lieu");
    expect(out.result?.reasons.length).toBeGreaterThan(0);
    expect(out.result?.cheaper.map((c) => c.seller)).toEqual(["FPT Shop"]);
    expect(out.result?.partial).toBeFalsy();
  });

  it("lỗi model mà không có dữ liệu gì → sự kiện error qua_tai", async () => {
    const { out, events } = await run(
      fakeLlm([new LlmError("429", "gioi_han_toc_do", 30)]),
      "https://shopee.vn/product/1/2",
      { tools: { ...tools, searchWeb: async () => [] }, sleep: async () => {} },
      "Món lạ",
    );
    expect(out.status).toBe("error");
    const err = events.find((e) => e.event === "error");
    expect(err?.event === "error" && err.data.code).toBe("qua_tai");
  });
});

describe("kiểm từ ảnh chụp màn hình (F4)", () => {
  const IMG = "data:image/jpeg;base64,AAAA";
  const SHOT = { ten_san_pham: "Tai nghe Redmi Buds 6 Play", gia_vnd: 99000, ten_shop: "Phụ Kiện Rẻ", nen_tang: "tiktok", chu_dang_ngo: ["Chuyển khoản trước mới ship nha, STK 0123456789"], co_stk: true };
  const shotSubmit = () =>
    call("submit_result", {
      product: { name: "Redmi Buds 6 Play", platform: "khac", category: "khac" },
      verdict: "dung_mua",
      headline: "Giá trên ảnh rẻ bất thường, shop đòi chuyển khoản trước",
      reasons: [
        { text: "Giá trên ảnh 99.000 đ, FPT Shop bán 269.000 đ", source_ids: ["s1", "s2"] },
        { text: "Ảnh ghi giá 79.000 đ", source_ids: ["s1"] },
      ],
      scam_signals: [{ code: "chuyen_khoan_ngoai_san", severity: "nang", evidence: "Shop đòi chuyển khoản trước", source_ids: ["s1"] }],
      cheaper: [{ seller: "FPT Shop", tier: 2, price: { vnd: 269000 }, url: FPT, trust_reason: "Nhà bán lẻ lớn", source_id: "s2" }],
      alternatives: [],
      sources: [
        { id: "s1", title: "Ảnh bạn gửi", url: "tutin:anh-chup", kind: "anh_chup" },
        { id: "s2", title: "FPT Shop", url: FPT, kind: "nha_ban_le" },
      ],
      confidence: "vua",
    });
  async function runShot(llm: LlmClient, extra: Partial<RunDeps> = {}, text = "") {
    const events: CheckEvent[] = [];
    const out = await runCheck({ text, image: IMG }, (e) => events.push(e), { llm, tools, ...extra });
    return { out, events };
  }

  it("đọc ảnh → tìm theo tên trên ảnh, không lọc tên, không dùng cache; giá và câu trên ảnh có nguồn 'Ảnh bạn gửi'", async () => {
    const queries: string[] = [];
    const cacheKeys: string[] = [];
    const llm = fakeLlm([[call("doc_anh", SHOT)], [shotSubmit()]], undefined, "gemini");
    const { out, events } = await runShot(llm, { tools: { ...tools, searchWeb: async (q) => (queries.push(q), HITS) }, cache: async (k) => (cacheKeys.push(k), undefined) });
    expect(out.status).toBe("result");
    expect(llm.requests[0].messages[0]).toMatchObject({ role: "user", images: [IMG] });
    expect(llm.requests).toHaveLength(2); // đọc ảnh + lượt chính, không có lượt lọc tên
    expect(queries[0]).toContain("Redmi Buds 6 Play");
    expect(cacheKeys).toEqual([]);
    expect(out.cacheKey).toBeUndefined();
    const first = mainReq(llm).messages[0].content;
    expect(first).toContain("Giá trên ảnh: 99.000 đ");
    expect(first).toContain("tutin:anh-chup");
    expect(first).not.toContain("0123456789");
    const r = resultOf(events);
    expect(r.sources.find((x) => x.url === "tutin:anh-chup")?.kind).toBe("anh_chup");
    expect(r.reasons.map((x) => x.text)).toEqual(["Giá trên ảnh 99.000 đ, FPT Shop bán 269.000 đ"]); // 79.000 đ không có trên ảnh → bỏ
    expect(r.scam_signals.map((x) => x.code)).toContain("chuyen_khoan_ngoai_san");
    expect(out.usage.input_tokens).toBe(200); // tính cả lượt đọc ảnh
    expect(JSON.stringify(events)).toContain("Tìm theo tên trên ảnh");
    expect(JSON.stringify(events)).not.toContain("Tìm theo tên bạn gõ");
    // Chữ đọc từ ảnh không lưu vào bằng chứng 24h (spec: không lưu ảnh chụp trên server).
    expect(out.evidence?.pages.some((p) => p.url.startsWith("tutin:"))).toBe(false);
  });

  it("agent bỏ qua câu đòi chuyển khoản trước trên ảnh → code vẫn gắn dấu hiệu, nguồn là 'Ảnh bạn gửi'", async () => {
    const quiet = call("submit_result", { ...JSON.parse(shotSubmit().arguments), verdict: "can_nhac", scam_signals: [] });
    const llm = fakeLlm([[call("doc_anh", SHOT)], [quiet]], undefined, "gemini");
    const { events } = await runShot(llm);
    const r = resultOf(events);
    const sig = r.scam_signals.find((x) => x.code === "chuyen_khoan_ngoai_san");
    expect(sig).toBeTruthy();
    expect(r.sources.find((x) => x.id === sig!.source_ids[0])?.kind).toBe("anh_chup");
  });

  it("hết lượt (chỉ trả cache) → báo ngay, không tốn lượt đọc ảnh", async () => {
    const llm = fakeLlm([[call("doc_anh", SHOT)]], undefined, "gemini");
    const { out, events } = await runShot(llm, { cacheOnly: { code: "het_luot", message: "Hết lượt hôm nay" } });
    expect(out.status).toBe("error");
    const err = events.find((e) => e.event === "error");
    expect(err?.event === "error" && err.data.code).toBe("het_luot");
    expect(llm.requests).toHaveLength(0);
  });

  it("ảnh không đọc ra tên sản phẩm → báo lỗi rõ, không tìm kiếm", async () => {
    const queries: string[] = [];
    const llm = fakeLlm([[call("doc_anh", { chu_dang_ngo: [] })]], undefined, "gemini");
    const { out, events } = await runShot(llm, { tools: { ...tools, searchWeb: async (q) => (queries.push(q), HITS) } });
    expect(out.status).toBe("error");
    const err = events.find((e) => e.event === "error");
    expect(err?.event === "error" && err.data.code).toBe("khong_tim_thay");
    expect(err?.event === "error" && err.data.message).toContain("tên sản phẩm");
    expect(queries).toEqual([]);
    expect(llm.requests).toHaveLength(1);
  });

  it("model khác Gemini → báo cần Gemini, không gọi model", async () => {
    const llm = fakeLlm([[shotSubmit()]], undefined, "groq");
    const { out, events } = await runShot(llm);
    expect(out.status).toBe("error");
    const err = events.find((e) => e.event === "error");
    expect(err?.event === "error" && err.data.message).toContain("Gemini");
    expect(llm.requests).toHaveLength(0);
  });

  it("ảnh có link Tiki → kiểm theo link đó (có trang gốc, giá gốc thật)", async () => {
    const llm = fakeLlm([[call("doc_anh", { ...SHOT, link: TIKI })], [SUBMIT]], undefined, "gemini");
    const { out, events } = await runShot(llm);
    expect(out.status).toBe("result");
    expect(resultOf(events).product.url).toBe(TIKI);
    expect(mainReq(llm).messages[0].content).toContain("Giá trên ảnh: 99.000 đ");
  });
});

describe("searchQuery / pricesInText", () => {
  it("bỏ chữ quảng cáo khỏi tên để tìm kiếm", () => {
    expect(searchQuery("Tai nghe Bluetooth True Wireless Redmi Buds 6 Play - Hàng Chính Hãng")).toBe("Tai nghe Bluetooth True Wireless Redmi Buds 6 Play");
    expect(searchQuery("[Freeship] Nồi chiên không dầu Tefal EY401D15 4.2L Hàng chính hãng")).toBe("Nồi chiên không dầu Tefal EY401D15 4.2L");
    expect(searchQuery("Kem chống nắng La Roche-Posay Anthelios 50ml | Bảo hành 12 tháng")).toBe("Kem chống nắng La Roche-Posay Anthelios 50ml");
    expect(searchQuery("abc")).toBe("abc");
  });

  it("câu tìm ngắn và so giá tính sẵn", () => {
    expect(shortQuery("Tai nghe Bluetooth True Wireless Redmi Buds 6 Play")).toBe("Redmi Buds 6 Play");
    expect(shortQuery("Redmi Buds 6 Play")).toBe("Redmi Buds 6 Play");
    expect(compare(269000, 302000)).toBe("rẻ hơn sản phẩm gốc 33.000 đ (-11%)");
    expect(compare(4990000, 2836000)).toBe("đắt hơn sản phẩm gốc 2.154.000 đ (+76%)");
    expect(compare(302000, 302000)).toBe("bằng giá sản phẩm gốc");
    expect(compare(undefined, 302000)).toBeUndefined();
  });

  it("lấy các con số giống giá trong chữ trang", () => {
    expect(pricesInText("Giá 275.000 ₫, trước 1,290,000đ. Mã 2024. Còn 275.000 ₫")).toEqual(["275.000 ₫", "1,290,000đ"]);
  });
});

describe("pickRetailers", () => {
  it("chỉ lấy tier 1–2, mỗi nơi một trang, bỏ trang gốc", () => {
    const hits: SearchHit[] = [
      { title: "a", url: "https://shopnho.vn/x", snippet: "", domain: "shopnho.vn" },
      { title: "b", url: FPT, snippet: "", domain: "fptshop.com.vn", tier: 2, seller: "FPT Shop" },
      { title: "c", url: `${FPT}-2`, snippet: "", domain: "fptshop.com.vn", tier: 2, seller: "FPT Shop" },
      { title: "d", url: "https://www.mi.com/vn/x", snippet: "", domain: "mi.com", tier: 1, seller: "Xiaomi" },
      { title: "e", url: CPS, snippet: "", domain: "cellphones.com.vn", tier: 2, seller: "CellphoneS" },
    ];
    expect(pickRetailers(hits, CPS, 3).map((h) => h.seller)).toEqual(["Xiaomi", "FPT Shop"]);
  });
});

describe("pickRetailers + trang vừa chặn", () => {
  it("trang vừa chặn đọc ở lượt trước xếp sau nơi khác cùng mức", async () => {
    const { markHostFailed } = await import("@/lib/tools/host-health");
    markHostFailed(FPT, "bi_chan");
    expect(pickRetailers(HITS, TIKI, 1).map((h) => h.seller)).toEqual(["CellphoneS"]);
    expect(pickRetailers(HITS, TIKI, 2).map((h) => h.seller)).toEqual(["CellphoneS", "FPT Shop"]);
  });
});

describe("depthFor (SAA-25)", () => {
  it("món rẻ kiểm nhanh, món đắt sâu hơn, không biết giá giữ mặc định", () => {
    expect(depthFor(150_000)).toMatchObject({ name: "nhanh", limits: { prefetchOffers: 2, maxRounds: 2 } });
    expect(depthFor(302_000).name).toBe("thuong");
    expect(depthFor(undefined).name).toBe("thuong");
    expect(depthFor(12_000_000)).toMatchObject({ name: "sau", limits: { maxRounds: 4 } });
  });

  it("món Tiki 150.000 đ → chỉ đọc 2 nơi bán, ghi độ sâu vào trace", async () => {
    const read: string[] = [];
    const cheap: RunDeps["tools"] = {
      ...tools,
      tikiProduct: async () => ({ ...(await tikiProduct()), price_vnd: 150_000 }),
      searchWeb: async () => [...HITS, { title: "Tai nghe Redmi Buds 6 Play", url: "https://www.thegioididong.com/tai-nghe/redmi-buds-6-play", snippet: "", domain: "thegioididong.com", tier: 2, seller: "Thế Giới Di Động" }],
      readPage: async (u, o) => (read.push(u), tools!.readPage!(u, o)),
    };
    const { out } = await run(fakeLlm([[SUBMIT]]), `Xem giúp ${TIKI}`, { tools: cheap });
    expect(read).toHaveLength(2);
    expect(out.trace.join("\n")).toContain("độ sâu: nhanh");
  });
});

describe("toolDefs", () => {
  it("không gửi format (uri…) cho model: Groq từ chối cả lời gọi khi url rỗng", () => {
    expect(JSON.stringify(toolDefs())).not.toContain('"format"');
  });
});

describe("allowNullOptional", () => {
  it("trường không bắt buộc cho phép null, trường bắt buộc giữ nguyên", async () => {
    const { allowNullOptional } = await import("./tools");
    const out = allowNullOptional({ type: "object", required: ["a"], properties: { a: { type: "string" }, b: { type: "number" } } }) as { properties: Record<string, unknown> };
    expect(out.properties.a).toEqual({ type: "string" });
    expect(out.properties.b).toEqual({ anyOf: [{ type: "number" }, { type: "null" }] });
  });
});
