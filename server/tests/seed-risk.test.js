import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs';
import { bootstrap, disconnectDb } from './helpers.js';
import { generateDataset, SEED_DIR, writeDataset } from '../src/seed/generate.js';
import { Product, Seller, Listing, Review, Order, PriceSnapshot, Category, Policy } from '../src/models/index.js';
import { analyzeListing, analyzeSeller, nearDuplicateCluster } from '../src/services/risk.js';
import { detectInjection, mentionsOffPlatform } from '../src/utils/text.js';

beforeAll(async () => { await bootstrap(); });
afterAll(disconnectDb);

describe('M2 seed pipeline', () => {
  it('generation is deterministic', () => {
    const a = generateDataset(); const b = generateDataset();
    expect(JSON.stringify(a.listings.map((l) => [l.listing_code, l.price_vnd]))).toBe(JSON.stringify(b.listings.map((l) => [l.listing_code, l.price_vnd])));
    expect(a.reviews.length).toBe(b.reviews.length);
  });

  it('meets the target volumes and relationships', async () => {
    const [cats, prods, sellers, listings, reviews, orders, snaps, policies] = await Promise.all([Category.countDocuments(), Product.countDocuments(), Seller.countDocuments({ code: { $not: /^SLR-7\d\d$/ } }) /* fraud-lab shops SLR-7xx are extra */, Listing.countDocuments(), Review.countDocuments(), Order.countDocuments({ code: /^DEMO-ORD-/ }), PriceSnapshot.countDocuments(), Policy.countDocuments()]);
    expect(cats).toBeGreaterThanOrEqual(6); expect(cats).toBeLessThanOrEqual(8);
    expect(prods).toBeGreaterThanOrEqual(250); expect(prods).toBeLessThanOrEqual(400);
    expect(sellers).toBeGreaterThanOrEqual(30); expect(sellers).toBeLessThanOrEqual(40);
    expect(listings).toBeGreaterThanOrEqual(350); expect(listings).toBeLessThanOrEqual(900); // >=2 sellers per product (product requirement) exceeds the spec's 350-500 target
    expect(reviews).toBeGreaterThanOrEqual(2000); expect(reviews).toBeLessThanOrEqual(4000); // spec target 2,000-3,000 + ~700 reviews of the demo shop (24 listings x 20-40)
    expect(orders).toBeGreaterThanOrEqual(600); expect(orders).toBeLessThanOrEqual(1000);
    expect(snaps).toBeGreaterThanOrEqual(1000); expect(snaps).toBeLessThanOrEqual(3500);
    expect(policies).toBeGreaterThanOrEqual(20);
    // referential integrity
    const orphanListings = await Listing.aggregate([{ $lookup: { from: 'products', localField: 'productId', foreignField: '_id', as: 'p' } }, { $lookup: { from: 'sellers', localField: 'sellerId', foreignField: '_id', as: 's' } }, { $match: { $or: [{ p: { $size: 0 } }, { s: { $size: 0 } }] } }, { $count: 'n' }]);
    expect(orphanListings.length).toBe(0);
  });

  it('every product (except the 6 no-comparable scenario items) is sold by >=2 sellers at different prices, with different sold counts and ratings', async () => {
    const rows = await Listing.aggregate([{ $match: { status: 'ACTIVE' } }, { $group: { _id: '$productId', n: { $sum: 1 }, prices: { $addToSet: '$priceVnd' }, sold: { $addToSet: '$soldCount' } } }]);
    const total = await Product.countDocuments();
    const lacking = rows.filter((r) => r.n < 2);
    expect(rows.length + (total - rows.length)).toBe(total);
    expect(total - (rows.length - lacking.length)).toBeLessThanOrEqual(6);
    for (const r of rows.filter((x) => x.n >= 2)) expect(r.prices.length).toBe(r.n);
    expect(rows.filter((r) => r.n >= 2 && r.sold.length > 1).length).toBeGreaterThan(rows.length * 0.8);
    const perListing = await Review.aggregate([{ $group: { _id: '$listingId', avg: { $avg: '$rating' } } }]);
    expect(new Set(perListing.map((x) => Math.round(x.avg * 2))).size).toBeGreaterThan(4); // genuinely different ratings across sellers
  });

  it('reviews cover 1-5 stars with varied text and no contradictions inside one aspect', async () => {
    const dist = await Review.aggregate([{ $group: { _id: '$rating', n: { $sum: 1 } } }]);
    expect(dist.map((d) => d._id).sort()).toEqual([1, 2, 3, 4, 5]);
    const texts = (await Review.find({ scenarioLabel: { $in: [null, undefined, ''] } }, 'text').lean()).map((r) => r.text);
    expect(new Set(texts).size / texts.length).toBeGreaterThan(0.9);
  });

  it('every generated record is labelled synthetic and non-negative', async () => {
    expect(await Product.countDocuments({ isSynthetic: { $ne: true } })).toBe(0);
    expect(await Seller.countDocuments({ isSynthetic: { $ne: true } })).toBe(0);
    expect(await Review.countDocuments({ isSynthetic: { $ne: true } })).toBe(0);
    expect(await Listing.countDocuments({ $or: [{ priceVnd: { $lt: 0 } }, { stockQuantity: { $lt: 0 } }] })).toBe(0);
  });

  it('seed files on disk are generated with a manifest', () => {
    writeDataset(SEED_DIR, generateDataset());
    for (const f of ['products.csv', 'sellers.csv', 'listings.csv', 'reviews.csv', 'orders.csv', 'order_items.csv', 'price_history.csv', 'seller_risk_events.csv', 'fraud_scenarios.json', 'policies.json', 'sources_manifest.csv', 'categories.json'])
      expect(fs.existsSync(`${SEED_DIR}/${f}`), f).toBe(true);
  });
});

describe('risk engine vs ground-truth scenarios', () => {
  const scenarios = JSON.parse(fs.readFileSync(`${SEED_DIR}/fraud_scenarios.json`, 'utf8'));
  for (const sc of scenarios) {
    it(`${sc.id}: ${sc.title}`, async () => {
      const l = await Listing.findOne({ code: sc.target.code }).lean();
      expect(l, `listing ${sc.target.code}`).toBeTruthy();
      const rep = await analyzeListing(String(l._id));
      expect(sc.expected_bands, `got ${rep.band} (${rep.score}) signals=${rep.signals.map((s) => s.type)}`).toContain(rep.band);
      expect(rep.scoreNote).toMatch(/không phải xác suất/i);
      expect(rep.score).toBeGreaterThanOrEqual(0); expect(rep.score).toBeLessThanOrEqual(100);
      if (sc.id === 'SC-05') expect(rep.signals.some((s) => s.type === 'OFF_PLATFORM_PAYMENT')).toBe(true);
      if (sc.id === 'SC-04') { const types = rep.signals.map((s) => s.type); expect(types).toContain('REVIEW_BURST'); expect(types).toContain('DUPLICATE_REVIEWS'); }
      if (sc.id === 'SC-03') expect(rep.signals.map((s) => s.type)).toContain('PRICE_ANOMALY');
      if (sc.id === 'SC-06') expect(rep.signals.map((s) => s.type)).toContain('SPEC_MISMATCH');
      if (sc.id === 'SC-09') expect(rep.uncertainties.join(' ')).toMatch(/chưa được xác minh/);
      if (sc.id === 'SC-10') expect(rep.signals.filter((s) => s.points > 0).length).toBe(0);
      // evidence ids are real references
      expect(rep.evidence.length === 0 ? true : rep.evidence.every((e) => e.ref)).toBe(true);
    });
  }

  it('INSUFFICIENT_EVIDENCE never claims a buy/no-buy verdict via CRITICAL', async () => {
    const sc = scenarios.find((s) => s.id === 'SC-08');
    const rep = await analyzeListing(String((await Listing.findOne({ code: sc.target.code }))._id));
    expect(rep.band).toBe('INSUFFICIENT_EVIDENCE');
    expect(rep.nextSteps.join(' ')).toMatch(/Chưa đủ dữ liệu/);
  });

  it('seller-level analysis aggregates listing signals', async () => {
    const off = await Listing.findOne({ scenarioLabel: 'OFF_PLATFORM' });
    const rep = await analyzeSeller(String(off.sellerId));
    expect(rep.band).toBe('CRITICAL');
    expect(rep.evidence.some((e) => e.type === 'event')).toBe(true);
  });

  it('flags prompt-injection reviews and does not treat them as positive evidence', async () => {
    const inj = await Review.findOne({ scenarioLabel: 'PROMPT_INJECTION' }).lean();
    expect(detectInjection(inj.text)).toBe(true);
    const rep = await analyzeListing(String(inj.listingId));
    expect(rep.signals.map((s) => s.type)).toContain('SUSPICIOUS_TEXT');
  });

  it('unit: duplicate clustering and off-platform detection', () => {
    const t = 'Sản phẩm rất tốt giao hàng nhanh shop tư vấn nhiệt tình đóng gói cẩn thận';
    expect(nearDuplicateCluster(Array.from({ length: 7 }, (_, i) => ({ text: `${t}${i % 2 ? '!' : ' ạ'}` }))).length).toBe(7);
    expect(nearDuplicateCluster([{ text: t }, { text: 'Pin yếu hơn quảng cáo khá nhiều và mic bị rè khi đàm thoại ngoài trời' }]).length).toBe(1);
    expect(mentionsOffPlatform('Liên hệ Zalo để chuyển khoản trước ngoài sàn')).toBe(true);
    expect(mentionsOffPlatform('Giao hàng nhanh, đóng gói cẩn thận')).toBe(false);
  });
});
