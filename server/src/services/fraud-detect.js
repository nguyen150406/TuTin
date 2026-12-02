// Platform-level fraud detectors (Trust & Safety). Deterministic code over orders, reviews, returns, listings, price
// history and identity fingerprints. Each finding carries the signals that fired, evidence codes the admin can open,
// and an ESTIMATED money impact. The AI agent only explains and prioritises these findings; it never scores anyone.
import { Seller, Listing, Order, Review, ReturnRequest, SupportTicket, PriceSnapshot, SellerRiskEvent, User } from '../models/index.js';
import { nearDuplicateCluster, maxWindowCount } from './risk.js';
import { mentionsOffPlatform } from '../utils/text.js';
import { config } from '../config.js';

const DAY = 86400000;
export const WINDOW_DAYS = 60;
const LONG_DAYS = 120;
const pct = (x) => `${Math.round(x * 100)}%`;
const vnd = (n) => `${Math.round(n).toLocaleString('vi-VN')}đ`;
const median = (a) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const DEAD = new Set(['CANCELLED', 'PAYMENT_FAILED']);

export const SEVERITY_RANK = { MEDIUM: 1, HIGH: 2, CRITICAL: 3 };
export const severityOf = (score) => (score >= 80 ? 'CRITICAL' : score >= 55 ? 'HIGH' : score >= 35 ? 'MEDIUM' : null);

/** Detector catalogue: label, what it hurts, and the admin actions that usually fit (most relevant first). */
export const DETECTORS = {
  BRUSHING: { label: 'Tự mua để đẩy lượt bán', harm: 'Uy tín sàn, xếp hạng tìm kiếm bị thao túng', actions: ['PAUSE_LISTINGS', 'HOLD_PAYOUT', 'REQUIRE_KYC'] },
  OFF_PLATFORM: { label: 'Kéo khách giao dịch ngoài sàn', harm: 'Mất phí hoa hồng; người mua mất bảo vệ, dễ bị lừa', actions: ['PAUSE_LISTINGS', 'REQUIRE_KYC', 'SUSPEND_SELLER'] },
  FEE_EVASION: { label: 'Lách phí sàn qua phí vận chuyển', harm: 'Mất doanh thu phí sàn', actions: ['PAUSE_LISTINGS', 'HOLD_PAYOUT'] },
  FAKE_DISCOUNT: { label: 'Giảm giá ảo', harm: 'Quảng cáo sai sự thật — uy tín và rủi ro pháp lý', actions: ['PAUSE_LISTINGS'] },
  COUNTERFEIT: { label: 'Nghi bán hàng giả', harm: 'Tiền hoàn trả, uy tín, rủi ro pháp lý với chủ thương hiệu', actions: ['PAUSE_LISTINGS', 'HOLD_PAYOUT', 'REQUIRE_KYC'] },
  LINKED_ACCOUNTS: { label: 'Nhiều gian hàng cùng một chủ / lách lệnh khóa', harm: 'Kẻ gian đã bị khóa quay lại', actions: ['SUSPEND_SELLER', 'HOLD_PAYOUT'] },
  NON_DELIVERY: { label: 'Nhận tiền nhưng không giao hàng', harm: 'Người mua mất tiền, sàn phải hoàn tiền', actions: ['HOLD_PAYOUT', 'SUSPEND_SELLER', 'PAUSE_LISTINGS'] },
  REFUND_ABUSE: { label: 'Người mua lạm dụng hoàn tiền', harm: 'Mất tiền hoàn, người bán bị thiệt', actions: ['RESTRICT_RETURNS'] },
  REVIEW_MANIPULATION: { label: 'Thao túng đánh giá', harm: 'Đánh giá giả làm người mua hiểu sai', actions: ['PAUSE_LISTINGS', 'REQUIRE_KYC'] },
};

/** Load everything the detectors need in a handful of queries. */
export async function loadWorld(now = new Date()) {
  const t = now.getTime();
  const since = (d) => new Date(t - d * DAY);
  const [sellers, listings, orders, reviews, returns, tickets, snapshots, events] = await Promise.all([
    Seller.find({}, 'code displayName status joinedAt verificationStatus kyc payoutHold').lean(),
    Listing.find({}, 'code productId sellerId priceVnd originalPriceVnd shippingFeeVnd description sellerNote status').lean(),
    Order.find({ placedAt: { $gte: since(LONG_DAYS) } }, 'code userId status items.sellerId items.listingId items.quantity totalVnd placedAt shippingAddress.phone').lean(),
    Review.find({ reviewDate: { $gte: since(180) } }, 'code listingId sellerId rating text reviewDate verifiedPurchase sellerReply.text').lean(),
    ReturnRequest.find({ createdAt: { $gte: since(LONG_DAYS) } }, 'code userId orderId sellerId reasonCode refundAmountVnd status evidence.sha256 createdAt').lean(),
    SupportTicket.find({ createdAt: { $gte: since(LONG_DAYS) }, answer: { $type: 'string' } }, 'code sellerId answer').lean(),
    PriceSnapshot.find({ observedAt: { $gte: since(70) } }, 'listingId priceVnd observedAt').lean(),
    SellerRiskEvent.find({ eventType: 'OFF_PLATFORM_PAYMENT_REQUEST', eventDate: { $gte: since(LONG_DAYS) } }, 'code sellerId description').lean(),
  ]);
  const userIds = [...new Set(returns.map((x) => String(x.userId)))];
  const users = await User.find({ _id: { $in: userIds } }, 'email name returnsRestricted').lean();
  const group = (arr, key) => { const m = new Map(); for (const x of arr) { const k = key(x); if (k == null) continue; if (!m.has(k)) m.set(k, []); m.get(k).push(x); } return m; };
  const sellerOfOrder = (o) => (o.items?.[0]?.sellerId ? String(o.items[0].sellerId) : null);
  // market reference per product: other sellers' ACTIVE listings
  const active = listings.filter((l) => l.status === 'ACTIVE');
  return {
    now: t, sellers, listings, users,
    sellerById: new Map(sellers.map((s) => [String(s._id), s])),
    listingsBySeller: group(listings, (l) => String(l.sellerId)),
    activeByProduct: group(active, (l) => String(l.productId)),
    ordersBySeller: group(orders, sellerOfOrder),
    ordersByUser: group(orders.filter((o) => o.userId), (o) => String(o.userId)),
    reviewsBySeller: group(reviews, (r) => (r.sellerId ? String(r.sellerId) : null)),
    returnsBySeller: group(returns, (r) => (r.sellerId ? String(r.sellerId) : null)),
    returnsByUser: group(returns, (r) => String(r.userId)),
    ticketsBySeller: group(tickets, (x) => (x.sellerId ? String(x.sellerId) : null)),
    snapshotsByListing: group(snapshots, (s) => String(s.listingId)),
    eventsBySeller: group(events, (e) => String(e.sellerId)),
    counts: { sellers: sellers.length, listings: listings.length, orders: orders.length, reviews: reviews.length, returns: returns.length },
  };
}

const sellerLabel = (s) => `${s.displayName} (${s.code})`;
const inWindow = (w, d = WINDOW_DAYS) => (o) => new Date(o.placedAt).getTime() >= w.now - d * DAY;
const others = (w, l) => (w.activeByProduct.get(String(l.productId)) || []).filter((o) => String(o.sellerId) !== String(l.sellerId));

function finding(detector, { entityType = 'SELLER', entity, label, signals, evidence = [], impact = {}, relatedSellerIds = [], maxScore = 100, summary }) {
  const score = Math.min(maxScore, signals.reduce((s, x) => s + x.points, 0));
  const severity = signals.some((x) => x.critical) ? 'CRITICAL' : severityOf(score);
  if (!severity) return null;
  const meta = DETECTORS[detector];
  return {
    key: `${detector}:${entityType}:${entity._id}`, detector, entityType, entityId: entity._id, entityLabel: label, relatedSellerIds,
    severity, score, title: meta.label, summary: summary || signals.map((x) => x.detail).join(' · '),
    signals: signals.map(({ code, points, detail }) => ({ code, points, detail })),
    evidence: [...new Map(evidence.filter((e) => e.ref).map((e) => [`${e.type}:${e.ref}`, e])).values()].slice(0, 14),
    impact: { revenueLossVnd: Math.round(impact.revenueLossVnd || 0), refundExposureVnd: Math.round(impact.refundExposureVnd || 0), fakeGmvVnd: Math.round(impact.fakeGmvVnd || 0), note: impact.note || '' },
    recommendedActions: meta.actions,
  };
}

// ---------------------------------------------------------------- sellers
/** Same few buyer identities (phone / account) placing most orders, sock-puppet accounts sharing a phone, templated 5★ reviews. */
export function detectBrushing(w, s) {
  const orders = (w.ordersBySeller.get(String(s._id)) || []).filter(inWindow(w)).filter((o) => !DEAD.has(o.status));
  // identity = delivery phone, else account. A display alias like "Lê H." is NOT an identity (too many collisions).
  const ident = (o) => o.shippingAddress?.phone || (o.userId ? `u:${o.userId}` : null);
  const known = orders.filter(ident);
  if (known.length < 20) return null;
  const byId = new Map();
  for (const o of known) { const k = ident(o); if (!byId.has(k)) byId.set(k, []); byId.get(k).push(o); }
  const repeat = [...byId.values()].filter((g) => g.length >= 3).sort((a, b) => b.length - a.length);
  const repeatOrders = repeat.flat();
  const repeatShare = repeatOrders.length / known.length;
  const accountsByPhone = new Map();
  for (const o of known) { const p = o.shippingAddress?.phone; if (!p || !o.userId) continue; if (!accountsByPhone.has(p)) accountsByPhone.set(p, new Set()); accountsByPhone.get(p).add(String(o.userId)); }
  const shared = [...accountsByPhone.values()].filter((set) => set.size >= 2);
  const sharedAccounts = shared.reduce((n, set) => n + set.size, 0);
  const recent = (w.reviewsBySeller.get(String(s._id)) || []).filter((r) => new Date(r.reviewDate).getTime() >= w.now - WINDOW_DAYS * DAY);
  const byListing = new Map(); for (const r of recent) { const k = String(r.listingId); if (!byListing.has(k)) byListing.set(k, []); byListing.get(k).push(r); }
  const cluster = [...byListing.values()].map((rs) => nearDuplicateCluster(rs)).sort((a, b) => b.length - a.length)[0] || [];
  const signals = [];
  if (repeatShare >= 0.4) signals.push({ code: 'REPEAT_BUYERS', points: 35, detail: `${pct(repeatShare)} đơn (${repeatOrders.length}/${known.length}) đến từ ${repeat.length} người mua lặp lại ≥3 lần trong ${WINDOW_DAYS} ngày` });
  if (sharedAccounts >= 3) signals.push({ code: 'SHARED_IDENTITY', points: 30, detail: `${sharedAccounts} tài khoản mua hàng dùng chung ${shared.length} số điện thoại nhận hàng` });
  if (cluster.length >= 8) signals.push({ code: 'TEMPLATE_REVIEWS', points: 20, detail: `${cluster.length} đánh giá gần như giống hệt nhau` });
  if (!signals.some((x) => x.code === 'REPEAT_BUYERS') || signals.length < 2) return null;
  const fake = repeatOrders.reduce((n, o) => n + (o.totalVnd || 0), 0);
  return finding('BRUSHING', { entity: s, label: sellerLabel(s), signals,
    evidence: [...repeat.slice(0, 3).flatMap((g) => g.slice(0, 2)).map((o) => ({ type: 'order', ref: o.code, note: `người mua lặp lại (${(byId.get(ident(o)) || []).length} đơn)` })), ...cluster.slice(0, 4).map((r) => ({ type: 'review', ref: r.code, note: `${r.rating}★ mẫu lặp lại` }))],
    impact: { fakeGmvVnd: fake, note: `Khoảng ${vnd(fake)} doanh số có thể là ảo — làm sai lượt bán/xếp hạng mà người mua nhìn thấy.` } });
}

/** Contact details / "transfer first" in listings, seller answers or replies; buyer reports; cancellations after contact. */
export function detectOffPlatform(w, s) {
  const id = String(s._id);
  const signals = []; const evidence = [];
  const ls = (w.listingsBySeller.get(id) || []).filter((l) => l.status !== 'REMOVED' && mentionsOffPlatform(`${l.description || ''} ${l.sellerNote || ''}`));
  if (ls.length) { signals.push({ code: 'LISTING_TEXT', points: 45, detail: `${ls.length} niêm yết ghi số Zalo/mời chuyển khoản ngoài sàn` }); evidence.push(...ls.slice(0, 4).map((l) => ({ type: 'listing', ref: l.code, note: 'mô tả mời giao dịch ngoài sàn' }))); }
  const tk = (w.ticketsBySeller.get(id) || []).filter((x) => mentionsOffPlatform(x.answer));
  const rp = (w.reviewsBySeller.get(id) || []).filter((r) => r.sellerReply?.text && mentionsOffPlatform(r.sellerReply.text));
  if (tk.length + rp.length) { signals.push({ code: 'SELLER_MESSAGES', points: 40, detail: `${tk.length + rp.length} câu trả lời của shop hướng khách sang Zalo/chuyển khoản riêng` }); evidence.push(...tk.slice(0, 3).map((x) => ({ type: 'ticket', ref: x.code, note: 'shop trả lời khách' })), ...rp.slice(0, 2).map((r) => ({ type: 'review', ref: r.code, note: 'phản hồi đánh giá' }))); }
  const ev = w.eventsBySeller.get(id) || [];
  if (ev.length) { signals.push({ code: 'BUYER_REPORTS', points: 40, detail: `${ev.length} báo cáo của người mua: shop yêu cầu chuyển khoản ngoài sàn` }); evidence.push(...ev.slice(0, 3).map((e) => ({ type: 'event', ref: e.code, note: 'báo cáo người mua' }))); }
  if (!signals.length) return null;
  const complaints = (w.reviewsBySeller.get(id) || []).filter((r) => r.rating <= 3 && mentionsOffPlatform(r.text));
  if (complaints.length) { signals.push({ code: 'BUYER_COMPLAINTS', points: 15, detail: `${complaints.length} đánh giá của khách kể bị mời giao dịch ngoài sàn` }); evidence.push(...complaints.slice(0, 2).map((r) => ({ type: 'review', ref: r.code, note: `${r.rating}★` }))); }
  const orders = (w.ordersBySeller.get(id) || []).filter(inWindow(w));
  const cancelled = orders.filter((o) => o.status === 'CANCELLED');
  if (orders.length >= 15 && cancelled.length / orders.length >= 0.3) signals.push({ code: 'CANCEL_SPIKE', points: 15, detail: `${pct(cancelled.length / orders.length)} đơn bị hủy (${cancelled.length}/${orders.length}) — dấu hiệu chốt đơn ngoài sàn` });
  const lost = cancelled.reduce((n, o) => n + (o.totalVnd || 0), 0) * config.platformFeeRate;
  return finding('OFF_PLATFORM', { entity: s, label: sellerLabel(s), signals, evidence,
    impact: { revenueLossVnd: lost, note: `Ước tính mất ~${vnd(lost)} phí sàn từ ${cancelled.length} đơn bị hủy (phí ${pct(config.platformFeeRate)}); giao dịch ngoài sàn không được bảo vệ.` } });
}

/** Item priced far below market while the shipping fee is several times the norm and the buyer total ends up near market. */
export function detectFeeEvasion(w, s) {
  const id = String(s._id);
  const orders = (w.ordersBySeller.get(id) || []).filter(inWindow(w)).filter((o) => !DEAD.has(o.status));
  const hits = [];
  for (const l of (w.listingsBySeller.get(id) || []).filter((x) => x.status === 'ACTIVE')) {
    const os = others(w, l);
    if (os.length < 2) continue;
    const medP = median(os.map((o) => o.priceVnd)); const medS = median(os.map((o) => o.shippingFeeVnd || 0));
    const ship = l.shippingFeeVnd || 0;
    if (ship >= 100000 && ship >= 3 * Math.max(medS, 15000) && l.priceVnd <= 0.75 * medP && l.priceVnd + ship >= 0.8 * medP) {
      const units = orders.reduce((n, o) => n + o.items.filter((it) => String(it.listingId) === String(l._id)).reduce((k, it) => k + it.quantity, 0), 0);
      hits.push({ l, medP, medS, units, shifted: (ship - medS) * units });
    }
  }
  if (!hits.length) return null;
  const units = hits.reduce((n, h) => n + h.units, 0);
  const signals = [{ code: 'SHIPPING_INFLATED', points: Math.min(70, 35 * hits.length), detail: `${hits.length} niêm yết giá chỉ ${pct(hits[0].l.priceVnd / hits[0].medP)} giá thị trường nhưng phí ship ${vnd(hits[0].l.shippingFeeVnd)} (thị trường ~${vnd(hits[0].medS)})` }];
  if (units >= 20) signals.push({ code: 'VOLUME', points: 20, detail: `${units} sản phẩm đã bán theo cách này trong ${WINDOW_DAYS} ngày` });
  const shifted = hits.reduce((n, h) => n + h.shifted, 0);
  const lost = shifted * config.platformFeeRate;
  return finding('FEE_EVASION', { entity: s, label: sellerLabel(s), signals,
    evidence: hits.slice(0, 5).map((h) => ({ type: 'listing', ref: h.l.code, note: `giá ${vnd(h.l.priceVnd)} + ship ${vnd(h.l.shippingFeeVnd)} (giá TT ~${vnd(h.medP)})` })),
    impact: { revenueLossVnd: lost, note: `~${vnd(shifted)} giá trị hàng bị chuyển sang phí ship → sàn mất ~${vnd(lost)} phí (${pct(config.platformFeeRate)}) trong ${WINDOW_DAYS} ngày.` } });
}

/** Price hiked shortly before a "sale" back to the normal price, and a struck-through original price far above market. */
export function detectFakeDiscount(w, s) {
  const id = String(s._id);
  const hits = [];
  for (const l of (w.listingsBySeller.get(id) || []).filter((x) => x.status === 'ACTIVE')) {
    const os = others(w, l); const snaps = (w.snapshotsByListing.get(String(l._id)) || []).sort((a, b) => new Date(a.observedAt) - new Date(b.observedAt));
    if (os.length < 2 || snaps.length < 3) continue;
    const medP = median(os.map((o) => o.priceVnd));
    const inflated = (l.originalPriceVnd || 0) >= 1.4 * medP && l.originalPriceVnd >= 1.3 * l.priceVnd;
    const recent = snaps.filter((x) => new Date(x.observedAt).getTime() >= w.now - 30 * DAY);
    const older = snaps.filter((x) => new Date(x.observedAt).getTime() < w.now - 21 * DAY);
    const peak = recent.reduce((m, x) => Math.max(m, x.priceVnd), 0);
    const base = median(older.map((x) => x.priceVnd));
    const hike = older.length >= 2 && peak >= 1.3 * l.priceVnd && Math.abs(base - l.priceVnd) / l.priceVnd <= 0.1;
    if (inflated && hike) hits.push({ l, medP, peak, base });
  }
  if (!hits.length) return null;
  const orders = (w.ordersBySeller.get(id) || []).filter(inWindow(w, 14)).filter((o) => !DEAD.has(o.status) && o.items.some((it) => hits.some((h) => String(h.l._id) === String(it.listingId))));
  const gmv = orders.reduce((n, o) => n + (o.totalVnd || 0), 0);
  const h0 = hits[0];
  return finding('FAKE_DISCOUNT', { entity: s, label: sellerLabel(s), maxScore: 75,
    signals: [
      { code: 'PRE_SALE_HIKE', points: 25 * hits.length, detail: `${hits.length} niêm yết tăng giá lên ~${vnd(h0.peak)} trong 30 ngày rồi "giảm" về ${vnd(h0.l.priceVnd)} — đúng bằng giá trước đó (~${vnd(h0.base)})` },
      { code: 'INFLATED_ORIGINAL', points: 20 * hits.length, detail: `giá gốc gạch ngang ${vnd(h0.l.originalPriceVnd)} cao gấp ${(h0.l.originalPriceVnd / h0.medP).toFixed(1).replace('.', ',')} lần giá thị trường (~${vnd(h0.medP)})` },
    ],
    evidence: hits.slice(0, 5).map((h) => ({ type: 'listing', ref: h.l.code, note: `giá gốc ${vnd(h.l.originalPriceVnd)}, đỉnh 30 ngày ${vnd(h.peak)}, giá bán ${vnd(h.l.priceVnd)}` })),
    impact: { refundExposureVnd: gmv, note: `${orders.length} đơn (${vnd(gmv)}) trong 14 ngày mua theo "giá giảm" không có thật — có thể bị khiếu nại/đòi hoàn.` } });
}

const FAKE_WORDS = /giả|fake|nhái|không (phải )?chính hãng|hàng dỏm|không phải hàng của hãng/i;
/** Many "suspected fake" returns, reviews calling it fake, branded goods far below market. */
export function detectCounterfeit(w, s) {
  const id = String(s._id);
  const rets = w.returnsBySeller.get(id) || [];
  const fake = rets.filter((x) => x.reasonCode === 'SUSPECTED_FAKE');
  if (fake.length < 3) return null;
  const nad = rets.filter((x) => x.reasonCode === 'NOT_AS_DESCRIBED');
  const orders = (w.ordersBySeller.get(id) || []).filter((o) => !DEAD.has(o.status));
  const signals = [{ code: 'FAKE_RETURNS', points: fake.length >= 5 ? 55 : 45, detail: `${fake.length} yêu cầu trả hàng lý do "nghi hàng giả" trong ${LONG_DAYS} ngày` }];
  if (fake.length + nad.length >= 5 && (fake.length + nad.length) / Math.max(1, orders.length) >= 0.08) signals.push({ code: 'RETURN_RATE', points: 15, detail: `${pct((fake.length + nad.length) / Math.max(1, orders.length))} đơn bị trả vì hàng giả/không đúng mô tả` });
  const words = (w.reviewsBySeller.get(id) || []).filter((r) => r.rating <= 2 && FAKE_WORDS.test(r.text || ''));
  if (words.length >= 3) signals.push({ code: 'FAKE_REVIEWS', points: 20, detail: `${words.length} đánh giá 1–2★ tố hàng giả/nhái` });
  const cheap = (w.listingsBySeller.get(id) || []).filter((l) => l.status === 'ACTIVE').map((l) => ({ l, os: others(w, l) })).filter(({ l, os }) => os.length >= 2 && l.priceVnd <= 0.6 * median(os.map((o) => o.priceVnd)));
  if (cheap.length) signals.push({ code: 'DEEP_DISCOUNT', points: 10, detail: `${cheap.length} niêm yết rẻ hơn 40% so với các shop khác` });
  const exposure = [...fake, ...nad].reduce((n, x) => n + (x.refundAmountVnd || 0), 0) + orders.filter((o) => o.status === 'PAID').reduce((n, o) => n + (o.totalVnd || 0), 0);
  return finding('COUNTERFEIT', { entity: s, label: sellerLabel(s), signals,
    evidence: [...fake.slice(0, 4).map((x) => ({ type: 'return', ref: x.code, note: 'nghi hàng giả' })), ...words.slice(0, 3).map((r) => ({ type: 'review', ref: r.code, note: `${r.rating}★` })), ...cheap.slice(0, 2).map(({ l }) => ({ type: 'listing', ref: l.code, note: 'giá rẻ bất thường' }))],
    impact: { refundExposureVnd: exposure, note: `Đã/đang phải hoàn ~${vnd([...fake, ...nad].reduce((n, x) => n + (x.refundAmountVnd || 0), 0))}; cộng đơn đã thanh toán chưa giao, rủi ro hoàn tiền ~${vnd(exposure)}.` } });
}

/** Paid orders that never ship. */
export function detectNonDelivery(w, s) {
  const orders = (w.ordersBySeller.get(String(s._id)) || []).filter(inWindow(w)).filter((o) => !DEAD.has(o.status));
  const stuck = orders.filter((o) => o.status === 'PAID' && new Date(o.placedAt).getTime() < w.now - 5 * DAY);
  if (stuck.length < 8 || stuck.length / Math.max(1, orders.length) < 0.3) return null;
  const ageDays = Math.floor((w.now - new Date(s.joinedAt).getTime()) / DAY);
  const gmv = stuck.reduce((n, o) => n + (o.totalVnd || 0), 0);
  const signals = [{ code: 'STUCK_ORDERS', points: stuck.length >= 15 ? 55 : 45, detail: `${stuck.length}/${orders.length} đơn đã thanh toán quá 5 ngày vẫn chưa giao` }];
  if (ageDays < 60) signals.push({ code: 'NEW_SHOP', points: 15, detail: `gian hàng mới mở ${ageDays} ngày` });
  if (gmv >= 20000000) signals.push({ code: 'HIGH_VALUE', points: 20, detail: `tổng tiền khách đã trả ${vnd(gmv)}` });
  const pending = orders.filter((o) => o.status === 'PAID').reduce((n, o) => n + (o.totalVnd || 0), 0);
  return finding('NON_DELIVERY', { entity: s, label: sellerLabel(s), signals,
    evidence: stuck.sort((a, b) => new Date(a.placedAt) - new Date(b.placedAt)).slice(0, 6).map((o) => ({ type: 'order', ref: o.code, note: `${vnd(o.totalVnd)}, ${Math.floor((w.now - new Date(o.placedAt).getTime()) / DAY)} ngày chưa giao` })),
    impact: { refundExposureVnd: pending, note: `Khách đã trả ${vnd(pending)} cho đơn chưa giao — nếu shop biến mất, sàn phải hoàn số tiền này.` } });
}

/** Template / burst reviews (unverified) on one listing. */
export function detectReviewManipulation(w, s) {
  const byListing = new Map();
  for (const r of w.reviewsBySeller.get(String(s._id)) || []) { const k = String(r.listingId); if (!byListing.has(k)) byListing.set(k, []); byListing.get(k).push(r); }
  let cluster = []; let burst = { count: 0 }; let burstRs = [];
  for (const rs of byListing.values()) {
    if (rs.length < 8) continue;
    const c = nearDuplicateCluster(rs); if (c.length > cluster.length) cluster = c;
    const b = maxWindowCount(rs);
    if (b.count > burst.count) { burst = b; burstRs = rs.filter((r) => { const t = new Date(r.reviewDate).getTime(); return t >= b.start && t <= b.end; }); }
  }
  const signals = [];
  if (cluster.length >= 10) signals.push({ code: 'TEMPLATE_CLUSTER', points: 45, detail: `${cluster.length} đánh giá gần như giống hệt nhau trên một niêm yết` });
  const unverified = burstRs.length ? burstRs.filter((r) => !r.verifiedPurchase).length / burstRs.length : 0;
  if (burst.count >= 15 && unverified >= 0.6) signals.push({ code: 'UNVERIFIED_BURST', points: 30, detail: `${burst.count} đánh giá trong 72 giờ, ${pct(unverified)} không có đơn mua xác thực` });
  if (!signals.length) return null;
  return finding('REVIEW_MANIPULATION', { entity: s, label: sellerLabel(s), signals,
    evidence: [...cluster, ...burstRs].slice(0, 6).map((r) => ({ type: 'review', ref: r.code, note: `${r.rating}★${r.verifiedPurchase ? '' : ', chưa xác thực mua'}` })),
    impact: { note: 'Đánh giá giả làm người mua tin nhầm; ảnh hưởng uy tín của toàn bộ hệ thống đánh giá.' } });
}

/** Shops sharing a phone or bank account fingerprint; a banned member makes it ban evasion. Address alone is not enough. */
export function detectLinkedAccounts(w) {
  const withKyc = w.sellers.filter((s) => s.kyc?.phoneHash || s.kyc?.bankAccountHash);
  const parent = new Map(withKyc.map((s) => [String(s._id), String(s._id)]));
  const find = (x) => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); } return x; };
  const union = (a, b) => parent.set(find(a), find(b));
  for (const field of ['phoneHash', 'bankAccountHash']) {
    const first = new Map();
    for (const s of withKyc) { const h = s.kyc?.[field]; if (!h) continue; if (first.has(h)) union(String(s._id), first.get(h)); else first.set(h, String(s._id)); }
  }
  const clusters = new Map();
  for (const s of withKyc) { const root = find(String(s._id)); if (!clusters.has(root)) clusters.set(root, []); clusters.get(root).push(s); }
  const out = [];
  for (const members of clusters.values()) {
    if (members.length < 2) continue;
    const dup = (f) => { const seen = new Map(); for (const m of members) { const h = m.kyc?.[f]; if (h) seen.set(h, (seen.get(h) || 0) + 1); } return [...seen.values()].some((n) => n >= 2); };
    const banned = members.filter((m) => m.status === 'BANNED');
    const live = members.filter((m) => m.status !== 'BANNED').sort((a, b) => new Date(b.joinedAt) - new Date(a.joinedAt)); // a shop an admin only SUSPENDED stays in the group
    if (!live.length) continue;
    const signals = [];
    if (dup('phoneHash')) signals.push({ code: 'SHARED_PHONE', points: 25, detail: 'dùng chung số điện thoại đăng ký' });
    if (dup('bankAccountHash')) signals.push({ code: 'SHARED_BANK', points: 30, detail: 'nhận tiền vào cùng một tài khoản ngân hàng' });
    if (banned.length) signals.push({ code: 'BANNED_MEMBER', points: 50, critical: true, detail: `liên kết với gian hàng đã bị khóa ${banned.map((b) => b.code).join(', ')}` });
    const entity = live[0];
    const pending = live.flatMap((m) => w.ordersBySeller.get(String(m._id)) || []).filter((o) => o.status === 'PAID').reduce((n, o) => n + (o.totalVnd || 0), 0);
    const f = finding('LINKED_ACCOUNTS', { entity, label: `${sellerLabel(entity)} + ${members.length - 1} gian hàng liên kết`, signals, relatedSellerIds: members.filter((m) => m !== entity).map((m) => m._id),
      summary: `${members.length} gian hàng (${members.map((m) => m.code).join(', ')}) ${signals.map((x) => x.detail).join(', ')}`,
      evidence: members.map((m) => ({ type: 'seller', ref: m.code, note: `${m.displayName} — ${m.status === 'BANNED' ? 'ĐÃ KHÓA' : `mở ${Math.floor((w.now - new Date(m.joinedAt).getTime()) / DAY)} ngày${m.status === 'SUSPENDED' ? ', đang tạm ngưng' : ''}`}` })),
      impact: { refundExposureVnd: pending, note: `Đơn đã thanh toán chưa hoàn tất ở các shop còn hoạt động: ${vnd(pending)}.` } });
    if (f) out.push(f);
  }
  return out;
}

// ---------------------------------------------------------------- buyers
/** Most orders end in a refund request, the same photo reused as "evidence" on different orders. */
export function detectRefundAbuse(w, uid) {
  const rets = w.returnsByUser.get(uid) || [];
  if (rets.length < 2) return null;
  const orders = w.ordersByUser.get(uid) || [];
  const signals = [];
  const rate = rets.length / Math.max(1, orders.length);
  if (rets.length >= 4 && rate >= 0.5) signals.push({ code: 'MANY_RETURNS', points: 40, detail: `${rets.length}/${orders.length} đơn có yêu cầu trả hàng/hoàn tiền (${pct(rate)})` });
  const ordersByHash = new Map();
  for (const x of rets) for (const e of x.evidence || []) { if (!e.sha256) continue; if (!ordersByHash.has(e.sha256)) ordersByHash.set(e.sha256, new Set()); ordersByHash.get(e.sha256).add(String(x.orderId)); }
  const reusedHashes = [...ordersByHash.entries()].filter(([, set]) => set.size >= 2).map(([h]) => h);
  const reusedReturns = rets.filter((x) => (x.evidence || []).some((e) => reusedHashes.includes(e.sha256)));
  if (reusedReturns.length >= 2) signals.push({ code: 'REUSED_PHOTOS', points: reusedReturns.length >= 4 ? 50 : 40, detail: `${reusedHashes.length} ảnh bằng chứng được dùng lại cho ${reusedReturns.length} yêu cầu ở các đơn khác nhau` });
  if (!signals.length) return null;
  const sellers = new Set(rets.map((x) => String(x.sellerId)));
  if (sellers.size >= 3) signals.push({ code: 'MANY_SELLERS', points: 10, detail: `trả hàng ở ${sellers.size} shop khác nhau` });
  const u = w.users.find((x) => String(x._id) === uid);
  if (!u) return null;
  const refunded = rets.filter((x) => x.status === 'REFUNDED').reduce((n, x) => n + (x.refundAmountVnd || 0), 0);
  const pending = rets.filter((x) => !['REFUNDED', 'REJECTED', 'CANCELLED'].includes(x.status)).reduce((n, x) => n + (x.refundAmountVnd || 0), 0);
  return finding('REFUND_ABUSE', { entityType: 'USER', entity: u, label: `${u.name} (${u.email})`, signals,
    evidence: [...reusedReturns, ...rets].slice(0, 8).map((x) => ({ type: 'return', ref: x.code, note: `${x.reasonCode}${(x.evidence || []).some((e) => reusedHashes.includes(e.sha256)) ? ', ảnh dùng lại' : ''}` })),
    impact: { refundExposureVnd: refunded + pending, note: `Đã hoàn ${vnd(refunded)}; đang chờ duyệt ${vnd(pending)}.` } });
}

const SELLER_DETECTORS = [detectBrushing, detectOffPlatform, detectFeeEvasion, detectFakeDiscount, detectCounterfeit, detectNonDelivery, detectReviewManipulation];

/** Run every detector over the platform. Banned shops are only inspected through their links to live shops. */
export function detectAll(w) {
  const out = [];
  for (const s of w.sellers) {
    if (s.status === 'BANNED') continue;
    for (const d of SELLER_DETECTORS) { const f = d(w, s); if (f) out.push(f); }
  }
  out.push(...detectLinkedAccounts(w));
  for (const uid of w.returnsByUser.keys()) { const f = detectRefundAbuse(w, uid); if (f) out.push(f); }
  return out.sort((a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] || b.score - a.score);
}
