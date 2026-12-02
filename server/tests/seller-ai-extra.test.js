import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { bootstrap, disconnectDb, loginAs, registerUser } from './helpers.js';
import { setProvider, AiError } from '../src/ai/provider.js';
import { Listing, Product, Seller, SupportTicket } from '../src/models/index.js';
import { DEMO_SHOP_CODE, DEMO_SHOP_EMAIL } from '../src/seed/demo-shop.js';
import { checkCompliance } from '../src/services/listing-content.js';
import { revenueDiagnosis } from '../src/services/seller-analytics.js';
import { sellerIntent } from '../src/ai/seller-runner.js';

let api; let shop; let seller;
beforeAll(async () => { ({ api } = await bootstrap()); shop = await loginAs(api, DEMO_SHOP_EMAIL); seller = await Seller.findOne({ code: DEMO_SHOP_CODE }).lean(); });
afterAll(disconnectDb);
beforeEach(() => setProvider(null));

// tiny PNG header + padding, valid base64
const image = { mimeType: 'image/png', data: Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 1)]).toString('base64') };
const usage = { inputTokens: 1, outputTokens: 1 };
const DRAFT = {
  recognized: true, product_type: 'Bình giữ nhiệt', brand: 'Lumea', category_slug: 'home-kitchen', title: 'Bình giữ nhiệt inox 304 Lumea 500ml nắp bật màu xanh',
  short_description: 'Bình giữ nhiệt 500ml.', highlights: ['Giữ nóng/lạnh', 'Nắp bật một tay'],
  description: '**Giới thiệu**\nBình giữ nhiệt tốt nhất thị trường, liên hệ zalo 0901234567 để được giá sỉ.\n\n**Bảo quản & lưu ý**\nKhông dùng trong lò vi sóng.',
  attributes: [{ name: 'Dung tích', value: '500ml', source: 'image' }, { name: 'Chất liệu', value: 'Inox 304', source: 'inferred' }],
  usage_instructions: ['Rửa sạch trước khi dùng lần đầu', 'Tráng nước nóng 1 phút trước khi đựng đồ uống nóng'], care_warnings: ['Không dùng lò vi sóng'], search_keywords: ['bình giữ nhiệt'], visible_text: ['Lumea'], needs_confirmation: ['Thời gian giữ nhiệt'], confidence: 'high',
};
const jsonProvider = (obj) => ({ name: 'fake', model: 'fake', configured: true, calls: [], async generate(req) { this.calls.push(req); return { text: JSON.stringify(obj), functionCalls: [], usage }; } });

describe('Photo -> listing draft -> confirm', () => {
  it('compliance checker flags counterfeit / off-platform / medical / absolute wording', () => {
    const c = checkCompliance({ title: 'Tai nghe like auth rep 1:1 SALE 50%', description: 'Tốt nhất, chữa khỏi đau đầu, liên hệ zalo 0901234567' });
    const rules = c.issues.map((i) => i.rule);
    for (const r of ['COUNTERFEIT', 'OFF_PLATFORM', 'MEDICAL_CLAIM', 'ABSOLUTE_CLAIM', 'PROMO_IN_TITLE']) expect(rules).toContain(r);
    expect(c.blocking).toBe(true);
    expect(checkCompliance({ title: 'Bình giữ nhiệt inox 500ml nắp bật một tay màu xanh', description: 'x'.repeat(200) }).issues.length).toBe(0);
  });

  it('seller chat with a photo returns an editable draft card with compliance warnings; confirm creates the listing', async () => {
    const p = jsonProvider(DRAFT); setProvider(p);
    const r = await api.post('/api/v1/seller/ai/chat').set(shop.auth).send({ message: 'hãy tự tạo thông tin mô tả cho sản phẩm này của tôi', image });
    expect(r.status).toBe(200);
    const card = r.body.message.cards[0];
    expect(card.type).toBe('listing_draft'); expect(card.draft.title).toMatch(/Bình giữ nhiệt/); expect(card.image.url).toMatch(/^\/api\/v1\/media\//);
    expect(card.compliance.issues.map((i) => i.rule)).toEqual(expect.arrayContaining(['OFF_PLATFORM', 'ABSOLUTE_CLAIM']));
    expect(p.calls[0].contents[0].parts.some((x) => x.inlineData)).toBe(true); // the image really reaches the model
    expect((await api.get(card.image.url)).status).toBe(200);
    // seller confirms without fixing: HIGH warning blocks until fixed or explicitly accepted
    const body = { title: card.draft.title, categorySlug: card.draft.categorySlug, brand: card.draft.brand, description: card.draft.description, attributes: card.draft.attributes, imageAssetId: card.image.id, priceVnd: 189000, stockQuantity: 50 };
    const blocked = await api.post('/api/v1/seller/listings/from-draft').set(shop.auth).send(body);
    expect(blocked.status).toBe(422); expect(blocked.body.error.code).toBe('CONTENT_WARNINGS');
    const fixed = await api.post('/api/v1/seller/listings/from-draft').set(shop.auth).send({ ...body, description: '**Giới thiệu**\nBình giữ nhiệt inox dung tích 500ml, nắp bật một tay, phù hợp mang đi làm và đi học.\n\n**Bảo quản & lưu ý**\nKhông dùng trong lò vi sóng.' });
    expect(fixed.status).toBe(201);
    const l = await Listing.findById(fixed.body.listingId).lean();
    expect(String(l.sellerId)).toBe(String(seller._id)); expect(l.isSynthetic).toBe(false);
    expect((await Product.findById(l.productId).lean()).imageUrl).toBe(card.image.url);
  });

  it('falls back to a template draft when the model quota is exhausted', async () => {
    setProvider({ name: 'f', model: 'f', configured: true, async generate() { throw new AiError('QUOTA_EXCEEDED', 'q', { httpStatus: 429 }); } });
    const r = await api.post('/api/v1/seller/ai/listing-draft').set(shop.auth).send({ image, hints: { name: 'Tai nghe Bluetooth' } });
    expect(r.status).toBe(200); expect(r.body.mode).toBe('template'); expect(r.body.draft.needsConfirmation.length).toBeGreaterThan(0);
  });
});

describe('Revenue diagnosis', () => {
  it('decomposes the change and lists causes + growth opportunities', async () => {
    const d = await revenueDiagnosis(seller._id, { days: 30 });
    expect(d.change.revenueVnd).toBe(d.current.revenueVnd - d.previous.revenueVnd);
    expect(d.decomposition.fromOrderCountVnd + d.decomposition.fromBasketSizeVnd).toBe(d.change.revenueVnd);
    expect(d.drivers.some((x) => x.type === 'STOCKOUT')).toBe(true);
    expect(d.opportunities.length).toBeGreaterThanOrEqual(3);
    expect(sellerIntent('Tại sao tháng này doanh thu lại giảm so với tháng trước?')).toBe('diagnosis');
    expect(sellerIntent('Nên làm gì để mở rộng doanh thu?')).toBe('diagnosis');
    setProvider({ name: 'n', model: 'n', configured: false, async generate() { throw new Error('x'); } });
    const r = await api.post('/api/v1/seller/ai/chat').set(shop.auth).send({ message: 'Tại sao tháng này doanh thu lại giảm so với tháng trước, nên làm gì để tăng doanh thu?' });
    expect(r.body.message.content).toMatch(/### Nên làm\n1\. /); expect(r.body.message.cards[0].type).toBe('seller_diagnosis');
  });
});

describe('Buyer support agent', () => {
  const route = (intent, agents) => ({ intent, agents, needs_clarification: false, clarifying_question: null, plan: [] });
  function scripted(r, steps) {
    const q = [...steps]; const calls = [];
    return { name: 'fake', model: 'fake', configured: true, calls, async generate(req) {
      calls.push(req); if (req.json) return { text: JSON.stringify(r), functionCalls: [], usage };
      let s = q.shift(); if (typeof s === 'function') s = s(req); if (s instanceof Error) throw s;
      if (s.calls) return { text: '', functionCalls: s.calls, modelContent: { role: 'model', parts: s.calls.map((c) => ({ functionCall: { name: c.name, args: c.args } })) }, usage };
      return { text: s.text, functionCalls: [], modelContent: { role: 'model', parts: [{ text: s.text }] }, usage };
    } };
  }
  it('looks up real product data (page context) before answering a usage question', async () => {
    const l = await Listing.findOne({ sellerId: seller._id, code: 'LST-9001' }).lean();
    const p = scripted(route('PRODUCT_QA', ['support']), [
      { calls: [{ name: 'get_product_support_info', args: { question_topic: 'cách dùng' } }] },
      (req) => { const res = req.contents.at(-1).parts[0].functionResponse.response.result; return { text: `Cách dùng ${res.product.name}: 1. Sạc đầy… (bảo hành ${res.product.warranty_months} tháng)` }; },
    ]);
    setProvider(p);
    const u = await registerUser(api);
    const r = await api.post('/api/v1/ai/chat').set(u.auth).send({ message: 'Cách dùng sản phẩm này cụ thể như thế nào?', context: { listingId: String(l._id) } });
    expect(r.status).toBe(200); expect(r.body.message.agents).toEqual(['support']);
    expect(r.body.message.cards.some((c) => c.type === 'product_info')).toBe(true);
  });
  it('hands hard questions to the shop (ticket visible in Seller Center)', async () => {
    const l = await Listing.findOne({ sellerId: seller._id, code: 'LST-9010' }).lean();
    setProvider(scripted(route('PRODUCT_QA', ['support']), [
      { calls: [{ name: 'request_human_handoff', args: { question: 'Bàn phím bị lỗi phím Enter sau 2 tuần, có được đổi mới không?', reason: 'Bảo hành kỹ thuật cần shop xác nhận' } }] },
      { text: 'Mình đã chuyển câu hỏi cho shop.' },
    ]));
    const u = await registerUser(api);
    const r = await api.post('/api/v1/ai/chat').set(u.auth).send({ message: 'Bàn phím lỗi phím Enter, cho gặp shop', context: { listingId: String(l._id) } });
    expect(r.body.message.cards.some((c) => c.type === 'handoff')).toBe(true);
    const t = await api.get('/api/v1/seller/tickets').set(shop.auth);
    expect(t.body.open).toBeGreaterThanOrEqual(1);
    const ans = await api.post(`/api/v1/seller/tickets/${t.body.items[0].id}/reply`).set(shop.auth).send({ answer: 'Bạn gửi video lỗi, shop đổi mới trong 7 ngày.' });
    expect(ans.status).toBe(200); expect((await SupportTicket.findById(t.body.items[0].id).lean()).status).toBe('ANSWERED');
  });
  it('answers product usage from data when the model quota is exhausted', async () => {
    const l = await Listing.findOne({ sellerId: seller._id, code: 'LST-9001' }).lean();
    setProvider({ name: 'f', model: 'f', configured: true, async generate() { throw new AiError('QUOTA_EXCEEDED', 'q', { httpStatus: 429, retryable: true }); } });
    const r = await api.post('/api/v1/ai/chat').send({ message: 'Hướng dẫn cách dùng sản phẩm này', context: { listingId: String(l._id) } });
    expect(r.status).toBe(200); expect(r.body.message.mode).toBe('rules'); expect(r.body.message.content).toMatch(/Cách sử dụng/);
  });
});
