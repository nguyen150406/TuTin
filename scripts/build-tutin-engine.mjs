// Đóng gói "bộ não luật" của TuTin (repo TuTin, TypeScript) thành một file ESM chạy thẳng trong máy chủ TrustMart.
// Dùng: node scripts/build-tutin-engine.mjs /đường/dẫn/tới/TuTin
// Kết quả: server/src/tutin/engine.mjs (file sinh ra – đừng sửa tay; muốn đổi luật thì sửa trong repo TuTin rồi chạy lại).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tutin = path.resolve(process.argv[2] || process.env.TUTIN_DIR || '../TuTin');
if (!fs.existsSync(path.join(tutin, 'lib/assistant/router.ts'))) {
  console.error(`Không thấy repo TuTin ở ${tutin}. Truyền đường dẫn: node scripts/build-tutin-engine.mjs /path/to/TuTin`);
  process.exit(1);
}
let commit = 'unknown';
try { commit = execFileSync('git', ['-C', tutin, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim(); } catch { /* not a git checkout */ }

const p = (f) => JSON.stringify(path.join(tutin, f));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tutin-engine-'));
const entry = path.join(dir, 'entry.ts');
fs.writeFileSync(entry, `
export { respond } from ${p('lib/assistant/router')};
export { AssistantRequest } from ${p('lib/assistant/types')};
export { PRODUCTS, CATEGORIES, PRODUCTS_FETCHED_AT, productById, shopFor, returnDaysFor, slugify } from ${p('lib/cho-mau/products')};
export { imgUrl } from ${p('lib/cho-mau/img')};
export { scanPii } from ${p('lib/services/pii')};
export { detectPaymentSignals, SIGNAL_TEXT } from ${p('lib/agents/payment-rules')};
export const TUTIN_BUILD = { commit: ${JSON.stringify(commit)}, builtAt: ${JSON.stringify(new Date().toISOString())} };
`);
const out = path.join(root, 'server/src/tutin/engine.mjs');
try {
  execFileSync('npx', ['--yes', 'esbuild@0.25.0', entry, '--bundle', '--platform=node', '--format=esm', '--target=node20', '--minify', '--legal-comments=none',
    `--tsconfig=${path.join(tutin, 'tsconfig.json')}`, `--outfile=${out}`, '--log-level=warning'], { stdio: 'inherit' });
} finally { fs.rmSync(dir, { recursive: true, force: true }); }
const banner = `// SINH TỰ ĐỘNG bởi scripts/build-tutin-engine.mjs từ TuTin@${commit} – không sửa tay.\n`;
fs.writeFileSync(out, banner + fs.readFileSync(out, 'utf8'));
console.log(`Đã ghi ${path.relative(root, out)} (${(fs.statSync(out).size / 1e6).toFixed(1)} MB) từ TuTin@${commit}`);
