// LLM provider abstraction. One shared Gemini configuration powers all five logical agents.
import { config } from '../config.js';
import { logger } from '../utils/logger.js';

export class AiError extends Error {
  constructor(code, message, { httpStatus = 500, retryable = false, stage = 'model_call', cause } = {}) {
    super(message); this.code = code; this.httpStatus = httpStatus; this.retryable = retryable; this.stage = stage; this.cause = cause;
  }
}

/** Map an SDK/network error to a stable AiError. */
export function mapGeminiError(err) {
  if (err instanceof AiError) return err;
  logger.warn('Gemini call failed', { status: err?.status ?? err?.code, message: String(err?.message || err).slice(0, 200) });
  const status = Number(err?.status ?? err?.code ?? err?.error?.code);
  const msg = String(err?.message || err);
  if (err?.name === 'AbortError' || err?.name === 'TimeoutError' || /timed? ?out|aborted/i.test(msg))
    return new AiError('AI_TIMEOUT', 'Trợ lý AI phản hồi quá chậm. Vui lòng thử lại.', { httpStatus: 504, retryable: true, cause: err });
  if (status === 429 || /RESOURCE_EXHAUSTED|quota|rate.?limit/i.test(msg)) {
    const e = new AiError('QUOTA_EXCEEDED', 'Trợ lý AI đang quá tải hoặc đã hết hạn mức (quota). Vui lòng thử lại sau ít phút.', { httpStatus: 429, retryable: true, cause: err });
    e.permanent = /per ?day|daily|PerDay/i.test(msg);
    e.retryAfterMs = (() => { const m = msg.match(/retry(?:Delay)?["':\s]+(\d+(?:\.\d+)?)s/i); return m ? Number(m[1]) * 1000 : undefined; })();
    return e;
  }
  if (/location is not supported|FAILED_PRECONDITION.*location/i.test(msg))
    return new AiError('AI_REGION_UNSUPPORTED', 'Máy chủ đang chạy ở khu vực mà Gemini API chưa hỗ trợ. Hãy đổi vùng chạy của máy chủ (ví dụ Singapore).', { httpStatus: 503, cause: err });
  if (/free tier is not available|set up billing|billing to upgrade|billing account|project-unavailable/i.test(msg))
    return new AiError('AI_BILLING_REQUIRED', 'Dự án Google của khóa API này chưa được dùng Gemini (gói miễn phí không khả dụng cho dự án này). Hãy bật thanh toán cho dự án hoặc dùng khóa tạo từ dự án/tài khoản Google khác.', { httpStatus: 503, cause: err });
  if (status === 401 || status === 403 || /API key|PERMISSION_DENIED|UNAUTHENTICATED/i.test(msg))
    return new AiError('AI_AUTH_ERROR', 'Khóa API Gemini không hợp lệ hoặc không có quyền dùng model này.', { httpStatus: 503, cause: err });
  if (status === 404 || /not found|is not supported/i.test(msg))
    return new AiError('AI_MODEL_NOT_FOUND', `Model "${config.ai.model}" không khả dụng với khóa API này. Kiểm tra GEMINI_MODEL.`, { httpStatus: 503, cause: err });
  if (status >= 500 || /UNAVAILABLE|INTERNAL|fetch failed|ECONN|ENOTFOUND|EAI_AGAIN/i.test(msg))
    return new AiError('UPSTREAM_ERROR', 'Dịch vụ AI tạm thời gián đoạn. Vui lòng thử lại.', { httpStatus: 502, retryable: true, cause: err });
  return new AiError('AI_INTERNAL_ERROR', 'Có lỗi không mong muốn khi gọi trợ lý AI.', { httpStatus: 500, cause: err });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Bounded retries with exponential backoff + jitter for transient errors only. */
export async function withRetries(fn, { maxRetries = config.ai.maxRetries, baseMs = 600, capMs = 6000, wait = sleep } = {}) {
  let attempt = 0;
  for (;;) {
    try { return await fn(); } catch (raw) {
      const err = mapGeminiError(raw);
      if (!err.retryable || err.permanent || attempt >= maxRetries) throw err;
      const delay = Math.min(capMs, err.retryAfterMs ?? baseMs * 2 ** attempt) * (0.5 + Math.random() / 2);
      logger.warn('LLM transient error, retrying', { code: err.code, attempt: attempt + 1, delay: Math.round(delay) });
      await wait(delay);
      attempt++;
    }
  }
}

export class GeminiProvider {
  constructor(cfg = config.ai) { this.cfg = cfg; this.name = 'gemini'; this._client = null; }
  get model() { return this.cfg.model; }
  get configured() { return Boolean(this.cfg.apiKey); }
  async client() {
    if (!this._client) { const { GoogleGenAI } = await import('@google/genai'); this._client = new GoogleGenAI({ apiKey: this.cfg.apiKey }); }
    return this._client;
  }
  async generate({ system, contents, tools, json, maxOutputTokens }) {
    if (!this.configured) throw new AiError('AI_NOT_CONFIGURED', 'Chưa cấu hình GEMINI_API_KEY trên máy chủ nên trợ lý AI chưa hoạt động.', { httpStatus: 503, stage: 'config' });
    const ai = await this.client();
    return withRetries(async () => {
      const cfg = {
        systemInstruction: system, maxOutputTokens: maxOutputTokens ?? this.cfg.maxOutputTokens, temperature: 0.3,
        abortSignal: AbortSignal.timeout(this.cfg.timeoutMs),
      };
      if (this.cfg.thinkingLevel) cfg.thinkingConfig = { thinkingLevel: this.cfg.thinkingLevel };
      if (tools?.length) { cfg.tools = [{ functionDeclarations: tools }]; cfg.toolConfig = { functionCallingConfig: { mode: 'AUTO' } }; }
      if (json) { cfg.responseMimeType = 'application/json'; cfg.responseJsonSchema = json; }
      const res = await ai.models.generateContent({ model: this.cfg.model, contents, config: cfg });
      const parts = res.candidates?.[0]?.content?.parts || [];
      const functionCalls = parts.filter((p) => p.functionCall).map((p) => ({ name: p.functionCall.name, args: p.functionCall.args || {} }));
      const text = parts.filter((p) => typeof p.text === 'string' && !p.thought).map((p) => p.text).join('');
      return {
        text, functionCalls, modelContent: res.candidates?.[0]?.content || { role: 'model', parts: [{ text }] },
        finishReason: res.candidates?.[0]?.finishReason,
        usage: { inputTokens: res.usageMetadata?.promptTokenCount ?? null, outputTokens: res.usageMetadata?.candidatesTokenCount ?? null },
      };
    });
  }
  async listModels() {
    const ai = await this.client();
    const names = [];
    const pager = await ai.models.list({ config: { pageSize: 100 } });
    for await (const m of pager) names.push(String(m.name).replace(/^models\//, ''));
    return names;
  }
}

let provider = null;
export const getProvider = () => (provider ||= new GeminiProvider());
/** Tests (and alternative providers) can inject a provider with the same `generate()` contract. */
export const setProvider = (p) => { provider = p; };
