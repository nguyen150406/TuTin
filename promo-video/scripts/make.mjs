// Chạy trọn quy trình: chụp màn hình → giọng đọc → xuất video.
// Dùng: node scripts/make.mjs [ngang|doc|ca-hai] [--skip-capture] [--engine=piper|edge]
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const format = args.find((a) => !a.startsWith('--')) ?? 'ngang';
const engine = args.find((a) => a.startsWith('--engine='));
const run = (script, extra = []) => execFileSync('node', [path.join(ROOT, 'scripts', script), ...extra], { cwd: ROOT, stdio: 'inherit' });

const t0 = Date.now();
if (!args.includes('--skip-capture')) {
  console.log('\n[1/3] Chụp màn hình app (cần app đang chạy: npm run dev ở thư mục trustmart)');
  run('capture.mjs');
}
console.log('\n[2/3] Tạo giọng đọc');
run('voice.mjs', engine ? [engine] : []);
console.log('\n[3/3] Xuất video');
run('render.mjs', [format]);
console.log(`\nXong sau ${((Date.now() - t0) / 1000).toFixed(0)}s.`);
