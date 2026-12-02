// Xuất video MP4 từ Remotion.
// Dùng: node scripts/render.mjs [ngang|doc|ca-hai] [--still=giây]
//   ngang  → out/trustmart-promo-16x9.mp4 (1920x1080, YouTube/thuyết trình)
//   doc    → out/trustmart-promo-9x16.mp4 (1080x1920, TikTok/Reels/Shorts)
//   --still=12 → chỉ xuất 1 khung hình PNG ở giây 12 để xem nhanh bố cục
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';

const ROOT = path.resolve(import.meta.dirname, '..');
const require = createRequire(import.meta.url);
const cli = path.join(path.dirname(require.resolve('@remotion/cli/package.json')), 'remotion-cli.js');
const which = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'ngang';
const stillArg = process.argv.find((a) => a.startsWith('--still='));
const targets = { ngang: [['Promo', '16x9']], doc: [['PromoVertical', '9x16']], 'ca-hai': [['Promo', '16x9'], ['PromoVertical', '9x16']] }[which];
if (!targets) throw new Error('Tham số: ngang | doc | ca-hai');

for (const f of ['public/voice.json', 'public/captures.json']) {
  if (!fs.existsSync(path.join(ROOT, f))) throw new Error(`Thiếu ${f}. Chạy "npm run capture" và "npm run voice" trước.`);
}
fs.mkdirSync(path.join(ROOT, 'out'), { recursive: true });

for (const [id, tag] of targets) {
  if (stillArg) {
    const sec = Number(stillArg.split('=')[1]);
    const out = path.join(ROOT, 'out', `still-${tag}-${sec}s.png`);
    execFileSync('node', [cli, 'still', 'src/index.ts', id, out, `--frame=${Math.round(sec * 30)}`], { cwd: ROOT, stdio: 'inherit' });
    console.log('→', out);
  } else {
    const out = path.join(ROOT, 'out', `trustmart-promo-${tag}.mp4`);
    execFileSync('node', [cli, 'render', 'src/index.ts', id, out, '--codec=h264', '--crf=18', '--concurrency=50%'], { cwd: ROOT, stdio: 'inherit' });
    console.log('→', out);
  }
}
