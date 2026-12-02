// Usage: npm run seed:shop            -> create the demo shop if missing (and slide its dates to today)
//        npm run seed:shop -- --reset -> rebuild the demo shop from scratch (listings, orders, reviews)
import { config } from '../config.js';
import { connectDb, disconnectDb } from '../db.js';
import { ensureDemoShop, DEMO_SHOP_EMAIL } from './demo-shop.js';

await connectDb(config);
const r = await ensureDemoShop({ force: process.argv.includes('--reset') });
console.log('Demo shop:', r);
console.log(`Đăng nhập: ${DEMO_SHOP_EMAIL} / Demo@12345`);
await disconnectDb();
