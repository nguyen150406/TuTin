import fs from 'node:fs';
import { config } from '../config.js';
import { connectDb, disconnectDb } from '../db.js';
import { generateDataset, writeDataset, SEED_DIR } from './generate.js';
import { loadDatasetFromDir, importDataset, ensureDemoUsers, resetDatabase, DEMO_PASSWORD } from './import.js';
import { syncChoMau } from '../tutin/catalog.js';

const reset = process.argv.includes('--reset');
if (!fs.existsSync(`${SEED_DIR}/products.csv`)) { writeDataset(SEED_DIR, generateDataset()); console.log('Generated seed files.'); }
await connectDb(config);
if (reset) { await resetDatabase(); console.log('Database reset.'); }
const counts = await importDataset(loadDatasetFromDir(SEED_DIR));
await ensureDemoUsers();
console.log('Seed import complete:', counts);
if (process.env.TUTIN_CATALOG !== 'off') console.log('Chợ Mẫu catalogue for TuTin:', (await syncChoMau({ force: true })) || 'already synced');
console.log(`Demo accounts (password ${DEMO_PASSWORD}): buyer@trustmart.demo, seller@trustmart.demo, shop@trustmart.demo (gian hàng demo 24 sản phẩm), admin@trustmart.demo`);
await disconnectDb();
