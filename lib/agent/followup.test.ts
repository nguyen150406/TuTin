import { describe, expect, it } from "vitest";
import type { ChatRequest, ChatResponse, LlmClient, ToolCall } from "@/lib/llm";
import type { CheckResult } from "@/lib/schema/check";
import type { SearchHit } from "@/lib/tools/search-web";
import { answerFollowup, FollowupBody, NO_DATA_ANSWER } from "./followup";
import type { CheckEvidence } from "./ledger";

const AT = "2026-12-03T03:00:00.000Z";
const TIKI = "https://tiki.vn/tai-nghe-redmi-buds-6-play-p279323604.html";
const FPT = "https://fptshop.com.vn/phu-kien/tai-nghe-redmi-buds-6-play";
const CPS = "https://cellphones.com.vn/tai-nghe-redmi-buds-6-play.html";

const RESULT: Extract<CheckResult, { mode: "tham_dinh" }> = {
  mode: "tham_dinh",
  partial: false,
  product: { name: "Redmi Buds 6 Play", platform: "tiki", category: "khac", url: TIKI, price: { vnd: 302000 }, rating: 4.8, rating_count: 120 },
  verdict: "nen_mua",
  headline: "Tiki tự bán, FPT Shop đang rẻ hơn 33.000 đ",
  reasons: [{ text: "FPT Shop bán 269.000 đ", source_ids: ["s2"] }],
  scam_signals: [],
  cheaper: [{ seller: "FPT Shop", tier: 2, price: { vnd: 269000 }, url: FPT, trust_reason: "Nhà bán lẻ lớn", source_id: "s2" }],
  alternatives: [],
  sources: [
    { id: "s1", title: "Tiki", url: TIKI, kind: "san", fetched_at: AT },
    { id: "s2", title: "FPT Shop", url: FPT, kind: "nha_ban_le", fetched_at: AT },
  ],
  confidence: "cao",
};

const EVIDENCE: CheckEvidence = {
  product_url: TIKI,
  pages: [{ url: FPT, text: "Tai nghe Redmi Buds 6 Play\nGiá 269.000 ₫\nBảo hành 12 tháng chính hãng Xiaomi\nPin 36 giờ", fetched_at: AT }],
  structured: [
    { url: TIKI, name: "Tai nghe Redmi Buds 6 Play", price_vnd: 302000, rating: 4.8, review_count: 120, seller: "Tiki Trading", tier: 1, authentic: true, source: "tiki" },
    { url: FPT, name: "Tai nghe Redmi Buds 6 Play", price_vnd: 269000, seller: "FPT Shop", tier: 2, source: "read_page" },
  ],
};

let seq = 0;
const call = (name: string, args: unknown): ToolCall => ({ id: `c${++seq}`, name, arguments: JSON.stringify(args) });
const reply = (answer: string, source_urls: string[] = []) => call("tra_loi", { answer, source_urls });

function fakeLlm(turns: ToolCall[][], provider: LlmClient["provider"] = "gemini"): LlmClient & { requests: ChatRequest[] } {
  const requests: ChatRequest[] = [];
  let i = 0;
  return {
    provider,
    model: "fake",
    parallelTools: true,
    requests,
    async chat(req): Promise<ChatResponse> {
      requests.push(structuredClone({ ...req, signal: undefined }));
      const t = turns[Math.min(i++, turns.length - 1)];
      return { message: { role: "assistant", content: "", tool_calls: t.length ? t : undefined }, stop: t.length ? "tool_calls" : "end", usage: { input_tokens: 500, output_tokens: 60 }, model: "fake", ms: 1 };
    },
  };
}

const ask = (llm: LlmClient, question: string, extra: Partial<Parameters<typeof answerFollowup>[0]> = {}, deps: Parameters<typeof answerFollowup>[2] = {}) =>
  answerFollowup({ result: RESULT, evidence: EVIDENCE, question, history: [], ...extra }, llm, deps);

describe("FollowupBody", () => {
  it("câu hỏi 1–300 ký tự, lịch sử tối đa 6 lượt", () => {
    expect(FollowupBody.safeParse({ question: "Bảo hành bao lâu?" }).success).toBe(true);
    expect(FollowupBody.safeParse({ question: "" }).success).toBe(false);
    expect(FollowupBody.safeParse({ question: "x".repeat(301) }).success).toBe(false);
    expect(FollowupBody.safeParse({ question: "x", history: Array.from({ length: 7 }, () => ({ q: "a", a: "b" })) }).success).toBe(false);
  });
});

describe("answerFollowup (F2)", () => {
  it("trả lời bằng bằng chứng đã lưu, nguồn là URL trong sổ → giữ nguyên, có tiêu đề nguồn", async () => {
    const llm = fakeLlm([[reply("FPT Shop bán 269.000 đ và bảo hành 12 tháng chính hãng.", [FPT])]]);
    const out = await ask(llm, "Mua ở FPT có bảo hành không?");
    expect(out.answer).toBe("FPT Shop bán 269.000 đ và bảo hành 12 tháng chính hãng.");
    expect(out.sources).toEqual([{ title: "FPT Shop", url: FPT }]);
    expect(out.dropped).toBe(0);
    expect(out.searches).toBe(0);
    expect(out.usage.input_tokens).toBe(500);
  });

  it("câu có giá không có trong nguồn bị bỏ; giá đã có trong kết quả thì giữ dù không trích nguồn", async () => {
    const llm = fakeLlm([[reply("Tiki đang bán 302.000 đ. Shopee đang sale chỉ 199.000 đ!", [])]]);
    const out = await ask(llm, "Có chỗ nào rẻ hơn không?");
    expect(out.answer).toBe("Tiki đang bán 302.000 đ.");
    expect(out.dropped).toBe(1);
  });

  it("nhận gian hàng chính hãng không có bằng chứng → bỏ câu; nguồn lạ bị bỏ khỏi danh sách", async () => {
    const llm = fakeLlm([[reply("CellphoneS là gian hàng chính hãng Xiaomi. Pin dùng được 36 giờ.", ["https://bia.example/x", FPT])]]);
    const out = await ask(llm, "Pin bao lâu?");
    expect(out.answer).toBe("Pin dùng được 36 giờ.");
    expect(out.sources.map((s) => s.url)).toEqual([FPT]);
  });

  it("bỏ hết câu → câu dự phòng, không bịa", async () => {
    const llm = fakeLlm([[reply("Lazada bán 150.000 đ.", [])]]);
    const out = await ask(llm, "Lazada bán bao nhiêu?");
    expect(out.answer).toBe(NO_DATA_ANSWER);
  });

  it("thiếu dữ liệu → gọi search_web / read_page (tối đa 2 lần), rồi bắt buộc tra_loi; giá đọc được thì trích được", async () => {
    const hits: SearchHit[] = [{ title: "Redmi Buds 6 Play", url: CPS, snippet: "", domain: "cellphones.com.vn", tier: 2, seller: "CellphoneS" }];
    const impl = {
      searchWeb: async () => hits,
      readPage: async (url: string) => ({ url, status: 200, title: "Redmi Buds 6 Play", product: { name: "Redmi Buds 6 Play", price_vnd: 275000 }, text: "Giá 275.000 ₫", fetched_at: AT }),
    };
    const llm = fakeLlm([[call("search_web", { query: "Redmi Buds 6 Play" })], [call("read_page", { url: CPS })], [reply("CellphoneS bán 275.000 đ.", [CPS])]]);
    const out = await ask(llm, "CellphoneS bán bao nhiêu?", {}, { impl });
    expect(out.searches).toBe(1);
    expect(out.answer).toBe("CellphoneS bán 275.000 đ.");
    expect(out.sources).toEqual([{ title: "Redmi Buds 6 Play", url: CPS }]);
    expect(llm.requests.map((r) => r.toolChoice)).toEqual(["auto", "auto", { name: "tra_loi" }]);
    expect(llm.requests[2].tools.map((t) => t.name)).toEqual(["tra_loi"]);
  });

  it("tin nhắn gửi model có kết quả rút gọn, chữ trang đã đọc, lịch sử (là dữ liệu) và câu hỏi", async () => {
    const llm = fakeLlm([[reply("Ok.")]]);
    await ask(llm, "Pin bao lâu?", { history: [{ q: "Bảo hành bao lâu?", a: "12 tháng." }] });
    const m = llm.requests[0].messages[0];
    expect(m.role).toBe("user");
    const text = m.role === "user" ? m.content : "";
    expect(text).toContain("Tiki tự bán, FPT Shop đang rẻ hơn 33.000 đ");
    expect(text).toContain("Pin 36 giờ");
    expect(text).toContain("Bảo hành bao lâu?");
    expect(text).toContain("Pin bao lâu?");
    expect(llm.requests[0].system).toContain("DỮ LIỆU");
  });

  it("không có bằng chứng (đã hết hạn) vẫn trả lời được từ kết quả", async () => {
    const llm = fakeLlm([[reply("FPT Shop bán 269.000 đ.", [FPT])]]);
    const out = await ask(llm, "Mua ở đâu?", { evidence: undefined });
    expect(out.answer).toBe("FPT Shop bán 269.000 đ.");
  });
});
