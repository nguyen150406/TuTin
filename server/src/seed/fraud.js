// Usage: npm run seed:fraud            -> create the Trust & Safety fraud lab if missing (and slide its dates to today)
//        npm run seed:fraud -- --reset -> rebuild the lab from scratch (shops, buyers, orders, reviews, returns, ground truth)
import { config } from '../config.js';
import { connectDb, disconnectDb } from '../db.js';
import { ensureFraudLab } from './fraud-lab.js';

await connectDb(config);
console.log('Fraud lab:', await ensureFraudLab({ force: process.argv.includes('--reset') }));
console.log('Đăng nhập admin@trustmart.demo / Demo@12345 → Quản trị → An toàn sàn → "Quét ngay".');
await disconnectDb();
