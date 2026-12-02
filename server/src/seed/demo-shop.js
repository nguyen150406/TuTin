// Demo seller shop for the Seller Center + Seller AI agent.
// One verified shop (SLR-900), one login (shop@trustmart.demo), 24 listings with deliberately different
// sales patterns (hot & almost sold out, out of stock, rising, declining/overstock, slow, quality problem…),
// ~120 days of order history, and 20–40 reviews per listing with a full 1–5★ spread.
// Everything is SYNTHETIC and deterministic (fixed seed). Dates are generated relative to "today" and slid
// forward later (refreshDemoShopDates) so "last 7 / 30 days" stays meaningful for the demo.
import bcrypt from 'bcryptjs';
import { Product, Listing, Seller, Review, Order, User, ChannelOrder } from '../models/index.js';
import { ensureDemoChannelOrders } from '../services/reconcile-data.js';
import { makeRand } from '../utils/rng.js';
import { buildProducts } from './catalog.js';
import { reviewText, sampleRating } from './reviews.js';
import { SEED } from './generate.js';

export const DEMO_SHOP_CODE = 'SLR-900';
export const DEMO_SHOP_EMAIL = 'shop@trustmart.demo';
export const DEMO_SHOP_NAME = 'Minh Châu Tech & Home';
const ORDER_PREFIX = 'MC-ORD-';
const HISTORY_DAYS = 120;
const DAY = 86400000;

// slot = [type label in the catalog, sales profile, optional [min,max] market price]; profiles drive velocity, trend, stock and reviews
const SLOTS = [
  ['Tai nghe Bluetooth True Wireless', 'HOT_CRITICAL'], ['Tai nghe Bluetooth True Wireless', 'STEADY'], ['Tai nghe chụp tai Bluetooth', 'RISING'],
  ['Loa Bluetooth', 'STEADY'], ['Loa Bluetooth', 'DECLINING_OVERSTOCK'], ['Sạc dự phòng', 'HOT_CRITICAL'], ['Sạc dự phòng', 'OUT_OF_STOCK'],
  ['Tai nghe có dây', 'SLOW'], ['Bàn phím cơ', 'RISING'], ['Bàn phím cơ', 'QUALITY_ISSUE'], ['Chuột không dây', 'HOT_LOW'], ['Chuột không dây', 'STEADY'],
  ['Hub USB-C', 'LOW'], ['Webcam', 'DECLINING_OVERSTOCK'], ['Giá đỡ laptop', 'STEADY'], ['Máy lọc không khí', 'RISING'], ['Nồi chiên không dầu', 'STEADY'],
  ['Quạt đứng', 'DECLINING_OVERSTOCK'], ['Phụ kiện điện thoại', 'HOT_LOW', [150000, 2500000]], ['Phụ kiện điện thoại', 'OUT_OF_STOCK', [150000, 2500000]], ['Laptop', 'SLOW'],
  ['Robot hút bụi lau nhà', 'STEADY'], ['Dụng cụ nhà bếp', 'MIXED_REVIEWS', [400000, 6000000]], ['Nồi cơm điện', 'NEW_RISING'],
];

// base = units/day today; start = rate multiplier 120 days ago (linear to 1 today); stockDays = days of cover at today's rate
const PROFILES = {
  HOT_CRITICAL: { base: [4.5, 6], start: 0.7, stockDays: [2, 4], rating: 4.5, lead: [7, 10] },
  HOT_LOW: { base: [3, 4.5], start: 0.75, stockDays: [9, 14], rating: 4.4, lead: [5, 7] },
  LOW: { base: [1.5, 2.2], start: 0.9, stockDays: [12, 20], rating: 4.3, lead: [10, 14] },
  RISING: { base: [2, 3], start: 0.3, stockDays: [16, 24], rating: 4.6, lead: [7, 10] },
  NEW_RISING: { base: [1.1, 1.5], start: 0.4, stockDays: [8, 12], rating: 4.5, lead: [7, 7], listedDaysAgo: 28 },
  STEADY: { base: [1, 2.2], start: 1, stockDays: [45, 75], rating: 4.3, lead: [7, 10] },
  DECLINING_OVERSTOCK: { base: [0.35, 0.7], start: 3.4, stockDays: [160, 260], rating: 4.1, lead: [7, 14] },
  SLOW: { base: [0.06, 0.15], start: 1, stockFixed: [35, 70], rating: 4.0, lead: [14, 21] },
  OUT_OF_STOCK: { base: [2.2, 3], start: 0.95, stockFixed: [0, 0], rating: 4.4, lead: [7, 10], outForDays: [10, 15] },
  QUALITY_ISSUE: { base: [1.2, 1.8], start: 1.5, stockDays: [8, 12], rating: 2.3, lead: [10, 14], refund: 0.14, cancel: 0.06 },
  MIXED_REVIEWS: { base: [1, 1.6], start: 1.1, stockDays: [35, 50], rating: 3.3, lead: [7, 10], refund: 0.06 },
};

const DESCRIPTIONS = {
  HOT_CRITICAL: 'Sản phẩm bán chạy nhất shop. Hàng chính hãng nhập trực tiếp từ nhà phân phối, bảo hành 12 tháng, 1 đổi 1 trong 7 ngày nếu lỗi.',
  HOT_LOW: 'Mẫu được khách đặt lại nhiều. Có sẵn hàng, giao nhanh trong ngày tại nội thành, tặng kèm túi đựng.',
  LOW: 'Hàng nhập theo lô từ nhà cung cấp (thời gian về hàng khoảng 2 tuần). Đặt sớm để giữ hàng.',
  RISING: 'Mẫu mới đang được ưa chuộng. Đầy đủ phụ kiện, hướng dẫn sử dụng tiếng Việt, bảo hành điện tử.',
  NEW_RISING: 'Sản phẩm mới lên kệ. Ưu đãi giới thiệu trong tháng đầu, freeship đơn từ 300.000đ.',
  STEADY: 'Sản phẩm ổn định, được đánh giá tốt. Đóng gói chống sốc 3 lớp, kiểm tra hàng trước khi gửi.',
  DECLINING_OVERSTOCK: 'Hàng có sẵn số lượng lớn, giá đã điều chỉnh. Phù hợp mua làm quà hoặc dùng văn phòng.',
  SLOW: 'Hàng trưng bày cao cấp, số lượng có hạn. Liên hệ shop trong ứng dụng để được tư vấn cấu hình.',
  OUT_OF_STOCK: 'Mẫu bán chạy, hiện đang chờ hàng về. Bấm theo dõi để nhận thông báo khi có hàng lại.',
  QUALITY_ISSUE: 'Phiên bản lô mới. Shop hỗ trợ đổi trả trong 7 ngày nếu phát sinh lỗi kỹ thuật.',
  MIXED_REVIEWS: 'Thiết kế tiện dụng cho căn bếp nhỏ. Vui lòng xem kỹ kích thước trước khi đặt.',
};

const REPLY = {
  pos: ['Shop cảm ơn bạn đã tin tưởng ủng hộ ạ! Hẹn gặp lại bạn ở những đơn sau.', 'Cảm ơn bạn đã dành thời gian đánh giá, shop rất vui vì bạn hài lòng ❤️', 'Shop cảm ơn bạn nhiều ạ, chúc bạn dùng sản phẩm thật vui!'],
  mid: ['Cảm ơn góp ý của bạn, shop sẽ cải thiện khâu đóng gói và giao hàng ạ.', 'Shop ghi nhận phản hồi, nếu cần hỗ trợ thêm bạn nhắn shop trong ứng dụng nhé.'],
  neg: ['Shop thành thật xin lỗi về trải nghiệm chưa tốt. Bạn vui lòng nhắn shop mã đơn để được đổi mới hoặc hoàn tiền theo chính sách ạ.', 'Rất tiếc về sự cố này, shop đã chuyển thông tin cho bộ phận kỹ thuật và sẽ liên hệ hỗ trợ bạn trong 24h.'],
};
const PLACES = ['Quận 1, TP. HCM', 'Quận 7, TP. HCM', 'TP. Thủ Đức', 'Cầu Giấy, Hà Nội', 'Đống Đa, Hà Nội', 'Hải Châu, Đà Nẵng', 'Ninh Kiều, Cần Thơ', 'Biên Hòa, Đồng Nai', 'Thủ Dầu Một, Bình Dương', 'Lê Chân, Hải Phòng', 'TP. Huế', 'Nha Trang, Khánh Hòa'];
const LAST = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Vũ', 'Đặng', 'Bùi', 'Đỗ', 'Ngô', 'Dương', 'Lý'];
const FIRST = ['An', 'Bình', 'Chi', 'Dũng', 'Giang', 'Hà', 'Huy', 'Khánh', 'Linh', 'Minh', 'Nam', 'Ngọc', 'Phương', 'Quân', 'Thảo', 'Trang', 'Tuấn', 'Vy', 'Yến', 'Sơn'];

const poisson = (r, lambda) => { if (lambda <= 0) return 0; const L = Math.exp(-lambda); let k = 0; let p = 1; do { k++; p *= r.next(); } while (p > L); return k - 1; };
const startOfDay = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };

/** Build (but do not write) the demo shop dataset. `now` is the reference "today". */
export async function buildDemoShop(now = new Date()) {
  const r = makeRand(SEED + 900);
  const typeOf = new Map(buildProducts(makeRand(SEED)).map((p) => [p.sku, p.type_label]));
  const listed = await Listing.aggregate([{ $match: { status: 'ACTIVE' } }, { $group: { _id: '$productId', prices: { $push: '$priceVnd' } } }]);
  const priceMap = new Map(listed.map((x) => [String(x._id), x.prices.sort((a, b) => a - b)]));
  const products = (await Product.find({}, 'sku name brand categorySlug description imageUrl').sort({ sku: 1 }).lean()).filter((p) => priceMap.has(String(p._id)) && typeOf.has(p.sku));
  const used = new Set();
  const picks = [];
  const med = (p) => { const a = priceMap.get(String(p._id)); return a[Math.floor(a.length / 2)]; };
  for (const [label, profile, range] of SLOTS) {
    const pool = r.shuffle(products.filter((p) => typeOf.get(p.sku) === label && !used.has(p.sku) && (!range || (med(p) >= range[0] && med(p) <= range[1]))));
    const p = pool[0];
    if (!p) continue;
    used.add(p.sku);
    picks.push({ product: p, label, profileKey: profile });
  }

  const today0 = startOfDay(now);
  const listings = []; const orders = []; const reviews = [];
  let oseq = 1; let rseq = 1;
  for (const [i, pk] of picks.entries()) {
    const pr = PROFILES[pk.profileKey];
    const prices = priceMap.get(String(pk.product._id));
    const median = prices[Math.floor(prices.length / 2)];
    let price = Math.max(10000, Math.round((median * r.float(0.97, 1.03)) / 1000) * 1000);
    while (prices.includes(price)) price += 1000; // every shop selling the same product must have a different price
    const base = r.float(...pr.base) * Math.min(1.5, Math.max(0.3, (1200000 / price) ** 0.35)); // pricier items sell fewer units
    const listedDaysAgo = pr.listedDaysAgo ?? r.int(200, 600);
    const code = `LST-${9001 + i}`;
    const outForDays = pr.outForDays ? r.int(...pr.outForDays) : 0;
    const l = {
      code, profile: pk.profileKey, typeLabel: pk.label, product: pk.product, priceVnd: price,
      originalPriceVnd: r.chance(0.55) ? Math.round((price * r.float(1.08, 1.3)) / 1000) * 1000 : price,
      costPriceVnd: Math.round((price * r.float(0.58, 0.74)) / 1000) * 1000,
      leadTimeDays: r.int(...pr.lead), shippingFeeVnd: r.pick([0, 0, 15000, 20000]),
      listedAt: new Date(today0 - listedDaysAgo * DAY), base,
      stockQuantity: pr.stockFixed ? r.int(...pr.stockFixed) : Math.max(1, Math.round(base * r.float(...pr.stockDays))),
      unitsByDay: [], sold: 0,
    };
    listings.push(l);

    // ---- daily demand -> orders ----
    const days = Math.min(HISTORY_DAYS, listedDaysAgo);
    for (let d = days - 1; d >= 0; d--) {
      const progress = 1 - d / Math.max(1, days - 1); // 0 = oldest day, 1 = today
      const date = new Date(today0 - d * DAY);
      const dow = date.getDay();
      let rate = base * (pr.start + (1 - pr.start) * progress) * (dow === 0 || dow === 6 ? 1.25 : 0.92);
      if (d === 38) rate *= 3.4; if (d === 52) rate *= 2.2; // shop promotions (mega-sale days) in the PREVIOUS 30-day window
      if (outForDays && d < outForDays) rate = 0; // sold out: no sales for the last few days
      let units = poisson(r, rate);
      while (units > 0) {
        const q = units >= 2 && r.chance(0.18) ? 2 : 1;
        units -= q;
        const placed = new Date(date.getTime() + r.int(7 * 3600, 23 * 3600) * 1000);
        if (placed > now) placed.setTime(now.getTime() - r.int(10, 300) * 60000);
        const age = (now - placed) / DAY;
        const cancelP = pr.cancel ?? 0.035; const refundP = pr.refund ?? 0.025;
        const roll = r.next();
        let status;
        if (age <= 1.2) status = roll < 0.12 ? 'PENDING_PAYMENT' : roll < 0.15 ? 'CANCELLED' : 'PAID';
        else if (age <= 5) status = roll < cancelP ? 'CANCELLED' : roll < 0.6 ? 'PAID' : 'COMPLETED';
        else status = roll < cancelP ? 'CANCELLED' : roll < cancelP + refundP ? 'REFUNDED' : 'COMPLETED';
        const buyer = `${r.pick(LAST)} ${r.pick(FIRST)}`;
        orders.push({ code: `${ORDER_PREFIX}${String(oseq++).padStart(5, '0')}`, placedAt: placed, status, buyerAlias: `${buyer.split(' ')[0]} ${buyer.split(' ')[1][0]}.`, place: r.pick(PLACES), items: [{ l, q }] });
      }
    }
  }
  // merge ~12% of same-day orders into 2-item orders (customers buying two products of the shop at once)
  orders.sort((a, b) => a.placedAt - b.placedAt);
  const merged = [];
  for (let k = 0; k < orders.length; k++) {
    const o = orders[k]; const nx = orders[k + 1];
    if (nx && nx.status === o.status && nx.items[0].l !== o.items[0].l && nx.placedAt - o.placedAt < 3 * 3600000 && r.chance(0.12)) { o.items.push(...nx.items); k++; }
    merged.push(o);
  }

  // per-listing aggregates
  const demand = (s) => s !== 'CANCELLED' && s !== 'PAYMENT_FAILED';
  for (const o of merged) for (const it of o.items) if (demand(o.status)) it.l.sold += it.q;
  for (const l of listings) l.soldCount = l.sold + (l.profile === 'NEW_RISING' ? 0 : Math.round(l.base * r.int(80, 260)));

  // ---- reviews: 20–40 per listing, dated after a completed order, full 1–5★ spread ----
  for (const l of listings) {
    const pr = PROFILES[l.profile];
    const completed = merged.filter((o) => o.status === 'COMPLETED' && o.items.some((it) => it.l === l));
    const n = Math.min(Math.max(20, completed.length), r.int(22, 40));
    const quality = r.float(-0.25, 0.25);
    for (let k = 0; k < n; k++) {
      const o = completed.length ? completed[Math.floor(r.next() * completed.length)] : null;
      const rating = sampleRating(r, pr.rating + quality);
      const date = new Date(Math.min(now.getTime() - 3600000, (o ? o.placedAt.getTime() : today0 - r.int(5, 90) * DAY) + r.int(2, 9) * DAY));
      const replyKind = rating >= 4 ? 'pos' : rating === 3 ? 'mid' : 'neg';
      const reply = r.chance(rating <= 2 ? 0.7 : 0.35) ? { text: r.pick(REPLY[replyKind]), repliedAt: new Date(Math.min(now.getTime(), date.getTime() + r.int(2, 30) * 3600000)) } : undefined;
      reviews.push({ code: `REV-${String(90000 + rseq++)}`, l, rating, text: reviewText(r, { type_label: l.typeLabel }, rating), reviewDate: date, verifiedPurchase: r.chance(0.92), helpfulCount: rating <= 2 ? r.int(1, 30) : r.int(0, 15), authorAlias: o?.buyerAlias || `${r.pick(LAST)} ${r.pick(FIRST)[0]}.`, sellerReply: reply });
    }
  }
  // top-up so every star level has a healthy sample (>= 25 reviews) for filtering demos; extra reviews go to
  // the listings whose profile makes that rating most plausible
  const STAR_MIN = 25;
  for (const star of [1, 2, 3, 4, 5]) {
    const have = reviews.filter((x) => x.rating === star).length;
    const hosts = [...listings].sort((a, b) => Math.abs(PROFILES[a.profile].rating - star) - Math.abs(PROFILES[b.profile].rating - star)).slice(0, 6);
    for (let k = 0; k < STAR_MIN - have; k++) {
      const l = hosts[k % hosts.length];
      reviews.push({ code: `REV-${String(90000 + rseq++)}`, l, rating: star, text: reviewText(r, { type_label: l.typeLabel }, star), reviewDate: new Date(today0 - r.int(2, 100) * DAY), verifiedPurchase: r.chance(0.9), helpfulCount: r.int(0, 20), authorAlias: `${r.pick(LAST)} ${r.pick(FIRST)[0]}.`, sellerReply: undefined });
    }
  }
  return { listings, orders: merged, reviews };
}

/** Create the demo shop if it does not exist yet. Idempotent. */
export async function ensureDemoShop({ now = new Date(), force = false } = {}) {
  const existing = await Seller.findOne({ code: DEMO_SHOP_CODE });
  if (existing && !force && (await Listing.countDocuments({ sellerId: existing._id })) >= 20) {
    await ensureDemoShopUser(existing._id);
    await refreshDemoShopDates({ now, force: true });
    await ensureDemoChannelOrders(existing._id, now); // ledger for the reconciliation demo (other marketplaces)
    return { created: false };
  }
  if (existing) await removeDemoShop(existing._id);
  const ds = await buildDemoShop(now);
  if (ds.listings.length < 20) return { created: false, reason: 'catalog too small' };

  const done = ds.orders.filter((o) => o.status === 'COMPLETED').length;
  const total = ds.orders.length || 1;
  const seller = await Seller.create({
    code: DEMO_SHOP_CODE, displayName: DEMO_SHOP_NAME, sellerType: 'MALL', verificationStatus: 'VERIFIED',
    description: 'Gian hàng mô phỏng chuyên đồ công nghệ & gia dụng (tai nghe, loa, sạc dự phòng, bàn phím, chuột, máy lọc không khí…). Dùng cho demo Kênh người bán + Trợ lý AI người bán.',
    joinedAt: new Date(now.getTime() - 760 * DAY), completedOrderCount: done + 6400,
    cancelRate: Math.round((ds.orders.filter((o) => o.status === 'CANCELLED').length / total) * 1000) / 1000,
    refundRate: Math.round((ds.orders.filter((o) => o.status === 'REFUNDED').length / total) * 1000) / 1000,
    complaintRate: 0.008, responseRate: 0.97, isSynthetic: true, demoAnchorAt: now,
  });
  const created = await Listing.insertMany(ds.listings.map((l) => ({
    code: l.code, productId: l.product._id, sellerId: seller._id, listingTitle: l.product.name, listedAt: l.listedAt, soldCount: l.soldCount,
    description: `${DESCRIPTIONS[l.profile]}\n\n${l.product.description || ''}`.trim(), priceVnd: l.priceVnd, originalPriceVnd: Math.max(l.originalPriceVnd, l.priceVnd),
    costPriceVnd: l.costPriceVnd, leadTimeDays: l.leadTimeDays, stockQuantity: l.stockQuantity, shippingFeeVnd: l.shippingFeeVnd,
    returnPolicy: 'Đổi trả trong 7 ngày nếu lỗi nhà sản xuất', status: 'ACTIVE', condition: 'NEW', isSynthetic: true, scenarioLabel: `SHOP_${l.profile}`,
  })));
  const idOf = new Map(created.map((d) => [d.code, d._id]));
  const chunk = 1000;
  const orderDocs = ds.orders.map((o) => {
    const items = o.items.map(({ l, q }) => ({ listingId: idOf.get(l.code), productId: l.product._id, sellerId: seller._id, nameSnapshot: l.product.name, sellerNameSnapshot: DEMO_SHOP_NAME, priceSnapshot: l.priceVnd, shippingFeeSnapshot: l.shippingFeeVnd, quantity: q }));
    const sub = items.reduce((s, it) => s + it.priceSnapshot * it.quantity, 0);
    const ship = Math.max(...items.map((it) => it.shippingFeeSnapshot));
    return { code: o.code, buyerAlias: o.buyerAlias, status: o.status, items, subtotalVnd: sub, shippingTotalVnd: ship, totalVnd: sub + ship, placedAt: o.placedAt, isSynthetic: true, shippingAddress: { fullName: o.buyerAlias, line: o.place } };
  });
  for (let k = 0; k < orderDocs.length; k += chunk) await Order.insertMany(orderDocs.slice(k, k + chunk), { ordered: false });
  await Review.insertMany(ds.reviews.map((x) => ({
    code: x.code, productId: x.l.product._id, sellerId: seller._id, listingId: idOf.get(x.l.code), authorAlias: x.authorAlias, rating: x.rating, text: x.text,
    reviewDate: x.reviewDate, verifiedPurchase: x.verifiedPurchase, helpfulCount: x.helpfulCount, sellerReply: x.sellerReply, isSynthetic: true, scenarioLabel: 'DEMO_SHOP',
  })));
  await ensureDemoShopUser(seller._id);
  const channelOrders = await ensureDemoChannelOrders(seller._id, now);
  return { created: true, channelOrders, listings: created.length, orders: orderDocs.length, reviews: ds.reviews.length };
}

async function ensureDemoShopUser(sellerId) {
  const hash = await bcrypt.hash('Demo@12345', 10);
  await User.updateOne({ email: DEMO_SHOP_EMAIL }, { $setOnInsert: { email: DEMO_SHOP_EMAIL, name: 'Chủ shop Minh Châu', role: 'seller', passwordHash: hash, isSynthetic: true }, $set: { sellerId } }, { upsert: true });
}

export async function removeDemoShop(sellerId) {
  const listingIds = (await Listing.find({ sellerId }, '_id').lean()).map((l) => l._id);
  await Promise.all([
    Order.deleteMany({ code: { $regex: `^${ORDER_PREFIX}` } }), Review.deleteMany({ sellerId, scenarioLabel: 'DEMO_SHOP' }),
    Listing.deleteMany({ _id: { $in: listingIds } }), Seller.deleteOne({ _id: sellerId }), ChannelOrder.deleteMany({ sellerId }),
  ]);
}

let lastRefresh = 0;
/** Slide the demo shop's synthetic history forward by whole days so "today" stays current. Cheap; throttled. */
export async function refreshDemoShopDates({ now = new Date(), force = false } = {}) {
  if (!force && Date.now() - lastRefresh < 10 * 60000) return 0;
  lastRefresh = Date.now();
  const s = await Seller.findOne({ code: DEMO_SHOP_CODE }, 'demoAnchorAt').lean();
  if (!s?.demoAnchorAt) return 0;
  const gapDays = Math.floor((startOfDay(now) - startOfDay(s.demoAnchorAt)) / DAY);
  if (gapDays < 1) return 0;
  const ms = gapDays * DAY;
  const shift = (field) => [{ $set: { [field]: { $add: [`$${field}`, ms] } } }];
  await Order.updateMany({ code: { $regex: `^${ORDER_PREFIX}` } }, shift('placedAt'));
  await Review.updateMany({ sellerId: s._id, scenarioLabel: 'DEMO_SHOP' }, shift('reviewDate'));
  await Review.updateMany({ sellerId: s._id, scenarioLabel: 'DEMO_SHOP', 'sellerReply.repliedAt': { $type: 'date' } }, [{ $set: { 'sellerReply.repliedAt': { $add: ['$sellerReply.repliedAt', ms] } } }]);
  await Listing.updateMany({ sellerId: s._id, isSynthetic: true }, shift('listedAt'));
  await ChannelOrder.updateMany({ sellerId: s._id, isSynthetic: true }, shift('placedAt'));
  await Seller.updateOne({ _id: s._id }, { $set: { demoAnchorAt: new Date(s.demoAnchorAt.getTime() + ms) } });
  return gapDays;
}
