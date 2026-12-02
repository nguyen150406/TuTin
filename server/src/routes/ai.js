import { Router } from 'express';
import { z } from 'zod';
import rateLimit from 'express-rate-limit';
import { config } from '../config.js';
import { AiConversation, AiMessage } from '../models/index.js';
import { authOptional, authRequired, validate } from '../middleware/auth.js';
import { runChat } from '../ai/runner.js';
import { runAdminTrustChat } from '../ai/trust-agent.js';
import { HttpError } from '../services/orders.js';
import { isId } from '../services/catalog.js';

export const aiRouter = Router();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const chatLimiter = rateLimit({
  windowMs: 60_000, limit: config.env === 'test' ? 1000 : config.ai.chatRatePerMinute, standardHeaders: true, legacyHeaders: false,
  keyGenerator: (req) => (req.user ? `u:${req.user._id}` : `ip:${req.ip}`),
  message: { error: { code: 'RATE_LIMITED', message: 'Bạn đang gửi quá nhanh. Vui lòng chờ một chút rồi thử lại.', retryable: true } },
});

const chatSchema = z.object({
  message: z.string().trim().min(1).max(1500),
  conversationId: z.string().optional(),
  context: z.object({ productId: z.string().optional(), listingId: z.string().optional(), sellerId: z.string().optional(), reportId: z.string().optional(), orderId: z.string().optional() }).optional(),
  image: z.object({ mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']), data: z.string().min(100).max(5_500_000).regex(/^[A-Za-z0-9+/]+={0,2}$/) }).optional(),
});

// verify the bytes really are the declared image type (never trust the client-declared MIME)
const MAGIC = {
  'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/png': (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  'image/webp': (b) => b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP',
};
export const imageOk = (img) => { try { return MAGIC[img.mimeType](Buffer.from(img.data.slice(0, 64), 'base64')); } catch { return false; } };

aiRouter.post('/chat', authOptional, chatLimiter, validate(chatSchema), wrap(async (req, res) => {
  const { message, conversationId, context, image } = req.body;
  if (image && !imageOk(image)) return res.status(400).json({ error: { code: 'INVALID_IMAGE', message: 'Ảnh không hợp lệ hoặc không đúng định dạng JPEG/PNG/WebP.' } });
  // each role has its own assistant: buyers/guests -> shopping agents, admins -> Trust & Safety agent, sellers -> Seller Copilot (/seller/ai/chat)
  if (req.user?.role === 'seller') throw new HttpError(403, 'ROLE_NOT_ALLOWED', 'Tài khoản người bán dùng Trợ lý AI trong Kênh người bán (không dùng trợ lý mua sắm).');
  if (req.user?.role === 'admin') return res.json(await runAdminTrustChat({ message, user: req.user, conversationId: isId(conversationId) ? conversationId : undefined }));
  try {
    const out = await runChat({ message, userId: req.user?._id, role: req.user?.role, conversationId: isId(conversationId) ? conversationId : undefined, pageContext: context, image });
    res.json(out);
  } catch (e) {
    if (e.code && e.httpStatus) return res.status(e.httpStatus).json({ error: { code: e.code, message: e.message, retryable: Boolean(e.retryable), stage: e.stage }, conversationId: e.conversationId, requestId: e.requestId });
    throw e;
  }
}));

aiRouter.get('/conversations', authRequired, wrap(async (req, res) => {
  const items = await AiConversation.find({ userId: req.user._id, channel: { $ne: 'seller' } }).sort({ updatedAt: -1 }).limit(30).lean();
  res.json({ items: items.map((c) => ({ id: String(c._id), title: c.title, updatedAt: c.updatedAt })) });
}));
aiRouter.get('/conversations/:id', authRequired, wrap(async (req, res) => {
  const c = isId(req.params.id) ? await AiConversation.findOne({ _id: req.params.id, userId: req.user._id }).lean() : null;
  if (!c) throw new HttpError(404, 'CONVERSATION_NOT_FOUND', 'Không tìm thấy cuộc trò chuyện.');
  const msgs = await AiMessage.find({ conversationId: c._id }).sort({ createdAt: 1 }).lean();
  res.json({ id: String(c._id), title: c.title, messages: msgs.map((m) => ({ id: String(m._id), role: m.role, content: m.content, agents: m.agents, intent: m.intent, cards: m.cards, error: m.error, createdAt: m.createdAt })) });
}));
