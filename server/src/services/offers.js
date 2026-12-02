// "Cheapest AND most trustworthy": rank every seller's offer for one product, deterministically.
import { Product, Listing, Review } from '../models/index.js';
import { analyzeListing } from './risk.js';
import { isId } from './catalog.js';

const TRUST_ORDER = { LOW: 0, MEDIUM: 1, INSUFFICIENT_EVIDENCE: 2, HIGH: 3, CRITICAL: 4 };
export const SELECTION_RULE = 'Loại các shop có rủi ro HIGH/CRITICAL; ưu tiên shop rủi ro LOW; trong nhóm đó chọn tổng chi phí (giá + phí ship) thấp nhất. Nếu không có shop LOW, chọn MEDIUM rẻ nhất kèm cảnh báo. Shop "chưa đủ bằng chứng" không được khuyến nghị khi còn lựa chọn khác.';

export async function rankOffers(productRef, { screenshotPriceVnd } = {}) {
  const product = isId(productRef) ? await Product.findById(productRef).lean() : await Product.findOne({ sku: String(productRef) }).lean();
  if (!product) return { error: 'PRODUCT_NOT_FOUND' };
  const listings = await Listing.find({ productId: product._id, status: 'ACTIVE', stockQuantity: { $gt: 0 } }).populate('sellerId', 'displayName code verificationStatus completedOrderCount').lean();
  if (!listings.length) return { error: 'NO_OFFERS', product: { id: String(product._id), name: product.name } };
  const stats = await Review.aggregate([{ $match: { listingId: { $in: listings.map((l) => l._id) } } }, { $group: { _id: '$listingId', avg: { $avg: '$rating' }, n: { $sum: 1 } } }]);
  const st = new Map(stats.map((s) => [String(s._id), { avgRating: Math.round(s.avg * 10) / 10, reviewCount: s.n }]));
  const offers = [];
  for (const l of listings) {
    const risk = await analyzeListing(String(l._id));
    offers.push({
      listingId: String(l._id), code: l.code, seller: { id: String(l.sellerId._id), name: l.sellerId.displayName, code: l.sellerId.code, verificationStatus: l.sellerId.verificationStatus },
      priceVnd: l.priceVnd, shippingFeeVnd: l.shippingFeeVnd, totalVnd: l.priceVnd + l.shippingFeeVnd, stockQuantity: l.stockQuantity, soldCount: l.soldCount || 0,
      avgRating: st.get(String(l._id))?.avgRating || 0, reviewCount: st.get(String(l._id))?.reviewCount || 0,
      risk: { band: risk.band, score: risk.score, topSignals: risk.signals.slice(0, 3).map((s) => s.title), evidenceRefs: risk.evidence.slice(0, 5).map((e) => e.ref) },
      flags: [],
    });
  }
  offers.sort((a, b) => a.totalVnd - b.totalVnd);
  const safe = offers.filter((o) => o.risk.band === 'LOW');
  const ok = offers.filter((o) => o.risk.band === 'MEDIUM');
  const uncertain = offers.filter((o) => o.risk.band === 'INSUFFICIENT_EVIDENCE');
  const pool = safe.length ? safe : ok.length ? ok : uncertain;
  const recommended = pool[0] || null; // already sorted by total price
  const cheapest = offers[0];
  const rated = offers.filter((o) => o.risk.band !== 'CRITICAL');
  const mostTrusted = [...rated].sort((a, b) => TRUST_ORDER[a.risk.band] - TRUST_ORDER[b.risk.band] || a.risk.score - b.risk.score || b.reviewCount - a.reviewCount || a.totalVnd - b.totalVnd)[0] || null;
  cheapest.flags.push('CHEAPEST');
  if (mostTrusted) offers.find((o) => o.listingId === mostTrusted.listingId).flags.push('MOST_TRUSTED');
  if (recommended) offers.find((o) => o.listingId === recommended.listingId).flags.push('RECOMMENDED');
  const notes = [];
  if (!recommended || ['HIGH', 'CRITICAL', 'INSUFFICIENT_EVIDENCE'].includes(recommended.risk.band)) notes.push('Chưa có shop nào đủ tin cậy để khuyến nghị an toàn.');
  else if (recommended.risk.band === 'MEDIUM') notes.push('Shop được khuyến nghị có rủi ro trung bình; hãy xem báo cáo trước khi mua.');
  if (cheapest.listingId !== recommended?.listingId && ['HIGH', 'CRITICAL', 'INSUFFICIENT_EVIDENCE', 'MEDIUM'].includes(cheapest.risk.band)) notes.push(`Shop rẻ nhất (${cheapest.seller.name}) có mức rủi ro ${cheapest.risk.band}, nên không được chọn.`);
  if (recommended && cheapest.listingId !== recommended.listingId) notes.push(`Chọn ${recommended.seller.name} đắt hơn shop rẻ nhất ${(recommended.totalVnd - cheapest.totalVnd).toLocaleString('vi-VN')}đ để đổi lấy độ tin cậy cao hơn.`);
  const cmp = Number.isFinite(screenshotPriceVnd) && screenshotPriceVnd > 0 && recommended ? { screenshotPriceVnd, bestTotalVnd: recommended.totalVnd, differenceVnd: screenshotPriceVnd - recommended.priceVnd, note: 'So sánh giá hàng (chưa gồm phí ship) giữa giá bạn thấy trong ảnh và shop được khuyến nghị tại TrustMart.' } : undefined;
  return {
    product: { id: String(product._id), sku: product.sku, name: product.name, imageUrl: product.imageUrl },
    offers, recommendedListingId: recommended?.listingId || null, cheapestListingId: cheapest.listingId, mostTrustedListingId: mostTrusted?.listingId || null,
    rule: SELECTION_RULE, notes, screenshotComparison: cmp, isDemoData: true,
  };
}
