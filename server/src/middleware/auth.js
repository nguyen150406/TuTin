import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { config } from '../config.js';
import { User } from '../models/index.js';
import { HttpError } from '../services/orders.js';
import { logger } from '../utils/logger.js';

export const signAccess = (user) => jwt.sign({ sub: String(user._id), role: user.role, typ: 'access' }, config.jwtSecret, { expiresIn: '2h' });
export const signRefresh = (user) => jwt.sign({ sub: String(user._id), typ: 'refresh' }, config.jwtSecret, { expiresIn: '30d' });
export const publicUser = (u) => ({ id: String(u._id), email: u.email, name: u.name, role: u.role, sellerId: u.sellerId ? String(u.sellerId) : undefined, budget: u.budget, isDemo: u.isSynthetic });

async function load(req) {
  const h = req.headers.authorization || '';
  if (!h.startsWith('Bearer ')) return null;
  try {
    const p = jwt.verify(h.slice(7), config.jwtSecret);
    if (p.typ !== 'access') return null;
    return await User.findById(p.sub);
  } catch { return null; }
}
export const authOptional = async (req, _res, next) => { try { req.user = await load(req); next(); } catch (e) { next(e); } };
export const authRequired = async (req, _res, next) => {
  if (req.user) return next(); // already authenticated earlier in the chain
  try { req.user = await load(req); if (!req.user) throw new HttpError(401, 'UNAUTHENTICATED', 'Cần đăng nhập.'); next(); } catch (e) { next(e); }
};
export const requireRole = (...roles) => (req, _res, next) => (roles.includes(req.user?.role) ? next() : next(new HttpError(403, 'FORBIDDEN', 'Bạn không có quyền thực hiện thao tác này.')));

/** Shopping (cart, checkout, orders, payments, returns) is for BUYER accounts only: seller and admin accounts cannot buy. */
const ROLE_HOME_TEXT = { seller: 'Tài khoản người bán chỉ dùng cho Kênh người bán', admin: 'Tài khoản quản trị chỉ dùng cho trang Quản trị' };
export const requireBuyer = (req, _res, next) => (req.user?.role === 'buyer' ? next() : next(new HttpError(403, 'ROLE_NOT_ALLOWED', `${ROLE_HOME_TEXT[req.user?.role] || 'Tài khoản này'} — không dùng để mua hàng. Hãy đăng nhập bằng tài khoản người mua.`)));

export const validate = (schema, source = 'body') => (req, _res, next) => {
  const r = schema.safeParse(req[source]);
  if (!r.success) return next(new HttpError(400, 'VALIDATION_ERROR', 'Dữ liệu không hợp lệ.', r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }))));
  req[source === 'query' ? 'q' : source] = r.data;
  return next();
};

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, _next) {
  if (err instanceof z.ZodError) err = new HttpError(400, 'VALIDATION_ERROR', 'Dữ liệu không hợp lệ.', err.issues);
  if (err?.name === 'CastError') err = new HttpError(400, 'INVALID_ID', 'ID không hợp lệ.');
  if (err?.code === 11000) err = new HttpError(409, 'DUPLICATE', 'Dữ liệu đã tồn tại.');
  const status = err.status || err.httpStatus || 500;
  if (status >= 500) logger.error('Unhandled error', { path: req.path, msg: err.message, stack: err.stack?.split('\n').slice(0, 3).join(' | ') });
  res.status(status).json({ error: { code: err.code || 'INTERNAL_ERROR', message: status >= 500 && !err.httpStatus ? 'Lỗi máy chủ nội bộ.' : err.message, details: err.details, retryable: err.retryable } });
}
