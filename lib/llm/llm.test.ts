import { describe, expect, it } from "vitest";
import type OpenAI from "openai";
import { parseEnv } from "@/lib/env";
import { GeminiClient, THINKING_HEADROOM } from "./gemini";
import { toAnthropicMessages } from "./anthropic";
import { GroqClient, toLlmError } from "./groq";
import { LlmError, RoutedLlm, clientFor, providerKey, type ChatRequest, type ChatResponse, type LlmClient } from "./index";

function client(model: string, behaviour: "ok" | LlmError, seen: ChatRequest[] = []): LlmClient {
  return {
    provider: "groq",
    model,
    parallelTools: false,
    async chat(req): Promise<ChatResponse> {
      seen.push(req);
      if (behaviour !== "ok") throw behaviour;
      return { message: { role: "assistant", content: "ok" }, stop: "end", usage: { input_tokens: 1, output_tokens: 1 }, model, ms: 1 };
    },
  };
}

const REQ: ChatRequest = { system: "s", messages: [{ role: "user", content: "hi" }], tools: [] };

describe("RoutedLlm", () => {
  it("429 ở model chính → gọi model dự phòng; điền effort mặc định", async () => {
    const seen: ChatRequest[] = [];
    const llm = new RoutedLlm([client("big", new LlmError("429", "gioi_han_toc_do", 5)), client("small", "ok", seen)], { effort: "low" });
    const res = await llm.chat(REQ);
    expect(res.model).toBe("small");
    expect(seen[0].effort).toBe("low");
    expect(llm.model).toBe("big");
  });

  it("lỗi khác 429 → ném ngay, không thử model dự phòng", async () => {
    const seen: ChatRequest[] = [];
    const llm = new RoutedLlm([client("big", new LlmError("hỏng", "loi_api")), client("small", "ok", seen)]);
    await expect(llm.chat(REQ)).rejects.toMatchObject({ code: "loi_api" });
    expect(seen).toHaveLength(0);
  });

  it("mọi model đều 429 → ném lỗi 429 cuối cùng", async () => {
    const llm = new RoutedLlm([client("a", new LlmError("429a", "gioi_han_toc_do")), client("b", new LlmError("429b", "gioi_han_toc_do", 7))]);
    await expect(llm.chat(REQ)).rejects.toMatchObject({ code: "gioi_han_toc_do", retryAfterSec: 7 });
  });
});

describe("toLlmError (Groq)", () => {
  it("phân loại lỗi HTTP", () => {
    expect(toLlmError({ status: 429, headers: new Headers({ "retry-after": "3" }) })).toMatchObject({ code: "gioi_han_toc_do", retryAfterSec: 3 });
    expect(toLlmError({ status: 401 }).code).toBe("thieu_key");
    const bad = toLlmError({ status: 400, message: "400 Tool call validation failed: parameters for tool submit_result did not match schema" });
    expect(bad.code).toBe("sai_mau_cong_cu");
    expect(bad.message).toContain("submit_result");
    expect(toLlmError({ status: 400, message: "400 Tool choice is required, but model did not call a tool" }).code).toBe("sai_mau_cong_cu");
    expect(toLlmError({ status: 400, message: "400 Failed to call a function. Please adjust your prompt. See 'failed_generation' for more details." }).code).toBe("sai_mau_cong_cu");
    expect(toLlmError({ status: 400, message: "400 Failed to parse tool call arguments as JSON" }).code).toBe("sai_mau_cong_cu");
    expect(toLlmError({ status: 500, message: "x" }).code).toBe("loi_api");
    // Gemini gói free: 503 "high demand" → thử model dự phòng như 429; hết giờ → het_gio.
    expect(toLlmError({ status: 503, message: "503 This model is currently experiencing high demand" })).toMatchObject({ code: "gioi_han_toc_do", message: "Model đang quá tải (503)" });
    expect(toLlmError({ message: "Request timed out." }).code).toBe("het_gio");
  });
});

describe("GeminiClient (lớp tương thích OpenAI)", () => {
  // OpenAI SDK giả: ghi lại tham số gửi đi, trả về phản hồi soạn sẵn.
  function fake(reply: unknown, sent: Record<string, unknown>[]) {
    return { chat: { completions: { create: async (body: Record<string, unknown>) => (sent.push(body), reply) } } } as unknown as OpenAI;
  }
  const sig = { google: { thought_signature: "sig-A" } };
  const reply = {
    model: "models/gemini-3.8-flash",
    choices: [{ finish_reason: "tool_calls", message: { content: null, tool_calls: [{ id: "c1", type: "function", function: { name: "phan_loai", arguments: '{"intent":"tim_hang"}' }, extra_content: sig }] } }],
    usage: { prompt_tokens: 120, completion_tokens: 30 },
  };

  it("gửi đúng tham số Gemini: chỗ cho token nghĩ, reasoning_effort, ép gọi công cụ, không gửi parallel_tool_calls", async () => {
    const sent: Record<string, unknown>[] = [];
    const g = new GeminiClient("gemini-3.5-flash-lite", undefined, fake(reply, sent));
    const res = await g.chat({ system: "s", messages: [{ role: "user", content: "tai nghe duoi 500k" }], tools: [{ name: "phan_loai", description: "d", parameters: { type: "object" } }], toolChoice: { name: "phan_loai" }, maxTokens: 400, effort: "low" });
    expect(sent[0]).toMatchObject({ model: "gemini-3.5-flash-lite", max_tokens: 400 + THINKING_HEADROOM, reasoning_effort: "low", tool_choice: { type: "function", function: { name: "phan_loai" } } });
    expect(sent[0]).not.toHaveProperty("parallel_tool_calls");
    expect(res.stop).toBe("tool_calls");
    expect(res.message.tool_calls).toEqual([{ id: "c1", name: "phan_loai", arguments: '{"intent":"tim_hang"}' }]);
    // "models/…" bỏ tiền tố để bảng giá khớp; giữ thought signature để gửi lại ở lượt sau.
    expect(res.model).toBe("gemini-3.8-flash");
    expect(res.usage).toMatchObject({ input_tokens: 120, output_tokens: 30 });
    expect(res.message.provider_data).toMatchObject({ provider: "gemini" });
  });

  it("lượt sau gửi lại nguyên tool_calls kèm thought signature (thiếu là Gemini báo 400)", async () => {
    const sent: Record<string, unknown>[] = [];
    const g = new GeminiClient("gemini-3.8-flash", undefined, fake(reply, sent));
    const first = await g.chat({ system: "s", messages: [{ role: "user", content: "kiểm link" }], tools: [{ name: "phan_loai", description: "d", parameters: { type: "object" } }] });
    await g.chat({
      system: "s",
      messages: [{ role: "user", content: "kiểm link" }, first.message, { role: "tool", tool_call_id: "c1", name: "phan_loai", content: "{}" }],
      tools: [{ name: "phan_loai", description: "d", parameters: { type: "object" } }],
    });
    const msgs = sent[1].messages as { role: string; tool_calls?: { extra_content?: unknown }[] }[];
    expect(msgs.map((m) => m.role)).toEqual(["system", "user", "assistant", "tool"]);
    expect(msgs[2].tool_calls?.[0].extra_content).toEqual(sig);
  });

  it("chọn nhà cung cấp qua LLM_PROVIDER=gemini, key lấy từ GEMINI_API_KEY", () => {
    const e = parseEnv({ LLM_PROVIDER: "gemini", GEMINI_API_KEY: "k-test" });
    expect(providerKey(e)).toBe("k-test");
    expect(clientFor(e, "gemini-3.8-flash").provider).toBe("gemini");
    expect(providerKey(parseEnv({ LLM_PROVIDER: "gemini", GROQ_API_KEY: "g" }))).toBeUndefined();
    expect(() => clientFor(parseEnv({ LLM_PROVIDER: "gemini" }), "gemini-3.8-flash")).toThrow(/GEMINI_API_KEY/);
  });
});

describe("ảnh trong tin nhắn người dùng (F4)", () => {
  function fake(sent: Record<string, unknown>[]) {
    const reply = { model: "gemini-3.8-flash", choices: [{ finish_reason: "stop", message: { content: "ok" } }], usage: { prompt_tokens: 1, completion_tokens: 1 } };
    return { chat: { completions: { create: async (body: Record<string, unknown>) => (sent.push(body), reply) } } } as unknown as OpenAI;
  }
  const IMG = "data:image/jpeg;base64,AAAA";

  it("Gemini gửi chữ và ảnh thành các phần text + image_url", async () => {
    const sent: Record<string, unknown>[] = [];
    const g = new GeminiClient("gemini-3.8-flash", undefined, fake(sent));
    await g.chat({ system: "s", messages: [{ role: "user", content: "đọc ảnh này", images: [IMG] }], tools: [] });
    const msgs = sent[0].messages as { role: string; content: unknown }[];
    expect(msgs[1]).toEqual({ role: "user", content: [{ type: "text", text: "đọc ảnh này" }, { type: "image_url", image_url: { url: IMG } }] });
  });

  it("Gemini: tin nhắn không có ảnh vẫn là chuỗi như cũ", async () => {
    const sent: Record<string, unknown>[] = [];
    await new GeminiClient("gemini-3.8-flash", undefined, fake(sent)).chat({ system: "s", messages: [{ role: "user", content: "hi" }], tools: [] });
    expect((sent[0].messages as { content: unknown }[])[1].content).toBe("hi");
  });

  it("Groq và Claude chưa nhận ảnh: báo lỗi rõ, không lặng lẽ bỏ ảnh", async () => {
    const sent: Record<string, unknown>[] = [];
    const req: ChatRequest = { system: "s", messages: [{ role: "user", content: "x", images: [IMG] }], tools: [] };
    await expect(new GroqClient("llama-x", undefined, fake(sent)).chat(req)).rejects.toBeInstanceOf(LlmError);
    expect(sent).toHaveLength(0);
    expect(() => toAnthropicMessages(req)).toThrow(LlmError);
  });
});
