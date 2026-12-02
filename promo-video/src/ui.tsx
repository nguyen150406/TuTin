import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import { ShieldCheck } from 'lucide-react';
import { loadFont } from '@remotion/google-fonts/BeVietnamPro';
import { sb, clips, FPS, VOICE_DELAY } from './data';

export const { fontFamily } = loadFont('normal', { weights: ['400', '500', '600', '700', '800'], subsets: ['vietnamese', 'latin'] });
export const B = sb.brand;

export const useIsVertical = () => {
  const { width, height } = useVideoConfig();
  return height > width;
};

// Nền xanh navy thương hiệu, có quầng sáng chuyển động nhẹ.
export const Backdrop: React.FC<{ light?: boolean }> = ({ light }) => {
  const f = useCurrentFrame();
  const drift = Math.sin(f / 50) * 40;
  return (
    <AbsoluteFill style={{ background: light ? `linear-gradient(160deg, ${B.paper} 0%, #e3eef8 100%)` : `linear-gradient(150deg, ${B.dark} 0%, #0b4f8a 55%, ${B.primary} 100%)`, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', width: 900, height: 900, borderRadius: '50%', left: -250 + drift, top: -300, background: `radial-gradient(circle, ${light ? 'rgba(96,193,229,0.25)' : 'rgba(96,193,229,0.28)'} 0%, transparent 65%)` }} />
      <div style={{ position: 'absolute', width: 800, height: 800, borderRadius: '50%', right: -200 - drift, bottom: -320, background: `radial-gradient(circle, ${light ? 'rgba(0,90,156,0.12)' : 'rgba(160,224,239,0.18)'} 0%, transparent 65%)` }} />
      <AbsoluteFill style={{ backgroundImage: `radial-gradient(${light ? 'rgba(27,54,93,0.07)' : 'rgba(255,255,255,0.06)'} 1.5px, transparent 1.5px)`, backgroundSize: '34px 34px' }} />
    </AbsoluteFill>
  );
};

// Logo TrustMart giống trong app: khiên ShieldCheck trong ô bo góc + chữ "Trust" "Mart".
export const Logo: React.FC<{ size?: number; light?: boolean }> = ({ size = 1, light = true }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: 22 * size }}>
    <div style={{ width: 96 * size, height: 96 * size, borderRadius: 26 * size, background: light ? '#fff' : `linear-gradient(135deg, #0b74c4, ${B.dark})`, display: 'grid', placeItems: 'center', boxShadow: '0 18px 40px -12px rgba(0,0,0,0.35)' }}>
      <ShieldCheck size={54 * size} strokeWidth={2.4} color={light ? B.primary : '#fff'} />
    </div>
    <div style={{ fontFamily, fontWeight: 800, fontSize: 88 * size, letterSpacing: -2 * size, color: light ? '#fff' : B.dark }}>
      Trust<span style={{ color: light ? B.aqua : B.primary }}>Mart</span>
    </div>
  </div>
);

// Phụ đề theo lời thoại: chia câu thành cụm, chia thời gian theo số ký tự.
export const Subtitles: React.FC<{ sceneId: string; text?: string; bottom?: number }> = ({ sceneId, text, bottom = 60 }) => {
  const f = useCurrentFrame();
  const vertical = useIsVertical();
  const clip = clips[sceneId];
  if (!text || !clip) return null;
  // Giữ nguyên cụm theo dấu câu nếu ≤ 64 ký tự (tránh tách từ ghép tiếng Việt); khung dọc tự xuống 2 dòng.
  const chunks = splitChunks(text, 64);
  const totalChars = chunks.reduce((n, c) => n + c.length, 0);
  const voiceFrames = clip.seconds * FPS;
  const t = f - VOICE_DELAY;
  if (t < 0 || t > voiceFrames + 6) return null;
  let acc = 0;
  let idx = chunks.length - 1;
  for (let i = 0; i < chunks.length; i++) {
    acc += (chunks[i].length / totalChars) * voiceFrames;
    if (t < acc) { idx = i; break; }
  }
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, bottom, display: 'flex', justifyContent: 'center', padding: '0 60px' }}>
      <div style={{ fontFamily, fontWeight: 600, fontSize: vertical ? 44 : 38, lineHeight: 1.35, color: '#fff', background: 'rgba(12,28,48,0.82)', padding: vertical ? '14px 28px' : '12px 30px', borderRadius: 18, textAlign: 'center', maxWidth: vertical ? 960 : 1500, boxShadow: '0 10px 30px -10px rgba(0,0,0,0.5)' }}>
        {chunks[idx]}
      </div>
    </div>
  );
};

function splitChunks(text: string, max: number): string[] {
  const parts = text.split(/(?<=[,.?!;:])\s+/);
  const out: string[] = [];
  for (const p of parts) {
    if (p.length <= max) { out.push(p); continue; }
    // Chia cụm dài thành n đoạn gần bằng nhau (tránh đoạn cuối chỉ còn 1–2 chữ).
    const words = p.split(' ');
    const n = Math.ceil(p.length / max);
    const target = p.length / n;
    let cur = '';
    let made = 0;
    for (const w of words) {
      cur = (cur + ' ' + w).trim();
      if (cur.length >= target && made < n - 1) { out.push(cur); cur = ''; made++; }
    }
    if (cur) out.push(cur);
  }
  return out;
}

export const fadeUp = (f: number, start: number, dur = 16) => ({
  opacity: interpolate(f, [start, start + dur], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }),
  transform: `translateY(${interpolate(f, [start, start + dur], [36, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })}px)`,
});
