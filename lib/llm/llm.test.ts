import { describe, expect, it } from "vitest";
import { toLlmError } from "./groq";
import { LlmError, RoutedLlm, type ChatRequest, type ChatResponse, type LlmClient } from "./index";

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
  });
});
