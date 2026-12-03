// Lớp LLM chung (D29, docs/02 mục 4). Runner, công cụ, kiểm chứng chỉ biết các kiểu ở đây.

export type ToolCall = { id: string; name: string; /** JSON đầu vào do model sinh; luôn kiểm bằng Zod trước khi chạy. */ arguments: string };

export type Message =
  | {
      role: "user";
      content: string;
      /** Ảnh dạng data URI (F4). Chỉ Gemini nhận; nhà cung cấp khác báo lỗi thay vì lặng lẽ bỏ ảnh. */
      images?: string[];
    }
  | {
      role: "assistant";
      content: string;
      tool_calls?: ToolCall[];
      /** Dữ liệu gốc của nhà cung cấp (vd khối thinking của Claude) để gửi lại nguyên vẹn ở lượt sau. */
      provider_data?: { provider: string; raw: unknown };
    }
  | { role: "tool"; tool_call_id: string; name: string; content: string; is_error?: boolean };

export type ToolDef = {
  name: string;
  description: string;
  /** JSON Schema của đầu vào (sinh từ Zod bằng z.toJSONSchema). */
  parameters: Record<string, unknown>;
};

export type ToolChoice = "auto" | "required" | { name: string };

export type Effort = "low" | "medium" | "high";

export type ChatRequest = {
  system: string;
  messages: Message[];
  tools: ToolDef[];
  toolChoice?: ToolChoice;
  effort?: Effort;
  maxTokens?: number;
  signal?: AbortSignal;
};

export type Usage = { input_tokens: number; output_tokens: number; cached_input_tokens?: number };

export type StopReason = "tool_calls" | "end" | "max_tokens" | "refusal" | "other";

export type ChatResponse = {
  message: Extract<Message, { role: "assistant" }>;
  stop: StopReason;
  usage: Usage;
  model: string;
  ms: number;
};

export interface LlmClient {
  readonly provider: "groq" | "anthropic" | "gemini";
  readonly model: string;
  /** Model có gọi nhiều công cụ trong một lượt không (gpt-oss trên Groq: không). */
  readonly parallelTools: boolean;
  chat(req: ChatRequest): Promise<ChatResponse>;
}

export class LlmError extends Error {
  constructor(
    message: string,
    readonly code: "thieu_key" | "gioi_han_toc_do" | "het_gio" | "loi_api" | "sai_mau_cong_cu",
    /** Giây nên chờ trước khi thử lại (HTTP 429 retry-after). */
    readonly retryAfterSec?: number,
  ) {
    super(message);
  }
}
