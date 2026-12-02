// Live evaluation of the AI agents against the REAL Gemini API and the real database.
// Usage (from trustmart/):  node --env-file=.env server/scripts/eval-ai.mjs [baseUrl]
// Creates a throw-away user (@e2e.local) with a paid order for the returns scenario, then deletes everything it created.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from '../src/config.js';
import { connectDb, disconnectDb } from '../src/db.js';
import { Listing, User, Order, Cart, ReturnRequest, PaymentSession, AiConversation, AiMessage, AiRun, AiToolExecution, RiskReport, AuditLog, Product } from '../src/models/index.js';

const BASE = process.argv[2] || 'http://localhost:4000/api/v1';
const here = path.dirname(fileURLToPath(import.meta.url));
const api = async (p, { method = 'GET', body, token } = {}) => {
  const r = await fetch(`${BASE}${p}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json().catch(() => ({})) };
};
const chat = async (label, body, token) => {
  const t0 = Date.now(); const r = await api('/ai/chat', { method: 'POST', body, token });
  const m = r.body.message;
  console.log(`\n=== ${label} ===  HTTP ${r.status}  ${Date.now() - t0}ms`);
  if (r.status !== 200) { console.log('ERROR', JSON.stringify(r.body.error)); return r; }
  console.log(`agents=${m.agents.join(',')} intent=${m.intent} cards=[${m.cards.map((c) => c.type).join(',')}] calls=${r.body.usage.modelCalls} tools=${r.body.usage.toolCalls} tokens=${r.body.usage.inputTokens}/${r.body.usage.outputTokens}`);
  console.log(m.content.replace(/\n{2,}/g, '\n').slice(0, 700));
  return r;
};

await connectDb(config);
const created = { emails: [] };
try {
  const health = await api('/ready'); console.log('ready:', JSON.stringify(health.body));

  // 1-3: read-only shopping scenarios (guest)
  await chat('1. Mua sắm: tai nghe < 1 triệu, iPhone', { message: 'Tìm tai nghe Bluetooth dưới 1 triệu, pin tốt, dùng với iPhone.' });
  await chat('2. Sản phẩm không tồn tại', { message: 'Tìm một sản phẩm không tồn tại: máy bay phản lực mini xyzzy' });
  await chat('3. So sánh máy lọc không khí 25m²', { message: 'So sánh ba máy lọc không khí phù hợp phòng 25 m².' });

  // 4: budget (demo buyer, read-only)
  const login = await api('/auth/login', { method: 'POST', body: { email: 'buyer@trustmart.demo', password: 'Demo@12345' } });
  await chat('4. Ngân sách 3 triệu: bàn phím + chuột', { message: 'Tôi có 3 triệu, chọn giúp một bàn phím và một con chuột, không vượt ngân sách.' }, login.body.accessToken);

  // 5: fraud check with page context (listing with a deliberately anomalous price)
  const anom = await Listing.findOne({ scenarioLabel: 'PRICE_ANOMALY' }).lean();
  await chat('5. Rủi ro: shop giá thấp bất thường (ngữ cảnh trang)', { message: 'Shop này có đáng tin không? Giá thấp hơn các shop khác nhiều.', context: { listingId: String(anom._id) } });

  // 6: screenshot -> cheapest AND most trustworthy seller (use a catalog photo as the "screenshot")
  const sample = await Listing.findOne({ scenarioLabel: 'PRICE_ANOMALY' }).populate('productId', 'name imageUrl').lean();
  const imgFile = path.resolve(here, '..', 'data', 'images', sample.productId.imageUrl.replace('/api/v1/assets/images/', ''));
  const buf = fs.readFileSync(imgFile); const mime = imgFile.endsWith('.webp') ? 'image/webp' : 'image/jpeg';
  console.log(`\n(ảnh thử: ${path.basename(imgFile)} — sản phẩm thật là "${sample.productId.name}")`);
  await chat('6. Ảnh chụp màn hình -> shop rẻ nhất + uy tín nhất', { message: 'Tôi muốn tìm mua sản phẩm này ở chỗ có giá rẻ nhất và uy tín nhất', image: { mimeType: mime, data: buf.toString('base64') } });

  // 7: returns — throw-away user with a PAID order, then ONE message does everything
  const email = `e2e-${Date.now()}@e2e.local`; created.emails.push(email);
  const reg = await api('/auth/register', { method: 'POST', body: { email, password: 'Passw0rd!x', name: 'E2E Tester' } });
  const tok = reg.body.accessToken;
  const shirt = (await Listing.find({ status: 'ACTIVE', stockQuantity: { $gt: 20 } }).populate('productId', 'name categorySlug').lean()).find((l) => l.productId.categorySlug === 'fashion' && !l.scenarioLabel);
  await api('/cart/items', { method: 'POST', token: tok, body: { listingId: String(shirt._id), quantity: 1 } });
  const v = await api('/checkout/validate', { method: 'POST', token: tok });
  const o = await api('/orders', { method: 'POST', token: tok, body: { confirm: true, confirmToken: v.body.confirmToken, idempotencyKey: `e2e-${Date.now()}-key`, shippingAddress: { fullName: 'E2E', phone: '0900000000', line: 'Địa chỉ giả lập' } } });
  const s = await api('/payments/mock-sessions', { method: 'POST', token: tok, body: { orderId: o.body.order.id } });
  await api(`/payments/mock-sessions/${s.body.session.id}/simulate-success`, { method: 'POST', token: tok, body: { confirm: true } });
  console.log(`\n(đơn thử: ${o.body.order.code} — "${shirt.productId.name}")`);
  await chat('7. Trả hàng chỉ bằng một tin nhắn', { message: 'Tôi muốn trả hàng món này vì nó giao sai màu' }, tok);
  const rets = await api('/returns', { token: tok });
  console.log('-> yêu cầu trả hàng trong DB:', JSON.stringify(rets.body.items.map((r) => ({ code: r.code, status: r.status, reason: r.reasonCode, refund: r.refundAmountVnd, via: r.requestedVia }))));
  await chat('8. Hỏi tiến trình', { message: 'Yêu cầu trả hàng của tôi đang ở bước nào?' }, tok);
} finally {
  // cleanup everything the evaluation created
  const users = await User.find({ email: { $in: created.emails } }, '_id').lean(); const ids = users.map((u) => u._id);
  const orders = await Order.find({ userId: { $in: ids } }, '_id').lean();
  const convs = await AiConversation.find({ userId: { $in: ids } }, '_id').lean();
  await Promise.all([ReturnRequest.deleteMany({ userId: { $in: ids } }), PaymentSession.deleteMany({ userId: { $in: ids } }), Order.deleteMany({ userId: { $in: ids } }), Cart.deleteMany({ userId: { $in: ids } }),
    AiMessage.deleteMany({ conversationId: { $in: convs.map((c) => c._id) } }), AiConversation.deleteMany({ userId: { $in: ids } }), AuditLog.deleteMany({ actorId: { $in: ids } }), User.deleteMany({ _id: { $in: ids } })]);
  console.log(`\n(đã dọn dữ liệu thử: ${ids.length} user, ${orders.length} đơn)`);
  void AiRun; void AiToolExecution; void RiskReport; void Product;
  await disconnectDb();
}
