import { Router } from 'express';
import { z } from 'zod';
import { Order, ReturnRequest } from '../models/index.js';
import { authRequired, validate } from '../middleware/auth.js';
import { HttpError } from '../services/orders.js';
import { isId } from '../services/catalog.js';
import { REASON_CODES, REASONS, RETURN_WINDOW_DAYS, REFUND_LABEL, STATUS_LABEL, STEP_NAMES, advanceReturn, createReturn, describeOrder, previewReturn, serializeReturn } from '../services/returns.js';

export const returnsRouter = Router();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
returnsRouter.use(authRequired);

returnsRouter.get('/reasons', (_req, res) => res.json({ windowDays: RETURN_WINDOW_DAYS, label: REFUND_LABEL, items: REASON_CODES.map((c) => ({ code: c, ...REASONS[c] })) }));

// Orders with per-item "can I return this now?" so the UI can show only valid choices
returnsRouter.get('/eligible-orders', wrap(async (req, res) => {
  const orders = await Order.find({ userId: req.user._id, status: { $in: ['PAID', 'COMPLETED', 'REFUNDED'] } }).sort({ placedAt: -1 }).limit(20);
  res.json({ items: await Promise.all(orders.map((o) => describeOrder(o))) });
}));

const previewBody = z.object({ orderId: z.string().min(1), itemId: z.string().optional(), quantity: z.number().int().min(1).max(50).default(1), reasonCode: z.enum(REASON_CODES), reasonDetail: z.string().max(500).optional() });
returnsRouter.post('/preview', validate(previewBody), wrap(async (req, res) => {
  const p = await previewReturn(req.user._id, { orderRef: req.body.orderId, itemRef: req.body.itemId, quantity: req.body.quantity, reasonCode: req.body.reasonCode, reasonDetail: req.body.reasonDetail });
  res.json(p);
}));

returnsRouter.post('/', validate(previewBody.extend({ itemId: z.string().min(1), confirm: z.literal(true), confirmToken: z.string().min(10), idempotencyKey: z.string().min(8).max(100) })), wrap(async (req, res) => {
  const { request, replayed } = await createReturn(req.user._id, { ...req.body, via: req.body.via === 'AI_ASSISTANT' ? 'AI_ASSISTANT' : 'UI' });
  res.status(replayed ? 200 : 201).json({ request: serializeReturn(request), replayed });
}));

returnsRouter.get('/', wrap(async (req, res) => {
  const rows = await ReturnRequest.find({ userId: req.user._id }).sort({ createdAt: -1 }).limit(50);
  res.json({ items: rows.map(serializeReturn) });
}));
returnsRouter.get('/:id', wrap(async (req, res) => {
  const r = isId(req.params.id) ? await ReturnRequest.findOne({ _id: req.params.id, userId: req.user._id }) : null;
  if (!r) throw new HttpError(404, 'RETURN_NOT_FOUND', 'Không tìm thấy yêu cầu trả hàng.');
  res.json({ request: serializeReturn(r), statusLabels: STATUS_LABEL });
}));
returnsRouter.post('/:id/:step', validate(z.object({ confirm: z.boolean().optional() })), wrap(async (req, res) => {
  if (!STEP_NAMES.includes(req.params.step)) throw new HttpError(404, 'NOT_FOUND', 'Bước không tồn tại.');
  const r = await advanceReturn(req.user._id, req.params.id, req.params.step, req.body.confirm);
  res.json({ request: serializeReturn(r.request), alreadyApplied: r.alreadyApplied });
}));
