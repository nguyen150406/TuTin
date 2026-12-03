import OpenAI from "openai";
import type { ChatCompletionMessageParam, ChatCompletionTool, ChatCompletionToolChoiceOption } from "openai/resources/chat/completions";
import { type ChatRequest, type ChatResponse, type LlmClient, LlmError, type StopReason } from "./types";

// Bộ chuyển Groq: API kiểu OpenAI Chat Completions (docs/02 mục 4).
// gpt-oss trên Groq: không gọi công cụ song song; reasoning_effort lấy từ LLM_EFFORT.

export const GROQ_BASE_URL = "https://api.groq.com/openai/v1";

/** `images: true` khi model nhận ảnh (Gemini): tin nhắn có ảnh thành các phần text + image_url. */
export function toOpenAiMessages(req: ChatRequest, opts: { images?: boolean } = {}): ChatCompletionMessageParam[] {
  const out: ChatCompletionMessageParam[] = [{ role: "system", content: req.system }];
  for (const m of req.messages) {
    if (m.role === "user") {
      if (!m.images?.length) out.push({ role: "user", content: m.content });
      else if (!opts.images) throw new LlmError("Model này chưa đọc được ảnh", "loi_api");
      else out.push({ role: "user", content: [{ type: "text", text: m.content }, ...m.images.map((url) => ({ type: "image_url" as const, image_url: { url } }))] });
    }
    else if (m.role === "assistant") {
      out.push({
        role: "assistant",
        content: m.content || null,
        ...(m.tool_calls?.length
          ? { tool_calls: m.tool_calls.map((c) => ({ id: c.id, type: "function" as const, function: { name: c.name, arguments: c.arguments } })) }
          : {}),
      });
    } else out.push({ role: "tool", tool_call_id: m.tool_call_id, content: m.is_error ? `LỖI: ${m.content}` : m.content });
  }
  return out;
}

function toolChoice(c: ChatRequest["toolChoice"]): ChatCompletionToolChoiceOption | undefined {
  if (!c) return undefined;
  if (c === "auto" || c === "required") return c;
  return { type: "function", function: { name: c.name } };
}

export class GroqClient implements LlmClient {
  readonly provider = "groq" as const;
  readonly parallelTools: boolean;
  private client: OpenAI;

  constructor(
    readonly model: string,
    apiKey: string | undefined,
    client?: OpenAI,
  ) {
    if (!apiKey && !client) throw new LlmError("Chưa có GROQ_API_KEY", "thieu_key");
    this.client = client ?? new OpenAI({ apiKey, baseURL: GROQ_BASE_URL, maxRetries: 0, timeout: 30_000 });
    this.parallelTools = !model.startsWith("openai/gpt-oss");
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
          messages: toOpenAiMessages(req),
          tools: tools.length ? tools : undefined,
          tool_choice: tools.length ? toolChoice(req.toolChoice) : undefined,
          max_completion_tokens: req.maxTokens ?? 4096,
          ...(this.model.startsWith("openai/gpt-oss") && req.effort ? { reasoning_effort: req.effort } : {}),
          ...(this.parallelTools ? {} : { parallel_tool_calls: false }),
        },
        { signal: req.signal },
      );
    } catch (e) {
      throw toLlmError(e);
    }
    const choice = res.choices[0];
    const msg = choice?.message;
    const calls = (msg?.tool_calls ?? [])
      .filter((c) => c.type === "function")
      .map((c) => ({ id: c.id, name: c.function.name, arguments: c.function.arguments || "{}" }));
    const finish = choice?.finish_reason;
    const stop: StopReason = calls.length ? "tool_calls" : finish === "length" ? "max_tokens" : finish === "content_filter" ? "refusal" : finish === "stop" ? "end" : "other";
    return {
      message: { role: "assistant", content: msg?.content ?? "", tool_calls: calls.length ? calls : undefined },
      stop,
      usage: {
        input_tokens: res.usage?.prompt_tokens ?? 0,
        output_tokens: res.usage?.completion_tokens ?? 0,
        cached_input_tokens: res.usage?.prompt_tokens_details?.cached_tokens ?? undefined,
      },
      model: res.model ?? this.model,
      ms: Math.round(performance.now() - started),
    };
  }
}

export function toLlmError(e: unknown): LlmError {
  if (e instanceof LlmError) return e;
  const err = e as { status?: number; name?: string; message?: string; headers?: Headers | Record<string, string> };
  if (err.name === "AbortError" || err.name === "APIUserAbortError" || err.name === "APIConnectionTimeoutError" || /^(request was aborted|request timed out)/i.test(err.message ?? "")) {
    return new LlmError("Hết giờ gọi model", "het_gio");
  }
  // 429 hết hạn mức; 503 model đang quá tải (Gemini gói free hay gặp) → cùng một mã để thử model dự phòng.
  if (err.status === 429 || err.status === 503) {
    const h = err.headers;
    const raw = h instanceof Headers ? h.get("retry-after") : h?.["retry-after"];
    return new LlmError(err.status === 503 ? "Model đang quá tải (503)" : "Model đang giới hạn tốc độ (429)", "gioi_han_toc_do", raw ? Number(raw) || undefined : undefined);
  }
  if (err.status === 401 || err.status === 403) return new LlmError("Key model không hợp lệ", "thieu_key");
  // Groq kiểm đầu vào công cụ theo schema ở server: model sinh sai → HTTP 400 tool_use_failed
  // (thông báo có thể là "Failed to call a function… failed_generation" hay "Failed to parse tool call arguments as JSON",
  // hay gặp ở gpt-oss-20b).
  // Runner báo lại cho model sửa (như lỗi Zod) thay vì bỏ cả lượt.
  if (err.status === 400 && /tool_use_failed|tool call validation failed|did not call a tool|failed to call a function|failed_generation|failed to parse tool call/i.test(err.message ?? "")) {
    return new LlmError(`Lời gọi công cụ sai mẫu: ${(err.message ?? "").replace(/^.*?tool call validation failed:\s*/i, "").slice(0, 400)}`, "sai_mau_cong_cu");
  }
  return new LlmError(`Lỗi gọi model: ${err.message ?? String(e)}`, "loi_api");
}
