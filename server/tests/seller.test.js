import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { bootstrap, disconnectDb, loginAs, registerUser } from './helpers.js';
import { setProvider, AiError } from '../src/ai/provider.js';
import { Listing, Review, Order, Seller } from '../src/models/index.js';
import { DEMO_SHOP_CODE, DEMO_SHOP_EMAIL, refreshDemoShopDates } from '../src/seed/demo-shop.js';
import { parseHorizon, sellerIntent } from '../src/ai/seller-runner.js';
import { forecastInventory } from '../src/services/seller-analytics.js';

let api; let shop; let seller;
beforeAll(async () => {
  ({ api } = await bootstrap());
  shop = await loginAs(api, DEMO_SHOP_EMAIL);
  seller = await Seller.findOne({ code: DEMO_SHOP_CODE }).lean();
});
afterAll(disconnectDb);
beforeEach(() => setProvider(null));

const usage = { inputTokens: 10, outputTokens: 10 };
function scripted(steps) {
  const queue = [...steps]; const calls = [];
  return { name: 'fake', model: 'fake', configured: true, calls, async generate(req) {
    calls.push(req); let s = queue.shift(); if (typeof s === 'function') s = s(req); if (!s) throw new Error('exhausted'); if (s instanceof Error) throw s;
    if (s.calls) return { text: '', functionCalls: s.calls, modelContent: { role: 'model', parts: s.calls.map((c) => ({ functionCall: { name: c.name, args: c.args } })) }, usage };
    return { text: s.text, functionCalls: [], modelContent: { role: 'model', parts: [{ text: s.text }] }, usage };
  } };
}

describe('Demo shop seed', () => {
  it('has one shop account with >=20 listings, each with price, stock, sold count, description and >=20 varied reviews', async () => {
    expect(shop.user.role).toBe('seller');
    const listings = await Listing.find({ sellerId: seller._id }).lean();
    expect(listings.length).toBeGreaterThanOrEqual(20);
    for (const l of listings) {
      expect(l.priceVnd).toBeGreaterThan(0); expect(l.description.length).toBeGreaterThan(20); expect(l.soldCount).toBeGreaterThan(0);
      expect(await Review.countDocuments({ listingId: l._id })).toBeGreaterThanOrEqual(20);
    }
    const stars = await Review.aggregate([{ $match: { sellerId: seller._id } }, { $group: { _id: '$rating', n: { $sum: 1 } } }]);
    expect(stars.length).toBe(5);
    for (const s of stars) expect(s.n).toBeGreaterThanOrEqual(20); // at least 20 reviews for every star level
    expect(new Set((await Review.find({ sellerId: seller._id }, 'text').lean()).map((r) => r.text)).size).toBeGreaterThan(200);
    expect(await Order.countDocuments({ 'items.sellerId': seller._id })).toBeGreaterThan(1000);
  });

  it('forecast covers every stock situation and recommends quantities from sales history', async () => {
    const fc = await forecastInventory(seller._id, { horizonDays: 30 });
    const statuses = new Set(fc.items.map((x) => x.status));
    for (const s of ['OUT_OF_STOCK', 'CRITICAL', 'LOW', 'OK', 'OVERSTOCK']) expect(statuses).toContain(s);
    const crit = fc.items.find((x) => x.status === 'CRITICAL');
    expect(crit.reorderQty).toBe(Math.max(0, crit.targetStock - crit.stockQuantity));
    expect(crit.recommendedQty).toBeGreaterThan(0);
    const q = fc.items.find((x) => x.cautions.some((c) => /đánh giá thấp/.test(c)));
    expect(q).toBeTruthy(); // the quality-issue listing is flagged
    if (q.reorderQty > 0) expect(q.recommendedQty).toBeLessThan(q.reorderQty);
    const longer = await forecastInventory(seller._id, { horizonDays: 60 });
    expect(longer.summary.totalRecommendedUnits).toBeGreaterThan(fc.summary.totalRecommendedUnits);
  });

  it('date refresh is a no-op on the same day', async () => {
    expect(await refreshDemoShopDates({ force: true })).toBe(0);
  });
});

describe('Seller Center API', () => {
  it('overview / products / product detail / orders / reviews', async () => {
    const ov = await api.get('/api/v1/seller/overview').set(shop.auth);
    expect(ov.status).toBe(200); expect(ov.body.overview.current.revenueVnd).toBeGreaterThan(0); expect(ov.body.overview.series.length).toBe(90);
    const pr = await api.get('/api/v1/seller/products').set(shop.auth);
    expect(pr.body.items.length).toBeGreaterThanOrEqual(20); expect(pr.body.items[0].forecast.status).toBeTruthy();
    const d = await api.get(`/api/v1/seller/products/${pr.body.items[0].id}`).set(shop.auth);
    expect(d.status).toBe(200); expect(d.body.series.length).toBe(90); expect(d.body.reviews.total).toBeGreaterThanOrEqual(20);
    const od = await api.get('/api/v1/seller/orders?status=PAID').set(shop.auth);
    expect(od.body.items.every((o) => o.status === 'PAID')).toBe(true);
    const rv = await api.get('/api/v1/seller/reviews?rating=1').set(shop.auth);
    expect(rv.body.items.every((x) => x.rating === 1)).toBe(true); expect(rv.body.distribution['1']).toBe(rv.body.total);
    const rep = await api.post(`/api/v1/seller/reviews/${rv.body.items[0].id}/reply`).set(shop.auth).send({ text: 'Shop xin lỗi bạn, vui lòng nhắn mã đơn để được đổi mới.' });
    expect(rep.status).toBe(200);
  });

  it('other sellers cannot read the demo shop data', async () => {
    const other = await registerUser(api, 'seller');
    const l = await Listing.findOne({ sellerId: seller._id }).lean();
    expect((await api.get(`/api/v1/seller/products/${l._id}`).set(other.auth)).status).toBe(404);
    const buyer = await registerUser(api);
    expect((await api.get('/api/v1/seller/overview').set(buyer.auth)).status).toBe(403);
  });
});

describe('Seller AI agent', () => {
  it('parses horizons and intents', () => {
    expect(parseHorizon('cần nhập bao nhiêu để bán trong 1 tháng')).toBe(30);
    expect(parseHorizon('đủ bán 2 tuần')).toBe(14);
    expect(parseHorizon('trong 45 ngày tới')).toBe(45);
    expect(sellerIntent('Những sản phẩm nào sắp hết hàng và cần nhập số lượng bao nhiêu để bán tiếp trong 1 tháng')).toBe('restock');
    expect(sellerIntent('khách đang chê gì nhiều nhất')).toBe('reviews');
    expect(sellerIntent('doanh thu tháng này thế nào')).toBe('revenue');
  });

  it('LLM path: agent calls the forecast tool and answers with server numbers', async () => {
    const p = scripted([
      { calls: [{ name: 'seller_forecast_inventory', args: { horizon_days: 30, scope: 'at_risk' } }] },
      (req) => { const res = req.contents.at(-1).parts[0].functionResponse.response.result; const x = res.items[0]; return { text: `Cần nhập ${x.recommended_qty} cho ${x.name} (${x.listing_code}).` }; },
    ]);
    setProvider(p);
    const r = await api.post('/api/v1/seller/ai/chat').set(shop.auth).send({ message: 'Những sản phẩm nào sắp hết hàng và cần nhập bao nhiêu để bán tiếp trong 1 tháng?' });
    expect(r.status).toBe(200); expect(r.body.message.mode).toBe('ai');
    expect(r.body.message.content).toMatch(/LST-9\d{3}/);
    expect(r.body.message.cards[0].type).toBe('seller_inventory'); expect(r.body.message.steps[0].label).toMatch(/tồn kho/);
    // the seller agent only gets seller tools
    expect(p.calls[0].tools.map((t) => t.name).every((n) => n.startsWith('seller_'))).toBe(true);
    const list = await api.get('/api/v1/seller/ai/conversations').set(shop.auth);
    expect(list.body.items.length).toBe(1);
  });

  it('falls back to rule-based analysis when the LLM quota is exhausted', async () => {
    setProvider(scripted([new AiError('QUOTA_EXCEEDED', 'quota', { httpStatus: 429, retryable: true })]));
    const r = await api.post('/api/v1/seller/ai/chat').set(shop.auth).send({ message: 'Những sản phẩm nào sắp hết hàng và cần nhập số lượng bao nhiêu để bán tiếp trong 1 tháng?' });
    expect(r.status).toBe(200); expect(r.body.message.mode).toBe('rules'); expect(r.body.message.fallbackReason).toBe('QUOTA_EXCEEDED');
    expect(r.body.message.content).toMatch(/Nên nhập/); expect(r.body.message.cards[0].type).toBe('seller_inventory');
    for (const msg of ['Khách đang chê gì?', 'Doanh thu 30 ngày thế nào?', 'Có bao nhiêu đơn cần giao?', 'Giá của tôi có cạnh tranh không?', 'Hàng nào tồn nhiều bán chậm?', 'Hôm nay shop cần làm gì?']) {
      setProvider({ name: 'none', model: 'none', configured: false, generate: async () => { throw new Error('no'); } });
      const x = await api.post('/api/v1/seller/ai/chat').set(shop.auth).send({ message: msg });
      expect(x.status).toBe(200); expect(x.body.message.content.length).toBeGreaterThan(80);
    }
  });
});
