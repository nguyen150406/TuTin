import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { config } from './config.js';
import { Product, MediaAsset } from './models/index.js';
import { router as shopRouter } from './routes/shop.js';
import { aiRouter } from './routes/ai.js';
import { sellerRouter, adminRouter } from './routes/admin.js';
import { returnsRouter } from './routes/returns.js';
import { tutinRouter } from './routes/tutin.js';
import { trustRouter, cronRouter } from './routes/trust.js';
import { errorHandler } from './middleware/auth.js';
import { CATEGORIES } from './seed/catalog.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const esc = (s = '') => String(s).replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' }[c]));

function productSvg(p) {
  const cat = CATEGORIES.find((c) => c.slug === p.categorySlug) || CATEGORIES[0];
  const initial = esc((p.brand || p.name || '?').slice(0, 2).toUpperCase());
  const label = esc((p.name || '').split(' ').slice(0, 4).join(' '));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" role="img" aria-label="Ảnh minh họa ${label}">
<rect width="400" height="400" fill="${cat.color}" opacity="0.12"/><rect x="40" y="40" width="320" height="320" rx="28" fill="${cat.color}" opacity="0.18"/>
<circle cx="200" cy="170" r="84" fill="${cat.color}"/><text x="200" y="190" font-family="Georgia,serif" font-size="56" font-weight="700" text-anchor="middle" fill="#fff">${initial}</text>
<text x="200" y="300" font-family="system-ui,sans-serif" font-size="20" text-anchor="middle" fill="#1f2937">${label}</text>
<text x="200" y="338" font-family="system-ui,sans-serif" font-size="14" text-anchor="middle" fill="#4b5563">Ảnh minh họa · Dữ liệu mô phỏng</text></svg>`;
}

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cors({ origin: (origin, cb) => cb(null, !origin || config.corsOrigins.includes(origin)), credentials: false }));
  app.use(express.json({ limit: '6mb' }));

  app.use('/api/v1/assets/images', express.static(path.resolve(here, '..', 'data', 'images'), { maxAge: '7d', fallthrough: true }));
  app.get('/api/v1/img/:sku.svg', async (req, res, next) => {
    try {
      const p = await Product.findOne({ sku: req.params.sku }).select('name brand categorySlug').lean();
      res.set('Content-Type', 'image/svg+xml').set('Cache-Control', 'public, max-age=86400').send(productSvg(p || { name: 'Sản phẩm', categorySlug: '' }));
    } catch (e) { next(e); }
  });
  app.get('/api/v1/media/:id', async (req, res, next) => {
    try {
      const m = /^[a-f0-9]{24}$/.test(req.params.id) ? await MediaAsset.findById(req.params.id).lean() : null;
      if (!m) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Không tìm thấy ảnh.' } });
      return res.set('Content-Type', m.mimeType).set('Cache-Control', 'public, max-age=604800, immutable').set('X-Content-Type-Options', 'nosniff').send(Buffer.from(m.data.buffer || m.data));
    } catch (e) { return next(e); }
  });
  app.use('/api/v1/ai', aiRouter);
  app.use('/api/v1/tutin', tutinRouter);
  app.use('/api/v1/returns', returnsRouter);
  app.use('/api/v1/seller', sellerRouter);
  app.use('/api/v1/admin/trust', trustRouter);
  app.use('/api/v1/cron', cronRouter);
  app.use('/api/v1/admin', adminRouter);
  app.use('/api/v1', shopRouter);
  app.use('/api', (_req, res) => res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Không tìm thấy endpoint.' } }));

  const dist = path.resolve(here, '..', '..', 'client', 'dist');
  if (config.serveClient && fs.existsSync(dist)) {
    app.use(express.static(dist));
    app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  }
  app.use(errorHandler);
  return app;
}
