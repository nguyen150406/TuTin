import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { bootstrap, disconnectDb, loginAs } from './helpers.js';
import { setProvider } from '../src/ai/provider.js';
import { parseMoney, parseDate, parseSettlementFile } from '../src/services/reconcile-parse.js';
import { DEMO_SHOP_EMAIL } from '../src/seed/demo-shop.js';

let api; let shop;
const none = { name: 'none', model: 'none', configured: false, async generate() { throw new Error('no llm'); } };
beforeAll(async () => { ({ api } = await bootstrap()); shop = await loginAs(api, DEMO_SHOP_EMAIL); });
afterAll(disconnectDb);
beforeEach(() => setProvider(none));

const sample = async (key) => (await api.get(`/api/v1/seller/reconciliation/samples/${key}`).set(shop.auth).buffer(true).parse((res, cb) => { let d = ''; res.on('data', (c) => { d += c; }); res.on('end', () => cb(null, d)); })).body;

describe('parsing', () => {
  it('reads Vietnamese, English and accounting number formats', () => {
    expect(parseMoney('1.234.000')).toBe(1234000); expect(parseMoney('1,234,000.00')).toBe(1234000); expect(parseMoney('1234000.00')).toBe(1234000);
    expect(parseMoney('(12.000)')).toBe(-12000); expect(parseMoney('-23340.00')).toBe(-23340); expect(parseMoney('389.000 đ')).toBe(389000); expect(parseMoney('0')).toBe(0); expect(parseMoney('')).toBe(null);
    expect(parseDate('05/11/2026').getMonth()).toBe(10); expect(parseDate('2026-11-05').getDate()).toBe(5);
  });
});

describe('reconciliation run', () => {
  it('detects every planted discrepancy across three marketplaces', async () => {
    const files = [];
    for (const [key, name] of [['TRUSTMART', 'trustmart_quyet_toan.csv'], ['SHOPGO', 'shopgo_settlement.csv'], ['MUANHANH', 'muanhanh_payout_report.csv']]) files.push({ name, content: await sample(key) });
    const r = await api.post('/api/v1/seller/reconciliation/run').set(shop.auth).send({ files });
    expect(r.status).toBe(200);
    const types = (ch) => new Set(r.body.issues.filter((i) => i.channel === ch).map((i) => i.type));
    expect(r.body.files.map((f) => f.mappingSource)).toEqual(['template:TRUSTMART_V1', 'template:SHOPGO_V2', 'template:MUANHANH_WEB']);
    expect([...types('TRUSTMART')]).toEqual(['MISSING_PAYOUT']);
    for (const t of ['MISSING_PAYOUT', 'COMMISSION_OVERCHARGE', 'DUPLICATE', 'SHIPPING_FEE_WRONG', 'NET_MATH', 'REFUND_FEE']) expect(types('SHOPGO')).toContain(t);
    for (const t of ['MISSING_PAYOUT', 'PAYMENT_FEE_OVERCHARGE', 'GROSS_MISMATCH', 'NOT_IN_LEDGER', 'REFUND_FEE']) expect(types('MUANHANH')).toContain(t);
    expect(r.body.issues.filter((i) => i.type === 'MISSING_PAYOUT').length).toBe(6);
    expect(r.body.issues.filter((i) => i.type === 'COMMISSION_OVERCHARGE' && i.channel === 'SHOPGO').length).toBe(2);
    const sg = r.body.channels.find((c) => c.channel === 'SHOPGO');
    expect(sg.owedVnd).toBeGreaterThan(0); expect(sg.differenceVnd).toBe(sg.expectedNetVnd - sg.actualNetVnd);
    expect(r.body.summary.owedVnd).toBe(r.body.channels.reduce((s, c) => s + c.owedVnd, 0));
    expect(r.body.ai.mode).toBe('template'); expect(r.body.ai.disputes.length).toBe(3); expect(r.body.ai.disputes[0].body).toMatch(/Tổng đề nghị hoàn/);
    // explanations are concrete Vietnamese sentences with the order id
    const nm = r.body.issues.find((i) => i.type === 'NET_MATH'); expect(nm.explanation).toContain(nm.orderId); expect(nm.amountVnd).toBe(20000);
  });

  it('maps an unknown file layout (heuristic without AI, AI mapping when available) and validates it', async () => {
    const content = await sample('MUANHANH_APP');
    const h = await parseSettlementFile({ name: 'muanhanh_xuat_tu_app.csv', content }, { provider: none });
    expect(h.mappingSource).toBe('heuristic'); expect(h.channel).toBe('MUANHANH'); expect(h.quality).toBeGreaterThanOrEqual(0.9);
    const ai = { configured: true, async generate() { return { text: JSON.stringify({ orderId: 'Số ĐH', date: 'Ngày tiền về', status: 'Ghi chú', gross: 'Tiền hàng (VND)', commission: 'Chiết khấu sàn', serviceFee: null, paymentFee: 'Phí cổng TT', shippingFee: 'Ship shop chịu', adjustment: null, net: 'Thực nhận', channel_guess: 'MUANHANH', notes: 'Phí ghi trong ngoặc là số âm' }) }; } };
    const m = await parseSettlementFile({ name: 'file-la.csv', content }, { provider: ai });
    expect(m.mappingSource).toBe('ai'); expect(m.channel).toBe('MUANHANH'); expect(m.quality).toBeGreaterThanOrEqual(0.9);
    const bad = { configured: true, async generate() { return { text: JSON.stringify({ orderId: 'STT', date: null, status: null, gross: 'Thực nhận', commission: null, serviceFee: null, paymentFee: null, shippingFee: null, adjustment: null, net: 'Tiền hàng (VND)', channel_guess: 'UNKNOWN', notes: '' }) }; } };
    const v = await parseSettlementFile({ name: 'muanhanh.csv', content }, { provider: bad });
    expect(v.mappingSource).toMatch(/heuristic/); // a wrong AI mapping loses to the validated heuristic
  });

  it('flags a short bank transfer and the agent tool reads the latest run', async () => {
    const content = await sample('TRUSTMART');
    const r = await api.post('/api/v1/seller/reconciliation/run').set(shop.auth).send({ files: [{ name: 'trustmart.csv', content, bankReceivedVnd: 1000 }] });
    expect(r.body.issues.some((i) => i.type === 'PAYOUT_SHORT')).toBe(true);
    const c = await api.post('/api/v1/seller/ai/chat').set(shop.auth).send({ message: 'Tháng này sàn nào trả thiếu tiền cho shop?' });
    expect(c.status).toBe(200); expect(c.body.message.content).toMatch(/còn nợ shop/); expect(c.body.message.cards[0].type).toBe('seller_reconciliation');
    const page = await api.get('/api/v1/seller/reconciliation').set(shop.auth);
    expect(page.body.latest.id).toBe(r.body.id); expect(page.body.samples.length).toBe(4); expect(page.body.history.length).toBeGreaterThanOrEqual(2);
  });
});
