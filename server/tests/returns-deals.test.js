import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { bootstrap, disconnectDb, registerUser, loginAs, stockedListing } from './helpers.js';
import { setProvider } from '../src/ai/provider.js';
import { heuristicRoute } from '../src/ai/runner.js';
import { executeTool } from '../src/ai/tools.js';
import { AGENTS } from '../src/ai/agents.js';
import { rankOffers } from '../src/services/offers.js';
import { Listing, Order, ReturnRequest, AuditLog, AiMessage } from '../src/models/index.js';

let api;
beforeAll(async () => { ({ api } = await bootstrap()); });
afterAll(disconnectDb);
beforeEach(() => setProvider(null));

const addr = { fullName: 'Nguyễn Demo', phone: '0900000000', line: '1 Đường Thử Nghiệm' };
let k = 0; const key = () => `rk-${Date.now()}-${k++}-abcdef`;

/** register a user and give them a paid + received (COMPLETED) order through the real API */
async function paidOrder(qty = 1, skip = 0) {
  const u = await registerUser(api); const l = await stockedListing(20, skip);
  await api.post('/api/v1/cart/items').set(u.auth).send({ listingId: String(l._id), quantity: qty });
  const v = (await api.post('/api/v1/checkout/validate').set(u.auth)).body;
  const o = (await api.post('/api/v1/orders').set(u.auth).send({ confirm: true, confirmToken: v.confirmToken, idempotencyKey: key(), shippingAddress: addr })).body.order;
  const s = (await api.post('/api/v1/payments/mock-sessions').set(u.auth).send({ orderId: o.id })).body.session;
  await api.post(`/api/v1/payments/mock-sessions/${s.id}/simulate-success`).set(u.auth).send({ confirm: true });
  await api.post(`/api/v1/orders/${o.id}/receive`).set(u.auth); // returns are only allowed once the parcel is received
  const detail = (await api.get(`/api/v1/orders/${o.id}`).set(u.auth)).body.order;
  return { u, order: detail, itemId: detail.items[0].itemId, listing: l };
}
const preview = (u, body) => api.post('/api/v1/returns/preview').set(u.auth).send(body);
const DETAIL = 'Mình đặt màu xanh nhưng nhận được màu đen, sản phẩm chưa dùng và còn nguyên tem mác, bao bì.';
const uploadPhoto = async (u) => (await api.post('/api/v1/returns/evidence').set(u.auth).send({ image: { mimeType: 'image/png', data: pngBytes() } })).body;
const create = async (u, p, extra = {}) => {
  const evidenceIds = extra.evidenceIds ?? [(await uploadPhoto(u)).id];
  return api.post('/api/v1/returns').set(u.auth).send({ orderId: p.order.id, itemId: p.item.itemId, quantity: p.quantity, reasonCode: p.reason.code, reasonDetail: DETAIL, confirm: true, confirmToken: p.confirmToken, idempotencyKey: key(), ...extra, evidenceIds });
};

describe('returns & refunds (simulated)', () => {
  it('demo buyer has one returnable order and one outside the 7-day window', async () => {
    const buyer = await loginAs(api, 'buyer@trustmart.demo');
    const r = (await api.get('/api/v1/returns/eligible-orders').set(buyer.auth)).body.items;
    const a = r.find((o) => o.code === 'DEMO-BUYER-A'); const b = r.find((o) => o.code === 'DEMO-BUYER-B');
    expect(a.items[0].returnable).toBe(true);
    expect(b.items[0].returnable).toBe(false); expect(b.items[0].blocker.code).toBe('WINDOW_EXPIRED');
  });

  it('preview: seller-fault reasons auto-approve and refund shipping; change-of-mind needs review and no shipping refund; expired window is rejected', async () => {
    const buyer = await loginAs(api, 'buyer@trustmart.demo');
    const orders = (await api.get('/api/v1/returns/eligible-orders').set(buyer.auth)).body.items;
    const a = orders.find((o) => o.code === 'DEMO-BUYER-A'); const b = orders.find((o) => o.code === 'DEMO-BUYER-B');
    const wrong = (await preview(buyer, { orderId: a.orderId, itemId: a.items[0].itemId, reasonCode: 'WRONG_ITEM', reasonDetail: 'giao sai màu' })).body;
    expect(wrong.ok).toBe(true); expect(wrong.process.autoApproved).toBe(true); expect(wrong.process.returnShippingBy).toBe('SELLER');
    expect(wrong.refund.itemsVnd).toBe(a.items[0].unitPriceVnd);
    expect(wrong.refund.totalVnd).toBe(wrong.refund.itemsVnd + wrong.refund.shippingRefundVnd);
    const mind = (await preview(buyer, { orderId: a.orderId, itemId: a.items[0].itemId, reasonCode: 'CHANGED_MIND' })).body;
    expect(mind.process.autoApproved).toBe(false); expect(mind.process.returnShippingBy).toBe('BUYER'); expect(mind.refund.shippingRefundVnd).toBe(0);
    const late = (await preview(buyer, { orderId: b.orderId, itemId: b.items[0].itemId, reasonCode: 'DEFECTIVE' })).body;
    expect(late.ok).toBe(false); expect(late.issues[0].code).toBe('WINDOW_EXPIRED'); expect(late.confirmToken).toBeUndefined();
    expect((await preview(buyer, { orderId: a.orderId, itemId: a.items[0].itemId, reasonCode: 'BECAUSE' })).status).toBe(400);
    const stranger = await registerUser(api);
    expect((await preview(stranger, { orderId: a.orderId, itemId: a.items[0].itemId, reasonCode: 'WRONG_ITEM' })).body.issues[0].code).toBe('ORDER_NOT_FOUND');
  });

  it('create requires explicit confirmation + valid token; is idempotent; one active request per item; audited', async () => {
    const p0 = await paidOrder();
    const p = (await preview(p0.u, { orderId: p0.order.id, itemId: p0.itemId, reasonCode: 'WRONG_ITEM', reasonDetail: 'sai màu' })).body;
    expect((await api.post('/api/v1/returns').set(p0.u.auth).send({ orderId: p.order.id, itemId: p.item.itemId, quantity: 1, reasonCode: 'WRONG_ITEM', confirmToken: p.confirmToken, idempotencyKey: key() })).status).toBe(400); // no confirm
    const forged = await create(p0.u, p, { confirmToken: 'x'.repeat(40) });
    expect(forged.status).toBe(409); expect(forged.body.error.code).toBe('RETURN_CHANGED');
    const wrongReason = await create(p0.u, p, { reasonCode: 'DEFECTIVE' }); // token was minted for another reason
    expect(wrongReason.status).toBe(409);
    const idem = key();
    const ok = await create(p0.u, p, { idempotencyKey: idem });
    expect(ok.status).toBe(201); expect(ok.body.request.status).toBe('APPROVED'); expect(ok.body.request.pickupCode).toMatch(/^PK/); expect(ok.body.request.refundAmountVnd).toBe(p.refund.totalVnd);
    const replay = await create(p0.u, p, { idempotencyKey: idem });
    expect(replay.status).toBe(200); expect(replay.body.replayed).toBe(true);
    const dupPreview = (await preview(p0.u, { orderId: p0.order.id, itemId: p0.itemId, reasonCode: 'DEFECTIVE' })).body;
    expect(dupPreview.ok).toBe(false); expect(dupPreview.issues[0].code).toBe('NOTHING_LEFT_TO_RETURN'); expect(dupPreview.confirmToken).toBeUndefined();
    expect(await ReturnRequest.countDocuments({ userId: p0.u.user.id })).toBe(1);
    expect(await AuditLog.countDocuments({ action: 'RETURN_REQUESTED', entityId: ok.body.request.id })).toBe(1);
  });

  it('every request needs photo evidence (own uploads only) and a detailed description; both are shown on the request', async () => {
    const p0 = await paidOrder();
    const p = (await preview(p0.u, { orderId: p0.order.id, itemId: p0.itemId, reasonCode: 'CHANGED_MIND' })).body;
    expect(p.evidence).toMatchObject({ minPhotos: 1, maxPhotos: 6, minDetailChars: 40 }); expect(p.evidence.hint).toMatch(/tem/);
    const noPhoto = await create(p0.u, p, { evidenceIds: [] });
    expect(noPhoto.status).toBe(400); expect(noPhoto.body.error.code).toBe('PHOTOS_REQUIRED');
    const short = await create(p0.u, p, { reasonDetail: 'đổi ý' });
    expect(short.status).toBe(400); expect(short.body.error.code).toBe('DETAIL_TOO_SHORT');
    const stranger = await registerUser(api);
    const foreign = await create(p0.u, p, { evidenceIds: [(await uploadPhoto(stranger)).id] });
    expect(foreign.status).toBe(400); expect(foreign.body.error.code).toBe('INVALID_EVIDENCE');
    const bad = await api.post('/api/v1/returns/evidence').set(p0.u.auth).send({ image: { mimeType: 'image/jpeg', data: pngBytes() } });
    expect(bad.status).toBe(400);
    expect(await ReturnRequest.countDocuments({ userId: p0.u.user.id })).toBe(0);
    const photos = [(await uploadPhoto(p0.u)).id, (await uploadPhoto(p0.u)).id];
    const ok = await create(p0.u, p, { evidenceIds: photos });
    expect(ok.status).toBe(201); expect(ok.body.request.status).toBe('PENDING_SELLER');
    expect(ok.body.request.evidence.map((e) => e.id)).toEqual(photos); expect(ok.body.request.reasonDetail).toBe(DETAIL);
    expect((await api.get(ok.body.request.evidence[0].url)).headers['content-type']).toBe('image/png');
  });

  it('concurrent duplicate submissions create exactly one active request', async () => {
    const p0 = await paidOrder();
    const p = (await preview(p0.u, { orderId: p0.order.id, itemId: p0.itemId, reasonCode: 'DAMAGED' })).body;
    const res = await Promise.all([create(p0.u, p, { idempotencyKey: key() }), create(p0.u, p, { idempotencyKey: key() }), create(p0.u, p, { idempotencyKey: key() })]);
    expect(res.filter((r) => r.status === 201).length).toBe(1);
    expect(await ReturnRequest.countDocuments({ userId: p0.u.user.id, active: true })).toBe(1);
  });

  it('full simulated lifecycle: review -> approve -> ship -> receive/refund; transitions are ordered, atomic and idempotent; refund applied once', async () => {
    const p0 = await paidOrder();
    const p = (await preview(p0.u, { orderId: p0.order.id, itemId: p0.itemId, reasonCode: 'CHANGED_MIND' })).body;
    const rq = (await create(p0.u, p)).body.request; expect(rq.status).toBe('PENDING_SELLER');
    const step = (s, body = { confirm: true }) => api.post(`/api/v1/returns/${rq.id}/${s}`).set(p0.u.auth).send(body);
    expect((await step('ship')).status).toBe(409); // cannot ship before approval
    expect((await step('seller-approve', {})).status).toBe(400); // simulated steps need explicit confirmation
    expect((await step('seller-approve')).body.request.status).toBe('APPROVED');
    expect((await step('seller-approve')).body.alreadyApplied).toBe(true);
    expect((await step('ship')).body.request.status).toBe('IN_TRANSIT');
    expect((await step('cancel', {})).status).toBe(409); // too late to cancel once shipped
    const [r1, r2] = await Promise.all([step('receive'), step('receive')]);
    expect([r1.body.request.status, r2.body.request.status]).toEqual(['REFUNDED', 'REFUNDED']);
    expect([r1.body.alreadyApplied, r2.body.alreadyApplied].filter(Boolean).length).toBe(1);
    const o = await Order.findById(p0.order.id);
    expect(o.items[0].returnedQty).toBe(1); expect(o.status).toBe('REFUNDED');
    expect(await AuditLog.countDocuments({ action: 'REFUND_ISSUED_MOCK', entityId: rq.id })).toBe(1);
    expect(r1.body.request.timeline.map((t) => t.status)).toEqual(['REQUESTED', 'PENDING_SELLER' === rq.status ? 'APPROVED' : 'APPROVED', 'IN_TRANSIT', 'REFUNDED'].filter((x, i, arr) => arr.indexOf(x) === i));
    const again = (await preview(p0.u, { orderId: p0.order.id, itemId: p0.itemId, reasonCode: 'DEFECTIVE' })).body;
    expect(again.ok).toBe(false); expect(again.issues[0].code).toBe('NOTHING_LEFT_TO_RETURN');
  });

  it('partial return of a multi-quantity item; cancel releases the item; no shipping refund for a partial package', async () => {
    const p0 = await paidOrder(3, 1);
    const p = (await preview(p0.u, { orderId: p0.order.id, itemId: p0.itemId, quantity: 1, reasonCode: 'DEFECTIVE' })).body;
    expect(p.refund.shippingRefundVnd).toBe(0); expect(p.refund.itemsVnd).toBe(p.item.unitPriceVnd);
    expect((await preview(p0.u, { orderId: p0.order.id, itemId: p0.itemId, quantity: 4, reasonCode: 'DEFECTIVE' })).body.issues[0].code).toBe('QUANTITY_EXCEEDS');
    const rq = (await create(p0.u, p)).body.request;
    expect((await api.post(`/api/v1/returns/${rq.id}/cancel`).set(p0.u.auth).send({})).body.request.status).toBe('CANCELLED');
    const retry = (await preview(p0.u, { orderId: p0.order.id, itemId: p0.itemId, quantity: 3, reasonCode: 'DEFECTIVE' })).body;
    expect(retry.ok).toBe(true); expect(retry.refund.shippingRefundVnd).toBe(p0.listing.shippingFeeVnd); // whole package => shipping refunded
  });

  it('returns are private to their owner', async () => {
    const p0 = await paidOrder();
    const rq = (await create(p0.u, (await preview(p0.u, { orderId: p0.order.id, itemId: p0.itemId, reasonCode: 'WRONG_ITEM' })).body)).body.request;
    const other = await registerUser(api);
    expect((await api.get(`/api/v1/returns/${rq.id}`).set(other.auth)).status).toBe(404);
    expect((await api.post(`/api/v1/returns/${rq.id}/seller-approve`).set(other.auth).send({ confirm: true })).status).toBe(404);
    expect((await api.get('/api/v1/returns').set(other.auth)).body.items).toEqual([]);
    expect((await api.get('/api/v1/returns')).status).toBe(401);
  });
});

// ---------- fake provider (same contract as the Gemini provider) ----------
const usage = { inputTokens: 10, outputTokens: 5 };
const route = (intent, agents) => ({ intent, agents, needs_clarification: false, clarifying_question: null, plan: [] });
function fake({ route: r, steps = [] }) {
  const calls = []; const q = [...steps];
  return { name: 'fake', model: 'fake', configured: true, calls,
    async generate(req) {
      calls.push(JSON.parse(JSON.stringify(req)));
      if (req.json) return { text: JSON.stringify(r), functionCalls: [], usage };
      let s = q.shift(); if (typeof s === 'function') s = s(req); if (!s) throw new Error('script exhausted');
      if (s.calls) return { text: '', functionCalls: s.calls, modelContent: { role: 'model', parts: s.calls.map((c) => ({ functionCall: { name: c.name, args: c.args } })) }, usage };
      return { text: s.text, functionCalls: [], modelContent: { role: 'model', parts: [{ text: s.text }] }, usage };
    } };
}
const toolRes = (req) => req.contents.at(-1).parts.filter((p) => p.functionResponse).map((p) => p.functionResponse.response);
const chat = (u, body) => api.post('/api/v1/ai/chat').set(u.auth).send(body);

describe('Returns agent — one message does everything', () => {
  it('"I want to return this because it was the wrong color" -> agent finds the item, validates, submits, reports real numbers', async () => {
    const p0 = await paidOrder();
    const name = p0.order.items[0].name;
    const p = fake({ route: route('RETURNS', ['returns']), steps: [
      { calls: [{ name: 'submit_return_request', args: { item_name_hint: name, reason_code: 'WRONG_ITEM', reason_detail: DETAIL } }] },
      (req) => { const r = toolRes(req)[0].result; return { text: `Đã gửi yêu cầu ${r.code}, hoàn ${r.refund_amount_vnd}đ, trạng thái ${r.request_status}.` }; },
    ] });
    setProvider(p);
    const r = await chat(p0.u, { message: 'Tôi muốn trả hàng món này vì nó giao sai màu, ảnh đây', image: { mimeType: 'image/png', data: pngBytes() } });
    expect(r.status).toBe(200); expect(r.body.message.agents).toEqual(['returns']);
    const rq = await ReturnRequest.findOne({ userId: p0.u.user.id });
    expect(rq).toBeTruthy(); expect(rq.requestedVia).toBe('AI_ASSISTANT'); expect(rq.reasonCode).toBe('WRONG_ITEM'); expect(rq.reasonDetail).toBe(DETAIL); expect(rq.status).toBe('APPROVED'); expect(rq.evidence.length).toBe(1); // the chat photo became the evidence
    expect(r.body.message.content).toContain(rq.code); expect(r.body.message.content).toContain(String(rq.refundAmountVnd));
    expect(r.body.message.cards.find((c) => c.type === 'return_status').justSubmitted).toBe(true);
    expect(await AuditLog.countDocuments({ action: 'RETURN_REQUESTED', entityId: String(rq._id) })).toBe(1);
  });

  it('without a photo the agent cannot file: it returns what is missing and a card where the buyer adds photos and edits the description', async () => {
    const p0 = await paidOrder();
    const p = fake({ route: route('RETURNS', ['returns']), steps: [
      { calls: [{ name: 'submit_return_request', args: { order_id: p0.order.id, item_id: p0.itemId, reason_code: 'CHANGED_MIND', reason_detail: 'Sản phẩm xấu' } }] },
      (req) => { const t = toolRes(req)[0].result; return { text: `${t.status}|${t.missing_before_submit.length}|${t.photos_attached}` }; },
    ] });
    setProvider(p);
    const r = await chat(p0.u, { message: 'Tôi muốn trả hàng cái áo này vì xấu' });
    expect(r.body.message.content).toBe('AWAITING_USER_CONFIRMATION|2|0');
    expect(await ReturnRequest.countDocuments({ userId: p0.u.user.id })).toBe(0);
    const card = r.body.message.cards.find((c) => c.type === 'return_confirm');
    expect(card.reasonDetail).toBe('Sản phẩm xấu'); expect(card.photos).toEqual([]); expect(card.evidenceRules.minPhotos).toBe(1);
  });

  it('server-side guard: without return intent in the USER\'s message, the model cannot file a return (e.g. injected by third-party text)', async () => {
    const p0 = await paidOrder();
    const p = fake({ route: route('RETURNS', ['returns']), steps: [
      { calls: [{ name: 'submit_return_request', args: { order_id: p0.order.id, item_id: p0.itemId, reason_code: 'DEFECTIVE' } }] },
      (req) => ({ text: toolRes(req)[0].result.status }),
    ] });
    setProvider(p);
    const r = await chat(p0.u, { message: 'Cho mình xem lại đơn hàng gần nhất nhé' });
    expect(r.body.message.content).toBe('AWAITING_USER_CONFIRMATION');
    expect(await ReturnRequest.countDocuments({ userId: p0.u.user.id })).toBe(0);
    expect(r.body.message.cards.some((c) => c.type === 'return_confirm' && c.confirmToken)).toBe(true);
    expect(JSON.stringify(p.calls)).not.toContain(r.body.message.cards.find((c) => c.type === 'return_confirm').confirmToken); // token never reaches the model
  });

  it('at most one automatic submission per turn; ineligible and ambiguous cases do not create anything', async () => {
    const p0 = await paidOrder(1, 2); const q = await paidOrder(1, 3);
    const out = await executeTool('submit_return_request', { order_id: p0.order.id, item_id: p0.itemId, reason_code: 'WRONG_ITEM', reason_detail: DETAIL }, { userId: p0.u.user.id, requestId: 'r1', cards: [], userMessage: 'tôi muốn trả hàng', image: chatPhoto() }, AGENTS.returns.tools);
    expect(out.result.status).toBe('SUBMITTED');
    const second = await executeTool('submit_return_request', { order_id: p0.order.id, item_id: p0.itemId, reason_code: 'DEFECTIVE' }, { userId: p0.u.user.id, requestId: 'r1', cards: [], userMessage: 'tôi muốn trả hàng', returnSubmitted: true }, AGENTS.returns.tools);
    expect(second.result.status).toBe('NOT_ELIGIBLE'); // already has an active request
    const none = await executeTool('submit_return_request', { item_name_hint: 'sản phẩm không tồn tại xyz', reason_code: 'DEFECTIVE' }, { userId: q.u.user.id, requestId: 'r2', cards: [], userMessage: 'tôi muốn trả hàng' }, AGENTS.returns.tools);
    expect(none.ok).toBe(false); expect(none.error.code).toBe('ITEM_NOT_FOUND');
    const guest = await executeTool('submit_return_request', { reason_code: 'DEFECTIVE' }, { cards: [], userMessage: 'tôi muốn trả hàng' }, AGENTS.returns.tools);
    expect(guest.error.code).toBe('LOGIN_REQUIRED');
  });

  it('outside the return window the agent explains instead of filing; status tool summarises progress', async () => {
    const buyer = await loginAs(api, 'buyer@trustmart.demo');
    const orders = (await api.get('/api/v1/returns/eligible-orders').set(buyer.auth)).body.items;
    const b = orders.find((o) => o.code === 'DEMO-BUYER-B');
    const out = await executeTool('submit_return_request', { order_id: b.orderId, item_id: b.items[0].itemId, reason_code: 'DEFECTIVE' }, { userId: buyer.user.id, requestId: 'r3', cards: [], userMessage: 'tôi muốn trả hàng' }, AGENTS.returns.tools);
    expect(out.result.status).toBe('NOT_ELIGIBLE'); expect(out.result.issues[0].code).toBe('WINDOW_EXPIRED');
    expect(await ReturnRequest.countDocuments({ userId: buyer.user.id, orderId: b.orderId })).toBe(0);
    const p0 = await paidOrder();
    await executeTool('submit_return_request', { order_id: p0.order.id, item_id: p0.itemId, reason_code: 'MISSING_ITEM', reason_detail: DETAIL }, { userId: p0.u.user.id, requestId: 'r4', cards: [], userMessage: 'muốn trả hàng', image: chatPhoto() }, AGENTS.returns.tools);
    const st = await executeTool('get_return_status', {}, { userId: p0.u.user.id, cards: [] }, AGENTS.returns.tools);
    expect(st.result.status).toBe('APPROVED'); expect(st.result.timeline.length).toBeGreaterThanOrEqual(2);
  });
});

// ---------- best seller from a product / screenshot ----------
const chatPhoto = () => ({ mimeType: 'image/png', data: pngBytes() });
const pngBytes = () => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(400, 7)]).toString('base64');

describe('Deals agent — cheapest AND most trustworthy seller, incl. from a screenshot', () => {
  it('offers ranking never recommends a risky cheap shop and explains why', async () => {
    const anomaly = await Listing.findOne({ scenarioLabel: 'PRICE_ANOMALY' }).lean();
    const r = await rankOffers(String(anomaly.productId));
    expect(r.offers.length).toBeGreaterThanOrEqual(2);
    const totals = r.offers.map((o) => o.totalVnd); expect([...totals].sort((a, b) => a - b)).toEqual(totals);
    const cheapest = r.offers.find((o) => o.listingId === r.cheapestListingId); const rec = r.offers.find((o) => o.listingId === r.recommendedListingId);
    expect(cheapest.flags).toContain('CHEAPEST'); expect(rec.flags).toContain('RECOMMENDED');
    expect(['HIGH', 'CRITICAL']).not.toContain(rec.risk.band);
    if (cheapest.listingId !== rec.listingId) { expect(r.notes.join(' ')).toMatch(/rẻ nhất|đắt hơn/); expect(rec.totalVnd).toBeGreaterThan(cheapest.totalVnd); }
    expect(r.rule).toMatch(/HIGH\/CRITICAL/);
    const off = await Listing.findOne({ scenarioLabel: 'OFF_PLATFORM' }).lean();
    const r2 = await rankOffers(String(off.productId));
    expect(r2.offers.find((o) => o.listingId === String(off._id)).risk.band).toBe('CRITICAL');
    expect(r2.recommendedListingId).not.toBe(String(off._id));
  });

  it('screenshot flow: the image reaches the model (not stored), agent identifies the product, ranks sellers and answers from tool data', async () => {
    const u = await registerUser(api);
    const anomaly = await Listing.findOne({ scenarioLabel: 'PRICE_ANOMALY' }).populate('productId', 'name sku').lean();
    const img = { mimeType: 'image/png', data: pngBytes() };
    const p = fake({ route: route('BEST_DEAL', ['deals']), steps: [
      { calls: [{ name: 'search_products', args: { query: anomaly.productId.name } }] },
      (req) => { const prod = toolRes(req)[0].result.products[0]; return { calls: [{ name: 'find_best_offers', args: { product_id: prod.product_id, screenshot_price_vnd: 5000000 } }] }; },
      (req) => { const t = toolRes(req)[0].result; const rec = t.offers.find((o) => o.listing_id === t.recommended_listing_id); return { text: `Nên mua ở ${rec.seller} với tổng ${rec.total_vnd}đ (${rec.listing_code}).` }; },
    ] });
    setProvider(p);
    const r = await chat(u, { message: 'Tôi muốn tìm mua sản phẩm này ở chỗ giá rẻ nhất và uy tín nhất', image: img });
    expect(r.status).toBe(200); expect(r.body.message.agents).toEqual(['deals']);
    // multimodal: the last user turn of the orchestrator AND the agent carries the image part
    for (const c of [p.calls[0], p.calls[1]]) { const parts = c.contents.at(-1).parts; expect(parts.some((x) => x.inlineData?.mimeType === 'image/png')).toBe(true); }
    const card = r.body.message.cards.find((c) => c.type === 'best_offer');
    expect(card.offers.length).toBeGreaterThanOrEqual(2);
    const rec = card.offers.find((o) => o.listingId === card.recommendedListingId);
    expect(['HIGH', 'CRITICAL']).not.toContain(rec.risk.band);
    expect(r.body.message.content).toContain(rec.seller.name); expect(r.body.message.content).toContain(rec.code);
    expect(card.screenshotComparison.screenshotPriceVnd).toBe(5000000);
    // the base64 never lands in the database
    const stored = await AiMessage.find({ conversationId: r.body.conversationId }).lean();
    expect(JSON.stringify(stored)).not.toContain(img.data.slice(20, 80));
    expect(stored.find((m) => m.role === 'user').content).toContain('[kèm ảnh chụp màn hình]');
  });

  it('product not in the catalog -> no invented product and no ranking card', async () => {
    const u = await registerUser(api);
    const p = fake({ route: route('BEST_DEAL', ['deals']), steps: [
      { calls: [{ name: 'search_products', args: { query: 'Máy bay phản lực xyzzy' } }] },
      (req) => ({ text: `Kết quả: ${toolRes(req)[0].result.total_matches} sản phẩm` }),
    ] });
    setProvider(p);
    const r = await chat(u, { message: 'Tìm chỗ rẻ nhất cho sản phẩm trong ảnh', image: { mimeType: 'image/png', data: pngBytes() } });
    expect(r.body.message.content).toBe('Kết quả: 0 sản phẩm'); expect(r.body.message.cards.length).toBe(0);
  });

  it('uploads are validated: bad bytes, wrong type, oversized or malformed base64 are rejected before reaching the model', async () => {
    const u = await registerUser(api); const p = fake({ route: route('BEST_DEAL', ['deals']), steps: [] }); setProvider(p);
    const jpegBytesAsPng = { mimeType: 'image/png', data: Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(300, 1)]).toString('base64') };
    expect((await chat(u, { message: 'x', image: jpegBytesAsPng })).body.error.code).toBe('INVALID_IMAGE');
    expect((await chat(u, { message: 'x', image: { mimeType: 'image/gif', data: pngBytes() } })).status).toBe(400);
    expect((await chat(u, { message: 'x', image: { mimeType: 'image/png', data: 'not base64 !!!'.repeat(20) } })).status).toBe(400);
    expect((await chat(u, { message: 'x', image: { mimeType: 'image/png', data: 'A'.repeat(5_600_000) } })).status).toBe(400);
    expect(p.calls.length).toBe(0);
  });

  it('routing heuristics for the new intents', () => {
    expect(heuristicRoute('Tôi muốn trả hàng món này vì giao sai màu').intent).toBe('RETURNS');
    expect(heuristicRoute('Cho tôi hoàn tiền đơn vừa rồi').intent).toBe('RETURNS');
    expect(heuristicRoute('Tìm giúp tôi shop bán rẻ nhất và uy tín nhất cho sản phẩm này').intent).toBe('BEST_DEAL');
    expect(heuristicRoute('mua cái này', { hasImage: true }).intent).toBe('BEST_DEAL');
    expect(heuristicRoute('Tìm tai nghe Bluetooth dưới 1 triệu').intent).toBe('SHOPPING');
  });
});
