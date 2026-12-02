// Returns & refunds (simulated). Deterministic eligibility + refund math; the AI only drafts, the user confirms.
import crypto from 'node:crypto';
import { MediaAsset, Order, ReturnRequest, User, audit } from '../models/index.js';
import { config } from '../config.js';
import { HttpError } from './orders.js';
import { isId } from './catalog.js';
import { norm } from '../utils/text.js';

export const RETURN_WINDOW_DAYS = 7;
export const REFUND_LABEL = 'Hoàn tiền mô phỏng — không có tiền thật được chuyển.';
// hint = what the buyer should photograph and describe so the shop can decide
export const REASONS = {
  WRONG_ITEM: { label: 'Giao sai sản phẩm (sai màu / size / mẫu)', sellerFault: true, hint: 'Chụp sản phẩm nhận được và tem/nhãn ghi màu, size, mã mẫu. Mô tả: bạn đã đặt phân loại nào, thực tế nhận được gì.' },
  DEFECTIVE: { label: 'Sản phẩm bị lỗi / không hoạt động', sellerFault: true, hint: 'Chụp rõ chỗ lỗi (hoặc màn hình báo lỗi). Mô tả: lỗi gì, phát hiện khi nào, đã thử cách nào (sạc, khởi động lại…).' },
  DAMAGED: { label: 'Hàng bị móp / vỡ khi nhận', sellerFault: true, hint: 'Chụp vỏ hộp/gói hàng và chỗ móp, vỡ. Mô tả: tình trạng gói hàng lúc nhận và mức độ hư hỏng.' },
  MISSING_ITEM: { label: 'Thiếu hàng hoặc phụ kiện', sellerFault: true, hint: 'Chụp toàn bộ những gì có trong hộp. Mô tả: thiếu món/phụ kiện nào so với mô tả sản phẩm.' },
  NOT_AS_DESCRIBED: { label: 'Không đúng mô tả / hình ảnh', sellerFault: true, hint: 'Chụp sản phẩm thực tế ở góc giống ảnh trên trang bán. Mô tả: điểm nào khác so với mô tả/ảnh của shop.' },
  SUSPECTED_FAKE: { label: 'Nghi hàng giả / kém chất lượng', sellerFault: true, hint: 'Chụp logo, tem chống giả, mã vạch/serial, đường may hoặc chi tiết đáng ngờ. Mô tả: vì sao bạn nghi ngờ.' },
  CHANGED_MIND: { label: 'Không còn nhu cầu / đổi ý', sellerFault: false, hint: 'Chụp sản phẩm cùng tem, mác và bao bì để shop thấy hàng còn nguyên. Mô tả: tình trạng (đã mặc/dùng thử chưa, còn tem mác không) và lý do cụ thể bạn muốn trả.' },
};
/** Every return must carry photos of the item and a description long enough for the shop to judge it. */
export const EVIDENCE_RULES = { minPhotos: 1, maxPhotos: 6, minDetailChars: 40, maxDetailChars: 1000 };
/** What is still missing before a request can be filed (empty array = ready). */
export function evidenceGaps(detail = '', photoCount = 0) {
  const gaps = [];
  if (photoCount < EVIDENCE_RULES.minPhotos) gaps.push({ code: 'PHOTOS_REQUIRED', message: `Cần ít nhất ${EVIDENCE_RULES.minPhotos} ảnh chụp sản phẩm thực tế làm minh chứng.` });
  if (photoCount > EVIDENCE_RULES.maxPhotos) gaps.push({ code: 'TOO_MANY_PHOTOS', message: `Tối đa ${EVIDENCE_RULES.maxPhotos} ảnh.` });
  if (String(detail || '').trim().length < EVIDENCE_RULES.minDetailChars) gaps.push({ code: 'DETAIL_TOO_SHORT', message: `Mô tả cần chi tiết hơn (tối thiểu ${EVIDENCE_RULES.minDetailChars} ký tự) để shop có đủ thông tin xem xét.` });
  return gaps;
}
export const REASON_CODES = Object.keys(REASONS);
export const ACTIVE = ['PENDING_SELLER', 'APPROVED', 'IN_TRANSIT'];
export const STATUS_LABEL = {
  PENDING_SELLER: 'Chờ shop duyệt', APPROVED: 'Shop đã duyệt — chờ gửi hàng', IN_TRANSIT: 'Đang gửi hàng về shop', REFUNDED: 'Đã hoàn tiền (mô phỏng)', REJECTED: 'Shop từ chối', CANCELLED: 'Đã hủy yêu cầu',
};

const hmac = (s) => crypto.createHmac('sha256', config.jwtSecret).update(s).digest('hex');
const draftKey = (userId, d) => `${userId}|${d.orderId}|${d.itemId}|${d.quantity}|${d.reasonCode}|${d.refundAmountVnd}|${d.shippingRefundVnd}`;
export function makeReturnToken(userId, d, ttlMs = 15 * 60 * 1000) {
  const exp = Date.now() + ttlMs;
  return `${exp}.${hmac(`${draftKey(userId, d)}|${exp}`)}`;
}
export function verifyReturnToken(token, userId, d) {
  if (typeof token !== 'string') return false;
  const [exp, sig] = token.split('.');
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  const expected = hmac(`${draftKey(userId, d)}|${exp}`);
  return sig.length === expected.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
}

const findOrder = (userId, ref) => Order.findOne(isId(ref) ? { _id: ref, userId } : { code: String(ref), userId });

/** How many units of an order item can still be returned (not yet refunded and not tied up in an active request). */
async function availableQty(order, item) {
  const active = await ReturnRequest.findOne({ orderItemId: item._id, active: true }, 'quantity').lean();
  return Math.max(0, item.quantity - (item.returnedQty || 0) - (active ? active.quantity : 0));
}

/** Order summary for the buyer/AI: each item with whether it can be returned right now and why not. */
export async function describeOrder(order, now = Date.now()) {
  const placed = new Date(order.placedAt || order.createdAt).getTime();
  const windowEnds = placed + RETURN_WINDOW_DAYS * 86400000;
  const daysLeft = Math.ceil((windowEnds - now) / 86400000);
  const statusOk = order.status === 'COMPLETED'; // a return needs the parcel in hand: PAID = still being delivered
  const items = [];
  for (const it of order.items) {
    const avail = await availableQty(order, it);
    let blocker = null;
    if (avail < 1) blocker = { code: 'NOTHING_LEFT_TO_RETURN', message: 'Sản phẩm này đã được hoàn trả hoặc đang có yêu cầu trả hàng.' };
    else if (!statusOk) blocker = { code: 'ORDER_NOT_RETURNABLE', message: order.status === 'PAID' ? 'Đơn đang được giao; hãy xác nhận "Đã nhận được hàng" trước khi yêu cầu trả hàng.' : `Đơn đang ở trạng thái ${order.status}; chỉ đơn đã nhận hàng mới có thể trả hàng.` };
    else if (daysLeft <= 0) blocker = { code: 'WINDOW_EXPIRED', message: `Đã quá thời hạn ${RETURN_WINDOW_DAYS} ngày đổi trả (kể từ ${new Date(placed).toLocaleDateString('vi-VN')}).` };
    items.push({ itemId: String(it._id), name: it.nameSnapshot, seller: it.sellerNameSnapshot, quantity: it.quantity, unitPriceVnd: it.priceSnapshot, returnedQty: it.returnedQty || 0, availableQty: avail, returnable: !blocker, blocker });
  }
  return { orderId: String(order._id), code: order.code, status: order.status, placedAt: order.placedAt, totalVnd: order.totalVnd, windowEndsAt: new Date(windowEnds), daysLeft: Math.max(0, daysLeft), items };
}

/**
 * Validate a return and compute the refund. Pure business rules — used by the UI form and by the AI tool.
 * itemRef: order item id, or a name hint (matched against the order's items).
 */
export async function previewReturn(userId, { orderRef, itemRef, quantity = 1, reasonCode, reasonDetail = '' }) {
  const issues = [];
  const order = orderRef ? await findOrder(userId, orderRef) : null;
  if (!order) return { ok: false, issues: [{ code: 'ORDER_NOT_FOUND', message: 'Không tìm thấy đơn hàng của bạn.' }] };
  const reason = REASONS[reasonCode];
  if (!reason) issues.push({ code: 'INVALID_REASON', message: 'Lý do trả hàng không hợp lệ.' });
  const info = await describeOrder(order);
  let item;
  if (isId(itemRef)) item = info.items.find((i) => i.itemId === String(itemRef));
  else if (itemRef) { const n = norm(itemRef); const hits = info.items.filter((i) => norm(i.name).includes(n) || n.includes(norm(i.name))); if (hits.length === 1) item = hits[0]; }
  else if (info.items.length === 1) item = info.items[0];
  if (!item) return { ok: false, issues: [...issues, { code: 'ITEM_NOT_FOUND', message: info.items.length > 1 ? 'Đơn có nhiều sản phẩm, cần chọn đúng sản phẩm muốn trả.' : 'Không tìm thấy sản phẩm trong đơn.' }], order: info };
  const qty = Number(quantity);
  if (!Number.isInteger(qty) || qty < 1) issues.push({ code: 'INVALID_QUANTITY', message: 'Số lượng trả không hợp lệ.' });
  else if (item.blocker) issues.push(item.blocker);
  else if (qty > item.availableQty) issues.push({ code: 'QUANTITY_EXCEEDS', message: `Chỉ có thể trả tối đa ${item.availableQty} sản phẩm.` });
  const ok = issues.length === 0;
  const orderItem = order.items.id(item.itemId);
  const itemsVnd = item.unitPriceVnd * (Number.isInteger(qty) ? qty : 0);
  // refund the seller's shipping fee only when it is the seller's fault and this returns everything that seller shipped in the order
  const sameSeller = order.items.filter((i) => String(i.sellerId) === String(orderItem.sellerId));
  const wholePackage = sameSeller.length === 1 && qty === orderItem.quantity && !(orderItem.returnedQty > 0);
  const shippingRefundVnd = ok && reason?.sellerFault && wholePackage ? orderItem.shippingFeeSnapshot || 0 : 0;
  const draft = ok ? { orderId: String(order._id), itemId: item.itemId, quantity: qty, reasonCode, refundAmountVnd: itemsVnd + shippingRefundVnd, shippingRefundVnd } : null;
  return {
    ok, issues,
    order: { id: info.orderId, code: info.code, status: info.status, placedAt: info.placedAt, windowEndsAt: info.windowEndsAt, daysLeft: info.daysLeft },
    item: { itemId: item.itemId, name: item.name, seller: item.seller, unitPriceVnd: item.unitPriceVnd, orderedQty: item.quantity, availableQty: item.availableQty },
    quantity: qty, reason: reason ? { code: reasonCode, label: reason.label, sellerFault: reason.sellerFault } : null, reasonDetail: String(reasonDetail || '').slice(0, EVIDENCE_RULES.maxDetailChars),
    evidence: reason ? { ...EVIDENCE_RULES, hint: reason.hint } : null,
    refund: ok ? { itemsVnd, shippingRefundVnd, totalVnd: itemsVnd + shippingRefundVnd, method: 'Hoàn về phương thức thanh toán ban đầu (mô phỏng)' } : null,
    process: ok ? { autoApproved: reason.sellerFault, returnShippingBy: reason.sellerFault ? 'SELLER' : 'BUYER',
      note: reason.sellerFault ? 'Lỗi từ phía shop: khi có đủ ảnh minh chứng và mô tả, yêu cầu được duyệt tự động, shop chịu phí gửi trả.' : 'Đổi ý: shop xem ảnh và mô tả rồi quyết định duyệt; người mua chịu phí gửi trả và không hoàn phí vận chuyển ban đầu.' } : null,
    policy: `Đổi trả trong ${RETURN_WINDOW_DAYS} ngày kể từ ngày đặt. ${REFUND_LABEL}`,
    confirmToken: ok ? makeReturnToken(String(userId), draft) : undefined, draft,
  };
}

const newCode = () => `RT-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
const log = (status, note, actor = 'SYSTEM') => ({ status, note, actor, at: new Date() });

export async function createReturn(userId, { confirm, confirmToken, idempotencyKey, orderId, itemId, quantity, reasonCode, reasonDetail = '', evidenceIds = [], via = 'UI' }) {
  if (confirm !== true) throw new HttpError(400, 'CONFIRMATION_REQUIRED', 'Cần xác nhận rõ ràng của người dùng trước khi gửi yêu cầu trả hàng.');
  if (!idempotencyKey || String(idempotencyKey).length < 8) throw new HttpError(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Thiếu idempotencyKey.');
  const existing = await ReturnRequest.findOne({ userId, idempotencyKey });
  if (existing) return { request: existing, replayed: true };
  const owner = await User.findById(userId, 'returnsRestricted').lean();
  if (owner?.returnsRestricted) throw new HttpError(403, 'RETURNS_RESTRICTED', 'Tài khoản đang bị tạm hạn chế gửi yêu cầu trả hàng trong lúc bộ phận an toàn sàn xem xét. Vui lòng liên hệ hỗ trợ.');
  const ids = [...new Set((evidenceIds || []).map(String))];
  const gaps = evidenceGaps(reasonDetail, ids.length);
  if (gaps.length) throw new HttpError(400, gaps[0].code, gaps.map((g) => g.message).join(' '), { issues: gaps });
  const assets = await MediaAsset.find({ _id: { $in: ids.filter(isId) }, ownerId: userId }, '_id sha256').lean(); // only the buyer's own uploads
  if (assets.length !== ids.length) throw new HttpError(400, 'INVALID_EVIDENCE', 'Ảnh minh chứng không hợp lệ hoặc không thuộc về bạn. Vui lòng tải ảnh lên lại.');
  const hashOf = new Map(assets.map((a) => [String(a._id), a.sha256]));
  const evidence = ids.map((id) => ({ assetId: id, url: `/api/v1/media/${id}`, sha256: hashOf.get(id) })); // fingerprint lets Trust & Safety spot one photo reused across returns
  const p = await previewReturn(userId, { orderRef: orderId, itemRef: itemId, quantity, reasonCode, reasonDetail });
  if (!p.ok) throw new HttpError(409, p.issues[0]?.code || 'NOT_RETURNABLE', p.issues[0]?.message || 'Không thể trả hàng.', { issues: p.issues });
  if (!verifyReturnToken(confirmToken, String(userId), p.draft)) throw new HttpError(409, 'RETURN_CHANGED', 'Thông tin trả hàng đã thay đổi hoặc phiên xác nhận đã hết hạn. Vui lòng xem lại và xác nhận lại.');
  const order = await findOrder(userId, orderId);
  const it = order.items.id(p.draft.itemId);
  const auto = p.process.autoApproved;
  try {
    const request = await ReturnRequest.create({
      code: newCode(), userId, orderId: order._id, orderItemId: it._id, listingId: it.listingId, productId: it.productId, sellerId: it.sellerId, nameSnapshot: it.nameSnapshot, sellerNameSnapshot: it.sellerNameSnapshot,
      unitPriceVnd: it.priceSnapshot, quantity: p.quantity, reasonCode, reasonDetail: p.reasonDetail.trim(), evidence, refundAmountVnd: p.refund.totalVnd, shippingRefundVnd: p.refund.shippingRefundVnd,
      returnShippingBy: p.process.returnShippingBy, status: auto ? 'APPROVED' : 'PENDING_SELLER', active: true, idempotencyKey, requestedVia: via, pickupCode: auto ? `PK${crypto.randomInt(100000, 999999)}` : undefined,
      timeline: [log('REQUESTED', `Yêu cầu trả hàng: ${REASONS[reasonCode].label} — kèm ${evidence.length} ảnh minh chứng và mô tả chi tiết`, 'BUYER'), ...(auto ? [log('APPROVED', 'Tự động duyệt: lỗi từ phía shop, đã có ảnh minh chứng', 'SYSTEM')] : [])],
    });
    await audit(userId, 'RETURN_REQUESTED', 'ReturnRequest', request._id, { orderId: String(order._id), reasonCode, refundAmountVnd: request.refundAmountVnd, photos: evidence.length, via });
    return { request, replayed: false };
  } catch (e) {
    if (e?.code === 11000) {
      const again = await ReturnRequest.findOne({ userId, idempotencyKey });
      if (again) return { request: again, replayed: true };
      throw new HttpError(409, 'ALREADY_REQUESTED', 'Sản phẩm này đã có một yêu cầu trả hàng đang xử lý.');
    }
    throw e;
  }
}

// ---- simulated progress (the shop / carrier side is mocked; every step is atomic and idempotent) ----
const STEPS = {
  'seller-approve': { from: 'PENDING_SELLER', to: 'APPROVED', note: 'Shop đã duyệt yêu cầu (mô phỏng)', actor: 'SELLER', pickup: true },
  'seller-reject': { from: 'PENDING_SELLER', to: 'REJECTED', note: 'Shop từ chối yêu cầu (mô phỏng)', actor: 'SELLER', end: true },
  ship: { from: 'APPROVED', to: 'IN_TRANSIT', note: 'Đã bàn giao hàng cho đơn vị vận chuyển (mô phỏng)', actor: 'BUYER' },
  receive: { from: 'IN_TRANSIT', to: 'REFUNDED', note: 'Shop đã nhận hàng, hoàn tiền (mô phỏng)', actor: 'SELLER', end: true },
  cancel: { from: ['PENDING_SELLER', 'APPROVED'], to: 'CANCELLED', note: 'Người mua hủy yêu cầu', actor: 'BUYER', end: true },
};
export const STEP_NAMES = Object.keys(STEPS);

export async function advanceReturn(userId, returnId, step, confirm) {
  const def = STEPS[step];
  if (!def) throw new HttpError(400, 'UNKNOWN_STEP', 'Bước không hợp lệ.');
  if (step !== 'cancel' && confirm !== true) throw new HttpError(400, 'CONFIRMATION_REQUIRED', 'Cần xác nhận trước khi mô phỏng bước này.');
  const owned = isId(returnId) ? await ReturnRequest.findOne({ _id: returnId, userId }) : null;
  if (!owned) throw new HttpError(404, 'RETURN_NOT_FOUND', 'Không tìm thấy yêu cầu trả hàng.');
  const from = Array.isArray(def.from) ? def.from : [def.from];
  const set = { status: def.to, ...(def.end ? { active: false } : {}), ...(def.to === 'REFUNDED' ? { refundedAt: new Date() } : {}), ...(def.pickup ? { pickupCode: `PK${crypto.randomInt(100000, 999999)}` } : {}) };
  const won = await ReturnRequest.findOneAndUpdate({ _id: owned._id, userId, status: { $in: from } }, { $set: set, $push: { timeline: log(def.to, def.note, def.actor) } }, { new: true });
  if (!won) {
    const cur = await ReturnRequest.findById(owned._id);
    if (cur.status === def.to) return { request: cur, alreadyApplied: true };
    throw new HttpError(409, 'INVALID_TRANSITION', `Không thể thực hiện bước này khi yêu cầu đang ở trạng thái ${STATUS_LABEL[cur.status] || cur.status}.`);
  }
  if (def.to === 'REFUNDED') { // only the single winner of the atomic transition applies the refund
    await Order.updateOne({ _id: won.orderId, 'items._id': won.orderItemId }, { $inc: { 'items.$.returnedQty': won.quantity } });
    const o = await Order.findById(won.orderId);
    if (o.items.every((i) => (i.returnedQty || 0) >= i.quantity)) await Order.updateOne({ _id: o._id }, { $set: { status: 'REFUNDED' } });
    await audit(userId, 'REFUND_ISSUED_MOCK', 'ReturnRequest', won._id, { amountVnd: won.refundAmountVnd, orderId: String(won.orderId) });
  } else await audit(userId, `RETURN_${def.to}`, 'ReturnRequest', won._id, { step });
  return { request: won, alreadyApplied: false };
}

export const serializeReturn = (r) => {
  const x = r.toObject ? r.toObject() : r;
  return {
    id: String(x._id), code: x.code, orderId: String(x.orderId), name: x.nameSnapshot, seller: x.sellerNameSnapshot, unitPriceVnd: x.unitPriceVnd, quantity: x.quantity,
    reasonCode: x.reasonCode, reasonLabel: REASONS[x.reasonCode]?.label, reasonDetail: x.reasonDetail, evidence: (x.evidence || []).map((e) => ({ id: String(e.assetId), url: e.url })), refundAmountVnd: x.refundAmountVnd, shippingRefundVnd: x.shippingRefundVnd,
    returnShippingBy: x.returnShippingBy, status: x.status, statusLabel: STATUS_LABEL[x.status], active: x.active, pickupCode: x.pickupCode, requestedVia: x.requestedVia,
    timeline: x.timeline, createdAt: x.createdAt, refundedAt: x.refundedAt, label: REFUND_LABEL,
  };
};
