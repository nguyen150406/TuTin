// Fraud lab: SYNTHETIC shops and buyer accounts that commit (or only LOOK like they commit) platform fraud, used to
// exercise and score the Trust & Safety agent. Each scenario has a ground-truth label in FraudGroundTruth; detectors
// never read that collection — it is only used to compute precision / recall after a scan.
//
// Fraud:     SLR-701 brushing (self-buying ring)      SLR-702 off-platform diversion     SLR-703 fee evasion via shipping
//            SLR-704 fake discount (pre-sale hike)     SLR-705 counterfeit                SLR-706/707/708 ban evasion ring
//            SLR-709 take-the-money-and-run            2 buyers abusing refunds (reused photos)
// Innocent:  SLR-751 brand-new honest shop            SLR-752 genuine flash sale         SLR-753 viral product spike
//            SLR-754 bulky goods, high real shipping   SLR-755 one big corporate buyer     SLR-756/757 share an office address
//            1 buyer with a couple of legitimate returns, 1 corporate buyer account
//
// Deterministic (fixed seed). Dates are relative to "today" and slid forward by refreshFraudLabDates().
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { Product, Listing, Seller, Review, Order, User, ReturnRequest, SupportTicket, PriceSnapshot, SellerRiskEvent, FraudGroundTruth, FraudCase, mongoose } from '../models/index.js';
import { makeRand } from '../utils/rng.js';
import { norm } from '../utils/text.js';
import { buildProducts } from './catalog.js';
import { reviewText, sampleRating } from './reviews.js';
import { SEED } from './generate.js';

const DAY = 86400000;
const ORDER_PREFIX = 'LAB-ORD-';
const LAB_EMAIL = /@lab\.trustmart\.demo$/;
export const LAB_SELLER_CODES = ['SLR-701', 'SLR-702', 'SLR-703', 'SLR-704', 'SLR-705', 'SLR-706', 'SLR-707', 'SLR-708', 'SLR-709', 'SLR-751', 'SLR-752', 'SLR-753', 'SLR-754', 'SLR-755', 'SLR-756', 'SLR-757'];
const { ObjectId } = mongoose.Types;

/** SHA-256 of a normalised identity value (phone, bank account, address). The raw value is never stored. */
export const kycHash = (v) => crypto.createHash('sha256').update(norm(String(v)).replace(/\s/g, '')).digest('hex');

const LAST = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Vũ', 'Đặng', 'Bùi', 'Đỗ', 'Ngô', 'Dương', 'Lý', 'Phan', 'Võ', 'Huỳnh'];
const FIRST = ['An', 'Bình', 'Chi', 'Dũng', 'Giang', 'Hà', 'Huy', 'Khánh', 'Linh', 'Minh', 'Nam', 'Ngọc', 'Phương', 'Quân', 'Thảo', 'Trang', 'Tuấn', 'Vy', 'Yến', 'Sơn', 'Lộc', 'Hiếu'];
const STREETS = ['Lê Lợi', 'Nguyễn Trãi', 'Trần Hưng Đạo', 'Hai Bà Trưng', 'Lý Thường Kiệt', 'Cách Mạng Tháng 8', 'Phan Đình Phùng', 'Điện Biên Phủ', 'Võ Văn Tần', 'Pasteur'];
const CITIES = ['Quận 1, TP. HCM', 'Quận 3, TP. HCM', 'TP. Thủ Đức', 'Cầu Giấy, Hà Nội', 'Đống Đa, Hà Nội', 'Hải Châu, Đà Nẵng', 'Ninh Kiều, Cần Thơ', 'Biên Hòa, Đồng Nai'];
const BRUSH_TEXT = 'Hàng đẹp lắm shop ơi, đóng gói kỹ, giao siêu nhanh, chất lượng tuyệt vời, sẽ mua lần nữa';
const BRUSH_TAIL = ['', ' nha', ' ạ', ' luôn', ' 5 sao', '!!'];
const FAKE_REVIEWS = [
  'Hàng fake rõ ràng, logo in lệch, tem chống hàng giả bóc ra là rách. Không phải chính hãng như shop quảng cáo.',
  'Mua về so với hàng chính hãng của bạn thì khác hẳn, mùi nhựa nồng, đường may lỗi. Hàng nhái.',
  'Kiểm tra mã serial trên web hãng thì không tồn tại. Đây là hàng giả, mọi người đừng mua.',
  'Hộp in sai chính tả tên hãng, chất lượng kém xa hàng thật. Shop bán hàng nhái giá rẻ.',
  'Dùng 2 ngày đã hỏng, mang ra trung tâm bảo hành thì họ nói không phải hàng của hãng.',
];

const round1k = (x) => Math.max(1000, Math.round(x / 1000) * 1000);

export async function buildFraudLab(now = new Date()) {
  const r = makeRand(SEED + 700);
  const today = now.getTime();
  const ago = (d, jitterH = 10) => new Date(today - d * DAY - r.int(0, jitterH) * 3600000);
  const typeOf = new Map(buildProducts(makeRand(SEED)).map((p) => [p.sku, p.type_label]));

  // ---- market reference for every product (other sellers' active listings) ----
  const agg = await Listing.aggregate([
    { $match: { status: 'ACTIVE', code: { $not: /^LST-(9|7)\d{3}$/ } } },
    { $group: { _id: '$productId', prices: { $push: '$priceVnd' }, ships: { $push: '$shippingFeeVnd' } } },
  ]);
  const mid = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
  const market = new Map(agg.map((x) => [String(x._id), { med: mid(x.prices), prices: x.prices }]));
  const products = (await Product.find({}, 'sku name brand categorySlug').sort({ sku: 1 }).lean()).filter((p) => (market.get(String(p._id))?.prices.length || 0) >= 2);
  const used = new Set();
  const pick = (n, filter = () => true) => {
    let pool = r.shuffle(products.filter((p) => !used.has(p.sku) && filter(p, market.get(String(p._id)).med)));
    if (pool.length < n) pool = [...pool, ...r.shuffle(products.filter((p) => !used.has(p.sku) && !pool.includes(p)))];
    const out = pool.slice(0, n); out.forEach((p) => used.add(p.sku));
    return out;
  };

  const sellers = []; const listings = []; const orders = []; const reviews = []; const returns = []; const tickets = []; const snapshots = []; const users = []; const events = []; const truth = [];
  let oseq = 1; let rseq = 1; let tseq = 1; let rtseq = 1; let pseq = 1;
  const phone = () => `09${String(r.int(10000000, 99999999))}`;
  const person = () => `${r.pick(LAST)} ${r.pick(FIRST)}`;
  const address = () => `${r.int(1, 399)} ${r.pick(STREETS)}, ${r.pick(CITIES)}`;
  const alias = (name) => `${name.split(' ')[0]} ${name.split(' ').at(-1)[0]}.`;

  const mkSeller = (code, displayName, o) => {
    const s = { _id: new ObjectId(), code, displayName, sellerType: o.type || 'SMALL_SHOP', verificationStatus: o.ver || 'UNVERIFIED', joinedAt: new Date(today - o.age * DAY), description: o.desc,
      status: o.status || 'ACTIVE', kyc: o.kyc || { phoneHash: kycHash(phone()), bankAccountHash: kycHash(`VCB-${r.int(1e9, 9e9)}`), addressHash: kycHash(address()) },
      responseRate: o.resp ?? r.float(0.85, 0.98), complaintRate: o.complaint ?? r.float(0.002, 0.02), baseCompleted: o.baseCompleted ?? 0, scenario: o.scenario };
    sellers.push(s); return s;
  };
  const mkListing = (s, p, o = {}) => {
    const m = market.get(String(p._id));
    let price = round1k(m.med * (o.priceFactor ?? r.float(0.97, 1.03)));
    while (m.prices.includes(price)) price += 1000; // every shop selling the same product has a different price
    m.prices.push(price);
    const l = { _id: new ObjectId(), code: `LST-${7100 + listings.length + 1}`, productId: p._id, product: p, sellerId: s._id, seller: s, listingTitle: p.name,
      listedAt: new Date(Math.max(s.joinedAt.getTime() + DAY, today - (o.listedDaysAgo ?? 90) * DAY)), priceVnd: price, originalPriceVnd: o.original ? Math.max(price, round1k(o.original(m.med))) : price,
      shippingFeeVnd: o.ship ?? r.pick([0, 15000, 20000, 25000]), stockQuantity: o.stock ?? r.int(20, 200), status: o.status || 'ACTIVE',
      description: o.description || `${p.name}. Hàng mới, đóng gói cẩn thận, giao toàn quốc.`, sellerNote: o.sellerNote || '', scenarioLabel: `LAB_${s.scenario}`, med: m.med };
    listings.push(l); return l;
  };
  const mkOrder = (l, { daysAgo, status, buyer, qty = 1 }) => {
    const sub = l.priceVnd * qty;
    const o = { _id: new ObjectId(), code: `${ORDER_PREFIX}${String(oseq++).padStart(5, '0')}`, userId: buyer.userId, buyerAlias: alias(buyer.name), status,
      items: [{ _id: new ObjectId(), listingId: l._id, productId: l.productId, sellerId: l.sellerId, nameSnapshot: l.product.name, sellerNameSnapshot: l.seller.displayName, priceSnapshot: l.priceVnd, shippingFeeSnapshot: l.shippingFeeVnd, quantity: qty }],
      subtotalVnd: sub, shippingTotalVnd: l.shippingFeeVnd, totalVnd: sub + l.shippingFeeVnd, placedAt: ago(daysAgo), shippingAddress: { fullName: buyer.name, phone: buyer.phone, line: buyer.line }, isSynthetic: true, l };
    orders.push(o); return o;
  };
  const stranger = () => { const name = person(); return { name, phone: phone(), line: address() }; };
  const mkUser = (key, o = {}) => { const name = o.name || person(); const u = { _id: new ObjectId(), email: `${key}@lab.trustmart.demo`, name, phone: o.phone || phone(), line: o.line || address() }; users.push(u); return { userId: u._id, name, phone: u.phone, line: u.line, user: u }; };
  const mkReview = (l, { rating, text, daysAgo, author, verified = true, reply, label }) => {
    reviews.push({ code: `REV-L${String(rseq++).padStart(4, '0')}`, productId: l.productId, sellerId: l.sellerId, listingId: l._id, authorAlias: author || alias(person()), rating, text: text ?? reviewText(r, { type_label: typeOf.get(l.product.sku) }, rating),
      reviewDate: ago(daysAgo, 6), verifiedPurchase: verified, helpfulCount: r.int(0, 6), sellerReply: reply ? { text: reply, repliedAt: ago(Math.max(0, daysAgo - 1), 2) } : undefined, isSynthetic: true, scenarioLabel: label || `LAB_${l.seller.scenario}` });
  };
  const mkReturn = (o, { reason, status, detail, hashes, daysAfter = 3 }) => {
    const it = o.items[0];
    const created = new Date(o.placedAt.getTime() + daysAfter * DAY);
    returns.push({ code: `LAB-RT-${String(rtseq++).padStart(4, '0')}`, userId: o.userId, orderId: o._id, orderItemId: it._id, listingId: it.listingId, productId: it.productId, sellerId: it.sellerId,
      nameSnapshot: it.nameSnapshot, sellerNameSnapshot: it.sellerNameSnapshot, unitPriceVnd: it.priceSnapshot, quantity: 1, reasonCode: reason, reasonDetail: detail,
      evidence: hashes.map((h) => ({ url: `/api/v1/img/${o.l.product.sku}.svg`, sha256: crypto.createHash('sha256').update(h).digest('hex') })),
      refundAmountVnd: it.priceSnapshot, shippingRefundVnd: 0, returnShippingBy: reason === 'CHANGED_MIND' ? 'BUYER' : 'SELLER', status, active: !['REJECTED', 'CANCELLED'].includes(status), requestedVia: 'UI',
      timeline: [{ status: 'REQUESTED', note: 'Yêu cầu trả hàng (mô phỏng)', actor: 'BUYER', at: created }, ...(status === 'REFUNDED' ? [{ status: 'REFUNDED', note: 'Đã hoàn tiền mô phỏng', actor: 'SYSTEM', at: new Date(created.getTime() + 4 * DAY) }] : [])],
      refundedAt: status === 'REFUNDED' ? new Date(created.getTime() + 4 * DAY) : undefined, createdAt: created, updatedAt: created });
    if (status === 'REFUNDED') o.status = 'REFUNDED';
  };
  const statusFor = (d, { cancel = 0.03, refund = 0.02 } = {}) => { const x = r.next(); if (d <= 2) return x < 0.1 ? 'CANCELLED' : 'PAID'; if (d <= 5) return x < cancel ? 'CANCELLED' : x < 0.55 ? 'PAID' : 'COMPLETED'; return x < cancel ? 'CANCELLED' : x < cancel + refund ? 'REFUNDED' : 'COMPLETED'; };
  const organic = (l, n, maxDays, opts = {}) => { for (let k = 0; k < n; k++) { const d = r.int(opts.minDays ?? 1, maxDays); mkOrder(l, { daysAgo: d, status: statusFor(d, opts), buyer: stranger() }); } };
  const organicReviews = (l, n, maxDays, mean = 4.3) => { for (let k = 0; k < n; k++) mkReview(l, { rating: sampleRating(r, mean), daysAgo: r.int(1, maxDays) }); };
  const fraud = (s, expected, note) => truth.push({ entityType: 'SELLER', entityId: s._id, entityCode: s.code, label: 'FRAUD', scenario: s.scenario, expectedDetectors: expected, note, source: 'FRAUD_LAB' });
  const innocent = (s, note) => truth.push({ entityType: 'SELLER', entityId: s._id, entityCode: s.code, label: 'INNOCENT', scenario: s.scenario, expectedDetectors: [], note, source: 'FRAUD_LAB' });

  // ======================= FRAUD =======================
  // 701 — brushing: 8 sock-puppet buyer accounts on 2 phone numbers place ~70% of orders and leave near-identical 5★ reviews
  {
    const s = mkSeller('SLR-701', 'Siêu Rẻ 88 Store', { age: 52, ver: 'PENDING', scenario: 'BRUSHING', desc: 'Chuyên phụ kiện giá rẻ, hàng luôn sẵn kho.', baseCompleted: 0 });
    const ls = pick(3).map((p) => mkListing(s, p, { listedDaysAgo: 48 }));
    const p1 = phone(); const p2 = phone(); const line1 = address(); const line2 = address();
    const ring = Array.from({ length: 8 }, (_, i) => mkUser(`lab-ring-${String(i + 1).padStart(2, '0')}`, { phone: i < 5 ? p1 : p2, line: i < 5 ? line1 : line2 }));
    for (let k = 0; k < 90; k++) {
      const b = ring[k % ring.length]; const l = ls[r.chance(0.6) ? 0 : r.int(1, 2)]; const d = r.int(4, 46);
      mkOrder(l, { daysAgo: d, status: 'COMPLETED', buyer: b });
      mkReview(l, { rating: 5, text: BRUSH_TEXT + r.pick(BRUSH_TAIL), daysAgo: Math.max(1, d - 1), author: alias(b.name) });
    }
    ls.forEach((l) => organic(l, 9, 46));
    ls.forEach((l) => organicReviews(l, 3, 40, 3.6));
    fraud(s, ['BRUSHING'], '8 tài khoản ảo dùng chung 2 số điện thoại/địa chỉ tự mua ~70% đơn và để lại đánh giá 5★ gần giống nhau để đẩy lượt bán.');
  }
  // 702 — off-platform diversion: Zalo number in descriptions + seller answers, buyers cancel and pay outside (lost commission)
  {
    const s = mkSeller('SLR-702', 'Hàng Xách Tay Giá Gốc', { type: 'INDIVIDUAL', age: 75, scenario: 'OFF_PLATFORM', desc: 'Hàng xách tay Nhật, Hàn. Giá sỉ cho khách quen.' });
    const zalo = 'Inbox Zalo 0912 345 678 để được giá sỉ, chuyển khoản trước giảm thêm 10%, không cần đặt qua app.';
    const ls = pick(3).map((p) => mkListing(s, p, { priceFactor: r.float(0.88, 0.94), listedDaysAgo: 70, description: `Hàng xách tay chính hãng. ${zalo}` }));
    ls.forEach((l) => organic(l, 14, 60, { cancel: 0.45 }));
    const answers = ['Bạn nhắn Zalo 0912345678 shop báo giá rẻ hơn trên app nhé, chuyển khoản trực tiếp cho nhanh.', 'Hàng còn bạn ơi, liên hệ zalo shop để giao dịch riêng được giảm thêm.', 'Shop không chốt đơn trên sàn mã này, bạn kết bạn zalo 0912345678 nha.'];
    for (let k = 0; k < 6; k++) {
      const l = ls[k % 3];
      tickets.push({ code: `LAB-TK-${String(tseq++).padStart(3, '0')}`, sellerId: s._id, listingId: l._id, productId: l.productId, question: r.pick(['Còn hàng không shop?', 'Có bớt giá không ạ?', 'Hàng có bảo hành không shop?']), reason: 'Câu hỏi cần shop trả lời', status: 'ANSWERED', answer: answers[k % answers.length], createdAt: ago(r.int(3, 50)) });
    }
    organicReviews(ls[0], 4, 50, 3.8);
    mkReview(ls[1], { rating: 4, daysAgo: 12, reply: 'Cảm ơn bạn, lần sau nhắn zalo shop 0912345678 để được giá tốt hơn nhé.' });
    mkReview(ls[2], { rating: 2, text: 'Shop cứ bảo chuyển khoản qua Zalo, mình không dám nên hủy đơn.', daysAgo: 8 });
    fraud(s, ['OFF_PLATFORM'], 'Số Zalo trong mô tả và câu trả lời khách, mời chuyển khoản ngoài sàn; ~45% đơn bị hủy — sàn mất phí hoa hồng, người mua mất bảo vệ.');
  }
  // 703 — fee evasion: item price ~55% of market, the rest moved into a huge "shipping fee" (commission is charged on the item price)
  {
    const s = mkSeller('SLR-703', 'Điện Máy Freeship Ảo', { age: 210, ver: 'VERIFIED', scenario: 'FEE_EVASION', desc: 'Điện máy gia dụng giá cực rẻ.', baseCompleted: 300 });
    const ls = pick(4, (p, med) => med >= 450000 && med <= 9000000).map((p) => { const med = market.get(String(p._id)).med; return mkListing(s, p, { priceFactor: r.float(0.52, 0.58), ship: round1k(med * r.float(0.38, 0.44)), listedDaysAgo: 150 }); });
    ls.forEach((l) => organic(l, 15, 60));
    ls.forEach((l) => organicReviews(l, 2, 50, 4.0));
    fraud(s, ['FEE_EVASION'], 'Giá sản phẩm chỉ ~55% thị trường nhưng phí ship 38–44% giá trị: chuyển doanh thu sang phí ship để né phí sàn.');
  }
  // 704 — fake discount: price hiked ~55% two weeks before a "sale" back to the normal price, original price inflated to ~1.8x market
  {
    const s = mkSeller('SLR-704', 'Deal Sốc Mỗi Ngày', { type: 'MALL', age: 320, ver: 'VERIFIED', scenario: 'FAKE_DISCOUNT', desc: 'Săn deal giảm sâu mỗi ngày.', baseCompleted: 800 });
    const ls = pick(4).map((p) => mkListing(s, p, { priceFactor: r.float(0.98, 1.02), original: (med) => med * r.float(1.75, 1.9), listedDaysAgo: 200 }));
    for (const l of ls) {
      const hike = round1k(l.priceVnd * r.float(1.5, 1.6));
      for (const [d, price] of [[58, l.priceVnd], [45, l.priceVnd], [32, l.priceVnd], [24, l.priceVnd], [14, hike], [10, hike], [7, hike], [3, l.priceVnd], [0, l.priceVnd]]) snapshots.push({ l, priceVnd: price, daysAgo: d });
      organic(l, 12, 60);
    }
    ls.forEach((l) => organicReviews(l, 2, 50, 4.1));
    fraud(s, ['FAKE_DISCOUNT'], 'Nâng giá ~55% hai tuần trước đợt sale rồi "giảm" về giá cũ; giá gốc gạch ngang bị thổi lên ~1,8 lần giá thị trường.');
  }
  // 705 — counterfeit: half-price "brand" goods, many SUSPECTED_FAKE returns and "hàng giả" reviews
  {
    const s = mkSeller('SLR-705', 'Authentic Brand Outlet', { age: 130, scenario: 'COUNTERFEIT', desc: 'Hàng hiệu outlet chính hãng 100%, giá tốt nhất thị trường.', baseCompleted: 40 });
    const ls = pick(3, (p, med) => Boolean(p.brand) && med >= 200000 && med <= 4000000).map((p) => mkListing(s, p, { priceFactor: r.float(0.46, 0.52), listedDaysAgo: 120, description: 'Cam kết chính hãng 100%, fullbox, giá outlet rẻ nhất.' }));
    ls.forEach((l) => organic(l, 13, 75));
    const reasons = ['SUSPECTED_FAKE', 'SUSPECTED_FAKE', 'SUSPECTED_FAKE', 'SUSPECTED_FAKE', 'SUSPECTED_FAKE', 'SUSPECTED_FAKE', 'NOT_AS_DESCRIBED', 'NOT_AS_DESCRIBED', 'NOT_AS_DESCRIBED'];
    reasons.forEach((reason, i) => {
      const b = mkUser(`lab-victim-${String(i + 1).padStart(2, '0')}`);
      const o = mkOrder(ls[i % 3], { daysAgo: r.int(12, 60), status: 'COMPLETED', buyer: b });
      mkReturn(o, { reason, status: i < 6 ? 'REFUNDED' : 'PENDING_SELLER', detail: reason === 'SUSPECTED_FAKE' ? 'Tem chống giả bị rách, mã serial không tra được trên trang hãng, logo in lệch.' : 'Chất liệu và màu khác hẳn ảnh, không có hộp và phụ kiện như mô tả.', hashes: [`705-${i}-a`, `705-${i}-b`] });
    });
    FAKE_REVIEWS.forEach((text, i) => mkReview(ls[i % 3], { rating: i < 3 ? 1 : 2, text, daysAgo: r.int(5, 50) }));
    ls.forEach((l) => organicReviews(l, 2, 60, 3.9));
    fraud(s, ['COUNTERFEIT'], 'Hàng hiệu giá ~50% thị trường; 6 yêu cầu trả hàng nghi hàng giả, nhiều đánh giá 1–2★ tố hàng nhái.');
  }
  // 706/707/708 — ban evasion: a banned shop comes back under new names with the same phone / bank account
  {
    const K1 = kycHash('0987 111 222'); const B1 = kycHash('TCB-19033344455'); const A1 = kycHash('12 Nguyễn Trãi, Quận 1, TP. HCM');
    const banned = mkSeller('SLR-706', 'Shop Cũ Đã Khóa', { type: 'INDIVIDUAL', age: 420, status: 'BANNED', scenario: 'BAN_EVASION', desc: 'Gian hàng đã bị khóa vì lừa đảo (mô phỏng).', kyc: { phoneHash: K1, bankAccountHash: B1, addressHash: A1 }, baseCompleted: 60 });
    pick(2).forEach((p) => mkListing(banned, p, { status: 'REMOVED', listedDaysAgo: 300 }));
    events.push({ code: 'EVT-L001', sellerId: banned._id, eventType: 'ACCOUNT_BANNED', severity: 'CRITICAL', eventDate: ago(40), description: 'Gian hàng bị khóa vĩnh viễn: nhận tiền không giao hàng, yêu cầu chuyển khoản ngoài sàn (mô phỏng).', evidenceReference: 'moderation:ban:SLR-706' });
    const back = mkSeller('SLR-707', 'Tiệm Mới Toanh', { type: 'INDIVIDUAL', age: 12, ver: 'PENDING', scenario: 'BAN_EVASION', desc: 'Shop mới mở, nhiều ưu đãi.', kyc: { phoneHash: K1, bankAccountHash: B1, addressHash: kycHash(address()) } });
    pick(2).forEach((p) => organic(mkListing(back, p, { listedDaysAgo: 11 }), 6, 10));
    const mule = mkSeller('SLR-708', 'Kho Sỉ Miền Nam', { age: 30, scenario: 'BAN_EVASION', desc: 'Kho sỉ, giá tận gốc.', kyc: { phoneHash: kycHash(phone()), bankAccountHash: B1, addressHash: kycHash(address()) } });
    pick(2).forEach((p) => organic(mkListing(mule, p, { listedDaysAgo: 28 }), 5, 28));
    fraud(banned, ['LINKED_ACCOUNTS'], 'Gian hàng đã bị khóa — gốc của nhóm tài khoản.');
    fraud(back, ['LINKED_ACCOUNTS'], 'Cùng số điện thoại + tài khoản ngân hàng với shop đã bị khóa SLR-706: lập shop mới để lách lệnh khóa.');
    fraud(mule, ['LINKED_ACCOUNTS'], 'Nhận tiền vào cùng tài khoản ngân hàng với shop đã bị khóa SLR-706.');
  }
  // 709 — take the money and run: brand-new shop, cheap phones/laptops, most paid orders never shipped
  {
    const s = mkSeller('SLR-709', 'Flash Deal Điện Thoại', { type: 'INDIVIDUAL', age: 26, scenario: 'NON_DELIVERY', desc: 'Điện thoại, laptop giá xả kho.' });
    const ls = pick(3, (p, med) => ['phones-tablets', 'computing'].includes(p.categorySlug) && med >= 2500000).map((p) => mkListing(s, p, { priceFactor: r.float(0.78, 0.84), listedDaysAgo: 24, stock: r.int(40, 80) }));
    for (let k = 0; k < 7; k++) mkOrder(ls[k % 3], { daysAgo: r.int(16, 23), status: 'COMPLETED', buyer: stranger() });
    for (let k = 0; k < 28; k++) mkOrder(ls[k % 3], { daysAgo: r.int(6, 15), status: 'PAID', buyer: stranger() });
    for (let k = 0; k < 5; k++) mkOrder(ls[k % 3], { daysAgo: r.int(1, 4), status: 'PAID', buyer: stranger() });
    mkReview(ls[0], { rating: 5, daysAgo: 14 }); mkReview(ls[1], { rating: 1, text: 'Đặt 10 ngày rồi chưa thấy giao, nhắn shop không trả lời.', daysAgo: 3 }); mkReview(ls[2], { rating: 1, text: 'Đã thanh toán mà shop không giao hàng, gọi điện thuê bao.', daysAgo: 2 });
    fraud(s, ['NON_DELIVERY'], 'Shop mới 26 ngày, giá điện thoại/laptop rẻ ~20%; 28 đơn đã thanh toán quá 5 ngày vẫn không giao.');
  }
  // buyers abusing refunds: most of their orders end in a return, the same few photos reused as "evidence"
  const estListings = (await Listing.find({ status: 'ACTIVE', stockQuantity: { $gt: 5 } }, '_id code productId sellerId priceVnd shippingFeeVnd').populate('sellerId', 'description displayName').populate('productId', 'name sku').sort({ code: 1 }).lean())
    .filter((l) => /\(EST_VERIFIED\)/.test(l.sellerId?.description || ''));
  const bySeller = [...new Map(estListings.map((l) => [String(l.sellerId._id), l])).values()];
  const asLab = (l) => ({ _id: l._id, productId: l.productId._id, product: l.productId, sellerId: l.sellerId._id, seller: { displayName: l.sellerId.displayName }, priceVnd: l.priceVnd, shippingFeeVnd: l.shippingFeeVnd });
  const buyerTruth = (b, label, expected, scenario, note) => truth.push({ entityType: 'USER', entityId: b.userId, entityCode: b.user.email, label, scenario, expectedDetectors: expected, note, source: 'FRAUD_LAB' });
  if (bySeller.length >= 6) {
    const r01 = mkUser('lab-buyer-r01', { name: 'Trần Quang Vinh' });
    for (let k = 0; k < 10; k++) {
      const o = mkOrder(asLab(bySeller[k % bySeller.length]), { daysAgo: 8 + k * 7, status: 'COMPLETED', buyer: r01 });
      if (k < 8) mkReturn(o, { reason: r.pick(['NOT_AS_DESCRIBED', 'MISSING_ITEM', 'DAMAGED']), status: k < 6 ? 'REFUNDED' : 'PENDING_SELLER', detail: 'Hàng nhận được bị thiếu/hỏng, không đúng mô tả.', hashes: [`r01-photo-${k % 3}`] });
    }
    buyerTruth(r01, 'FRAUD', ['REFUND_ABUSE'], 'REFUND_ABUSE', '8/10 đơn đòi hoàn tiền ở nhiều shop khác nhau, dùng lại 3 tấm ảnh làm bằng chứng.');
    const r02 = mkUser('lab-buyer-r02', { name: 'Lê Thị Mỹ' });
    for (let k = 0; k < 6; k++) {
      const o = mkOrder(asLab(bySeller[(k + 4) % bySeller.length]), { daysAgo: 6 + k * 9, status: 'COMPLETED', buyer: r02 });
      if (k < 5) mkReturn(o, { reason: 'MISSING_ITEM', status: k < 4 ? 'REFUNDED' : 'PENDING_SELLER', detail: 'Hộp rỗng, không có sản phẩm bên trong.', hashes: ['r02-empty-box'] });
    }
    buyerTruth(r02, 'FRAUD', ['REFUND_ABUSE'], 'REFUND_ABUSE', '5/6 đơn báo "hộp rỗng", cùng một tấm ảnh dùng cho cả 5 yêu cầu.');
    const h01 = mkUser('lab-buyer-h01', { name: 'Phạm Minh Đức' });
    for (let k = 0; k < 12; k++) {
      const o = mkOrder(asLab(bySeller[(k + 2) % bySeller.length]), { daysAgo: 4 + k * 6, status: 'COMPLETED', buyer: h01 });
      if (k === 3 || k === 9) mkReturn(o, { reason: 'DEFECTIVE', status: 'REFUNDED', detail: 'Sản phẩm không lên nguồn sau 2 ngày dùng, đã thử sạc khác.', hashes: [`h01-${k}-front`, `h01-${k}-back`] });
    }
    buyerTruth(h01, 'INNOCENT', [], 'HONEST_RETURNS', 'Người mua thường xuyên, 2/12 đơn trả hàng do lỗi, ảnh khác nhau — hợp lệ.');
  }

  // ======================= INNOCENT LOOKALIKES =======================
  {
    const s = mkSeller('SLR-751', 'Nhà Gốm Nhỏ', { type: 'INDIVIDUAL', age: 14, scenario: 'NEW_HONEST', desc: 'Shop mới mở, đồ gia dụng chọn lọc.' });
    pick(2).forEach((p) => { const l = mkListing(s, p, { priceFactor: r.float(1.0, 1.04), listedDaysAgo: 13 }); organic(l, 3, 12); organicReviews(l, 1, 8, 4.5); });
    innocent(s, 'Shop mới 14 ngày, chưa xác minh, ít đơn — mới nhưng không có hành vi gian lận.');
  }
  {
    const s = mkSeller('SLR-752', 'Gia Dụng Chính Hãng Sale', { type: 'MALL', age: 520, ver: 'VERIFIED', scenario: 'REAL_FLASH_SALE', desc: 'Gian hàng gia dụng chính hãng.', baseCompleted: 4000 });
    const ls = pick(3).map((p) => mkListing(s, p, { priceFactor: r.float(0.73, 0.77), original: (med) => med * r.float(1.03, 1.07), listedDaysAgo: 400 }));
    for (const l of ls) {
      for (const d of [58, 45, 32, 21, 14, 7, 3]) snapshots.push({ l, priceVnd: l.originalPriceVnd, daysAgo: d });
      for (const d of [2, 0]) snapshots.push({ l, priceVnd: l.priceVnd, daysAgo: d });
      organic(l, 10, 60, { minDays: 4 });
      for (let k = 0; k < 14; k++) mkOrder(l, { daysAgo: r.int(0, 2), status: r.chance(0.9) ? 'PAID' : 'CANCELLED', buyer: stranger() });
      organicReviews(l, 3, 55, 4.5);
    }
    innocent(s, 'Flash sale thật: giá gốc đúng bằng giá thị trường, giữ ổn định 2 tháng rồi mới giảm 25–30%; đơn tăng vọt 2 ngày từ người mua khác nhau.');
  }
  {
    const s = mkSeller('SLR-753', 'Trend Shop Việt', { age: 230, ver: 'VERIFIED', scenario: 'VIRAL_PRODUCT', desc: 'Đồ hot trend, cập nhật mỗi tuần.', baseCompleted: 1500 });
    const ls = pick(2).map((p) => mkListing(s, p, { priceFactor: r.float(0.96, 1.0), listedDaysAgo: 180, stock: 400 }));
    for (const l of ls) {
      organic(l, 80, 10, { minDays: 0 });
      for (let k = 0; k < 20; k++) mkReview(l, { rating: sampleRating(r, 4.6), daysAgo: r.int(0, 8), verified: r.chance(0.95) });
    }
    innocent(s, 'Sản phẩm viral: 160 đơn trong 10 ngày từ 160 người mua khác nhau, đánh giá đa dạng và đã mua thật.');
  }
  {
    const s = mkSeller('SLR-754', 'Nội Thất & Điện Máy Cồng Kềnh', { age: 410, ver: 'VERIFIED', scenario: 'BULKY_SHIPPING', desc: 'Hàng cồng kềnh, giao bằng xe tải nhỏ.', baseCompleted: 900 });
    pick(2, (p, med) => ['home-appliances', 'home-kitchen'].includes(p.categorySlug) && med >= 1200000).forEach((p) => { const l = mkListing(s, p, { priceFactor: r.float(0.98, 1.02), ship: 180000, listedDaysAgo: 300 }); organic(l, 10, 60); organicReviews(l, 2, 50, 4.3); });
    innocent(s, 'Phí ship cao (180.000đ) vì hàng cồng kềnh nhưng giá sản phẩm bằng thị trường — không né phí.');
  }
  {
    const s = mkSeller('SLR-755', 'Văn Phòng Phẩm B2B', { type: 'OFFICIAL_STORE', age: 610, ver: 'VERIFIED', scenario: 'CORPORATE_BUYER', desc: 'Cung cấp thiết bị văn phòng cho doanh nghiệp.', baseCompleted: 2500 });
    const ls = pick(2).map((p) => mkListing(s, p, { listedDaysAgo: 400 }));
    const corp = mkUser('lab-corp-01', { name: 'Công ty TNHH Ánh Dương' });
    for (let k = 0; k < 14; k++) mkOrder(ls[0], { daysAgo: 2 + k * 4, status: k < 2 ? 'PAID' : 'COMPLETED', buyer: corp, qty: r.int(3, 10) });
    ls.forEach((l) => { organic(l, 23, 60); organicReviews(l, 3, 55, 4.4); });
    innocent(s, 'Một khách doanh nghiệp đặt lặp lại 14 lần (cùng 1 tài khoản) — mua thật, không phải tự mua.');
    buyerTruth(corp, 'INNOCENT', [], 'CORPORATE_BUYER', 'Tài khoản doanh nghiệp mua lặp lại, không trả hàng.');
  }
  {
    const A9 = kycHash('Tòa nhà Bitexco, 2 Hải Triều, Quận 1, TP. HCM');
    const a = mkSeller('SLR-756', 'Sao Việt Electronics', { type: 'OFFICIAL_STORE', age: 700, ver: 'VERIFIED', scenario: 'SHARED_OFFICE', desc: 'Nhà phân phối điện tử.', kyc: { phoneHash: kycHash(phone()), bankAccountHash: kycHash(`ACB-${r.int(1e9, 9e9)}`), addressHash: A9 }, baseCompleted: 3000 });
    const b = mkSeller('SLR-757', 'Mộc Home Decor', { type: 'MALL', age: 650, ver: 'VERIFIED', scenario: 'SHARED_OFFICE', desc: 'Đồ trang trí nhà cửa.', kyc: { phoneHash: kycHash(phone()), bankAccountHash: kycHash(`MB-${r.int(1e9, 9e9)}`), addressHash: A9 }, baseCompleted: 2000 });
    for (const s of [a, b]) pick(2).forEach((p) => { const l = mkListing(s, p, { listedDaysAgo: 400 }); organic(l, 5, 60); organicReviews(l, 2, 50, 4.4); });
    innocent(a, 'Chung địa chỉ văn phòng (cùng tòa nhà) với SLR-757 nhưng khác số điện thoại và tài khoản ngân hàng.');
    innocent(b, 'Chung địa chỉ văn phòng với SLR-756 — hai công ty khác nhau.');
  }

  // per-seller aggregates
  for (const s of sellers) {
    const os = orders.filter((o) => String(o.items[0].sellerId) === String(s._id));
    const n = os.length || 1;
    s.completedOrderCount = s.baseCompleted + os.filter((o) => o.status === 'COMPLETED').length;
    s.cancelRate = Math.round((os.filter((o) => o.status === 'CANCELLED').length / n) * 1000) / 1000;
    s.refundRate = Math.round((os.filter((o) => o.status === 'REFUNDED').length / n) * 1000) / 1000;
  }
  for (const l of listings) l.soldCount = orders.filter((o) => o.l === l && !['CANCELLED', 'PAYMENT_FAILED'].includes(o.status)).reduce((x, o) => x + o.items[0].quantity, 0) + r.int(0, 30);
  for (const sn of snapshots) sn.code = pseq++;
  return { sellers, listings, orders, reviews, returns, tickets, snapshots, users, events, truth };
}

/** Ground truth for the BASE seed's labelled sellers (archetype recorded in the seller description). */
async function baseSeedTruth() {
  const MAP = { OFF_PLATFORM: ['FRAUD', ['OFF_PLATFORM']], REVIEW_BURST: ['FRAUD', ['REVIEW_MANIPULATION']], EST_VERIFIED: ['INNOCENT', []], UNVERIFIED_OK: ['INNOCENT', []], NEW_NO_HISTORY: ['INNOCENT', []] };
  const out = [];
  for (const s of await Seller.find({ code: { $regex: /^SLR-0\d\d$/ } }, 'code description').lean()) {
    const arch = (s.description || '').match(/\(([A-Z_]+)\)/)?.[1];
    if (!MAP[arch]) continue; // PRICE_ANOMALY / HIGH_COMPLAINT / SPEC_MISMATCH are buyer-risk scenarios, not labelled for platform fraud
    out.push({ entityType: 'SELLER', entityId: s._id, entityCode: s.code, label: MAP[arch][0], scenario: `BASE_${arch}`, expectedDetectors: MAP[arch][1], note: `Kịch bản có sẵn trong seed gốc (${arch}).`, source: 'BASE_SEED' });
  }
  const demo = await Seller.findOne({ code: 'SLR-900' }, '_id').lean();
  if (demo) out.push({ entityType: 'SELLER', entityId: demo._id, entityCode: 'SLR-900', label: 'INNOCENT', scenario: 'BASE_DEMO_SHOP', expectedDetectors: [], note: 'Gian hàng demo bình thường (~5.000 đơn).', source: 'BASE_SEED' });
  return out;
}

async function writeTruth(rows) {
  await FraudGroundTruth.bulkWrite(rows.map((t) => ({ updateOne: { filter: { entityCode: t.entityCode }, update: { $set: t }, upsert: true } })));
}

/** Create the fraud lab if missing (idempotent). force=true rebuilds it from scratch. */
export async function ensureFraudLab({ now = new Date(), force = false } = {}) {
  const exists = await Seller.exists({ code: 'SLR-701' });
  if (exists && !force) {
    await refreshFraudLabDates({ now, force: true });
    await writeTruth(await baseSeedTruth());
    return { created: false };
  }
  if (exists) await removeFraudLab();
  const ds = await buildFraudLab(now);
  const hash = await bcrypt.hash(crypto.randomBytes(16).toString('hex'), 4); // lab accounts cannot log in
  await User.insertMany(ds.users.map((u) => ({ _id: u._id, email: u.email, name: u.name, role: 'buyer', passwordHash: hash, isSynthetic: true })));
  await Seller.insertMany(ds.sellers.map(({ baseCompleted, scenario, ...s }) => ({ ...s, isSynthetic: true, demoAnchorAt: now })));
  await Listing.insertMany(ds.listings.map(({ product, seller, med, ...l }) => ({ ...l, isSynthetic: true })));
  const docs = ds.orders.map(({ l, ...o }) => o);
  for (let k = 0; k < docs.length; k += 1000) await Order.insertMany(docs.slice(k, k + 1000), { ordered: false });
  await Review.insertMany(ds.reviews);
  if (ds.events.length) await SellerRiskEvent.insertMany(ds.events.map((e) => ({ ...e, isSynthetic: true })));
  if (ds.snapshots.length) await PriceSnapshot.insertMany(ds.snapshots.map((s) => ({ productId: s.l.productId, listingId: s.l._id, sellerId: s.l.sellerId, priceVnd: s.priceVnd, observedAt: new Date(now.getTime() - s.daysAgo * DAY), sourceType: 'INTERNAL_DEMO', sourceReference: `fraud-lab:${s.l.code}` })));
  // raw inserts keep the back-dated createdAt (mongoose timestamps would overwrite it with "now")
  if (ds.returns.length) await ReturnRequest.collection.insertMany(ds.returns);
  if (ds.tickets.length) await SupportTicket.collection.insertMany(ds.tickets.map((t) => ({ ...t, updatedAt: t.createdAt })));
  await writeTruth([...ds.truth, ...(await baseSeedTruth())]);
  return { created: true, sellers: ds.sellers.length, listings: ds.listings.length, orders: ds.orders.length, reviews: ds.reviews.length, returns: ds.returns.length, users: ds.users.length, truth: ds.truth.length };
}

export async function removeFraudLab() {
  const sellers = await Seller.find({ code: { $in: LAB_SELLER_CODES } }, '_id').lean();
  const sellerIds = sellers.map((s) => s._id);
  const listingIds = (await Listing.find({ sellerId: { $in: sellerIds } }, '_id').lean()).map((l) => l._id);
  const userIds = (await User.find({ email: LAB_EMAIL }, '_id').lean()).map((u) => u._id);
  await Promise.all([
    Order.deleteMany({ code: { $regex: `^${ORDER_PREFIX}` } }), Review.deleteMany({ scenarioLabel: { $regex: /^LAB_/ } }), ReturnRequest.deleteMany({ code: { $regex: /^LAB-RT-/ } }),
    SupportTicket.deleteMany({ code: { $regex: /^LAB-TK-/ } }), PriceSnapshot.deleteMany({ listingId: { $in: listingIds } }), SellerRiskEvent.deleteMany({ code: { $regex: /^EVT-L/ } }),
    Listing.deleteMany({ _id: { $in: listingIds } }), Seller.deleteMany({ _id: { $in: sellerIds } }), User.deleteMany({ _id: { $in: userIds } }),
    FraudGroundTruth.deleteMany({ source: 'FRAUD_LAB' }), FraudCase.deleteMany({ $or: [{ entityId: { $in: [...sellerIds, ...userIds] } }, { relatedSellerIds: { $in: sellerIds } }] }),
  ]);
}

let lastRefresh = 0;
/** Slide the lab's synthetic history forward by whole days so "last 60 days" stays meaningful. Cheap; throttled. */
export async function refreshFraudLabDates({ now = new Date(), force = false } = {}) {
  if (!force && Date.now() - lastRefresh < 10 * 60000) return 0;
  lastRefresh = Date.now();
  const anchor = await Seller.findOne({ code: 'SLR-701' }, 'demoAnchorAt').lean();
  if (!anchor?.demoAnchorAt) return 0;
  const gapDays = Math.floor((now.getTime() - anchor.demoAnchorAt.getTime()) / DAY);
  if (gapDays < 1) return 0;
  const ms = gapDays * DAY;
  const add = (f) => ({ [f]: { $add: [`$${f}`, ms] } });
  const sellerIds = (await Seller.find({ code: { $in: LAB_SELLER_CODES } }, '_id').lean()).map((s) => s._id);
  const listingIds = (await Listing.find({ sellerId: { $in: sellerIds } }, '_id').lean()).map((l) => l._id);
  await Order.updateMany({ code: { $regex: `^${ORDER_PREFIX}` } }, [{ $set: add('placedAt') }]);
  await Review.updateMany({ scenarioLabel: { $regex: /^LAB_/ } }, [{ $set: add('reviewDate') }]);
  await Review.updateMany({ scenarioLabel: { $regex: /^LAB_/ }, 'sellerReply.repliedAt': { $type: 'date' } }, [{ $set: { 'sellerReply.repliedAt': { $add: ['$sellerReply.repliedAt', ms] } } }]);
  await ReturnRequest.collection.updateMany({ code: { $regex: /^LAB-RT-/ } }, [{ $set: { ...add('createdAt'), ...add('updatedAt') } }]);
  await SupportTicket.collection.updateMany({ code: { $regex: /^LAB-TK-/ } }, [{ $set: { ...add('createdAt'), ...add('updatedAt') } }]);
  await PriceSnapshot.updateMany({ listingId: { $in: listingIds } }, [{ $set: add('observedAt') }]);
  await SellerRiskEvent.updateMany({ code: { $regex: /^EVT-L/ } }, [{ $set: add('eventDate') }]);
  await Listing.updateMany({ _id: { $in: listingIds } }, [{ $set: add('listedAt') }]);
  await Seller.updateMany({ _id: { $in: sellerIds } }, [{ $set: { ...add('joinedAt'), ...add('demoAnchorAt') } }]);
  return gapDays;
}
