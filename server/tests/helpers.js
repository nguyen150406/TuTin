import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { connectTestDb, disconnectDb } from '../src/db.js';
import { generateDataset, writeDataset } from '../src/seed/generate.js';
import { loadDatasetFromDir, importDataset, ensureDemoUsers } from '../src/seed/import.js';
import { Listing, mongoose } from '../src/models/index.js';
import { createApp } from '../src/app.js';

export async function bootstrap() {
  await connectTestDb();
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-seed-'));
  writeDataset(dir, generateDataset());
  await importDataset(loadDatasetFromDir(dir));
  await ensureDemoUsers();
  fs.rmSync(dir, { recursive: true, force: true });
  return { app: createApp(), api: request(createApp()) };
}
export { disconnectDb };

let n = 0;
export async function registerUser(api, role = 'buyer') {
  const email = `t${Date.now()}${n++}@test.local`;
  const r = await api.post('/api/v1/auth/register').send({ email, password: 'Passw0rd!x', name: 'Tester', ...(role === 'seller' ? { asSeller: true, shopName: 'Test Shop' } : {}) });
  return { token: r.body.accessToken, user: r.body.user, auth: { Authorization: `Bearer ${r.body.accessToken}` } };
}
export async function loginAs(api, email) {
  const r = await api.post('/api/v1/auth/login').send({ email, password: 'Demo@12345' });
  return { token: r.body.accessToken, auth: { Authorization: `Bearer ${r.body.accessToken}` }, user: r.body.user };
}
/** An ACTIVE listing with plenty of stock from a non-scenario seller. */
export async function stockedListing(minStock = 20, skip = 0) {
  return (await Listing.find({ status: 'ACTIVE', stockQuantity: { $gte: minStock }, scenarioLabel: { $in: [null, undefined, ''] } }).skip(skip).limit(1).lean())[0];
}
