import { Product, Listing, Review, Seller, Category, mongoose } from '../models/index.js';
import { norm, escapeRegex } from '../utils/text.js';

export const isId = (v) => mongoose.isValidObjectId(v);
const SORTS = {
  relevance: null,
  price_asc: (a, b) => a.bestPriceVnd - b.bestPriceVnd,
  price_desc: (a, b) => b.bestPriceVnd - a.bestPriceVnd,
  rating: (a, b) => b.avgRating - a.avgRating || b.reviewCount - a.reviewCount,
  sold: (a, b) => b.soldCount - a.soldCount,
  discount: (a, b) => b.discountPct - a.discountPct,
  reviews: (a, b) => b.reviewCount - a.reviewCount,
};

// Vietnamese filler words (diacritics stripped) that must not drive matching on their own.
export const STOPWORDS = new Set(['khong', 'ton', 'co', 'cho', 'voi', 'la', 'va', 'de', 'can', 'tim', 'mot', 'cac', 'nhung', 'duoc', 'nao', 'nay', 'hay', 'giup', 'toi', 'minh', 'muon', 'mua', 'san', 'pham', 'duoi', 'tren', 'o', 'ma', 'thi', 'em', 'a', 'oi', 'nhe', 'xin', 'khoang', 'or', 'and', 'the', 'for']);

export async function reviewStats(productIds) {
  const rows = await Review.aggregate([
    { $match: { productId: { $in: productIds } } },
    { $group: { _id: '$productId', avg: { $avg: '$rating' }, n: { $sum: 1 } } },
  ]);
  return new Map(rows.map((r) => [String(r._id), { avg: Math.round(r.avg * 10) / 10, n: r.n }]));
}

/** Search tokens: every token must appear (diacritic-insensitive) in name/brand/model/description. */
export async function searchProducts({ q = '', category, minPrice, maxPrice, sort = 'relevance', verifiedOnly = false, inStock = true, page = 1, limit = 24, minRating } = {}) {
  const filter = {};
  if (category) filter.categorySlug = category;
  const tokens = norm(q).split(' ').filter((t) => (t.length > 1 || /\d/.test(t)) && !STOPWORDS.has(t));
  if (tokens.length) filter.$and = tokens.map((t) => ({ searchNorm: new RegExp(escapeRegex(t)) }));
  if (q.trim() && !tokens.length) return { items: [], total: 0, page, limit, relaxedMatch: false };
  let products = await Product.find(filter).lean();
  // If strict AND finds nothing but there are several tokens, relax to "at least half the tokens" and rank by matches.
  let relaxed = false;
  if (!products.length && tokens.length >= 3) {
    for (let k = tokens.length - 1; k >= 2 && !products.length; k--) {
      products = await Product.find({ ...(category ? { categorySlug: category } : {}), $and: tokens.slice(0, k).map((t) => ({ searchNorm: new RegExp(escapeRegex(t)) })) }).lean();
      if (products.length) relaxed = true;
    }
  }
  if (!products.length && tokens.length > 1) {
    const all = await Product.find(category ? { categorySlug: category } : {}).lean();
    const scored = all.map((p) => ({ p, hits: tokens.filter((t) => p.searchNorm.includes(t)).length })).filter((x) => x.hits >= Math.ceil(tokens.length * 0.6) && x.hits > 0);
    products = scored.sort((a, b) => b.hits - a.hits).map((x) => x.p);
    relaxed = products.length > 0;
  }
  const ids = products.map((p) => p._id);
  const listingFilter = { productId: { $in: ids }, status: 'ACTIVE' };
  if (inStock) listingFilter.stockQuantity = { $gt: 0 };
  const listings = await Listing.find(listingFilter).populate('sellerId', 'displayName verificationStatus code').lean();
  const stats = await reviewStats(ids);
  const soldAgg = await Listing.aggregate([{ $match: { productId: { $in: ids } } }, { $group: { _id: '$productId', sold: { $sum: '$soldCount' } } }]);
  const sold = new Map(soldAgg.map((x) => [String(x._id), x.sold]));
  const byProduct = new Map();
  for (const l of listings) {
    if (verifiedOnly && l.sellerId?.verificationStatus !== 'VERIFIED') continue;
    const k = String(l.productId);
    if (!byProduct.has(k)) byProduct.set(k, []);
    byProduct.get(k).push(l);
  }
  let rows = [];
  for (const p of products) {
    let ls = byProduct.get(String(p._id)) || [];
    if (minPrice != null) ls = ls.filter((l) => l.priceVnd >= minPrice);
    if (maxPrice != null) ls = ls.filter((l) => l.priceVnd <= maxPrice);
    if (!ls.length) continue;
    const best = ls.reduce((a, b) => (b.priceVnd < a.priceVnd ? b : a));
    const st = stats.get(String(p._id)) || { avg: 0, n: 0 };
    if (minRating && st.avg < minRating) continue;
    rows.push({
      id: String(p._id), sku: p.sku, name: p.name, brand: p.brand, model: p.model, categorySlug: p.categorySlug, imageUrl: p.imageUrl,
      specifications: p.specifications, warrantyMonths: p.warrantyMonths, isSynthetic: p.isSynthetic, typeLabel: undefined,
      soldCount: sold.get(String(p._id)) || 0, bestPriceVnd: best.priceVnd, bestOriginalPriceVnd: best.originalPriceVnd, discountPct: best.originalPriceVnd > best.priceVnd ? Math.round((1 - best.priceVnd / best.originalPriceVnd) * 100) : 0, bestListingId: String(best._id), offerCount: ls.length, avgRating: st.avg, reviewCount: st.n,
      bestSeller: { id: String(best.sellerId?._id), name: best.sellerId?.displayName, verificationStatus: best.sellerId?.verificationStatus },
    });
  }
  const sorter = SORTS[sort];
  if (sorter) rows.sort(sorter);
  const total = rows.length;
  rows = rows.slice((page - 1) * limit, page * limit);
  return { items: rows, total, page, limit, relaxedMatch: relaxed };
}

export async function getProductDetail(id) {
  if (!isId(id)) return null;
  const p = await Product.findById(id).lean();
  if (!p) return null;
  const listings = await Listing.find({ productId: p._id, status: { $ne: 'REMOVED' } }).populate('sellerId').lean();
  const stats = (await reviewStats([p._id])).get(String(p._id)) || { avg: 0, n: 0 };
  const perListing = await Review.aggregate([{ $match: { productId: p._id } }, { $group: { _id: '$listingId', avg: { $avg: '$rating' }, n: { $sum: 1 } } }]);
  const byListing = new Map(perListing.map((x) => [String(x._id), { avgRating: Math.round(x.avg * 10) / 10, reviewCount: x.n }]));
  const dist = await Review.aggregate([{ $match: { productId: p._id } }, { $group: { _id: '$rating', n: { $sum: 1 } } }]);
  const ratingDist = Object.fromEntries([1, 2, 3, 4, 5].map((k) => [k, dist.find((d) => d._id === k)?.n || 0]));
  const cat = await Category.findOne({ slug: p.categorySlug }).lean();
  return {
    ...p, id: String(p._id), category: cat ? { slug: cat.slug, name: cat.name } : null, avgRating: stats.avg, reviewCount: stats.n, ratingDist, soldCount: listings.reduce((s, l) => s + (l.soldCount || 0), 0),
    listings: listings.sort((a, b) => a.priceVnd - b.priceVnd).map((l) => ({ ...publicListing(l), ...(byListing.get(String(l._id)) || { avgRating: 0, reviewCount: 0 }) })),
  };
}

export function publicListing(l) {
  const s = l.sellerId && l.sellerId._id ? l.sellerId : null;
  return {
    id: String(l._id), code: l.code, productId: String(l.productId?._id || l.productId), priceVnd: l.priceVnd, originalPriceVnd: l.originalPriceVnd,
    stockQuantity: l.stockQuantity, condition: l.condition, shippingFeeVnd: l.shippingFeeVnd, returnPolicy: l.returnPolicy, status: l.status,
    listingTitle: l.listingTitle, sellerNote: l.sellerNote, soldCount: l.soldCount || 0, isSynthetic: l.isSynthetic,
    seller: s ? { id: String(s._id), code: s.code, displayName: s.displayName, verificationStatus: s.verificationStatus, sellerType: s.sellerType } : { id: String(l.sellerId) },
  };
}

export async function getSellerPublic(id) {
  if (!isId(id)) return null;
  const s = await Seller.findById(id).lean();
  if (!s) return null;
  const listings = await Listing.find({ sellerId: s._id, status: 'ACTIVE' }).populate('productId', 'name imageUrl sku').lean();
  const reviewAgg = await Review.aggregate([{ $match: { sellerId: s._id } }, { $group: { _id: null, avg: { $avg: '$rating' }, n: { $sum: 1 } } }]);
  return {
    ...s, id: String(s._id), avgRating: reviewAgg[0] ? Math.round(reviewAgg[0].avg * 10) / 10 : 0, reviewCount: reviewAgg[0]?.n || 0,
    ageDays: Math.floor((Date.now() - new Date(s.joinedAt).getTime()) / 86400000),
    listings: listings.map((l) => ({ id: String(l._id), code: l.code, priceVnd: l.priceVnd, stockQuantity: l.stockQuantity, product: { id: String(l.productId._id), name: l.productId.name, sku: l.productId.sku, imageUrl: l.productId.imageUrl } })),
  };
}

export async function listReviews(productId, { rating, verified, sort = 'recent', page = 1, limit = 10, listingId } = {}) {
  const f = listingId ? { listingId } : { productId };
  if (rating) f.rating = Number(rating);
  if (verified === 'true') f.verifiedPurchase = true;
  const sorts = { recent: { reviewDate: -1 }, helpful: { helpfulCount: -1 }, low: { rating: 1 }, high: { rating: -1 } };
  const [items, total] = await Promise.all([
    Review.find(f).sort(sorts[sort] || sorts.recent).skip((page - 1) * limit).limit(limit).populate('sellerId', 'displayName').lean(),
    Review.countDocuments(f),
  ]);
  return { total, items: items.map((r) => ({ id: String(r._id), code: r.code, rating: r.rating, text: r.text, authorAlias: r.authorAlias, reviewDate: r.reviewDate, verifiedPurchase: r.verifiedPurchase, helpfulCount: r.helpfulCount, isSynthetic: r.isSynthetic, sellerName: r.sellerId?.displayName })) };
}
