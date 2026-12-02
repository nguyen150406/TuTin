import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { AlertTriangle } from 'lucide-react';
import type { Scene } from '../data';
import { sb } from '../data';
import { B, Backdrop, Logo, fadeUp, fontFamily, useIsVertical } from '../ui';

export const TitleScene: React.FC<{ scene: Scene }> = ({ scene }) => {
  const f = useCurrentFrame();
  const vertical = useIsVertical();
  const lines = (scene.headline ?? '').split('\n');
  return (
    <AbsoluteFill>
      <Backdrop />
      <AbsoluteFill style={{ justifyContent: 'center', padding: vertical ? '0 80px' : '0 160px', fontFamily, color: '#fff' }}>
        {scene.kicker && (
          <div style={{ ...fadeUp(f, 0), display: 'flex', alignItems: 'center', gap: 14, fontSize: vertical ? 40 : 36, fontWeight: 600, color: B.aqua, letterSpacing: 1, textTransform: 'uppercase', marginBottom: 30 }}>
            <AlertTriangle size={vertical ? 44 : 40} color={B.aqua} /> {scene.kicker}
          </div>
        )}
        {lines.map((l, i) => (
          <div key={i} style={{ ...fadeUp(f, 8 + i * 14), fontSize: vertical ? 84 : 96, fontWeight: 800, lineHeight: 1.12, letterSpacing: -2 }}>{l}</div>
        ))}
        {scene.sub && (
          <div style={{ ...fadeUp(f, 14 + lines.length * 14), marginTop: 44, display: 'inline-flex' }}>
            <span style={{ fontSize: vertical ? 64 : 64, fontWeight: 800, color: B.dark, background: B.aqua, padding: '8px 28px', borderRadius: 18 }}>{scene.sub}</span>
          </div>
        )}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

export const LogoScene: React.FC<{ scene: Scene; cta?: boolean }> = ({ scene, cta }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const vertical = useIsVertical();
  const pop = spring({ frame: f, fps, config: { damping: 12, stiffness: 120 } });
  const ring = interpolate(f, [0, 40], [0.6, 1.6], { extrapolateRight: 'clamp' });
  const ringOpacity = interpolate(f, [0, 40], [0.5, 0], { extrapolateRight: 'clamp' });
  return (
    <AbsoluteFill>
      <Backdrop />
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', fontFamily, color: '#fff', textAlign: 'center' }}>
        <div style={{ position: 'absolute', width: 520, height: 520, borderRadius: '50%', border: `4px solid ${B.aqua}`, transform: `scale(${ring})`, opacity: ringOpacity }} />
        <div style={{ transform: `scale(${pop * (vertical ? 1.15 : 1.3)})` }}><Logo /></div>
        {scene.sub && <div style={{ ...fadeUp(f, 14), marginTop: 56, fontSize: vertical ? 50 : 48, fontWeight: 600, maxWidth: vertical ? 900 : 1400, lineHeight: 1.3 }}>{scene.sub}</div>}
        {cta && (
          <>
            {B.url && <div style={{ ...fadeUp(f, 26), marginTop: 40, fontSize: 40, fontWeight: 700, color: B.dark, background: '#fff', padding: '14px 40px', borderRadius: 999 }}>{B.url}</div>}
            <div style={{ ...fadeUp(f, 34), position: 'absolute', bottom: vertical ? 120 : 56, fontSize: vertical ? 28 : 24, color: 'rgba(255,255,255,0.75)' }}>{sb.disclaimer}</div>
          </>
        )}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
