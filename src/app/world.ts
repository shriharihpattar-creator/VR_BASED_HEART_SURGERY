// Shared handles between the 3D components (heart, body, director) without going through React state.
import type { HeartSim } from '../heart/HeartSim';
import type { BodyScene } from '../body/BodyScene';
import type { BeatOutputs } from '../engine/physiology';

export const world: { sim: HeartSim | null; body: BodyScene | null; beat: BeatOutputs | null; simDt: number; pixelScale: number; transition: number; frames: number;
  /** 'low' on the Quest, with the Light setting, or when frames run slow in Automatic mode. */
  detail: 'high' | 'low' } = {
  sim: null, body: null, beat: null, simDt: 0, pixelScale: 900, frames: 0, detail: /OculusBrowser|Quest/i.test(typeof navigator !== 'undefined' ? navigator.userAgent : '') ? 'low' : 'high',
  /** 0 = body view, 1 = heart view, in between while moving. */
  transition: 0,
};
