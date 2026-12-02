import React from 'react';
import { AbsoluteFill, Audio, Sequence, interpolate, staticFile, useVideoConfig } from 'remotion';
import { TransitionSeries, linearTiming } from '@remotion/transitions';
import { fade } from '@remotion/transitions/fade';
import { sb, clips, sceneFrames, TRANSITION, VOICE_DELAY } from './data';
import type { Scene } from './data';
import { TitleScene, LogoScene } from './scenes/TextScenes';
import { ScreenScene } from './scenes/ScreenScene';

const SceneView: React.FC<{ scene: Scene }> = ({ scene }) => {
  const clip = clips[scene.id];
  return (
    <AbsoluteFill>
      {scene.type === 'title' && <TitleScene scene={scene} />}
      {scene.type === 'logo' && <LogoScene scene={scene} />}
      {scene.type === 'cta' && <LogoScene scene={scene} cta />}
      {scene.type === 'screen' && <ScreenScene scene={scene} />}
      {clip && (
        <Sequence from={VOICE_DELAY} layout="none">
          <Audio src={staticFile(clip.file)} />
        </Sequence>
      )}
    </AbsoluteFill>
  );
};

export const Promo: React.FC = () => {
  const { durationInFrames } = useVideoConfig();
  return (
    <AbsoluteFill style={{ background: '#0c1c30' }}>
      <TransitionSeries>
        {sb.scenes.flatMap((scene, i) => {
          const items = [
            <TransitionSeries.Sequence key={scene.id} durationInFrames={sceneFrames(scene)}>
              <SceneView scene={scene} />
            </TransitionSeries.Sequence>,
          ];
          if (i < sb.scenes.length - 1) items.push(<TransitionSeries.Transition key={`${scene.id}-t`} presentation={fade()} timing={linearTiming({ durationInFrames: TRANSITION })} />);
          return items;
        })}
      </TransitionSeries>
      {sb.music && (
        <Audio
          src={staticFile(sb.music.file)}
          loop
          volume={(f) => (sb.music?.volume ?? 0.12) * interpolate(f, [0, 20, durationInFrames - 45, durationInFrames], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })}
        />
      )}
    </AbsoluteFill>
  );
};
