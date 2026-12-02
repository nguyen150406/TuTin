// Seller dashboard + admin dashboard + data import
import { Router } from 'express';
import { z } from 'zod';
import Papa from 'papaparse';
import { Product, Listing, Seller, User, Order, Review, RiskFeedback, AuditLog, AiRun, EvidenceSource, Category, audit } from '../models/index.js';
import { authRequired, requireRole, validate } from '../middleware/auth.js';
import { HttpError } from '../services/orders.js';
import { isId } from '../services/catalog.js';
import { productDoc } from '../seed/import.js';
import { refreshDemoShopDates } from '../seed/demo-shop.js';
import { forecastInventory, shopOverview, productPerformance, reviewInsights, orderOverview, listingDetail } from '../services/seller-analytics.js';
import { runSellerChat } from '../ai/seller-runner.js';
import { aiPoolStatus } from '../ai/provider.js';
import { runReconciliation, latestRun, publicRun } from '../services/reconcile.js';
import { CHANNELS, SAMPLES, buildSampleFile, defaultPeriod } from '../services/reconcile-data.js';
import { AiConversation, AiMessage, MediaAsset, SupportTicket, ReconciliationRun, mongoose } from '../models/index.js';
import { imageOk } from './ai.js';
import { generateListingDraft, checkCompliance, CATEGORY_SLUGS } from '../services/listing-content.js';
import crypto from 'node:crypto';

export const sellerRouter = Router();
export const adminRouter = Router();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// ---------------- seller ----------------
sellerRouter.use(authRequired, requireRole('seller')); // Seller Center is for shop owners only (admins oversee shops via Trust & Safety)
sellerRouter.use((_req, _res, next) => { refreshDemoShopDates().catch(() => {}).finally(() => next()); }); // keeps the demo shop's history anchored at "today" (throttled)
const mySeller = async (req) => {
  if (!req.user.sellerId) throw new HttpError(400, 'NO_SELLER_PROFILE', 'Tài khoản này chưa gắn với gian hàng.');
  return Seller.findById(req.user.sellerId);
};
const sid = (req) => { if (!req.user.sellerId) throw new HttpError(400, 'NO_SELLER_PROFILE', 'Tài khoản này chưa gắn với gian hàng.'); return new mongoose.Types.ObjectId(String(req.user.sellerId)); };
const intQ = (v, d, min, max) => Math.min(max, Math.max(min, Number.parseInt(v, 10) || d));
const ORDER_STATUSES = ['PENDING_PAYMENT', 'PAID', 'PAYMENT_FAILED', 'CANCELLED', 'COMPLETED', 'REFUNDED'];

// ---- Seller Center analytics (all numbers computed server-side) ----
sellerRouter.get('/overview', wrap(async (req, res) => {
  const s = await mySeller(req);
  const days = intQ(req.query.days, 30, 7, 90);
  const [ov, fc, perf] = await Promise.all([shopOverview(s._id, { days }), forecastInventory(s._id, { horizonDays: 30 }), productPerformance(s._id, { days, sort: 'revenue', limit: 5 })]);
  res.json({
    seller: { id: String(s._id), code: s.code, displayName: s.displayName, verificationStatus: s.verificationStatus, sellerType: s.sellerType, joinedAt: s.joinedAt, completedOrderCount: s.completedOrderCount, responseRate: s.responseRate, cancelRate: s.cancelRate, description: s.description },
    overview: ov, inventory: { summary: fc.summary, alerts: fc.items.filter((x) => x.severity >= 2).slice(0, 8) }, topProducts: perf.items,
  });
}));
sellerRouter.get('/products', wrap(async (req, res) => {
  const id = sid(req);
  const days = intQ(req.query.days, 30, 7, 90);
  const [perf, fc] = await Promise.all([productPerformance(id, { days, sort: 'revenue', limit: 500 }), forecastInventory(id, { horizonDays: intQ(req.query.horizon, 30, 7, 180) })]);
  const f = new Map(fc.items.map((x) => [x.id, x]));
  res.json({ days, summary: fc.summary, items: perf.items.map((p) => ({ ...p, forecast: f.get(p.id) })) });
}));
sellerRouter.get('/products/:id', wrap(async (req, res) => {
  const d = isId(req.params.id) ? await listingDetail(sid(req), req.params.id) : null;
  if (!d) throw new HttpError(404, 'LISTING_NOT_FOUND', 'Không tìm thấy niêm yết của bạn.');
  res.json(d);
}));
sellerRouter.get('/forecast', wrap(async (req, res) => res.json(await forecastInventory(sid(req), { horizonDays: intQ(req.query.horizon, 30, 1, 180), leadTimeDays: req.query.lead ? intQ(req.query.lead, 7, 1, 90) : undefined }))));
sellerRouter.get('/orders', wrap(async (req, res) => {
  const id = sid(req);
  const page = intQ(req.query.page, 1, 1, 1000); const limit = intQ(req.query.limit, 20, 5, 50);
  const q = { 'items.sellerId': id };
  if (ORDER_STATUSES.includes(String(req.query.status))) q.status = String(req.query.status);
  if (isId(req.query.listingId)) q['items.listingId'] = new mongoose.Types.ObjectId(String(req.query.listingId));
  const [items, total, counts, summary] = await Promise.all([
    Order.find(q).sort({ placedAt: -1 }).skip((page - 1) * limit).limit(limit).lean(), Order.countDocuments(q),
    Order.aggregate([{ $match: { 'items.sellerId': id } }, { $group: { _id: '$status', n: { $sum: 1 } } }]), orderOverview(id, { days: 30 }),
  ]);
  res.json({
    page, limit, total, statusCounts: Object.fromEntries(counts.map((c) => [c._id, c.n])), summary: { needsAction: summary.needsAction, cancelRate: summary.cancelRate, refundRate: summary.refundRate },
    items: items.map((o) => {
      const mine = o.items.filter((it) => String(it.sellerId) === String(id));
      return { id: String(o._id), code: o.code, status: o.status, placedAt: o.placedAt, buyer: o.buyerAlias || o.shippingAddress?.fullName || 'Khách hàng TrustMart', place: o.shippingAddress?.line, isSynthetic: o.isSynthetic,
        items: mine.map((it) => ({ listingId: String(it.listingId), name: it.nameSnapshot, quantity: it.quantity, priceVnd: it.priceSnapshot })), totalVnd: mine.reduce((a, it) => a + it.priceSnapshot * it.quantity, 0) + (o.shippingTotalVnd || 0) };
    }),
  });
}));
sellerRouter.get('/reviews', wrap(async (req, res) => {
  const id = sid(req);
  const page = intQ(req.query.page, 1, 1, 1000); const limit = intQ(req.query.limit, 20, 5, 50);
  const base = { sellerId: id };
  if (isId(req.query.listingId)) base.listingId = new mongoose.Types.ObjectId(String(req.query.listingId));
  const q = { ...base };
  const rating = Number(req.query.rating); if (rating >= 1 && rating <= 5) q.rating = rating;
  if (req.query.replied === 'false') q['sellerReply.text'] = { $exists: false };
  const [items, total, dist, insights] = await Promise.all([
    Review.find(q).sort({ reviewDate: -1 }).skip((page - 1) * limit).limit(limit).populate({ path: 'listingId', select: 'code productId', populate: { path: 'productId', select: 'name imageUrl' } }).lean(),
    Review.countDocuments(q), Review.aggregate([{ $match: base }, { $group: { _id: '$rating', n: { $sum: 1 } } }]), reviewInsights(id, { limit: 0 }),
  ]);
  const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }; dist.forEach((c) => { distribution[c._id] = c.n; });
  res.json({
    page, limit, total, distribution, negativeThemes: insights.negativeThemes, positiveThemes: insights.positiveThemes, unansweredNegative: insights.unansweredNegative,
    items: items.map((x) => ({ id: String(x._id), code: x.code, rating: x.rating, text: x.text, author: x.authorAlias, date: x.reviewDate, verified: x.verifiedPurchase, helpful: x.helpfulCount, reply: x.sellerReply?.text ? x.sellerReply : null,
      listing: x.listingId ? { id: String(x.listingId._id), code: x.listingId.code, name: x.listingId.productId?.name, imageUrl: x.listingId.productId?.imageUrl } : null })),
  });
}));
sellerRouter.post('/reviews/:id/reply', validate(z.object({ text: z.string().trim().min(2).max(1000) })), wrap(async (req, res) => {
  const r = isId(req.params.id) ? await Review.findOne({ _id: req.params.id, sellerId: sid(req) }) : null;
  if (!r) throw new HttpError(404, 'REVIEW_NOT_FOUND', 'Không tìm thấy đánh giá của gian hàng.');
  r.sellerReply = { text: req.body.text, repliedAt: new Date() };
  await r.save();
  await audit(req.user._id, 'REVIEW_REPLIED', 'Review', r._id, {});
  res.json({ id: String(r._id), reply: r.sellerReply });
}));

// ---- AI listing content: photo -> draft -> seller edits -> confirm ----
export const imageSchema = z.object({ mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']), data: z.string().min(100).max(5_500_000).regex(/^[A-Za-z0-9+/]+={0,2}$/) });
const hintsSchema = z.object({ name: z.string().max(200).optional(), brand: z.string().max(80).optional(), priceVnd: z.number().int().min(0).max(1e10).optional(), notes: z.string().max(500).optional() }).default({});
export async function saveImage(userId, image) {
  if (!imageOk(image)) throw new HttpError(400, 'INVALID_IMAGE', 'Ảnh không hợp lệ hoặc không đúng định dạng JPEG/PNG/WebP.');
  const data = Buffer.from(image.data, 'base64');
  const m = await MediaAsset.create({ ownerId: userId, mimeType: image.mimeType, data, bytes: data.length });
  return { id: String(m._id), url: `/api/v1/media/${m._id}` };
}
async function draftFromImage(user, image, hints = {}, message = '') {
  const asset = await saveImage(user._id, image);
  const out = await generateListingDraft({ image, hints, message });
  return { ...out, image: asset };
}
sellerRouter.post('/ai/listing-draft', validate(z.object({ image: imageSchema, hints: hintsSchema })), wrap(async (req, res) => {
  sid(req);
  res.json(await draftFromImage(req.user, req.body.image, req.body.hints));
}));
const draftBody = z.object({
  title: z.string().trim().min(5).max(140), categorySlug: z.enum(CATEGORY_SLUGS), brand: z.string().max(80).optional().default(''), description: z.string().max(3000).default(''),
  attributes: z.record(z.string().max(40), z.string().max(120)).default({}), imageAssetId: z.string().optional(),
  priceVnd: z.number().int().min(1000).max(1e10), costPriceVnd: z.number().int().min(0).max(1e10).optional(), stockQuantity: z.number().int().min(0).max(100000),
  shippingFeeVnd: z.number().int().min(0).max(1e6).default(15000), leadTimeDays: z.number().int().min(1).max(90).default(7), acceptWarnings: z.boolean().default(false),
});
sellerRouter.post('/listings/check-content', validate(z.object({ title: z.string().max(300).default(''), description: z.string().max(5000).default(''), attributes: z.record(z.string(), z.string()).default({}) })), wrap(async (req, res) => res.json(checkCompliance(req.body))));
sellerRouter.post('/listings/from-draft', validate(draftBody), wrap(async (req, res) => {
  const s = await mySeller(req);
  const b = req.body;
  const comp = checkCompliance(b);
  if (comp.blocking) throw new HttpError(422, 'CONTENT_BLOCKED', 'Nội dung có từ ngữ vi phạm nghiêm trọng, cần sửa trước khi đăng.', comp.issues);
  if (comp.issues.some((i) => i.severity === 'HIGH') && !b.acceptWarnings) throw new HttpError(422, 'CONTENT_WARNINGS', 'Nội dung còn cảnh báo mức cao. Hãy sửa hoặc xác nhận vẫn đăng.', comp.issues);
  let imageUrl;
  if (b.imageAssetId && isId(b.imageAssetId)) { const m = await MediaAsset.findOne({ _id: b.imageAssetId, ownerId: req.user._id }, '_id').lean(); if (m) imageUrl = `/api/v1/media/${m._id}`; }
  const sku = `SL-${s.code.replace(/\W/g, '')}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const p = await Product.create({ ...productDoc({ sku, name: b.title, brand: b.brand, model: '', category_slug: b.categorySlug, description: b.description, specifications_json: JSON.stringify(b.attributes), is_synthetic: false, data_source: 'Người bán tạo (bản nháp AI, đã xác nhận)', source_license: 'Nội dung do người bán cung cấp' }), imageUrl: imageUrl || `/api/v1/img/${sku}.svg` });
  const l = await Listing.create({ code: `LST-U${Date.now().toString(36).toUpperCase()}`, productId: p._id, sellerId: s._id, listingTitle: b.title, description: b.description, listedAt: new Date(), priceVnd: b.priceVnd, originalPriceVnd: b.priceVnd, costPriceVnd: b.costPriceVnd, stockQuantity: b.stockQuantity, shippingFeeVnd: b.shippingFeeVnd, leadTimeDays: b.leadTimeDays, isSynthetic: false, status: 'ACTIVE' });
  await audit(req.user._id, 'LISTING_CREATED_FROM_AI_DRAFT', 'Listing', l._id, { code: l.code, complianceScore: comp.score, warnings: comp.issues.length });
  res.status(201).json({ listingId: String(l._id), code: l.code, productId: String(p._id), sku, compliance: comp });
}));

// ---- multi-marketplace financial reconciliation ----
sellerRouter.get('/reconciliation', wrap(async (req, res) => {
  const id = sid(req);
  const p = defaultPeriod();
  res.json({ latest: await latestRun(id), samples: Object.entries(SAMPLES).map(([key, v]) => ({ key, ...v })), channels: Object.entries(CHANNELS).map(([key, c]) => ({ key, name: c.name, feeNote: c.note, payoutLagDays: c.payoutLagDays })), defaultPeriod: p,
    history: (await ReconciliationRun.find({ sellerId: id }, 'createdAt summary files.name').sort({ createdAt: -1 }).limit(10).lean()).map((r) => ({ id: String(r._id), createdAt: r.createdAt, owedVnd: r.summary?.owedVnd, issueCount: r.summary?.issueCount, files: r.files.map((f) => f.name) })) });
}));
sellerRouter.get('/reconciliation/samples/:key', wrap(async (req, res) => {
  if (!SAMPLES[req.params.key]) throw new HttpError(404, 'NOT_FOUND', 'Không có file mẫu này.');
  const f = await buildSampleFile(sid(req), req.params.key);
  res.set('Content-Type', 'text/csv; charset=utf-8').set('Content-Disposition', `attachment; filename="${f.filename}"`).send(f.csv);
}));
const reconFile = z.object({ name: z.string().min(1).max(200), content: z.string().min(10).max(3_000_000), channel: z.enum(['AUTO', 'TRUSTMART', 'SHOPGO', 'MUANHANH']).default('AUTO'), bankReceivedVnd: z.number().int().min(0).max(1e12).nullable().optional() });
sellerRouter.post('/reconciliation/run', validate(z.object({ files: z.array(reconFile).min(1).max(6), from: z.string().optional(), to: z.string().optional() })), wrap(async (req, res) => {
  const s = await mySeller(req);
  const from = req.body.from ? new Date(`${req.body.from}T00:00:00`) : undefined;
  const to = req.body.to ? new Date(`${req.body.to}T23:59:59`) : undefined;
  if ((from && Number.isNaN(from.getTime())) || (to && Number.isNaN(to.getTime())) || (from && to && from > to)) throw new HttpError(400, 'VALIDATION_ERROR', 'Kỳ đối soát không hợp lệ.');
  const run = await runReconciliation({ seller: s, userId: req.user._id, files: req.body.files, from, to });
  await audit(req.user._id, 'RECONCILIATION_RUN', 'ReconciliationRun', run.id, { owedVnd: run.summary.owedVnd, issues: run.summary.issueCount });
  res.json(run);
}));
sellerRouter.get('/reconciliation/runs/:id', wrap(async (req, res) => {
  const r = isId(req.params.id) ? await ReconciliationRun.findOne({ _id: req.params.id, sellerId: sid(req) }).lean() : null;
  if (!r) throw new HttpError(404, 'NOT_FOUND', 'Không tìm thấy lần đối soát.');
  res.json(publicRun(r));
}));

// ---- questions handed over by the buyer support agent ----
sellerRouter.get('/tickets', wrap(async (req, res) => {
  const items = await SupportTicket.find({ sellerId: sid(req) }).sort({ status: -1, createdAt: -1 }).limit(50).populate({ path: 'listingId', select: 'code productId', populate: { path: 'productId', select: 'name imageUrl' } }).lean();
  res.json({ open: items.filter((t) => t.status === 'OPEN').length, items: items.map((t) => ({ id: String(t._id), code: t.code, status: t.status, question: t.question, reason: t.reason, aiSummary: t.aiSummary, answer: t.answer, createdAt: t.createdAt, answeredAt: t.answeredAt, listing: t.listingId ? { code: t.listingId.code, name: t.listingId.productId?.name, imageUrl: t.listingId.productId?.imageUrl } : null })) });
}));
sellerRouter.post('/tickets/:id/reply', validate(z.object({ answer: z.string().trim().min(2).max(1500) })), wrap(async (req, res) => {
  const t = isId(req.params.id) ? await SupportTicket.findOne({ _id: req.params.id, sellerId: sid(req) }) : null;
  if (!t) throw new HttpError(404, 'TICKET_NOT_FOUND', 'Không tìm thấy câu hỏi.');
  Object.assign(t, { answer: req.body.answer, answeredAt: new Date(), status: 'ANSWERED' });
  await t.save();
  await audit(req.user._id, 'TICKET_ANSWERED', 'SupportTicket', t._id, {});
  res.json({ id: String(t._id), status: t.status });
}));

// ---- Seller AI agent (own channel; never mixed with the buyer assistant) ----
sellerRouter.post('/ai/chat', validate(z.object({ message: z.string().trim().max(1500).default(''), conversationId: z.string().optional(), image: imageSchema.optional() })), wrap(async (req, res) => {
  sid(req);
  if (!req.body.message && !req.body.image) throw new HttpError(400, 'VALIDATION_ERROR', 'Hãy nhập câu hỏi hoặc đính kèm ảnh.');
  if (req.body.image && !imageOk(req.body.image)) throw new HttpError(400, 'INVALID_IMAGE', 'Ảnh không hợp lệ hoặc không đúng định dạng JPEG/PNG/WebP.');
  try {
    res.json(await runSellerChat({ message: req.body.message || 'Hãy tự tạo thông tin mô tả cho sản phẩm này của tôi', image: req.body.image, user: req.user, conversationId: isId(req.body.conversationId) ? req.body.conversationId : undefined, draftFromImage }));
  } catch (e) {
    if (e.code && e.httpStatus) return res.status(e.httpStatus).json({ error: { code: e.code, message: e.message, retryable: Boolean(e.retryable) } });
    throw e;
  }
}));
sellerRouter.get('/ai/conversations', wrap(async (req, res) => {
  const items = await AiConversation.find({ userId: req.user._id, channel: 'seller' }).sort({ updatedAt: -1 }).limit(20).lean();
  res.json({ items: items.map((c) => ({ id: String(c._id), title: c.title, updatedAt: c.updatedAt })) });
}));
sellerRouter.get('/ai/conversations/:id', wrap(async (req, res) => {
  const c = isId(req.params.id) ? await AiConversation.findOne({ _id: req.params.id, userId: req.user._id, channel: 'seller' }).lean() : null;
  if (!c) throw new HttpError(404, 'CONVERSATION_NOT_FOUND', 'Không tìm thấy cuộc trò chuyện.');
  const msgs = await AiMessage.find({ conversationId: c._id }).sort({ createdAt: 1 }).lean();
  res.json({ id: String(c._id), title: c.title, messages: msgs.map((m) => ({ id: String(m._id), role: m.role, content: m.content, cards: m.cards, steps: m.trace, mode: m.mode, error: m.error })) });
}));
sellerRouter.get('/dashboard', wrap(async (req, res) => {
  const s = await mySeller(req);
  const listings = await Listing.find({ sellerId: s._id }).populate('productId', 'name sku imageUrl').lean();
  const orders = await Order.find({ 'items.sellerId': s._id, isSynthetic: false }).lean();
  const reviewCount = await Review.countDocuments({ sellerId: s._id });
  res.json({
    seller: { id: String(s._id), code: s.code, displayName: s.displayName, verificationStatus: s.verificationStatus, completedOrderCount: s.completedOrderCount },
    stats: { activeListings: listings.filter((l) => l.status === 'ACTIVE').length, totalListings: listings.length, lowStock: listings.filter((l) => l.stockQuantity > 0 && l.stockQuantity < 5).length, outOfStock: listings.filter((l) => l.stockQuantity === 0).length, realOrders: orders.length, reviewCount },
    listings: listings.map((l) => ({ id: String(l._id), code: l.code, status: l.status, priceVnd: l.priceVnd, stockQuantity: l.stockQuantity, shippingFeeVnd: l.shippingFeeVnd, product: { id: String(l.productId._id), name: l.productId.name, sku: l.productId.sku, imageUrl: l.productId.imageUrl } })),
  });
}));
const listingBody = z.object({ sku: z.string().min(1), priceVnd: z.number().int().min(0).max(1e10), originalPriceVnd: z.number().int().min(0).max(1e10).optional(), stockQuantity: z.number().int().min(0).max(100000), shippingFeeVnd: z.number().int().min(0).max(1e6).default(0), returnPolicy: z.string().max(200).optional(), condition: z.enum(['NEW', 'LIKE_NEW', 'REFURBISHED']).default('NEW'), sellerNote: z.string().max(500).optional(), description: z.string().max(3000).optional(), costPriceVnd: z.number().int().min(0).max(1e10).optional(), leadTimeDays: z.number().int().min(1).max(90).optional() });
sellerRouter.post('/listings', validate(listingBody), wrap(async (req, res) => {
  const s = await mySeller(req);
  const p = await Product.findOne({ sku: req.body.sku });
  if (!p) throw new HttpError(404, 'PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm theo SKU trong danh mục.');
  if (await Listing.findOne({ productId: p._id, sellerId: s._id })) throw new HttpError(409, 'LISTING_EXISTS', 'Bạn đã có niêm yết cho sản phẩm này.');
  const l = await Listing.create({ ...req.body, code: `LST-U${Date.now().toString(36).toUpperCase()}`, productId: p._id, sellerId: s._id, listingTitle: p.name, listedAt: new Date(), originalPriceVnd: req.body.originalPriceVnd ?? req.body.priceVnd, isSynthetic: false, status: 'ACTIVE' });
  await audit(req.user._id, 'LISTING_CREATED', 'Listing', l._id, { code: l.code });
  res.status(201).json({ id: String(l._id), code: l.code });
}));
sellerRouter.patch('/listings/:id', validate(listingBody.partial().omit({ sku: true }).extend({ status: z.enum(['ACTIVE', 'PAUSED']).optional() })), wrap(async (req, res) => {
  const s = await mySeller(req);
  const l = isId(req.params.id) ? await Listing.findOne({ _id: req.params.id, sellerId: s._id }) : null;
  if (!l) throw new HttpError(404, 'LISTING_NOT_FOUND', 'Không tìm thấy niêm yết của bạn.');
  Object.assign(l, req.body);
  await l.save();
  await audit(req.user._id, 'LISTING_UPDATED', 'Listing', l._id, { fields: Object.keys(req.body) });
  res.json({ id: String(l._id), code: l.code });
}));

// ---------------- admin ----------------
adminRouter.use(authRequired, requireRole('admin'));
adminRouter.get('/stats', wrap(async (_req, res) => {
  const [products, sellers, listings, reviews, orders, users, syntheticProducts, feedback, aiRuns] = await Promise.all([
    Product.countDocuments(), Seller.countDocuments(), Listing.countDocuments(), Review.countDocuments(), Order.countDocuments(), User.countDocuments(), Product.countDocuments({ isSynthetic: true }), RiskFeedback.countDocuments(), AiRun.countDocuments(),
  ]);
  const tokens = await AiRun.aggregate([{ $group: { _id: '$status', calls: { $sum: '$modelCalls' }, input: { $sum: '$inputTokens' }, output: { $sum: '$outputTokens' }, avgLatency: { $avg: '$latencyMs' } } }]);
  res.json({ counts: { products, sellers, listings, reviews, orders, users, syntheticProducts, feedback, aiRuns }, aiUsage: tokens, categories: await Category.countDocuments() });
}));
adminRouter.get('/ai-pools', (_req, res) => res.json({ pools: aiPoolStatus() })); // keys are masked (last 4 chars only)
adminRouter.get('/sources', wrap(async (_req, res) => res.json({ items: await EvidenceSource.find().sort({ sourceId: 1 }).lean() })));
adminRouter.get('/feedback', wrap(async (_req, res) => res.json({ items: await RiskFeedback.find().sort({ createdAt: -1 }).limit(50).populate('reportId', 'targetLabel band score').lean() })));
adminRouter.get('/audit', wrap(async (_req, res) => res.json({ items: await AuditLog.find().sort({ createdAt: -1 }).limit(100).lean() })));
adminRouter.get('/ai-runs', wrap(async (_req, res) => res.json({ items: await AiRun.find().sort({ startedAt: -1 }).limit(100).lean() })));
adminRouter.patch('/sellers/:id/verification', validate(z.object({ verificationStatus: z.enum(['VERIFIED', 'PENDING', 'UNVERIFIED']) })), wrap(async (req, res) => {
  const s = await Seller.findByIdAndUpdate(req.params.id, { verificationStatus: req.body.verificationStatus }, { new: true });
  if (!s) throw new HttpError(404, 'NOT_FOUND', 'Không tìm thấy người bán.');
  await audit(req.user._id, 'SELLER_VERIFICATION_CHANGED', 'Seller', s._id, { to: s.verificationStatus });
  res.json({ id: String(s._id), verificationStatus: s.verificationStatus });
}));

const productRow = z.object({ sku: z.string().min(1).max(60), name: z.string().min(2).max(200), category_slug: z.string().min(1) }).passthrough();
const listingRow = z.object({ sku: z.string().min(1), seller_code: z.string().min(1), price_vnd: z.coerce.number().int().min(0), stock_quantity: z.coerce.number().int().min(0) }).passthrough();
adminRouter.post('/import', validate(z.object({ kind: z.enum(['products', 'listings']), format: z.enum(['csv', 'json']), content: z.string().min(2).max(5_000_000) })), wrap(async (req, res) => {
  const { kind, format, content } = req.body;
  let rows;
  try { rows = format === 'json' ? JSON.parse(content) : Papa.parse(content, { header: true, skipEmptyLines: true }).data; } catch { throw new HttpError(400, 'PARSE_ERROR', 'Không đọc được nội dung tệp.'); }
  if (!Array.isArray(rows)) throw new HttpError(400, 'PARSE_ERROR', 'Dữ liệu phải là một mảng bản ghi.');
  if (rows.length > 2000) throw new HttpError(400, 'TOO_MANY_ROWS', 'Tối đa 2000 dòng mỗi lần nhập.');
  const errors = []; let created = 0; let updated = 0;
  const cats = new Set((await Category.find({}, 'slug').lean()).map((c) => c.slug));
  for (const [i, raw] of rows.entries()) {
    try {
      if (kind === 'products') {
        const row = productRow.parse(raw);
        if (!cats.has(row.category_slug)) throw new Error(`Danh mục không tồn tại: ${row.category_slug}`);
        if (row.specifications_json) { try { JSON.parse(row.specifications_json); } catch { throw new Error('specifications_json không phải JSON hợp lệ'); } }
        const doc = productDoc({ ...row, is_synthetic: row.is_synthetic ?? false, data_source: row.data_source || 'Admin import', source_license: row.source_license || 'Chưa khai báo' });
        const r = await Product.updateOne({ sku: doc.sku }, { $set: doc }, { upsert: true });
        if (r.upsertedCount) created++; else updated++;
      } else {
        const row = listingRow.parse(raw);
        const [p, s] = await Promise.all([Product.findOne({ sku: row.sku }), Seller.findOne({ code: row.seller_code })]);
        if (!p) throw new Error(`Không có SKU ${row.sku}`);
        if (!s) throw new Error(`Không có người bán ${row.seller_code}`);
        const code = row.listing_code || `LST-I${p.sku.slice(-4)}${s.code.slice(-3)}`;
        const doc = { code, productId: p._id, sellerId: s._id, listingTitle: p.name, priceVnd: row.price_vnd, originalPriceVnd: Number(row.original_price_vnd) || row.price_vnd, stockQuantity: row.stock_quantity, shippingFeeVnd: Number(row.shipping_fee_vnd) || 0, status: 'ACTIVE', isSynthetic: String(row.is_synthetic) === 'true', listedAt: new Date() };
        const r = await Listing.updateOne({ code }, { $set: doc }, { upsert: true });
        if (r.upsertedCount) created++; else updated++;
      }
    } catch (e) { errors.push({ row: i + 1, message: e instanceof z.ZodError ? e.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; ') : e.message }); }
  }
  await audit(req.user._id, 'ADMIN_IMPORT', kind, '', { created, updated, errors: errors.length });
  res.json({ kind, total: rows.length, created, updated, errors: errors.slice(0, 50) });
}));
