import OpenAI from "openai";
import type { ChatCompletionMessageParam, ChatCompletionTool, ChatCompletionToolChoiceOption } from "openai/resources/chat/completions";
import { toLlmError, toOpenAiMessages } from "./groq";
import { type ChatRequest, type ChatResponse, type LlmClient, LlmError, type StopReason } from "./types";

// Bộ chuyển Gemini (Google AI Studio) qua lớp tương thích OpenAI Chat Completions:
//   https://ai.google.dev/gemini-api/docs/openai
// Khác Groq ở mấy điểm:
// - Gemini 3 / 4 luôn "nghĩ" (không tắt được), token nghĩ tính vào phần ra → cộng thêm chỗ cho max_tokens để câu trả lời không bị cắt.
// - reasoning_effort nhận low / medium / high cho mọi model (map sang thinking_level).
// - Gọi công cụ nhiều lượt: phải gửi lại nguyên "thought signature" Gemini gắn trên từng tool_call
//   (extra_content.google.thought_signature), thiếu là lỗi 400 → giữ nguyên tool_calls gốc trong provider_data.
// - Gói free: Google được dùng nội dung để cải thiện sản phẩm (ai.google.dev/gemini-api/terms) – chỉ gửi đúng phần cần.

export const GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/openai/";

/** Chỗ dành thêm cho token "nghĩ" của Gemini 3 / 4 (tính vào phần ra). */
export const THINKING_HEADROOM = 2048;

type RawToolCall = { id: string; type: "function"; function: { name: string; arguments: string }; extra_content?: unknown };

function toGeminiMessages(req: ChatRequest): ChatCompletionMessageParam[] {
  const base = toOpenAiMessages(req, { images: true });
  // toOpenAiMessages: phần tử 0 là system, sau đó đúng thứ tự req.messages.
  return base.map((m, i) => {
    const src = i > 0 ? req.messages[i - 1] : undefined;
    if (src?.role === "assistant" && src.provider_data?.provider === "gemini" && Array.isArray(src.provider_data.raw) && src.provider_data.raw.length)
      return { ...m, tool_calls: src.provider_data.raw as RawToolCall[] } as ChatCompletionMessageParam;
    return m;
  });
}

function toolChoice(c: ChatRequest["toolChoice"]): ChatCompletionToolChoiceOption | undefined {
  if (!c) return undefined;
  if (c === "auto" || c === "required") return c;
  return { type: "function", function: { name: c.name } };
}

export class GeminiClient implements LlmClient {
  readonly provider = "gemini" as const;
  // Gemini gọi được nhiều công cụ trong một lượt.
  readonly parallelTools = true;
  private client: OpenAI;

  constructor(
    readonly model: string,
    apiKey: string | undefined,
    client?: OpenAI,
  ) {
    if (!apiKey && !client) throw new LlmError("Chưa có GEMINI_API_KEY", "thieu_key");
    this.client = client ?? new OpenAI({ apiKey, baseURL: GEMINI_BASE_URL, maxRetries: 0, timeout: 30_000 });
  }

  async chat(req: ChatRequest): Promise<ChatResponse> {
    const started = performance.now();
    const tools: ChatCompletionTool[] = req.tools.map((t) => ({
      type: "function",
      function: { name: t.name, description: t.description, parameters: t.parameters },
    }));
    let res;
    try {
      res = await this.client.chat.completions.create(
        {
          model: this.model,
          messages: toGeminiMessages(req),
          tools: tools.length ? tools : undefined,
          tool_choice: tools.length ? toolChoice(req.toolChoice) : undefined,
          max_tokens: (req.maxTokens ?? 4096) + THINKING_HEADROOM,
          ...(req.effort ? { reasoning_effort: req.effort } : {}),
        },
        { signal: req.signal },
      );
    } catch (e) {
      throw toLlmError(e);
    }
    const choice = res.choices[0];
    const msg = choice?.message;
    const raw = ((msg?.tool_calls ?? []) as unknown as RawToolCall[]).filter((c) => c.type === "function");
    const calls = raw.map((c) => ({ id: c.id, name: c.function.name, arguments: c.function.arguments || "{}" }));
    const finish = choice?.finish_reason;
    const stop: StopReason = calls.length ? "tool_calls" : finish === "length" ? "max_tokens" : finish === "content_filter" ? "refusal" : finish === "stop" ? "end" : "other";
    return {
      message: {
        role: "assistant",
        content: msg?.content ?? "",
        tool_calls: calls.length ? calls : undefined,
        ...(raw.some((c) => c.extra_content) ? { provider_data: { provider: "gemini", raw } } : {}),
      },
      stop,
      usage: {
        input_tokens: res.usage?.prompt_tokens ?? 0,
        output_tokens: res.usage?.completion_tokens ?? 0,
        cached_input_tokens: res.usage?.prompt_tokens_details?.cached_tokens ?? undefined,
      },
      // Lớp tương thích có lúc trả "models/gemini-…": bỏ tiền tố để bảng giá / nhật ký khớp tên model.
      model: (res.model ?? this.model).replace(/^models\//, ""),
      ms: Math.round(performance.now() - started),
    };
  }
}
