import { config } from './config.js';
import { connectDb } from './db.js';
import { createApp } from './app.js';
import { logger } from './utils/logger.js';
import { seedIfEmpty, ensureDemoUsers } from './seed/import.js';
import { generateDataset, writeDataset, SEED_DIR } from './seed/generate.js';
import { mongoose } from './models/index.js';
import { startTrustScheduler } from './routes/trust.js';
import fs from 'node:fs';
import { syncChoMau } from './tutin/catalog.js';

if (config.isProd && !config.jwtSecret) { console.error('JWT_SECRET is required in production.'); process.exit(1); }

try {
  await connectDb(config);
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  if (config.autoSeed) {
    if (!fs.existsSync(`${SEED_DIR}/products.csv`)) writeDataset(SEED_DIR, generateDataset());
    const counts = await seedIfEmpty(SEED_DIR);
    if (counts) logger.info('Seeded demo data (database was empty)', counts);
    else await ensureDemoUsers().catch((e) => logger.warn('ensureDemoUsers failed', { err: e.message }));
  }
  if (process.env.TUTIN_CATALOG !== 'off') { // TuTin assistant: put the Chợ Mẫu catalogue (real product data, fictional shops) into the store
    const cm = await syncChoMau().catch((e) => { logger.warn('Chợ Mẫu catalogue sync failed', { err: e.message }); return null; });
    if (cm) logger.info('Synced Chợ Mẫu catalogue for TuTin', cm);
  }
  const app = createApp();
  startTrustScheduler(logger); // Trust & Safety self-check: first scan at boot if none yet, then every FRAUD_SCAN_INTERVAL_MINUTES
  app.listen(config.port, () => {
    logger.info(`TrustMart API listening on http://localhost:${config.port}/api/v1 (AI ${config.ai.apiKey ? `enabled, model ${config.ai.model}` : 'DISABLED: set GEMINI_API_KEY'})`);
  });
} catch (err) {
  console.error('Failed to start server:', err.message);
  process.exit(1);
}
