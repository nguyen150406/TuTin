import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import dns from 'node:dns';
import { logger } from './utils/logger.js';

/** Some networks/ISPs refuse the DNS SRV lookups that mongodb+srv:// needs (querySrv ECONNREFUSED). Retry once via public DNS. */
export const isSrvDnsError = (e) => /querySrv|ECONNREFUSED.*_mongodb|ETIMEOUT.*_mongodb/i.test(String(e?.message));
export function usePublicDns() { dns.setServers(['1.1.1.1', '8.8.8.8']); }
async function connectWithDnsFallback(uri, options) {
  try { await mongoose.connect(uri, options); } catch (e) {
    if (!uri.startsWith('mongodb+srv://') || !isSrvDnsError(e)) throw e;
    logger.warn('SRV DNS lookup failed on the system resolver; retrying with public DNS (1.1.1.1, 8.8.8.8)');
    usePublicDns();
    await mongoose.disconnect().catch(() => {});
    await mongoose.connect(uri, options);
  }
}

const here = path.dirname(fileURLToPath(import.meta.url));
let memServer = null;

/** Connects to MONGODB_URI, or (dev convenience) a persistent embedded MongoDB stored in server/.data/db. */
export async function connectDb(config) {
  let uri = config.mongodbUri;
  if (!uri && !config.allowEmbeddedDb) {
    throw new Error([
      'Chưa có MONGODB_URI. Dự án dùng MongoDB Atlas cho cả local và Vercel.',
      '  1) Tạo cluster miễn phí tại https://cloud.mongodb.com (M0), tạo database user, và thêm 0.0.0.0/0 vào Network Access.',
      '  2) Tạo tệp trustmart/.env với dòng:  MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/',
      '  3) Kiểm tra:  npm run db:check   rồi chạy lại:  npm run dev',
    ].join('\n'));
  }
  if (!uri) {
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    const dbPath = path.resolve(here, '..', '.data', 'db');
    fs.mkdirSync(dbPath, { recursive: true });
    const base = { dbPath, storageEngine: 'wiredTiger' };
    memServer = await MongoMemoryServer.create({ instance: { ...base, port: 27518 } }).catch(() =>
      MongoMemoryServer.create({ instance: base }));
    uri = memServer.getUri();
    logger.info('Using embedded MongoDB (no MONGODB_URI set)', { dbPath });
  }
  await connectWithDnsFallback(uri, { dbName: config.mongoDbName, serverSelectionTimeoutMS: 15000, maxPoolSize: process.env.VERCEL ? 5 : 10 });
  return mongoose.connection;
}

export async function connectTestDb() {
  const { MongoMemoryServer } = await import('mongodb-memory-server');
  memServer = await MongoMemoryServer.create();
  await mongoose.connect(memServer.getUri(), { dbName: 'trustmart_test' });
}

export async function disconnectDb() {
  await mongoose.disconnect();
  if (memServer) { await memServer.stop(); memServer = null; }
}
