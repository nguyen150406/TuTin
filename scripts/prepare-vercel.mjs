// Copies the locally stored product photos next to the built client so Vercel serves them as static files (CDN).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const from = path.join(root, 'server', 'data', 'images');
const to = path.join(root, 'client', 'public', 'images');
fs.rmSync(to, { recursive: true, force: true });
fs.cpSync(from, to, { recursive: true });
console.log(`Copied photos -> ${path.relative(root, to)}`);
