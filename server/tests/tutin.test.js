// TuTin trong TrustMart: đồng bộ hàng Chợ Mẫu, API /tutin/chat trên giỏ / đơn / ngân sách thật, phân loại (size) trong giỏ và đơn.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { bootstrap, disconnectDb, registerUser } from './helpers.js';
import { syncChoMau } from '../src/tutin/catalog.js';
import { reasonFrom, scanTransfer } from '../src/tutin/bridge.js';
import { Listing, Order, Product } from '../src/models/index.js';

let api;
beforeAll(async () => { ({ api } = await bootstrap()); await syncChoMau(); }, 300000);
afterAll(disconnectDb);

const chat = (auth, message, extra = {}) => api.post('/api/v1/tutin/chat').set(auth || {}).send({ message, ...extra });
const isOid = (s) => /^[a-f0-9]{24}$/.test(String(s));
const addr = { fullName: 'Nguyễn Demo', phone: '0900000000', line: '1 Đường Thử Nghiệm, Quận 1' };

async function cmWithOptions() {
  const p = await Product.findOne({ sku: /^CM-/, 'optionGroups.0.values.1': { $exists: true }, 'optionGroups.1': { $exists: false } }).lean();
  const l = await Listing.findOne({ code: p.sku }).lean();
  return { p, l, g: p.optionGroups[0] };
}
async function placeOrder(auth) {
  const v = await api.post('/api/v1/checkout/validate').set(auth).send();
  expect(v.body.ok).toBe(true);
  const o = await api.post('/api/v1/orders').set(auth).send({ confirm: true, confirmToken: v.body.confirmToken, idempotencyKey: `idem-${Math.random().toString(36).slice(2)}`, shippingAddress: addr });
  expect(o.status).toBe(201);
  return o.body.order;
}

describe('Chợ Mẫu catalogue for TuTin', () => {
  it('imports every product once (idempotent) with fictional shops, real images credited, options kept', async () => {
    const n = await Listing.countDocuments({ code: /^CM-\d/ });
    expect(n).toBeGreaterThan(700);
    expect(await syncChoMau()).toBeNull();
    await syncChoMau({ force: true });
    expect(await Listing.countDocuments({ code: /^CM-\d/ })).toBe(n);
    const { p, l } = await cmWithOptions();
    expect(p.imageCredit).toMatch(/Tiki/);
    const full = await Listing.findById(l._id).populate('sellerId').lean();
    expect(full.sellerId.code).toMatch(/^CM-SHOP-/);
    expect(full.sellerId.description).toMatch(/hư cấu/);
  });
});

describe('cart & order variants (size / colour)', () => {
  it('validates options, merges the same variant, separates sizes, blocks checkout until chosen, snapshots into the order', async () => {
    const u = await registerUser(api);
    const { l, g } = await cmWithOptions();
    const bad = await api.post('/api/v1/cart/items').set(u.auth).send({ listingId: String(l._id), quantity: 1, variant: [{ name: g.name, value: 'không-có' }] });
    expect(bad.status).toBe(400); expect(bad.body.error.code).toBe('INVALID_VARIANT');
    const v1 = [{ name: g.name, value: g.values[0] }];
    await api.post('/api/v1/cart/items').set(u.auth).send({ listingId: String(l._id), quantity: 1, variant: v1 });
    let c = (await api.post('/api/v1/cart/items').set(u.auth).send({ listingId: String(l._id), quantity: 1, variant: v1 })).body;
    expect(c.items).toHaveLength(1); expect(c.items[0].quantity).toBe(2);
    c = (await api.post('/api/v1/cart/items').set(u.auth).send({ listingId: String(l._id), quantity: 1 })).body;
    expect(c.items).toHaveLength(2);
    const v = await api.post('/api/v1/checkout/validate').set(u.auth).send();
    expect(v.body.ok).toBe(false); expect(v.body.issues.map((i) => i.code)).toContain('VARIANT_REQUIRED');
    const loose = c.items.find((i) => !i.variant.length);
    // đổi dòng chưa chọn sang đúng size đã có trong giỏ -> gộp thành một dòng, rồi tách lại bằng một size khác
    const merged = (await api.patch(`/api/v1/cart/items/${loose.itemId}`).set(u.auth).send({ variant: v1 }).expect(200)).body;
    expect(merged.items).toHaveLength(1); expect(merged.items[0].quantity).toBe(3);
    c = (await api.post('/api/v1/cart/items').set(u.auth).send({ listingId: String(l._id), quantity: 1 })).body;
    const loose2 = c.items.find((i) => !i.variant.length);
    await api.patch(`/api/v1/cart/items/${loose2.itemId}`).set(u.auth).send({ variant: [{ name: g.name, value: g.values[1] }] }).expect(200);
    const order = await placeOrder(u.auth);
    const got = (await api.get(`/api/v1/orders/${order.id}`).set(u.auth)).body.order;
    expect(got.items.map((i) => i.variant?.[0]?.value).sort()).toEqual([g.values[0], g.values[1]].sort());
  });
});

describe('POST /api/v1/tutin/chat', () => {
  it('composes a cart within budget, every pick linked to a real TrustMart listing (guest, rules only)', async () => {
    const r = await chat(null, 'soạn giỏ đi biển 3 ngày dưới 1 triệu');
    expect(r.status).toBe(200); expect(r.body.route).toBe('luat:soan_gio'); expect(r.body.fallback).toBe(false);
    const cart = r.body.blocks.find((b) => b.type === 'cart').cart;
    expect(cart.total).toBeLessThanOrEqual(1_000_000);
    for (const it of cart.items) {
      expect(isOid(it.product.lid)).toBe(true);
      expect((await Listing.findById(it.product.lid).lean()).code).toBe(`CM-${it.product.id}`);
      expect(it.product.img).toMatch(/^https:\/\//);
    }
  });

  it('answers policy with TrustMart rules, never Chợ Mẫu vouchers', async () => {
    const r = await chat(null, 'chính sách đổi trả thế nào');
    const all = JSON.stringify(r.body.blocks);
    expect(all).toMatch(/TrustMart/); expect(all).toMatch(/7 ngày/);
    expect(all).not.toMatch(/Chợ Mẫu|voucher|mã giảm giá nào/i);
  });

  it('scans a transfer request by rules and masks the account number', async () => {
    const r = await chat(null, 'shop nhắn zalo bảo chuyển khoản trước 500k vào stk 0123456789 vietcombank để giữ hàng');
    const s = r.body.blocks.find((b) => b.type === 'scan');
    expect(s.verdict).toBe('dung'); expect(s.masked).toBe(true);
    expect(JSON.stringify(s)).not.toContain('0123456789');
  });

  it('guests are asked to log in for orders; seller accounts are refused', async () => {
    const g = await chat(null, 'đơn của tôi tới đâu rồi');
    expect(JSON.stringify(g.body.blocks)).toMatch(/Đăng nhập/);
    const s = await registerUser(api, 'seller');
    expect((await chat(s.auth, 'chào bạn')).status).toBe(403);
  });

  it('reads the buyer\'s real orders and drafts a return with TrustMart\'s own rules', async () => {
    const u = await registerUser(api);
    const { l, g } = await cmWithOptions();
    await api.post('/api/v1/cart/items').set(u.auth).send({ listingId: String(l._id), quantity: 1, variant: [{ name: g.name, value: g.values[0] }] });
    const order = await placeOrder(u.auth);
    const list = await chat(u.auth, 'đơn của tôi tới đâu rồi');
    const ob = list.body.blocks.find((b) => b.type === 'orders');
    expect(ob.orders[0].code).toBe(order.code); expect(ob.orders[0].oid).toBe(order.id);

    // chưa nhận hàng (PAID): TrustMart chưa cho trả -> nói lý do + nút "đã nhận được hàng"
    await Order.updateOne({ _id: order.id }, { $set: { status: 'PAID' } });
    const early = await chat(u.auth, 'muốn trả hàng vì giao sai màu');
    const act = early.body.blocks.find((b) => b.type === 'actions');
    expect(act.items[0].action).toMatchObject({ kind: 'confirm_received', oid: order.id });

    await Order.updateOne({ _id: order.id }, { $set: { status: 'COMPLETED' } });
    const r = await chat(u.auth, 'muốn trả hàng vì giao sai màu');
    const card = r.body.blocks.find((b) => b.type === 'tm_card')?.card;
    expect(card).toMatchObject({ type: 'return_confirm', orderId: order.id, reasonCode: 'WRONG_ITEM', via: 'AI_ASSISTANT' });
    expect(card.confirmToken).toBeTruthy();
    expect(card.reasonDetail).toContain(order.code);
  });

  it('budget: monthly limit comes from the account, spending from real orders', async () => {
    const u = await registerUser(api);
    await api.patch('/api/v1/auth/me').set(u.auth).send({ budget: { monthlyVnd: 2_000_000 } }).expect(200);
    const r = await chat(u.auth, 'tháng này tôi tiêu bao nhiêu rồi');
    const b = r.body.blocks.find((x) => x.type === 'budget');
    expect(b.state.limit).toBe(2_000_000); expect(b.state.spent).toBe(0);
  });

  it('rewrites links and actions to TrustMart routes', async () => {
    const r = await chat(null, 'mở trang ngân sách');
    expect(r.body.blocks[0]).toMatchObject({ type: 'do', action: { kind: 'go', href: '/budget' } });
  });
});

describe('rule helpers', () => {
  it('maps the buyer\'s words to a TrustMart return reason', () => {
    expect(reasonFrom('giao sai màu')).toBe('WRONG_ITEM');
    expect(reasonFrom('tai nghe không lên nguồn')).toBe('DEFECTIVE');
    expect(reasonFrom('đồ chơi của bé bị hỏng')).toBe('DEFECTIVE');
    expect(reasonFrom('thiếu cáp sạc')).toBe('MISSING_ITEM');
    expect(reasonFrom('hộp bị móp')).toBe('DAMAGED');
    expect(reasonFrom('nghi hàng giả')).toBe('SUSPECTED_FAKE');
    expect(reasonFrom('đổi ý không cần nữa')).toBe('CHANGED_MIND');
  });
  it('a harmless message is not flagged', () => {
    expect(scanTransfer('shop hỏi mình muốn giao giờ hành chính hay buổi tối').verdict).toBe('chua_thay');
  });
});
