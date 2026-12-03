// Listing-level storefront: ONE ROW PER (seller x product), each with its own price, sold count and rating.
import { Product, Listing, Seller, Review, Category } from '../models/index.js';
import { norm, escapeRegex } from '../utils/text.js';
import { isId, publicListing, STOPWORDS } from './catalog.js';

async function matchProductIds(q, category) {
  const filter = {};
  if (category) filter.categorySlug = category;
  const tokens = norm(q || '').split(' ').filter((t) => (t.length > 1 || /\d/.test(t)) && !STOPWORDS.has(t));
  if (tokens.length) filter.$and = tokens.map((t) => ({ searchNorm: new RegExp(escapeRegex(t)) }));
  if ((q || '').trim() && !tokens.length) return { ids: [], relaxed: false }; // only filler/garbage tokens => nothing to match
  let products = await Product.find(filter, '_id searchNorm').lean();
  let relaxed = false;
  if (!products.length && tokens.length >= 3) {
    for (let k = tokens.length - 1; k >= 2 && !products.length; k--) {
      products = await Product.find({ ...(category ? { categorySlug: category } : {}), $and: tokens.slice(0, k).map((t) => ({ searchNorm: new RegExp(escapeRegex(t)) })) }, '_id searchNorm').lean();
      if (products.length) relaxed = true;
    }
  }
  if (!products.length && tokens.length > 1) {
    const all = await Product.find(category ? { categorySlug: category } : {}, '_id searchNorm').lean();
    products = all.map((p) => ({ p, hits: tokens.filter((t) => p.searchNorm.includes(t)).length }))
      .filter((x) => x.hits >= Math.ceil(tokens.length * 0.6) && x.hits > 0).sort((a, b) => b.hits - a.hits).map((x) => x.p);
    relaxed = products.length > 0;
  }
  return { ids: products.map((p) => p._id), relaxed };
}

async function listingStats(listingIds) {
  const rows = await Review.aggregate([{ $match: { listingId: { $in: listingIds } } }, { $group: { _id: '$listingId', avg: { $avg: '$rating' }, n: { $sum: 1 } } }]);
  return new Map(rows.map((r) => [String(r._id), { avgRating: Math.round(r.avg * 10) / 10, reviewCount: r.n }]));
}

const discountOf = (l) => (l.originalPriceVnd > l.priceVnd ? Math.round((1 - l.priceVnd / l.originalPriceVnd) * 100) : 0);

function listingRow(l, st, offerCount) {
  const p = l.productId; const s = l.sellerId;
  return {
    id: String(l._id), code: l.code, productId: String(p._id), sku: p.sku, name: p.name, brand: p.brand, categorySlug: p.categorySlug, imageUrl: p.imageUrl,
    priceVnd: l.priceVnd, originalPriceVnd: l.originalPriceVnd, discountPct: discountOf(l), soldCount: l.soldCount || 0, shippingFeeVnd: l.shippingFeeVnd,
    stockQuantity: l.stockQuantity, avgRating: st?.avgRating || 0, reviewCount: st?.reviewCount || 0,
    seller: { id: String(s._id), name: s.displayName, code: s.code, verificationStatus: s.verificationStatus },
    otherShops: Math.max(0, (offerCount || 1) - 1), isSynthetic: l.isSynthetic,
  };
}

export async function searchListings({ q = '', category, minPrice, maxPrice, sort = 'relevance', verifiedOnly = false, inStock = true, minRating, page = 1, limit = 30 } = {}) {
  const { ids, relaxed } = await matchProductIds(q, category);
  const lf = { productId: { $in: ids }, status: 'ACTIVE' };
  if (inStock) lf.stockQuantity = { $gt: 0 };
  if (minPrice != null || maxPrice != null) lf.priceVnd = { ...(minPrice != null ? { $gte: minPrice } : {}), ...(maxPrice != null ? { $lte: maxPrice } : {}) };
  let docs = await Listing.find(lf).populate('productId', 'name sku brand categorySlug imageUrl').populate('sellerId', 'displayName code verificationStatus').lean();
  if (verifiedOnly) docs = docs.filter((l) => l.sellerId?.verificationStatus === 'VERIFIED');
  const countAgg = await Listing.aggregate([{ $match: { productId: { $in: ids }, status: 'ACTIVE' } }, { $group: { _id: '$productId', n: { $sum: 1 } } }]);
  const offers = new Map(countAgg.map((x) => [String(x._id), x.n]));
  const stats = await listingStats(docs.map((l) => l._id));
  const order = new Map(ids.map((id, i) => [String(id), i]));
  let rows = docs.map((l) => listingRow(l, stats.get(String(l._id)), offers.get(String(l.productId._id))));
  if (minRating) rows = rows.filter((r) => r.avgRating >= minRating);
  const sorters = {
    relevance: (a, b) => order.get(a.productId) - order.get(b.productId) || b.soldCount - a.soldCount,
    price_asc: (a, b) => a.priceVnd - b.priceVnd, price_desc: (a, b) => b.priceVnd - a.priceVnd,
    rating: (a, b) => b.avgRating - a.avgRating || b.reviewCount - a.reviewCount, reviews: (a, b) => b.reviewCount - a.reviewCount,
    sold: (a, b) => b.soldCount - a.soldCount, discount: (a, b) => b.discountPct - a.discountPct || b.soldCount - a.soldCount,
  };
  rows.sort(sorters[sort] || sorters.relevance);
  return { items: rows.slice((page - 1) * limit, page * limit), total: rows.length, page, limit, relaxedMatch: relaxed };
}

export async function getListingDetail(id) {
  if (!isId(id)) return null;
  const l = await Listing.findById(id).populate('sellerId').populate('productId').lean();
  if (!l || l.status === 'REMOVED') return null;
  const p = l.productId; const s = l.sellerId;
  const [dist, others, cat, sellerReviews] = await Promise.all([
    Review.aggregate([{ $match: { listingId: l._id } }, { $group: { _id: '$rating', n: { $sum: 1 } } }]),
    Listing.find({ productId: p._id, status: 'ACTIVE', _id: { $ne: l._id } }).populate('sellerId', 'displayName code verificationStatus').lean(),
    Category.findOne({ slug: p.categorySlug }).lean(),
    Review.aggregate([{ $match: { sellerId: s._id } }, { $group: { _id: null, avg: { $avg: '$rating' }, n: { $sum: 1 } } }]),
  ]);
  const ratingDist = Object.fromEntries([1, 2, 3, 4, 5].map((k) => [k, dist.find((d) => d._id === k)?.n || 0]));
  const n = Object.values(ratingDist).reduce((a, b) => a + b, 0);
  const avg = n ? Math.round((Object.entries(ratingDist).reduce((a, [k, v]) => a + Number(k) * v, 0) / n) * 10) / 10 : 0;
  const ostats = await listingStats(others.map((o) => o._id));
  return {
    listing: { ...publicListing({ ...l, sellerId: s, productId: p._id }), listedAt: l.listedAt, avgRating: avg, reviewCount: n, ratingDist, discountPct: discountOf(l) },
    product: {
      id: String(p._id), sku: p.sku, name: p.name, brand: p.brand, description: p.description, specifications: p.specifications, unverifiedSpecs: p.unverifiedSpecs, imageUrl: p.imageUrl,
      imageCredit: p.imageCredit, imageSource: p.imageSource, imageLicense: p.imageLicense, warrantyMonths: p.warrantyMonths, isSynthetic: p.isSynthetic, dataSource: p.dataSource,
      optionGroups: (p.optionGroups || []).map(({ name, values }) => ({ name, values })),
      category: cat ? { slug: cat.slug, name: cat.name } : null,
    },
    seller: {
      id: String(s._id), code: s.code, displayName: s.displayName, sellerType: s.sellerType, verificationStatus: s.verificationStatus, joinedAt: s.joinedAt,
      completedOrderCount: s.completedOrderCount, responseRate: s.responseRate, cancelRate: s.cancelRate,
      avgRating: sellerReviews[0] ? Math.round(sellerReviews[0].avg * 10) / 10 : 0, reviewCount: sellerReviews[0]?.n || 0,
    },
    otherShops: others.map((o) => ({
      id: String(o._id), code: o.code, priceVnd: o.priceVnd, originalPriceVnd: o.originalPriceVnd, soldCount: o.soldCount || 0, shippingFeeVnd: o.shippingFeeVnd, stockQuantity: o.stockQuantity,
      ...(ostats.get(String(o._id)) || { avgRating: 0, reviewCount: 0 }), seller: { id: String(o.sellerId._id), name: o.sellerId.displayName, verificationStatus: o.sellerId.verificationStatus },
    })).sort((a, b) => a.priceVnd - b.priceVnd),
  };
}
