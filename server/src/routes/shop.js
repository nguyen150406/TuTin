// Public storefront + auth + cart + checkout + orders + payments
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import rateLimit from 'express-rate-limit';
import { config } from '../config.js';
import { User, Seller, Category, Cart, Order, Listing, Product, PaymentSession, RiskReport, RiskFeedback, audit, mongoose } from '../models/index.js';
import { authOptional, authRequired, validate, signAccess, signRefresh, publicUser, requireBuyer } from '../middleware/auth.js';
import { searchProducts, getProductDetail, getSellerPublic, listReviews, isId } from '../services/catalog.js';
import { searchListings, getListingDetail } from '../services/listings.js';
import { analyzeListing, analyzeSeller, persistReport } from '../services/risk.js';
import { getCartView, validateCheckout, createOrder, cancelOrder, receiveOrder, createMockSession, simulatePayment, HttpError, MOCK_LABEL, variantKey } from '../services/orders.js';
import { getUserBudget } from '../services/finance.js';

export const router = Router();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const authLimiter = rateLimit({ windowMs: 60_000, limit: config.env === 'test' ? 1000 : 20, standardHeaders: true, legacyHeaders: false, message: { error: { code: 'RATE_LIMITED', message: 'Quá nhiều yêu cầu, vui lòng thử lại sau.' } } });

// ---------- health ----------
router.get('/health', (_req, res) => res.json({ status: 'ok', time: new Date().toISOString() }));
router.get('/ready', wrap(async (_req, res) => {
  const db = mongoose.connection.readyState === 1;
  const body = { status: db ? 'ready' : 'degraded', database: db ? 'up' : 'down', ai: { configured: Boolean(config.ai.apiKey), model: config.ai.model }, payment: config.paymentProvider, demoData: true };
  res.status(db ? 200 : 503).json(body);
}));

// ---------- auth ----------
const registerSchema = z.object({ email: z.string().email().max(120), password: z.string().min(8).max(100), name: z.string().min(1).max(80), asSeller: z.boolean().optional(), shopName: z.string().min(2).max(80).optional() });
router.post('/auth/register', authLimiter, validate(registerSchema), wrap(async (req, res) => {
  const { email, password, name, asSeller, shopName } = req.body;
  if (await User.findOne({ email: email.toLowerCase() })) throw new HttpError(409, 'EMAIL_TAKEN', 'Email đã được đăng ký.');
  let sellerId;
  if (asSeller) {
    const code = `SLR-U${Date.now().toString(36).toUpperCase()}`;
    const s = await Seller.create({ code, displayName: shopName || `${name} Shop`, sellerType: 'INDIVIDUAL', verificationStatus: 'UNVERIFIED', joinedAt: new Date(), isSynthetic: false, description: 'Gian hàng demo mới tạo.' });
    sellerId = s._id;
  }
  const user = await User.create({ email, name, passwordHash: await bcrypt.hash(password, 10), role: asSeller ? 'seller' : 'buyer', sellerId });
  await audit(user._id, 'USER_REGISTERED', 'User', user._id, { role: user.role });
  res.status(201).json({ user: publicUser(user), accessToken: signAccess(user), refreshToken: signRefresh(user) });
}));
router.post('/auth/login', authLimiter, validate(z.object({ email: z.string().email(), password: z.string().min(1) })), wrap(async (req, res) => {
  const user = await User.findOne({ email: req.body.email.toLowerCase() });
  if (!user || !(await bcrypt.compare(req.body.password, user.passwordHash))) throw new HttpError(401, 'INVALID_CREDENTIALS', 'Email hoặc mật khẩu không đúng.');
  res.json({ user: publicUser(user), accessToken: signAccess(user), refreshToken: signRefresh(user) });
}));
router.post('/auth/refresh', authLimiter, validate(z.object({ refreshToken: z.string().min(10) })), wrap(async (req, res) => {
  let p;
  try { p = jwt.verify(req.body.refreshToken, config.jwtSecret); } catch { throw new HttpError(401, 'INVALID_REFRESH', 'Phiên đăng nhập đã hết hạn.'); }
  if (p.typ !== 'refresh') throw new HttpError(401, 'INVALID_REFRESH', 'Token không hợp lệ.');
  const user = await User.findById(p.sub);
  if (!user) throw new HttpError(401, 'INVALID_REFRESH', 'Tài khoản không tồn tại.');
  res.json({ accessToken: signAccess(user), user: publicUser(user) });
}));
router.get('/auth/me', authRequired, (req, res) => res.json({ user: publicUser(req.user) }));
router.patch('/auth/me', authRequired, validate(z.object({ name: z.string().min(1).max(80).optional(), budget: z.object({ monthlyVnd: z.number().int().min(0).max(1e10).optional(), notes: z.string().max(500).optional() }).optional() })), wrap(async (req, res) => {
  const u = req.user;
  if (req.body.name) u.name = req.body.name;
  if (req.body.budget?.monthlyVnd != null) u.budget.monthlyVnd = req.body.budget.monthlyVnd;
  if (req.body.budget?.notes != null) u.budget.notes = req.body.budget.notes;
  await u.save();
  res.json({ user: publicUser(u) });
}));

// ---------- catalog ----------
router.get('/categories', wrap(async (_req, res) => res.json({ items: await Category.find().sort({ order: 1 }).lean() })));
const listQuery = z.object({
  q: z.string().max(200).optional(), category: z.string().max(50).optional(), minPrice: z.coerce.number().int().min(0).optional(), maxPrice: z.coerce.number().int().min(0).optional(),
  sort: z.enum(['relevance', 'price_asc', 'price_desc', 'rating', 'reviews', 'sold', 'discount']).optional(), verifiedOnly: z.enum(['true', 'false']).optional(), inStock: z.enum(['true', 'false']).optional(),
  minRating: z.coerce.number().min(0).max(5).optional(), page: z.coerce.number().int().min(1).max(100).default(1), limit: z.coerce.number().int().min(1).max(60).default(24),
});
router.get('/products', validate(listQuery, 'query'), wrap(async (req, res) => {
  const q = req.q;
  res.json(await searchProducts({ ...q, verifiedOnly: q.verifiedOnly === 'true', inStock: q.inStock !== 'false' }));
}));
router.get('/listings', validate(listQuery, 'query'), wrap(async (req, res) => {
  const q = req.q;
  res.json(await searchListings({ ...q, verifiedOnly: q.verifiedOnly === 'true', inStock: q.inStock !== 'false' }));
}));
router.get('/listings/:id', wrap(async (req, res) => {
  const d = await getListingDetail(req.params.id);
  if (!d) throw new HttpError(404, 'NOT_FOUND', 'Không tìm thấy niêm yết.');
  res.json(d);
}));
router.get('/listings/:id/reviews', wrap(async (req, res) => {
  const l = isId(req.params.id) ? await Listing.findById(req.params.id, 'productId').lean() : null;
  if (!l) throw new HttpError(404, 'NOT_FOUND', 'Không tìm thấy niêm yết.');
  res.json(await listReviews(l.productId, { listingId: req.params.id, rating: req.query.rating, verified: req.query.verified, sort: req.query.sort, page: Math.max(1, Number(req.query.page) || 1), limit: Math.min(30, Number(req.query.limit) || 10) }));
}));
router.get('/products/:id', wrap(async (req, res) => {
  const p = await getProductDetail(req.params.id);
  if (!p) throw new HttpError(404, 'NOT_FOUND', 'Không tìm thấy sản phẩm.');
  res.json(p);
}));
router.get('/products/:id/reviews', wrap(async (req, res) => {
  if (!isId(req.params.id)) throw new HttpError(404, 'NOT_FOUND', 'Không tìm thấy sản phẩm.');
  res.json(await listReviews(req.params.id, { rating: req.query.rating, verified: req.query.verified, sort: req.query.sort, page: Math.max(1, Number(req.query.page) || 1), limit: Math.min(30, Number(req.query.limit) || 10) }));
}));
router.get('/sellers/:id', wrap(async (req, res) => {
  const s = await getSellerPublic(req.params.id);
  if (!s) throw new HttpError(404, 'NOT_FOUND', 'Không tìm thấy người bán.');
  res.json(s);
}));

// Deterministic (non-LLM) risk analysis. Persists a report so it can be opened and cited.
router.post('/risk/analyze', authOptional, validate(z.object({ targetType: z.enum(['LISTING', 'SELLER']), targetId: z.string().min(1) })), wrap(async (req, res) => {
  const { targetType, targetId } = req.body;
  const rep = targetType === 'LISTING' ? await analyzeListing(targetId) : await analyzeSeller(targetId);
  if (!rep) throw new HttpError(404, 'NOT_FOUND', 'Không tìm thấy đối tượng.');
  res.json(await persistReport(rep, req.user?._id));
}));

// ---------- cart ----------
router.use(['/cart', '/checkout', '/orders', '/payments'], authRequired, requireBuyer); // buyer-only area (seller/admin accounts cannot buy)
router.get('/cart', authRequired, wrap(async (req, res) => res.json(await getCartView(req.user._id))));
const variantSchema = z.array(z.object({ name: z.string().trim().min(1).max(60), value: z.string().trim().min(1).max(80) })).max(4);
/** Keep only real options of the product (name and value must exist), one value per option, in the product's order. */
async function cleanVariant(listing, variant = []) {
  if (!variant.length) return [];
  const p = await Product.findById(listing.productId, 'optionGroups').lean();
  const out = [];
  for (const g of p?.optionGroups || []) {
    const v = variant.find((x) => x.name === g.name);
    if (!v) continue;
    if (!g.values.includes(v.value)) throw new HttpError(400, 'INVALID_VARIANT', `“${v.value}” không có trong lựa chọn ${g.name.toLowerCase()} của sản phẩm này.`);
    out.push({ name: g.name, value: v.value });
  }
  if (out.length !== variant.length) throw new HttpError(400, 'INVALID_VARIANT', 'Sản phẩm không có phân loại này.');
  return out;
}
router.post('/cart/items', authRequired, validate(z.object({ listingId: z.string(), quantity: z.number().int().min(1).max(20).default(1), variant: variantSchema.optional() })), wrap(async (req, res) => {
  const l = isId(req.body.listingId) ? await Listing.findById(req.body.listingId) : null;
  if (!l || l.status !== 'ACTIVE') throw new HttpError(404, 'LISTING_NOT_FOUND', 'Niêm yết không tồn tại hoặc không còn bán.');
  const variant = await cleanVariant(l, req.body.variant);
  const cart = (await Cart.findOne({ userId: req.user._id })) || new Cart({ userId: req.user._id, items: [] });
  const ex = cart.items.find((i) => String(i.listingId) === String(l._id) && variantKey(i.variant) === variantKey(variant)); // same product, different size = separate line
  const inCart = cart.items.filter((i) => String(i.listingId) === String(l._id)).reduce((s, i) => s + i.quantity, 0);
  const want = Math.min(20, (ex?.quantity || 0) + req.body.quantity);
  if (l.stockQuantity < inCart - (ex?.quantity || 0) + want) throw new HttpError(409, 'INSUFFICIENT_STOCK', `Chỉ còn ${l.stockQuantity} sản phẩm.`, { available: l.stockQuantity });
  if (ex) ex.quantity = want; else cart.items.push({ listingId: l._id, quantity: req.body.quantity, variant: variant.length ? variant : undefined });
  await cart.save();
  res.status(201).json(await getCartView(req.user._id));
}));
router.patch('/cart/items/:id', authRequired, validate(z.object({ quantity: z.number().int().min(1).max(20).optional(), variant: variantSchema.optional() })), wrap(async (req, res) => {
  const cart = await Cart.findOne({ userId: req.user._id });
  const item = cart?.items.id(req.params.id);
  if (!item) throw new HttpError(404, 'ITEM_NOT_FOUND', 'Không có mục này trong giỏ.');
  const l = await Listing.findById(item.listingId);
  const qty = req.body.quantity ?? item.quantity;
  if (!l || l.stockQuantity < qty) throw new HttpError(409, 'INSUFFICIENT_STOCK', `Chỉ còn ${l?.stockQuantity ?? 0} sản phẩm.`, { available: l?.stockQuantity ?? 0 });
  item.quantity = qty;
  if (req.body.variant) {
    const v = await cleanVariant(l, req.body.variant);
    const twin = cart.items.find((i) => i !== item && String(i.listingId) === String(item.listingId) && variantKey(i.variant) === variantKey(v));
    if (twin) { twin.quantity = Math.min(20, twin.quantity + qty); item.deleteOne(); } // switched to a size already in the cart: merge the two lines
    else item.variant = v.length ? v : undefined;
  }
  await cart.save();
  res.json(await getCartView(req.user._id));
}));
router.delete('/cart/items/:id', authRequired, wrap(async (req, res) => {
  await Cart.updateOne({ userId: req.user._id }, { $pull: { items: { _id: req.params.id } } });
  res.json(await getCartView(req.user._id));
}));

// ---------- checkout & orders ----------
router.post('/checkout/validate', authRequired, wrap(async (req, res) => {
  const v = await validateCheckout(req.user._id);
  res.json({ ...v, budget: await getUserBudget(req.user._id), disclaimer: MOCK_LABEL });
}));
const addressSchema = z.object({ fullName: z.string().min(1).max(100), phone: z.string().min(8).max(20), line: z.string().min(3).max(300) });
router.post('/orders', authRequired, validate(z.object({ confirm: z.literal(true), confirmToken: z.string().min(10), idempotencyKey: z.string().min(8).max(100), shippingAddress: addressSchema })), wrap(async (req, res) => {
  const { order, replayed } = await createOrder(req.user._id, req.body);
  res.status(replayed ? 200 : 201).json({ order: serializeOrder(order), replayed });
}));
router.get('/orders', authRequired, wrap(async (req, res) => {
  const orders = await Order.find({ userId: req.user._id }).sort({ createdAt: -1 }).limit(50).lean();
  res.json({ items: orders.map(serializeOrder) });
}));
router.get('/orders/:id', authRequired, wrap(async (req, res) => {
  const o = isId(req.params.id) ? await Order.findOne({ _id: req.params.id, userId: req.user._id }).lean() : null;
  if (!o) throw new HttpError(404, 'ORDER_NOT_FOUND', 'Không tìm thấy đơn hàng.');
  const sessions = await PaymentSession.find({ orderId: o._id }).sort({ createdAt: -1 }).lean();
  res.json({ order: serializeOrder(o), paymentSessions: sessions.map(serializeSession), disclaimer: MOCK_LABEL });
}));
router.post('/orders/:id/cancel', authRequired, wrap(async (req, res) => res.json({ order: serializeOrder(await cancelOrder(req.user._id, req.params.id)) })));
router.post('/orders/:id/receive', authRequired, wrap(async (req, res) => {
  if (!isId(req.params.id)) throw new HttpError(404, 'ORDER_NOT_FOUND', 'Không tìm thấy đơn hàng.');
  res.json({ order: serializeOrder(await receiveOrder(req.user._id, req.params.id)) });
}));

export const serializeOrder = (o) => { const x = o.toObject ? o.toObject() : o; return { id: String(x._id), code: x.code, status: x.status, subtotalVnd: x.subtotalVnd, shippingTotalVnd: x.shippingTotalVnd, totalVnd: x.totalVnd, placedAt: x.placedAt, shippingAddress: x.shippingAddress, isSynthetic: x.isSynthetic,
  items: x.items.map((i) => ({ itemId: String(i._id), returnedQty: i.returnedQty || 0, listingId: String(i.listingId), productId: String(i.productId), name: i.nameSnapshot, seller: i.sellerNameSnapshot, priceVnd: i.priceSnapshot, quantity: i.quantity, variant: i.variantSnapshot?.length ? i.variantSnapshot.map(({ name, value }) => ({ name, value })) : undefined })) }; };
const serializeSession = (s) => ({ id: String(s._id), orderId: String(s.orderId), status: s.status, amountVnd: s.amountVnd, provider: s.provider, providerRef: s.providerRef, demoCode: s.demoCode, finalizedAt: s.finalizedAt, label: MOCK_LABEL });

// ---------- mock payments ----------
router.post('/payments/mock-sessions', authRequired, validate(z.object({ orderId: z.string(), idempotencyKey: z.string().min(8).max(100).optional() })), wrap(async (req, res) => {
  const { session, replayed } = await createMockSession(req.user._id, req.body.orderId, req.body.idempotencyKey);
  res.status(replayed ? 200 : 201).json({ session: serializeSession(session), replayed });
}));
const simBody = validate(z.object({ confirm: z.literal(true) }));
for (const [path, outcome] of [['simulate-success', 'success'], ['simulate-failure', 'failure']]) {
  router.post(`/payments/mock-sessions/:id/${path}`, authRequired, simBody, wrap(async (req, res) => {
    if (!isId(req.params.id)) throw new HttpError(404, 'SESSION_NOT_FOUND', 'Không tìm thấy phiên thanh toán.');
    const r = await simulatePayment(req.user._id, req.params.id, outcome, req.body.confirm);
    res.json({ session: serializeSession(r.session), order: serializeOrder(r.order), alreadyApplied: r.alreadyApplied });
  }));
}

// ---------- risk report feedback ----------
router.get('/ai/reports/:id', authOptional, wrap(async (req, res) => {
  const r = isId(req.params.id) ? await RiskReport.findById(req.params.id).lean() : null;
  if (!r) throw new HttpError(404, 'REPORT_NOT_FOUND', 'Không tìm thấy báo cáo.');
  res.json({ ...r, id: String(r._id), dataLabel: 'Dữ liệu mô phỏng' });
}));
router.post('/ai/reports/:id/feedback', authRequired, requireBuyer, validate(z.object({ comment: z.string().min(3).max(1000) })), wrap(async (req, res) => {
  const r = isId(req.params.id) ? await RiskReport.findById(req.params.id) : null;
  if (!r) throw new HttpError(404, 'REPORT_NOT_FOUND', 'Không tìm thấy báo cáo.');
  const fb = await RiskFeedback.create({ reportId: r._id, userId: req.user._id, comment: req.body.comment });
  await audit(req.user._id, 'RISK_REPORT_FEEDBACK', 'RiskReport', r._id, {});
  res.status(201).json({ id: String(fb._id), message: 'Cảm ơn bạn, quản trị viên sẽ xem xét báo cáo này.' });
}));
