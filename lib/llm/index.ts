import { env, llmFallbackModels, llmModel, type Env } from "@/lib/env";
import { AnthropicClient } from "./anthropic";
import { GroqClient } from "./groq";
import { LlmError, type ChatRequest, type ChatResponse, type Effort, type LlmClient } from "./types";

export * from "./types";

/**
 * Bọc một hay nhiều client: điền effort mặc định; model chính báo 429 thì thử model dự phòng
 * (cùng nhà cung cấp, cùng định dạng hội thoại). Lỗi khác ném ra ngay.
 */
export class RoutedLlm implements LlmClient {
  readonly provider: LlmClient["provider"];
  readonly model: string;
  readonly parallelTools: boolean;

  constructor(
    private readonly clients: LlmClient[],
    private readonly defaults: { effort?: Effort } = {},
  ) {
    if (!clients.length) throw new Error("RoutedLlm cần ít nhất một client");
    this.provider = clients[0].provider;
    this.model = clients[0].model;
    this.parallelTools = clients.every((c) => c.parallelTools);
  }

  async chat(req: ChatRequest): Promise<ChatResponse> {
    const full = { ...req, effort: req.effort ?? this.defaults.effort };
    let last: unknown;
    for (const c of this.clients) {
      try {
        return await c.chat(full);
      } catch (e) {
        if (!(e instanceof LlmError && e.code === "gioi_han_toc_do")) throw e;
        last = e;
      }
    }
    throw last;
  }
}

/**
 * Client thay thế khi chưa cấu hình LLM (thiếu key): báo lỗi lúc gọi thay vì lúc tạo. Chế độ bảo vệ dùng để
 * các agent tự chạy bằng luật (fail safely, Architecture mục 11); luồng thẩm định vẫn báo lỗi như cũ.
 */
export class UnavailableLlm implements LlmClient {
  readonly provider = "groq" as const;
  readonly parallelTools = false;
  constructor(
    readonly model: string,
    private readonly reason: string,
  ) {}
  async chat(): Promise<ChatResponse> {
    throw new LlmError(this.reason, "thieu_key");
  }
}

/** Tạo client theo LLM_PROVIDER / LLM_MODEL / LLM_FALLBACK_MODEL / LLM_EFFORT (D29). Đổi nhà cung cấp không cần sửa code. */
export function createLlm(e: Env = env()): LlmClient {
  const make = (model: string): LlmClient =>
    e.LLM_PROVIDER === "anthropic" ? new AnthropicClient(model, e.ANTHROPIC_API_KEY) : new GroqClient(model, e.GROQ_API_KEY);
  return new RoutedLlm([make(llmModel(e)), ...llmFallbackModels(e).map(make)], { effort: e.LLM_EFFORT });
}
