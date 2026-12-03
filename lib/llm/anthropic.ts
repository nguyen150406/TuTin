import Anthropic from "@anthropic-ai/sdk";
import { toLlmError } from "./groq";
import { type ChatRequest, type ChatResponse, type LlmClient, LlmError, type StopReason } from "./types";

// Bộ chuyển Claude (Messages API, docs/02 mục 4). Chỉ dùng công cụ của mình (không bật web_search
// của Anthropic) để hai bộ chuyển cho cùng một hành vi. Opus 5.5: không gửi `thinking`
// (mặc định adaptive), chỉnh độ sâu bằng output_config.effort; không cho tool_choice any/tool.
// Khối assistant (kể cả thinking) được giữ nguyên trong provider_data và gửi lại ở lượt sau.

type Block = Anthropic.ContentBlockParam;

export function toAnthropicMessages(req: ChatRequest): Anthropic.MessageParam[] {
  const out: Anthropic.MessageParam[] = [];
  const pushUser = (blocks: Block[]) => {
    const last = out[out.length - 1];
    if (last?.role === "user" && Array.isArray(last.content)) (last.content as Block[]).push(...blocks);
    else out.push({ role: "user", content: blocks });
  };
  for (const m of req.messages) {
    if (m.role === "user") {
      if (m.images?.length) throw new LlmError("Model này chưa đọc được ảnh", "loi_api");
      pushUser([{ type: "text", text: m.content }]);
    }
    else if (m.role === "tool") {
      pushUser([{ type: "tool_result", tool_use_id: m.tool_call_id, content: m.content, ...(m.is_error ? { is_error: true } : {}) }]);
    } else if (m.provider_data?.provider === "anthropic") {
      out.push({ role: "assistant", content: m.provider_data.raw as Block[] });
    } else {
      const blocks: Block[] = [];
      if (m.content) blocks.push({ type: "text", text: m.content });
      for (const c of m.tool_calls ?? []) blocks.push({ type: "tool_use", id: c.id, name: c.name, input: safeJson(c.arguments) });
      out.push({ role: "assistant", content: blocks });
    }
  }
  return out;
}

function safeJson(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return {};
  }
}

export class AnthropicClient implements LlmClient {
  readonly provider = "anthropic" as const;
  readonly parallelTools = true;
  private client: Anthropic;

  constructor(
    readonly model: string,
    apiKey: string | undefined,
    client?: Anthropic,
  ) {
    if (!apiKey && !client) throw new LlmError("Chưa có ANTHROPIC_API_KEY", "thieu_key");
    this.client = client ?? new Anthropic({ apiKey, maxRetries: 0, timeout: 60_000 });
  }

  async chat(req: ChatRequest): Promise<ChatResponse> {
    const started = performance.now();
    let res: Anthropic.Message;
    try {
      res = await this.client.messages.create(
        {
          model: this.model,
          max_tokens: req.maxTokens ?? 8000,
          system: req.system,
          messages: toAnthropicMessages(req),
          tools: req.tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters as Anthropic.Tool.InputSchema })),
          // Opus 5.5 không cho ép công cụ: "required" / tên cụ thể đều chuyển về auto, prompt tự dặn.
          tool_choice: { type: "auto" },
          ...(req.effort ? { output_config: { effort: req.effort } } : {}),
        },
        { signal: req.signal },
      );
    } catch (e) {
      throw toLlmError(e);
    }
    const text = res.content.filter((b): b is Anthropic.TextBlock => b.type === "text").map((b) => b.text).join("\n");
    const calls = res.content
      .filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use")
      .map((b) => ({ id: b.id, name: b.name, arguments: JSON.stringify(b.input ?? {}) }));
    const stop: StopReason =
      res.stop_reason === "tool_use" ? "tool_calls" : res.stop_reason === "end_turn" ? "end" : res.stop_reason === "max_tokens" ? "max_tokens" : res.stop_reason === "refusal" ? "refusal" : "other";
    return {
      message: { role: "assistant", content: text, tool_calls: calls.length ? calls : undefined, provider_data: { provider: "anthropic", raw: res.content } },
      stop,
      usage: {
        input_tokens: res.usage.input_tokens + (res.usage.cache_read_input_tokens ?? 0) + (res.usage.cache_creation_input_tokens ?? 0),
        output_tokens: res.usage.output_tokens,
        cached_input_tokens: res.usage.cache_read_input_tokens ?? undefined,
      },
      model: res.model,
      ms: Math.round(performance.now() - started),
    };
  }
}
