// One clock drives the whole heart: contraction, valves, ECG, sounds and blood speed.
// Phase (ph) runs 0..1 over one beat. Fractions come from the prototype:
// atria contract 0-14 %, ventricles 15-50 %, AV valves shut 15-50 %, outflow valves open 19-47 %.
import type { ConditionId } from './conditions';
import { CONDITIONS } from './conditions';

export const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
export const smoothstep = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** Smooth bump: rises a..b, falls c..d. */
export const bump = (x: number, a: number, b: number, c: number, d: number) => smoothstep(a, b, x) * (1 - smoothstep(c, d, x));

/** Reference cycle length (seconds) used to place ECG waves and the electrical wave. */
export const REF_CYCLE = 0.83;

export interface HeartState {
  cond: ConditionId;
  treated: boolean;
  hr: number;        // chosen heart rate (bpm)
  speed: number;     // simulation speed multiplier (0.25, 1, 2)
  paused: boolean;
}

export interface BeatOutputs {
  ph: number; prevPh: number; T: number; t: number;
  /** ventricular contraction 0..1 */ cv: number;
  /** atrial contraction 0..1 */ ca: number;
  /** ventricular / atrial quiver amount */ qv: number; qa: number;
  afib: number; vfib: number;
  avOpen: number; tricuspidOpen: number; mitralOpen: number; aorticOpen: number; pulmonaryOpen: number;
  tc: number; // normalised time in cycle for ECG / electrical wave
  simTime: number;
  beats: number;
  events: BeatEvent[];
}
export type BeatEvent = 'lub' | 'dub' | 'qrs' | 'murmur-systolic' | 'beat';

export function effective(c: HeartState): ConditionId { return c.treated ? 'normal' : c.cond; }

export class BeatClock {
  t = 0; T = 0.83; ph = 0; prevPh = 0; simTime = 0; beats = 0;
  private rng: () => number;
  constructor(rng: () => number = Math.random) { this.rng = rng; }

  beatLength(s: HeartState): number {
    const c = effective(s);
    const f = CONDITIONS[c].hrFactor || 1;
    let T = 60 / Math.max(20, s.hr * f);
    if (c === 'af') T *= 0.55 + this.rng() * 0.8;
    return T;
  }

  reset(s: HeartState) { this.t = 0; this.ph = 0; this.prevPh = 0; this.T = this.beatLength(s); }

  step(dtReal: number, s: HeartState): BeatOutputs {
    const dt = s.paused ? 0 : dtReal * s.speed;
    const events: BeatEvent[] = [];
    this.simTime += dt;
    this.t += dt;
    if (this.t >= this.T) { this.t -= this.T; this.T = this.beatLength(s); this.beats++; events.push('beat'); }
    this.prevPh = this.ph; this.ph = this.t / this.T;
    const ph = this.ph, a = this.prevPh;
    const crossed = (x: number) => dt > 0 && ((a < x && ph >= x) || (ph < a && (x > a || x <= ph)));
    const c = effective(s);
    const vf = c === 'vf', af = c === 'af';
    if (!vf) {
      if (crossed(0.17)) events.push('lub');
      if (crossed(0.47)) events.push('dub');
      if (crossed(0.22)) events.push('qrs');
      if ((c === 'as' || c === 'vsd') && crossed(0.19)) events.push('murmur-systolic');
    }
    const avOpen = vf ? 0.6 : 1 - bump(ph, 0.135, 0.16, 0.48, 0.53);
    const slOpen = vf ? 0.05 : bump(ph, 0.185, 0.23, 0.42, 0.47);
    return {
      ph, prevPh: a, T: this.T, t: this.t,
      cv: vf ? 0.08 : bump(ph, 0.15, 0.27, 0.38, 0.5),
      ca: af || vf ? 0 : bump(ph, 0.01, 0.06, 0.08, 0.14),
      qv: vf ? 1 : 0, qa: af ? 0.8 : 0, afib: af ? 1 : 0, vfib: vf ? 1 : 0,
      avOpen, tricuspidOpen: avOpen, mitralOpen: avOpen,
      aorticOpen: slOpen * (c === 'as' ? 0.3 : 1), pulmonaryOpen: slOpen,
      tc: ph * REF_CYCLE, simTime: this.simTime, beats: this.beats, events,
    };
  }
}

/** Blood speed (model units / s) for a path segment class at a beat phase.
 *  0 = venous/atrial inflow, 1 = through the AV valve, 2 = inside the ventricle, 3 = outflow vessel. */
export function flowSpeed(cls: number, ph: number, cond: ConditionId): number {
  const avOpen = ph < 0.14 || ph > 0.5, sys = ph > 0.18 && ph < 0.47;
  const kick = ph < 0.13 && cond !== 'af';
  switch (cls) {
    case 0: return avOpen ? 0.3 : 0.16;
    case 1: return avOpen ? (kick ? 0.95 : 0.5) : 0;
    case 2: return sys ? 0.95 : 0.05;
    default: return sys ? 1.15 : 0.16;
  }
}
