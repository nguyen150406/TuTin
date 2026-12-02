// Trust & Safety agent runner: writes the admin report after each scan and answers admin questions about cases.
// When the LLM is unavailable (no key, quota, timeout…), a rule-based report is composed from the SAME case data and
// clearly labelled, so the self-check never stops because of the AI provider.
import crypto from 'node:crypto';
import { FraudCase, FraudScan, AiConversation, AiMessage } from '../models/index.js';
import { stripDiacritics } from '../utils/text.js';
import { DETECTORS } from '../services/fraud-detect.js';
import { ACTIONS } from '../services/fraud-scan.js';
import { getProvider, AiError } from './provider.js';
import { runAgent } from './runner.js';
import { logger } from '../utils/logger.js';

const FALLBACK = new Set(['AI_NOT_CONFIGURED', 'QUOTA_EXCEEDED', 'AI_TIMEOUT', 'UPSTREAM_ERROR', 'AI_AUTH_ERROR', 'AI_MODEL_NOT_FOUND', 'AI_BILLING_REQUIRED', 'AI_REGION_UNSUPPORTED', 'MALFORMED_OUTPUT', 'AI_INTERNAL_ERROR']);
const ICON = { CRITICAL: '🔴', HIGH: '🟠', MEDIUM: '🟡' };
const RANK = { CRITICAL: 3, HIGH: 2, MEDIUM: 1 };
/** 243.814.000 -> "243,8tr"; 1.250.000 -> "1,3tr"; 85.000 -> "85k" */
export const short = (n) => { const v = Math.round(n || 0); if (v >= 1e9) return `${(v / 1e9).toFixed(1).replace('.', ',')} tỷ`; if (v >= 1e6) return `${(v / 1e6).toFixed(1).replace('.', ',')}tr`; if (v >= 1e3) return `${Math.round(v / 1e3)}k`; return `${v}đ`; };
const impactShort = (c) => [c.impact?.refundExposureVnd && `rủi ro hoàn ${short(c.impact.refundExposureVnd)}`, c.impact?.revenueLossVnd && `mất phí ~${short(c.impact.revenueLossVnd)}`, c.impact?.fakeGmvVnd && `doanh số ảo ${short(c.impact.fakeGmvVnd)}`].filter(Boolean).join(', ') || 'uy tín';
const pctTxt = (x) => (x == null ? '—' : `${Math.round(x * 100)}%`);

/** Deterministic report from case data (used when AI is unavailable, and as the reference for tests). */
export async function rulesReport(scan) {
  const open = await FraudCase.find({ status: { $in: ['NEW', 'REVIEWING'] } }).lean();
  const isFresh = (c) => scan.newCaseCodes.includes(c.code) || scan.escalatedCaseCodes.includes(c.code);
  const money = (c) => (c.impact?.refundExposureVnd || 0) + (c.impact?.revenueLossVnd || 0);
  open.sort((a, b) => Number(isFresh(b)) - Number(isFresh(a)) || RANK[b.severity] - RANK[a.severity] || money(b) - money(a));
  const crit = open.filter((c) => c.severity === 'CRITICAL').length;
  const atRisk = open.reduce((n, c) => n + money(c), 0);
  const head = scan.newCaseCodes.length || scan.escalatedCaseCodes.length
    ? `**${crit ? '🔴' : '🟠'} ${scan.newCaseCodes.length} ca mới, ${scan.escalatedCaseCodes.length} ca nặng thêm — ${crit} ca nghiêm trọng đang mở, ~${short(atRisk)} đang bị đe dọa.**`
    : open.length ? `**🟠 Không có ca mới. Còn ${open.length} ca đang mở (${crit} nghiêm trọng), ~${short(atRisk)} đang bị đe dọa.**` : '**🟢 Không phát hiện dấu hiệu gian lận nào cần xử lý.**';
  const lines = [head, ''];
  if (open.length) {
    lines.push('### Cần xử lý ngay', '', '| Mức | Ca | Đối tượng | Vấn đề | Ảnh hưởng | Đề xuất |', '|---|---|---|---|---|---|');
    for (const c of open.slice(0, 8)) lines.push(`| ${ICON[c.severity]} ${c.severity}${isFresh(c) ? ' · mới' : ''} | ${c.code} | ${c.entityLabel} | ${DETECTORS[c.detector]?.label} | ${impactShort(c)} | ${c.recommendedActions.slice(0, 2).map((a) => ACTIONS[a]?.label).join('; ')} |`);
    if (open.length > 8) lines.push('', `_…và ${open.length - 8} ca khác trong danh sách bên dưới._`);
    // group cases about the same shop
    const byEntity = new Map();
    for (const c of open) { const k = String(c.entityId); if (!byEntity.has(k)) byEntity.set(k, []); byEntity.get(k).push(c); }
    const multi = [...byEntity.values()].filter((g) => g.length > 1);
    const weak = open.filter((c) => c.severity === 'MEDIUM' && c.signals.length === 1);
    const notes = [
      ...multi.map((g) => `**${g[0].entityLabel}** có ${g.length} ca (${g.map((c) => `${c.code} ${DETECTORS[c.detector]?.label.toLowerCase()}`).join(', ')}) — nhiều khả năng là cùng một hành vi, nên xử lý chung.`),
      ...open.filter((c) => c.detector === 'LINKED_ACCOUNTS').map((c) => `${c.code}: ${c.summary}.`),
      ...(weak.length ? [`${weak.length} ca mức trung bình chỉ có 1 tín hiệu (${weak.map((c) => c.code).join(', ')}) — nên xem bằng chứng trước khi xử lý, có thể là báo nhầm.`] : []),
    ];
    if (notes.length) lines.push('', '### Nhận định', ...notes.slice(0, 4).map((x) => `- ${x}`));
  }
  const ev = scan.evaluation || {};
  if (ev.rows?.length) {
    const misses = ev.rows.filter((r) => ['FN', 'FP'].includes(r.outcome));
    lines.push('', '### Agent tự kiểm tra', `Trên bộ dữ liệu mô phỏng có đáp án: bắt đúng ${ev.tp}/${ev.tp + ev.fn} trường hợp gian lận (độ phủ ${pctTxt(ev.recall)}), báo nhầm ${ev.fp}/${ev.fp + ev.tn} trường hợp vô hại (độ chính xác ${pctTxt(ev.precision)}).${misses.length ? ` Cần xem lại: ${misses.map((r) => `${r.entityCode} (${r.outcome === 'FN' ? 'bỏ sót' : 'báo nhầm'})`).join(', ')}.` : ''}`);
  }
  lines.push('', '_Chỉ số là heuristic, không phải kết luận gian lận. Mọi hành động (ẩn niêm yết, giữ tiền, chặn trả hàng) chỉ thực hiện khi quản trị viên xác nhận trên từng ca._');
  return lines.join('\n');
}

/** Report for one scan: AI agent first, rule-based fallback. */
export async function buildTrustReport(scan, { provider = getProvider('admin') } = {}) {
  const ctx = { role: 'admin', requestId: crypto.randomUUID(), scanId: scan._id, cards: [], trace: [] };
  if (provider.configured !== false) {
    try {
      const r = await runAgent({ agentKey: 'trust', userText: `Viết báo cáo cho lượt quét an toàn sàn vừa xong (${new Date(scan.startedAt).toLocaleString('vi-VN')}). Có ${scan.newCaseCodes.length} ca mới và ${scan.escalatedCaseCodes.length} ca nặng thêm/tái diễn.`, history: [], ctx, provider });
      return { mode: 'ai', text: r.text, model: provider.model, steps: ctx.traceLabels || [] };
    } catch (e) {
      if (!(e instanceof AiError) || !FALLBACK.has(e.code)) throw e;
      logger.warn('Trust agent falling back to rule-based report', { code: e.code });
      return { mode: 'rules', text: await rulesReport(scan), fallbackReason: e.code };
    }
  }
  return { mode: 'rules', text: await rulesReport(scan), fallbackReason: 'AI_NOT_CONFIGURED' };
}

/** Free-form admin question about cases ("vì sao FC-0004 nghiêm trọng?", "shop SLR-707 có liên quan ai?"). */
export async function askTrustAgent({ question, user, scan, provider = getProvider('admin') }) {
  const ctx = { role: user.role, userId: user._id, requestId: crypto.randomUUID(), scanId: scan?._id, cards: [], trace: [] };
  try {
    if (provider.configured === false) throw new AiError('AI_NOT_CONFIGURED', 'Chưa cấu hình khóa AI.');
    const r = await runAgent({ agentKey: 'trust', userText: question, history: [], ctx, provider });
    return { mode: 'ai', text: r.text, steps: ctx.traceLabels || [] };
  } catch (e) {
    if (!(e instanceof AiError) || !FALLBACK.has(e.code)) throw e;
    const text = scan ? await rulesReport(scan) : 'Chưa có lượt quét nào.';
    return { mode: 'rules', fallbackReason: e.code, text: `_AI tạm không khả dụng (${e.code}) nên chưa trả lời được câu hỏi tự do. Dưới đây là báo cáo tự động mới nhất:_\n\n${text}` };
  }
}

// ---------------------------------------------------------------- admin questions from the chat widget
const T = (t) => stripDiacritics(String(t)).toLowerCase();
const FRAUD_WORDS = /lua dao|gian lan|thao tung|danh gia (ao|gia|mau)|dang ngo|nghi van|tu mua|day luot ban|brushing|hang gia|hang nhai|ne phi|lach phi|khong giao|om tien|lam dung|lach lenh khoa|ngoai san|vi pham|an toan san|trust ?& ?safety/;
const SCOPE_WORDS = /\b(cac|nhung|danh sach|liet ke|tat ca|bao nhieu|toan san|tren san|cua san)\b|(shop|gian hang|nguoi ban|nguoi mua|tai khoan|ca) nao|bao cao|tong hop|uu tien/;
/** True when an ADMIN asks about fraud across the platform (not about the one listing on screen). */
export function isPlatformTrustQuestion(text) {
  const t = T(text);
  if (/\bfc-\d{4}\b/.test(t) || /an toan san/.test(t)) return true;
  return FRAUD_WORDS.test(t) && SCOPE_WORDS.test(t);
}
const KEYWORD_DETECTORS = [
  [/thao tung danh gia|danh gia (ao|gia|mau)/, ['REVIEW_MANIPULATION', 'BRUSHING']], [/tu mua|day luot ban|brushing/, ['BRUSHING']],
  [/lua dao/, ['OFF_PLATFORM', 'NON_DELIVERY', 'COUNTERFEIT', 'FAKE_DISCOUNT', 'LINKED_ACCOUNTS']], [/hang gia|hang nhai/, ['COUNTERFEIT']],
  [/ngoai san|zalo/, ['OFF_PLATFORM']], [/ne phi|lach phi|phi ship/, ['FEE_EVASION']], [/giam gia ao/, ['FAKE_DISCOUNT']],
  [/khong giao|om tien/, ['NON_DELIVERY']], [/hoan tien|tra hang|lam dung/, ['REFUND_ABUSE']], [/lach lenh khoa|nhieu shop|lien ket|cung chu/, ['LINKED_ACCOUNTS']],
];
/** Rule-based answer to a listing question: open cases of the detectors the question mentions. */
export async function casesAnswer(question) {
  const t = T(question);
  const dets = [...new Set(KEYWORD_DETECTORS.filter(([re]) => re.test(t)).flatMap(([, d]) => d))];
  const cases = (await FraudCase.find({ status: { $in: ['NEW', 'REVIEWING'] }, ...(dets.length ? { detector: { $in: dets } } : {}) }).lean()).sort((a, b) => RANK[b.severity] - RANK[a.severity] || b.score - a.score);
  if (!cases.length) return `**🟢 Hiện không có ca đang mở thuộc nhóm${dets.length ? ` ${dets.map((d) => DETECTORS[d].label.toLowerCase()).join(', ')}` : ' nào'}.**`;
  return [`**${cases.some((c) => c.severity === 'CRITICAL') ? '🔴' : '🟠'} ${cases.length} ca đang mở${dets.length ? ` (${dets.map((d) => DETECTORS[d].label.toLowerCase()).join(', ')})` : ''}.**`, '',
    '| Ca | Đối tượng | Vấn đề | Mức | Ảnh hưởng |', '|---|---|---|---|---|',
    ...cases.slice(0, 15).map((c) => `| ${c.code} | ${c.entityLabel} | ${DETECTORS[c.detector]?.label} | ${ICON[c.severity]} ${c.severity} | ${impactShort(c)} |`),
    '', '_Xem bằng chứng và xử lý từng ca tại **Quản trị → An toàn sàn**._'].join('\n');
}

/** Chat-widget turn for an admin asking a platform-level fraud question: Trust & Safety agent, saved in the conversation. */
export async function runAdminTrustChat({ message, user, conversationId }) {
  let conv = conversationId ? await AiConversation.findOne({ _id: conversationId, userId: user._id }) : null;
  if (!conv) conv = await AiConversation.create({ userId: user._id, title: message.slice(0, 60) });
  await AiMessage.create({ conversationId: conv._id, role: 'user', content: message });
  const scan = await FraudScan.findOne().sort({ startedAt: -1 }).lean();
  let out;
  try { out = await askTrustAgent({ question: message, user, scan }); } catch (e) { logger.warn('Trust chat failed', { err: e.message }); out = { mode: 'rules', fallbackReason: e.code || 'ERROR' }; }
  if (out.mode !== 'ai') out.text = `${await casesAnswer(message)}\n\n_AI tạm không khả dụng (${out.fallbackReason}) — danh sách lấy trực tiếp từ kết quả quét._`;
  const saved = await AiMessage.create({ conversationId: conv._id, role: 'assistant', content: out.text, agents: ['trust'], intent: 'TRUST_SAFETY', cards: [] });
  await AiConversation.updateOne({ _id: conv._id }, { $set: { updatedAt: new Date() } });
  return { requestId: crypto.randomUUID(), conversationId: String(conv._id), message: { id: String(saved._id), role: 'assistant', content: out.text, agents: ['trust'], intent: 'TRUST_SAFETY', plan: [], cards: [], mode: out.mode, fallbackReason: out.fallbackReason } };
}
