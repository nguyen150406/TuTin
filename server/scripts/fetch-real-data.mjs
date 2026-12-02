// One-off ingestion: downloads permitted public product data + photos into server/data/ so the app runs offline.
//  - DummyJSON (https://dummyjson.com): public MOCK product API intended for prototyping. Product text + thumbnails.
//  - Wikimedia Commons: freely-licensed photos (CC BY / CC BY-SA / CC0 / PD) for product TYPES the mock API lacks. Author + license stored.
// Nothing here touches Shopee / Lazada / Tiki. Usage: node scripts/fetch-real-data.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
const UA = 'TrustMartDemo/1.0 (educational marketplace demo; contact: maintainers via repository issues)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const dl = async (url, file) => {
  const r = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, Buffer.from(await r.arrayBuffer()));
};

// ---------------- DummyJSON ----------------
const KEEP = ['smartphones', 'tablets', 'mobile-accessories', 'laptops', 'beauty', 'fragrances', 'skin-care', 'furniture', 'home-decoration', 'kitchen-accessories', 'groceries',
  'mens-shirts', 'mens-shoes', 'mens-watches', 'womens-bags', 'womens-dresses', 'womens-jewellery', 'womens-shoes', 'womens-watches', 'tops', 'sunglasses', 'sports-accessories'];
const dj = await (await fetch('https://dummyjson.com/products?limit=0', { headers: { 'User-Agent': UA } })).json();
const kept = dj.products.filter((p) => KEEP.includes(p.category));
const slim = [];
for (const p of kept) {
  const file = path.join(root, 'images', 'dj', `${p.id}.webp`);
  if (!fs.existsSync(file)) { try { await dl(p.thumbnail, file); await sleep(60); } catch (e) { console.warn('skip image', p.id, e.message); continue; } }
  slim.push({ id: p.id, title: p.title, description: p.description, category: p.category, price: p.price, discountPercentage: p.discountPercentage, rating: p.rating, stock: p.stock,
    brand: p.brand || null, weight: p.weight, dimensions: p.dimensions, warrantyInformation: p.warrantyInformation, tags: p.tags, returnPolicy: p.returnPolicy, sku: p.sku, image: `dj/${p.id}.webp`, thumbnailUrl: p.thumbnail });
}
fs.mkdirSync(path.join(root, 'real'), { recursive: true });
fs.writeFileSync(path.join(root, 'real', 'dummyjson-products.json'), JSON.stringify({ source: 'https://dummyjson.com/products', retrievedAt: new Date().toISOString(), count: slim.length, products: slim }, null, 1));
console.log('DummyJSON products saved:', slim.length);

// ---------------- Wikimedia Commons ----------------
const TYPES = {
  earbuds: 'wireless earbuds', headphones: 'over-ear headphones', speaker: 'portable bluetooth speaker', wired: process.env.WIRED_Q || 'earphones', powerbank: process.env.PB_Q || 'power bank',
  purifier: 'air purifier', robovac: 'robot vacuum cleaner', airfryer: 'air fryer', ricecooker: 'rice cooker', fan: 'pedestal fan',
  keyboard: 'mechanical keyboard', mouse: 'wireless computer mouse', laptopstand: 'laptop stand', hub: 'USB-C hub', webcam: 'webcam',
  dogfood: 'dog food kibble', catlitter: 'cat litter', petbed: 'dog bed', cattree: 'cat tree',
};
const OK_LICENSE = /^(cc[- ]by(-sa)?[- ]?[\d.]*|cc0.*|public domain.*|pd.*)$/i;
const strip = (h = '') => h.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const prev = (() => { try { return JSON.parse(fs.readFileSync(path.join(root, 'real', 'wikimedia-images.json'), 'utf8')).types; } catch { return {}; } })();
const only = process.env.ONLY ? process.env.ONLY.split(',') : null;
const out = { ...prev };
for (const [key, q] of Object.entries(TYPES)) {
  if (only && !only.includes(key)) continue;
  const url = `https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrlimit=30&gsrsearch=${encodeURIComponent(`${q} filetype:bitmap`)}&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=640`;
  const data = await (await fetch(url, { headers: { 'User-Agent': UA } })).json();
  const pages = Object.values(data.query?.pages || {}).sort((a, b) => a.index - b.index);
  const picks = [];
  for (const pg of pages) {
    const ii = pg.imageinfo?.[0]; if (!ii || ii.mime !== 'image/jpeg' || ii.width < 640 || ii.height < 480) continue;
    const m = ii.extmetadata || {}; const lic = strip(m.LicenseShortName?.value);
    if (!OK_LICENSE.test(lic.replace(/\s+/g, ' '))) continue;
    const ratio = ii.width / ii.height; if (ratio < 0.7 || ratio > 1.8) continue;
    picks.push({ title: pg.title, thumb: ii.thumburl, page: ii.descriptionurl, author: strip(m.Artist?.value) || 'Unknown', license: lic, licenseUrl: m.LicenseUrl?.value || '' });
    if (picks.length >= 8) break;
  }
  out[key] = [];
  for (const [i, p] of picks.entries()) {
    const rel = `wm/${key}-${i}.jpg`;
    try { await dl(p.thumb, path.join(root, 'images', rel)); out[key].push({ file: rel, ...p }); await sleep(250); } catch (e) { console.warn('skip', p.title, e.message); }
  }
  console.log(key.padEnd(12), out[key].length, 'photos');
}
fs.writeFileSync(path.join(root, 'real', 'wikimedia-images.json'), JSON.stringify({ source: 'https://commons.wikimedia.org', retrievedAt: new Date().toISOString(), types: out }, null, 1));
console.log('done');
