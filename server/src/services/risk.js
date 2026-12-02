// Deterministic, explainable risk analysis. The LLM only EXPLAINS these results; it never computes the score.
import { Listing, Product, Seller, Review, PriceSnapshot, SellerRiskEvent, RiskReport } from '../models/index.js';
import { norm, detectInjection, mentionsOffPlatform } from '../utils/text.js';
import { isId } from './catalog.js';

export const SCORE_NOTE = 'Chỉ số rủi ro mang tính kinh nghiệm (heuristic risk index), KHÔNG phải xác suất gian lận. "Không thấy tín hiệu đáng ngờ" không có nghĩa người bán chắc chắn an toàn.';
export const BANDS = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL', 'INSUFFICIENT_EVIDENCE'];
const DAY = 86400000;
const median = (a) => { const s = [...a].sort((x, y) => x - y); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const pct = (x) => `${Math.round(x * 1000) / 10}%`;
const vnd = (n) => `${Math.round(n).toLocaleString('vi-VN')}đ`;

function sig(type, severity, points, title, detail, evidence = []) {
  return { id: `${type}`, type, severity, points, title, detail, evidence };
}

export function sellerSignals(seller, events, now = Date.now()) {
  const out = [];
  const ev = (type, ref, note) => ({ type, ref, note });
  const sRef = ev('seller', seller.code, seller.displayName);
  if (seller.verificationStatus === 'UNVERIFIED') out.push(sig('VERIFICATION_MISSING', 'LOW', 10, 'Người bán chưa xác minh', 'Chưa hoàn tất xác minh danh tính — đây là điểm bất định, không phải bằng chứng gian lận.', [sRef]));
  else if (seller.verificationStatus === 'PENDING') out.push(sig('VERIFICATION_PENDING', 'LOW', 5, 'Xác minh người bán đang chờ', 'Hồ sơ xác minh chưa hoàn tất.', [sRef]));
  const ageDays = Math.floor((now - new Date(seller.joinedAt).getTime()) / DAY);
  if (ageDays < 30) out.push(sig('NEW_ACCOUNT', 'MEDIUM', 15, 'Tài khoản rất mới', `Gian hàng mới tham gia ${ageDays} ngày.`, [sRef]));
  else if (ageDays < 90) out.push(sig('YOUNG_ACCOUNT', 'LOW', 8, 'Tài khoản còn mới', `Gian hàng tham gia ${ageDays} ngày.`, [sRef]));
  if (seller.completedOrderCount < 10) out.push(sig('THIN_HISTORY', 'MEDIUM', 12, 'Lịch sử giao dịch rất mỏng', `Chỉ ${seller.completedOrderCount} đơn hoàn tất.`, [sRef]));
  else if (seller.completedOrderCount < 50) out.push(sig('LIMITED_HISTORY', 'LOW', 5, 'Lịch sử giao dịch còn ít', `${seller.completedOrderCount} đơn hoàn tất.`, [sRef]));
  const rate = (type, v, tiers, title) => {
    const t = tiers.find(([th]) => v > th);
    if (t) out.push(sig(type, t[2] || 'MEDIUM', t[1], title, `${title}: ${pct(v)}.`, [sRef]));
  };
  rate('HIGH_CANCEL_RATE', seller.cancelRate, [[0.2, 15, 'HIGH'], [0.1, 10, 'MEDIUM']], 'Tỷ lệ hủy đơn cao');
  rate('HIGH_REFUND_RATE', seller.refundRate, [[0.08, 10, 'MEDIUM']], 'Tỷ lệ hoàn tiền cao');
  rate('HIGH_COMPLAINT_RATE', seller.complaintRate, [[0.1, 18, 'HIGH'], [0.05, 12, 'MEDIUM']], 'Tỷ lệ khiếu nại cao');
  if (seller.responseRate > 0 && seller.responseRate < 0.6) out.push(sig('LOW_RESPONSE_RATE', 'LOW', 4, 'Tỷ lệ phản hồi thấp', `Phản hồi ${pct(seller.responseRate)} tin nhắn.`, [sRef]));
  const off = events.filter((e) => e.eventType === 'OFF_PLATFORM_PAYMENT_REQUEST');
  if (off.length) out.push(sig('OFF_PLATFORM_PAYMENT', 'CRITICAL', 50, 'Yêu cầu thanh toán/giao dịch ngoài nền tảng', 'Có báo cáo người bán yêu cầu chuyển khoản hoặc liên hệ ngoài nền tảng. KHÔNG chuyển tiền ngoài ứng dụng.', off.map((e) => ev('event', e.code, e.description))));
  const other = events.filter((e) => ['HIGH', 'CRITICAL'].includes(e.severity) && e.eventType !== 'OFF_PLATFORM_PAYMENT_REQUEST');
  if (other.length) out.push(sig('MODERATION_EVENTS', 'LOW', 0, 'Có sự kiện rủi ro được ghi nhận', `Hệ thống ghi nhận ${other.length} sự kiện mức cao: ${[...new Set(other.map((e) => e.eventType))].join(', ')} (chỉ để tham khảo, đã tính trong các tín hiệu tương ứng).`, other.map((e) => ev('event', e.code, e.eventType))));
  return out;
}

export function nearDuplicateCluster(reviews) {
  const items = reviews.filter((r) => norm(r.text).split(' ').length >= 8).map((r) => ({ r, set: new Set(norm(r.text).split(' ')) }));
  const clusters = [];
  for (const it of items) {
    let placed = false;
    for (const c of clusters) {
      const inter = [...it.set].filter((w) => c.rep.has(w)).length;
      const jac = inter / (it.set.size + c.rep.size - inter);
      if (jac >= 0.75) { c.members.push(it.r); placed = true; break; }
    }
    if (!placed) clusters.push({ rep: it.set, members: [it.r] });
  }
  return clusters.sort((a, b) => b.members.length - a.members.length)[0]?.members || [];
}

export function maxWindowCount(reviews, windowMs = 72 * 3600 * 1000) {
  const t = reviews.map((r) => new Date(r.reviewDate).getTime()).sort((a, b) => a - b);
  let best = 0, j = 0, bestStart = 0;
  for (let i = 0; i < t.length; i++) { while (t[i] - t[j] > windowMs) j++; if (i - j + 1 > best) { best = i - j + 1; bestStart = j; } }
  return { count: best, start: t[bestStart], end: t[Math.min(t.length - 1, bestStart + best - 1)] };
}

const TITLE_MODEL = /\b[A-Z]{1,3}\d{2,3}(?:S|X|\+)?\b/g;
export function specInconsistency(listing, product) {
  const issues = [];
  for (const [k, claimed] of Object.entries(listing.claimedSpecs || {})) {
    const actual = product.specifications?.[k];
    if (actual == null) continue;
    if (typeof claimed === 'number' && typeof actual === 'number') { if (Math.abs(claimed - actual) / Math.max(actual, 1) > 0.1) issues.push(`${k}: niêm yết ${claimed} ≠ danh mục ${actual}`); }
    else if (JSON.stringify(claimed) !== JSON.stringify(actual)) issues.push(`${k}: niêm yết ${JSON.stringify(claimed)} ≠ danh mục ${JSON.stringify(actual)}`);
  }
  const tokens = (listing.listingTitle || '').match(TITLE_MODEL) || [];
  if (tokens.length && product.model && !tokens.includes(product.model)) issues.push(`mã model trong tiêu đề (${tokens.join(', ')}) ≠ model sản phẩm (${product.model})`);
  return issues;
}

/** Pure listing-level signal builder. */
export function listingSignals({ listing, product, others, snapshots, reviews }) {
  const out = [];
  const ev = (type, ref, note) => ({ type, ref, note });
  const lRef = ev('listing', listing.code, `${vnd(listing.priceVnd)}`);
  if (others.length) {
    const med = median(others.map((o) => o.priceVnd));
    const dev = (med - listing.priceVnd) / med;
    const compEv = others.slice(0, 4).map((o) => ev('listing', o.code, vnd(o.priceVnd)));
    if (dev >= 0.4) out.push(sig('PRICE_ANOMALY', 'HIGH', 40, 'Giá thấp bất thường', `Giá ${vnd(listing.priceVnd)} thấp hơn ${pct(dev)} so với mức trung vị ${vnd(med)} của ${others.length} niêm yết khác cùng sản phẩm.`, [lRef, ...compEv]));
    else if (dev >= 0.25) out.push(sig('PRICE_BELOW_MARKET', 'MEDIUM', 22, 'Giá thấp hơn mặt bằng', `Giá thấp hơn ${pct(dev)} so với trung vị ${vnd(med)} (${others.length} niêm yết so sánh).`, [lRef, ...compEv]));
  }
  const hist = [...snapshots].sort((a, b) => new Date(a.observedAt) - new Date(b.observedAt));
  if (hist.length >= 2) {
    const prior = hist[hist.length - 2].priceVnd;
    if (prior >= listing.priceVnd * 1.6) out.push(sig('SUDDEN_PRICE_DROP', 'MEDIUM', 10, 'Giá giảm đột ngột', `Lịch sử giá: từ ${vnd(prior)} xuống ${vnd(listing.priceVnd)}.`, [lRef]));
  }
  if (reviews.length >= 5) {
    const w = maxWindowCount(reviews);
    const rEv = (rs) => rs.slice(0, 5).map((r) => ev('review', r.code, `${r.rating}★`));
    if (w.count >= 15) out.push(sig('REVIEW_BURST', 'HIGH', 30, 'Cụm đánh giá dồn dập', `${w.count} đánh giá trong vòng 72 giờ trên cùng một niêm yết.`, rEv(reviews)));
    else if (w.count >= 8) out.push(sig('REVIEW_BURST', 'MEDIUM', 15, 'Nhiều đánh giá trong thời gian ngắn', `${w.count} đánh giá trong 72 giờ.`, rEv(reviews)));
    const cl = nearDuplicateCluster(reviews);
    if (cl.length >= 10) out.push(sig('DUPLICATE_REVIEWS', 'HIGH', 30, 'Nhiều đánh giá gần giống nhau', `${cl.length} đánh giá có nội dung gần như trùng lặp.`, rEv(cl)));
    else if (cl.length >= 6) out.push(sig('DUPLICATE_REVIEWS', 'MEDIUM', 12, 'Một số đánh giá lặp lại', `${cl.length} đánh giá có nội dung gần giống nhau.`, rEv(cl)));
  }
  if (reviews.length >= 20) {
    const five = reviews.filter((r) => r.rating === 5).length / reviews.length;
    if (five >= 0.95) out.push(sig('SENTIMENT_IMBALANCE', 'LOW', 8, 'Đánh giá lệch một phía', `${pct(five)} đánh giá là 5 sao trên ${reviews.length} đánh giá.`, [lRef]));
  }
  const issues = specInconsistency(listing, product);
  if (issues.length) out.push(sig('SPEC_MISMATCH', 'MEDIUM', 25, 'Thông số/tiêu đề niêm yết mâu thuẫn', issues.join('; '), [lRef, ev('product', product.sku, product.name)]));
  if (mentionsOffPlatform(`${listing.sellerNote || ''}`)) out.push(sig('OFF_PLATFORM_NOTE', 'CRITICAL', 50, 'Niêm yết kêu gọi giao dịch ngoài nền tảng', 'Mô tả của người bán mời liên hệ/chuyển khoản ngoài nền tảng. KHÔNG làm theo.', [lRef]));
  const inj = reviews.filter((r) => detectInjection(r.text));
  const noteInj = detectInjection(listing.sellerNote || '');
  if (inj.length || noteInj) out.push(sig('SUSPICIOUS_TEXT', 'MEDIUM', 10, 'Văn bản đáng ngờ chứa chỉ dẫn lạ', `Phát hiện ${inj.length} đánh giá${noteInj ? ' và mô tả người bán' : ''} chứa câu lệnh nhằm điều khiển hệ thống/người đọc. Nội dung này bị loại khỏi bằng chứng tích cực.`, [...inj.slice(0, 4).map((r) => ev('review', r.code, 'chứa chỉ dẫn lạ')), ...(noteInj ? [lRef] : [])]));
  return out;
}

function band(score, signals, dims) {
  const critical = signals.some((s) => s.severity === 'CRITICAL');
  if (critical || score >= 85) return 'CRITICAL';
  if (dims.available <= 1 && score < 50) return 'INSUFFICIENT_EVIDENCE';
  if (score >= 50) return 'HIGH';
  if (score >= 25) return 'MEDIUM';
  return 'LOW';
}

function finalize({ targetType, targetId, targetLabel, signals, dims, seller, extraUncertainty = [] }) {
  const merged = new Map();
  for (const s of signals) {
    const cur = merged.get(s.type);
    if (!cur) merged.set(s.type, { ...s, count: 1 });
    else { cur.count += 1; cur.evidence = [...cur.evidence, ...s.evidence].slice(0, 8); if (s.points > cur.points) { cur.points = s.points; cur.detail = s.detail; } }
  }
  const list = [...merged.values()].map((s) => (s.count > 1 ? { ...s, detail: `${s.detail} (xuất hiện ở ${s.count} niêm yết)` } : s)).sort((a, b) => b.points - a.points);
  const score = Math.min(100, list.reduce((sum, s) => sum + s.points, 0));
  const finalBand = band(score, list, dims);
  const uncertainties = [...extraUncertainty];
  if (seller.verificationStatus !== 'VERIFIED') uncertainties.push(`Người bán chưa được xác minh đầy đủ (${seller.verificationStatus}).`);
  if (!dims.history) uncertainties.push('Lịch sử đơn hoàn tất của người bán còn ít (<10).');
  if (!dims.reviews) uncertainties.push('Số lượng đánh giá của người bán còn ít (<5).');
  if (!dims.comparables) uncertainties.push('Không có niêm yết tương đương để so sánh giá.');
  uncertainties.push('Dữ liệu là mô phỏng (Demo data); đánh giá mô phỏng không phải ý kiến khách hàng thật.');
  const nextSteps = [];
  if (list.some((s) => s.type.startsWith('OFF_PLATFORM'))) nextSteps.push('Dừng giao dịch ngoài ứng dụng: không chuyển khoản trước, không liên hệ qua Zalo/Facebook theo yêu cầu người bán.', 'Báo cáo người bán cho quản trị viên.');
  if (list.some((s) => ['PRICE_ANOMALY', 'PRICE_BELOW_MARKET'].includes(s.type))) nextSteps.push('So sánh với các niêm yết cùng sản phẩm; hỏi người bán về nguồn hàng và chính sách đổi trả trước khi mua.');
  if (list.some((s) => ['REVIEW_BURST', 'DUPLICATE_REVIEWS', 'SUSPICIOUS_TEXT'].includes(s.type))) nextSteps.push('Đọc các đánh giá chi tiết và đừng chỉ dựa vào điểm sao; ưu tiên đánh giá có nội dung cụ thể, đa dạng.');
  if (list.some((s) => s.type === 'SPEC_MISMATCH')) nextSteps.push('Đối chiếu thông số trong niêm yết với trang sản phẩm; hỏi người bán để làm rõ trước khi đặt.');
  if (finalBand === 'INSUFFICIENT_EVIDENCE') nextSteps.push('Chưa đủ dữ liệu để kết luận. Cân nhắc chọn người bán có lịch sử rõ ràng hơn hoặc mua số lượng nhỏ, thanh toán trong ứng dụng.');
  nextSteps.push('Chỉ thanh toán trong ứng dụng và kiểm tra hàng khi nhận.');
  const evidence = [...new Map(list.flatMap((s) => s.evidence).map((e) => [`${e.type}:${e.ref}`, e])).values()];
  const positives = [];
  if (seller.verificationStatus === 'VERIFIED') positives.push('Người bán đã được xác minh (mô phỏng).');
  if (seller.completedOrderCount >= 500) positives.push(`${seller.completedOrderCount.toLocaleString('vi-VN')} đơn hoàn tất.`);
  if (seller.cancelRate <= 0.03 && seller.refundRate <= 0.03 && seller.complaintRate <= 0.02 && seller.completedOrderCount >= 50) positives.push('Tỷ lệ hủy/hoàn/khiếu nại thấp.');
  return {
    targetType, targetId: String(targetId), targetLabel, band: finalBand, score, scoreNote: SCORE_NOTE, signals: list, positives, evidence, uncertainties, nextSteps,
    dataQuality: dims, sellerCode: seller.code, isSynthetic: true, generatedAt: new Date().toISOString(),
  };
}

async function dimsFor(seller, comparables) {
  const reviewCount = await Review.countDocuments({ sellerId: seller._id });
  return { history: seller.completedOrderCount >= 10, reviews: reviewCount >= 5, comparables: comparables > 0, reviewCount };
}
function dimsAvailable(d) { return { ...d, available: [d.history, d.reviews, d.comparables].filter(Boolean).length }; }

export async function analyzeListing(listingId) {
  if (!isId(listingId)) return null;
  const listing = await Listing.findById(listingId).lean();
  if (!listing) return null;
  const [seller, product] = await Promise.all([Seller.findById(listing.sellerId).lean(), Product.findById(listing.productId).lean()]);
  const [events, others, snapshots, reviews] = await Promise.all([
    SellerRiskEvent.find({ sellerId: seller._id }).lean(),
    Listing.find({ productId: listing.productId, status: 'ACTIVE', sellerId: { $ne: seller._id } }).lean(),
    PriceSnapshot.find({ listingId: listing._id }).lean(),
    Review.find({ listingId: listing._id }).lean(),
  ]);
  const signals = [...sellerSignals(seller, events), ...listingSignals({ listing, product, others, snapshots, reviews })];
  const dims = dimsAvailable(await dimsFor(seller, others.length));
  return finalize({ targetType: 'LISTING', targetId: listing._id, targetLabel: `${product.name} — ${seller.displayName} (${listing.code})`, signals, dims, seller,
    extraUncertainty: reviews.length < 3 ? [`Niêm yết này chỉ có ${reviews.length} đánh giá riêng.`] : [] });
}

export async function analyzeSeller(sellerId) {
  if (!isId(sellerId)) return null;
  const seller = await Seller.findById(sellerId).lean();
  if (!seller) return null;
  const listings = await Listing.find({ sellerId: seller._id, status: 'ACTIVE' }).lean();
  const productIds = [...new Set(listings.map((l) => String(l.productId)))];
  const [events, products, allOthers, snaps, reviews] = await Promise.all([
    SellerRiskEvent.find({ sellerId: seller._id }).lean(),
    Product.find({ _id: { $in: productIds } }).lean(),
    Listing.find({ productId: { $in: productIds }, status: 'ACTIVE', sellerId: { $ne: seller._id } }).lean(),
    PriceSnapshot.find({ listingId: { $in: listings.map((l) => l._id) } }).lean(),
    Review.find({ sellerId: seller._id }).lean(),
  ]);
  const pMap = new Map(products.map((p) => [String(p._id), p]));
  const signals = [...sellerSignals(seller, events)];
  let comps = 0;
  for (const l of listings) {
    const others = allOthers.filter((o) => String(o.productId) === String(l.productId));
    comps += others.length ? 1 : 0;
    signals.push(...listingSignals({ listing: l, product: pMap.get(String(l.productId)),
      others, snapshots: snaps.filter((s) => String(s.listingId) === String(l._id)), reviews: reviews.filter((r) => String(r.listingId) === String(l._id)) }));
  }
  const dims = dimsAvailable({ history: seller.completedOrderCount >= 10, reviews: reviews.length >= 5, comparables: comps > 0, reviewCount: reviews.length });
  return finalize({ targetType: 'SELLER', targetId: seller._id, targetLabel: `${seller.displayName} (${seller.code})`, signals, dims, seller,
    extraUncertainty: [`Đã phân tích ${listings.length} niêm yết đang bán của gian hàng.`] });
}

export async function persistReport(report, userId) {
  const doc = await RiskReport.create({
    userId: userId || undefined, targetType: report.targetType, targetId: report.targetId, targetLabel: report.targetLabel, band: report.band, score: report.score,
    scoreNote: report.scoreNote, signals: report.signals, evidence: report.evidence, uncertainties: report.uncertainties, nextSteps: report.nextSteps,
  });
  return { ...report, id: String(doc._id) };
}

/** Compact version for LLM consumption: evidence IDs kept, untrusted text excluded. */
export function compactReport(r) {
  return {
    report_id: r.id, target: r.targetLabel, band: r.band, risk_index_0_100: r.score, note: r.scoreNote,
    signals: r.signals.map((s) => ({ type: s.type, severity: s.severity, points: s.points, title: s.title, detail: s.detail, evidence_ids: s.evidence.map((e) => e.ref).slice(0, 6) })),
    positives: r.positives, uncertainties: r.uncertainties, next_steps: r.nextSteps,
    evidence_ids: r.evidence.map((e) => e.ref).slice(0, 20),
  };
}
