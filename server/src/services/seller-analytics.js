// Deterministic seller analytics. Every number shown in the Seller Center or quoted by the Seller AI agent
// is computed here from orders / listings / reviews — the LLM only explains these results.
import { Listing, Order, Review, mongoose } from '../models/index.js';
import { stripDiacritics } from '../utils/text.js';

const DAY = 86400000;
const DEMAND = ['PENDING_PAYMENT', 'PAID', 'COMPLETED', 'REFUNDED']; // cancelled / failed orders are not demand
const startOfDay = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const r1 = (x) => Math.round(x * 10) / 10;
const r2 = (x) => Math.round(x * 100) / 100;
const oid = (id) => new mongoose.Types.ObjectId(String(id));
const isoDay = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export const STOCK_STATUS = {
  OUT_OF_STOCK: { label: 'Hết hàng', severity: 4 },
  CRITICAL: { label: 'Sắp hết — hết trước khi hàng kịp về', severity: 3 },
  LOW: { label: 'Cần nhập thêm', severity: 2 },
  OK: { label: 'Đủ hàng', severity: 0 },
  OVERSTOCK: { label: 'Tồn kho nhiều', severity: 1 },
  NO_DEMAND: { label: 'Bán chậm / không có nhu cầu', severity: 1 },
  PAUSED: { label: 'Đang tạm dừng', severity: 0 },
};

/** Per-listing, per-day sold units over the last `days` days (index 0 = oldest day, last = today). */
async function dailyUnits(sellerId, days, now) {
  const today0 = startOfDay(now);
  const from = new Date(today0 - (days - 1) * DAY);
  const rows = await Order.aggregate([
    { $match: { 'items.sellerId': oid(sellerId), placedAt: { $gte: from, $lte: now } } },
    { $unwind: '$items' },
    { $match: { 'items.sellerId': oid(sellerId) } },
    { $project: { status: 1, listingId: '$items.listingId', q: '$items.quantity', rev: { $multiply: ['$items.priceSnapshot', '$items.quantity'] }, day: { $floor: { $divide: [{ $subtract: ['$placedAt', from] }, DAY] } } } },
    { $group: { _id: { l: '$listingId', d: '$day', s: '$status' }, q: { $sum: '$q' }, rev: { $sum: '$rev' } } },
  ]);
  const map = new Map(); // listingId -> { units[], revenue[], cancelled, refunded, all }
  for (const row of rows) {
    const k = String(row._id.l);
    if (!map.has(k)) map.set(k, { units: Array(days).fill(0), revenue: Array(days).fill(0), cancelled: 0, refunded: 0, demandUnits: 0 });
    const m = map.get(k); const d = Math.min(days - 1, Math.max(0, row._id.d));
    if (DEMAND.includes(row._id.s)) { m.units[d] += row.q; m.demandUnits += row.q; if (row._id.s !== 'REFUNDED') m.revenue[d] += row.rev; }
    if (row._id.s === 'CANCELLED') m.cancelled += row.q;
    if (row._id.s === 'REFUNDED') m.refunded += row.q;
  }
  return { map, from };
}

const sum = (a) => a.reduce((s, x) => s + x, 0);
const mean = (a) => (a.length ? sum(a) / a.length : 0);
const std = (a) => { const m = mean(a); return Math.sqrt(mean(a.map((x) => (x - m) ** 2))); };

async function ratingStats(sellerId) {
  const rows = await Review.aggregate([{ $match: { sellerId: oid(sellerId) } }, { $group: { _id: { l: '$listingId', r: '$rating' }, n: { $sum: 1 } } }]);
  const out = new Map();
  for (const row of rows) {
    const k = String(row._id.l);
    if (!out.has(k)) out.set(k, { dist: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }, n: 0, avg: 0 });
    const s = out.get(k); s.dist[row._id.r] = (s.dist[row._id.r] || 0) + row.n; s.n += row.n;
  }
  for (const s of out.values()) s.avg = s.n ? r1(Object.entries(s.dist).reduce((a, [k, v]) => a + Number(k) * v, 0) / s.n) : 0;
  return out;
}

const listingLite = (l) => ({ id: String(l._id), code: l.code, name: l.productId?.name || l.listingTitle, sku: l.productId?.sku, imageUrl: l.productId?.imageUrl, categorySlug: l.productId?.categorySlug, status: l.status, priceVnd: l.priceVnd, originalPriceVnd: l.originalPriceVnd, costPriceVnd: l.costPriceVnd ?? null, stockQuantity: l.stockQuantity, soldCount: l.soldCount, leadTimeDays: l.leadTimeDays || 7 });

async function sellerListings(sellerId, listingCode) {
  const q = { sellerId: oid(sellerId), status: { $ne: 'REMOVED' } };
  if (listingCode) q.$or = [{ code: listingCode }, ...(mongoose.isValidObjectId(listingCode) ? [{ _id: listingCode }] : [])];
  return Listing.find(q).populate('productId', 'name sku imageUrl categorySlug').sort({ code: 1 }).lean();
}

/**
 * Restock forecast for each listing.
 * rate      = 45% × avg/day last 7d + 35% × avg/day last 30d + 20% × avg/day last 90d, × trend factor clamp(√(last30/prev30), 0.8, 1.3)
 * safety    = ⌈1.65 × σ(daily units, 30d) × √leadTime⌉  (≈95% service level)
 * need      = ⌈rate × (horizon + leadTime)⌉ + safety ;  reorder = max(0, need − stock)
 */
export async function forecastInventory(sellerId, { horizonDays = 30, leadTimeDays, listingCode, now = new Date() } = {}) {
  const listings = await sellerListings(sellerId, listingCode);
  const { map } = await dailyUnits(sellerId, 90, now);
  const ratings = await ratingStats(sellerId);
  const rows = listings.map((l) => {
    const m = map.get(String(l._id)) || { units: Array(90).fill(0), cancelled: 0, refunded: 0, demandUnits: 0 };
    const lastSaleIdx = m.units.map((x, i) => (x > 0 ? i : -1)).reduce((a, b) => Math.max(a, b), -1);
    const daysSinceLastSale = lastSaleIdx >= 0 ? 89 - lastSaleIdx : null;
    // when sold out, the zero-sales days measure missing stock, not missing demand: use the history before the stockout
    const outDays = l.stockQuantity === 0 && daysSinceLastSale > 0 ? daysSinceLastSale : 0;
    const u = outDays ? m.units.slice(0, m.units.length - outDays) : m.units;
    const last7 = u.slice(-7); const last30 = u.slice(-30); const prev30 = u.slice(-60, -30);
    const v7 = mean(last7); const v30 = mean(last30); const v90 = mean(u);
    const s30 = sum(last30); const sPrev = sum(prev30);
    const trendRatio = sPrev > 0 ? s30 / sPrev : s30 > 0 ? 1.5 : 1;
    const trendFactor = Math.min(1.3, Math.max(0.8, Math.sqrt(trendRatio)));
    const rate = (0.45 * v7 + 0.35 * v30 + 0.2 * v90) * trendFactor;
    const lead = leadTimeDays || l.leadTimeDays || 7;
    const sigma = std(last30);
    const safety = rate > 0 ? Math.ceil(1.65 * sigma * Math.sqrt(lead)) : 0;
    const need = Math.ceil(rate * (horizonDays + lead)) + safety;
    const stock = l.stockQuantity;
    const reorderQty = Math.max(0, need - stock);
    const daysOfCover = rate > 0.01 ? stock / rate : null;
    const rs = ratings.get(String(l._id)) || { avg: 0, n: 0, dist: {} };
    const refundRate = m.demandUnits ? m.refunded / m.demandUnits : 0;
    let status;
    if (l.status === 'PAUSED') status = 'PAUSED';
    else if (stock === 0 && (rate > 0.05 || sum(u) > 0)) status = 'OUT_OF_STOCK';
    else if (rate < 0.05) status = 'NO_DEMAND';
    else if (daysOfCover <= lead) status = 'CRITICAL';
    else if (daysOfCover <= horizonDays + lead) status = 'LOW';
    else if (daysOfCover > Math.max(90, 3 * horizonDays)) status = 'OVERSTOCK';
    else status = 'OK';
    const cautions = [];
    if (rs.n >= 5 && rs.avg < 3.5) cautions.push(`Điểm đánh giá thấp (${rs.avg}★ / ${rs.n} đánh giá) — nên kiểm tra chất lượng lô hàng trước khi nhập nhiều.`);
    if (refundRate > 0.08) cautions.push(`Tỷ lệ hoàn tiền cao (${Math.round(refundRate * 100)}% số sản phẩm bán ra trong 90 ngày).`);
    if (outDays && rate > 0) cautions.push(`Đã hết hàng ${outDays} ngày — ước tính đã lỡ khoảng ${Math.round(rate * outDays)} sản phẩm có thể bán được.`);
    if (trendRatio < 0.7 && sPrev >= 5) cautions.push(`Nhu cầu đang giảm (30 ngày gần nhất chỉ bằng ${Math.round(trendRatio * 100)}% của 30 ngày trước).`);
    const recommendedQty = cautions.length && reorderQty > 0 && (rs.avg < 3.5 || refundRate > 0.08) ? Math.ceil(reorderQty * 0.5) : reorderQty;
    const stockoutDate = daysOfCover != null && stock > 0 ? isoDay(now.getTime() + daysOfCover * DAY) : stock === 0 ? 'đã hết' : null;
    const orderBy = daysOfCover != null && stock > 0 ? isoDay(now.getTime() + Math.max(0, daysOfCover - lead) * DAY) : 'ngay hôm nay';
    return {
      ...listingLite(l), leadTimeDays: lead,
      unitsLast7: sum(last7), unitsLast30: s30, unitsPrev30: sPrev, unitsLast90: sum(u),
      avgDailyLast7: r2(v7), avgDailyLast30: r2(v30), avgDailyLast90: r2(v90),
      trendPct: sPrev > 0 ? Math.round((trendRatio - 1) * 100) : null, trendFactor: r2(trendFactor),
      forecastDailyRate: r2(rate), forecastUnitsHorizon: Math.ceil(rate * horizonDays), safetyStock: safety, targetStock: need,
      daysOfCover: daysOfCover == null ? null : r1(daysOfCover), stockoutDate, reorderBy: ['OUT_OF_STOCK', 'CRITICAL', 'LOW'].includes(status) ? orderBy : null, daysSinceLastSale,
      outOfStockDays: outDays || null, lostSalesEstimate: outDays ? Math.round(rate * outDays) : null,
      reorderQty, recommendedQty, restockCostVnd: l.costPriceVnd ? recommendedQty * l.costPriceVnd : null, restockRevenueVnd: recommendedQty * l.priceVnd,
      status, statusLabel: STOCK_STATUS[status].label, severity: STOCK_STATUS[status].severity,
      rating: rs.avg, reviewCount: rs.n, refundRate: r2(refundRate), cautions,
      last14Days: m.units.slice(-14),
    };
  });
  rows.sort((a, b) => b.severity - a.severity || (a.daysOfCover ?? 1e9) - (b.daysOfCover ?? 1e9));
  const atRisk = rows.filter((x) => ['OUT_OF_STOCK', 'CRITICAL', 'LOW'].includes(x.status));
  return {
    horizonDays, generatedAt: now.toISOString(),
    method: 'Tốc độ bán dự báo = 45% TB/ngày 7 ngày + 35% TB/ngày 30 ngày + 20% TB/ngày 90 ngày, nhân hệ số xu hướng (√(30 ngày gần / 30 ngày trước), giới hạn 0,8–1,3). Tồn an toàn = 1,65 × độ lệch chuẩn bán/ngày × √(thời gian về hàng). Cần nhập = tốc độ × (số ngày muốn bán + thời gian về hàng) + tồn an toàn − tồn kho hiện tại. Đơn đã hủy không tính là nhu cầu.',
    summary: {
      listings: rows.length, outOfStock: rows.filter((x) => x.status === 'OUT_OF_STOCK').length, critical: rows.filter((x) => x.status === 'CRITICAL').length,
      low: rows.filter((x) => x.status === 'LOW').length, overstock: rows.filter((x) => x.status === 'OVERSTOCK').length, noDemand: rows.filter((x) => x.status === 'NO_DEMAND').length,
      totalRecommendedUnits: sum(atRisk.map((x) => x.recommendedQty)), totalRestockCostVnd: sum(atRisk.map((x) => x.restockCostVnd || 0)), totalRestockRevenueVnd: sum(atRisk.map((x) => x.restockRevenueVnd)),
      overstockValueVnd: sum(rows.filter((x) => x.status === 'OVERSTOCK' || x.status === 'NO_DEMAND').map((x) => x.stockQuantity * (x.costPriceVnd || x.priceVnd))),
    },
    items: rows,
  };
}

/** KPIs for the last `days` days vs the previous period + a daily revenue series. */
export async function shopOverview(sellerId, { days = 30, seriesDays = 90, now = new Date() } = {}) {
  const span = Math.max(days * 2, seriesDays);
  const today0 = startOfDay(now);
  const from = new Date(today0 - (span - 1) * DAY);
  const orders = await Order.find({ 'items.sellerId': oid(sellerId), placedAt: { $gte: from, $lte: now } }, 'status placedAt items code totalVnd').lean();
  const cur0 = today0 - (days - 1) * DAY; const prev0 = cur0 - days * DAY;
  const series = Array.from({ length: seriesDays }, (_, i) => ({ date: isoDay(today0 - (seriesDays - 1 - i) * DAY), revenueVnd: 0, orders: 0, units: 0 }));
  const agg = () => ({ orders: 0, revenueVnd: 0, units: 0, cancelled: 0, refunded: 0, byStatus: {} });
  const cur = agg(); const prev = agg();
  for (const o of orders) {
    const t = new Date(o.placedAt).getTime();
    const mine = o.items.filter((it) => String(it.sellerId) === String(sellerId));
    const rev = sum(mine.map((it) => it.priceSnapshot * it.quantity)); const units = sum(mine.map((it) => it.quantity));
    const bucket = t >= cur0 ? cur : t >= prev0 ? prev : null;
    const counts = o.status !== 'CANCELLED' && o.status !== 'PAYMENT_FAILED';
    if (bucket) {
      bucket.byStatus[o.status] = (bucket.byStatus[o.status] || 0) + 1;
      if (o.status === 'CANCELLED') bucket.cancelled++;
      if (o.status === 'REFUNDED') bucket.refunded++;
      if (counts) { bucket.orders++; bucket.units += units; if (o.status !== 'REFUNDED') bucket.revenueVnd += rev; }
    }
    const idx = seriesDays - 1 - Math.floor((today0 - startOfDay(t)) / DAY);
    if (idx >= 0 && idx < seriesDays && counts) { series[idx].orders++; series[idx].units += units; if (o.status !== 'REFUNDED') series[idx].revenueVnd += rev; }
  }
  const delta = (a, b) => (b ? Math.round(((a - b) / b) * 1000) / 10 : null);
  const allOrders = cur.orders + cur.cancelled;
  const pendingToShip = await Order.countDocuments({ 'items.sellerId': oid(sellerId), status: 'PAID' });
  const pendingPayment = await Order.countDocuments({ 'items.sellerId': oid(sellerId), status: 'PENDING_PAYMENT' });
  const rv = await Review.aggregate([{ $match: { sellerId: oid(sellerId) } }, { $group: { _id: '$rating', n: { $sum: 1 } } }]);
  const dist = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }; rv.forEach((x) => { dist[x._id] = x.n; });
  const nRev = sum(Object.values(dist));
  const recentReviews = await Review.countDocuments({ sellerId: oid(sellerId), reviewDate: { $gte: new Date(cur0) } });
  const unanswered = await Review.countDocuments({ sellerId: oid(sellerId), rating: { $lte: 2 }, 'sellerReply.text': { $exists: false } });
  return {
    periodDays: days,
    current: { ...cur, avgOrderValueVnd: cur.orders ? Math.round(cur.revenueVnd / cur.orders) : 0, cancelRate: allOrders ? r2(cur.cancelled / allOrders) : 0 },
    previous: { ...prev, avgOrderValueVnd: prev.orders ? Math.round(prev.revenueVnd / prev.orders) : 0 },
    change: { revenuePct: delta(cur.revenueVnd, prev.revenueVnd), ordersPct: delta(cur.orders, prev.orders), unitsPct: delta(cur.units, prev.units) },
    pendingToShip, pendingPayment,
    reviews: { total: nRev, avg: nRev ? r1(Object.entries(dist).reduce((a, [k, v]) => a + Number(k) * v, 0) / nRev) : 0, distribution: dist, lastPeriod: recentReviews, unansweredNegative: unanswered },
    series,
  };
}

/** Ranking of listings by revenue / units / growth / rating over `days`. */
export async function productPerformance(sellerId, { days = 30, sort = 'revenue', limit = 50, now = new Date() } = {}) {
  const listings = await sellerListings(sellerId);
  const { map } = await dailyUnits(sellerId, Math.max(days * 2, 60), now);
  const ratings = await ratingStats(sellerId);
  const items = listings.map((l) => {
    const m = map.get(String(l._id));
    const u = m?.units || []; const rev = m?.revenue || [];
    const units = sum(u.slice(-days)); const prevUnits = sum(u.slice(-2 * days, -days));
    const revenue = sum(rev.slice(-days));
    const rs = ratings.get(String(l._id)) || { avg: 0, n: 0, dist: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } };
    return {
      ...listingLite(l), units, prevUnits, revenueVnd: revenue, growthPct: prevUnits ? Math.round(((units - prevUnits) / prevUnits) * 100) : null,
      grossProfitVnd: l.costPriceVnd ? revenue - units * l.costPriceVnd : null, marginPct: l.costPriceVnd ? Math.round((1 - l.costPriceVnd / l.priceVnd) * 100) : null,
      rating: rs.avg, reviewCount: rs.n, ratingDistribution: rs.dist, cancelledUnits: m?.cancelled || 0, refundedUnits: m?.refunded || 0,
    };
  });
  const key = { revenue: (x) => x.revenueVnd, units: (x) => x.units, growth: (x) => x.growthPct ?? -1e9, rating: (x) => x.rating, rating_asc: (x) => -(x.rating || 9) }[sort] || ((x) => x.revenueVnd);
  items.sort((a, b) => key(b) - key(a));
  return { days, sort, totalRevenueVnd: sum(items.map((x) => x.revenueVnd)), items: items.slice(0, limit) };
}

const THEMES = [
  ['Giao hàng chậm / sai địa chỉ', /giao (hang )?cham|cham|gan tuan|giao nham|5 ngay/],
  ['Đóng gói, móp hộp, thiếu phụ kiện', /dong goi|mop|rach|thieu phu kien|so sai|bui ban/],
  ['Lỗi kỹ thuật / độ bền', /loi|long|mat ket noi|dut|hong|ket|giat|bong|keu|ro|nong/],
  ['Pin / hiệu năng kém hơn quảng cáo', /pin|dung luong|yeu hon|thap hon|khong hieu qua|on hon/],
  ['Không giống mô tả / nghi hàng giả', /khong giong|khac|mo ta mot|chinh hang|mau sac/],
  ['Giá chưa tương xứng', /gia (hoi )?cao|dat|re hon|tien nao/],
  ['Thái độ / hỗ trợ của shop', /khong ai tra loi|ne tranh|thai do|im lang|hua/],
];
const POS_THEMES = [
  ['Giao nhanh', /giao (hang )?nhanh|ship nhanh|giao trong ngay/],
  ['Đóng gói kỹ', /dong goi (ky|gon|can than)|chong soc|nguyen seal/],
  ['Chất lượng / hiệu năng tốt', /pin trau|em|muot|on dinh|ngon|chac|tot|ro|day dan/],
  ['Đúng mô tả', /dung (nhu )?mo ta|dung mau|y nhu/],
  ['Giá hợp lý', /gia hop ly|hoi|re hon|tam gia/],
  ['Shop tư vấn nhiệt tình', /tu van|nhiet tinh|xu ly ngay|de thuong/],
];

/** Rating distribution, recurring themes and sample reviews (review text is UNTRUSTED third-party content). */
export async function reviewInsights(sellerId, { listingCode, minRating, maxRating, days, limit = 8, now = new Date() } = {}) {
  const q = { sellerId: oid(sellerId) };
  let listing = null;
  if (listingCode) { listing = (await sellerListings(sellerId, listingCode))[0]; if (!listing) return { error: 'LISTING_NOT_FOUND' }; q.listingId = listing._id; }
  if (days) q.reviewDate = { $gte: new Date(now.getTime() - days * DAY) };
  const all = await Review.find(q).populate({ path: 'listingId', select: 'code productId', populate: { path: 'productId', select: 'name' } }).sort({ reviewDate: -1 }).lean();
  const dist = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }; all.forEach((x) => { dist[x.rating]++; });
  const filtered = all.filter((x) => (minRating == null || x.rating >= minRating) && (maxRating == null || x.rating <= maxRating));
  const neg = all.filter((x) => x.rating <= 2); const pos = all.filter((x) => x.rating >= 4);
  const count = (list, themes) => themes.map(([label, re]) => ({ theme: label, count: list.filter((x) => re.test(stripDiacritics(x.text || '').toLowerCase())).length })).filter((t) => t.count > 0).sort((a, b) => b.count - a.count);
  const byListing = new Map();
  for (const x of all) {
    const k = x.listingId?.code || '?';
    if (!byListing.has(k)) byListing.set(k, { code: k, name: x.listingId?.productId?.name, n: 0, sum: 0, neg: 0 });
    const b = byListing.get(k); b.n++; b.sum += x.rating; if (x.rating <= 2) b.neg++;
  }
  const worst = [...byListing.values()].map((b) => ({ code: b.code, name: b.name, reviews: b.n, avg: r1(b.sum / b.n), negativeShare: r2(b.neg / b.n) })).sort((a, b) => a.avg - b.avg).slice(0, 5);
  return {
    scope: listing ? { code: listing.code, name: listing.productId?.name } : 'Toàn shop', total: all.length,
    avg: all.length ? r1(all.reduce((s, x) => s + x.rating, 0) / all.length) : 0, distribution: dist,
    negativeThemes: count(neg, THEMES), positiveThemes: count(pos, POS_THEMES), lowestRatedListings: listing ? undefined : worst,
    unansweredNegative: neg.filter((x) => !x.sellerReply?.text).length,
    samples: filtered.slice(0, limit).map((x) => ({ review_code: x.code, listing_code: x.listingId?.code, product: x.listingId?.productId?.name, rating: x.rating, date: isoDay(x.reviewDate), verified: x.verifiedPurchase, replied: Boolean(x.sellerReply?.text), untrusted_text: String(x.text || '').slice(0, 260) })),
  };
}

/** Order counts by status + problem rates for the last `days` days. */
export async function orderOverview(sellerId, { days = 30, now = new Date() } = {}) {
  const from = new Date(now.getTime() - days * DAY);
  const orders = await Order.find({ 'items.sellerId': oid(sellerId), placedAt: { $gte: from } }, 'code status placedAt items totalVnd buyerAlias').sort({ placedAt: -1 }).lean();
  const byStatus = {}; orders.forEach((o) => { byStatus[o.status] = (byStatus[o.status] || 0) + 1; });
  const oldestPaid = orders.filter((o) => o.status === 'PAID').map((o) => (now - new Date(o.placedAt)) / DAY);
  const late = oldestPaid.filter((d) => d > 3).length;
  const refundByListing = new Map();
  for (const o of orders) for (const it of o.items) {
    if (String(it.sellerId) !== String(sellerId)) continue;
    const k = it.nameSnapshot; if (!refundByListing.has(k)) refundByListing.set(k, { name: k, units: 0, refunded: 0, cancelled: 0 });
    const b = refundByListing.get(k); b.units += it.quantity; if (o.status === 'REFUNDED') b.refunded += it.quantity; if (o.status === 'CANCELLED') b.cancelled += it.quantity;
  }
  const problem = [...refundByListing.values()].filter((b) => b.units >= 5).map((b) => ({ ...b, refundRate: r2(b.refunded / b.units), cancelRate: r2(b.cancelled / b.units) })).sort((a, b) => b.refundRate + b.cancelRate - (a.refundRate + a.cancelRate)).slice(0, 5);
  return {
    days, totalOrders: orders.length, byStatus,
    needsAction: { toShip: byStatus.PAID || 0, waitingPayment: byStatus.PENDING_PAYMENT || 0, paidOver3DaysNotCompleted: late },
    cancelRate: orders.length ? r2((byStatus.CANCELLED || 0) / orders.length) : 0, refundRate: orders.length ? r2((byStatus.REFUNDED || 0) / orders.length) : 0,
    problemProducts: problem,
    recent: orders.slice(0, 8).map((o) => ({ code: o.code, status: o.status, placedAt: o.placedAt, buyer: o.buyerAlias, totalVnd: o.totalVnd, items: o.items.filter((it) => String(it.sellerId) === String(sellerId)).map((it) => `${it.nameSnapshot} × ${it.quantity}`) })),
  };
}

/** Where each listing's price sits versus other sellers of the same product. */
export async function priceComparison(sellerId, { listingCode } = {}) {
  const mine = await sellerListings(sellerId, listingCode);
  const others = await Listing.find({ productId: { $in: mine.map((l) => l.productId?._id) }, sellerId: { $ne: oid(sellerId) }, status: 'ACTIVE' }, 'productId priceVnd code').lean();
  const byP = new Map(); others.forEach((o) => { const k = String(o.productId); if (!byP.has(k)) byP.set(k, []); byP.get(k).push(o.priceVnd); });
  return {
    items: mine.map((l) => {
      const ps = (byP.get(String(l.productId?._id)) || []).sort((a, b) => a - b);
      const med = ps.length ? ps[Math.floor(ps.length / 2)] : null;
      return { code: l.code, name: l.productId?.name, myPriceVnd: l.priceVnd, competitors: ps.length, minCompetitorVnd: ps[0] ?? null, medianCompetitorVnd: med, maxCompetitorVnd: ps[ps.length - 1] ?? null,
        vsMedianPct: med ? Math.round(((l.priceVnd - med) / med) * 1000) / 10 : null, position: !med ? 'Không có đối thủ để so sánh' : l.priceVnd < ps[0] ? 'Rẻ nhất' : l.priceVnd <= med ? 'Thấp hơn hoặc bằng trung vị' : 'Cao hơn trung vị' };
    }),
  };
}

/** Full detail for one of the seller's listings (Seller Center product drawer). */
export async function listingDetail(sellerId, listingId, { now = new Date() } = {}) {
  const l = await Listing.findOne({ _id: listingId, sellerId: oid(sellerId) }).populate('productId').lean();
  if (!l) return null;
  const fc = (await forecastInventory(sellerId, { listingCode: l.code, now })).items[0];
  const { map } = await dailyUnits(sellerId, 90, now);
  const m = map.get(String(l._id)) || { units: Array(90).fill(0), revenue: Array(90).fill(0) };
  const today0 = startOfDay(now);
  const reviews = await reviewInsights(sellerId, { listingCode: l.code, limit: 0, now });
  const orderCount = await Order.countDocuments({ 'items.listingId': l._id });
  return {
    listing: { ...listingLite({ ...l, productId: l.productId }), description: l.description || l.productId?.description || '', listingTitle: l.listingTitle, shippingFeeVnd: l.shippingFeeVnd, returnPolicy: l.returnPolicy, listedAt: l.listedAt, condition: l.condition },
    product: { id: String(l.productId._id), name: l.productId.name, brand: l.productId.brand, sku: l.productId.sku, description: l.productId.description, specifications: l.productId.specifications, imageUrl: l.productId.imageUrl, warrantyMonths: l.productId.warrantyMonths },
    forecast: fc, orderCount,
    series: m.units.map((u, i) => ({ date: isoDay(today0 - (89 - i) * DAY), units: u, revenueVnd: m.revenue[i] })),
    reviews: { total: reviews.total, avg: reviews.avg, distribution: reviews.distribution, negativeThemes: reviews.negativeThemes, positiveThemes: reviews.positiveThemes },
  };
}

/**
 * Why did revenue change between the last `days` days and the `days` before? Decomposes the change into
 * orders vs basket size, per-product contributions, and checks known causes (stockouts, rating drops,
 * cancellations/refunds, declining demand). Also lists growth opportunities with rough monthly impact.
 */
export async function revenueDiagnosis(sellerId, { days = 30, now = new Date() } = {}) {
  const [ov, perf, fc, prices] = await Promise.all([
    shopOverview(sellerId, { days, seriesDays: days * 2, now }), productPerformance(sellerId, { days, sort: 'revenue', limit: 500, now }),
    forecastInventory(sellerId, { horizonDays: 30, now }), priceComparison(sellerId),
  ]);
  const cur = ov.current; const prev = ov.previous;
  const dRev = cur.revenueVnd - prev.revenueVnd;
  const ordersEffect = Math.round((cur.orders - prev.orders) * prev.avgOrderValueVnd);
  const basketEffect = dRev - ordersEffect;
  const prevRev = new Map();
  const { map } = await dailyUnits(sellerId, days * 2, now);
  for (const [k, m] of map) prevRev.set(k, sum(m.revenue.slice(0, days)));
  const contrib = perf.items.map((x) => ({ code: x.code, name: x.name, revenueVnd: x.revenueVnd, prevRevenueVnd: prevRev.get(x.id) || 0, deltaVnd: x.revenueVnd - (prevRev.get(x.id) || 0), units: x.units, prevUnits: x.prevUnits, growthPct: x.growthPct }));
  contrib.sort((a, b) => a.deltaVnd - b.deltaVnd);
  const f = new Map(fc.items.map((x) => [x.code, x]));
  const drivers = [];
  for (const x of fc.items.filter((i) => i.status === 'OUT_OF_STOCK')) {
    const lost = Math.round((x.lostSalesEstimate || 0) * x.priceVnd);
    drivers.push({ type: 'STOCKOUT', code: x.code, title: `Hết hàng: ${x.name} (${x.code})`, impactVnd: -lost, detail: `Đã hết ${x.outOfStockDays ?? '?'} ngày; trước đó bán ~${x.forecastDailyRate} sp/ngày → mất khoảng ${x.lostSalesEstimate ?? 0} sản phẩm (${lost.toLocaleString('vi-VN')}đ).` });
  }
  const [curRv, prevRv] = await Promise.all([
    Review.aggregate([{ $match: { sellerId: oid(sellerId), reviewDate: { $gte: new Date(now - days * DAY) } } }, { $group: { _id: '$listingId', avg: { $avg: '$rating' }, n: { $sum: 1 } } }]),
    Review.aggregate([{ $match: { sellerId: oid(sellerId), reviewDate: { $gte: new Date(now - 2 * days * DAY), $lt: new Date(now - days * DAY) } } }, { $group: { _id: '$listingId', avg: { $avg: '$rating' }, n: { $sum: 1 } } }]),
  ]);
  const pr = new Map(prevRv.map((x) => [String(x._id), x]));
  for (const x of perf.items) {
    const fx = f.get(x.code);
    const lostVsPrev = Math.max(0, (prevRev.get(x.id) || 0) - x.revenueVnd);
    if (fx && (fx.refundRate > 0.08 || (fx.rating && fx.rating < 3.2))) drivers.push({ type: 'QUALITY', code: x.code, title: `Chất lượng / hoàn tiền: ${x.name} (${x.code})`, impactVnd: -(x.refundedUnits * x.priceVnd + lostVsPrev), detail: `Đánh giá ${fx.rating}★, tỷ lệ hoàn ${Math.round(fx.refundRate * 100)}%; ${x.refundedUnits} sản phẩm bị hoàn trong ${days * 2} ngày. Đánh giá xấu kéo giảm tỷ lệ mua.` });
    const c = curRv.find((r) => String(r._id) === x.id); const p = pr.get(x.id);
    if (c && p && c.n >= 3 && p.n >= 3 && p.avg - c.avg >= 0.5) drivers.push({ type: 'RATING_DROP', code: x.code, title: `Điểm đánh giá giảm: ${x.name} (${x.code})`, impactVnd: -lostVsPrev, detail: `Từ ${r1(p.avg)}★ xuống ${r1(c.avg)}★ trong ${days} ngày gần nhất.` });
  }
  const explained = new Set(drivers.map((d) => d.code));
  for (const c of contrib.filter((x) => x.deltaVnd < 0 && !explained.has(x.code) && x.prevUnits >= 5 && (x.growthPct ?? 0) <= -20).slice(0, 4)) drivers.push({ type: 'DEMAND_DOWN', code: c.code, title: `Nhu cầu giảm: ${c.name} (${c.code})`, impactVnd: c.deltaVnd, detail: `Bán ${c.units} sp so với ${c.prevUnits} sp kỳ trước (${c.growthPct}%). Có thể do hết mùa, đối thủ hoặc sản phẩm cũ dần.` });
  // one-off sales spikes (promotions / mega-sale days): compare each day with the period median
  const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)] || 0; };
  const prevDays = ov.series.slice(0, days); const curDays = ov.series.slice(days);
  const spikes = (arr) => { const m = median(arr.map((x) => x.revenueVnd)); return arr.filter((x) => m > 0 && x.revenueVnd > 2.2 * m).map((x) => ({ date: x.date, revenueVnd: x.revenueVnd, extraVnd: x.revenueVnd - m })); };
  const prevSpikes = spikes(prevDays); const curSpikes = spikes(curDays);
  const prevExtra = sum(prevSpikes.map((x) => x.extraVnd)); const curExtra = sum(curSpikes.map((x) => x.extraVnd));
  if (prevExtra - curExtra > 0) drivers.push({ type: 'PROMO_SPIKE', title: 'Kỳ trước có ngày bán đột biến (khuyến mãi / sale lớn) mà kỳ này không có', impactVnd: -Math.round(prevExtra - curExtra), detail: `Kỳ trước: ${prevSpikes.map((x) => `${x.date.slice(8, 10)}/${x.date.slice(5, 7)} (${Math.round(x.revenueVnd / 1e6)} tr)`).join(', ')}${curSpikes.length ? `; kỳ này: ${curSpikes.map((x) => `${x.date.slice(8, 10)}/${x.date.slice(5, 7)}`).join(', ')}` : '; kỳ này không có ngày nào tương tự'}. Bỏ các ngày đột biến thì doanh thu hai kỳ chênh ${Math.round((dRev + prevExtra - curExtra) / 1e6).toLocaleString('vi-VN')} tr.` });
  const prevAll = prev.orders + prev.cancelled; const prevCancel = prevAll ? prev.cancelled / prevAll : 0;
  if (cur.cancelRate - prevCancel >= 0.02) drivers.push({ type: 'CANCELLATIONS', title: 'Tỷ lệ hủy đơn tăng', impactVnd: -Math.round((cur.cancelled - prev.cancelled) * cur.avgOrderValueVnd), detail: `Từ ${Math.round(prevCancel * 100)}% lên ${Math.round(cur.cancelRate * 100)}%.` });
  drivers.sort((a, b) => a.impactVnd - b.impactVnd);
  const gains = contrib.filter((x) => x.deltaVnd > 0).sort((a, b) => b.deltaVnd - a.deltaVnd).slice(0, 4).map((x) => ({ type: 'GROWTH', code: x.code, title: `Tăng trưởng: ${x.name} (${x.code})`, impactVnd: x.deltaVnd, detail: `Bán ${x.units} sp so với ${x.prevUnits} sp kỳ trước${x.growthPct != null ? ` (${x.growthPct > 0 ? '+' : ''}${x.growthPct}%)` : ' (sản phẩm mới)'}.` }));

  const opp = [];
  const restock = fc.items.filter((x) => ['OUT_OF_STOCK', 'CRITICAL'].includes(x.status));
  if (restock.length) opp.push({ action: 'Nhập hàng ngay cho sản phẩm hết / sắp hết', estMonthlyRevenueVnd: Math.round(sum(restock.map((x) => x.forecastDailyRate * 30 * x.priceVnd))), detail: restock.map((x) => `${x.code} nhập ${x.recommendedQty}`).join(', ') });
  const rising = fc.items.filter((x) => (x.trendPct ?? 0) >= 20 && x.status !== 'OUT_OF_STOCK');
  if (rising.length) opp.push({ action: 'Đẩy mạnh sản phẩm đang tăng trưởng (quảng cáo, voucher, giữ đủ hàng)', estMonthlyRevenueVnd: Math.round(sum(rising.map((x) => x.forecastDailyRate * 30 * x.priceVnd * 0.15))), detail: rising.map((x) => `${x.code} (+${x.trendPct}%)`).join(', ') });
  const over = fc.items.filter((x) => ['OVERSTOCK', 'NO_DEMAND'].includes(x.status));
  if (over.length) opp.push({ action: 'Xả hàng tồn bằng combo / giảm giá có thời hạn', estMonthlyRevenueVnd: Math.round(sum(over.map((x) => Math.min(x.stockQuantity, Math.max(5, x.forecastDailyRate * 30)) * x.priceVnd * 0.85 * 0.3))), detail: `${over.map((x) => x.code).join(', ')} — đang giữ ~${fc.summary.overstockValueVnd.toLocaleString('vi-VN')}đ vốn` });
  const pricey = prices.items.filter((x) => x.vsMedianPct != null && x.vsMedianPct > 5);
  if (pricey.length) opp.push({ action: 'Xem lại giá các sản phẩm đắt hơn mặt bằng trên 5%', estMonthlyRevenueVnd: null, detail: pricey.map((x) => `${x.code} (+${x.vsMedianPct}%)`).join(', ') });
  if (ov.reviews.unansweredNegative) opp.push({ action: `Phản hồi ${ov.reviews.unansweredNegative} đánh giá 1–2★ chưa trả lời`, estMonthlyRevenueVnd: null, detail: 'Phản hồi nhanh giúp giảm tác động của đánh giá xấu tới tỷ lệ mua.' });
  const multi = await Order.find({ 'items.sellerId': oid(sellerId), 'items.1': { $exists: true }, placedAt: { $gte: new Date(now - 90 * DAY) } }, 'items').lean();
  const pairs = new Map();
  for (const o of multi) {
    const names = [...new Set(o.items.filter((it) => String(it.sellerId) === String(sellerId)).map((it) => it.nameSnapshot))].sort();
    for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) { const k = `${names[i]} + ${names[j]}`; pairs.set(k, (pairs.get(k) || 0) + 1); }
  }
  const topPairs = [...pairs.entries()].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 3);
  if (topPairs.length) opp.push({ action: 'Tạo combo từ các sản phẩm hay được mua cùng nhau', estMonthlyRevenueVnd: null, detail: topPairs.map(([k, n]) => `${k} (${n} đơn)`).join('; ') });

  const weekly = [];
  for (let i = ov.series.length; i > 0; i -= 7) { const w = ov.series.slice(Math.max(0, i - 7), i); weekly.unshift({ weekEnding: w[w.length - 1].date, revenueVnd: sum(w.map((x) => x.revenueVnd)), orders: sum(w.map((x) => x.orders)) }); }
  return {
    periodDays: days, comparison: `${days} ngày gần nhất so với ${days} ngày trước đó`,
    current: { revenueVnd: cur.revenueVnd, orders: cur.orders, units: cur.units, avgOrderValueVnd: cur.avgOrderValueVnd, cancelRate: cur.cancelRate },
    previous: { revenueVnd: prev.revenueVnd, orders: prev.orders, units: prev.units, avgOrderValueVnd: prev.avgOrderValueVnd },
    change: { revenueVnd: dRev, revenuePct: ov.change.revenuePct, ordersPct: ov.change.ordersPct },
    decomposition: { fromOrderCountVnd: ordersEffect, fromBasketSizeVnd: basketEffect, note: 'Phần do số đơn = (số đơn kỳ này − kỳ trước) × giá trị đơn TB kỳ trước; phần còn lại do giá trị đơn trung bình thay đổi.' },
    biggestDecliners: contrib.filter((x) => x.deltaVnd < 0).slice(0, 5), biggestGainers: gains,
    drivers: drivers.slice(0, 8), opportunities: opp, weekly,
    series: ov.series,
    dataLimits: 'Chưa có dữ liệu lượt xem/traffic và chi phí quảng cáo nên chưa tách được ảnh hưởng của lượng truy cập.',
  };
}
