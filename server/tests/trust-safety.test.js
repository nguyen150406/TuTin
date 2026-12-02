import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { bootstrap, disconnectDb, loginAs } from './helpers.js';
import { FraudCase, FraudScan, Seller, Listing, User, AuditLog, AiToolExecution, MediaAsset } from '../src/models/index.js';
import { setProvider, AiError } from '../src/ai/provider.js';
import { runFraudScan } from '../src/services/fraud-scan.js';
import { buildTrustReport, isPlatformTrustQuestion } from '../src/ai/trust-agent.js';
import { executeTool } from '../src/ai/tools.js';
import { TRUST_AGENT } from '../src/ai/agents.js';
import { detectRefundAbuse } from '../src/services/fraud-detect.js';
import { createReturn } from '../src/services/returns.js';
import { config } from '../src/config.js';

let api; let admin;
const offline = { name: 'none', model: 'none', configured: false, async generate() { throw new Error('unused'); } };
beforeAll(async () => { ({ api } = await bootstrap()); admin = await loginAs(api, 'admin@trustmart.demo'); }, 240000);
afterAll(disconnectDb);
beforeEach(() => setProvider(offline));

const caseOf = async (code, detector) => {
  const s = await Seller.findOne({ code }).lean();
  return FraudCase.findOne({ detector, $or: [{ entityId: s._id }, { relatedSellerIds: s._id }] }).lean();
};

describe('Trust & Safety self-check', () => {
  it('a scan catches every fraud scenario with the right detector and flags none of the lookalikes', async () => {
    const r = await api.post('/api/v1/admin/trust/scan').set(admin.auth).send({});
    expect(r.status).toBe(200);
    expect(r.body.report.mode).toBe('rules'); // no AI key -> rule-based report, never no report
    expect(r.body.report.text).toMatch(/Cần xử lý ngay/);
    const ov = (await api.get('/api/v1/admin/trust/overview').set(admin.auth)).body;
    const ev = ov.latestScan.evaluation;
    expect(ev.fn).toBe(0); expect(ev.fp).toBe(0);
    expect(ev.recall).toBe(1); expect(ev.precision).toBe(1);
    expect(ev.tp).toBeGreaterThanOrEqual(15); // 12 lab + 6 base-seed scenarios
    expect(ev.tn).toBeGreaterThanOrEqual(25); // innocent lookalikes + normal base shops + demo shop
    expect(ev.outsideAnswerKey).toEqual([]);
    expect((await caseOf('SLR-709', 'NON_DELIVERY')).severity).toBe('CRITICAL');
    const linked = await caseOf('SLR-707', 'LINKED_ACCOUNTS');
    expect(linked.signals.map((s) => s.code)).toEqual(expect.arrayContaining(['SHARED_PHONE', 'SHARED_BANK', 'BANNED_MEMBER']));
    expect((await caseOf('SLR-703', 'FEE_EVASION')).impact.revenueLossVnd).toBeGreaterThan(0);
    expect(await caseOf('SLR-900', 'BRUSHING')).toBeNull(); // 5,000-order demo shop is clean
    expect(ov.open.total).toBeGreaterThan(10);
  }, 60000);

  it('only admins can see or run it', async () => {
    const buyer = await loginAs(api, 'buyer@trustmart.demo');
    expect((await api.get('/api/v1/admin/trust/overview').set(buyer.auth)).status).toBe(403);
    expect((await api.post('/api/v1/admin/trust/scan').set(buyer.auth).send({})).status).toBe(403);
    expect((await api.get('/api/v1/admin/trust/cases')).status).toBe(401);
    const r = await executeTool('trust_case_detail', { case_code: 'FC-0001' }, { role: 'buyer', cards: [] }, TRUST_AGENT.tools);
    expect(r.ok).toBe(false); expect(r.error.code).toBe('FORBIDDEN');
  });

  it('re-scanning updates the same cases; a dismissed case stays dismissed unless it gets worse', async () => {
    const before = await FraudCase.countDocuments();
    const scan = await runFraudScan({ trigger: 'TEST' });
    expect(scan.newCaseCodes).toEqual([]);
    expect(await FraudCase.countDocuments()).toBe(before);
    const c = await caseOf('SLR-701', 'REVIEW_MANIPULATION');
    const noNote = await api.post(`/api/v1/admin/trust/cases/${c.code}/action`).set(admin.auth).send({ action: 'DISMISS', confirm: true });
    expect(noNote.body.error.code).toBe('NOTE_REQUIRED');
    await api.post(`/api/v1/admin/trust/cases/${c.code}/action`).set(admin.auth).send({ action: 'DISMISS', note: 'Đã gộp vào ca tự mua của cùng shop', confirm: true }).expect(200);
    await runFraudScan({ trigger: 'TEST' });
    expect((await FraudCase.findOne({ code: c.code }).lean()).status).toBe('DISMISSED');
  }, 60000);

  it('admin actions need explicit confirmation, hit the shop and its linked live shops, and are audited', async () => {
    const c = await caseOf('SLR-707', 'LINKED_ACCOUNTS');
    expect((await api.post(`/api/v1/admin/trust/cases/${c.code}/action`).set(admin.auth).send({ action: 'SUSPEND_SELLER' })).status).toBe(400);
    const r = await api.post(`/api/v1/admin/trust/cases/${c.code}/action`).set(admin.auth).send({ action: 'SUSPEND_SELLER', note: 'Lách lệnh khóa', confirm: true });
    expect(r.status).toBe(200);
    const [s707, s708, s706] = await Promise.all(['SLR-707', 'SLR-708', 'SLR-706'].map((code) => Seller.findOne({ code }).lean()));
    expect(s707.status).toBe('SUSPENDED'); expect(s708.status).toBe('SUSPENDED'); expect(s706.status).toBe('BANNED');
    expect(s707.payoutHold).toBe(true);
    expect(await Listing.countDocuments({ sellerId: { $in: [s707._id, s708._id] }, status: 'ACTIVE' })).toBe(0);
    expect(await AuditLog.countDocuments({ action: 'FRAUD_CASE_SUSPEND_SELLER', entityId: c.code })).toBe(1);
    // buyer-only action on a seller case is refused
    expect((await api.post(`/api/v1/admin/trust/cases/${c.code}/action`).set(admin.auth).send({ action: 'RESTRICT_RETURNS', confirm: true })).body.error.code).toBe('ACTION_NOT_APPLICABLE');
    // handled problems still count as caught in the self-check
    const scan = await runFraudScan({ trigger: 'TEST' });
    expect(scan.evaluation.fn).toBe(0);
  }, 60000);

  it('restricting a refund abuser blocks new return requests', async () => {
    const u = await User.findOne({ email: 'lab-buyer-r01@lab.trustmart.demo' }).lean();
    const c = await FraudCase.findOne({ detector: 'REFUND_ABUSE', entityId: u._id }).lean();
    await api.post(`/api/v1/admin/trust/cases/${c.code}/action`).set(admin.auth).send({ action: 'RESTRICT_RETURNS', confirm: true }).expect(200);
    await expect(createReturn(u._id, { confirm: true, idempotencyKey: 'restricted-check-1' })).rejects.toMatchObject({ code: 'RETURNS_RESTRICTED' });
  });

  it('the same photo on two items of ONE order is not abuse; across orders it is', () => {
    const ret = (code, orderId, h) => ({ code, orderId, sellerId: 's1', reasonCode: 'DAMAGED', status: 'REFUNDED', refundAmountVnd: 100000, evidence: [{ sha256: h }] });
    const w = (rets) => ({ returnsByUser: new Map([['u1', rets]]), ordersByUser: new Map([['u1', Array(10).fill({})]]), users: [{ _id: 'u1', name: 'A', email: 'a@x' }] });
    expect(detectRefundAbuse(w([ret('R1', 'o1', 'h'), ret('R2', 'o1', 'h')]), 'u1')).toBeNull();
    expect(detectRefundAbuse(w([ret('R1', 'o1', 'h'), ret('R2', 'o2', 'h'), ret('R3', 'o3', 'h'), ret('R4', 'o4', 'h')]), 'u1').signals.map((s) => s.code)).toContain('REUSED_PHOTOS');
  });

  it('uploaded images get a content fingerprint', async () => {
    const m = await MediaAsset.create({ mimeType: 'image/png', data: Buffer.from('same-bytes'), bytes: 10 });
    expect(m.sha256).toMatch(/^[a-f0-9]{64}$/);
  });
});

describe('Trust & Safety agent report', () => {
  const usage = { inputTokens: 10, outputTokens: 10 };
  it('AI report reads the scan through tools and cannot cite case codes it never saw', async () => {
    const scan = await FraudScan.findOne().sort({ startedAt: -1 });
    let seen;
    const provider = { name: 'fake', model: 'fake-model', configured: true, step: 0,
      async generate(req) {
        if (this.step++ === 0) return { text: '', functionCalls: [{ name: 'trust_scan_overview', args: {} }], modelContent: { role: 'model', parts: [{ functionCall: { name: 'trust_scan_overview', args: {} } }] }, usage };
        seen = req.contents.at(-1).parts[0].functionResponse.response.result;
        const real = seen.top_open_cases[0].case_code;
        return { text: `**🔴 Báo cáo.** Ưu tiên ${real}. Xem thêm FC-9999.`, functionCalls: [], modelContent: { role: 'model', parts: [{ text: 'x' }] }, usage };
      } };
    const rep = await buildTrustReport(scan, { provider });
    expect(rep.mode).toBe('ai');
    expect(rep.text).toContain(seen.top_open_cases[0].case_code);
    expect(rep.text).not.toContain('FC-9999');
    expect(seen.self_check_on_synthetic_answer_key.recall).toBe(1);
    expect(await AiToolExecution.countDocuments({ toolName: 'trust_scan_overview', ok: true })).toBeGreaterThan(0);
  });

  it('falls back to the rule-based report when the AI quota is exhausted', async () => {
    const scan = await FraudScan.findOne().sort({ startedAt: -1 });
    const rep = await buildTrustReport(scan, { provider: { name: 'f', model: 'f', configured: true, async generate() { throw new AiError('QUOTA_EXCEEDED', 'quota'); } } });
    expect(rep.mode).toBe('rules'); expect(rep.fallbackReason).toBe('QUOTA_EXCEEDED');
    expect(rep.text).toMatch(/Agent tự kiểm tra/);
  });

  it('cron endpoint needs the secret', async () => {
    const old = config.trust.cronSecret;
    config.trust.cronSecret = 'test-cron-secret';
    try {
      expect((await api.get('/api/v1/cron/fraud-scan')).status).toBe(401);
      expect((await api.get('/api/v1/cron/fraud-scan').set('Authorization', 'Bearer wrong')).status).toBe(401);
      const ok = await api.get('/api/v1/cron/fraud-scan').set('Authorization', 'Bearer test-cron-secret');
      expect(ok.status).toBe(200); expect(ok.body.reportMode).toBe('rules');
    } finally { config.trust.cronSecret = old; }
  }, 60000);

  it('admin asking the chat widget about platform fraud gets the Trust & Safety agent, buyers do not', async () => {
    expect(isPlatformTrustQuestion('liệt kê các shop có dấu hiệu thao túng đánh giá, lừa đảo khách hàng')).toBe(true);
    expect(isPlatformTrustQuestion('FC-0003 là gì')).toBe(true);
    expect(isPlatformTrustQuestion('shop này có lừa đảo không?')).toBe(false); // about the listing on screen -> buyer fraud agent
    expect(isPlatformTrustQuestion('Chính sách đổi trả thế nào?')).toBe(false);
    const q = { message: 'liệt kê các shop có dấu hiệu thao túng đánh giá, lừa đảo khách hàng' };
    const r = await api.post('/api/v1/ai/chat').set(admin.auth).send(q);
    expect(r.status).toBe(200);
    expect(r.body.message.agents).toEqual(['trust']);
    expect(r.body.message.mode).toBe('rules'); // offline provider -> deterministic list
    for (const code of ['SLR-701', 'SLR-702', 'SLR-709', 'SLR-024']) expect(r.body.message.content).toContain(code);
    expect(r.body.message.content).not.toContain('lab-buyer-r01'); // refund abuse is not "lừa đảo khách hàng" / review manipulation
    const buyer = await loginAs(api, 'buyer@trustmart.demo');
    const b = await api.post('/api/v1/ai/chat').set(buyer.auth).send(q);
    expect(b.body.message?.agents || []).not.toContain('trust');
  });
});

describe('role separation: buyers buy, sellers run their shop, admins oversee', () => {
  it('seller and admin accounts cannot shop; each role only reaches its own area', async () => {
    const shop = await loginAs(api, 'shop@trustmart.demo');
    const buyer = await loginAs(api, 'buyer@trustmart.demo');
    for (const who of [shop, admin]) {
      for (const [method, path, body] of [['get', '/api/v1/cart'], ['post', '/api/v1/cart/items', { listingId: 'x', quantity: 1 }], ['post', '/api/v1/checkout/validate'], ['get', '/api/v1/orders'], ['post', '/api/v1/orders', {}], ['get', '/api/v1/returns'], ['post', '/api/v1/payments/mock-sessions', {}]]) {
        const r = await api[method](path).set(who.auth).send(body || {});
        expect([path, r.status, r.body.error?.code]).toEqual([path, 403, 'ROLE_NOT_ALLOWED']);
      }
    }
    expect((await api.get('/api/v1/cart').set(buyer.auth)).status).toBe(200);
    expect((await api.get('/api/v1/seller/dashboard').set(admin.auth)).status).toBe(403); // admins do not operate shops
    expect((await api.get('/api/v1/admin/trust/overview').set(shop.auth)).status).toBe(403);
    expect((await api.get('/api/v1/seller/overview').set(buyer.auth)).status).toBe(403);
  });

  it('each role gets its own assistant in the chat endpoint', async () => {
    const shop = await loginAs(api, 'shop@trustmart.demo');
    const s = await api.post('/api/v1/ai/chat').set(shop.auth).send({ message: 'Tìm tai nghe dưới 1 triệu' });
    expect(s.status).toBe(403); expect(s.body.error.code).toBe('ROLE_NOT_ALLOWED');
    const a = await api.post('/api/v1/ai/chat').set(admin.auth).send({ message: 'Chính sách đổi trả thế nào?' });
    expect(a.status).toBe(200); expect(a.body.message.agents).toEqual(['trust']);
  });
});

