// Tạo giọng đọc cho từng cảnh trong storyboard.json, đo thời lượng, ghi public/voice.json.
// Engine: "piper" (open source, offline) hoặc "edge" (edge-tts, miễn phí, cần internet,
// gửi lời thoại lên dịch vụ Microsoft). Chọn trong storyboard.voice.engine hoặc tham số --engine=edge.
// Dùng: node scripts/voice.mjs [--engine=piper|edge]
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const ROOT = path.resolve(import.meta.dirname, '..');
const sb = JSON.parse(fs.readFileSync(path.join(ROOT, 'storyboard.json'), 'utf8'));
const arg = process.argv.find((a) => a.startsWith('--engine='));
const engine = arg ? arg.split('=')[1] : sb.voice.engine;
const AUDIO_DIR = path.join(ROOT, 'public', 'audio');
fs.rmSync(AUDIO_DIR, { recursive: true, force: true });
fs.mkdirSync(AUDIO_DIR, { recursive: true });

const scenes = sb.scenes.filter((s) => s.voiceover?.trim());
const ext = engine === 'edge' ? 'mp3' : 'wav';
const jobs = scenes.map((s) => ({ id: s.id, text: s.voiceover.trim(), out: path.join(AUDIO_DIR, `${s.id}.${ext}`) }));

if (engine === 'piper') {
  await ensurePiperModel(path.join(ROOT, sb.voice.piperModel));
  const jobsFile = path.join(os.tmpdir(), `tts-jobs-${process.pid}.json`);
  fs.writeFileSync(jobsFile, JSON.stringify(jobs));
  execFileSync('python', [path.join(ROOT, 'scripts', 'tts_piper.py'), path.join(ROOT, sb.voice.piperModel), jobsFile, String(sb.voice.piperLengthScale ?? 1)], { stdio: 'inherit', env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
  fs.rmSync(jobsFile, { force: true });
} else if (engine === 'edge') {
  for (const j of jobs) {
    execFileSync('python', ['-m', 'edge_tts', '--voice', sb.voice.edgeVoice, `--rate=${sb.voice.rate ?? '+0%'}`, '--text', j.text, '--write-media', j.out], { stdio: 'inherit' });
    console.log('ok', j.out);
  }
} else {
  throw new Error(`Engine không hỗ trợ: ${engine}`);
}

// Đo thời lượng bằng ffprobe đi kèm Remotion (không cần cài ffmpeg riêng).
const require = createRequire(import.meta.url);
const remotionBin = path.join(path.dirname(require.resolve('@remotion/cli/package.json')), 'remotion-cli.js');
const result = { engine, voice: engine === 'edge' ? sb.voice.edgeVoice : path.basename(sb.voice.piperModel), clips: {} };
for (const j of jobs) {
  const out = execFileSync('node', [remotionBin, 'ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', j.out], { encoding: 'utf8' });
  result.clips[j.id] = { file: `audio/${path.basename(j.out)}`, seconds: Number(parseFloat(out.trim()).toFixed(3)) };
}
fs.writeFileSync(path.join(ROOT, 'public', 'voice.json'), JSON.stringify(result, null, 2));
const total = Object.values(result.clips).reduce((s, c) => s + c.seconds, 0);
console.log(`Giọng đọc: ${engine} · ${jobs.length} đoạn · tổng ${total.toFixed(1)}s`);

// Tải model giọng Piper từ kho rhasspy/piper-voices nếu chưa có (vd: vi_VN-vais1000-medium.onnx).
async function ensurePiperModel(modelPath) {
  if (fs.existsSync(modelPath) && fs.existsSync(modelPath + '.json')) return;
  const m = path.basename(modelPath).match(/^(([a-z]{2})_[A-Z]{2})-(.+)-(x_low|low|medium|high)\.onnx$/);
  if (!m) throw new Error(`Thiếu model ${modelPath} và không đoán được URL tải.`);
  const [, locale, lang, name, quality] = m;
  const base = `https://huggingface.co/rhasspy/piper-voices/resolve/main/${lang}/${locale}/${name}/${quality}/${path.basename(modelPath)}`;
  fs.mkdirSync(path.dirname(modelPath), { recursive: true });
  for (const [url, out] of [[base, modelPath], [base + '.json', modelPath + '.json']]) {
    console.log('Tải', url);
    const r = await fetch(url);
    if (!r.ok) throw new Error(`Tải thất bại ${r.status}: ${url}`);
    fs.writeFileSync(out, Buffer.from(await r.arrayBuffer()));
  }
}
