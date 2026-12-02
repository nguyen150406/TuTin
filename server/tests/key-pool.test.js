import { describe, it, expect } from 'vitest';
import { KeyPoolProvider, AiError } from '../src/ai/provider.js';
import { loadConfig } from '../src/config.js';

const ok = (tag) => ({ async generate() { return { text: tag, functionCalls: [], usage: {} }; } });
const fail = (code, extra = {}) => ({ async generate() { throw Object.assign(new AiError(code, code, { httpStatus: 429, retryable: true }), extra); } });

describe('per-feature key pools', () => {
  it('parses per-feature keys and models from env', () => {
    const c = loadConfig({ GEMINI_API_KEY: 'd1', GEMINI_API_KEYS: 'd2,d3', GEMINI_API_KEYS_SELLER: 's1, s2', GEMINI_API_KEY_LISTING: 'l1', GEMINI_MODEL_LISTING: 'vision-x' });
    expect(c.ai.defaultKeys).toEqual(['d1', 'd2', 'd3']);
    expect(c.ai.pools.seller.keys).toEqual(['s1', 's2']); expect(c.ai.pools.listing).toEqual({ keys: ['l1'], model: 'vision-x' });
    expect(c.ai.pools.buyer.keys).toEqual([]);
  });

  it('switches to the next key on quota errors and cools the exhausted key down', async () => {
    const pool = new KeyPoolProvider({ feature: 'seller', keys: ['aaaa1111', 'bbbb2222'] });
    pool.slots[0].p = fail('QUOTA_EXCEEDED'); pool.slots[1].p = ok('from-key-2');
    expect((await pool.generate({})).text).toBe('from-key-2');
    const st = pool.status();
    expect(st.keys[0]).toMatchObject({ key: '…1111', available: false, lastError: 'QUOTA_EXCEEDED' });
    expect(JSON.stringify(st)).not.toContain('aaaa1111'); // keys are never exposed in full
    // while key 1 cools down, every call goes to key 2
    for (let i = 0; i < 3; i++) expect((await pool.generate({})).text).toBe('from-key-2');
  });

  it('does not burn keys on non-key errors and reports quota when every key is exhausted', async () => {
    const pool = new KeyPoolProvider({ feature: 'buyer', keys: ['k1', 'k2'] });
    pool.slots[0].p = fail('AI_TIMEOUT'); pool.slots[1].p = ok('x');
    await expect(pool.generate({})).rejects.toMatchObject({ code: 'AI_TIMEOUT' });
    expect(pool.status().keys.every((k) => k.available)).toBe(true);
    pool.slots[0].p = fail('QUOTA_EXCEEDED'); pool.slots[1].p = fail('QUOTA_EXCEEDED');
    await expect(pool.generate({})).rejects.toMatchObject({ code: 'QUOTA_EXCEEDED' });
    expect(new KeyPoolProvider({ feature: 'x', keys: [] }).configured).toBe(false);
  });
});
