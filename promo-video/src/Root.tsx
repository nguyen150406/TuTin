import React from 'react';
import { Composition } from 'remotion';
import { Promo } from './Promo';
import { FPS, totalFrames } from './data';

export const Root: React.FC = () => (
  <>
    <Composition id="Promo" component={Promo} width={1920} height={1080} fps={FPS} durationInFrames={totalFrames()} />
    <Composition id="PromoVertical" component={Promo} width={1080} height={1920} fps={FPS} durationInFrames={totalFrames()} />
  </>
);
