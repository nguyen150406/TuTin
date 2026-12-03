// POST /api/v1/tutin/chat – trợ lý TuTin chạy bằng luật (0 token) trên dữ liệu thật của TrustMart.
// Câu TuTin chưa lo được (chính sách riêng của sàn, kiểm link ngoài sàn, câu lạ) trả fallback=true để trình duyệt hỏi tiếp trợ lý AI /ai/chat.
// Hồ sơ số đo và hạn mức danh mục ở trên máy người dùng, gửi kèm từng lượt; máy chủ không lưu, không ghi log nội dung tin nhắn.
import { Router } from 'express';
import { z } from 'zod';
import rateLimit from 'express-rate-limit';
import { config } from '../config.js';
import { authOptional, validate } from '../middleware/auth.js';
import { HttpError } from '../services/orders.js';
import { runTutin } from '../tutin/bridge.js';

export const tutinRouter = Router();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const limiter = rateLimit({
  windowMs: 60_000, limit: config.env === 'test' ? 1000 : 40, standardHeaders: true, legacyHeaders: false,
  keyGenerator: (req) => (req.user ? `u:${req.user._id}` : `ip:${req.ip}`),
  message: { error: { code: 'RATE_LIMITED', message: 'Bạn đang gửi quá nhanh. Vui lòng chờ một chút rồi thử lại.', retryable: true } },
});

const body = z.object({
  message: z.string().trim().min(1).max(1500),
  history: z.array(z.object({ role: z.enum(['user', 'assistant']), text: z.string().max(1200) })).max(8).optional(),
  memory: z.record(z.unknown()).optional(),
  profile: z.record(z.unknown()).optional(),
  budget: z.object({ monthly: z.number().int().optional(), cats: z.record(z.number().int()).optional(), warn_pct: z.number().int().optional() }).optional(),
  where: z.object({ path: z.string().max(200).optional(), listingId: z.string().max(24).optional(), orderId: z.string().max(24).optional() }).optional(),
});

tutinRouter.post('/chat', authOptional, limiter, validate(body), wrap(async (req, res) => {
  if (req.user && req.user.role !== 'buyer') throw new HttpError(403, 'ROLE_NOT_ALLOWED', 'TuTin là trợ lý mua sắm cho tài khoản người mua.');
  const r = await runTutin({ user: req.user, body: req.body, aiEnabled: Boolean(config.ai.apiKey) });
  if (r.error) throw new HttpError(400, 'VALIDATION_ERROR', 'Tin nhắn không hợp lệ.');
  res.set('Cache-Control', 'no-store').json(r);
}));
