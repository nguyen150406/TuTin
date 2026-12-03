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
