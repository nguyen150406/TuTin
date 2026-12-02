// Keeps only hand-reviewed Wikimedia photos that actually depict the product type (indices come from visual review of a contact sheet).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
const PICKS = {
  earbuds: [1, 3, 7], headphones: [0, 2, 4, 6, 7], speaker: [0, 1, 3, 5, 6, 7], wired: [0, 4], powerbank: [1, 4], purifier: [0, 1, 4, 5, 6, 7], robovac: [0, 2, 4, 5],
  airfryer: [7, 3, 6, 1], ricecooker: [0, 1, 4, 5, 7], fan: [2, 4, 6, 7, 5], keyboard: [0, 1, 6], mouse: [0, 1, 3, 4, 5, 6, 7], laptopstand: [0, 3, 4, 7], hub: [2, 4, 7],
  webcam: [0, 1, 2, 3, 4], dogfood: [0, 2, 1], catlitter: [3, 5, 7, 1], petbed: [0, 2, 3, 4, 6, 7], cattree: [0, 2, 3, 4, 7],
};
const f = path.join(root, 'real', 'wikimedia-images.json');
const j = JSON.parse(fs.readFileSync(f, 'utf8'));
for (const [k, idx] of Object.entries(PICKS)) {
  const all = j.types[k]; const keep = idx.map((i) => all[i]).filter(Boolean);
  for (const x of all) if (!keep.includes(x)) fs.rmSync(path.join(root, 'images', x.file), { force: true });
  j.types[k] = keep;
}
j.curated = true;
fs.writeFileSync(f, JSON.stringify(j, null, 1));
console.log(Object.fromEntries(Object.entries(j.types).map(([k, v]) => [k, v.length])));
