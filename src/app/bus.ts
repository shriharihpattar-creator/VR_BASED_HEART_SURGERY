import type { SliceId } from '../heart/HeartSim';
// Tiny command bus so React UI can ask the 3D scene to do things (go inside, reset view, slice moves).
export type Command =
  | { type: 'inside'; id: string }
  | { type: 'outside' }
  | { type: 'nextStop'; dir: 1 | -1 }
  | { type: 'resetView' }
  | { type: 'homePose' }
  | { type: 'turn'; angle: number }
  | { type: 'tilt'; angle: number }
  | { type: 'zoom'; factor: number }
  | { type: 'sliceFromCamera' }
  | { type: 'faceHeart'; n: [number, number, number] }
  | { type: 'sliceNudge'; move?: number; yaw?: number; pitch?: number }
  | { type: 'slicePreset'; id: SliceId }
  | { type: 'sliceSet'; mm: number }
  | { type: 'cutFromCamera' }
  | { type: 'facePart'; key: string; zoom: number }
  | { type: 'flash'; color: string };

type Listener = (c: Command) => void;
const listeners = new Set<Listener>();
export const bus = {
  on(l: Listener) { listeners.add(l); return () => { listeners.delete(l); }; },
  emit(c: Command) { listeners.forEach((l) => l(c)); },
};
