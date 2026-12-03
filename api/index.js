// Vercel serverless entry: the same Express app, backed by MongoDB Atlas (MONGODB_URI is required here).
import { createApp } from '../server/src/app.js';
import { connectDb } from '../server/src/db.js';
import { config } from '../server/src/config.js';
import { mongoose } from '../server/src/models/index.js';
import { syncChoMau } from '../server/src/tutin/catalog.js';

const app = createApp();
let ready = null;

export default async function handler(req, res) {
  try {
    if (!config.mongodbUri) throw new Error('MONGODB_URI is not set');
    if (mongoose.connection.readyState !== 1) {
      ready ||= connectDb(config).then(() => Promise.all(Object.values(mongoose.models).map((m) => m.init())))
        .then(() => (process.env.TUTIN_CATALOG === 'off' ? null : syncChoMau().catch((e) => console.warn('Chợ Mẫu sync failed:', e.message)))).catch((e) => { ready = null; throw e; });
      await ready;
    }
  } catch (err) {
    console.error('DB connect failed:', err.message);
    res.statusCode = 503;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.end(JSON.stringify({ error: { code: 'DATABASE_UNAVAILABLE', message: 'Cơ sở dữ liệu chưa sẵn sàng. Kiểm tra MONGODB_URI và Network Access của MongoDB Atlas.', retryable: true } }));
  }
  return app(req, res);
}
