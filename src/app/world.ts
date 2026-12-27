// Shared handles between the 3D components (heart, body, director) without going through React state.
import type { HeartSim } from '../heart/HeartSim';
import type { BodyScene } from '../body/BodyScene';
import type { BeatOutputs } from '../engine/physiology';

export const world: { sim: HeartSim | null; body: BodyScene | null; beat: BeatOutputs | null; simDt: number; pixelScale: number; transition: number; frames: number;
  /** Landing page: how far the opening section has been scrolled (0 to 1); drives the camera move into the chest. */
  landing: number;
  landingSpin: number;   // how far the hero has been scrolled (0..1): turns the heart further
  landingScroll: number; // the landing page's scroll in pixels: the heart rides up with the hero
  /** Landing page: how far the camera stands from the lifted heart (metres). */
  landingR: number;
  /** The same, smoothed over a few frames. */
  landingS: number;
  /** True while the Director is flying the camera between the body and the heart. */
  directing: boolean;
  /** Where the heart sits inside the body (world metres), for the landing page's camera. */
  heartAt: [number, number, number] | null;
  /** 'low' on the Quest, with the Light setting, or when frames run slow in Automatic mode. */
  detail: 'high' | 'low';
  /** The heart's place on the screen in the body view (CSS pixels), for the hotspot; null when off screen. */
  heartScreen: { x: number; y: number } | null;
  /** During an operation the desktop view is held steady: dragging, scrolling and walking do not move it. */
  viewLocked: boolean } = {
  viewLocked: false,
  sim: null, body: null, beat: null, simDt: 0, pixelScale: 900, frames: 0, landing: 0, landingSpin: 0, landingScroll: 0, landingS: 0, landingR: 1.05, directing: false, heartAt: null, heartScreen: null, detail: /OculusBrowser|Quest/i.test(typeof navigator !== 'undefined' ? navigator.userAgent : '') ? 'low' : 'high',
  /** 0 = body view, 1 = heart view, in between while moving. */
  transition: 0,
};
