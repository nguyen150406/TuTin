// Multi-marketplace reconciliation — data side: channels, fee schedules, the seller's order ledger,
// demo ledger seeding and SAMPLE settlement files. ShopGo / MuaNhanh are FICTIONAL marketplaces used only to
// demonstrate different export formats; nothing here imitates a real marketplace's documents.
import { ChannelOrder, Listing, Order, mongoose } from '../models/index.js';
import { makeRand } from '../utils/rng.js';

const DAY = 86400000;
const oid = (id) => new mongoose.Types.ObjectId(String(id));
const startOfDay = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };

/** Fee schedule = the contract the seller signed with each marketplace (demo values). Rates are fractions of gross. */
export const CHANNELS = {
  TRUSTMART: {
    name: 'TrustMart', payoutLagDays: 7,
    fees: { commission: { default: 0.04 }, payment: 0.02, paymentFixed: 0, service: 0, serviceCap: 0 },
    note: 'Hoa hồng 4%, phí thanh toán 2%, không thu phí đơn hủy/hoàn.',
  },
  SHOPGO: {
    name: 'ShopGo (sàn hư cấu)', payoutLagDays: 7,
    fees: { commission: { audio: 0.05, computing: 0.05, 'phones-tablets': 0.05, 'home-appliances': 0.06, 'home-kitchen': 0.06, default: 0.07 }, payment: 0.025, paymentFixed: 0, service: 0.03, serviceCap: 40000 },
    note: 'Hoa hồng 5% (điện tử) / 6% (gia dụng) / 7% (khác), phí thanh toán 2,5%, phí dịch vụ Freeship 3% tối đa 40.000đ/đơn. Shop KHÔNG tham gia chương trình người bán trả phí vận chuyển.',
  },
  MUANHANH: {
    name: 'MuaNhanh (sàn hư cấu)', payoutLagDays: 5,
    fees: { commission: { default: 0.06 }, payment: 0.018, paymentFixed: 1000, service: 0, serviceCap: 0 },
    note: 'Hoa hồng 6%, phí giao dịch 1,8% + 1.000đ/đơn, không thu phí đơn hủy/hoàn.',
  },
};

/** Fees the marketplace SHOULD charge for one ledger order, per the contract. */
export function expectedFees(channel, order) {
  const f = CHANNELS[channel].fees;
  if (order.status !== 'COMPLETED') return { commission: 0, paymentFee: 0, serviceFee: 0, shippingFee: 0, net: 0 };
  const g = order.grossVnd;
  const commission = Math.round(g * (f.commission[order.categorySlug] ?? f.commission.default));
  const paymentFee = Math.round(g * f.payment + f.paymentFixed);
  const serviceFee = f.service ? Math.min(f.serviceCap || Infinity, Math.round(g * f.service)) : 0;
  const shippingFee = order.sellerShippingVnd || 0;
  return { commission, paymentFee, serviceFee, shippingFee, net: g - commission - paymentFee - serviceFee - shippingFee };
}

/** The seller's ledger for a channel and period (TrustMart = real orders in the DB). */
export async function loadLedger(sellerId, channel, from, to) {
  if (channel === 'TRUSTMART') {
    const orders = await Order.find({ 'items.sellerId': oid(sellerId), placedAt: { $gte: from, $lte: to }, status: { $in: ['COMPLETED', 'REFUNDED', 'CANCELLED'] } }).populate('items.productId', 'categorySlug').lean();
    return orders.map((o) => {
      const mine = o.items.filter((it) => String(it.sellerId) === String(sellerId));
      return { orderCode: o.code, placedAt: o.placedAt, status: o.status, categorySlug: mine[0]?.productId?.categorySlug, grossVnd: mine.reduce((s, it) => s + it.priceSnapshot * it.quantity, 0), sellerShippingVnd: 0, items: mine.map((it) => ({ name: it.nameSnapshot, quantity: it.quantity })) };
    });
  }
  return ChannelOrder.find({ sellerId: oid(sellerId), channel, placedAt: { $gte: from, $lte: to } }).lean();
}

/** Default reconciliation period: the 30 days that ended `lag` days ago (orders already due for payout). */
export function defaultPeriod(now = new Date()) {
  const to = new Date(startOfDay(now) - 7 * DAY - 1);
  return { from: new Date(startOfDay(now) - 37 * DAY), to };
}

// ---------------------------------------------------------------- demo ledger
export async function ensureDemoChannelOrders(sellerId, now = new Date()) {
  if (await ChannelOrder.countDocuments({ sellerId })) return 0;
  const r = makeRand(424242);
  const listings = await Listing.find({ sellerId, status: 'ACTIVE' }).populate('productId', 'name categorySlug').lean();
  const pool = listings.filter((l) => l.priceVnd < 5_000_000);
  const docs = [];
  for (const [channel, perDay, prefix] of [['SHOPGO', 6, 'SG'], ['MUANHANH', 4, 'MN']]) {
    let seq = 1;
    for (let d = 60; d >= 1; d--) {
      const day = new Date(startOfDay(now) - d * DAY);
      const n = Math.max(0, Math.round(perDay * r.float(0.6, 1.4)));
      for (let k = 0; k < n; k++) {
        const items = [r.pick(pool)]; if (r.chance(0.12)) items.push(r.pick(pool));
        const lines = items.map((l) => ({ name: l.productId.name, quantity: r.chance(0.15) ? 2 : 1, priceVnd: l.priceVnd }));
        const roll = r.next();
        const yymmdd = `${String(day.getFullYear()).slice(2)}${String(day.getMonth() + 1).padStart(2, '0')}${String(day.getDate()).padStart(2, '0')}`;
        docs.push({ sellerId, channel, orderCode: channel === 'SHOPGO' ? `SG${yymmdd}${String(seq++).padStart(4, '0')}` : `MN-${String(70000 + seq++)}`, placedAt: new Date(day.getTime() + r.int(8, 22) * 3600000),
          status: roll < 0.04 ? 'CANCELLED' : roll < 0.08 ? 'REFUNDED' : 'COMPLETED', categorySlug: items[0].productId.categorySlug, items: lines, grossVnd: lines.reduce((s, x) => s + x.priceVnd * x.quantity, 0), sellerShippingVnd: 0 });
      }
    }
  }
  await ChannelOrder.insertMany(docs, { ordered: false });
  return docs.length;
}

// ---------------------------------------------------------------- sample settlement files
const vi = (n) => Math.round(n).toLocaleString('vi-VN'); // 1.234.000
const en = (n) => (Math.round(n * 100) / 100).toFixed(2); // 1234000.00
const ddmmyyyy = (d) => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
const iso = (d) => d.toISOString().slice(0, 10);
const csvCell = (v, sep) => { const s = String(v ?? ''); return s.includes(sep) || s.includes('"') || s.includes('\n') ? `"${s.replace(/"/g, '""')}"` : s; };
const toCsv = (header, rows, sep = ',') => `﻿${[header, ...rows].map((r) => r.map((c) => csvCell(c, sep)).join(sep)).join('\r\n')}\r\n`;

export const SAMPLES = {
  TRUSTMART: { file: 'trustmart_quyet_toan.csv', label: 'TrustMart — file quyết toán chuẩn' },
  SHOPGO: { file: 'shopgo_settlement.csv', label: 'ShopGo — dấu chấm phẩy, số kiểu 1.234.000' },
  MUANHANH: { file: 'muanhanh_payout_report.csv', label: 'MuaNhanh — tiêu đề tiếng Anh, phí số âm' },
  MUANHANH_APP: { file: 'muanhanh_xuat_tu_app.csv', label: 'MuaNhanh — xuất từ app, định dạng lạ (AI tự nhận diện cột)', channel: 'MUANHANH' },
};

/** Build a sample settlement CSV from the ledger with a few deliberate, realistic discrepancies baked in. */
export async function buildSampleFile(sellerId, key, now = new Date()) {
  const channel = SAMPLES[key].channel || key;
  const { from, to } = defaultPeriod(now);
  const ledger = (await loadLedger(sellerId, channel, from, to)).sort((a, b) => a.placedAt - b.placedAt);
  const r = makeRand(key.length * 7919 + 17);
  const done = ledger.filter((o) => o.status === 'COMPLETED');
  const bad = ledger.filter((o) => o.status !== 'COMPLETED');
  const lines = done.map((o) => ({ o, ...expectedFees(channel, o), gross: o.grossVnd, adj: 0, status: 'Hoàn thành' }));
  const take = (n) => { const out = []; for (let i = 0; i < n && lines.length > 10; i++) out.push(lines.splice(r.int(0, lines.length - 1), 1)[0]); return out; };
  const pickLine = () => lines[r.int(0, lines.length - 1)];
  // --- discrepancies (differ per marketplace) ---
  if (channel === 'TRUSTMART') take(1); // one completed order missing from the payout
  if (channel === 'SHOPGO') {
    take(3); // missing payouts
    for (let i = 0; i < 2; i++) { const l = pickLine(); l.commission = Math.round(l.gross * 0.07); } // commission at 7% instead of 5–6%
    lines.push({ ...pickLine() }); // same order paid twice (duplicate line)
    const ship = pickLine(); ship.shippingFee = 25000; // shipping charged although shop is not in the programme
    const math = pickLine(); math.netOverride = math.gross - math.commission - math.paymentFee - math.serviceFee - math.shippingFee - 20000; // payout short by 20k
    if (bad[0]) { const o = bad[0]; const g = o.grossVnd; lines.push({ o, gross: g, commission: Math.round(g * 0.05), paymentFee: Math.round(g * 0.025), serviceFee: 0, shippingFee: 0, adj: -g, status: 'Hoàn tiền' }); } // refunded order still charged fees
  }
  if (channel === 'MUANHANH') {
    take(2);
    for (let i = 0; i < 2; i++) { const l = pickLine(); l.paymentFee = Math.round(l.gross * 0.028 + 1000); } // transaction fee 2.8% instead of 1.8%
    const v = pickLine(); v.gross -= 50000; // marketplace voucher wrongly deducted from the shop's item price
    lines.push({ o: { orderCode: 'MN-99901', placedAt: to }, gross: 389000, commission: 23340, paymentFee: 8002, serviceFee: 0, shippingFee: 0, adj: 0, status: 'Completed' }); // order not in the ledger
    if (bad[0]) { const o = bad[0]; const g = o.grossVnd; lines.push({ o, gross: 0, commission: Math.round(g * 0.06), paymentFee: 1000, serviceFee: 0, shippingFee: 0, adj: 0, status: 'Cancelled' }); } // cancelled order with fees
  }
  lines.sort((a, b) => new Date(a.o.placedAt) - new Date(b.o.placedAt));
  const net = (l) => l.netOverride ?? (l.gross + l.adj - l.commission - l.paymentFee - l.serviceFee - l.shippingFee);
  const payDate = (l) => new Date(new Date(l.o.placedAt).getTime() + CHANNELS[channel].payoutLagDays * DAY);
  let csv;
  if (key === 'TRUSTMART') csv = toCsv(['ma_don', 'ngay_quyet_toan', 'tong_tien_hang', 'phi_hoa_hong', 'phi_thanh_toan', 'phi_van_chuyen', 'dieu_chinh', 'tien_thanh_toan'], lines.map((l) => [l.o.orderCode, iso(payDate(l)), l.gross, l.commission, l.paymentFee, l.shippingFee, l.adj, net(l)]));
  else if (key === 'SHOPGO') csv = toCsv(['Mã đơn hàng', 'Ngày thanh toán', 'Trạng thái', 'Doanh thu sản phẩm', 'Phí cố định', 'Phí dịch vụ', 'Phí thanh toán', 'Phí vận chuyển người bán trả', 'Hoàn tiền', 'Tổng tiền được thanh toán'], lines.map((l) => [l.o.orderCode, ddmmyyyy(payDate(l)), l.status, vi(l.gross), vi(l.commission), vi(l.serviceFee), vi(l.paymentFee), vi(l.shippingFee), vi(l.adj), vi(net(l))]), ';');
  else if (key === 'MUANHANH') csv = toCsv(['Order No.', 'Settlement Date', 'Order Status', 'Item Price', 'Commission Fee', 'Transaction Fee', 'Shipping Fee', 'Adjustment', 'Payout Amount'], lines.map((l) => [l.o.orderCode, iso(payDate(l)), l.status === 'Hoàn thành' ? 'Completed' : l.status, en(l.gross), en(-l.commission), en(-l.paymentFee), en(-l.shippingFee), en(l.adj), en(net(l))]));
  else csv = toCsv(['STT', 'Số ĐH', 'Ngày tiền về', 'Tiền hàng (VND)', 'Chiết khấu sàn', 'Phí cổng TT', 'Ship shop chịu', 'Thực nhận', 'Ghi chú'], lines.map((l, i) => [i + 1, l.o.orderCode, ddmmyyyy(payDate(l)), `${vi(l.gross)} đ`, `(${vi(l.commission)})`, `(${vi(l.paymentFee)})`, l.shippingFee ? `(${vi(l.shippingFee)})` : '0', `${vi(net(l))} đ`, l.status === 'Hoàn thành' ? '' : l.status]));
  return { filename: SAMPLES[key].file, channel, csv, period: { from, to } };
}
