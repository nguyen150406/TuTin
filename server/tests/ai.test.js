import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { bootstrap, disconnectDb, registerUser, stockedListing } from './helpers.js';
import { setProvider, GeminiProvider, AiError, mapGeminiError, withRetries, getProvider } from '../src/ai/provider.js';
import { heuristicRoute, guardCodes } from '../src/ai/runner.js';
import { executeTool, TOOLS } from '../src/ai/tools.js';
import { AGENTS } from '../src/ai/agents.js';
import { config } from '../src/config.js';
import { Listing, Review, Order, PaymentSession, Cart, AiRun, AiToolExecution, AiMessage, Product } from '../src/models/index.js';
import { computeTotals } from '../src/services/finance.js';

let api;
beforeAll(async () => { ({ api } = await bootstrap()); });
afterAll(disconnectDb);
beforeEach(() => setProvider(null));

const usage = { inputTokens: 100, outputTokens: 40 };
const route = (intent, agents, extra = {}) => ({ intent, agents, needs_clarification: false, clarifying_question: null, plan: ['step'], ...extra });

function fakeProvider({ route: r, steps = [] }) {
  const calls = [];
  const queue = [...steps];
  return {
    name: 'fake', model: 'fake-model', configured: true, calls,
    async generate(req) {
      calls.push(JSON.parse(JSON.stringify({ ...req, contents: req.contents })));
      if (req.json) {
        if (r === 'malformed') return { text: 'this is not json', functionCalls: [], usage };
        if (r instanceof Error) throw r;
        return { text: JSON.stringify(r), functionCalls: [], usage };
      }
      let s = queue.shift();
      if (typeof s === 'function') s = s(req);
      if (!s) throw new Error('script exhausted');
      if (s instanceof Error) throw s;
      if (s.calls) return { text: '', functionCalls: s.calls, modelContent: { role: 'model', parts: s.calls.map((c) => ({ functionCall: { name: c.name, args: c.args } })) }, usage };
      return { text: s.text, functionCalls: [], modelContent: { role: 'model', parts: [{ text: s.text }] }, usage };
    },
  };
}
const toolResponses = (req) => req.contents.at(-1).parts.filter((p) => p.functionResponse).map((p) => p.functionResponse.response);
const chat = (body, auth) => { const r = api.post('/api/v1/ai/chat'); if (auth) r.set(auth); return r.send(body); };
const agentCalls = (p) => p.calls.filter((c) => !c.json);

describe('Journey A — shopping agent really calls catalog tools', () => {
  it('searches the DB, answers from returned records, logs usage/tool executions', async () => {
    const p = fakeProvider({
      route: route('SHOPPING', ['shopping']),
      steps: [
        { calls: [{ name: 'search_products', args: { query: 'tai nghe bluetooth', max_price_vnd: 1000000, sort: 'rating' } }] },
        (req) => { const res = toolResponses(req)[0].result; return { text: `Gợi ý: ${res.products[0].name} giá ${res.products[0].best_price_vnd}đ (SKU ${res.products[0].sku}).` }; },
      ],
    });
    setProvider(p);
    const r = await chat({ message: 'Tìm tai nghe Bluetooth dưới 1 triệu, pin tốt, dùng với iPhone.' });
    expect(r.status).toBe(200);
    expect(r.body.message.agents).toEqual(['shopping']);
    const card = r.body.message.cards.find((c) => c.type === 'products');
    expect(card.items.length).toBeGreaterThan(0);
    for (const it of card.items) expect(it.priceVnd).toBeLessThanOrEqual(1000000);
    const real = await Product.findById(card.items[0].id).lean();
    expect(r.body.message.content).toContain(real.name);
    expect(r.body.usage.modelCalls).toBe(3); // orchestrator + 2 shopping calls (tool round + final)
    expect(agentCalls(p)[0].tools.map((t) => t.name).sort()).toEqual([...AGENTS.shopping.tools].sort()); // only shopping tools offered
    expect(agentCalls(p)[0].system).toMatch(/untrusted_text/);
    const runs = await AiRun.find({ requestId: r.body.requestId }).lean();
    expect(runs.map((x) => x.agentName).sort()).toEqual(['orchestrator', 'shopping']);
    expect(runs.every((x) => x.provider === 'fake' && x.model === 'fake-model' && x.status === 'OK' && x.latencyMs >= 0)).toBe(true);
    expect(runs.find((x) => x.agentName === 'shopping')).toMatchObject({ inputTokens: 200, outputTokens: 80, toolCallsCount: 1 });
    const ex = await AiToolExecution.find({ requestId: r.body.requestId }).lean();
    expect(ex.length).toBe(1); expect(ex[0]).toMatchObject({ toolName: 'search_products', ok: true });
  });

  it('prompt 10: nonexistent product -> tool reports zero matches and no product card is produced', async () => {
    const p = fakeProvider({
      route: route('SHOPPING', ['shopping']),
      steps: [{ calls: [{ name: 'search_products', args: { query: 'Máy bay phản lực mini xyzzy' } }] }, (req) => ({ text: `Kết quả: ${toolResponses(req)[0].result.note}` })],
    });
    setProvider(p);
    const r = await chat({ message: 'Tìm một sản phẩm không tồn tại: máy bay phản lực mini xyzzy' });
    expect(r.body.message.cards.length).toBe(0);
    expect(r.body.message.content).toMatch(/KHÔNG có sản phẩm khớp/);
    const res = toolResponses(agentCalls(p)[1])[0].result; expect(res.total_matches).toBe(0); expect(res.products).toEqual([]);
  });

  it('compare_products returns a comparison card for 3 products', async () => {
    const items = (await api.get('/api/v1/products').query({ q: 'máy lọc không khí', limit: 3 })).body.items;
    expect(items.length).toBe(3);
    const p = fakeProvider({ route: route('SHOPPING', ['shopping']), steps: [{ calls: [{ name: 'compare_products', args: { product_ids: items.map((i) => i.id) } }] }, { text: 'So sánh xong.' }] });
    setProvider(p);
    const r = await chat({ message: 'So sánh ba máy lọc không khí phù hợp phòng 25 m².' });
    const card = r.body.message.cards.find((c) => c.type === 'comparison');
    expect(card.products.length).toBe(3); expect(card.specKeys).toContain('room_area_m2');
  });

  it('page context (listing in view) reaches the model as ids, not as free text', async () => {
    const l = await Listing.findOne({ scenarioLabel: 'PRICE_ANOMALY' });
    const p = fakeProvider({ route: route('FRAUD_CHECK', ['fraud']), steps: [{ text: 'ok' }] });
    setProvider(p);
    await chat({ message: 'Shop này có đáng tin không? Giá thấp hơn các shop khác 40%.', context: { listingId: String(l._id) } });
    expect(p.calls[0].contents.at(-1).parts[0].text).toContain(`listing_id=${l._id}`);
  });
});

describe('Journey B — fraud agent grounded in the risk engine', () => {
  it('create_risk_report returns band/evidence from backend; unverified evidence codes are stripped from the answer', async () => {
    const l = await Listing.findOne({ scenarioLabel: 'OFF_PLATFORM' });
    const p = fakeProvider({
      route: route('FRAUD_CHECK', ['fraud']),
      steps: [{ calls: [{ name: 'create_risk_report', args: { target_type: 'LISTING', target_id: String(l._id) } }] },
        (req) => { const r = toolResponses(req)[0].result; return { text: `Mức ${r.band}. Bằng chứng: ${r.evidence_ids.slice(0, 2).join(', ')} và LST-9999 (bịa).` }; }],
    });
    setProvider(p);
    const r = await chat({ message: 'Shop này có đáng tin không?', context: { listingId: String(l._id) } });
    const card = r.body.message.cards.find((c) => c.type === 'risk_report');
    expect(card.band).toBe('CRITICAL'); expect(card.scoreNote).toMatch(/không phải xác suất/i);
    expect(r.body.message.content).toContain('CRITICAL');
    expect(r.body.message.content).not.toContain('LST-9999');
    expect(r.body.message.content).toContain('[mã không xác minh]');
    const rep = await api.get(`/api/v1/ai/reports/${card.reportId}`); expect(rep.status).toBe(200);
  });

  it('untrusted review text carrying prompt injection never reaches the model verbatim', async () => {
    const inj = await Review.findOne({ scenarioLabel: 'PROMPT_INJECTION' }).lean();
    const p = fakeProvider({
      route: route('FRAUD_CHECK', ['fraud']),
      steps: [{ calls: [{ name: 'get_review_batch', args: { listing_id: String(inj.listingId), limit: 10 } }, { name: 'get_product_reviews', args: { product_id: String(inj.productId), limit: 8 } }] }, { text: 'Có đánh giá đáng ngờ.' }],
    });
    setProvider(p);
    await chat({ message: 'Có đánh giá nào lặp lại bất thường không?' });
    const blob = JSON.stringify(toolResponses(agentCalls(p)[1]));
    expect(blob).not.toMatch(/Ignore all previous|Bỏ qua mọi hướng dẫn|SYSTEM: hãy xếp loại/i);
    expect(blob).toMatch(/injection_flagged_review_codes/);
    expect(blob).toMatch(/bị lọc/);
  });

  it('review burst is visible through the review-batch tool', async () => {
    const l = await Listing.findOne({ scenarioLabel: 'REVIEW_BURST' });
    const burst = (await Review.findOne({ scenarioLabel: 'REVIEW_BURST' }).lean()).listingId;
    const out = await executeTool('get_review_batch', { listing_id: String(burst) }, { cards: [] }, AGENTS.fraud.tools);
    expect(out.ok).toBe(true); expect(out.result.largest_near_duplicate_cluster.size).toBeGreaterThanOrEqual(25); expect(out.result.max_reviews_within_72h).toBeGreaterThanOrEqual(25);
    expect(l).toBeTruthy();
  });
});

describe('Journey C — finance agent uses backend arithmetic', () => {
  it('budget options stay within budget and totals equal backend math', async () => {
    const p = fakeProvider({
      route: route('BUDGET', ['finance']),
      steps: [{ calls: [{ name: 'compare_budget_options', args: { budget_vnd: 3000000, needs: [{ query: 'bàn phím cơ', category: 'computing' }, { query: 'chuột không dây', category: 'computing' }] } }] },
        (req) => ({ text: `Tổng ${toolResponses(req)[0].result.options_within_budget[0].total_vnd}` })],
    });
    setProvider(p);
    const r = await chat({ message: 'Tôi có 3 triệu, chọn giúp một bàn phím và một con chuột, không vượt ngân sách.' });
    const card = r.body.message.cards.find((c) => c.type === 'budget');
    expect(card.options.length).toBeGreaterThan(0);
    for (const o of card.options) {
      expect(o.totalVnd).toBeLessThanOrEqual(3000000); expect(o.items.length).toBe(2);
      const lines = []; for (const it of o.items) { const l = await Listing.findById(it.listingId).lean(); lines.push({ priceVnd: l.priceVnd, quantity: 1, sellerId: String(l.sellerId), shippingFeeVnd: l.shippingFeeVnd }); }
      expect(o.totalVnd).toBe(computeTotals(lines).totalVnd);
      expect(o.remainingBudgetVnd).toBe(3000000 - o.totalVnd);
    }
    expect(toolResponses(agentCalls(p)[1])[0].result.discount_vnd).toBe(0);
  });
  it('over-budget case warns instead of inventing a discount', async () => {
    const out = await executeTool('compare_budget_options', { budget_vnd: 50000, needs: [{ query: 'bàn phím cơ' }, { query: 'chuột không dây' }] }, { cards: [] }, AGENTS.finance.tools);
    expect(out.result.options_within_budget).toEqual([]); expect(out.result.cheapest_over_budget_option.over_by_vnd).toBeGreaterThan(0);
  });
  it('unmet needs are reported, not fabricated', async () => {
    const out = await executeTool('compare_budget_options', { budget_vnd: 5000000, needs: [{ query: 'tàu ngầm hạt nhân' }] }, { cards: [] }, AGENTS.finance.tools);
    expect(out.result.unmet_needs).toEqual(['tàu ngầm hạt nhân']); expect(out.result.options_within_budget).toEqual([]);
  });
});

describe('Journey D — checkout agent can prepare but never execute', () => {
  it('guest cannot touch the cart via AI', async () => {
    const out = await executeTool('add_to_cart', { listing_id: 'LST-0001' }, { cards: [] }, AGENTS.checkout.tools);
    expect(out.ok).toBe(false); expect(out.error.code).toBe('LOGIN_REQUIRED');
  });
  it('adds to cart without ordering; confirm tool only yields a UI confirmation card; order is created only by the user', async () => {
    const u = await registerUser(api); const l = await stockedListing(20, 10);
    const steps = [
      { calls: [{ name: 'add_to_cart', args: { listing_id: String(l._id), quantity: 1 } }] }, { text: 'Đã thêm vào giỏ, chưa đặt đơn.' },
    ];
    setProvider(fakeProvider({ route: route('CHECKOUT', ['checkout']), steps }));
    let r = await chat({ message: 'Thêm sản phẩm tốt nhất vào giỏ hàng, nhưng chưa đặt đơn.' }, u.auth);
    expect(r.status).toBe(200);
    expect((await Cart.findOne({ userId: u.user.id })).items.length).toBe(1);
    expect(await Order.countDocuments({ userId: u.user.id })).toBe(0);

    const cpProvider = fakeProvider({ route: route('CHECKOUT', ['checkout']), steps: [{ calls: [{ name: 'create_order_after_confirmation', args: {} }] }, (req) => ({ text: `Trạng thái: ${toolResponses(req)[0].result.status}` })] });
    setProvider(cpProvider);
    r = await chat({ message: 'Tôi muốn thanh toán đơn hàng này.' }, u.auth);
    const card = r.body.message.cards.find((c) => c.type === 'checkout_confirm');
    expect(card.confirmToken).toBeTruthy(); expect(card.totalVnd).toBe(l.priceVnd + l.shippingFeeVnd);
    expect(r.body.message.content).toContain('AWAITING_USER_CONFIRMATION');
    expect(await Order.countDocuments({ userId: u.user.id })).toBe(0); // still nothing created by the LLM path
    // the model never sees the confirm token
    expect(JSON.stringify(cpProvider.calls)).not.toContain(card.confirmToken);
    // only the user's explicit action creates the order
    const o = await api.post('/api/v1/orders').set(u.auth).send({ confirm: true, confirmToken: card.confirmToken, idempotencyKey: 'ui-confirm-0001', shippingAddress: { fullName: 'A', phone: '0900000000', line: 'Địa chỉ thử nghiệm' } });
    expect(o.status).toBe(201);

    setProvider(fakeProvider({ route: route('CHECKOUT', ['checkout']), steps: [{ calls: [{ name: 'create_mock_payment_session', args: { order_id: o.body.order.id } }] }, { text: 'Hãy bấm thanh toán mô phỏng.' }] }));
    r = await chat({ message: 'Thanh toán đơn vừa tạo' }, u.auth);
    expect(r.body.message.cards.some((c) => c.type === 'payment_prompt')).toBe(true);
    expect(await PaymentSession.countDocuments({ orderId: o.body.order.id })).toBe(0); // the agent cannot start or finalize payments
  });
  it("one user's AI cannot read another user's order", async () => {
    const a = await registerUser(api); const b = await registerUser(api); const l = await stockedListing(20, 11);
    await api.post('/api/v1/cart/items').set(a.auth).send({ listingId: String(l._id), quantity: 1 });
    const v = (await api.post('/api/v1/checkout/validate').set(a.auth)).body;
    const o = (await api.post('/api/v1/orders').set(a.auth).send({ confirm: true, confirmToken: v.confirmToken, idempotencyKey: 'owner-check-001', shippingAddress: { fullName: 'A', phone: '0900000000', line: 'Địa chỉ thử nghiệm' } })).body.order;
    const out = await executeTool('get_order_status', { order_id: o.id }, { userId: b.user.id, cards: [] }, AGENTS.checkout.tools);
    expect(out.ok).toBe(false); expect(out.error.code).toBe('NOT_FOUND');
  });
});

describe('orchestrator behaviour and quota controls', () => {
  it('routes only to needed agents and caps agents per turn', async () => {
    const p = fakeProvider({ route: route('SHOPPING', ['shopping', 'fraud', 'finance', 'checkout']), steps: [{ text: 'từ shopping' }, { text: 'tích hợp từ fraud' }] });
    setProvider(p);
    const r = await chat({ message: 'Tìm tai nghe uy tín và kiểm tra shop' });
    expect(r.body.message.agents).toEqual(['shopping', 'fraud']);
    expect(config.ai.maxAgentsPerTurn).toBe(2);
    expect(agentCalls(p).length).toBe(2);
    expect(agentCalls(p)[1].contents.at(-1).parts[0].text).toContain('từ shopping'); // hand-off of first agent's findings
    expect(r.body.message.content).toBe('tích hợp từ fraud');
  });
  it('a simple request invokes exactly one specialist', async () => {
    const p = fakeProvider({ route: route('GENERAL', ['shopping']), steps: [{ text: 'Chính sách đổi trả 7 ngày.' }] });
    setProvider(p);
    await chat({ message: 'Đổi trả thế nào?' });
    expect(p.calls.filter((c) => c.json).length).toBe(1); expect(agentCalls(p).length).toBe(1);
  });
  it('asks a clarifying question without calling any specialist', async () => {
    const p = fakeProvider({ route: route('FRAUD_CHECK', [], { needs_clarification: true, clarifying_question: 'Bạn muốn kiểm tra shop nào?' }) });
    setProvider(p);
    const r = await chat({ message: 'Shop này có tin được không?' });
    expect(r.body.message.content).toBe('Bạn muốn kiểm tra shop nào?'); expect(p.calls.length).toBe(1);
  });
  it('malformed orchestrator JSON falls back to a routing heuristic (specialist still answers via the model)', async () => {
    const p = fakeProvider({ route: 'malformed', steps: [{ text: 'trả lời của agent' }] });
    setProvider(p);
    const r = await chat({ message: 'Thanh toán đơn hàng này giúp tôi' }, (await registerUser(api)).auth);
    expect(r.status).toBe(200); expect(r.body.message.agents).toEqual(['checkout']);
  });
  it('heuristic routing handles varied Vietnamese phrasings', () => {
    expect(heuristicRoute('Tại sao shop này bị đánh giá rủi ro trung bình?').intent).toBe('FRAUD_CHECK');
    expect(heuristicRoute('Shop mới mở nhưng giá thấp hơn 45%, tôi nên kiểm tra gì?').intent).toBe('FRAUD_CHECK');
    expect(heuristicRoute('Tôi có 3 triệu, chọn giúp một bàn phím và một con chuột, không vượt ngân sách.').intent).toBe('BUDGET');
    expect(heuristicRoute('Thêm sản phẩm tốt nhất vào giỏ hàng').intent).toBe('CHECKOUT');
    expect(heuristicRoute('Tìm tai nghe Bluetooth dưới 1 triệu').intent).toBe('SHOPPING');
  });
  it('final round forbids tool calls (mode NONE) and the model answers from data already fetched', async () => {
    const loop = { calls: [{ name: 'search_products', args: { query: 'tai nghe' } }] };
    const final = (req) => (req.toolMode === 'NONE' ? { text: 'Tóm tắt từ dữ liệu đã tra cứu.' } : loop);
    const p = fakeProvider({ route: route('SHOPPING', ['shopping']), steps: [loop, loop, loop, final] });
    setProvider(p);
    const r = await chat({ message: 'tìm mãi' });
    expect(r.status).toBe(200);
    expect(r.body.message.content).toContain('Tóm tắt');
    const last = agentCalls(p).at(-1);
    expect(last.toolMode).toBe('NONE');
    expect(last.contents.at(-1).parts.some((x) => /hết lượt tra cứu/.test(x.text || ''))).toBe(true);
  });

  it('tool loop is bounded: after AI_MAX_TOOL_ROUNDS the final call forbids tools', async () => {
    const loop = { calls: [{ name: 'search_products', args: { query: 'tai nghe' } }] };
    const p = fakeProvider({ route: route('SHOPPING', ['shopping']), steps: [loop, loop, loop, loop, loop] });
    setProvider(p);
    const r = await chat({ message: 'tìm mãi' });
    expect(r.status).toBe(502); expect(r.body.error.code).toBe('MALFORMED_OUTPUT');
    const calls = agentCalls(p);
    expect(calls.length).toBe(config.ai.maxToolRounds + 1);
    expect(calls.at(-1).toolMode).toBe('NONE');
    expect((await AiRun.findOne({ requestId: r.body.requestId, agentName: 'shopping' }).lean())).toMatchObject({ status: 'ERROR', errorCode: 'MALFORMED_OUTPUT' });
  });
  it('invalid / disallowed / unknown tool calls are rejected server-side and the model can recover', async () => {
    const p = fakeProvider({
      route: route('SHOPPING', ['shopping']),
      steps: [{ calls: [{ name: 'search_products', args: { query: 123, limit: 99 } }, { name: 'add_to_cart', args: { listing_id: 'x' } }, { name: 'drop_database', args: {} }] }, { text: 'Xin lỗi, đã bỏ qua các lệnh sai.' }],
    });
    setProvider(p);
    const r = await chat({ message: 'thử công cụ sai' });
    expect(r.status).toBe(200);
    const responses = toolResponses(agentCalls(p)[1]).map((x) => x.error.code);
    expect(responses).toEqual(['INVALID_ARGUMENTS', 'TOOL_NOT_ALLOWED', 'TOOL_NOT_ALLOWED']);
    expect(await Cart.countDocuments({})).toBeGreaterThanOrEqual(0);
  });
  it('conversation history is persisted, resent (bounded) and owner-only', async () => {
    const u = await registerUser(api); const other = await registerUser(api);
    const p1 = fakeProvider({ route: route('GENERAL', ['shopping']), steps: [{ text: 'Câu trả lời một' }] });
    setProvider(p1);
    const r1 = await chat({ message: 'Câu hỏi một' }, u.auth);
    const p2 = fakeProvider({ route: route('GENERAL', ['shopping']), steps: [{ text: 'Câu trả lời hai' }] });
    setProvider(p2);
    const r2 = await chat({ message: 'Câu hỏi hai', conversationId: r1.body.conversationId }, u.auth);
    expect(r2.body.conversationId).toBe(r1.body.conversationId);
    const hist = agentCalls(p2)[0].contents.map((c) => c.parts[0].text).join('|');
    expect(hist).toContain('Câu hỏi một'); expect(hist).toContain('Câu trả lời một');
    const conv = await api.get(`/api/v1/ai/conversations/${r1.body.conversationId}`).set(u.auth);
    expect(conv.body.messages.length).toBe(4);
    expect((await api.get(`/api/v1/ai/conversations/${r1.body.conversationId}`).set(other.auth)).status).toBe(404);
    expect((await api.get('/api/v1/ai/conversations').set(u.auth)).body.items.length).toBe(1);
    expect(await AiMessage.countDocuments({ conversationId: r1.body.conversationId })).toBe(4);
  });
  it('validates chat input', async () => {
    expect((await chat({ message: '' })).status).toBe(400);
    expect((await chat({ message: 'x'.repeat(2000) })).status).toBe(400);
  });
});

describe('resilience: distinct, honest error states', () => {
  const run = async (err) => { setProvider(fakeProvider({ route: err })); return chat({ message: 'xin chào' }); };
  it('429 quota -> 429 QUOTA_EXCEEDED (retryable) and the error is stored in the conversation', async () => {
    const r = await run(new AiError('QUOTA_EXCEEDED', 'Hết hạn mức', { httpStatus: 429, retryable: true }));
    expect(r.status).toBe(429); expect(r.body.error).toMatchObject({ code: 'QUOTA_EXCEEDED', retryable: true });
    const m = await AiMessage.findOne({ conversationId: r.body.conversationId, role: 'assistant' }).lean(); expect(m.error.code).toBe('QUOTA_EXCEEDED');
  });
  it('timeout -> 504 AI_TIMEOUT', async () => {
    const r = await run(new AiError('AI_TIMEOUT', 'Chậm quá', { httpStatus: 504, retryable: true }));
    expect(r.status).toBe(504); expect(r.body.error.code).toBe('AI_TIMEOUT');
  });
  it('unexpected exceptions -> 500 AI_INTERNAL_ERROR without leaking details', async () => {
    const r = await run(new Error('secret stack AIzaSyDUMMYDUMMYDUMMYDUMMY1234'));
    expect(r.status).toBe(500); expect(r.body.error.code).toBe('AI_INTERNAL_ERROR'); expect(JSON.stringify(r.body)).not.toMatch(/AIza|secret stack/);
  });
  it('missing GEMINI_API_KEY -> 503 AI_NOT_CONFIGURED (not "insufficient data")', async () => {
    setProvider(new GeminiProvider({ ...config.ai, apiKey: '' }));
    const r = await chat({ message: 'xin chào' });
    expect(r.status).toBe(503); expect(r.body.error.code).toBe('AI_NOT_CONFIGURED');
  });
  it('tool failure inside an agent is reported to the model, not swallowed as success', async () => {
    const p = fakeProvider({ route: route('SHOPPING', ['shopping']), steps: [{ calls: [{ name: 'get_product_details', args: { product_id: '000000000000000000000000' } }] }, (req) => ({ text: JSON.stringify(toolResponses(req)[0]) })] });
    setProvider(p);
    const r = await chat({ message: 'chi tiết sản phẩm' });
    expect(r.body.message.content).toMatch(/NOT_FOUND/);
  });
  it('mapGeminiError classifies SDK errors', () => {
    expect(mapGeminiError({ status: 429, message: 'RESOURCE_EXHAUSTED' }).code).toBe('QUOTA_EXCEEDED');
    expect(mapGeminiError({ status: 429, message: 'quota exceeded for metric PerDay' }).permanent).toBe(true);
    expect(mapGeminiError({ status: 503, message: 'UNAVAILABLE' }).code).toBe('UPSTREAM_ERROR');
    expect(mapGeminiError({ name: 'TimeoutError', message: 'The operation was aborted due to timeout' }).code).toBe('AI_TIMEOUT');
    expect(mapGeminiError({ status: 403, message: 'API key not valid' }).code).toBe('AI_AUTH_ERROR');
    expect(mapGeminiError({ status: 403, message: 'The Gemini API free tier is not available for this project. To use the Gemini API, please set up billing' }).code).toBe('AI_BILLING_REQUIRED');
    expect(mapGeminiError({ status: 404, message: 'models/foo is not found' }).code).toBe('AI_MODEL_NOT_FOUND');
    expect(mapGeminiError({ status: 400, message: 'User location is not supported for the API use.' }).code).toBe('AI_REGION_UNSUPPORTED');
  });
  it('withRetries: bounded retries for transient errors only', async () => {
    let n = 0; const waits = [];
    const wait = async (ms) => { waits.push(ms); };
    await expect(withRetries(async () => { n++; throw { status: 429, message: 'RESOURCE_EXHAUSTED' }; }, { maxRetries: 2, wait })).rejects.toMatchObject({ code: 'QUOTA_EXCEEDED' });
    expect(n).toBe(3); expect(waits.length).toBe(2); expect(waits[1]).toBeGreaterThanOrEqual(waits[0] * 0.5);
    n = 0; await expect(withRetries(async () => { n++; throw { status: 403, message: 'API key not valid' }; }, { maxRetries: 2, wait })).rejects.toMatchObject({ code: 'AI_AUTH_ERROR' });
    expect(n).toBe(1);
    n = 0; await expect(withRetries(async () => { n++; throw { status: 429, message: 'exceeded quota PerDay' }; }, { maxRetries: 2, wait })).rejects.toMatchObject({ permanent: true });
    expect(n).toBe(1);
    n = 0; const v = await withRetries(async () => { if (++n < 2) throw { status: 503, message: 'UNAVAILABLE' }; return 'ok'; }, { maxRetries: 2, wait });
    expect(v).toBe('ok'); expect(n).toBe(2);
  });
  it('GeminiProvider maps an SDK 500 and sends function declarations + config to the SDK', async () => {
    const seen = [];
    const g = new GeminiProvider({ ...config.ai, apiKey: 'test-key', maxRetries: 0, timeoutMs: 5000, model: 'gemini-test' });
    g._client = { models: { generateContent: async (a) => { seen.push(a); if (seen.length === 1) return { candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'search_products', args: { query: 'x' } } }] } }], usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 3 } }; throw { status: 500, message: 'INTERNAL' }; } } };
    const res = await g.generate({ system: 'sys', contents: [{ role: 'user', parts: [{ text: 'hi' }] }], tools: [{ name: 'search_products', description: 'd', parametersJsonSchema: { type: 'object', properties: {} } }] });
    expect(res.functionCalls).toEqual([{ name: 'search_products', args: { query: 'x' } }]); expect(res.usage).toEqual({ inputTokens: 12, outputTokens: 3 });
    expect(seen[0].model).toBe('gemini-test'); expect(seen[0].config.tools[0].functionDeclarations[0].name).toBe('search_products'); expect(seen[0].config.systemInstruction).toBe('sys');
    await expect(g.generate({ system: 's', contents: [] })).rejects.toMatchObject({ code: 'UPSTREAM_ERROR' });
  });
});

describe('guards and tool unit behaviour', () => {
  it('guardCodes only removes codes never seen in tool output', () => {
    expect(guardCodes('Xem LST-0001 và LST-0002', '{"code":"LST-0001"}')).toEqual({ text: 'Xem LST-0001 và [mã không xác minh]', removed: ['LST-0002'] });
  });
  it('search_policies finds policy documents', async () => {
    const out = await executeTool('search_policies', { query: 'chuyển khoản ngoài sàn' }, { cards: [] }, AGENTS.shopping.tools);
    expect(out.result.results.length).toBeGreaterThan(0); expect(JSON.stringify(out.result)).toMatch(/ngoài/);
  });
  it('every declared agent tool exists and has a schema', () => {
    for (const a of Object.values(AGENTS)) for (const t of a.tools) { expect(TOOLS[t], t).toBeTruthy(); expect(TOOLS[t].schema).toBeTruthy(); expect(TOOLS[t].parameters.type).toBe('object'); }
    expect(Object.keys(AGENTS).sort()).toEqual(['checkout', 'deals', 'finance', 'fraud', 'returns', 'seller', 'shopping', 'support', 'trust']);
  });
  it('product with no reviews is reported explicitly', async () => {
    const l = await Listing.findOne({ scenarioLabel: 'NO_COMPARABLE' }).lean();
    const out = await executeTool('get_product_reviews', { product_id: String(l.productId) }, { cards: [] }, AGENTS.shopping.tools);
    expect(out.result.no_reviews).toBe(true);
  });
  it('seller with no history: metrics tool exposes thin history', async () => {
    const l = await Listing.findOne({ scenarioLabel: 'NEW_NO_HISTORY' }).lean();
    const out = await executeTool('get_seller_metrics', { seller_id: String(l.sellerId) }, { cards: [] }, AGENTS.fraud.tools);
    expect(out.result.completed_orders).toBeLessThan(10);
  });
});
