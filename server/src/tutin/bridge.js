// Cầu nối TuTin <-> TrustMart: đổi dữ liệu thật của TrustMart (giỏ, đơn, ngân sách trong MongoDB) sang dạng engine TuTin hiểu,
// chạy engine (luật trước, 0 token), rồi đổi câu trả lời về thuật ngữ / đường dẫn / quy trình của TrustMart.
// Không ghi log nội dung tin nhắn. Engine chỉ đọc; mọi việc ghi (thêm giỏ, hủy đơn, trả hàng…) do trình duyệt gọi API TrustMart
// sau khi người dùng bấm (việc đảo ngược được thì TuTin làm ngay, việc tiền bạc chờ người dùng xác nhận).
import crypto from 'node:crypto';
import { Cart, Listing, Order, Product, ReturnRequest } from '../models/index.js';
import { config } from '../config.js';
import { describeOrder, previewReturn, REASONS, RETURN_WINDOW_DAYS, STATUS_LABEL as RETURN_STATUS } from '../services/returns.js';
import { analyzeListing, persistReport } from '../services/risk.js';
import { AssistantRequest, SIGNAL_TEXT, TUTIN_BUILD, detectPaymentSignals, imgUrl, productById, respond, scanPii } from './engine.mjs';
import { CAT_MAP, cmIdOf, listingIdsFor } from './catalog.js';
import { norm } from '../utils/text.js';

const DAY = 86_400_000;
/** Danh mục TrustMart gốc -> mã danh mục TuTin (để chi tiêu theo danh mục và hạn mức danh mục dùng chung một bộ mã). */
const TM_TO_CM = { 'phones-tablets': 'dien-thoai', audio: 'am-thanh', 'home-appliances': 'gia-dung', 'home-kitchen': 'nha-bep', beauty: 'lam-dep', fashion: 'thoi-trang', pets: 'thu-cung', computing: 'phu-kien-so',
  'sports-outdoor': 'the-thao', 'mom-baby': 'me-be', 'home-living': 'noi-that', stationery: 'van-phong-pham', health: 'suc-khoe', 'snacks-gifts': 'an-vat', 'auto-moto': 'phu-kien-xe' };
/** Engine chỉ đọc đơn khi có "khóa người mua"; ở TrustMart đó là HMAC của mã tài khoản (không đoán ngược được). */
const buyerKey = (userId) => crypto.createHmac('sha256', config.jwtSecret || 'tutin').update(`tutin:${userId}`).digest('hex');
const vnDate = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(d);
/** Mã đơn ngắn cho engine (engine giới hạn 10 ký tự): "t" + 9 ký tự cuối ObjectId. */
export const orderAlias = (id) => `t${String(id).slice(-9)}`;

const ORDER_STATUS = {
  PENDING_PAYMENT: ['cho_xac_nhan', 'Chờ thanh toán (mô phỏng)'],
  PAYMENT_FAILED: ['cho_xac_nhan', 'Thanh toán chưa thành công – thanh toán lại hoặc hủy đơn'],
  PAID: ['da_giao', 'Đã thanh toán, đang giao – bấm “Đã nhận được hàng” khi nhận'],
  COMPLETED: ['da_giao', 'Đã nhận hàng'],
  REFUNDED: ['da_giao', 'Đã hoàn tiền (mô phỏng)'],
  CANCELLED: ['da_huy', 'Đã hủy'],
};
const RETURN_STATUS_TUTIN = { PENDING_SELLER: 'dang_xem', APPROVED: 'dong_y', IN_TRANSIT: 'dong_y', REFUNDED: 'dong_y', REJECTED: 'da_huy', CANCELLED: 'da_huy' };

/** Đơn TrustMart của người dùng -> OrderView của TuTin (mỗi đơn một dòng; đơn nhiều món ghi "+N món khác"). */
export async function loadOrders(userId, now = new Date()) {
  const byAlias = new Map();
  if (!userId) return { views: [], byAlias };
  const orders = await Order.find({ userId }).sort({ placedAt: -1, createdAt: -1 }).limit(20).lean();
  if (!orders.length) return { views: [], byAlias };
  const lids = orders.flatMap((o) => o.items.map((i) => i.listingId)).filter(Boolean);
  const pids = orders.flatMap((o) => o.items.map((i) => i.productId)).filter(Boolean);
  const [listings, products, returns] = await Promise.all([
    Listing.find({ _id: { $in: lids } }, 'code').lean(),
    Product.find({ _id: { $in: pids } }, 'imageUrl categorySlug').lean(),
    ReturnRequest.find({ userId, orderId: { $in: orders.map((o) => o._id) } }).sort({ createdAt: -1 }).lean(),
  ]);
  const L = new Map(listings.map((l) => [String(l._id), l]));
  const P = new Map(products.map((p) => [String(p._id), p]));
  const views = orders.map((o) => {
    const it = o.items[0] || {};
    const cm = cmIdOf(L.get(String(it.listingId))?.code);
    const placed = new Date(o.placedAt || o.createdAt);
    const windowEnds = placed.getTime() + RETURN_WINDOW_DAYS * DAY;
    const [status, label] = ORDER_STATUS[o.status] || ['cho_xac_nhan', o.status];
    const rr = returns.find((r) => String(r.orderId) === String(o._id) && r.active) || returns.find((r) => String(r.orderId) === String(o._id));
    const more = o.items.length - 1;
    const alias = orderAlias(o._id);
    byAlias.set(alias, String(o._id));
    return {
      id: alias, code: o.code, product_id: cm || '0', product: `${it.nameSnapshot || 'Đơn hàng'}${more > 0 ? ` (+${more} món khác)` : ''}`,
      image: P.get(String(it.productId))?.imageUrl, shop: it.sellerNameSnapshot || '', cat: (cm && productById(cm)?.cat) || TM_TO_CM[P.get(String(it.productId))?.categorySlug] || 'khac',
      price_vnd: it.priceSnapshot || 0, quantity: o.items.reduce((s, i) => s + i.quantity, 0), subtotal_vnd: o.subtotalVnd || 0, shipping_vnd: o.shippingTotalVnd || 0, discount_vnd: 0, total_vnd: o.totalVnd || 0,
      shipping_method: 'tieu_chuan', payment_method: 'vi_mo_phong', variant: (it.variantSnapshot || []).map((v) => [v.name, v.value]), return_days: RETURN_WINDOW_DAYS,
      ordered_at: vnDate(placed), created_at: placed.toISOString(), delivered_at: vnDate(placed), return_until: vnDate(new Date(windowEnds - 1)),
      status, status_label: label, steps: [], can_cancel: ['PENDING_PAYMENT', 'PAYMENT_FAILED'].includes(o.status), received: ['COMPLETED', 'REFUNDED'].includes(o.status),
      // TrustMart quyết định cuối cùng (previewReturn): đơn PAID phải bấm "đã nhận" trước, món đã trả hết thì thôi.
      returnable: ['PAID', 'COMPLETED'].includes(o.status) && now.getTime() < windowEnds, sample: false,
      return: rr ? {
        id: String(rr._id), code: rr.code, order_id: alias, reason: 'khac', reason_label: REASONS[rr.reasonCode]?.label || rr.reasonCode, resolution: 'hoan_tien', resolution_label: 'Trả hàng, hoàn tiền',
        description: '', evidence: [], by_tutin: rr.requestedVia === 'AI_ASSISTANT', created_at: new Date(rr.createdAt).toISOString(),
        status: RETURN_STATUS_TUTIN[rr.status] || 'dang_xem', status_label: RETURN_STATUS[rr.status] || rr.status, steps: [],
      } : undefined,
    };
  });
  return { views, byAlias };
}

/** Giỏ MongoDB -> dòng giỏ TuTin (chỉ món Chợ Mẫu engine biết; món khác đếm riêng). */
export async function loadCart(userId) {
  if (!userId) return { lines: [], others: 0 };
  const cart = await Cart.findOne({ userId }).lean();
  if (!cart?.items?.length) return { lines: [], others: 0 };
  const codes = new Map((await Listing.find({ _id: { $in: cart.items.map((i) => i.listingId) } }, 'code').lean()).map((l) => [String(l._id), l.code]));
  const lines = []; let others = 0;
  for (const i of cart.items) {
    const cm = cmIdOf(codes.get(String(i.listingId)));
    if (!cm) { others++; continue; }
    lines.push({ product_id: cm, options: Object.fromEntries((i.variant || []).map((v) => [v.name, v.value])), quantity: Math.min(10, i.quantity) });
  }
  return { lines: lines.slice(0, 40), others };
}

// ---------- câu trả lời: đổi về TrustMart ----------

const POLICY_TEXT = [
  '**Chính sách TrustMart (sàn mô phỏng, không có tiền thật):**',
  `• **Đổi trả:** trong ${RETURN_WINDOW_DAYS} ngày kể từ ngày đặt, sau khi bấm “Đã nhận được hàng”. Cần ít nhất 1 ảnh và mô tả rõ. Lỗi do shop (giao sai, hỏng, thiếu, khác mô tả) được duyệt tự động, shop chịu phí gửi trả; đổi ý thì shop xem xét và người mua chịu phí gửi trả.`,
  '• **Phí giao:** mỗi shop tính một lần (phí cao nhất trong các món của shop đó). Nhiều món từ 300.000đ được miễn phí giao.',
  '• **Thanh toán:** cổng thanh toán mô phỏng, không trừ tiền thật. Hiện chưa có mã giảm giá.',
  '• **An toàn:** chỉ trả tiền trong sàn – không chuyển khoản riêng cho shop, không đưa mã OTP cho ai.',
].join('\n');

const FALLBACK = new Set(['luat:chua_hieu', 'luat:hoi_san', 'luat:chinh_sach', 'kiem_chung:link']);
const POLICY = new Set(['luat:hoi_san', 'luat:chinh_sach']);

const scrubText = (t) => String(t)
  .replace(/Ví Chợ Mẫu/g, 'thanh toán mô phỏng')
  .replace(/Chợ Mẫu/g, 'TrustMart')
  .replace(/[^.!?\n]*(mã giảm|voucher|áp mã|mã lợi nhất)[^.!?\n]*[.!?]?/gi, '')
  .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
const okSuggestion = (s) => s && !/mã giảm|mã nào|dùng mã|voucher|yêu thích|khuyến mãi/i.test(s);

function hrefFor(href, lids, byAlias) {
  const sp = href.match(/^\/sp\/(\d{1,12})/);
  if (sp) return lids.get(sp[1]) ? `/item/${lids.get(sp[1])}` : '/products';
  const don = href.match(/^\/don\/([a-z0-9]{2,10})/);
  if (don) return byAlias.get(don[1]) ? `/orders/${byAlias.get(don[1])}` : '/orders';
  return { '/gio-hang': '/cart', '/don': '/orders', '/ngan-sach': '/budget', '/thanh-toan': '/checkout', '/': '/', '/ho-so': '#ho-so' }[href.split('?')[0]] || null;
}

/** Link "xem tất cả" của TuTin ("/?q=…", "/?dm=<danh mục>") -> trang tìm kiếm TrustMart. */
function moreHref(m) {
  if (!m) return undefined;
  const u = new URL(m, 'http://x');
  if (u.searchParams.get('q')) return `/products?q=${encodeURIComponent(u.searchParams.get('q'))}`;
  if (u.searchParams.get('dm')) return `/products?category=${CAT_MAP[u.searchParams.get('dm')] || ''}`;
  return '/products';
}

function collectIds(blocks) {
  const ids = [];
  const mini = (m) => m?.id && ids.push(m.id);
  const lines = (ls) => (ls || []).forEach((l) => ids.push(l.product_id));
  const act = (a) => { if (!a) return; if (a.kind === 'add_to_cart') lines(a.lines); if (a.kind === 'edit_cart') lines(a.add); const m = a.kind === 'go' && a.href.match(/^\/sp\/(\d+)/); if (m) ids.push(m[1]); };
  for (const b of blocks) {
    if (b.type === 'products') b.items.forEach((p) => mini(p.product));
    if (b.type === 'cart') b.cart.items.forEach((c) => { mini(c.product); c.alternatives?.forEach((a) => mini(a.product)); });
    if (b.type === 'size') mini(b.product);
    if (b.type === 'compare') b.items.forEach(mini);
    if (b.type === 'checkout') b.lines.forEach((l) => mini(l.product));
    if (b.type === 'actions') b.items.forEach((i) => act(i.action));
    if (b.type === 'do') act(b.action);
  }
  return ids;
}

/** Lý do trả hàng theo lời người dùng -> mã lý do của TrustMart. */
export function reasonFrom(text) {
  const t = norm(text);
  if (/hang (gia|nhai|fake|dom)|nghi (la |ngo )?(hang )?(gia|nhai|fake|dom)|khong (phai )?chinh hang/.test(t)) return 'SUSPECTED_FAKE';
  if (/sai (mau|size|co|kich|mau ma|san pham|hang|loai|phan loai)|giao (nham|sai)|nham (mau|size|hang)|khong dung (mau|size|loai)/.test(t)) return 'WRONG_ITEM';
  if (/\bthieu\b|khong co (phu kien|sac|cap|hop|day)/.test(t)) return 'MISSING_ITEM';
  if (/\bloi\b|\bhong\b|khong (chay|len|hoat dong|sac|ket noi|nhan)|\bchet\b|\btit\b|\bre re\b/.test(t)) return 'DEFECTIVE';
  if (/\bmop\b|\bmeo\b|\bbep\b|\b(bi|da) (vo|be|nut|dap|rach)\b|\bnut (vo|man|kinh)\b|\bvo (hop|kinh|man hinh)\b|rach (hop|bao bi)/.test(t)) return 'DAMAGED';
  if (/khac (mo ta|anh|hinh)|khong (giong|dung|nhu) (mo ta|anh|hinh|quang cao)/.test(t)) return 'NOT_AS_DESCRIBED';
  if (/doi y|khong (can|thich|muon|dung) nua|het nhu cau|khong vua|chat (qua|lam)|rong (qua|lam)/.test(t)) return 'CHANGED_MIND';
  return 'NOT_AS_DESCRIBED';
}

const confirmCard = (p) => ({ type: 'return_confirm', via: 'AI_ASSISTANT', orderId: p.order.id, orderCode: p.order.code, itemId: p.item.itemId, itemName: p.item.name, seller: p.item.seller, unitPriceVnd: p.item.unitPriceVnd, quantity: p.quantity,
  reasonCode: p.reason.code, reasonLabel: p.reason.label, reasonDetail: p.reasonDetail, evidenceRules: p.evidence, photos: [], refund: p.refund, process: p.process, daysLeft: p.order.daysLeft, policy: p.policy, confirmToken: p.confirmToken });

/** Soạn phiếu trả hàng bằng chính quy tắc của TrustMart (previewReturn): đủ điều kiện -> thẻ xác nhận có ô ảnh; không -> nói lý do + việc cần làm. */
async function returnBlocks(userId, orderId, message) {
  const order = await Order.findOne({ _id: orderId, userId });
  if (!order) return [{ type: 'text', text: 'Mình không tìm thấy đơn này trong tài khoản của bạn.' }];
  const info = await describeOrder(order);
  const t = norm(message);
  const named = info.items.filter((i) => norm(i.name).split(' ').filter((w) => w.length > 2).some((w) => t.includes(w)));
  const pool = named.length ? named : info.items;
  const item = pool.find((i) => i.returnable) || pool[0];
  const reasonCode = reasonFrom(message);
  // Bản nháp mô tả chỉ dùng lời người dùng + dữ liệu đơn (không bịa thêm); người dùng sửa / bổ sung trên thẻ trước khi gửi.
  const ordered = item && order.items.id(item.itemId)?.variantSnapshot?.map((v) => `${v.name.toLowerCase()} ${v.value}`).join(', ');
  const detail = `Đơn ${info.code} – ${item?.name || 'sản phẩm'}${ordered ? ` (đã đặt ${ordered})` : ''}: ${message.trim()}`.slice(0, 1000);
  const p = await previewReturn(userId, { orderRef: String(order._id), itemRef: item?.itemId, quantity: 1, reasonCode, reasonDetail: detail });
  if (p.ok) {
    return [
      { type: 'text', text: `Mình đã soạn sẵn yêu cầu trả hàng cho **${p.item.name}** (đơn ${p.order.code}), lý do: ${p.reason.label.toLowerCase()}. Bạn thêm ảnh chụp món nhận được, xem lại mô tả rồi bấm gửi – mình không tự gửi thay bạn.` },
      { type: 'tm_card', card: confirmCard(p) },
    ];
  }
  const issue = p.issues[0] || { message: 'Đơn này chưa trả hàng được.' };
  const out = [{ type: 'text', text: `${issue.message}${info.items.length > 1 && pool === info.items ? ` Đơn ${info.code} có ${info.items.length} món – nói rõ tên món muốn trả nhé.` : ''}` }];
  if (issue.code === 'ORDER_NOT_RETURNABLE' && order.status === 'PAID') {
    out.push({ type: 'actions', items: [{ label: 'Tôi đã nhận được hàng', action: { kind: 'confirm_received', order_id: orderAlias(order._id), oid: String(order._id) }, tone: 'primary' }, { label: 'Mở đơn hàng', action: { kind: 'go', href: `/orders/${order._id}` }, tone: 'quiet' }] });
    out.push({ type: 'suggest', items: [`Đơn ${order.code} đã nhận rồi, muốn trả hàng vì ${message.slice(0, 40)}`] });
  }
  return out;
}

/** Soi tin nhắn đòi chuyển tiền bằng luật (không cần model): che số tài khoản / SĐT trước, mỗi dấu hiệu kèm câu trích. */
export function scanTransfer(input) {
  const masked = scanPii(input).masked;
  const hits = detectPaymentSignals(masked);
  const seen = new Set();
  const signals = [];
  for (const h of hits) {
    if (seen.has(h.code)) continue;
    seen.add(h.code);
    const s = SIGNAL_TEXT[h.code];
    signals.push({ code: h.code, text: s?.text || h.code, severity: s?.severity || 'vua', quote: masked.slice(Math.max(0, h.index), h.index + h.length).slice(0, 80) });
  }
  const heavy = signals.some((s) => s.severity === 'nang');
  const verdict = heavy ? 'dung' : signals.length ? 'can_than' : 'chua_thay';
  return { verdict, signals: signals.slice(0, 6), masked: masked !== input };
}

/** Chạy TuTin cho một lượt chat của TrustMart. */
export async function runTutin({ user, body, aiEnabled, now = new Date() }) {
  const userId = user?._id;
  const [{ views, byAlias }, cart] = await Promise.all([loadOrders(userId, now), loadCart(userId)]);

  // ngữ cảnh trang: niêm yết Chợ Mẫu -> mã món; đơn -> mã ngắn
  const where = body.where || {};
  const context = { page: 'other' };
  if (where.listingId && /^[a-f0-9]{24}$/.test(where.listingId)) {
    const l = await Listing.findById(where.listingId, 'code').lean();
    const cm = cmIdOf(l?.code);
    if (cm) Object.assign(context, { page: 'product', product_id: cm });
  } else if (where.orderId && byAlias.size) {
    const alias = [...byAlias].find(([, id]) => id === where.orderId)?.[0];
    if (alias) Object.assign(context, { page: 'order', order_id: alias });
  } else {
    const path = String(where.path || '');
    context.page = path === '/' ? 'home' : path.startsWith('/cart') ? 'cart' : path.startsWith('/checkout') ? 'cart' : path === '/orders' ? 'orders' : path.startsWith('/budget') ? 'budget' : 'other';
  }

  const monthly = user?.budget?.monthlyVnd >= 10_000 ? user.budget.monthlyVnd : (!user && body.budget?.monthly) || undefined;
  const budget = { ...(body.budget || {}), monthly };
  const base = { buyer_key: userId ? buyerKey(userId) : undefined, message: body.message, history: body.history || [], context, cart: cart.lines, budget, profile: body.profile, memory: body.memory };
  let parsed = AssistantRequest.safeParse(base);
  if (!parsed.success) parsed = AssistantRequest.safeParse({ ...base, profile: undefined, memory: undefined, budget: monthly ? { monthly } : undefined, history: [] });
  if (!parsed.success) return { error: 'INVALID_REQUEST' };

  const out = await respond(parsed.data, { now, orders: async () => views, allowLlm: async () => false, llmReady: false });
  const route = out.usage.route;
  const lids = await listingIdsFor(collectIds(out.blocks));
  const withLid = (m) => (m ? { ...m, lid: lids.get(m.id), img: m.img && !/^(https?:)?\//.test(m.img) ? imgUrl(m.img, 200) : m.img } : m);
  const withLids = (ls) => (ls || []).map((l) => ({ ...l, lid: lids.get(l.product_id) }));
  const fixAction = (a) => {
    if (!a) return null;
    if (a.kind === 'use_voucher' || a.kind === 'favorite') return null;
    if (a.kind === 'go') { const href = hrefFor(a.href, lids, byAlias); return href ? { ...a, href } : null; }
    if (a.kind === 'add_to_cart') return { ...a, lines: withLids(a.lines) };
    if (a.kind === 'edit_cart') return { ...a, add: withLids(a.add) };
    if (a.kind === 'cancel_order' || a.kind === 'confirm_received') return byAlias.get(a.order_id) ? { ...a, oid: byAlias.get(a.order_id) } : null;
    return a;
  };

  const blocks = [];
  let fallback = FALLBACK.has(route);
  let droppedCheck = false;
  for (const b of out.blocks) {
    switch (b.type) {
      case 'text': {
        let t = scrubText(b.text);
        if (route === 'luat:dat_ngan_sach' && userId) t = t.replace('Ngân sách chỉ lưu trên máy này.', 'Ngân sách tháng lưu trong tài khoản TrustMart của bạn (trang Ngân sách); hạn mức từng danh mục chỉ lưu trên máy này.');
        if (t) blocks.push({ type: 'text', text: t });
        break;
      }
      case 'suggest': { const items = b.items.map(scrubText).filter(okSuggestion); if (items.length) blocks.push({ type: 'suggest', items }); break; }
      case 'products': blocks.push({ ...b, more: moreHref(b.more), items: b.items.map((p) => ({ ...p, product: withLid(p.product) })) }); break;
      case 'cart': blocks.push({ ...b, cart: { ...b.cart, notes: b.cart.notes.map(scrubText).filter(Boolean), items: b.cart.items.map((c) => ({ ...c, product: withLid(c.product), alternatives: (c.alternatives || []).map((a) => ({ ...a, product: withLid(a.product) })) })) } }); break;
      case 'size': blocks.push({ ...b, product: withLid(b.product) }); break;
      case 'compare': blocks.push({ ...b, items: b.items.map(withLid), verdict: scrubText(b.verdict) }); break;
      case 'checkout': {
        const { voucher, ...rest } = b; // TrustMart chưa có mã giảm giá
        blocks.push({ ...rest, budget_note: rest.budget_note ? scrubText(rest.budget_note) : undefined, lines: b.lines.map((l) => ({ ...l, product: withLid(l.product) })), others_in_cart: rest.from_cart ? 0 : cart.others + cart.lines.length });
        break;
      }
      case 'orders': blocks.push({ ...b, orders: b.orders.map((o) => ({ ...o, oid: byAlias.get(o.id) })) }); break;
      case 'actions': { const items = b.items.map((i) => ({ ...i, label: scrubText(i.label), action: fixAction(i.action) })).filter((i) => i.action && i.label); if (items.length) blocks.push({ ...b, items }); break; }
      case 'do': {
        if (b.action.kind === 'favorite') {
          blocks.push({ type: 'text', text: 'TrustMart chưa có danh sách yêu thích. Bạn có thể bỏ món này vào giỏ để mua sau (giỏ không tự đặt đơn).' });
          blocks.push({ type: 'actions', items: [{ label: 'Thêm vào giỏ', action: fixAction({ kind: 'add_to_cart', lines: [{ product_id: b.action.product_id, options: {}, quantity: 1 }] }), tone: 'primary' }] });
          break;
        }
        const a = fixAction(b.action);
        if (a) blocks.push({ ...b, action: a, done: scrubText(b.done) });
        else if (b.action.kind === 'go') blocks.push({ type: 'text', text: 'Trang này TrustMart chưa có.' });
        break;
      }
      case 'check': {
        const lead = blocks.at(-1)?.type === 'text' && /^Mình sẽ /.test(blocks.at(-1).text); // "Mình sẽ soi / đối chiếu…": kết quả có ngay bên dưới
        if (b.hints?.task === 'thanh_toan') { if (lead) blocks.pop(); blocks.push({ type: 'scan', ...scanTransfer(b.input) }); break; }
        if (b.hints?.task === 'sau_mua' && b.hints.cho_mau_order && byAlias.get(b.hints.cho_mau_order) && userId) {
          if (lead) blocks.pop();
          blocks.push(...(await returnBlocks(userId, byAlias.get(b.hints.cho_mau_order), body.message)));
          break;
        }
        if (route === 'kiem_chung:mon' && context.product_id && where.listingId) {
          const rep = await analyzeListing(where.listingId);
          if (rep) {
            const saved = await persistReport(rep, userId);
            blocks.push({ type: 'tm_card', card: { type: 'risk_report', reportId: saved.id, targetLabel: saved.targetLabel, band: saved.band, score: saved.score, scoreNote: saved.scoreNote, topSignals: saved.signals.slice(0, 4).map((s) => ({ title: s.title, severity: s.severity, evidenceRefs: s.evidence.map((e) => e.ref).slice(0, 4) })) } });
            break;
          }
        }
        droppedCheck = true; // kiểm link / kiểm món ngoài sàn: việc của trợ lý AI TrustMart (có công cụ rủi ro)
        break;
      }
      default: blocks.push(b);
    }
  }
  // Khách chưa đăng nhập: đơn, trả hàng nằm trong tài khoản.
  if (!userId && ['luat:don', 'luat:huy_don', 'luat:da_nhan', 'luat:tra_hang'].includes(route)) {
    blocks.splice(0, blocks.length, { type: 'text', text: 'Đơn hàng và yêu cầu trả hàng nằm trong tài khoản của bạn. Đăng nhập để mình xem đơn, hủy đơn hay soạn phiếu trả hàng giúp nhé.' },
      { type: 'actions', items: [{ label: 'Đăng nhập', action: { kind: 'go', href: '/login' }, tone: 'primary' }] });
  }
  // Câu về chính sách: chính sách của TrustMart, không phải của Chợ Mẫu.
  if (POLICY.has(route)) { blocks.length = 0; blocks.push({ type: 'text', text: POLICY_TEXT }, { type: 'suggest', items: ['Đơn của tôi tới đâu rồi', 'Muốn trả hàng', 'Soạn giỏ đi biển 1 triệu'] }); }
  if (droppedCheck) {
    fallback = true;
    if (!aiEnabled) blocks.splice(0, blocks.length, { type: 'text', text: route === 'kiem_chung:link'
      ? 'Trợ lý AI của TrustMart đang tắt nên mình chưa đọc được link ngoài sàn. Đừng chuyển tiền ngoài sàn; nếu món này có bán ở TrustMart, mở trang món rồi bấm “Kiểm tra rủi ro”.'
      : 'Mở trang sản phẩm rồi bấm “Kiểm tra rủi ro” để xem điểm tin cậy của shop và giá (tính bằng mã, có bằng chứng).' });
  }
  if (cart.others && ['luat:gio', 'hanh_dong:thanh_toan_gio'].includes(route)) blocks.push({ type: 'text', text: `Giỏ còn ${cart.others} món ngoài Chợ Mẫu – xem đủ ở trang Giỏ hàng.` });

  return { blocks, memory: out.memory, route, ms: Math.round(out.usage.ms), fallback: fallback && aiEnabled, engine: TUTIN_BUILD.commit };
}
