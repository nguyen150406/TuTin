import { describe, expect, it } from "vitest";
import type { ChatRequest, ChatResponse, LlmClient } from "@/lib/llm";
import type { TikiProduct, TikiSearchItem } from "@/lib/tools/tiki";
import { fallbackQuery, keepWho, parseBudget, runAdvice } from "./advice";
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

  it("câu có sẵn ngân sách: câu trả lời mục đích 'phòng 25 m2' không bị đọc thành tiền", async () => {
    const llm = fakeLlm({ understand_need: understand, pick_options: { picks: [0, 1, 2] } });
    const out = await runAdvice("tai nghe bluetooth dưới 1 triệu", () => {}, { llm, tools: toolsFor(PHONES) }, { answers: ["Dùng ở phòng 25 m2"] });
    expect(out.status).toBe("result");
    expect(out.advice!.options.every((o) => (o.product.price?.vnd ?? 0) <= 1_000_000)).toBe(true);
    expect(out.advice!.options.length).toBeGreaterThan(1);
  });
});
