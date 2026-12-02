import crypto from 'node:crypto';
import { z } from 'zod';
import { config } from '../config.js';
import { logger } from '../utils/logger.js';
import { stripDiacritics } from '../utils/text.js';
import { AiConversation, AiMessage, AiRun, AiToolExecution } from '../models/index.js';
import { getProvider, AiError } from './provider.js';
import { AGENTS, ORCHESTRATOR_SYSTEM, ORCHESTRATOR_SCHEMA, INTENT_TO_AGENT, PROMPT_VERSION } from './agents.js';
import { toolDeclarations, executeTool } from './tools.js';
import { supportFallback } from './support-fallback.js';

const SUPPORT_FALLBACK_CODES = new Set(['AI_NOT_CONFIGURED', 'QUOTA_EXCEEDED', 'AI_TIMEOUT', 'UPSTREAM_ERROR']);

const routeSchema = z.object({
  intent: z.enum(['SHOPPING', 'FRAUD_CHECK', 'BUDGET', 'CHECKOUT', 'BEST_DEAL', 'RETURNS', 'PRODUCT_QA', 'GENERAL']),
  agents: z.array(z.enum(['shopping', 'fraud', 'finance', 'checkout', 'deals', 'returns', 'support'])).max(6).default([]),
  needs_clarification: z.boolean().default(false),
  clarifying_question: z.string().nullable().optional(),
  plan: z.array(z.string()).max(6).default([]),
});

/** Routing-only keyword fallback used when the model returns malformed routing JSON (NOT an answer generator). */
export function heuristicRoute(message, { hasImage = false } = {}) {
  const t = stripDiacritics(message).toLowerCase();
  let intent = hasImage ? 'BEST_DEAL' : 'SHOPPING';
  if (/tra hang|hoan tien|hoan tra|doi tra|refund|giao sai|bi loi|hu hong|khong dung mo ta|trang thai (yeu cau )?tra/.test(t)) intent = 'RETURNS';
  else if (/re nhat|gia tot nhat|o dau (ban )?(re|tot)|noi nao (ban )?re|uy tin nhat|mua o dau|cua hang nao/.test(t) && !/tra hang/.test(t)) intent = 'BEST_DEAL';
  else if (/cach (dung|su dung|lap|sac|ket noi|bao quan|ve sinh)|huong dan|su dung (the nao|nhu the nao|ra sao)|dung (the nao|nhu the nao|ra sao)|bao hanh|con hang khong|tuong thich|don (cua toi|hang cua toi) (dau|o dau|den dau)|khi nao (giao|nhan)|gap (nhan vien|nguoi|shop)/.test(t)) intent = 'PRODUCT_QA';
  else if (/thanh toan|dat hang|dat don|gio hang|checkout|them vao gio|trang thai don|don hang/.test(t)) intent = 'CHECKOUT';
  else if (/ngan sach|budget|khong vuot|(toi|minh|em) co \d+\s*(tr|trieu|k|nghin)/.test(t)) intent = 'BUDGET';
  else if (/dang tin|uy tin|lua dao|rui ro|re bat thuong|gia thap hon|shop (nay|moi)|danh gia.*(lap|bat thuong|gia)|kiem tra shop/.test(t)) intent = 'FRAUD_CHECK';
  return { intent, agents: [INTENT_TO_AGENT[intent]], needs_clarification: false, clarifying_question: null, plan: [] };
}

const sum = (a, b) => (a == null && b == null ? null : (a || 0) + (b || 0));

async function logRun(rec) {
  try { await AiRun.create(rec); } catch (e) { logger.error('AiRun log failed', { err: e.message }); }
}

function newUsage() { return { inputTokens: null, outputTokens: null, modelCalls: 0, toolCalls: 0 }; }
function addUsage(u, usage) { u.modelCalls += 1; u.inputTokens = sum(u.inputTokens, usage?.inputTokens); u.outputTokens = sum(u.outputTokens, usage?.outputTokens); }

const imagePart = (image) => (image ? [{ inlineData: { mimeType: image.mimeType, data: image.data } }] : []);
const IMAGE_NOTE = '\n[Người dùng đính kèm 1 ảnh: ảnh chụp màn hình sản phẩm, hoặc ảnh chụp hàng đã nhận nếu đang yêu cầu trả hàng]';

export async function orchestrate({ message, history, pageContextText, ctx, image, provider = getProvider() }) {
  const usage = newUsage(); const startedAt = new Date(); let route; let err;
  try {
    const contents = [...history, { role: 'user', parts: [{ text: `${message}${pageContextText}${image ? IMAGE_NOTE : ''}` }, ...imagePart(image)] }];
    const res = await provider.generate({ system: ORCHESTRATOR_SYSTEM, contents, json: ORCHESTRATOR_SCHEMA, maxOutputTokens: 300 });
    addUsage(usage, res.usage);
    try { route = routeSchema.parse(JSON.parse(res.text)); } catch { route = null; logger.warn('Malformed orchestrator output; using routing heuristic'); route = { ...heuristicRoute(message, { hasImage: Boolean(image) }), fallback: true }; }
  } catch (e) { err = e; }
  await logRun({ requestId: ctx.requestId, conversationId: ctx.conversationId, agentName: 'orchestrator', provider: provider.name, model: provider.model, startedAt, finishedAt: new Date(), latencyMs: Date.now() - startedAt, inputTokens: usage.inputTokens, outputTokens: usage.outputTokens, modelCalls: usage.modelCalls, status: err ? 'ERROR' : 'OK', errorCode: err?.code, failureStage: err ? 'orchestrator' : undefined });
  if (err) { err.stage = 'orchestrator'; throw err; }
  // normalise: valid agents only, capped, never "all agents"
  let agents = [...new Set(route.agents)].filter((a) => AGENTS[a]);
  if (!agents.length) agents = [INTENT_TO_AGENT[route.intent]];
  agents = agents.slice(0, config.ai.maxAgentsPerTurn);
  return { ...route, agents, usage };
}

const CODE_RE = /\b(?:LST|SLR|REV|EVT|FC)-\d{3,5}\b/g;
/** Strip evidence codes the model mentions that never appeared in tool output (hallucination guard). */
export function guardCodes(text, seenBlob) {
  const bad = new Set();
  const out = text.replace(CODE_RE, (m) => { if (seenBlob.includes(m)) return m; bad.add(m); return '[mã không xác minh]'; });
  return { text: out, removed: [...bad] };
}

export async function runAgent({ agentKey, userText, history, ctx, handoff, image, provider = getProvider() }) {
  const agent = AGENTS[agentKey];
  const decls = toolDeclarations(agent.tools);
  const usage = newUsage(); const startedAt = new Date();
  const seen = [];
  const contents = [...history, { role: 'user', parts: [{ text: (handoff ? `${userText}\n\n[Kết quả từ chuyên gia trước (đã kiểm chứng bằng công cụ), hãy tích hợp vào câu trả lời cuối]\n${handoff}` : userText) + (image ? IMAGE_NOTE : '') }, ...imagePart(image)] }];
  let text = ''; let err; let failureStage = 'model_call';
  try {
    const maxRounds = agent.maxToolRounds ?? config.ai.maxToolRounds;
    for (let round = 0; round <= maxRounds; round++) {
      const last = round === maxRounds;
      // Final round: keep the declarations (history contains functionCall parts) but forbid calls (mode NONE),
      // and tell the model to answer now — dropping tools entirely makes Gemini keep emitting calls.
      if (last && round > 0) contents.at(-1).parts.push({ text: '[Đã hết lượt tra cứu. Hãy trả lời người dùng NGAY bằng văn bản dựa trên dữ liệu đã có; nếu thiếu dữ liệu thì nói rõ và gợi ý họ cung cấp thêm.]' });
      const res = await provider.generate({ system: agent.system, contents, tools: decls, toolMode: last ? 'NONE' : 'AUTO', maxOutputTokens: agent.maxOutputTokens ?? config.ai.maxOutputTokens });
      addUsage(usage, res.usage);
      const calls = (res.functionCalls || []).slice(0, 4);
      if (!calls.length) { text = (res.text || '').trim(); if (!text) throw new AiError('MALFORMED_OUTPUT', 'Trợ lý AI trả về câu trả lời rỗng. Vui lòng thử lại.', { httpStatus: 502, retryable: true, stage: 'final_answer' }); break; }
      if (last) throw new AiError('MALFORMED_OUTPUT', 'Trợ lý AI không đưa ra câu trả lời sau số vòng gọi công cụ cho phép.', { httpStatus: 502, retryable: true, stage: 'tool_loop' });
      contents.push(res.modelContent);
      const responses = [];
      for (const call of calls) {
        failureStage = 'tool_execution';
        const r = await executeTool(call.name, call.args, ctx, agent.tools);
        usage.toolCalls += 1;
        ctx.trace?.push({ tool: call.name, ok: r.ok, ms: r.ms, errorCode: r.ok ? undefined : r.error.code });
        if (r.internal) logger.error('Tool crashed', { tool: call.name, err: r.internal.message });
        const payload = r.ok ? r.result : { error: r.error };
        seen.push(JSON.stringify(payload));
        AiToolExecution.create({ requestId: ctx.requestId, agentName: agentKey, toolName: call.name, args: call.args, ok: r.ok, errorCode: r.ok ? undefined : r.error.code, durationMs: r.ms, resultSummary: JSON.stringify(payload).slice(0, 300) }).catch(() => {});
        responses.push({ functionResponse: { name: call.name, response: r.ok ? { result: payload } : payload } });
      }
      failureStage = 'model_call';
      contents.push({ role: 'user', parts: responses });
    }
  } catch (e) { err = e instanceof AiError ? e : new AiError('AI_INTERNAL_ERROR', 'Có lỗi nội bộ khi chạy trợ lý AI.', { cause: e, stage: failureStage }); logger.error('Agent run failed', { agent: agentKey, code: err.code, msg: err.message }); }
  await logRun({ requestId: ctx.requestId, conversationId: ctx.conversationId, agentName: agentKey, provider: provider.name, model: provider.model, startedAt, finishedAt: new Date(), latencyMs: Date.now() - startedAt, inputTokens: usage.inputTokens, outputTokens: usage.outputTokens, modelCalls: usage.modelCalls, toolCallsCount: usage.toolCalls, status: err ? 'ERROR' : 'OK', errorCode: err?.code, failureStage: err ? err.stage || failureStage : undefined });
  if (err) throw err;
  const blob = seen.join(' ') + JSON.stringify(ctx.cards);
  const guarded = guardCodes(text, blob);
  if (guarded.removed.length) logger.warn('Removed unverified evidence codes from answer', { removed: guarded.removed });
  return { text: guarded.text, usage };
}

function toContents(msgs) {
  const out = [];
  for (const m of msgs) {
    const role = m.role === 'assistant' ? 'model' : 'user';
    const text = (m.content || '').slice(0, m.role === 'assistant' ? 700 : 500);
    if (!text) continue;
    if (out.length && out[out.length - 1].role === role) out[out.length - 1].parts[0].text += `\n${text}`;
    else out.push({ role, parts: [{ text }] });
  }
  while (out.length && out[0].role !== 'user') out.shift();
  return out;
}

function pageContextText(pc = {}) {
  const bits = [];
  if (pc.productId) bits.push(`sản phẩm product_id=${pc.productId}`);
  if (pc.listingId) bits.push(`niêm yết listing_id=${pc.listingId}`);
  if (pc.sellerId) bits.push(`người bán seller_id=${pc.sellerId}`);
  if (pc.reportId) bits.push(`báo cáo rủi ro report_id=${pc.reportId}`);
  if (pc.orderId) bits.push(`đơn hàng order_id=${pc.orderId}`);
  return bits.length ? `\n[Ngữ cảnh trang người dùng đang xem: ${bits.join(', ')}]` : '';
}

const dedupeCards = (cards) => { const seen = new Set(); return cards.filter((c) => { const k = JSON.stringify(c).slice(0, 400); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 4); };

export async function runChat({ message, userId, role, conversationId, pageContext, image, provider = getProvider() }) {
  if (provider.configured === false) throw new AiError('AI_NOT_CONFIGURED', 'Chưa cấu hình GEMINI_API_KEY trên máy chủ nên trợ lý AI chưa hoạt động.', { httpStatus: 503, stage: 'config' });
  const requestId = crypto.randomUUID();
  let conv = conversationId ? await AiConversation.findById(conversationId) : null;
  if (conv && conv.userId && String(conv.userId) !== String(userId)) conv = null;
  if (!conv) conv = await AiConversation.create({ userId: userId || undefined, title: message.slice(0, 60) });
  const prior = await AiMessage.find({ conversationId: conv._id, error: { $exists: false } }).sort({ createdAt: 1 }).lean();
  const keep = config.ai.turnsToKeep * 2;
  const recent = prior.slice(-keep);
  const older = prior.slice(0, -keep).filter((m) => m.role === 'user').slice(-5).map((m) => m.content.slice(0, 80));
  await AiMessage.create({ conversationId: conv._id, role: 'user', content: image ? `${message} [kèm ảnh chụp màn hình]` : message }); // the image is not stored with the chat; only a return-request photo is kept, as the buyer's evidence
  const ctx = { userId, role, requestId, conversationId: conv._id, cards: [], pageContext, userMessage: message, image };
  const hist = toContents(recent);
  const pcText = pageContextText(pageContext);
  const olderNote = older.length ? `[Chủ đề đã trao đổi trước đó: ${older.join(' | ')}]\n` : '';
  const total = newUsage(); let route; const agentsRun = [];
  try {
    route = await orchestrate({ message: olderNote + message, history: hist, pageContextText: pcText, ctx, image, provider });
    total.inputTokens = sum(total.inputTokens, route.usage.inputTokens); total.outputTokens = sum(total.outputTokens, route.usage.outputTokens); total.modelCalls += route.usage.modelCalls;
    let answer = '';
    if (route.needs_clarification && route.clarifying_question) answer = route.clarifying_question;
    else {
      let handoff;
      for (const key of route.agents) {
        const r = await runAgent({ agentKey: key, userText: olderNote + message + pcText, history: hist, ctx, handoff, image: handoff ? undefined : image, provider: key === 'support' ? getProvider('support') : provider }); // support agent has its own key pool
        agentsRun.push(key); handoff = r.text; answer = r.text;
        total.inputTokens = sum(total.inputTokens, r.usage.inputTokens); total.outputTokens = sum(total.outputTokens, r.usage.outputTokens); total.modelCalls += r.usage.modelCalls; total.toolCalls += r.usage.toolCalls;
      }
    }
    const cards = dedupeCards(ctx.cards);
    const saved = await AiMessage.create({ conversationId: conv._id, role: 'assistant', content: answer, agents: agentsRun, intent: route.intent, cards });
    return { requestId, conversationId: String(conv._id), message: { id: String(saved._id), role: 'assistant', content: answer, agents: agentsRun, intent: route.intent, plan: route.plan, cards }, usage: total, promptVersion: PROMPT_VERSION };
  } catch (e) {
    const err = e instanceof AiError ? e : new AiError('AI_INTERNAL_ERROR', 'Có lỗi nội bộ khi xử lý yêu cầu AI.', { cause: e });
    // product questions on a product page can still be answered from real data when the model is unavailable
    if (SUPPORT_FALLBACK_CODES.has(err.code) && (pageContext?.productId || pageContext?.listingId) && heuristicRoute(message).intent === 'PRODUCT_QA') {
      try {
        ctx.cards = [];
        const text = await supportFallback(message, ctx);
        if (text) {
          const saved = await AiMessage.create({ conversationId: conv._id, role: 'assistant', content: text, agents: ['support'], intent: 'PRODUCT_QA', cards: ctx.cards });
          return { requestId, conversationId: String(conv._id), message: { id: String(saved._id), role: 'assistant', content: text, agents: ['support'], intent: 'PRODUCT_QA', plan: [], cards: ctx.cards, mode: 'rules', fallbackReason: err.code }, usage: total, promptVersion: PROMPT_VERSION };
        }
      } catch (fe) { logger.warn('Support fallback failed', { err: fe.message }); }
    }
    await AiMessage.create({ conversationId: conv._id, role: 'assistant', content: err.message, error: { code: err.code, retryable: err.retryable } }).catch(() => {});
    err.conversationId = String(conv._id); err.requestId = requestId;
    throw err;
  }
}
