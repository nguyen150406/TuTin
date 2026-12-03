// Deterministic money math. All AI-visible totals come from here, never from the LLM.
import { Listing, User } from '../models/index.js';
import { searchProducts, isId } from './catalog.js';

export function computeTotals(lines) {
  const subtotalVnd = lines.reduce((s, l) => s + l.priceVnd * l.quantity, 0);
  const shipBySeller = new Map();
  for (const l of lines) shipBySeller.set(l.sellerId, Math.max(shipBySeller.get(l.sellerId) || 0, l.shippingFeeVnd));
  const shippingTotalVnd = [...shipBySeller.values()].reduce((a, b) => a + b, 0);
  return { subtotalVnd, shippingTotalVnd, totalVnd: subtotalVnd + shippingTotalVnd, shippingBySeller: Object.fromEntries(shipBySeller) };
}

/** items: [{listingId, quantity}] -> priced lines + issues, based on live DB state. */
export async function priceItems(items) {
  const ids = items.map((i) => i.listingId).filter(isId);
  const docs = await Listing.find({ _id: { $in: ids } }).populate('productId', 'name sku imageUrl optionGroups').populate('sellerId', 'displayName verificationStatus code').lean();
  const map = new Map(docs.map((d) => [String(d._id), d]));
  const lines = [];
  const issues = [];
  for (const it of items) {
    const d = map.get(String(it.listingId));
    if (!d) { issues.push({ code: 'LISTING_NOT_FOUND', listingId: String(it.listingId), message: 'Niêm yết không tồn tại.' }); continue; }
    const qty = Number(it.quantity);
    if (!Number.isInteger(qty) || qty < 1) { issues.push({ code: 'INVALID_QUANTITY', listingId: String(d._id), message: 'Số lượng không hợp lệ.' }); continue; }
    if (d.status !== 'ACTIVE') issues.push({ code: 'LISTING_UNAVAILABLE', listingId: String(d._id), listingCode: d.code, message: `Niêm yết ${d.code} hiện không bán.` });
    else if (d.stockQuantity < qty) issues.push({ code: 'INSUFFICIENT_STOCK', listingId: String(d._id), listingCode: d.code, available: d.stockQuantity, requested: qty, message: `Chỉ còn ${d.stockQuantity} sản phẩm cho ${d.code}.` });
    lines.push({
      itemId: it.itemId ? String(it.itemId) : undefined, listingId: String(d._id), listingCode: d.code, productId: String(d.productId?._id), name: d.productId?.name || d.listingTitle,
      sku: d.productId?.sku, imageUrl: d.productId?.imageUrl, sellerId: String(d.sellerId?._id), sellerName: d.sellerId?.displayName, sellerCode: d.sellerId?.code,
      sellerVerification: d.sellerId?.verificationStatus, priceVnd: d.priceVnd, shippingFeeVnd: d.shippingFeeVnd, quantity: qty, stockQuantity: d.stockQuantity, lineTotalVnd: d.priceVnd * qty,
      variant: (it.variant || []).map(({ name, value }) => ({ name, value })), optionGroups: d.productId?.optionGroups?.length ? d.productId.optionGroups.map(({ name, values }) => ({ name, values })) : undefined,
    });
  }
  return { lines, issues, ...computeTotals(lines) };
}

export async function getUserBudget(userId) {
  const u = await User.findById(userId).lean();
  return { monthlyVnd: u?.budget?.monthlyVnd || 0, notes: u?.budget?.notes || '' };
}

const qualityScore = (c) => c.avgRating * 20 + Math.min(10, Math.log10(1 + c.reviewCount) * 5) + (c.verified ? 8 : 0);

/**
 * Find combinations that satisfy every need within a budget.
 * needs: [{ query, category?, maxPrice? }]. Returns up to 3 in-budget options and (if none) the cheapest over-budget one.
 */
export async function compareBudgetOptions({ budgetVnd, needs, preferVerified = true }) {
  if (!Number.isFinite(budgetVnd) || budgetVnd <= 0) return { error: 'INVALID_BUDGET' };
  const perNeed = [];
  for (const need of needs.slice(0, 3)) {
    const res = await searchProducts({ q: need.query, category: need.category, maxPrice: need.maxPrice, sort: 'rating', limit: 6 });
    const candidates = [];
    for (const p of res.items) {
      const ls = await Listing.find({ productId: p.id, status: 'ACTIVE', stockQuantity: { $gt: 0 } }).populate('sellerId', 'displayName verificationStatus code').lean();
      if (!ls.length) continue;
      const preferred = preferVerified ? ls.filter((l) => l.sellerId?.verificationStatus === 'VERIFIED') : [];
      const pool = preferred.length ? preferred : ls;
      const l = pool.reduce((a, b) => (b.priceVnd < a.priceVnd ? b : a));
      candidates.push({ need: need.query, productId: p.id, name: p.name, listingId: String(l._id), listingCode: l.code, sellerId: String(l.sellerId._id), sellerName: l.sellerId.displayName, verified: l.sellerId.verificationStatus === 'VERIFIED', priceVnd: l.priceVnd, shippingFeeVnd: l.shippingFeeVnd, avgRating: p.avgRating, reviewCount: p.reviewCount });
    }
    perNeed.push({ need: need.query, candidates });
  }
  const missing = perNeed.filter((n) => !n.candidates.length).map((n) => n.need);
  if (missing.length) return { budgetVnd, options: [], overBudgetOption: null, unmetNeeds: missing };
  const combos = perNeed.reduce((acc, n) => acc.flatMap((a) => n.candidates.map((c) => [...a, c])), [[]]);
  const scored = combos.map((combo) => {
    const lines = combo.map((c) => ({ priceVnd: c.priceVnd, quantity: 1, sellerId: c.sellerId, shippingFeeVnd: c.shippingFeeVnd }));
    const totals = computeTotals(lines);
    return { items: combo, ...totals, quality: combo.reduce((s, c) => s + qualityScore(c), 0) / combo.length };
  });
  const within = scored.filter((o) => o.totalVnd <= budgetVnd).sort((a, b) => b.quality - a.quality || a.totalVnd - b.totalVnd);
  const over = scored.filter((o) => o.totalVnd > budgetVnd).sort((a, b) => a.totalVnd - b.totalVnd)[0];
  const fmt = (o) => ({ items: o.items.map(({ need, name, listingId, listingCode, sellerName, verified, priceVnd, shippingFeeVnd, avgRating, reviewCount, productId }) => ({ need, productId, name, listingId, listingCode, sellerName, sellerVerified: verified, priceVnd, shippingFeeVnd, avgRating, reviewCount })),
    subtotalVnd: o.subtotalVnd, shippingTotalVnd: o.shippingTotalVnd, totalVnd: o.totalVnd, remainingBudgetVnd: budgetVnd - o.totalVnd });
  return { budgetVnd, options: within.slice(0, 3).map(fmt), overBudgetOption: !within.length && over ? { ...fmt(over), overByVnd: over.totalVnd - budgetVnd } : null, unmetNeeds: [] };
}
