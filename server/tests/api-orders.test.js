import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { bootstrap, disconnectDb, registerUser, loginAs, stockedListing } from './helpers.js';
import { Listing, Order, Cart, AuditLog, PaymentSession } from '../src/models/index.js';

let api;
beforeAll(async () => { ({ api } = await bootstrap()); });
afterAll(disconnectDb);

const addr = { fullName: 'Nguyễn Demo', phone: '0900000000', line: '1 Đường Thử Nghiệm, Quận 1' };
const key = () => `idem-${Math.random().toString(36).slice(2)}-${Date.now()}`;

async function cartWith(auth, listing, qty = 1) {
  const r = await api.post('/api/v1/cart/items').set(auth).send({ listingId: String(listing._id), quantity: qty });
  expect(r.status).toBe(201);
  return r.body;
}
async function validated(auth) {
  const v = await api.post('/api/v1/checkout/validate').set(auth).send();
  return v.body;
}
async function placeOrder(auth, token, idem = key()) {
  return api.post('/api/v1/orders').set(auth).send({ confirm: true, confirmToken: token, idempotencyKey: idem, shippingAddress: addr });
}

describe('M1 health + auth + catalog', () => {
  it('health and ready', async () => {
    expect((await api.get('/api/v1/health')).body.status).toBe('ok');
    const r = await api.get('/api/v1/ready');
    expect(r.status).toBe(200); expect(r.body.database).toBe('up'); expect(r.body.payment).toBe('mock');
  });
  it('register, login, refresh, me; duplicate email rejected; weak password rejected', async () => {
    const email = `a${Date.now()}@test.local`;
    const bad = await api.post('/api/v1/auth/register').send({ email, password: '123', name: 'X' });
    expect(bad.status).toBe(400); expect(bad.body.error.code).toBe('VALIDATION_ERROR');
    const reg = await api.post('/api/v1/auth/register').send({ email, password: 'Passw0rd!x', name: 'X' });
    expect(reg.status).toBe(201); expect(reg.body.user.role).toBe('buyer'); expect(reg.body.user.passwordHash).toBeUndefined();
    expect((await api.post('/api/v1/auth/register').send({ email, password: 'Passw0rd!x', name: 'X' })).status).toBe(409);
    const login = await api.post('/api/v1/auth/login').send({ email, password: 'Passw0rd!x' });
    expect(login.status).toBe(200);
    expect((await api.post('/api/v1/auth/login').send({ email, password: 'wrong-password' })).status).toBe(401);
    const me = await api.get('/api/v1/auth/me').set('Authorization', `Bearer ${login.body.accessToken}`);
    expect(me.body.user.email).toBe(email);
    const ref = await api.post('/api/v1/auth/refresh').send({ refreshToken: login.body.refreshToken });
    expect(ref.status).toBe(200);
    // an access token must not work as a refresh token and vice versa
    expect((await api.post('/api/v1/auth/refresh').send({ refreshToken: login.body.accessToken })).status).toBe(401);
    expect((await api.get('/api/v1/auth/me').set('Authorization', `Bearer ${login.body.refreshToken}`)).status).toBe(401);
  });
  it('guest can browse, search (diacritic-insensitive) and filter', async () => {
    const cats = await api.get('/api/v1/categories');
    expect(cats.body.items.length).toBeGreaterThanOrEqual(6);
    const a = await api.get('/api/v1/products').query({ q: 'tai nghe bluetooth', maxPrice: 1000000, sort: 'price_asc' });
    expect(a.body.items.length).toBeGreaterThan(0);
    for (const p of a.body.items) expect(p.bestPriceVnd).toBeLessThanOrEqual(1000000);
    const prices = a.body.items.map((p) => p.bestPriceVnd); expect([...prices].sort((x, y) => x - y)).toEqual(prices);
    const b = await api.get('/api/v1/products').query({ q: 'máy lọc không khí' });
    expect(b.body.items.every((p) => p.name.toLowerCase().includes('lọc không khí'))).toBe(true);
    const none = await api.get('/api/v1/products').query({ q: 'xyzabc123 khong ton tai' });
    expect(none.body.items).toEqual([]);
    const cat = await api.get('/api/v1/products').query({ category: 'computing', verifiedOnly: 'true' });
    expect(cat.body.items.every((p) => p.categorySlug === 'computing')).toBe(true);
  });
  it('product detail, reviews and seller profile', async () => {
    const list = await api.get('/api/v1/products').query({ limit: 1 });
    const id = list.body.items[0].id;
    const d = await api.get(`/api/v1/products/${id}`);
    expect(d.status).toBe(200); expect(d.body.listings.length).toBeGreaterThan(0); expect(d.body.isSynthetic).toBe(true);
    const rv = await api.get(`/api/v1/products/${id}/reviews`).query({ sort: 'low' });
    expect(rv.status).toBe(200); expect(rv.body.items.every((r) => r.isSynthetic)).toBe(true);
    const s = await api.get(`/api/v1/sellers/${d.body.listings[0].seller.id}`);
    expect(s.status).toBe(200); expect(s.body.completedOrderCount).toBeDefined();
    expect((await api.get('/api/v1/products/not-an-id')).status).toBe(404);
    expect((await api.get('/api/v1/sellers/000000000000000000000000')).status).toBe(404);
  });
  it('risk analyze endpoint is deterministic and persists a report', async () => {
    const l = await Listing.findOne({ scenarioLabel: 'OFF_PLATFORM' });
    const r = await api.post('/api/v1/risk/analyze').send({ targetType: 'LISTING', targetId: String(l._id) });
    expect(r.status).toBe(200); expect(r.body.band).toBe('CRITICAL'); expect(r.body.id).toBeTruthy();
    const got = await api.get(`/api/v1/ai/reports/${r.body.id}`);
    expect(got.body.band).toBe('CRITICAL'); expect(got.body.dataLabel).toMatch(/mô phỏng/);
  });
});

describe('M6 cart, checkout, orders, mock payment', () => {
  it('cart requires auth, enforces stock and quantity, and is per-user', async () => {
    expect((await api.get('/api/v1/cart')).status).toBe(401);
    const u = await registerUser(api); const l = await stockedListing();
    await cartWith(u.auth, l, 2);
    const over = await api.post('/api/v1/cart/items').set(u.auth).send({ listingId: String(l._id), quantity: 20 });
    if (l.stockQuantity < 22) expect(over.status).toBe(409);
    const cart = (await api.get('/api/v1/cart').set(u.auth)).body;
    expect(cart.items.length).toBe(1); expect(cart.items[0].quantity).toBeGreaterThanOrEqual(2);
    const itemId = cart.items[0].itemId;
    const patched = await api.patch(`/api/v1/cart/items/${itemId}`).set(u.auth).send({ quantity: 3 });
    expect(patched.body.items[0].quantity).toBe(3);
    expect(patched.body.totalVnd).toBe(patched.body.subtotalVnd + patched.body.shippingTotalVnd);
    const other = await registerUser(api);
    expect((await api.get('/api/v1/cart').set(other.auth)).body.items.length).toBe(0);
    expect((await api.patch(`/api/v1/cart/items/${itemId}`).set(other.auth).send({ quantity: 1 })).status).toBe(404);
    expect((await api.delete(`/api/v1/cart/items/${itemId}`).set(u.auth)).body.items.length).toBe(0);
    expect((await api.post('/api/v1/cart/items').set(u.auth).send({ listingId: 'nope', quantity: 1 })).status).toBe(404);
  });

  it('full happy path: confirmation required, totals computed by backend, stock reserved, audit logged, payment success persists', async () => {
    const u = await registerUser(api); const l = await stockedListing(20, 1); const before = l.stockQuantity;
    await cartWith(u.auth, l, 2);
    const v = await validated(u.auth);
    expect(v.ok).toBe(true); expect(v.totalVnd).toBe(l.priceVnd * 2 + l.shippingFeeVnd); expect(v.disclaimer).toMatch(/không phát sinh giao dịch ngân hàng thật/);
    // no confirm flag -> rejected; forged token -> rejected
    const noConfirm = await api.post('/api/v1/orders').set(u.auth).send({ confirmToken: v.confirmToken, idempotencyKey: key(), shippingAddress: addr });
    expect(noConfirm.status).toBe(400);
    const forged = await placeOrder(u.auth, 'x'.repeat(30));
    expect(forged.status).toBe(409); expect(forged.body.error.code).toBe('CART_CHANGED');
    expect((await Listing.findById(l._id)).stockQuantity).toBe(before); // nothing reserved yet
    const o = await placeOrder(u.auth, v.confirmToken);
    expect(o.status).toBe(201); expect(o.body.order.status).toBe('PENDING_PAYMENT'); expect(o.body.order.totalVnd).toBe(v.totalVnd);
    expect((await Listing.findById(l._id)).stockQuantity).toBe(before - 2);
    expect((await Cart.findOne({ userId: u.user.id })).items.length).toBe(0);
    expect(await AuditLog.countDocuments({ action: 'ORDER_CREATED', entityId: o.body.order.id })).toBe(1);
    // payment
    const s = await api.post('/api/v1/payments/mock-sessions').set(u.auth).send({ orderId: o.body.order.id });
    expect(s.status).toBe(201); expect(s.body.session.label).toMatch(/mô phỏng/);
    const sid = s.body.session.id;
    expect((await api.post(`/api/v1/payments/mock-sessions/${sid}/simulate-success`).set(u.auth).send({})).status).toBe(400); // no confirm
    const ok = await api.post(`/api/v1/payments/mock-sessions/${sid}/simulate-success`).set(u.auth).send({ confirm: true });
    expect(ok.body.order.status).toBe('PAID'); expect(ok.body.alreadyApplied).toBe(false);
    // success event delivered twice -> applied once
    const again = await api.post(`/api/v1/payments/mock-sessions/${sid}/simulate-success`).set(u.auth).send({ confirm: true });
    expect(again.status).toBe(200); expect(again.body.alreadyApplied).toBe(true);
    expect(await AuditLog.countDocuments({ action: 'PAYMENT_SUCCEEDED', entityId: sid })).toBe(1);
    const conflict = await api.post(`/api/v1/payments/mock-sessions/${sid}/simulate-failure`).set(u.auth).send({ confirm: true });
    expect(conflict.status).toBe(409);
    // persisted + visible after "refresh"
    const detail = await api.get(`/api/v1/orders/${o.body.order.id}`).set(u.auth);
    expect(detail.body.order.status).toBe('PAID'); expect(detail.body.paymentSessions[0].status).toBe('SUCCEEDED');
    expect((await api.get('/api/v1/orders').set(u.auth)).body.items.length).toBe(1);
  });

  it('duplicate order submission (concurrent, same idempotency key) creates exactly one order and reserves stock once', async () => {
    const u = await registerUser(api); const l = await stockedListing(20, 2); const before = l.stockQuantity;
    await cartWith(u.auth, l, 1);
    const v = await validated(u.auth); const idem = key();
    const [a, b] = await Promise.all([placeOrder(u.auth, v.confirmToken, idem), placeOrder(u.auth, v.confirmToken, idem)]);
    const ids = new Set([a.body.order?.id, b.body.order?.id].filter(Boolean));
    expect([a.status, b.status].every((s) => [200, 201, 409].includes(s))).toBe(true);
    expect(ids.size).toBe(1);
    expect(await Order.countDocuments({ userId: u.user.id })).toBe(1);
    expect((await Listing.findById(l._id)).stockQuantity).toBe(before - 1);
    const replay = await placeOrder(u.auth, v.confirmToken, idem);
    expect(replay.status).toBe(200); expect(replay.body.replayed).toBe(true);
  });

  it('payment failure releases stock; retry re-reserves and can succeed', async () => {
    const u = await registerUser(api); const l = await stockedListing(20, 3); const before = l.stockQuantity;
    await cartWith(u.auth, l, 2);
    const o = (await placeOrder(u.auth, (await validated(u.auth)).confirmToken)).body.order;
    expect((await Listing.findById(l._id)).stockQuantity).toBe(before - 2);
    const s1 = (await api.post('/api/v1/payments/mock-sessions').set(u.auth).send({ orderId: o.id })).body.session;
    const dup = await api.post('/api/v1/payments/mock-sessions').set(u.auth).send({ orderId: o.id });
    expect(dup.body.session.id).toBe(s1.id); // reuses open session
    const f = await api.post(`/api/v1/payments/mock-sessions/${s1.id}/simulate-failure`).set(u.auth).send({ confirm: true });
    expect(f.body.order.status).toBe('PAYMENT_FAILED');
    expect((await Listing.findById(l._id)).stockQuantity).toBe(before);
    const s2 = (await api.post('/api/v1/payments/mock-sessions').set(u.auth).send({ orderId: o.id })).body.session;
    expect(s2.id).not.toBe(s1.id);
    expect((await Listing.findById(l._id)).stockQuantity).toBe(before - 2);
    const ok = await api.post(`/api/v1/payments/mock-sessions/${s2.id}/simulate-success`).set(u.auth).send({ confirm: true });
    expect(ok.body.order.status).toBe('PAID');
    expect(await PaymentSession.countDocuments({ orderId: o.id })).toBe(2);
  });

  it('cancel restores stock; paid orders cannot be cancelled', async () => {
    const u = await registerUser(api); const l = await stockedListing(20, 4); const before = l.stockQuantity;
    await cartWith(u.auth, l, 1);
    const o = (await placeOrder(u.auth, (await validated(u.auth)).confirmToken)).body.order;
    const c = await api.post(`/api/v1/orders/${o.id}/cancel`).set(u.auth);
    expect(c.body.order.status).toBe('CANCELLED'); expect((await Listing.findById(l._id)).stockQuantity).toBe(before);
    expect((await api.post(`/api/v1/orders/${o.id}/cancel`).set(u.auth)).status).toBe(409);
  });

  it('buyer confirms receipt only for paid orders; idempotent; private', async () => {
    const u = await registerUser(api); const other = await registerUser(api); const l = await stockedListing(20, 7);
    await cartWith(u.auth, l, 1);
    const o = (await placeOrder(u.auth, (await validated(u.auth)).confirmToken)).body.order;
    expect((await api.post(`/api/v1/orders/${o.id}/receive`).set(u.auth)).status).toBe(409); // not paid yet
    const s = (await api.post('/api/v1/payments/mock-sessions').set(u.auth).send({ orderId: o.id })).body.session;
    await api.post(`/api/v1/payments/mock-sessions/${s.id}/simulate-success`).set(u.auth).send({ confirm: true });
    expect((await api.post(`/api/v1/orders/${o.id}/receive`).set(other.auth)).status).toBe(404);
    const r = await api.post(`/api/v1/orders/${o.id}/receive`).set(u.auth);
    expect(r.status).toBe(200); expect(r.body.order.status).toBe('COMPLETED');
    const again = await api.post(`/api/v1/orders/${o.id}/receive`).set(u.auth);
    expect(again.status).toBe(200); expect(again.body.order.status).toBe('COMPLETED');
    expect(await AuditLog.countDocuments({ action: 'ORDER_RECEIVED', entityId: o.id })).toBe(1);
  });

  it('stock changing between cart and checkout is detected', async () => {
    const u = await registerUser(api); const l = await stockedListing(20, 5);
    await cartWith(u.auth, l, 3);
    const v = await validated(u.auth); expect(v.ok).toBe(true);
    await Listing.updateOne({ _id: l._id }, { $set: { stockQuantity: 1 } }); // someone else bought it
    const v2 = await validated(u.auth);
    expect(v2.ok).toBe(false); expect(v2.issues[0].code).toBe('INSUFFICIENT_STOCK'); expect(v2.confirmToken).toBeUndefined();
    const o = await placeOrder(u.auth, v.confirmToken);
    expect(o.status).toBe(409); expect(o.body.error.code).toBe('INSUFFICIENT_STOCK');
    expect((await Listing.findById(l._id)).stockQuantity).toBe(1); // untouched
    expect(await Order.countDocuments({ userId: u.user.id })).toBe(0);
  });

  it('a price change after the user saw the total invalidates the confirmation', async () => {
    const u = await registerUser(api); const l = await stockedListing(20, 6);
    await cartWith(u.auth, l, 1);
    const v = await validated(u.auth);
    await Listing.updateOne({ _id: l._id }, { $inc: { priceVnd: 10000 } });
    const o = await placeOrder(u.auth, v.confirmToken);
    expect(o.status).toBe(409); expect(o.body.error.code).toBe('CART_CHANGED');
  });

  it('empty cart cannot be validated; other users cannot read or pay for someone else\'s order', async () => {
    const u = await registerUser(api); const v = await registerUser(api); const l = await stockedListing(20, 7);
    expect((await validated(u.auth)).ok).toBe(false);
    await cartWith(u.auth, l, 1);
    const o = (await placeOrder(u.auth, (await validated(u.auth)).confirmToken)).body.order;
    expect((await api.get(`/api/v1/orders/${o.id}`).set(v.auth)).status).toBe(404);
    expect((await api.post('/api/v1/payments/mock-sessions').set(v.auth).send({ orderId: o.id })).status).toBe(404);
    // a confirm token minted for user u is useless for user v
    await cartWith(v.auth, l, 1);
    const vv = await validated(v.auth); const uu = await (async () => { await cartWith(u.auth, l, 1); return validated(u.auth); })();
    expect((await placeOrder(v.auth, uu.confirmToken)).status).toBe(409);
    expect(vv.ok).toBe(true);
  });
});

describe('roles and admin import', () => {
  it('role permissions are enforced by the backend', async () => {
    const buyer = await registerUser(api);
    expect((await api.get('/api/v1/admin/stats')).status).toBe(401);
    expect((await api.get('/api/v1/admin/stats').set(buyer.auth)).status).toBe(403);
    expect((await api.get('/api/v1/seller/dashboard').set(buyer.auth)).status).toBe(403);
    const admin = await loginAs(api, 'admin@trustmart.demo');
    const st = await api.get('/api/v1/admin/stats').set(admin.auth);
    expect(st.status).toBe(200); expect(st.body.counts.products).toBeGreaterThanOrEqual(250);
  });
  it('seller manages only own listings', async () => {
    const seller = await registerUser(api, 'seller'); const demo = await loginAs(api, 'seller@trustmart.demo');
    const p = (await api.get('/api/v1/products').query({ limit: 1 })).body.items[0];
    const created = await api.post('/api/v1/seller/listings').set(seller.auth).send({ sku: p.sku, priceVnd: 123000, stockQuantity: 10, shippingFeeVnd: 15000 });
    expect(created.status).toBe(201);
    const dup = await api.post('/api/v1/seller/listings').set(seller.auth).send({ sku: p.sku, priceVnd: 123000, stockQuantity: 10 });
    expect(dup.status).toBe(409);
    expect((await api.post('/api/v1/seller/listings').set(seller.auth).send({ sku: p.sku, priceVnd: -5, stockQuantity: 10 })).status).toBe(400);
    expect((await api.patch(`/api/v1/seller/listings/${created.body.id}`).set(demo.auth).send({ priceVnd: 1000 })).status).toBe(404); // someone else's listing
    const upd = await api.patch(`/api/v1/seller/listings/${created.body.id}`).set(seller.auth).send({ priceVnd: 99000, status: 'PAUSED' });
    expect(upd.status).toBe(200);
    const dash = await api.get('/api/v1/seller/dashboard').set(seller.auth);
    expect(dash.body.stats.totalListings).toBe(1);
  });
  it('admin CSV import upserts valid rows, reports bad rows, and is idempotent', async () => {
    const admin = await loginAs(api, 'admin@trustmart.demo');
    const csv = 'sku,name,brand,model,category_slug,description,specifications_json,warranty_months,official_product_url,data_source,source_license\n'
      + 'IMP-001,Chuột thử nghiệm Import,Acme,A1,computing,Mô tả,"{""dpi_max"":1600}",12,https://example.com/a1,Official page,CC0\n'
      + 'IMP-002,Sản phẩm sai danh mục,Acme,A2,khong-co,Mô tả,{},12,,,\n';
    const r1 = await api.post('/api/v1/admin/import').set(admin.auth).send({ kind: 'products', format: 'csv', content: csv });
    expect(r1.body.created).toBe(1); expect(r1.body.errors.length).toBe(1); expect(r1.body.errors[0].row).toBe(2);
    const r2 = await api.post('/api/v1/admin/import').set(admin.auth).send({ kind: 'products', format: 'csv', content: csv });
    expect(r2.body.created).toBe(0); expect(r2.body.updated).toBe(1);
    const search = await api.get('/api/v1/products').query({ q: 'Import', inStock: 'false' });
    expect(search.body.items.length).toBe(0); // no listing yet => not purchasable
    const lst = await api.post('/api/v1/admin/import').set(admin.auth).send({ kind: 'listings', format: 'json', content: JSON.stringify([{ sku: 'IMP-001', seller_code: 'SLR-001', price_vnd: 150000, stock_quantity: 9 }]) });
    expect(lst.body.created).toBe(1);
    const s2 = await api.get('/api/v1/products').query({ q: 'Import' });
    expect(s2.body.items[0].isSynthetic).toBe(false); // provenance preserved
    const src = await api.get('/api/v1/admin/sources').set(admin.auth);
    expect(src.body.items.length).toBeGreaterThan(5);
  });
  it('unknown API routes return a JSON 404', async () => {
    const r = await api.get('/api/v1/nope');
    expect(r.status).toBe(404); expect(r.body.error.code).toBe('NOT_FOUND');
  });
});

describe('storefront shows ONE ROW PER (seller x product)', () => {
  it('search returns each seller\'s offer separately, with its own price, sold count and rating', async () => {
    const r = await api.get('/api/v1/listings').query({ q: 'máy lọc không khí', limit: 60 });
    expect(r.status).toBe(200); expect(r.body.items.length).toBeGreaterThan(5);
    const byProduct = {};
    for (const it of r.body.items) (byProduct[it.productId] ||= []).push(it);
    const multi = Object.values(byProduct).filter((a) => a.length >= 2);
    expect(multi.length).toBeGreaterThan(0); // same product, several separate rows
    for (const rows of multi) {
      expect(new Set(rows.map((x) => x.seller.id)).size).toBe(rows.length); // one row per seller
      expect(new Set(rows.map((x) => x.priceVnd)).size).toBe(rows.length); // different prices
      for (const x of rows) { expect(x.soldCount).toBeGreaterThanOrEqual(0); expect(x.id).toBeTruthy(); }
    }
    const sorted = (await api.get('/api/v1/listings').query({ sort: 'sold', limit: 10 })).body.items.map((x) => x.soldCount);
    expect([...sorted].sort((a, b) => b - a)).toEqual(sorted);
    const cheap = (await api.get('/api/v1/listings').query({ sort: 'price_asc', limit: 10 })).body.items.map((x) => x.priceVnd);
    expect([...cheap].sort((a, b) => a - b)).toEqual(cheap);
  });
  it('nonexistent product and single-letter garbage return no listings (no invented results)', async () => {
    expect((await api.get('/api/v1/listings').query({ q: 'xyzabc123 khong ton tai' })).body.items).toEqual([]);
    expect((await api.get('/api/v1/listings').query({ q: 'n i c m d e' })).body.items).toEqual([]);
  });
  it('listing detail has its own reviews/rating distribution and lists the other shops separately', async () => {
    const first = (await api.get('/api/v1/listings').query({ q: 'máy lọc không khí', limit: 60 })).body.items.find((x) => x.otherShops > 0);
    const d = await api.get(`/api/v1/listings/${first.id}`);
    expect(d.status).toBe(200);
    expect(d.body.listing.id).toBe(first.id); expect(d.body.otherShops.length).toBe(first.otherShops);
    expect(d.body.otherShops.every((o) => o.id !== first.id && o.seller.id !== first.seller.id)).toBe(true);
    const total = Object.values(d.body.listing.ratingDist).reduce((a, b) => a + b, 0);
    expect(total).toBe(d.body.listing.reviewCount);
    const rv = await api.get(`/api/v1/listings/${first.id}/reviews`);
    expect(rv.body.total).toBe(d.body.listing.reviewCount);
    expect(d.body.product.imageUrl).toMatch(/^\/api\/v1\/assets\/images\//);
    expect((await api.get('/api/v1/listings/000000000000000000000000')).status).toBe(404);
  });
  it('product photos are served locally with attribution metadata', async () => {
    const it = (await api.get('/api/v1/listings').query({ q: 'bàn phím cơ', limit: 1 })).body.items[0];
    const img = await api.get(it.imageUrl);
    expect(img.status).toBe(200); expect(img.headers['content-type']).toMatch(/image\//);
    const d = (await api.get(`/api/v1/listings/${it.id}`)).body;
    expect(d.product.imageCredit).toMatch(/Wikimedia|DummyJSON/);
  });
});
