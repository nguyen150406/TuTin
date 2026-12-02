import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { bootstrap, disconnectDb } from './helpers.js';
import { executeTool } from '../src/ai/tools.js';
import { AGENTS } from '../src/ai/agents.js';
import { viKeywords } from '../src/seed/glossary.js';

let api;
beforeAll(async () => { ({ api } = await bootstrap()); });
afterAll(disconnectDb);

describe('search robustness (found while running real Gemini)', () => {
  it('a natural-language query with extra qualifiers still finds the product (drops trailing words), with the price cap honoured', async () => {
    const r = (await api.get('/api/v1/listings').query({ q: 'tai nghe bluetooth iphone pin tốt', maxPrice: 1000000, category: 'audio' })).body;
    expect(r.items.length).toBeGreaterThan(0); expect(r.relaxedMatch).toBe(true);
    for (const it of r.items) { expect(it.priceVnd).toBeLessThanOrEqual(1000000); expect(it.name.toLowerCase()).toMatch(/tai nghe/); }
    const tool = await executeTool('search_products', { query: 'tai nghe bluetooth iphone pin tốt', max_price_vnd: 1000000, category: 'audio' }, { cards: [] }, AGENTS.shopping.tools);
    expect(tool.result.total_matches).toBeGreaterThan(0);
  });
  it('Vietnamese words find sample products that have English names', async () => {
    expect(viKeywords('Carbon Steel Wok')).toMatch(/chảo/);
    const r = (await api.get('/api/v1/listings').query({ q: 'chảo' })).body;
    expect(r.items.length).toBeGreaterThan(0); expect(r.items.some((i) => /pan|wok/i.test(i.name))).toBe(true);
    expect((await api.get('/api/v1/listings').query({ q: 'nước hoa' })).body.items.length).toBeGreaterThan(0);
  });
  it('a product that does not exist still returns nothing (no invented matches from trailing-word dropping)', async () => {
    for (const q of ['máy bay phản lực mini xyzzy', 'xe tăng đồ chơi điều khiển từ xa siêu tốc', 'xyzabc123 khong ton tai']) {
      expect((await api.get('/api/v1/listings').query({ q })).body.items, q).toEqual([]);
    }
  });
});
