// Gom dữ liệu đầu vào: storyboard (kịch bản), voice.json (thời lượng giọng đọc), captures.json (ảnh chụp + vùng focus).
import storyboard from '../storyboard.json';
import voice from '../public/voice.json';
import captures from '../public/captures.json';

export type Scene = {
  id: string;
  type: 'title' | 'logo' | 'screen' | 'cta';
  kicker?: string;
  headline?: string;
  sub?: string;
  caption?: string;
  tag?: string;
  capture?: string;
  voiceover?: string;
  minSeconds?: number;
};
export type Box = { x: number; y: number; w: number; h: number };
export type Capture = { file: string; width: number; height: number; focus: Box | null };
export type Brand = { primary: string; dark: string; sky: string; aqua: string; danger: string; paper: string; tagline: string; url: string };

export const sb = storyboard as unknown as {
  title: string;
  fps: number;
  brand: Brand;
  disclaimer: string;
  music: { file: string; volume?: number } | null;
  scenes: Scene[];
};
export const clips = (voice as { clips: Record<string, { file: string; seconds: number }> }).clips;
export const caps = captures as Record<string, Capture>;

export const FPS = sb.fps ?? 30;
export const TRANSITION = 12; // khung hình chồng lấn khi chuyển cảnh
export const VOICE_DELAY = 10; // giọng bắt đầu sau khi cảnh hiện ra

export function sceneFrames(s: Scene): number {
  const voiceSec = clips[s.id]?.seconds ?? 0;
  const sec = Math.max(s.minSeconds ?? 2.5, voiceSec + 0.9);
  return Math.ceil(sec * FPS) + VOICE_DELAY;
}

export function totalFrames(): number {
  const sum = sb.scenes.reduce((n, s) => n + sceneFrames(s), 0);
  return sum - TRANSITION * (sb.scenes.length - 1);
}
