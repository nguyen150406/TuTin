// Seller Copilot chat: one agent (SELLER_AGENT) with seller-scoped analytics tools.
// If the LLM is unavailable (no key, quota, timeout, upstream error), the same tools run deterministically
// and a templated answer is composed from their output, clearly labelled as "automatic analysis mode".
import crypto from 'node:crypto';
import { config } from '../config.js';
import { logger } from '../utils/logger.js';
import { stripDiacritics } from '../utils/text.js';
import { AiConversation, AiMessage } from '../models/index.js';
import { getProvider, AiError } from './provider.js';
import { runAgent } from './runner.js';
import { executeTool } from './tools.js';
import { SELLER_AGENT } from './agents.js';

const vnd = (n) => (n == null ? '—' : `${Math.round(n).toLocaleString('vi-VN')}đ`);
const dm = (iso) => (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : iso || '—');
const dec = (x) => (x == null ? '—' : Number(x).toLocaleString('vi-VN', { maximumFractionDigits: 1 }));
const pct = (x) => (x == null ? '—' : `${x > 0 ? '+' : ''}${x}%`);
const NUM = { mot: 1, hai: 2, ba: 3, bon: 4, nam: 5, sau: 6 };

/** "trong 1 tháng" -> 30, "2 tuần" -> 14, "45 ngày" -> 45, "1 quý" -> 90. */
export function parseHorizon(text) {
  const t = stripDiacritics(text).toLowerCase();
  const m = t.match(/(\d+|mot|hai|ba|bon|nam|sau)\s*(ngay|tuan|thang|quy)/);
  if (!m) return /quy/.test(t) ? 90 : /tuan/.test(t) ? 7 : 30;
  const n = Number(m[1]) || NUM[m[1]] || 1;
  return Math.min(180, Math.max(1, n * { ngay: 1, tuan: 7, thang: 30, quy: 90 }[m[2]]));
}

export function sellerIntent(text) {
  const t = stripDiacritics(text).toLowerCase();
  if (/ton (nhieu|dong|lau)|ban cham|xa hang|xa kho|hang e|khong ban duoc/.test(t)) return 'overstock';
  if (/het hang|ton kho|nhap (them|hang|bao nhieu|ve)|sap het|bo sung|du hang|du ban|restock|can nhap|kho hang|so luong nhap/.test(t)) return 'restock';
  if (/danh gia|nhan xet|review|khach .{0,12}(che|phan nan|khen|noi gi)|bi che|che gi|che nhieu|phan hoi khach|tra loi danh gia|\d\s*sao/.test(t)) return 'reviews';
  if (/don hang|can giao|huy don|ti le huy|hoan tien|hoan hang|van chuyen|cho thanh toan|don cho/.test(t)) return 'orders';
  if (/gia ban|doi thu|canh tranh|giam gia|dinh gia|gia co (re|cao|hop ly)/.test(t)) return 'price';
  if (/doanh thu|doanh so|kinh doanh|ban chay|loi nhuan|ban duoc|tang truong|thu nhap/.test(t)) return 'revenue';
  return 'briefing';
}

const STATUS_ICON = { OUT_OF_STOCK: '⛔', CRITICAL: '🔴', LOW: '🟠', OK: '🟢', OVERSTOCK: '🔵', NO_DEMAND: '⚪', PAUSED: '⏸' };

function restockAnswer(fc, horizon) {
  const s = fc.summary;
  if (!fc.items.length) return `**Kết luận nhanh:** Không có sản phẩm nào hết hàng hoặc cần nhập thêm để bán tiếp ${horizon} ngày tới. Tồn kho hiện tại đủ dùng.`;
  const rows = fc.items.map((x) => `| ${STATUS_ICON[x.status] || ''} ${x.name} (${x.listing_code}) | ${x.stock} | ${dec(x.forecast_units_per_day)}${x.trend_pct != null ? ` (${pct(x.trend_pct)})` : ''} | ${dec(x.days_of_cover)} | ${x.stock === 0 ? 'đã hết' : dm(x.stockout_date)} | **${x.recommended_qty}**${x.recommended_qty !== x.reorder_qty_by_demand ? ` (nhu cầu ${x.reorder_qty_by_demand})` : ''} | ${vnd(x.restock_cost_vnd)} |`);
  const cautions = fc.items.filter((x) => x.cautions?.length).map((x) => `- **${x.name} (${x.listing_code})**: ${x.cautions.join(' ')}${x.recommended_qty !== x.reorder_qty_by_demand ? ` → đề xuất chỉ nhập ${x.recommended_qty} thay vì ${x.reorder_qty_by_demand}.` : ''}`);
  const urgent = fc.items.filter((x) => ['OUT_OF_STOCK', 'CRITICAL'].includes(x.status));
  const todo = [
    urgent.length ? `Đặt hàng **ngay hôm nay** cho ${urgent.length} sản phẩm hết/sắp hết: ${urgent.map((x) => x.listing_code).join(', ')}.` : null,
    ...fc.items.filter((x) => x.status === 'LOW' && x.reorder_by).slice(0, 4).map((x) => `${x.listing_code}: đặt hàng trước **${dm(x.reorder_by)}** (thời gian về hàng ${x.lead_time_days} ngày).`),
    fc.items.some((x) => x.cautions?.length) ? 'Kiểm tra lại chất lượng / nhà cung cấp của sản phẩm có cảnh báo trước khi nhập số lượng lớn.' : null,
    'Cập nhật tồn kho trong tab **Sản phẩm** ngay khi hàng về để dự báo luôn chính xác.',
  ].filter(Boolean);
  return [
    `**Kết luận nhanh:** ${s.outOfStock} sản phẩm đã hết hàng, ${s.critical} sản phẩm sẽ hết trước khi kịp nhập về, ${s.low} sản phẩm cần nhập thêm để đủ bán **${horizon} ngày** tới. Tổng đề xuất nhập **${s.totalRecommendedUnits} sản phẩm**, vốn ước tính **${vnd(s.totalRestockCostVnd)}** (doanh thu tiềm năng ${vnd(s.totalRestockRevenueVnd)}).`,
    '', '**Chi tiết (sắp theo mức khẩn cấp)**', '',
    '| Sản phẩm | Tồn | Bán/ngày (xu hướng 30 ngày) | Còn đủ ~ngày | Hết dự kiến | Nên nhập | Vốn ước tính |', '|---|---:|---:|---:|---|---:|---:|', ...rows,
    ...(cautions.length ? ['', '**Lưu ý**', ...cautions] : []),
    '', '**Việc nên làm tiếp**', ...todo.map((x, i) => `${i + 1}. ${x}`),
    '', `_Cách tính: ${fc.method}_`,
  ].join('\n');
}

function overstockAnswer(fc) {
  if (!fc.items.length) return '**Kết luận nhanh:** Không có sản phẩm nào tồn kho quá nhiều hoặc bán chậm bất thường.';
  return [
    `**Kết luận nhanh:** ${fc.items.length} sản phẩm đang tồn nhiều hoặc bán chậm, giữ khoảng **${vnd(fc.summary.overstockValueVnd)}** vốn (theo giá vốn).`, '',
    '| Sản phẩm | Tồn | Bán 30 ngày | Xu hướng | Còn đủ ~ngày |', '|---|---:|---:|---:|---:|',
    ...fc.items.map((x) => `| ${STATUS_ICON[x.status]} ${x.name} (${x.listing_code}) | ${x.stock} | ${x.sold_last_30d} | ${pct(x.trend_pct)} | ${x.days_of_cover == null ? 'không bán' : dec(x.days_of_cover)} |`),
    '', '**Việc nên làm tiếp**', '1. Tạm ngừng nhập thêm các sản phẩm trên.', '2. Chạy khuyến mãi / combo với sản phẩm bán chạy để giải phóng tồn kho.', '3. Xem lại giá so với các shop khác trước khi giảm giá.',
  ].join('\n');
}

function revenueAnswer(ov, perf) {
  const c = ov.current;
  return [
    `**Kết luận nhanh:** ${ov.period_days} ngày qua shop đạt **${vnd(c.revenueVnd)}** doanh thu (${pct(ov.change_pct.revenuePct)} so với kỳ trước), **${c.orders} đơn**, ${c.units} sản phẩm, giá trị đơn trung bình ${vnd(c.avgOrderValueVnd)}.`, '',
    '**Sản phẩm dẫn đầu doanh thu**', '', '| Sản phẩm | Đã bán | Tăng trưởng | Doanh thu | Lãi gộp ước tính |', '|---|---:|---:|---:|---:|',
    ...perf.items.slice(0, 6).map((x) => `| ${x.name} (${x.listing_code}) | ${x.units} | ${pct(x.growth_pct)} | ${vnd(x.revenue_vnd)} | ${vnd(x.gross_profit_vnd)} |`), '',
    `**Vận hành:** ${ov.pending_to_ship} đơn đang chờ giao, ${ov.pending_payment} đơn chờ thanh toán, tỷ lệ hủy ${Math.round(c.cancelRate * 100)}%. Điểm đánh giá trung bình ${ov.reviews.avg}★ (${ov.reviews.total} đánh giá).`,
  ].join('\n');
}

function reviewsAnswer(rv) {
  const d = rv.distribution;
  return [
    `**Kết luận nhanh:** ${typeof rv.scope === 'string' ? 'Toàn shop' : `${rv.scope.name} (${rv.scope.code})`} có **${rv.total} đánh giá**, trung bình **${rv.avg}★** (5★: ${d[5]} · 4★: ${d[4]} · 3★: ${d[3]} · 2★: ${d[2]} · 1★: ${d[1]}). Còn **${rv.unansweredNegative}** đánh giá 1–2★ chưa phản hồi.`, '',
    rv.negativeThemes.length ? `**Khách chê nhiều nhất:** ${rv.negativeThemes.slice(0, 4).map((t) => `${t.theme} (${t.count})`).join('; ')}.` : '**Khách chê:** chưa thấy chủ đề lặp lại.',
    rv.positiveThemes.length ? `**Khách khen:** ${rv.positiveThemes.slice(0, 4).map((t) => `${t.theme} (${t.count})`).join('; ')}.` : '',
    ...(rv.lowestRatedListings?.length ? ['', '**Sản phẩm bị đánh giá thấp nhất**', ...rv.lowestRatedListings.slice(0, 3).map((x) => `- ${x.name} (${x.code}): ${x.avg}★, ${Math.round(x.negativeShare * 100)}% đánh giá 1–2★`)] : []),
    '', '**Việc nên làm tiếp**', '1. Phản hồi các đánh giá 1–2★ trong 24h (tab **Đánh giá**), xin lỗi và hướng dẫn đổi trả theo chính sách 7 ngày.', '2. Kiểm tra lô hàng / nhà cung cấp của sản phẩm bị chê về lỗi kỹ thuật trước khi nhập thêm.',
  ].filter((x) => x !== '').join('\n');
}

function ordersAnswer(o) {
  const b = o.byStatus;
  return [
    `**Kết luận nhanh:** ${o.days} ngày qua có **${o.totalOrders} đơn**. Cần xử lý ngay: **${o.needsAction.toShip} đơn chờ giao**${o.needsAction.paidOver3DaysNotCompleted ? ` (trong đó ${o.needsAction.paidOver3DaysNotCompleted} đơn đã quá 3 ngày)` : ''}, ${o.needsAction.waitingPayment} đơn chờ thanh toán.`, '',
    `**Theo trạng thái:** Hoàn tất ${b.COMPLETED || 0} · Chờ giao ${b.PAID || 0} · Chờ thanh toán ${b.PENDING_PAYMENT || 0} · Đã hủy ${b.CANCELLED || 0} · Hoàn tiền ${b.REFUNDED || 0}. Tỷ lệ hủy ${Math.round(o.cancelRate * 100)}%, hoàn tiền ${Math.round(o.refundRate * 100)}%.`,
    ...(o.problemProducts.filter((x) => x.refundRate + x.cancelRate >= 0.06).length ? ['', '**Sản phẩm có tỷ lệ hủy/hoàn cao**', ...o.problemProducts.filter((x) => x.refundRate + x.cancelRate >= 0.06).map((x) => `- ${x.name}: hoàn ${Math.round(x.refundRate * 100)}%, hủy ${Math.round(x.cancelRate * 100)}% (${x.units} sản phẩm bán ra)`)] : []),
  ].join('\n');
}

function priceAnswer(p) {
  const rows = p.items.filter((x) => x.competitors > 0);
  return [
    `**Kết luận nhanh:** ${rows.filter((x) => x.vs_median_pct > 3).length}/${rows.length} sản phẩm đang đắt hơn trung vị thị trường hơn 3%.`, '',
    '| Sản phẩm | Giá shop | Thấp nhất | Trung vị | Chênh so với trung vị |', '|---|---:|---:|---:|---:|',
    ...rows.map((x) => `| ${x.name} (${x.listing_code}) | ${vnd(x.my_price_vnd)} | ${vnd(x.min_vnd)} | ${vnd(x.median_vnd)} | ${pct(x.vs_median_pct)} |`),
  ].join('\n');
}

/** LLM-free answer built only from tool output. */
export async function sellerFallback(message, ctx) {
  const intent = sellerIntent(message);
  const run = async (name, args) => { const r = await executeTool(name, args, ctx, SELLER_AGENT.tools); ctx.trace.push({ tool: name, ok: r.ok, ms: r.ms }); if (!r.ok) throw new AiError('TOOL_FAILED', r.error.message, { httpStatus: 400 }); return r.result; };
  const horizon = parseHorizon(message);
  switch (intent) {
    case 'restock': return { intent, text: restockAnswer(await run('seller_forecast_inventory', { horizon_days: horizon, scope: 'at_risk' }), horizon) };
    case 'overstock': return { intent, text: overstockAnswer(await run('seller_forecast_inventory', { horizon_days: horizon, scope: 'overstock' })) };
    case 'revenue': { const days = /tuan/.test(stripDiacritics(message).toLowerCase()) ? 7 : horizon; return { intent, text: revenueAnswer(await run('seller_shop_overview', { days }), await run('seller_product_performance', { days, sort: 'revenue', limit: 8 })) }; }
    case 'reviews': return { intent, text: reviewsAnswer(await run('seller_review_insights', { max_rating: /xau|che|1 sao|2 sao|tieu cuc|phan nan/.test(stripDiacritics(message).toLowerCase()) ? 2 : undefined, limit: 6 })) };
    case 'orders': return { intent, text: ordersAnswer(await run('seller_order_overview', { days: horizon })) };
    case 'price': return { intent, text: priceAnswer(await run('seller_price_check', {})) };
    default: {
      const ov = await run('seller_shop_overview', { days: 30 });
      const fc = await run('seller_forecast_inventory', { horizon_days: 30, scope: 'at_risk' });
      const od = await run('seller_order_overview', { days: 7 });
      return { intent, text: [
        `**Tóm tắt hôm nay:** doanh thu 30 ngày ${vnd(ov.current.revenueVnd)} (${pct(ov.change_pct.revenuePct)}), ${od.needsAction.toShip} đơn chờ giao, ${fc.summary.outOfStock + fc.summary.critical} sản phẩm hết/sắp hết hàng, ${ov.reviews.unansweredNegative} đánh giá xấu chưa phản hồi.`, '',
        '**Ưu tiên**',
        `1. Giao ${od.needsAction.toShip} đơn đang chờ${od.needsAction.paidOver3DaysNotCompleted ? ` (${od.needsAction.paidOver3DaysNotCompleted} đơn quá 3 ngày)` : ''}.`,
        `2. Nhập hàng: ${fc.items.filter((x) => ['OUT_OF_STOCK', 'CRITICAL'].includes(x.status)).map((x) => `${x.name} (${x.listing_code}) nên nhập ${x.recommended_qty}`).join('; ') || 'chưa có sản phẩm khẩn cấp'}.`,
        `3. Phản hồi ${ov.reviews.unansweredNegative} đánh giá 1–2★ trong tab Đánh giá.`, '',
        'Bạn có thể hỏi chi tiết: “Sản phẩm nào sắp hết hàng và cần nhập bao nhiêu để bán 1 tháng?”, “Khách đang chê gì?”, “Doanh thu tháng này thế nào?”.',
      ].join('\n') };
    }
  }
}

const FALLBACK_CODES = new Set(['AI_NOT_CONFIGURED', 'QUOTA_EXCEEDED', 'AI_TIMEOUT', 'UPSTREAM_ERROR', 'AI_AUTH_ERROR', 'AI_MODEL_NOT_FOUND', 'AI_BILLING_REQUIRED', 'AI_REGION_UNSUPPORTED', 'MALFORMED_OUTPUT', 'AI_INTERNAL_ERROR']);

function toContents(msgs) {
  const out = [];
  for (const m of msgs) {
    const role = m.role === 'assistant' ? 'model' : 'user';
    const text = (m.content || '').slice(0, m.role === 'assistant' ? 900 : 500);
    if (!text) continue;
    if (out.length && out[out.length - 1].role === role) out[out.length - 1].parts[0].text += `\n${text}`;
    else out.push({ role, parts: [{ text }] });
  }
  while (out.length && out[0].role !== 'user') out.shift();
  return out;
}

export async function runSellerChat({ message, user, conversationId, provider = getProvider() }) {
  const requestId = crypto.randomUUID();
  let conv = conversationId ? await AiConversation.findOne({ _id: conversationId, userId: user._id, channel: 'seller' }) : null;
  if (!conv) conv = await AiConversation.create({ userId: user._id, title: message.slice(0, 60), channel: 'seller' });
  const prior = await AiMessage.find({ conversationId: conv._id, error: { $exists: false } }).sort({ createdAt: 1 }).lean();
  await AiMessage.create({ conversationId: conv._id, role: 'user', content: message });
  const ctx = { userId: user._id, role: user.role, sellerId: user.sellerId, requestId, conversationId: conv._id, cards: [], trace: [], userMessage: message };
  const today = new Date().toLocaleDateString('vi-VN');
  let text; let mode = 'ai'; let fallbackReason; let intent;
  if (provider.configured !== false) {
    try {
      const r = await runAgent({ agentKey: 'seller', userText: `${message}\n[Hôm nay: ${today}]`, history: toContents(prior.slice(-config.ai.turnsToKeep * 2)), ctx, provider });
      text = r.text;
    } catch (e) {
      if (!(e instanceof AiError) || !FALLBACK_CODES.has(e.code)) throw e;
      fallbackReason = e.code; logger.warn('Seller agent falling back to rule-based analysis', { code: e.code });
    }
  } else fallbackReason = 'AI_NOT_CONFIGURED';
  if (text == null) {
    ctx.cards = []; ctx.trace = []; ctx.traceLabels = [];
    const fb = await sellerFallback(message, ctx);
    text = fb.text; intent = fb.intent; mode = 'rules';
  }
  const steps = [...(ctx.traceLabels || []).map((label) => ({ label, ok: true })), ...ctx.trace.filter((t) => !t.ok).map((t) => ({ label: `Một bước phân tích bị lỗi (${t.errorCode || t.tool})`, ok: false }))];
  const cards = ctx.cards.slice(0, 4);
  const saved = await AiMessage.create({ conversationId: conv._id, role: 'assistant', content: text, agents: ['seller'], intent, cards, trace: steps, mode });
  await AiConversation.updateOne({ _id: conv._id }, { $set: { updatedAt: new Date() } });
  return { requestId, conversationId: String(conv._id), message: { id: String(saved._id), role: 'assistant', content: text, cards, steps, mode, fallbackReason } };
}
