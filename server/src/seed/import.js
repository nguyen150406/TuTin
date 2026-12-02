import fs from 'node:fs';
import path from 'node:path';
import Papa from 'papaparse';
import bcrypt from 'bcryptjs';
import {
  Category, Product, Seller, Listing, Review, PriceSnapshot, SellerRiskEvent, Order, Policy, EvidenceSource, User, mongoose,
} from '../models/index.js';
import { norm } from '../utils/text.js';
import { viKeywords } from './glossary.js';
import { ensureDemoShop } from './demo-shop.js';
import { ensureFraudLab } from './fraud-lab.js';

const bool = (v) => v === true || ['true', '1', 'yes', 'True', 'TRUE'].includes(String(v));
const num = (v, d = 0) => (v === '' || v == null || Number.isNaN(Number(v)) ? d : Number(v));
const date = (v) => (v ? new Date(v) : undefined);
const json = (v, d = {}) => { if (!v) return d; try { return typeof v === 'string' ? JSON.parse(v) : v; } catch { return d; } };

export const parseCsv = (text) => Papa.parse(text, { header: true, skipEmptyLines: true }).data;

export function loadDatasetFromDir(dir) {
  const rd = (f) => fs.readFileSync(path.join(dir, f), 'utf8');
  const has = (f) => fs.existsSync(path.join(dir, f));
  if (!has('products.csv')) throw new Error(`Seed files not found in ${dir}. Run "npm run seed:generate" first.`);
  return {
    categories: JSON.parse(rd('categories.json')), products: parseCsv(rd('products.csv')), sellers: parseCsv(rd('sellers.csv')),
    listings: parseCsv(rd('listings.csv')), reviews: parseCsv(rd('reviews.csv')), orders: parseCsv(rd('orders.csv')),
    orderItems: parseCsv(rd('order_items.csv')), priceHistory: parseCsv(rd('price_history.csv')), events: parseCsv(rd('seller_risk_events.csv')),
    policies: JSON.parse(rd('policies.json')), manifest: has('sources_manifest.csv') ? parseCsv(rd('sources_manifest.csv')) : [],
  };
}

const upsertOps = (rows, key, mapFn) => rows.map((row) => { const doc = mapFn(row); return { updateOne: { filter: { [key]: doc[key] }, update: { $set: doc }, upsert: true } }; });

export function productDoc(row) {
  const specs = json(row.specifications_json);
  const verified = bool(row.specs_verified);
  const catName = row.category_slug;
  return {
    sku: row.sku, name: row.name, brand: row.brand, model: row.model, categorySlug: row.category_slug, description: row.description,
    specifications: specs, unverifiedSpecs: verified ? [] : Object.keys(specs), imageUrl: row.image_url || `/api/v1/img/${row.sku}.svg`, imageCredit: row.image_credit || undefined, imageSource: row.image_source || undefined, imageLicense: row.image_license || undefined,
    officialProductUrl: row.official_product_url || undefined, warrantyMonths: num(row.warranty_months),
    searchNorm: norm(`${row.name} ${viKeywords(row.name)} ${row.brand} ${row.model} ${catName} ${row.description || ''}`), isSynthetic: row.is_synthetic === undefined ? true : bool(row.is_synthetic),
    dataSource: row.data_source, sourceLicense: row.source_license, lastVerifiedAt: date(row.last_verified_at),
  };
}

/** Idempotent import. Safe to run repeatedly (upserts by natural keys). */
export async function importDataset(ds) {
  const counts = {};
  if (ds.categories?.length) await Category.bulkWrite(upsertOps(ds.categories, 'slug', (c) => ({ slug: c.slug, name: c.name, icon: c.icon, description: c.description, order: num(c.order) })));
  if (ds.products?.length) await Product.bulkWrite(upsertOps(ds.products, 'sku', productDoc));
  if (ds.sellers?.length) {
    await Seller.bulkWrite(upsertOps(ds.sellers, 'code', (s) => ({
      code: s.seller_code, displayName: s.display_name, description: s.description, sellerType: s.seller_type, verificationStatus: s.verification_status,
      joinedAt: date(s.created_at), completedOrderCount: num(s.completed_order_count), cancelRate: num(s.cancel_rate), refundRate: num(s.refund_rate),
      complaintRate: num(s.complaint_rate), responseRate: num(s.response_rate), isSynthetic: bool(s.is_synthetic),
    })));
  }
  const prod = new Map((await Product.find({}, 'sku').lean()).map((p) => [p.sku, p._id]));
  const sel = new Map((await Seller.find({}, 'code').lean()).map((s) => [s.code, s._id]));
  if (ds.listings?.length) {
    const rows = ds.listings.filter((l) => prod.has(l.sku) && sel.has(l.seller_code));
    await Listing.bulkWrite(upsertOps(rows, 'code', (l) => ({
      code: l.listing_code, productId: prod.get(l.sku), sellerId: sel.get(l.seller_code), listingTitle: l.listing_title, listedAt: date(l.created_at), soldCount: num(l.sold_count),
      claimedSpecs: json(l.claimed_specs), sellerNote: l.seller_note || '', priceVnd: num(l.price_vnd), originalPriceVnd: num(l.original_price_vnd, num(l.price_vnd)),
      stockQuantity: num(l.stock_quantity), condition: l.condition || 'NEW', shippingFeeVnd: num(l.shipping_fee_vnd), returnPolicy: l.return_policy,
      status: l.listing_status || 'ACTIVE', isSynthetic: l.is_synthetic === undefined ? true : bool(l.is_synthetic), scenarioLabel: l.scenario_label || undefined,
    })));
  }
  const lst = new Map((await Listing.find({}, 'code').lean()).map((l) => [l.code, l._id]));
  if (ds.reviews?.length) {
    const rows = ds.reviews.filter((x) => prod.has(x.sku));
    await Review.bulkWrite(upsertOps(rows, 'code', (x) => ({
      code: x.review_code, productId: prod.get(x.sku), sellerId: sel.get(x.seller_code), listingId: lst.get(x.listing_code), authorAlias: x.author_alias,
      rating: num(x.rating, 3), text: x.review_text, reviewDate: date(x.review_date), verifiedPurchase: bool(x.verified_purchase), helpfulCount: num(x.helpful_count),
      isSynthetic: bool(x.is_synthetic), scenarioLabel: x.scenario_label || undefined,
    })));
  }
  if (ds.priceHistory?.length && (await PriceSnapshot.estimatedDocumentCount()) === 0) {
    await PriceSnapshot.insertMany(ds.priceHistory.filter((p) => prod.has(p.sku)).map((p) => ({
      productId: prod.get(p.sku), listingId: lst.get(p.listing_code), sellerId: sel.get(p.seller_code), priceVnd: num(p.price_vnd), observedAt: date(p.observed_at),
      sourceType: p.source_type, sourceReference: p.source_reference,
    })));
  }
  if (ds.events?.length) {
    await SellerRiskEvent.bulkWrite(upsertOps(ds.events.filter((e) => sel.has(e.seller_code)), 'code', (e) => ({
      code: e.event_code, sellerId: sel.get(e.seller_code), eventType: e.event_type, severity: e.severity, eventDate: date(e.event_date),
      description: e.description, evidenceReference: e.evidence_reference, isSynthetic: bool(e.is_synthetic),
    })));
  }
  if (ds.orders?.length) {
    const items = new Map();
    for (const it of ds.orderItems || []) { if (!items.has(it.order_code)) items.set(it.order_code, []); items.get(it.order_code).push(it); }
    const listingInfo = new Map((await Listing.find({}, 'code productId sellerId listingTitle').populate('sellerId', 'displayName').lean()).map((l) => [l.code, l]));
    await Order.bulkWrite(upsertOps(ds.orders, 'code', (o) => ({
      code: o.order_code, buyerAlias: o.buyer_alias, status: o.status, subtotalVnd: num(o.subtotal_vnd), shippingTotalVnd: num(o.shipping_total_vnd), totalVnd: num(o.total_vnd),
      placedAt: date(o.placed_at), isSynthetic: true,
      items: (items.get(o.order_code) || []).filter((it) => listingInfo.has(it.listing_code)).map((it) => { const li = listingInfo.get(it.listing_code); return {
        listingId: li._id, productId: li.productId, sellerId: li.sellerId?._id, nameSnapshot: li.listingTitle, sellerNameSnapshot: li.sellerId?.displayName,
        priceSnapshot: num(it.price_vnd), shippingFeeSnapshot: num(it.shipping_fee_vnd), quantity: num(it.quantity, 1),
      }; }),
    })));
  }
  if (ds.policies?.length) await Policy.bulkWrite(upsertOps(ds.policies, 'slug', (p) => ({ slug: p.slug, topic: p.topic, title: p.title, body: p.body, searchNorm: norm(`${p.title} ${p.body} ${p.topic}`), isSynthetic: true })));
  if (ds.manifest?.length) await EvidenceSource.bulkWrite(upsertOps(ds.manifest, 'sourceId', (m) => ({
    sourceId: m.source_id, sourceUrl: m.source_url, sourceName: m.source_name, retrievedAt: date(m.retrieved_at), dataType: m.data_type,
    licenseOrPermission: m.license_or_permission, usageNotes: m.usage_notes, contentHash: m.content_hash,
  })));
  for (const [name, m] of Object.entries({ Category, Product, Seller, Listing, Review, PriceSnapshot, SellerRiskEvent, Order, Policy })) counts[name] = await m.estimatedDocumentCount();
  return counts;
}

export const DEMO_PASSWORD = 'Demo@12345';
export async function ensureDemoUsers() {
  const hash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const seller = await Seller.findOne({ code: 'SLR-001' });
  const defs = [
    { email: 'buyer@trustmart.demo', name: 'Người mua Demo', role: 'buyer', budget: { monthlyVnd: 3000000, notes: 'Ngân sách demo' } },
    { email: 'seller@trustmart.demo', name: 'Người bán Demo', role: 'seller', sellerId: seller?._id },
    { email: 'admin@trustmart.demo', name: 'Quản trị Demo', role: 'admin' },
  ];
  for (const d of defs) await User.updateOne({ email: d.email }, { $setOnInsert: { ...d, passwordHash: hash, isSynthetic: true } }, { upsert: true });
  await ensureDemoOrders();
  await ensureDemoShop(); // Seller Center demo shop (shop@trustmart.demo): 24 listings, order history, reviews
  await ensureFraudLab(); // Trust & Safety lab: synthetic fraudulent + innocent-lookalike shops/buyers with ground truth
}

/** Two demo orders for the demo buyer: one inside the 7-day return window, one outside it. */
export async function ensureDemoOrders() {
  const buyer = await User.findOne({ email: 'buyer@trustmart.demo' });
  if (!buyer) return;
  // demo orders are already delivered (a return needs the parcel in hand); upgrade databases seeded when they were PAID
  await Order.updateMany({ userId: buyer._id, code: { $in: ['DEMO-BUYER-A', 'DEMO-BUYER-B'] }, status: 'PAID' }, { $set: { status: 'COMPLETED' } });
  if (await Order.countDocuments({ userId: buyer._id })) return;
  const pick = async (cat, n) => (await Listing.find({ status: 'ACTIVE', stockQuantity: { $gt: 5 } }).populate('productId', 'name categorySlug').populate('sellerId', 'displayName').lean())
    .filter((l) => l.productId?.categorySlug === cat && !l.scenarioLabel).slice(n, n + 1)[0];
  const defs = [['fashion', 0, 1, 'DEMO-BUYER-A'], ['audio', 0, 10, 'DEMO-BUYER-B']];
  for (const [cat, n, daysAgo, code] of defs) {
    const l = await pick(cat, n); if (!l) continue;
    const sub = l.priceVnd; const total = sub + l.shippingFeeVnd;
    await Order.create({ code, userId: buyer._id, status: 'COMPLETED', placedAt: new Date(Date.now() - daysAgo * 86400000), isSynthetic: true, subtotalVnd: sub, shippingTotalVnd: l.shippingFeeVnd, totalVnd: total,
      shippingAddress: { fullName: 'Người mua Demo', phone: '0900000000', line: 'Địa chỉ giả lập' },
      items: [{ listingId: l._id, productId: l.productId._id, sellerId: l.sellerId._id, nameSnapshot: l.productId.name, sellerNameSnapshot: l.sellerId.displayName, priceSnapshot: l.priceVnd, shippingFeeSnapshot: l.shippingFeeVnd, quantity: 1 }] });
  }
}

export async function resetDatabase() {
  const cols = await mongoose.connection.db.collections();
  for (const c of cols) await c.drop().catch(() => {});
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes().catch(() => m.init())));
}

export async function seedIfEmpty(dir) {
  if ((await Product.estimatedDocumentCount()) > 0) return null;
  const counts = await importDataset(loadDatasetFromDir(dir));
  await ensureDemoUsers();
  return counts;
}
