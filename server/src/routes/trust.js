// Trust & Safety API (admin only) + the scheduled self-check endpoint (Vercel Cron / external scheduler).
import crypto from 'node:crypto';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { FraudCase, FraudScan } from '../models/index.js';
import { authRequired, requireRole, validate } from '../middleware/auth.js';
import { HttpError } from '../services/orders.js';
import { runFraudScan, applyCaseAction, trustOverview, caseDetail, caseListItem, ACTIONS } from '../services/fraud-scan.js';
import { buildTrustReport, askTrustAgent } from '../ai/trust-agent.js';
import { config } from '../config.js';

export const trustRouter = Router();
export const cronRouter = Router();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const scanWithReport = (opts) => runFraudScan({ ...opts, report: (scan) => buildTrustReport(scan) });

trustRouter.use(authRequired, requireRole('admin'));

trustRouter.get('/overview', wrap(async (_req, res) => res.json(await trustOverview())));
trustRouter.get('/badge', wrap(async (_req, res) => res.json({ newCases: await FraudCase.countDocuments({ status: 'NEW' }), critical: await FraudCase.countDocuments({ status: { $in: ['NEW', 'REVIEWING'] }, severity: 'CRITICAL' }) })));

const listQuery = z.object({
  status: z.enum(['OPEN', 'NEW', 'REVIEWING', 'ACTIONED', 'DISMISSED', 'ALL']).default('OPEN'),
  severity: z.enum(['CRITICAL', 'HIGH', 'MEDIUM']).optional(),
  detector: z.string().max(40).optional(),
});
trustRouter.get('/cases', validate(listQuery, 'query'), wrap(async (req, res) => {
  const q = req.q;
  const filter = {};
  if (q.status === 'OPEN') filter.status = { $in: ['NEW', 'REVIEWING'] };
  else if (q.status !== 'ALL') filter.status = q.status;
  if (q.severity) filter.severity = q.severity;
  if (q.detector) filter.detector = q.detector;
  const items = await FraudCase.find(filter, '-evidence -history -signals').lean();
  const rank = { CRITICAL: 3, HIGH: 2, MEDIUM: 1 };
  items.sort((a, b) => Number(b.status === 'NEW') - Number(a.status === 'NEW') || rank[b.severity] - rank[a.severity] || b.score - a.score);
  res.json({ items: items.map(caseListItem) });
}));
trustRouter.get('/cases/:code', wrap(async (req, res) => {
  const c = /^FC-\d{4}$/.test(req.params.code) ? await caseDetail(req.params.code) : null;
  if (!c) throw new HttpError(404, 'NOT_FOUND', 'Không tìm thấy ca.');
  res.json(c);
}));
trustRouter.post('/cases/:code/action', validate(z.object({ action: z.enum(Object.keys(ACTIONS)), note: z.string().max(600).default(''), confirm: z.literal(true) })), wrap(async (req, res) => {
  res.json(await applyCaseAction({ code: req.params.code, action: req.body.action, note: req.body.note, admin: req.user }));
}));

trustRouter.post('/scan', rateLimit({ windowMs: 60000, limit: 4, standardHeaders: true, legacyHeaders: false }), wrap(async (req, res) => {
  const scan = await scanWithReport({ trigger: 'MANUAL', userId: req.user._id });
  res.json({ scanId: String(scan._id), stats: scan.stats, newCaseCodes: scan.newCaseCodes, escalatedCaseCodes: scan.escalatedCaseCodes, report: scan.report });
}));
trustRouter.get('/scans', wrap(async (_req, res) => res.json({ items: (await FraudScan.find({}, 'trigger startedAt durationMs stats report.mode evaluation.precision evaluation.recall newCaseCodes escalatedCaseCodes').sort({ startedAt: -1 }).limit(15).lean()) })));
trustRouter.post('/ask', rateLimit({ windowMs: 60000, limit: config.ai.chatRatePerMinute, standardHeaders: true, legacyHeaders: false }), validate(z.object({ question: z.string().trim().min(3).max(800) })), wrap(async (req, res) => {
  const scan = await FraudScan.findOne().sort({ startedAt: -1 }).lean();
  res.json(await askTrustAgent({ question: req.body.question, user: req.user, scan }));
}));

// ---- scheduled self-check: Vercel Cron calls GET with "Authorization: Bearer <CRON_SECRET>" ----
const secretOk = (h = '') => {
  const want = config.trust.cronSecret;
  if (!want) return false;
  const a = Buffer.from(h); const b = Buffer.from(`Bearer ${want}`);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};
cronRouter.get('/fraud-scan', wrap(async (req, res) => {
  if (!config.trust.cronSecret) throw new HttpError(503, 'CRON_NOT_CONFIGURED', 'Chưa cấu hình CRON_SECRET.');
  if (!secretOk(req.headers.authorization)) throw new HttpError(401, 'UNAUTHENTICATED', 'Sai khóa cron.');
  const scan = await scanWithReport({ trigger: 'CRON' });
  res.json({ ok: true, scanId: String(scan._id), stats: scan.stats, reportMode: scan.report?.mode, alert: scan.alert });
}));

/** Long-running server only: periodic self-check every N minutes (FRAUD_SCAN_INTERVAL_MINUTES), plus one scan at boot if none exists. */
export function startTrustScheduler(log) {
  const kick = (trigger) => scanWithReport({ trigger }).then((s) => log.info('Trust & Safety scan done', { trigger, findings: s.stats?.findings, newCases: s.stats?.newCases, report: s.report?.mode })).catch((e) => log.warn('Trust & Safety scan failed', { err: e.message }));
  FraudScan.estimatedDocumentCount().then((n) => { if (!n) kick('CRON'); }).catch(() => {});
  const mins = config.trust.scanIntervalMinutes;
  if (mins > 0) setInterval(() => kick('CRON'), mins * 60000).unref();
}
