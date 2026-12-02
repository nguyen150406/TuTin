// Multi-marketplace reconciliation engine. Code does ALL matching and money maths (deterministic, auditable);
// the LLM only maps unknown file layouts (reconcile-parse.js), writes the Vietnamese summary and drafts the
// dispute messages — and it is given the computed issues, never asked to compute them.
import { ReconciliationRun, mongoose } from '../models/index.js';
import { CHANNELS, expectedFees, loadLedger, defaultPeriod } from './reconcile-data.js';
import { parseSettlementFile } from './reconcile-parse.js';
import { getProvider, AiError } from '../ai/provider.js';
import { logger } from '../utils/logger.js';

const DAY = 86400000;
const TOL = 1000; // rounding tolerance (VND)
const vnd = (n) => `${Math.round(n).toLocaleString('vi-VN')}đ`;
const pct = (a, b) => (b ? `${Math.round((a / b) * 1000) / 10}%` : '—');
const normId = (s) => String(s || '').trim().toUpperCase().replace(/\s+/g, '');

export const ISSUE_TYPES = {
  MISSING_PAYOUT: 'Đơn đã hoàn tất nhưng chưa được thanh toán',
  COMMISSION_OVERCHARGE: 'Thu hoa hồng cao hơn hợp đồng',
  PAYMENT_FEE_OVERCHARGE: 'Thu phí thanh toán cao hơn hợp đồng',
  SERVICE_FEE_OVERCHARGE: 'Thu phí dịch vụ cao hơn hợp đồng',
  SHIPPING_FEE_WRONG: 'Trừ phí vận chuyển không đúng',
  GROSS_MISMATCH: 'Tiền hàng khác với sổ đơn',
  REFUND_FEE: 'Đơn hủy/hoàn vẫn bị thu phí',
  NET_MATH: 'Số tiền thực nhận sai so với chính số liệu của sàn',
  DUPLICATE: 'Một đơn xuất hiện nhiều lần',
  NOT_IN_LEDGER: 'Đơn không có trong sổ đơn của shop',
  PAYOUT_SHORT: 'Tiền về tài khoản ít hơn tổng file',
};

function issue(channel, type, l, amountVnd, explanation, extra = {}) {
  const sev = ['MISSING_PAYOUT', 'REFUND_FEE', 'PAYOUT_SHORT'].includes(type) || amountVnd >= 100000 ? 'HIGH' : ['NOT_IN_LEDGER', 'DUPLICATE'].includes(type) || amountVnd >= 10000 ? 'MEDIUM' : 'LOW';
  return { channel, channelName: CHANNELS[channel]?.name || channel, type, title: ISSUE_TYPES[type], severity: sev, orderId: l?.orderId, file: l?.file, row: l?.row, amountVnd: Math.round(amountVnd), explanation, ...extra };
}

function checkChannel(channel, lines, ledgerPeriod, ledgerWide, files) {
  const ch = CHANNELS[channel];
  const byId = new Map(ledgerWide.map((o) => [normId(o.orderCode), o]));
  const seen = new Map();
  const issues = [];
  let expectedForLines = 0;
  for (const l of lines) {
    const id = normId(l.orderId);
    const computed = l.gross + l.adjustment - l.commission - l.serviceFee - l.paymentFee - l.shippingFee;
    if (seen.has(id)) {
      const first = seen.get(id);
      issues.push(issue(channel, 'DUPLICATE', l, -l.net, `Đơn ${l.orderId} xuất hiện lần nữa ở ${l.file} dòng ${l.row} (lần đầu: ${first.file} dòng ${first.row}) với số tiền ${vnd(l.net)}. Nếu sàn chuyển hai lần, khoản này có thể bị thu hồi; nếu là trừ phí hai lần, shop đang bị thiệt.`, { duplicateOf: `${first.file}#${first.row}` }));
      continue;
    }
    seen.set(id, l);
    const o = byId.get(id);
    if (!o) { issues.push(issue(channel, 'NOT_IN_LEDGER', l, 0, `Đơn ${l.orderId} (${vnd(l.net)}) có trong file của ${ch.name} nhưng không có trong sổ đơn của shop — có thể chưa đồng bộ đơn, đơn của shop khác, hoặc sàn ghi nhầm.`)); continue; }
    const exp = expectedFees(channel, o);
    expectedForLines += exp.net;
    if (o.status !== 'COMPLETED') {
      const owed = exp.net - l.net;
      if (owed > TOL) issues.push(issue(channel, 'REFUND_FEE', l, owed, `Đơn ${l.orderId} đã ${o.status === 'CANCELLED' ? 'hủy' : 'hoàn tiền'} theo sổ đơn nhưng sàn vẫn trừ ${vnd(l.commission + l.paymentFee + l.serviceFee + l.shippingFee)} phí (thực nhận ${vnd(l.net)}). Theo hợp đồng (${ch.note}) đơn hủy/hoàn không bị thu phí → cần đòi lại ${vnd(owed)}.`, { expected: exp, actual: pick(l) }));
      continue;
    }
    if (Math.abs(l.gross - o.grossVnd) > TOL) issues.push(issue(channel, 'GROSS_MISMATCH', l, o.grossVnd - l.gross, `Đơn ${l.orderId}: sổ đơn ghi tiền hàng ${vnd(o.grossVnd)} nhưng sàn chỉ ghi ${vnd(l.gross)} (chênh ${vnd(o.grossVnd - l.gross)}). Thường do voucher/khuyến mãi của sàn bị trừ vào tiền của shop hoặc giá bị đổi sau khi đặt.`, { expected: { gross: o.grossVnd }, actual: { gross: l.gross } }));
    const base = l.gross; // fees are charged on the gross the marketplace used
    const expOnBase = expectedFees(channel, { ...o, grossVnd: base });
    const fee = (type, field, label) => { const d = l[field] - expOnBase[field]; if (d > TOL) issues.push(issue(channel, type, l, d, `Đơn ${l.orderId}: ${label} bị thu ${vnd(l[field])} (${pct(l[field], base)} tiền hàng) trong khi hợp đồng là ${vnd(expOnBase[field])} → thu dư ${vnd(d)}.`, { expected: { [field]: expOnBase[field] }, actual: { [field]: l[field] } })); };
    fee('COMMISSION_OVERCHARGE', 'commission', 'hoa hồng');
    fee('PAYMENT_FEE_OVERCHARGE', 'paymentFee', 'phí thanh toán');
    fee('SERVICE_FEE_OVERCHARGE', 'serviceFee', 'phí dịch vụ');
    if (l.shippingFee - expOnBase.shippingFee > TOL) issues.push(issue(channel, 'SHIPPING_FEE_WRONG', l, l.shippingFee - expOnBase.shippingFee, `Đơn ${l.orderId} bị trừ ${vnd(l.shippingFee)} phí vận chuyển dù shop không tham gia chương trình người bán trả phí ship (${ch.name}).`));
    if (computed - l.net > TOL) issues.push(issue(channel, 'NET_MATH', l, computed - l.net, `Đơn ${l.orderId}: theo chính các cột trong file, thực nhận phải là ${vnd(computed)} (tiền hàng − phí ± điều chỉnh) nhưng sàn chỉ ghi ${vnd(l.net)} → thiếu ${vnd(computed - l.net)} không có lý do.`));
  }
  // completed orders in the period that never appear in the files
  for (const o of ledgerPeriod.filter((x) => x.status === 'COMPLETED' && !seen.has(normId(x.orderCode)))) {
    const exp = expectedFees(channel, o);
    issues.push(issue(channel, 'MISSING_PAYOUT', { orderId: o.orderCode, file: '—', row: null }, exp.net, `Đơn ${o.orderCode} (${new Date(o.placedAt).toLocaleDateString('vi-VN')}, tiền hàng ${vnd(o.grossVnd)}) đã hoàn tất, quá hạn thanh toán ${ch.payoutLagDays} ngày nhưng không có trong file quyết toán nào → sàn còn nợ khoảng ${vnd(exp.net)} (sau phí).`));
  }
  for (const f of files) {
    if (f.bankReceivedVnd == null) continue;
    const fileNet = f.lines.reduce((s, l) => s + l.net, 0);
    if (fileNet - f.bankReceivedVnd > TOL) issues.push(issue(channel, 'PAYOUT_SHORT', { orderId: null, file: f.name, row: null }, fileNet - f.bankReceivedVnd, `Tổng thực nhận trong ${f.name} là ${vnd(fileNet)} nhưng tài khoản chỉ nhận ${vnd(f.bankReceivedVnd)} → thiếu ${vnd(fileNet - f.bankReceivedVnd)}.`));
  }
  const expectedNet = ledgerPeriod.reduce((s, o) => s + expectedFees(channel, o).net, 0);
  const actualNet = lines.reduce((s, l) => s + l.net, 0);
  const owed = issues.filter((i) => i.amountVnd > 0).reduce((s, i) => s + i.amountVnd, 0);
  const byType = {}; issues.forEach((i) => { byType[i.type] = (byType[i.type] || 0) + 1; });
  return {
    summary: { channel, channelName: ch.name, feeNote: ch.note, ledgerOrders: ledgerPeriod.length, completedOrders: ledgerPeriod.filter((o) => o.status === 'COMPLETED').length, fileLines: lines.length, matchedOrders: [...seen.keys()].filter((id) => byId.has(id)).length,
      expectedNetVnd: expectedNet, actualNetVnd: actualNet, differenceVnd: expectedNet - actualNet, owedVnd: owed, overpaidVnd: -issues.filter((i) => i.amountVnd < 0).reduce((s, i) => s + i.amountVnd, 0), issueCount: issues.length, byType, expectedForMatchedVnd: expectedForLines },
    issues,
  };
}
const pick = (l) => ({ gross: l.gross, commission: l.commission, paymentFee: l.paymentFee, serviceFee: l.serviceFee, shippingFee: l.shippingFee, adjustment: l.adjustment, net: l.net });

// ---------------------------------------------------------------- AI explanation
const EXPLAIN_SCHEMA = { type: 'object', properties: { summary: { type: 'string' }, disputes: { type: 'array', items: { type: 'object', properties: { channel: { type: 'string' }, subject: { type: 'string' }, body: { type: 'string' } }, required: ['channel', 'subject', 'body'] } } }, required: ['summary', 'disputes'] };
const EXPLAIN_SYSTEM = `Bạn là trợ lý kế toán cho người bán trên sàn TMĐT (dữ liệu MÔ PHỎNG). Bạn nhận KẾT QUẢ ĐỐI SOÁT đã được máy chủ tính sẵn.
- summary: 5–9 câu tiếng Việt dễ hiểu cho chủ shop: tổng sàn còn nợ bao nhiêu, sàn nào lệch nhiều nhất, các loại lỗi chính và nguyên nhân thường gặp, việc cần làm trước. Dùng Markdown nhẹ (in đậm, gạch đầu dòng).
- disputes: với MỖI sàn có số tiền cần đòi > 0, soạn một thư khiếu nại lịch sự, ngắn gọn gửi bộ phận hỗ trợ người bán: tiêu đề + nội dung liệt kê từng mã đơn, loại lỗi, số tiền đề nghị hoàn, căn cứ (biểu phí hợp đồng). Không đe dọa, không bịa thông tin.
- CHỈ dùng số liệu được cung cấp; không tự tính lại, không thêm mã đơn. Viết tiền dạng 1.234.000đ.`;

function templateExplain(channels, issues, total) {
  const lines = [`**Tổng sàn còn nợ shop khoảng ${vnd(total.owedVnd)}** qua ${total.issueCount} khoản lệch ở ${channels.length} sàn (kỳ ${total.periodLabel}).`];
  for (const c of [...channels].sort((a, b) => b.owedVnd - a.owedVnd)) lines.push(`- **${c.channelName}**: dự kiến nhận ${vnd(c.expectedNetVnd)}, file ghi ${vnd(c.actualNetVnd)}; cần đòi ${vnd(c.owedVnd)} (${Object.entries(c.byType).map(([t, n]) => `${ISSUE_TYPES[t].toLowerCase()}: ${n}`).join('; ') || 'không lệch'}).`);
  lines.push('', 'Ưu tiên: đòi các đơn chưa được thanh toán và đơn hủy/hoàn bị thu phí trước (số tiền lớn, căn cứ rõ), sau đó gửi khiếu nại phí thu dư kèm biểu phí hợp đồng.');
  const disputes = channels.filter((c) => c.owedVnd > 0).map((c) => {
    const mine = issues.filter((i) => i.channel === c.channel && i.amountVnd > 0);
    return { channel: c.channel, subject: `[Đối soát] Đề nghị kiểm tra và hoàn ${vnd(c.owedVnd)} — kỳ ${total.periodLabel}`,
      body: [`Kính gửi Bộ phận hỗ trợ người bán ${c.channelName},`, '', `Shop ${total.shopName} đã đối soát file quyết toán kỳ ${total.periodLabel} với sổ đơn và biểu phí hợp đồng (${c.feeNote}) và phát hiện các khoản sau:`, '',
        ...mine.slice(0, 30).map((i, k) => `${k + 1}. Đơn ${i.orderId || '(cả file)'} — ${i.title}: đề nghị hoàn ${vnd(i.amountVnd)}.`), '', `Tổng đề nghị hoàn: ${vnd(c.owedVnd)}.`, 'Shop đính kèm file đối soát chi tiết. Mong bộ phận hỗ trợ kiểm tra và phản hồi giúp shop. Xin cảm ơn!'].join('\n') };
  });
  return { mode: 'template', summary: lines.join('\n'), disputes };
}

async function explain(channels, issues, total, provider = getProvider('seller')) {
  const fb = templateExplain(channels, issues, total);
  if (provider.configured === false || !issues.length) return fb;
  try {
    const payload = { period: total.periodLabel, shop: total.shopName, total: { owedVnd: total.owedVnd, issueCount: total.issueCount }, channels: channels.map((c) => ({ channel: c.channel, name: c.channelName, fee_contract: c.feeNote, expectedNetVnd: c.expectedNetVnd, actualNetVnd: c.actualNetVnd, owedVnd: c.owedVnd, byType: c.byType })),
      issues: issues.filter((i) => i.amountVnd !== 0 || i.type === 'NOT_IN_LEDGER').slice(0, 40).map((i) => ({ channel: i.channel, type: i.type, title: i.title, orderId: i.orderId, amountVnd: i.amountVnd, explanation: i.explanation })) };
    const res = await provider.generate({ system: EXPLAIN_SYSTEM, json: EXPLAIN_SCHEMA, maxOutputTokens: 2500, contents: [{ role: 'user', parts: [{ text: JSON.stringify(payload) }] }] });
    const j = JSON.parse(res.text);
    const valid = new Set(channels.map((c) => c.channel));
    return { mode: 'ai', summary: j.summary, disputes: (j.disputes || []).filter((d) => valid.has(d.channel)).length ? j.disputes.filter((d) => valid.has(d.channel)) : fb.disputes };
  } catch (e) {
    if (!(e instanceof AiError) && !(e instanceof SyntaxError)) throw e;
    logger.warn('Reconciliation explanation fell back to template', { code: e.code });
    return { ...fb, fallbackReason: e.code || 'MALFORMED_OUTPUT' };
  }
}

/** Run a reconciliation over uploaded settlement files. */
export async function runReconciliation({ seller, userId, files, from, to }) {
  const period = from && to ? { from, to } : defaultPeriod();
  const parsed = [];
  for (const f of files) parsed.push({ ...(await parseSettlementFile(f)), bankReceivedVnd: f.bankReceivedVnd ?? null });
  const usable = parsed.filter((p) => !p.error && p.channel && CHANNELS[p.channel]);
  const byChannel = new Map();
  for (const p of usable) { if (!byChannel.has(p.channel)) byChannel.set(p.channel, []); byChannel.get(p.channel).push(p); }
  const channels = []; const issues = [];
  for (const [channel, fs] of byChannel) {
    const lines = fs.flatMap((f) => f.lines);
    const ledgerPeriod = await loadLedger(seller._id, channel, period.from, period.to);
    const ledgerWide = await loadLedger(seller._id, channel, new Date(period.from.getTime() - 45 * DAY), new Date());
    const r = checkChannel(channel, lines, ledgerPeriod, ledgerWide, fs);
    channels.push(r.summary); issues.push(...r.issues);
  }
  const sevOrder = { HIGH: 0, MEDIUM: 1, LOW: 2 };
  issues.sort((a, b) => sevOrder[a.severity] - sevOrder[b.severity] || b.amountVnd - a.amountVnd);
  const total = {
    periodLabel: `${period.from.toLocaleDateString('vi-VN')}–${period.to.toLocaleDateString('vi-VN')}`, shopName: seller.displayName,
    expectedNetVnd: channels.reduce((s, c) => s + c.expectedNetVnd, 0), actualNetVnd: channels.reduce((s, c) => s + c.actualNetVnd, 0),
    owedVnd: channels.reduce((s, c) => s + c.owedVnd, 0), overpaidVnd: channels.reduce((s, c) => s + c.overpaidVnd, 0), issueCount: issues.length,
    fileLines: usable.reduce((s, p) => s + p.rows, 0), matchedOrders: channels.reduce((s, c) => s + c.matchedOrders, 0),
  };
  const ai = await explain(channels, issues, total);
  const run = await ReconciliationRun.create({
    sellerId: seller._id, userId, periodFrom: period.from, periodTo: period.to,
    files: parsed.map((p) => ({ name: p.name, channel: p.channel || null, rows: p.rows || 0, mapping: p.mapping, mappingSource: p.mappingSource, mappingNotes: p.mappingNotes, quality: p.quality, warning: p.warning || (p.error ? null : !p.channel ? 'Chưa xác định được sàn — hãy chọn sàn cho file này.' : null), error: p.error, bankReceivedVnd: p.bankReceivedVnd })),
    summary: total, channels, issues, ai,
  });
  return publicRun(run.toObject());
}

export const publicRun = (r) => ({ id: String(r._id), createdAt: r.createdAt, periodFrom: r.periodFrom, periodTo: r.periodTo, files: r.files, summary: r.summary, channels: r.channels, issues: r.issues, ai: r.ai });

export async function latestRun(sellerId) {
  const r = await ReconciliationRun.findOne({ sellerId: new mongoose.Types.ObjectId(String(sellerId)) }).sort({ createdAt: -1 }).lean();
  return r ? publicRun(r) : null;
}
