// Trust & Safety scan: run the detectors, turn findings into durable cases (new / escalated / reopened / cleared),
// score the run against the synthetic ground truth, ask the agent for a report, optionally alert a webhook.
// Admin actions on cases live here too — the agent can only RECOMMEND them; an admin must click and confirm.
import { FraudCase, FraudScan, FraudGroundTruth, Seller, Listing, User, audit } from '../models/index.js';
import { loadWorld, detectAll, DETECTORS, SEVERITY_RANK, WINDOW_DAYS } from './fraud-detect.js';
import { refreshFraudLabDates } from '../seed/fraud-lab.js';
import { HttpError } from './orders.js';
import { config } from '../config.js';
import { logger } from '../utils/logger.js';

const vnd = (n) => `${Math.round(n || 0).toLocaleString('vi-VN')}đ`;

export const ACTIONS = {
  REVIEWING: { label: 'Đánh dấu đang xem xét', status: 'REVIEWING' },
  PAUSE_LISTINGS: { label: 'Tạm ẩn toàn bộ niêm yết', status: 'ACTIONED', entity: 'SELLER' },
  HOLD_PAYOUT: { label: 'Tạm giữ tiền thanh toán cho shop', status: 'ACTIONED', entity: 'SELLER' },
  REQUIRE_KYC: { label: 'Yêu cầu xác minh lại danh tính', status: 'ACTIONED', entity: 'SELLER' },
  SUSPEND_SELLER: { label: 'Tạm ngưng gian hàng (ẩn niêm yết + giữ tiền)', status: 'ACTIONED', entity: 'SELLER' },
  RESTRICT_RETURNS: { label: 'Tạm chặn gửi yêu cầu trả hàng', status: 'ACTIONED', entity: 'USER' },
  RESOLVE: { label: 'Đã xử lý xong (không thao tác thêm)', status: 'ACTIONED' },
  DISMISS: { label: 'Báo nhầm — bỏ qua', status: 'DISMISSED', needsNote: true },
};

const caseSeq = async () => {
  const last = await FraudCase.findOne({}, 'code').sort({ code: -1 }).lean();
  return last ? Number(last.code.slice(3)) : 0;
};

/** Score the run against the answer key (synthetic lab + labelled base-seed sellers). */
export async function evaluate(findings) {
  const truth = await FraudGroundTruth.find().lean();
  // a problem the admin already acted on (shop paused, money held…) may no longer show up — it still counts as caught
  const actioned = await FraudCase.find({ status: 'ACTIONED' }, 'detector entityId relatedSellerIds').lean();
  const about = (id) => (f) => String(f.entityId) === String(id) || (f.relatedSellerIds || []).some((x) => String(x) === String(id));
  const rows = truth.map((t) => {
    const hits = findings.filter(about(t.entityId));
    const detectors = [...new Set(hits.map((h) => h.detector))];
    const handled = actioned.filter(about(t.entityId)).some((c) => t.expectedDetectors.includes(c.detector));
    const outcome = t.label === 'FRAUD' ? (detectors.some((d) => t.expectedDetectors.includes(d)) || handled ? 'TP' : 'FN') : (hits.length ? 'FP' : 'TN');
    return { entityCode: t.entityCode, entityType: t.entityType, label: t.label, scenario: t.scenario, source: t.source, expected: t.expectedDetectors, detected: detectors, handled, outcome, note: t.note };
  });
  const n = (o) => rows.filter((r) => r.outcome === o).length;
  const tp = n('TP'); const fp = n('FP'); const fn = n('FN'); const tn = n('TN');
  const known = new Set(truth.map((t) => String(t.entityId)));
  const outside = findings.filter((f) => !known.has(String(f.entityId)) && !f.relatedSellerIds.some((x) => known.has(String(x))));
  return {
    tp, fp, fn, tn, precision: tp + fp ? tp / (tp + fp) : null, recall: tp + fn ? tp / (tp + fn) : null,
    outsideAnswerKey: outside.map((f) => ({ detector: f.detector, entity: f.entityLabel, severity: f.severity })),
    rows: rows.sort((a, b) => ['FN', 'FP', 'TP', 'TN'].indexOf(a.outcome) - ['FN', 'FP', 'TP', 'TN'].indexOf(b.outcome)),
    note: 'Chỉ đo trên dữ liệu MÔ PHỎNG có đáp án (fraud lab + kịch bản gắn nhãn của seed gốc). Ngưỡng phát hiện được thiết kế cùng bộ dữ liệu này, nên con số thực tế trên dữ liệu thật sẽ thấp hơn.',
  };
}

/** Upsert findings into cases. Returns { newCodes, escalatedCodes, reopenedCodes, cleared }. */
async function syncCases(findings, scanId, now) {
  const existing = new Map((await FraudCase.find({ key: { $in: findings.map((f) => f.key) } }).lean()).map((c) => [c.key, c]));
  let seq = await caseSeq();
  const newCodes = []; const escalatedCodes = []; const reopenedCodes = [];
  for (const f of findings) {
    const fields = { detector: f.detector, entityType: f.entityType, entityId: f.entityId, entityLabel: f.entityLabel, relatedSellerIds: f.relatedSellerIds, severity: f.severity, score: f.score, title: f.title, summary: f.summary, signals: f.signals, evidence: f.evidence, impact: f.impact, recommendedActions: f.recommendedActions, stillDetected: true, lastSeenAt: now, lastScanId: scanId, isSynthetic: true };
    const old = existing.get(f.key);
    if (!old) {
      const code = `FC-${String(++seq).padStart(4, '0')}`;
      await FraudCase.create({ ...fields, code, key: f.key, status: 'NEW', firstSeenAt: now, history: [{ at: now, actor: 'AGENT', action: 'DETECTED', note: `${f.severity} — ${f.summary.slice(0, 300)}` }] });
      newCodes.push(code);
      continue;
    }
    const up = SEVERITY_RANK[f.severity] > SEVERITY_RANK[old.severity];
    const hist = [];
    const set = { ...fields };
    if (up) { set.escalatedAt = now; escalatedCodes.push(old.code); hist.push({ at: now, actor: 'AGENT', action: 'ESCALATED', note: `${old.severity} → ${f.severity}` }); }
    // an admin decision is respected unless the problem got WORSE (or came back after being cleared)
    if (['DISMISSED', 'ACTIONED'].includes(old.status) && (up || !old.stillDetected)) { set.status = 'NEW'; reopenedCodes.push(old.code); hist.push({ at: now, actor: 'AGENT', action: 'REOPENED', note: up ? 'Mức độ tăng sau khi đã xử lý/bỏ qua.' : 'Tín hiệu xuất hiện trở lại.' }); }
    else if (!old.stillDetected) hist.push({ at: now, actor: 'AGENT', action: 'DETECTED_AGAIN', note: 'Tín hiệu xuất hiện trở lại.' });
    await FraudCase.updateOne({ _id: old._id }, { $set: set, ...(hist.length ? { $push: { history: { $each: hist } } } : {}) });
  }
  const keys = findings.map((f) => f.key);
  const gone = await FraudCase.find({ key: { $nin: keys }, stillDetected: true }, '_id').lean();
  if (gone.length) await FraudCase.updateMany({ _id: { $in: gone.map((g) => g._id) } }, { $set: { stillDetected: false }, $push: { history: { at: now, actor: 'AGENT', action: 'CLEARED', note: 'Lần quét này không còn thấy tín hiệu.' } } });
  return { newCodes, escalatedCodes, reopenedCodes, cleared: gone.length };
}

async function sendAlert(scan, cases) {
  const url = config.trust.alertWebhookUrl;
  const urgent = cases.filter((c) => ['HIGH', 'CRITICAL'].includes(c.severity));
  if (!url || !urgent.length) return { sent: false };
  const text = [`TrustMart — An toàn sàn: ${urgent.length} ca mới/nặng thêm cần xem (${new Date(scan.startedAt).toLocaleString('vi-VN')})`, ...urgent.slice(0, 8).map((c) => `• [${c.severity}] ${c.code} ${c.title} — ${c.entityLabel}`)].join('\n');
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, content: text }), signal: AbortSignal.timeout(5000) });
    return { sent: r.ok, error: r.ok ? undefined : `HTTP ${r.status}` };
  } catch (e) { return { sent: false, error: String(e.message || e).slice(0, 120) }; }
}

let running = null;
export const scanRunning = () => Boolean(running);

/**
 * One full self-check of the platform. `report(scan)` builds the admin report (AI agent with a rule-based fallback);
 * it is injected to keep this module free of AI imports.
 */
export async function runFraudScan({ trigger = 'MANUAL', userId, now = new Date(), report } = {}) {
  if (running) throw new HttpError(409, 'SCAN_RUNNING', 'Một lượt quét đang chạy. Vui lòng đợi kết quả.');
  running = (async () => {
    const startedAt = new Date();
    await refreshFraudLabDates({ now }).catch((e) => logger.warn('fraud lab date refresh failed', { err: e.message }));
    const world = await loadWorld(now);
    const findings = detectAll(world);
    const scan = await FraudScan.create({ trigger, triggeredBy: userId, startedAt, windowDays: WINDOW_DAYS });
    const sync = await syncCases(findings, scan._id, now);
    const evaluation = await evaluate(findings);
    const open = await FraudCase.countDocuments({ status: { $in: ['NEW', 'REVIEWING'] } });
    scan.stats = { ...world.counts, findings: findings.length, newCases: sync.newCodes.length, escalated: sync.escalatedCodes.length, reopened: sync.reopenedCodes.length, cleared: sync.cleared, open,
      bySeverity: Object.fromEntries(['CRITICAL', 'HIGH', 'MEDIUM'].map((s) => [s, findings.filter((f) => f.severity === s).length])) };
    scan.newCaseCodes = sync.newCodes; scan.escalatedCaseCodes = [...new Set([...sync.escalatedCodes, ...sync.reopenedCodes])];
    scan.evaluation = evaluation;
    await scan.save();
    if (report) {
      try { scan.report = await report(scan); } catch (e) { logger.error('trust report failed', { err: e.message }); scan.report = { mode: 'error', text: 'Không tạo được báo cáo cho lượt quét này.', fallbackReason: e.code || 'REPORT_ERROR' }; }
    }
    const fresh = await FraudCase.find({ code: { $in: [...scan.newCaseCodes, ...scan.escalatedCaseCodes] } }, 'code severity title entityLabel').lean();
    scan.alert = await sendAlert(scan, fresh);
    scan.finishedAt = new Date(); scan.durationMs = scan.finishedAt - startedAt;
    await scan.save();
    await audit(userId, 'FRAUD_SCAN', 'FraudScan', scan._id, { trigger, findings: findings.length, newCases: sync.newCodes.length, escalated: sync.escalatedCodes.length });
    return scan.toObject();
  })();
  try { return await running; } finally { running = null; }
}

// ---------------------------------------------------------------- admin actions
/** Apply an admin decision to a case. Seller actions apply to the case's shop AND its linked live shops. */
export async function applyCaseAction({ code, action, note = '', admin }) {
  const def = ACTIONS[action];
  if (!def) throw new HttpError(400, 'UNKNOWN_ACTION', 'Thao tác không hợp lệ.');
  const c = await FraudCase.findOne({ code });
  if (!c) throw new HttpError(404, 'NOT_FOUND', 'Không tìm thấy ca.');
  if (def.entity && def.entity !== c.entityType) throw new HttpError(400, 'ACTION_NOT_APPLICABLE', `Thao tác "${def.label}" không áp dụng cho ${c.entityType === 'USER' ? 'người mua' : 'gian hàng'}.`);
  if (def.needsNote && note.trim().length < 5) throw new HttpError(400, 'NOTE_REQUIRED', 'Hãy ghi lý do (ít nhất 5 ký tự) để agent học từ trường hợp báo nhầm.');
  const sellerIds = c.entityType === 'SELLER' ? [c.entityId, ...(c.relatedSellerIds || [])] : [];
  const live = sellerIds.length ? (await Seller.find({ _id: { $in: sellerIds }, status: { $ne: 'BANNED' } }, '_id').lean()).map((s) => s._id) : [];
  const effect = {};
  const reason = `${c.code}: ${c.title}`;
  if (action === 'PAUSE_LISTINGS' || action === 'SUSPEND_SELLER') effect.listingsPaused = (await Listing.updateMany({ sellerId: { $in: live }, status: 'ACTIVE' }, { $set: { status: 'PAUSED' } })).modifiedCount;
  if (action === 'HOLD_PAYOUT' || action === 'SUSPEND_SELLER') effect.payoutHeld = (await Seller.updateMany({ _id: { $in: live } }, { $set: { payoutHold: true, payoutHoldReason: reason } })).modifiedCount;
  if (action === 'SUSPEND_SELLER') effect.suspended = (await Seller.updateMany({ _id: { $in: live } }, { $set: { status: 'SUSPENDED' } })).modifiedCount;
  if (action === 'REQUIRE_KYC') effect.kycRequested = (await Seller.updateMany({ _id: { $in: live } }, { $set: { verificationStatus: 'PENDING' } })).modifiedCount;
  if (action === 'RESTRICT_RETURNS') effect.returnsRestricted = (await User.updateOne({ _id: c.entityId }, { $set: { returnsRestricted: true } })).modifiedCount;
  c.status = def.status;
  c.history.push({ at: new Date(), actor: admin.email || String(admin._id), action, note: [def.label, note.trim()].filter(Boolean).join(' — ').slice(0, 600) });
  await c.save();
  await audit(admin._id, `FRAUD_CASE_${action}`, 'FraudCase', c.code, { note: note.slice(0, 300), effect, entity: c.entityLabel });
  return { case: c.toObject(), effect };
}

// ---------------------------------------------------------------- read models
export const caseListItem = (c) => ({ code: c.code, detector: c.detector, detectorLabel: DETECTORS[c.detector]?.label, entityType: c.entityType, entityLabel: c.entityLabel, severity: c.severity, score: c.score, summary: c.summary, impact: c.impact, status: c.status, stillDetected: c.stillDetected, firstSeenAt: c.firstSeenAt, lastSeenAt: c.lastSeenAt, escalatedAt: c.escalatedAt });

export async function trustOverview() {
  const [latest, byStatus, openCases] = await Promise.all([
    FraudScan.findOne().sort({ startedAt: -1 }).lean(),
    FraudCase.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]),
    FraudCase.find({ status: { $in: ['NEW', 'REVIEWING'] } }, 'severity impact').lean(),
  ]);
  const sum = (k) => openCases.reduce((n, c) => n + (c.impact?.[k] || 0), 0);
  return {
    scanning: scanRunning(), latestScan: latest ? { id: String(latest._id), trigger: latest.trigger, startedAt: latest.startedAt, durationMs: latest.durationMs, stats: latest.stats, newCaseCodes: latest.newCaseCodes, escalatedCaseCodes: latest.escalatedCaseCodes, report: latest.report, evaluation: latest.evaluation, alert: latest.alert } : null,
    byStatus: Object.fromEntries(byStatus.map((x) => [x._id, x.n])),
    open: { total: openCases.length, critical: openCases.filter((c) => c.severity === 'CRITICAL').length, high: openCases.filter((c) => c.severity === 'HIGH').length, revenueLossVnd: sum('revenueLossVnd'), refundExposureVnd: sum('refundExposureVnd'), fakeGmvVnd: sum('fakeGmvVnd') },
    detectors: DETECTORS, actions: Object.fromEntries(Object.entries(ACTIONS).map(([k, v]) => [k, { label: v.label, entity: v.entity, needsNote: Boolean(v.needsNote) }])),
    platformFeeRate: config.platformFeeRate,
  };
}

export async function caseDetail(code) {
  const c = await FraudCase.findOne({ code }).lean();
  if (!c) return null;
  let entity = null;
  if (c.entityType === 'SELLER') {
    const ids = [c.entityId, ...(c.relatedSellerIds || [])];
    const sellers = await Seller.find({ _id: { $in: ids } }, 'code displayName status verificationStatus joinedAt payoutHold completedOrderCount').lean();
    const counts = await Listing.aggregate([{ $match: { sellerId: { $in: ids } } }, { $group: { _id: { s: '$sellerId', st: '$status' }, n: { $sum: 1 } } }]);
    entity = { sellers: sellers.map((s) => ({ ...s, id: String(s._id), isPrimary: String(s._id) === String(c.entityId), listings: Object.fromEntries(counts.filter((x) => String(x._id.s) === String(s._id)).map((x) => [x._id.st, x.n])) })) };
  } else {
    const u = await User.findById(c.entityId, 'email name returnsRestricted createdAt').lean();
    entity = { user: u && { id: String(u._id), email: u.email, name: u.name, returnsRestricted: u.returnsRestricted } };
  }
  const others = await FraudCase.find({ code: { $ne: c.code }, $or: [{ entityId: c.entityId }, { relatedSellerIds: c.entityId }, ...(c.relatedSellerIds?.length ? [{ entityId: { $in: c.relatedSellerIds } }] : [])] }, 'code detector severity status').lean();
  return { ...c, id: String(c._id), detectorMeta: DETECTORS[c.detector], entity, relatedCases: others, impactText: [c.impact?.revenueLossVnd && `mất phí ~${vnd(c.impact.revenueLossVnd)}`, c.impact?.refundExposureVnd && `rủi ro hoàn ~${vnd(c.impact.refundExposureVnd)}`, c.impact?.fakeGmvVnd && `doanh số ảo ~${vnd(c.impact.fakeGmvVnd)}`].filter(Boolean).join(' · ') };
}
