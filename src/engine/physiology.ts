// One clock drives the whole heart: contraction, valves, ECG, sounds and blood speed.
// Every beat is laid out in real seconds from the heart rate, using normal adult intervals:
//   P wave starts the beat; PR interval 120-200 ms; QRS 80 ms; QT by Bazett (QTc 400 ms);
//   S1 (AV valves close) ~50 ms after QRS onset; isovolumic contraction ~45 ms;
//   ejection time LVET = 413 - 1.7 x HR ms (Weissler); isovolumic relaxation ~80 ms; the rest is filling.
// The 3D heart still reads a "mechanical phase" ph (0..1) whose fixed landmarks are
//   0.15 AV valves shut · 0.185 outflow valves open · 0.47 outflow valves shut · 0.5 AV valves open,
// so it now speeds up and slows down exactly like a real heart (systole shortens little, diastole a lot).
import type { ConditionId } from './conditions';

export const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
export const smoothstep = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** Smooth bump: rises a..b, falls c..d. */
export const bump = (x: number, a: number, b: number, c: number, d: number) => smoothstep(a, b, x) * (1 - smoothstep(c, d, x));

/** Reference cycle length (s): the electrical-wave shader was authored against it. */
export const REF_CYCLE = 0.83;
/** Mechanical-phase landmarks. */
export const PH = { avClose: 0.15, slOpen: 0.185, slClose: 0.47, avOpen: 0.5 } as const;

export interface HeartState {
  cond: ConditionId;
  treated: boolean;
  hr: number;        // base (sinus) rate chosen by the user, bpm
  speed: number;     // simulation speed multiplier (0.25, 1, 2)
  paused: boolean;
}

/** Timing of one beat in seconds from its start (P-wave onset). */
export interface BeatTiming {
  T: number; pr: number; q0: number; qt: number;
  tAVc: number; tSLo: number; tSLc: number; tAVo: number; lvet: number;
}

export function beatTiming(T: number, cond: ConditionId): BeatTiming {
  const hr = 60 / T;
  const af = cond === 'af';
  const pr = af ? 0.1 : clamp(0.16 - 0.0005 * (hr - 72), 0.12, 0.2);
  const q0 = pr;
  const qt = 0.4 * Math.sqrt(T) + (cond === 'as' ? 0.02 : 0);
  let lvet = clamp(0.413 - 0.0017 * hr, 0.13, 0.36) + (cond === 'as' ? 0.04 : 0);
  let emd = 0.05, ivct = 0.045, ivrt = clamp(0.08 - 0.0002 * (hr - 72), 0.05, 0.1);
  // squeeze systole proportionally if a very fast rate leaves too little filling time
  const room = T * 0.9 - q0, need = emd + ivct + lvet + ivrt;
  if (need > room) { const k = room / need; emd *= k; ivct *= k; lvet *= k; ivrt *= k; }
  const tAVc = q0 + emd, tSLo = tAVc + ivct, tSLc = tSLo + lvet, tAVo = tSLc + ivrt;
  return { T, pr, q0, qt, tAVc, tSLo, tSLc, tAVo, lvet };
}

/** Real time in the beat -> mechanical phase (piecewise linear through the valve events). */
export function mechPhase(t: number, b: BeatTiming): number {
  const xs = [0, b.tAVc, b.tSLo, b.tSLc, b.tAVo, b.T];
  const ys = [0, PH.avClose, PH.slOpen, PH.slClose, PH.avOpen, 1];
  for (let i = 1; i < xs.length; i++) if (t <= xs[i]) return ys[i - 1] + (ys[i] - ys[i - 1]) * ((t - xs[i - 1]) / Math.max(1e-6, xs[i] - xs[i - 1]));
  return 1;
}

export interface BeatOutputs {
  ph: number; prevPh: number; T: number; t: number;
  /** ventricular contraction 0..1 */ cv: number;
  /** atrial contraction 0..1 */ ca: number;
  /** ventricular / atrial quiver amount */ qv: number; qa: number;
  afib: number; vfib: number;
  avOpen: number; tricuspidOpen: number; mitralOpen: number; aorticOpen: number; pulmonaryOpen: number;
  /** electrical time (s) for the activation shader: 0.17 at QRS onset, real seconds after */ tc: number;
  /** seconds since the outflow valves opened in this beat (or since the last opening) */ tEj: number;
  timing: BeatTiming;
  simTime: number;
  beats: number;
  events: BeatEvent[];
}
export type BeatEvent = 'lub' | 'dub' | 'qrs' | 'murmur-systolic' | 'beat';

export function effective(c: HeartState): ConditionId { return c.treated ? 'normal' : c.cond; }

export class BeatClock {
  t = 0; T = 0.83; ph = 0; prevPh = 0; simTime = 0; beats = 0;
  timing: BeatTiming = beatTiming(0.83, 'normal');
  /** RR intervals of recent beats (s), newest last. */
  readonly rr: number[] = [];
  private rng: () => number;
  constructor(rng: () => number = Math.random) { this.rng = rng; }

  /** Next RR interval for a ventricular rate in bpm (irregularly irregular in atrial fibrillation). */
  beatLength(s: HeartState, rate = s.hr): number {
    const c = effective(s);
    let T = 60 / clamp(rate, 20, 220);
    if (c === 'af') T *= 0.62 + this.rng() * 0.76;
    return T;
  }

  reset(s: HeartState, rate = s.hr) {
    this.t = 0; this.ph = 0; this.prevPh = 0; this.T = this.beatLength(s, rate); this.timing = beatTiming(this.T, effective(s));
  }

  /** atrialRate > 0 means the atria beat on their own (complete heart block). */
  step(dtReal: number, s: HeartState, rate = s.hr, atrialRate = 0): BeatOutputs {
    const dt = s.paused ? 0 : dtReal * s.speed;
    const events: BeatEvent[] = [];
    const c = effective(s);
    const vf = c === 'vf', af = c === 'af';
    this.simTime += dt;
    const t0 = this.t;
    this.t += dt;
    let wrapped = false;
    while (this.t >= this.T) {
      this.t -= this.T; this.rr.push(this.T); if (this.rr.length > 12) this.rr.shift();
      this.T = this.beatLength(s, rate); this.timing = beatTiming(this.T, c); this.beats++; events.push('beat'); wrapped = true;
    }
    const b = this.timing, t = this.t;
    const crossed = (x: number) => dt > 0 && (wrapped ? (x > t0 || x <= t) : t0 < x && t >= x);
    if (!vf) {
      if (crossed(b.q0 + 0.035)) events.push('qrs');
      if (crossed(b.tAVc + 0.01)) events.push('lub');
      if (crossed(b.tSLc)) events.push('dub');
      if (c === 'vsd' && crossed(b.tAVc + 0.02)) events.push('murmur-systolic');
      if (c === 'as' && crossed(b.tSLo + 0.01)) events.push('murmur-systolic');
    }
    this.prevPh = this.ph; this.ph = mechPhase(t, b);
    const ph = this.ph;
    const avOpen = vf ? 0.6 : 1 - bump(ph, 0.135, 0.16, 0.48, 0.53);
    const pa = atrialRate > 0 ? ((this.simTime * atrialRate) / 60) % 1 : -1; // independent atrial phase
    const slOpen = vf ? 0.05 : bump(ph, 0.185, 0.23, 0.42, 0.47);
    const tc = t < b.q0 ? (t / b.q0) * 0.17 : 0.17 + (t - b.q0);
    return {
      ph, prevPh: this.prevPh, T: this.T, t,
      cv: vf ? 0.08 : bump(ph, 0.15, 0.27, 0.38, 0.5),
      ca: af || vf ? 0 : pa >= 0 ? bump(pa, 0.01, 0.07, 0.1, 0.17) : bump(ph, 0.01, 0.06, 0.08, 0.14),
      qv: vf ? 1 : 0, qa: af ? 0.8 : 0, afib: af ? 1 : 0, vfib: vf ? 1 : 0,
      avOpen, tricuspidOpen: avOpen, mitralOpen: c === 'mr' ? Math.max(avOpen, 0.3) : avOpen,
      aorticOpen: slOpen * (c === 'as' ? 0.3 : 1), pulmonaryOpen: slOpen,
      tc, tEj: t >= b.tSLo ? t - b.tSLo : t + (this.rr.length ? this.rr[this.rr.length - 1] : this.T) - b.tSLo,
      timing: b, simTime: this.simTime, beats: this.beats, events,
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
