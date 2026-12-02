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
export async function withRetries(fn, { maxRetries = config.ai.maxRetries, baseMs = 600, capMs = 6000, wait = sleep, retryQuota = true } = {}) {
  let attempt = 0;
  for (;;) {
    try { return await fn(); } catch (raw) {
      const err = mapGeminiError(raw);
      if (!err.retryable || err.permanent || attempt >= maxRetries || (!retryQuota && err.code === 'QUOTA_EXCEEDED')) throw err; // in a key pool, switch keys instead of waiting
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
  async generate({ system, contents, tools, toolMode = 'AUTO', json, maxOutputTokens }) {
    if (!this.configured) throw new AiError('AI_NOT_CONFIGURED', 'Chưa cấu hình GEMINI_API_KEY trên máy chủ nên trợ lý AI chưa hoạt động.', { httpStatus: 503, stage: 'config' });
    const ai = await this.client();
    return withRetries(async () => {
      const cfg = {
        systemInstruction: system, maxOutputTokens: maxOutputTokens ?? this.cfg.maxOutputTokens, temperature: 0.3,
        abortSignal: AbortSignal.timeout(this.cfg.timeoutMs),
      };
      if (this.cfg.thinkingLevel) cfg.thinkingConfig = { thinkingLevel: this.cfg.thinkingLevel };
      if (tools?.length) { cfg.tools = [{ functionDeclarations: tools }]; cfg.toolConfig = { functionCallingConfig: { mode: toolMode } }; }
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
    }, { retryQuota: this.cfg.retryQuota !== false });
  }
  async listModels() {
    const ai = await this.client();
    const names = [];
    const pager = await ai.models.list({ config: { pageSize: 100 } });
    for await (const m of pager) names.push(String(m.name).replace(/^models\//, ''));
    return names;
  }
}

const mask = (k) => `…${String(k).slice(-4)}`;

/**
 * One pool of API keys per AI feature (buyer chat, seller copilot, listing drafts, customer support), so one
 * feature running out of quota does not take the others down. Inside a pool, a key that returns 429 / auth /
 * billing errors is cooled down and the next key is tried immediately (no backoff wait on quota errors).
 */
export class KeyPoolProvider {
  constructor({ feature, keys, model, base = config.ai }) {
    this.feature = feature; this.name = `gemini:${feature}`; this._model = model || base.model;
    this.slots = [...new Set(keys)].map((key) => ({ key, cooldownUntil: 0, lastError: null, calls: 0, failures: 0, p: new GeminiProvider({ ...base, apiKey: key, model: this._model, retryQuota: keys.length <= 1 }) }));
    this.next = 0;
  }
  get model() { return this._model; }
  get configured() { return this.slots.length > 0; }
  status() {
    const now = Date.now();
    return { feature: this.feature, model: this._model, keys: this.slots.map((s) => ({ key: mask(s.key), available: s.cooldownUntil <= now, coolingForSec: Math.max(0, Math.round((s.cooldownUntil - now) / 1000)), calls: s.calls, failures: s.failures, lastError: s.lastError })) };
  }
  async generate(req) {
    if (!this.configured) throw new AiError('AI_NOT_CONFIGURED', 'Chưa cấu hình GEMINI_API_KEY trên máy chủ nên trợ lý AI chưa hoạt động.', { httpStatus: 503, stage: 'config' });
    const now = Date.now();
    const n = this.slots.length;
    const order = Array.from({ length: n }, (_, i) => this.slots[(this.next + i) % n]);
    const ready = order.filter((s) => s.cooldownUntil <= now);
    const tryList = ready.length ? ready : [order.sort((a, b) => a.cooldownUntil - b.cooldownUntil)[0]]; // all cooling: try the one that frees up first
    this.next = (this.next + 1) % n; // spread load round-robin
    let lastErr;
    for (const s of tryList) {
      s.calls++;
      try { return await s.p.generate(req); } catch (raw) {
        const e = mapGeminiError(raw);
        lastErr = e; s.failures++; s.lastError = e.code;
        const cool = e.code === 'QUOTA_EXCEEDED' ? (e.permanent ? 60 * 60000 : Math.max(e.retryAfterMs || 0, 60000))
          : ['AI_AUTH_ERROR', 'AI_BILLING_REQUIRED', 'AI_MODEL_NOT_FOUND', 'AI_REGION_UNSUPPORTED'].includes(e.code) ? 30 * 60000 : 0;
        if (!cool) throw e; // timeouts / malformed output etc. are not key problems
        s.cooldownUntil = Date.now() + cool;
        logger.warn('AI key cooled down, switching key', { feature: this.feature, key: mask(s.key), code: e.code, coolSec: Math.round(cool / 1000) });
      }
    }
    throw lastErr;
  }
}

export const AI_FEATURES = ['buyer', 'seller', 'listing', 'support', 'admin'];
const pools = new Map();
let override = null;
/** Provider for one AI feature ('buyer' | 'seller' | 'listing' | 'support' | 'admin'). */
export function getProvider(feature = 'buyer') {
  if (override) return override;
  if (!pools.has(feature)) {
    const pc = config.ai.pools?.[feature] || { keys: [], model: '' };
    const keys = [...pc.keys, ...(config.ai.poolFallbackToDefault || !pc.keys.length ? config.ai.defaultKeys : [])];
    pools.set(feature, new KeyPoolProvider({ feature, keys, model: pc.model }));
  }
  return pools.get(feature);
}
export const aiPoolStatus = () => AI_FEATURES.map((f) => getProvider(f)).filter((p) => p instanceof KeyPoolProvider).map((p) => p.status());
/** Tests (and alternative providers) can inject a provider with the same `generate()` contract (applies to every feature). */
export const setProvider = (p) => { override = p; };
