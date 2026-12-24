// VR comfort settings (vignette, seated height, snap-turn angle, performance overlay), saved in this browser,
// plus the rules that turn guided camera moves and reported motion sickness into a vignette level.
import { create } from 'zustand';

export type VignetteMode = 'off' | 'on' | 'strong';
export const SNAP_ANGLES = [15, 30, 45, 60] as const;
export type SnapAngle = (typeof SNAP_ANGLES)[number];

export interface ComfortSettings {
  vignette: VignetteMode;
  /** Seated: the view is raised by seatedOffset metres so a seated person sees the scene at standing height. */
  seated: boolean;
  seatedOffset: number;
  snapDeg: SnapAngle;
  /** Show frame times and draw calls on screen. */
  perfOverlay: boolean;
  /** Set when the vignette was switched on because of a high motion-sickness score (shown to the user). */
  autoReason: string | null;
}

export const COMFORT_KEY = 'cv.comfort';
export const DEFAULT_COMFORT: ComfortSettings = { vignette: 'on', seated: false, seatedOffset: 0.4, snapDeg: 30, perfOverlay: false, autoReason: null };
export const SEATED_RANGE: [number, number] = [0.1, 0.8];

/** Reads saved settings; anything missing or invalid falls back to the default (never throws). */
export function parseComfort(raw: string | null | undefined): ComfortSettings {
  let o: Partial<ComfortSettings> = {};
  try { const v = raw ? JSON.parse(raw) : null; if (v && typeof v === 'object') o = v; } catch { /* default */ }
  const d = DEFAULT_COMFORT;
  return {
    vignette: o.vignette === 'off' || o.vignette === 'on' || o.vignette === 'strong' ? o.vignette : d.vignette,
    seated: typeof o.seated === 'boolean' ? o.seated : d.seated,
    seatedOffset: typeof o.seatedOffset === 'number' && Number.isFinite(o.seatedOffset) ? Math.min(SEATED_RANGE[1], Math.max(SEATED_RANGE[0], o.seatedOffset)) : d.seatedOffset,
    snapDeg: (SNAP_ANGLES as readonly number[]).includes(o.snapDeg as number) ? o.snapDeg as SnapAngle : d.snapDeg,
    perfOverlay: typeof o.perfOverlay === 'boolean' ? o.perfOverlay : d.perfOverlay,
    autoReason: typeof o.autoReason === 'string' ? o.autoReason : null,
  };
}

function load(): ComfortSettings {
  try {
    const c = parseComfort(localStorage.getItem(COMFORT_KEY));
    if (typeof location !== 'undefined' && /[?&]perf=1/.test(location.search)) c.perfOverlay = true;
    return c;
  } catch { return { ...DEFAULT_COMFORT }; }
}

export const useComfort = create<ComfortSettings & { set(p: Partial<ComfortSettings>): void }>((set, get) => ({
  ...load(),
  set: (p) => {
    set(p);
    const { set: _s, ...rest } = get();
    try { localStorage.setItem(COMFORT_KEY, JSON.stringify({ v: 1, ...rest })); } catch { /* storage blocked: keep for this visit */ }
  },
}));

/* ---------------------------------------------------------------- vignette */
/** Peak vignette opacity for each mode. */
export const VIGNETTE_STRENGTH: Record<VignetteMode, number> = { off: 0, on: 0.6, strong: 0.85 };

/** Guided moves that should narrow the view: camera/heart transitions (Director) and short pulses (chamber entry). */
export const motion = { pulseUntil: 0 };
/** Narrow the view for the next `seconds` (e.g. entering or leaving a chamber). */
export function comfortPulse(now: number, seconds = 1.2) { motion.pulseUntil = Math.max(motion.pulseUntil, now + seconds); }

/** Target vignette level (0..1) this frame. */
export function vignetteTarget(mode: VignetteMode, guidedMove: boolean, now: number): number {
  return guidedMove || now < motion.pulseUntil ? VIGNETTE_STRENGTH[mode] : 0;
}

/** Ease the shown level toward the target: in quickly (0.15 s), out slowly (0.5 s). */
export function easeVignette(level: number, target: number, dt: number): number {
  const tau = target > level ? 0.15 : 0.5;
  return level + (target - level) * Math.min(1, dt / tau);
}

/* ---------------------------------------------------------------- Fast Motion Sickness scale */
/**
 * Fast Motion Sickness scale (FMS; Keshavarz & Hecht, 2011): one verbal rating from 0 (no sickness at all) to 20
 * (frank sickness). Thresholds below are this app's design choices, not clinical cut-offs.
 */
export const FMS_MAX = 20;
export const FMS_HIGH = 10;
export const FMS_RISE = 5;

/** Should the comfort vignette be raised after this rating? Returns the new mode and why, or null. */
export function fmsAdjust(mode: VignetteMode, pre: number | null, post: number | null): { mode: VignetteMode; reason: string } | null {
  const now = post ?? pre; if (now == null) return null;
  const rise = pre != null && post != null ? post - pre : 0;
  if (now < FMS_HIGH && rise < FMS_RISE) return null;
  const next: VignetteMode = mode === 'off' ? 'on' : 'strong';
  if (next === mode) return null;
  const why = now >= FMS_HIGH ? `you rated motion sickness ${now}/20` : `your motion sickness rose by ${rise} points during the case`;
  return { mode: next, reason: `The comfort vignette was set to ${next === 'on' ? 'On' : 'Strong'} because ${why}.` };
}

export const clampFms = (v: number) => Math.max(0, Math.min(FMS_MAX, Math.round(v)));
