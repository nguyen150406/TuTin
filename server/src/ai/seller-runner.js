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
const pct = (x) => (x == null ? '—' : `${x > 0 ? '+' : ''}${dec(x)}%`);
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
  if (/doi soat|quyet toan|tra thieu|tra du|thieu tien|phi san|san (tru|thu|tinh)|tien ve|bi tru|payout|settlement|shopgo|muanhanh/.test(t)) return 'reconcile';
  if (/(tai sao|vi sao|li do|ly do|nguyen nhan|sao).{0,40}(doanh (thu|so)|ban).{0,20}(giam|tut|di xuong|tang|it)|(doanh (thu|so)).{0,20}(giam|tut|sut)|(tang|mo rong|day|cai thien|nang).{0,10}doanh (thu|so)|ban (them|nhieu hon|duoc nhieu)/.test(t)) return 'diagnosis';
  if (/ton (nhieu|dong|lau)|ban cham|xa hang|xa kho|hang e|khong ban duoc/.test(t)) return 'overstock';
  if (/het hang|ton kho|nhap (them|hang|bao nhieu|ve)|sap het|bo sung|du hang|du ban|restock|can nhap|kho hang|so luong nhap/.test(t)) return 'restock';
  if (/danh gia|nhan xet|review|khach .{0,12}(che|phan nan|khen|noi gi)|bi che|che gi|che nhieu|phan hoi khach|tra loi danh gia|\d\s*sao/.test(t)) return 'reviews';
  if (/don hang|can giao|huy don|ti le huy|hoan tien|hoan hang|van chuyen|cho thanh toan|don cho/.test(t)) return 'orders';
  if (/gia ban|doi thu|canh tranh|giam gia|dinh gia|gia co (re|cao|hop ly)/.test(t)) return 'price';
  if (/doanh thu|doanh so|kinh doanh|ban chay|loi nhuan|ban duoc|tang truong|thu nhap/.test(t)) return 'revenue';
  return 'briefing';
}

const STATUS_ICON = { OUT_OF_STOCK: '🔴', CRITICAL: '🔴', LOW: '🟠', OK: '🟢', OVERSTOCK: '🔵', NO_DEMAND: '⚪', PAUSED: '⏸' };
const numbered = (xs) => xs.filter(Boolean).slice(0, 3).map((x, i) => `${i + 1}. ${x}`);

function restockAnswer(fc, horizon) {
  const s = fc.summary;
  if (!fc.items.length) return `**🟢 Tồn kho đủ bán ${horizon} ngày tới, chưa cần nhập thêm.**`;
  const urgent = fc.items.filter((x) => ['OUT_OF_STOCK', 'CRITICAL'].includes(x.status));
  const rows = fc.items.map((x) => `| ${STATUS_ICON[x.status] || ''} ${x.name} | ${x.listing_code} | ${x.stock === 0 ? 'Hết rồi' : `~${dec(x.days_of_cover)} ngày`} | **${x.recommended_qty}** | ${vnd(x.restock_cost_vnd)} |`);
  const cautions = fc.items.filter((x) => x.cautions?.length).map((x) => `- **${x.name}**: ${x.cautions.join(' ')}${x.recommended_qty !== x.reorder_qty_by_demand ? ` → chỉ nhập ${x.recommended_qty} thay vì ${x.reorder_qty_by_demand}.` : ''}`);
  const todo = numbered([
    urgent.length ? `Đặt hàng **hôm nay** cho ${urgent.length} sản phẩm 🔴 hết/sắp hết.` : null,
    ...fc.items.filter((x) => x.status === 'LOW' && x.reorder_by).slice(0, 2).map((x) => `Đặt ${x.name} trước **${dm(x.reorder_by)}** (hàng về sau ${x.lead_time_days} ngày).`),
    cautions.length ? 'Kiểm tra chất lượng sản phẩm có lưu ý trước khi nhập nhiều.' : null,
    'Cập nhật tồn kho trong tab **Sản phẩm** khi hàng về.',
  ]);
  return [
    `**${urgent.length ? '🔴' : '🟠'} ${urgent.length} sản phẩm cần nhập ngay, ${s.low} sản phẩm cần nhập thêm để đủ bán ${horizon} ngày.**`,
    `Tổng nên nhập **${s.totalRecommendedUnits} sản phẩm**, vốn khoảng **${vnd(s.totalRestockCostVnd)}**.`,
    '', '### Cần nhập hàng', '',
    '| Sản phẩm | Mã | Còn đủ | Nên nhập | Vốn |', '|---|---|---:|---:|---:|', ...rows,
    ...(cautions.length ? ['', '### Lưu ý', ...cautions] : []),
    '', '### Nên làm', ...todo,
    '', `_Cách tính: ${fc.method}_`,
  ].join('\n');
}

function overstockAnswer(fc) {
  if (!fc.items.length) return '**🟢 Không có sản phẩm nào tồn nhiều hay bán chậm bất thường.**';
  return [
    `**🟠 ${fc.items.length} sản phẩm bán chậm, đang giữ khoảng ${vnd(fc.summary.overstockValueVnd)} tiền vốn.**`, '',
    '| Sản phẩm | Mã | Tồn | Bán 30 ngày | Còn đủ |', '|---|---|---:|---:|---:|',
    ...fc.items.slice(0, 5).map((x) => `| ${STATUS_ICON[x.status] || ''} ${x.name} | ${x.listing_code} | ${x.stock} | ${x.sold_last_30d} | ${x.days_of_cover == null ? 'Không bán' : `~${dec(x.days_of_cover)} ngày`} |`),
    ...(fc.items.length > 5 ? [`_…và ${fc.items.length - 5} sản phẩm khác._`] : []),
    '', '### Nên làm', '1. Ngừng nhập thêm các sản phẩm trên.', '2. Chạy combo/khuyến mãi kèm sản phẩm bán chạy.', '3. So giá với shop khác trước khi giảm giá.',
  ].join('\n');
}

function revenueAnswer(ov, perf) {
  const c = ov.current;
  const up = (ov.change_pct.revenuePct ?? 0) >= 0;
  return [
    `**${up ? '🟢' : '🟠'} ${ov.period_days} ngày qua: ${vnd(c.revenueVnd)} doanh thu, ${pct(ov.change_pct.revenuePct)} so với kỳ trước.**`,
    `${c.orders} đơn · ${c.units} sản phẩm · trung bình ${vnd(c.avgOrderValueVnd)}/đơn.`, '',
    '### Bán chạy nhất', '', '| Sản phẩm | Mã | Đã bán | Doanh thu | Tăng trưởng |', '|---|---|---:|---:|---:|',
    ...perf.items.slice(0, 5).map((x) => `| ${x.name} | ${x.listing_code} | ${x.units} | ${vnd(x.revenue_vnd)} | ${pct(x.growth_pct)} |`), '',
    '### Vận hành',
    `- ${ov.pending_to_ship} đơn chờ giao · ${ov.pending_payment} đơn chờ thanh toán`,
    `- Tỷ lệ hủy ${Math.round(c.cancelRate * 100)}% · đánh giá ${ov.reviews.avg}★ (${ov.reviews.total} lượt)`,
  ].join('\n');
}

function reviewsAnswer(rv) {
  const d = rv.distribution;
  const who = typeof rv.scope === 'string' ? 'Shop' : rv.scope.name;
  return [
    `**${rv.unansweredNegative ? '🟠' : '🟢'} ${who}: ${rv.avg}★ từ ${rv.total} đánh giá — ${rv.unansweredNegative} đánh giá xấu chưa trả lời.**`,
    `5★ ${d[5]} · 4★ ${d[4]} · 3★ ${d[3]} · 2★ ${d[2]} · 1★ ${d[1]}`, '',
    '### Khách chê',
    ...(rv.negativeThemes.length ? rv.negativeThemes.slice(0, 3).map((t) => `- ${t.theme} (${t.count} lượt)`) : ['- Chưa thấy lời chê lặp lại.']),
    ...(rv.positiveThemes.length ? ['', `**Khách khen:** ${rv.positiveThemes.slice(0, 3).map((t) => t.theme).join(', ')}.`] : []),
    ...(rv.lowestRatedListings?.length ? ['', '### Bị chấm thấp nhất', ...rv.lowestRatedListings.slice(0, 3).map((x) => `- ${x.name}: ${x.avg}★, ${Math.round(x.negativeShare * 100)}% đánh giá 1–2★`)] : []),
    '', '### Nên làm', '1. Trả lời đánh giá 1–2★ trong 24h (tab **Đánh giá**), hướng dẫn đổi trả 7 ngày.', '2. Kiểm tra lô hàng của sản phẩm bị chê lỗi trước khi nhập thêm.',
  ].join('\n');
}

function ordersAnswer(o) {
  const b = o.byStatus;
  const late = o.needsAction.paidOver3DaysNotCompleted;
  const problems = o.problemProducts.filter((x) => x.refundRate + x.cancelRate >= 0.06);
  return [
    `**${late ? '🔴' : o.needsAction.toShip ? '🟠' : '🟢'} ${o.needsAction.toShip} đơn đang chờ giao${late ? `, ${late} đơn đã quá 3 ngày` : ''}.**`,
    `${o.days} ngày qua: ${o.totalOrders} đơn · ${o.needsAction.waitingPayment} đơn chờ thanh toán.`, '',
    '### Theo trạng thái',
    `- Hoàn tất ${b.COMPLETED || 0} · Chờ giao ${b.PAID || 0} · Chờ thanh toán ${b.PENDING_PAYMENT || 0}`,
    `- Đã hủy ${b.CANCELLED || 0} (${Math.round(o.cancelRate * 100)}%) · Hoàn tiền ${b.REFUNDED || 0} (${Math.round(o.refundRate * 100)}%)`,
    ...(problems.length ? ['', '### Hủy/hoàn nhiều', ...problems.slice(0, 3).map((x) => `- ${x.name}: hoàn ${Math.round(x.refundRate * 100)}%, hủy ${Math.round(x.cancelRate * 100)}%`)] : []),
  ].join('\n');
}

function diagnosisAnswer(d) {
  const up = d.change.revenueVnd >= 0;
  const dec2 = d.decomposition;
  const lines = [
    `**${up ? '🟢' : '🔴'} Doanh thu ${up ? 'tăng' : 'giảm'} ${vnd(Math.abs(d.change.revenueVnd))} (${pct(d.change.revenuePct)}) ${d.comparison}.**`,
    `${vnd(d.previous.revenueVnd)} → ${vnd(d.current.revenueVnd)} · số đơn ${d.previous.orders} → ${d.current.orders} · TB/đơn ${vnd(d.previous.avgOrderValueVnd)} → ${vnd(d.current.avgOrderValueVnd)}`,
    `Do số đơn: ${vnd(dec2.fromOrderCountVnd)} · do giá trị đơn: ${vnd(dec2.fromBasketSizeVnd)}`, '',
  ];
  const neg = d.drivers.filter((x) => x.impactVnd < 0);
  lines.push(`### ${up ? 'Điều đang kìm lại' : 'Vì sao giảm'}`);
  if (neg.length) neg.slice(0, 3).forEach((x) => lines.push(`- **${x.title}** — ~${vnd(Math.abs(x.impactVnd))}`));
  else lines.push('- Không thấy nguyên nhân tiêu cực rõ trong dữ liệu.');
  if (d.biggestGainers.length) { lines.push('', '### Điều kéo lên'); d.biggestGainers.slice(0, 2).forEach((x) => lines.push(`- ${x.title} — +${vnd(x.impactVnd)}`)); }
  lines.push('', '### Nên làm');
  [...d.opportunities].sort((a, b) => (b.estMonthlyRevenueVnd || 0) - (a.estMonthlyRevenueVnd || 0)).slice(0, 3).forEach((o, i) => lines.push(`${i + 1}. **${o.action}**${o.estMonthlyRevenueVnd ? ` — thêm ~${vnd(o.estMonthlyRevenueVnd)}/tháng` : ''}`));
  lines.push('', `_Lưu ý: ${d.dataLimits} Số tiền ảnh hưởng là ước tính từ lịch sử bán._`);
  return lines.join('\n');
}

function reconcileAnswer(r, orderId) {
  if (r.status === 'NO_RUN') return 'Shop chưa chạy đối soát lần nào. Vào tab **Đối soát**, tải file quyết toán của các sàn (hoặc bấm tải **file mẫu** để thử), rồi bấm **Chạy đối soát** — sau đó hỏi lại mình nhé.';
  if (orderId) {
    if (!r.issues.length) return `Đơn **${orderId}** không có khoản lệch nào trong lần đối soát gần nhất (${r.period}).`;
    return [`**Đơn ${orderId}** có ${r.issues.length} khoản lệch:`, ...r.issues.map((i) => `- **${i.title}** (${i.channel}) — ${i.amount_vnd > 0 ? `cần đòi ${vnd(i.amount_vnd)}` : i.amount_vnd < 0 ? `có thể bị thu hồi ${vnd(-i.amount_vnd)}` : 'cần kiểm tra'}. ${i.explanation}`)].join('\n');
  }
  const t = r.total;
  return [
    `**Kết luận nhanh:** kỳ ${r.period}, các sàn còn nợ shop khoảng **${vnd(t.owedVnd)}** qua **${t.issueCount} khoản lệch**${t.overpaidVnd ? ` (và ${vnd(t.overpaidVnd)} có thể bị sàn thu hồi do trả trùng)` : ''}.`, '',
    '| Sàn | Dự kiến nhận | File ghi | Cần đòi | Lỗi chính |', '|---|---:|---:|---:|---|',
    ...r.channels.map((c) => `| ${c.name} | ${vnd(c.expected_net_vnd)} | ${vnd(c.actual_net_vnd)} | **${vnd(c.owed_vnd)}** | ${Object.entries(c.by_type).map(([k, n]) => `${k} ×${n}`).join(', ') || '—'} |`), '',
    '**Khoản lớn nhất**', ...r.issues.filter((i) => i.amount_vnd > 0).slice(0, 5).map((i, k) => `${k + 1}. ${i.title} — ${i.order_id || i.file} (${i.channel}): ${vnd(i.amount_vnd)}. ${i.explanation}`), '',
    '**Việc nên làm tiếp**', '1. Gửi thư khiếu nại đã soạn sẵn cho từng sàn (tab **Đối soát** → Thư khiếu nại).', '2. Kiểm tra các đơn "không có trong sổ" — có thể sổ đơn chưa đồng bộ.', '3. Chạy lại đối soát khi sàn gửi file điều chỉnh.',
  ].join('\n');
}

function priceAnswer(p) {
  const rows = p.items.filter((x) => x.competitors > 0);
  if (!rows.length) return '**⚪ Chưa có shop nào khác bán cùng sản phẩm để so giá.**';
  const higher = rows.filter((x) => x.vs_median_pct > 0).sort((a, b) => b.vs_median_pct - a.vs_median_pct);
  const over3 = higher.filter((x) => x.vs_median_pct > 3).length;
  const rest = rows.length - higher.length;
  const cheapest = rows.filter((x) => x.vs_median_pct <= 0).sort((a, b) => a.vs_median_pct - b.vs_median_pct).slice(0, 2).map((x) => x.name);
  const head = !higher.length
    ? `**🟢 Cả ${rows.length} sản phẩm đều rẻ hơn hoặc ngang giá phổ biến trên thị trường.**`
    : `**${over3 ? '🔴' : '🟢'} ${higher.length}/${rows.length} sản phẩm đắt hơn giá phổ biến${over3 ? `, ${over3} sản phẩm đắt hơn trên 3%` : ', đều không quá 3%'}.**`;
  return [
    head,
    ...(higher.length ? ['', '### Nên xem lại giá', '', '| Sản phẩm | Mã | Giá shop | Giá phổ biến | Chênh |', '|---|---|---:|---:|---:|',
      ...higher.slice(0, 5).map((x) => `| ${x.name} | ${x.listing_code} | ${vnd(x.my_price_vnd)} | ${vnd(x.median_vnd)} | ${x.vs_median_pct > 3 ? '🔴' : '🟠'} ${pct(x.vs_median_pct)} |`),
      ...(higher.length > 5 ? [`_…và ${higher.length - 5} sản phẩm khác đắt hơn ít._`] : [])] : []),
    ...(rest && higher.length ? ['', `🟢 ${rest} sản phẩm còn lại rẻ hơn hoặc ngang thị trường${cheapest.length ? `, nổi bật: ${cheapest.join(', ')}` : ''}.`] : []),
    ...(higher.length ? ['', '### Nên làm', `1. Theo dõi lượt bán tuần này của ${higher[0].name}; giảm về ~${vnd(higher[0].median_vnd)} nếu bán chậm.`, '2. Giữ giá các sản phẩm đang rẻ hơn thị trường.'] : []),
  ].join('\n');
}

/** LLM-free answer built only from tool output. */
export async function sellerFallback(message, ctx) {
  const intent = sellerIntent(message);
  const run = async (name, args) => { const r = await executeTool(name, args, ctx, SELLER_AGENT.tools); ctx.trace.push({ tool: name, ok: r.ok, ms: r.ms }); if (!r.ok) throw new AiError('TOOL_FAILED', r.error.message, { httpStatus: 400 }); return r.result; };
  const horizon = parseHorizon(message);
  switch (intent) {
    case 'reconcile': { const oid = (message.match(/\b(SG\d{6,}|MN-\d{4,}|MC-ORD-\d+|DEMO-ORD-\d+)\b/i) || [])[1]; return { intent, text: reconcileAnswer(await run('seller_reconciliation', oid ? { order_id: oid } : {}), oid) }; }
    case 'diagnosis': return { intent, text: diagnosisAnswer(await run('seller_revenue_diagnosis', { days: Math.max(7, Math.min(90, horizon)) })) };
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
      const urgent = fc.items.filter((x) => ['OUT_OF_STOCK', 'CRITICAL'].includes(x.status));
      const todo = numbered([
        od.needsAction.toShip ? `Giao ${od.needsAction.toShip} đơn đang chờ${od.needsAction.paidOver3DaysNotCompleted ? ` (${od.needsAction.paidOver3DaysNotCompleted} đơn quá 3 ngày)` : ''}.` : null,
        urgent.length ? `Nhập ${urgent.slice(0, 2).map((x) => `${x.recommended_qty} ${x.name}`).join(', ')}${urgent.length > 2 ? ` và ${urgent.length - 2} sản phẩm khác` : ''}.` : null,
        ov.reviews.unansweredNegative ? `Trả lời ${ov.reviews.unansweredNegative} đánh giá 1–2★ trong tab **Đánh giá**.` : null,
      ]);
      return { intent, text: [
        `**${urgent.length || od.needsAction.paidOver3DaysNotCompleted ? '🔴' : todo.length ? '🟠' : '🟢'} Hôm nay có ${todo.length} việc cần làm.**`,
        `30 ngày: ${vnd(ov.current.revenueVnd)} (${pct(ov.change_pct.revenuePct)}) · ${od.needsAction.toShip} đơn chờ giao · ${urgent.length} sản phẩm hết/sắp hết`, '',
        '### Nên làm', ...(todo.length ? todo : ['Không có việc gấp — shop đang ổn.']), '',
        '_Hỏi thêm: “Sản phẩm nào sắp hết hàng?”, “Khách đang chê gì?”, “Doanh thu tháng này thế nào?”_',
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

function draftAnswer(out) {
  const d = out.draft; const c = out.compliance;
  if (!d.recognized && out.mode === 'ai') return `Mình chưa nhận ra sản phẩm trong ảnh: ${d.shortDescription || 'ảnh chưa rõ'}. Bạn thử chụp lại rõ hơn (chính diện, đủ sáng, thấy nhãn/bao bì) hoặc nhắn thêm tên sản phẩm nhé.`;
  const bad = c.issues.filter((i) => ['CRITICAL', 'HIGH', 'MEDIUM'].includes(i.severity));
  return [
    out.mode === 'ai' ? `Mình đã xem ảnh và soạn sẵn **bản nháp niêm yết** cho **${d.productType || d.title}** (độ tin cậy: ${({ high: 'cao', medium: 'trung bình', low: 'thấp' })[d.confidence] || d.confidence}).` : 'AI tạm không khả dụng nên chưa đọc được ảnh — mình điền **bản nháp mẫu** từ thông tin có sẵn, bạn cần kiểm tra kỹ.',
    '', `- **Tiêu đề:** ${d.title || '(cần nhập)'}`, `- **Danh mục:** ${out.categories.find((x) => x.slug === d.categorySlug)?.name || d.categorySlug}`,
    d.highlights.length ? `- **Điểm nổi bật:** ${d.highlights.slice(0, 4).join('; ')}` : null,
    `- **Kiểm tra nội dung theo quy định sàn:** ${c.score}/100${bad.length ? ` — ${bad.length} lưu ý cần xem` : ' — không thấy từ ngữ dễ bị đánh vi phạm'}.`,
    d.needsConfirmation.length ? `\n**Bạn cần xác nhận:** ${d.needsConfirmation.join('; ')}` : null,
    '\nKiểm tra và chỉnh sửa trong khung bên dưới (giá, tồn kho, thuộc tính…), rồi bấm **Xác nhận đăng bán**. Mình sẽ không tự đăng khi bạn chưa xác nhận.',
  ].filter((x) => x != null).join('\n');
}

export async function runSellerChat({ message, user, conversationId, image, draftFromImage, provider = getProvider('seller') }) {
  const requestId = crypto.randomUUID();
  let conv = conversationId ? await AiConversation.findOne({ _id: conversationId, userId: user._id, channel: 'seller' }) : null;
  if (!conv) conv = await AiConversation.create({ userId: user._id, title: message.slice(0, 60), channel: 'seller' });
  const prior = await AiMessage.find({ conversationId: conv._id, error: { $exists: false } }).sort({ createdAt: 1 }).lean();
  await AiMessage.create({ conversationId: conv._id, role: 'user', content: image ? `${message} [kèm ảnh sản phẩm]` : message });
  const ctx = { userId: user._id, role: user.role, sellerId: user.sellerId, requestId, conversationId: conv._id, cards: [], trace: [], userMessage: message };
  const today = new Date().toLocaleDateString('vi-VN');
  let text; let mode = 'ai'; let fallbackReason; let intent;
  if (image && draftFromImage) {
    // photo in the seller chat = "write my listing": vision draft + compliance check, seller confirms in the card
    const out = await draftFromImage(user, image, {}, message);
    const steps = [{ label: out.mode === 'ai' ? 'Đọc ảnh: nhận diện loại sản phẩm, thương hiệu, chữ trên bao bì' : 'AI chưa đọc được ảnh — dùng bản nháp mẫu', ok: out.mode === 'ai' }, { label: 'Soạn tiêu đề, mô tả, thuộc tính, hướng dẫn sử dụng, từ khóa tìm kiếm', ok: true }, { label: `Kiểm tra từ ngữ dễ bị sàn đánh vi phạm: ${out.compliance.issues.length} lưu ý (điểm ${out.compliance.score}/100)`, ok: !out.compliance.blocking }];
    const card = { type: 'listing_draft', ...out };
    text = draftAnswer(out);
    const saved = await AiMessage.create({ conversationId: conv._id, role: 'assistant', content: text, agents: ['seller'], intent: 'LISTING_DRAFT', cards: [card], trace: steps, mode: out.mode === 'ai' ? 'ai' : 'rules' });
    await AiConversation.updateOne({ _id: conv._id }, { $set: { updatedAt: new Date() } });
    return { requestId, conversationId: String(conv._id), message: { id: String(saved._id), role: 'assistant', content: text, cards: [card], steps, mode: out.mode === 'ai' ? 'ai' : 'rules', fallbackReason: out.fallbackReason } };
  }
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
