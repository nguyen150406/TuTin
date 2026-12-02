import React from 'react';
import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import type { Scene } from '../data';
import { caps, sceneFrames } from '../data';
import { B, Backdrop, Subtitles, fadeUp, fontFamily, useIsVertical } from '../ui';

const PAGE_W = 1440; // bề rộng viewport lúc chụp (px CSS)

// Ảnh chụp app trong khung trình duyệt; "camera" đi từ toàn cảnh tới vùng focus rồi khoanh nổi bật.
export const ScreenScene: React.FC<{ scene: Scene }> = ({ scene }) => {
  const f = useCurrentFrame();
  const { width } = useVideoConfig();
  // Trong TransitionSeries, useVideoConfig().durationInFrames là của cả video, nên lấy độ dài cảnh từ storyboard.
  const durationInFrames = sceneFrames(scene);
  const vertical = useIsVertical();
  const cap = scene.capture ? caps[scene.capture] : undefined;

  const frameW = vertical ? 980 : 1400;
  const barH = 44;
  const frameTop = vertical ? 400 : 140;
  const frameH = vertical ? 1180 : Math.round(frameW * 0.625) + barH; // 16:9 → tỉ lệ viewport 1440x900
  const viewH = frameH - barH;
  const aspect = viewH / frameW;

  // Camera: (cx, cy) = tâm vùng nhìn trên trang, zoom = PAGE_W / bề rộng vùng nhìn.
  const pageH = cap?.height ?? 900;
  const startZoom = vertical ? 1.5 : 1;
  const fit = (z: number, cx: number, cy: number) => {
    const vw = PAGE_W / z;
    const vh = vw * aspect;
    return { z, cx: clamp(cx, vw / 2, PAGE_W - vw / 2), cy: clamp(cy, vh / 2, Math.max(vh / 2, pageH - vh / 2)) };
  };
  const start = fit(startZoom, PAGE_W / 2, 0);
  let end = start;
  const focus = cap?.focus;
  if (focus) {
    const zw = (PAGE_W * 0.86) / focus.w;
    const zh = (PAGE_W * aspect * 0.8) / focus.h;
    const z = clamp(Math.min(zw, zh), startZoom, vertical ? 3 : 1.9);
    end = fit(z, focus.x + focus.w / 2, focus.y + focus.h / 2);
  } else if (pageH > PAGE_W * aspect + 50) {
    end = fit(startZoom, PAGE_W / 2, pageH); // trang dài: lia xuống
  } else {
    end = fit(startZoom * 1.08, PAGE_W / 2, pageH / 2); // trang ngắn: zoom nhẹ
  }
  const moveStart = Math.round(durationInFrames * 0.22);
  const moveEnd = Math.round(durationInFrames * 0.62);
  const p = interpolate(f, [moveStart, moveEnd], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.inOut(Easing.cubic) });
  const cam = { z: lerp(start.z, end.z, p), cx: lerp(start.cx, end.cx, p), cy: lerp(start.cy, end.cy, p) };
  const k = (frameW / PAGE_W) * cam.z; // px màn hình trên mỗi px trang
  const left = -(cam.cx - PAGE_W / cam.z / 2) * k;
  const top = -(cam.cy - (PAGE_W / cam.z) * aspect / 2) * k;

  const ringOpacity = focus ? interpolate(f, [moveEnd - 4, moveEnd + 10], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) : 0;
  const pulse = 1 + Math.sin((f - moveEnd) / 6) * 0.012;
  const enter = interpolate(f, [0, 18], [0, 1], { extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) });

  return (
    <AbsoluteFill>
      <Backdrop />
      <div style={{ position: 'absolute', top: vertical ? 120 : 44, left: 0, right: 0, display: 'flex', flexDirection: vertical ? 'column' : 'row', alignItems: 'center', justifyContent: 'center', gap: vertical ? 18 : 22, fontFamily, padding: '0 60px', textAlign: 'center' }}>
        {scene.tag && <span style={{ ...fadeUp(f, 2), fontSize: vertical ? 34 : 28, fontWeight: 700, color: B.dark, background: B.aqua, padding: '6px 20px', borderRadius: 999, whiteSpace: 'nowrap' }}>{scene.tag}</span>}
        <span style={{ ...fadeUp(f, 6), fontSize: vertical ? 56 : 50, fontWeight: 800, color: '#fff', letterSpacing: -1, lineHeight: 1.15 }}>{scene.caption}</span>
      </div>
      <div style={{ position: 'absolute', left: (width - frameW) / 2, top: frameTop, width: frameW, height: frameH, borderRadius: 20, overflow: 'hidden', background: '#fff', boxShadow: '0 40px 80px -24px rgba(0,0,0,0.55)', opacity: enter, transform: `translateY(${(1 - enter) * 60}px) scale(${0.96 + enter * 0.04})` }}>
        <div style={{ height: barH, background: '#e9edf2', display: 'flex', alignItems: 'center', gap: 9, padding: '0 18px', borderBottom: '1px solid #d9dee5' }}>
          {['#ff5f57', '#febc2e', '#28c840'].map((c) => <span key={c} style={{ width: 14, height: 14, borderRadius: '50%', background: c }} />)}
          <span style={{ marginLeft: 16, flex: 1, height: 26, borderRadius: 8, background: '#fff', fontFamily, fontSize: 15, color: '#7b8791', display: 'flex', alignItems: 'center', paddingLeft: 14 }}>TrustMart</span>
        </div>
        <div style={{ position: 'relative', width: frameW, height: viewH, overflow: 'hidden', background: B.paper }}>
          {cap ? (
            <div style={{ position: 'absolute', left, top, width: PAGE_W * k, height: pageH * k }}>
              <Img src={staticFile(cap.file)} style={{ width: '100%', height: '100%', display: 'block' }} />
              {focus && (
                <div style={{ position: 'absolute', left: (focus.x - 10) * k, top: (focus.y - 10) * k, width: (focus.w + 20) * k, height: (focus.h + 20) * k, borderRadius: 18, border: `5px solid ${B.sky}`, boxShadow: `0 0 0 9999px rgba(12,28,48,${0.38 * ringOpacity}), 0 0 40px rgba(96,193,229,0.7)`, opacity: ringOpacity, transform: `scale(${pulse})` }} />
              )}
            </div>
          ) : (
            <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', fontFamily, fontSize: 40, color: B.danger }}>Thiếu ảnh chụp “{scene.capture}”. Chạy: npm run capture</AbsoluteFill>
          )}
        </div>
      </div>
      <Subtitles sceneId={scene.id} text={scene.voiceover} bottom={vertical ? 150 : 40} />
    </AbsoluteFill>
  );
};

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
