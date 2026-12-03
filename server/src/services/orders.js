import crypto from 'node:crypto';
import { Cart, Order, Listing, PaymentSession, audit } from '../models/index.js';
import { priceItems } from './finance.js';
import { config } from '../config.js';

export class HttpError extends Error {
  constructor(status, code, message, details) { super(message); this.status = status; this.code = code; this.details = details; }
}

const hmac = (s) => crypto.createHmac('sha256', config.jwtSecret).update(s).digest('hex');
export const variantKey = (variant = []) => variant.map((v) => `${v.name}=${v.value}`).sort().join(';');
export const cartHash = (lines) => crypto.createHash('sha256').update(lines.map((l) => `${l.listingId}:${variantKey(l.variant)}:${l.quantity}:${l.priceVnd}:${l.shippingFeeVnd}`).sort().join('|')).digest('hex');

export function makeConfirmToken(userId, hash, totalVnd, ttlMs = 15 * 60 * 1000) {
  const exp = Date.now() + ttlMs;
  const body = `${userId}.${hash}.${totalVnd}.${exp}`;
  return `${exp}.${hmac(body)}`;
}
export function verifyConfirmToken(token, userId, hash, totalVnd) {
  if (typeof token !== 'string') return false;
  const [exp, sig] = token.split('.');
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  const expected = hmac(`${userId}.${hash}.${totalVnd}.${exp}`);
  return sig.length === expected.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
}

export async function getCartView(userId) {
  const cart = (await Cart.findOne({ userId }).lean()) || { items: [] };
  const priced = await priceItems(cart.items.map((i) => ({ listingId: i.listingId, quantity: i.quantity, itemId: i._id, variant: i.variant })));
  for (const l of priced.lines) { // a product with options (size/colour) cannot be ordered until every option is chosen
    const missing = (l.optionGroups || []).filter((g) => !l.variant.some((v) => v.name === g.name)).map((g) => g.name);
    if (missing.length) priced.issues.push({ code: 'VARIANT_REQUIRED', itemId: l.itemId, listingId: l.listingId, listingCode: l.listingCode, missing, message: `Chọn ${missing.join(', ').toLowerCase()} cho “${String(l.name).slice(0, 50)}” trong giỏ hàng.` });
  }
  return { items: priced.lines, issues: priced.issues, subtotalVnd: priced.subtotalVnd, shippingTotalVnd: priced.shippingTotalVnd, totalVnd: priced.totalVnd };
}

/** Validate the live cart. Returns a confirmation token bound to this exact cart/total. */
export async function validateCheckout(userId) {
  const view = await getCartView(userId);
  if (!view.items.length) return { ok: false, ...view, issues: [{ code: 'EMPTY_CART', message: 'Giỏ hàng trống.' }] };
  const ok = view.issues.length === 0;
  return { ok, ...view, confirmToken: ok ? makeConfirmToken(String(userId), cartHash(view.items), view.totalVnd) : undefined, cartHash: cartHash(view.items) };
}

async function reserveStock(lines) {
  const done = [];
  for (const l of lines) {
    const r = await Listing.findOneAndUpdate({ _id: l.listingId, status: 'ACTIVE', stockQuantity: { $gte: l.quantity } }, { $inc: { stockQuantity: -l.quantity } });
    if (!r) { await releaseStock(done); return { ok: false, failed: l }; }
    done.push(l);
  }
  return { ok: true };
}
async function releaseStock(lines) {
  for (const l of lines) await Listing.updateOne({ _id: l.listingId }, { $inc: { stockQuantity: l.quantity } });
}

const newCode = () => `TM-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

export async function createOrder(userId, { confirmToken, confirm, idempotencyKey, shippingAddress }) {
  if (confirm !== true) throw new HttpError(400, 'CONFIRMATION_REQUIRED', 'Cần xác nhận rõ ràng của người dùng trước khi tạo đơn.');
  if (!idempotencyKey || typeof idempotencyKey !== 'string' || idempotencyKey.length < 8) throw new HttpError(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Thiếu idempotencyKey.');
  const existing = await Order.findOne({ userId, idempotencyKey });
  if (existing) return { order: existing, replayed: true };
  const view = await validateCheckout(userId);
  if (!view.ok) throw new HttpError(409, view.issues[0]?.code || 'CHECKOUT_INVALID', view.issues[0]?.message || 'Giỏ hàng không hợp lệ.', { issues: view.issues });
  if (!verifyConfirmToken(confirmToken, String(userId), cartHash(view.items), view.totalVnd))
    throw new HttpError(409, 'CART_CHANGED', 'Giỏ hàng hoặc giá đã thay đổi kể từ lần xem tổng tiền. Vui lòng xem lại và xác nhận lại.', { totalVnd: view.totalVnd });
  const reserved = await reserveStock(view.items);
  if (!reserved.ok) throw new HttpError(409, 'INSUFFICIENT_STOCK', `Sản phẩm ${reserved.failed.listingCode} vừa hết hàng hoặc không đủ số lượng.`, { listingCode: reserved.failed.listingCode });
  try {
    const order = await Order.create({
      code: newCode(), userId, idempotencyKey, status: 'PENDING_PAYMENT', stockReserved: true, placedAt: new Date(),
      subtotalVnd: view.subtotalVnd, shippingTotalVnd: view.shippingTotalVnd, totalVnd: view.totalVnd,
      shippingAddress: { fullName: String(shippingAddress?.fullName || '').slice(0, 100), phone: String(shippingAddress?.phone || '').slice(0, 20), line: String(shippingAddress?.line || '').slice(0, 300) },
      items: view.items.map((l) => ({ listingId: l.listingId, productId: l.productId, sellerId: l.sellerId, nameSnapshot: l.name, sellerNameSnapshot: l.sellerName, priceSnapshot: l.priceVnd, shippingFeeSnapshot: l.shippingFeeVnd, quantity: l.quantity, variantSnapshot: l.variant?.length ? l.variant : undefined })),
    });
    await Cart.updateOne({ userId }, { $set: { items: [] } });
    await audit(userId, 'ORDER_CREATED', 'Order', order._id, { code: order.code, totalVnd: order.totalVnd });
    return { order, replayed: false };
  } catch (err) {
    await releaseStock(view.items);
    if (err?.code === 11000) { const again = await Order.findOne({ userId, idempotencyKey }); if (again) return { order: again, replayed: true }; }
    throw err;
  }
}

export async function cancelOrder(userId, orderId) {
  const order = await Order.findOneAndUpdate({ _id: orderId, userId, status: { $in: ['PENDING_PAYMENT', 'PAYMENT_FAILED'] } }, { $set: { status: 'CANCELLED' } }, { new: false });
  if (!order) throw new HttpError(409, 'CANNOT_CANCEL', 'Chỉ có thể hủy đơn chưa thanh toán.');
  if (order.stockReserved) await releaseStock(order.items.map((i) => ({ listingId: i.listingId, quantity: i.quantity })));
  await Order.updateOne({ _id: order._id }, { $set: { stockReserved: false } });
  await audit(userId, 'ORDER_CANCELLED', 'Order', order._id, { code: order.code });
  return Order.findById(order._id);
}

/** Buyer confirms the parcel arrived: PAID -> COMPLETED (atomic, idempotent). */
export async function receiveOrder(userId, orderId) {
  const order = await Order.findOneAndUpdate({ _id: orderId, userId, status: 'PAID' }, { $set: { status: 'COMPLETED' } }, { new: true });
  if (!order) {
    const cur = await Order.findOne({ _id: orderId, userId });
    if (!cur) throw new HttpError(404, 'ORDER_NOT_FOUND', 'Không tìm thấy đơn hàng.');
    if (cur.status === 'COMPLETED') return cur;
    throw new HttpError(409, 'CANNOT_RECEIVE', 'Chỉ có thể xác nhận đã nhận hàng với đơn đã thanh toán.');
  }
  await audit(userId, 'ORDER_RECEIVED', 'Order', order._id, { code: order.code });
  return order;
}

// ---------------- Mock payment provider ----------------
export const MOCK_LABEL = 'Thanh toán mô phỏng — không phát sinh giao dịch ngân hàng thật.';

export async function createMockSession(userId, orderId, idempotencyKey) {
  const order = await Order.findOne({ _id: orderId, userId });
  if (!order) throw new HttpError(404, 'ORDER_NOT_FOUND', 'Không tìm thấy đơn hàng.');
  if (idempotencyKey) { const s = await PaymentSession.findOne({ idempotencyKey }); if (s) return { session: s, replayed: true }; }
  const open = await PaymentSession.findOne({ orderId: order._id, status: 'CREATED' });
  if (open) return { session: open, replayed: true };
  if (order.status === 'PAYMENT_FAILED') { // retry: re-reserve stock
    const lines = order.items.map((i) => ({ listingId: i.listingId, quantity: i.quantity, listingCode: String(i.listingId) }));
    const r = await reserveStock(lines);
    if (!r.ok) throw new HttpError(409, 'INSUFFICIENT_STOCK', 'Một số sản phẩm đã hết hàng, không thể thử thanh toán lại.');
    const flipped = await Order.findOneAndUpdate({ _id: order._id, status: 'PAYMENT_FAILED' }, { $set: { status: 'PENDING_PAYMENT', stockReserved: true } });
    if (!flipped) await releaseStock(lines);
  } else if (order.status !== 'PENDING_PAYMENT') throw new HttpError(409, 'ORDER_NOT_PAYABLE', `Đơn hàng ở trạng thái ${order.status}, không thể tạo thanh toán.`);
  const attempt = await PaymentSession.countDocuments({ orderId: order._id });
  const session = await PaymentSession.create({
    orderId: order._id, userId, provider: 'mock', providerRef: `mock_${crypto.randomBytes(8).toString('hex')}`, amountVnd: order.totalVnd,
    idempotencyKey: idempotencyKey || `pay:${order._id}:${attempt + 1}`, demoCode: `TM${crypto.randomInt(100000, 999999)}`,
  });
  await audit(userId, 'PAYMENT_SESSION_CREATED', 'PaymentSession', session._id, { orderId: String(order._id), amountVnd: order.totalVnd });
  return { session, replayed: false };
}

export async function simulatePayment(userId, sessionId, outcome, confirm) {
  if (confirm !== true) throw new HttpError(400, 'CONFIRMATION_REQUIRED', 'Cần xác nhận rõ ràng trước khi mô phỏng thanh toán.');
  const target = outcome === 'success' ? 'SUCCEEDED' : 'FAILED';
  const owned = await PaymentSession.findOne({ _id: sessionId, userId });
  if (!owned) throw new HttpError(404, 'SESSION_NOT_FOUND', 'Không tìm thấy phiên thanh toán.');
  const won = await PaymentSession.findOneAndUpdate({ _id: sessionId, userId, status: 'CREATED' }, { $set: { status: target, finalizedAt: new Date() } }, { new: true });
  if (!won) {
    const cur = await PaymentSession.findById(sessionId);
    if (cur.status === target) return { session: cur, order: await Order.findById(cur.orderId), alreadyApplied: true };
    throw new HttpError(409, 'SESSION_ALREADY_FINALIZED', `Phiên thanh toán đã kết thúc với trạng thái ${cur.status}.`);
  }
  let order;
  if (target === 'SUCCEEDED') {
    order = await Order.findOneAndUpdate({ _id: won.orderId, status: 'PENDING_PAYMENT' }, { $set: { status: 'PAID' } }, { new: true });
  } else {
    const before = await Order.findOneAndUpdate({ _id: won.orderId, status: 'PENDING_PAYMENT' }, { $set: { status: 'PAYMENT_FAILED', stockReserved: false } }, { new: false });
    if (before?.stockReserved) await releaseStock(before.items.map((i) => ({ listingId: i.listingId, quantity: i.quantity })));
    order = await Order.findById(won.orderId);
  }
  await audit(userId, target === 'SUCCEEDED' ? 'PAYMENT_SUCCEEDED' : 'PAYMENT_FAILED', 'PaymentSession', won._id, { orderId: String(won.orderId), amountVnd: won.amountVnd });
  return { session: won, order, alreadyApplied: false };
}
