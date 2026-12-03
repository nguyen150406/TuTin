import { GoogleGenAI } from "@google/genai";
import { env } from "@/lib/env";

// Lớp gọi Gemini cho phần người bán (chuyển từ TrustMart sang TypeScript).
// Nhiều khóa trong một nhóm: khóa bị 429 / hết hạn mức / sai khóa thì tạm nghỉ và thử ngay khóa kế tiếp;
// lỗi tạm thời (5xx, hết giờ) thử lại có giới hạn. Mọi số liệu do code tính; model chỉ gọi công cụ, viết lời.

export type GenPart = {
  text?: string;
  thought?: boolean;
  inlineData?: { mimeType: string; data: string };
  functionCall?: { name?: string; args?: Record<string, unknown> };
  functionResponse?: { name: string; response: Record<string, unknown> };
};
export type GenContent = { role: "user" | "model"; parts: GenPart[] };
export type FunctionDecl = { name: string; description: string; parameters: Record<string, unknown> };

export type GenRequest = {
  system: string;
  contents: GenContent[];
  tools?: FunctionDecl[];
  toolMode?: "AUTO" | "ANY" | "NONE";
  /** JSON Schema: buộc model trả JSON đúng mẫu. */
  json?: Record<string, unknown>;
  maxOutputTokens?: number;
  /** Ghi đè model (vd model đọc ảnh). */
  model?: string;
  temperature?: number;
  /** Cấu hình thêm cho model không phải chữ (giọng đọc, tạo ảnh): responseModalities, speechConfig, imageConfig… */
  config?: Record<string, unknown>;
};

export type GenResult = {
  text: string;
  functionCalls: { name: string; args: Record<string, unknown> }[];
  modelContent: GenContent;
  finishReason?: string;
  usage: { input: number; output: number };
  model: string;
};

export interface AiProvider {
  readonly configured: boolean;
  readonly model: string;
  generate(req: GenRequest): Promise<GenResult>;
}

export type AiErrorCode = "chua_cau_hinh" | "het_han_muc" | "het_gio" | "khoa_sai" | "model_khong_co" | "vung_khong_ho_tro" | "loi_dich_vu" | "loi_khac";

export class AiError extends Error {
  constructor(
    readonly code: AiErrorCode,
    message: string,
    readonly opts: { retryable?: boolean; permanent?: boolean; retryAfterMs?: number } = {},
  ) {
    super(message);
  }
}

/** Đổi lỗi SDK / mạng thành AiError có mã ổn định và lời tiếng Việt cho người dùng. */
export function toAiError(err: unknown): AiError {
  if (err instanceof AiError) return err;
  const e = err as { status?: number; code?: number; name?: string; message?: string };
  const status = Number(e?.status ?? e?.code);
  const msg = String(e?.message ?? err);
  if (e?.name === "AbortError" || e?.name === "TimeoutError" || /timed? ?out|aborted/i.test(msg))
    return new AiError("het_gio", "Trợ lý AI phản hồi quá chậm, bạn thử lại nhé.", { retryable: true });
  if (status === 429 || /RESOURCE_EXHAUSTED|quota|rate.?limit/i.test(msg)) {
    const m = msg.match(/retry(?:Delay)?["':\s]+(\d+(?:\.\d+)?)s/i);
    return new AiError("het_han_muc", "Trợ lý AI đang hết hạn mức, thử lại sau ít phút.", {
      retryable: true,
      permanent: /per ?day|daily|PerDay/i.test(msg),
      retryAfterMs: m ? Number(m[1]) * 1000 : undefined,
    });
  }
  if (/location is not supported|FAILED_PRECONDITION.*location/i.test(msg))
    return new AiError("vung_khong_ho_tro", "Máy chủ đang chạy ở vùng Gemini chưa hỗ trợ (nên chọn Singapore).");
  if (status === 401 || status === 403 || /API key|PERMISSION_DENIED|UNAUTHENTICATED|billing/i.test(msg))
    return new AiError("khoa_sai", "Khóa Gemini không hợp lệ hoặc chưa được dùng model này.");
  if (status === 404 || /not found|is not supported/i.test(msg)) return new AiError("model_khong_co", "Model Gemini đang cấu hình không dùng được với khóa này.");
  if (status >= 500 || /UNAVAILABLE|INTERNAL|fetch failed|ECONN|ENOTFOUND|EAI_AGAIN/i.test(msg))
    return new AiError("loi_dich_vu", "Dịch vụ AI tạm gián đoạn, bạn thử lại nhé.", { retryable: true });
  return new AiError("loi_khac", "Có lỗi khi gọi trợ lý AI.");
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Thử lại có giới hạn (lùi theo cấp số nhân + nhiễu) cho lỗi tạm thời. Trong nhóm nhiều khóa: hết hạn mức thì đổi khóa, không chờ. */
export async function withRetries<T>(fn: () => Promise<T>, { maxRetries = 2, baseMs = 600, retryQuota = true, wait = sleep } = {}): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (raw) {
      const err = toAiError(raw);
      if (!err.opts.retryable || err.opts.permanent || attempt >= maxRetries || (!retryQuota && err.code === "het_han_muc")) throw err;
      await wait(Math.min(6000, err.opts.retryAfterMs ?? baseMs * 2 ** attempt) * (0.5 + Math.random() / 2));
    }
  }
}

export class GeminiProvider implements AiProvider {
  private client: GoogleGenAI;
  readonly configured = true;
  constructor(
    private readonly apiKey: string,
    readonly model: string,
    private readonly opts: { timeoutMs?: number; retryQuota?: boolean; apiVersion?: string } = {},
  ) {
    this.client = new GoogleGenAI({ apiKey, ...(opts.apiVersion ? { httpOptions: { apiVersion: opts.apiVersion } } : {}) });
  }

  async generate(req: GenRequest): Promise<GenResult> {
    const model = req.model ?? this.model;
    return withRetries(
      async () => {
        const config: Record<string, unknown> = req.config
          ? { ...req.config, abortSignal: AbortSignal.timeout(this.opts.timeoutMs ?? 90_000) }
          : {
              systemInstruction: req.system,
              maxOutputTokens: req.maxOutputTokens ?? 2048,
              temperature: req.temperature ?? 0.3,
              abortSignal: AbortSignal.timeout(this.opts.timeoutMs ?? 45_000),
            };
        if (req.config && req.system) config.systemInstruction = req.system;
        if (req.tools?.length) {
          config.tools = [{ functionDeclarations: req.tools }];
          config.toolConfig = { functionCallingConfig: { mode: req.toolMode ?? "AUTO" } };
        }
        if (req.json) {
          config.responseMimeType = "application/json";
          config.responseJsonSchema = req.json;
        }
        const res = await this.client.models.generateContent({ model, contents: req.contents, config });
        const cand = res.candidates?.[0];
        const parts = (cand?.content?.parts ?? []) as GenPart[];
        const text = parts
          .filter((p) => typeof p.text === "string" && !p.thought)
          .map((p) => p.text)
          .join("");
        return {
          text,
          functionCalls: parts.filter((p) => p.functionCall?.name).map((p) => ({ name: p.functionCall!.name!, args: p.functionCall!.args ?? {} })),
          modelContent: { role: "model", parts: parts.length ? parts : [{ text }] },
          finishReason: cand?.finishReason,
          usage: { input: res.usageMetadata?.promptTokenCount ?? 0, output: res.usageMetadata?.candidatesTokenCount ?? 0 },
          model,
        };
      },
      { retryQuota: this.opts.retryQuota !== false },
    );
  }
}

const mask = (k: string) => `…${k.slice(-4)}`;
type Slot = { key: string; p: AiProvider; cooldownUntil: number; calls: number; failures: number; lastError: string | null };

/** Nhóm khóa: lần lượt xoay vòng; khóa lỗi hạn mức / khóa sai bị tạm nghỉ, thử ngay khóa kế tiếp. */
export class KeyPoolProvider implements AiProvider {
  private slots: Slot[];
  private next = 0;
  constructor(
    keys: string[],
    readonly model: string,
    make: (key: string, retryQuota: boolean) => AiProvider = (key, retryQuota) => new GeminiProvider(key, model, { retryQuota }),
  ) {
    const uniq = [...new Set(keys)];
    this.slots = uniq.map((key) => ({ key, p: make(key, uniq.length <= 1), cooldownUntil: 0, calls: 0, failures: 0, lastError: null }));
  }
  get configured() {
    return this.slots.length > 0;
  }
  status() {
    const now = Date.now();
    return { model: this.model, keys: this.slots.map((s) => ({ key: mask(s.key), available: s.cooldownUntil <= now, calls: s.calls, failures: s.failures, lastError: s.lastError })) };
  }
  async generate(req: GenRequest): Promise<GenResult> {
    if (!this.configured) throw new AiError("chua_cau_hinh", "Chưa cấu hình GEMINI_API_KEY nên trợ lý AI chưa chạy.");
    const now = Date.now();
    const n = this.slots.length;
    const order = Array.from({ length: n }, (_, i) => this.slots[(this.next + i) % n]);
    const ready = order.filter((s) => s.cooldownUntil <= now);
    const tryList = ready.length ? ready : [order.sort((a, b) => a.cooldownUntil - b.cooldownUntil)[0]];
    this.next = (this.next + 1) % n;
    let last: AiError | undefined;
    for (const s of tryList) {
      s.calls++;
      try {
        return await s.p.generate(req);
      } catch (raw) {
        const e = toAiError(raw);
        last = e;
        s.failures++;
        s.lastError = e.code;
        const cool =
          e.code === "het_han_muc" ? (e.opts.permanent ? 3_600_000 : Math.max(e.opts.retryAfterMs ?? 0, 60_000)) : ["khoa_sai", "model_khong_co", "vung_khong_ho_tro"].includes(e.code) ? 1_800_000 : 0;
        if (!cool) throw e;
        s.cooldownUntil = Date.now() + cool;
        console.warn(JSON.stringify({ msg: "ban_hang_ai_key_cooldown", key: mask(s.key), code: e.code, cool_s: Math.round(cool / 1000) }));
      }
    }
    throw last!;
  }
}

const g = globalThis as unknown as { __banHangAi?: AiProvider; __banHangAiOverride?: AiProvider | null; __banHangMediaAiBeta?: AiProvider };

/** Provider Gemini của phần người bán (một nhóm khóa cho cả tiến trình). */
export function sellerAi(): AiProvider {
  if (g.__banHangAiOverride) return g.__banHangAiOverride;
  if (!g.__banHangAi) {
    const e = env();
    const keys = [...(e.GEMINI_API_KEY ? [e.GEMINI_API_KEY] : []), ...e.GEMINI_API_KEYS];
    g.__banHangAi = new KeyPoolProvider(keys, e.GEMINI_MODEL);
  }
  return g.__banHangAi;
}

/** Nhóm khóa riêng cho giọng đọc / tạo ảnh của video: model ảnh hết hạn mức thì chỉ nhóm này tạm nghỉ, trợ lý chat vẫn chạy. */
export function sellerMediaAi(): AiProvider {
  if (g.__banHangAiOverride) return g.__banHangAiOverride;
  if (!g.__banHangMediaAiBeta) {
    const e = env();
    // Khóa riêng của video (GEMINI_MEDIA_API_KEYS) đứng trước; hết lượt thì xoay sang khóa chung.
    const keys = [...new Set([...e.GEMINI_MEDIA_API_KEYS, ...(e.GEMINI_API_KEY ? [e.GEMINI_API_KEY] : []), ...e.GEMINI_API_KEYS])];
    // Giọng đọc (speechConfig) và tạo ảnh chỉ có ở API v1beta.
    g.__banHangMediaAiBeta = new KeyPoolProvider(keys, e.GEMINI_MODEL, (key, retryQuota) => new GeminiProvider(key, e.GEMINI_MODEL, { retryQuota, apiVersion: "v1beta" }));
  }
  return g.__banHangMediaAiBeta;
}

/** Model đọc ảnh (ảnh → niêm yết). */
export const visionModel = () => env().GEMINI_MODEL_VISION ?? env().GEMINI_MODEL;

/** Test: thay provider giả (null = trả lại provider thật). */
export function setSellerAi(p: AiProvider | null) {
  g.__banHangAiOverride = p;
}

/** Provider không có khóa: dùng trong test để kiểm chế độ tự động khi AI không chạy. */
export const noAi: AiProvider = {
  configured: false,
  model: "none",
  async generate() {
    throw new AiError("chua_cau_hinh", "Chưa cấu hình GEMINI_API_KEY nên trợ lý AI chưa chạy.");
  },
};
