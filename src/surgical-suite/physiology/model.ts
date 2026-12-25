// The Suite's physiology core: the app's existing state-driven engine (src/engine: beat clock, Windkessel circulation
// with baroreflex, sum-of-Gaussians ECG), run as a separate seeded instance, one sample at a time at a fixed 250 Hz.
// Added here, as a documented educational approximation (🧪), are the two values the engine does not model:
//   EtCO₂ ≈ 38 mmHg × √(CO / 5.2 L/min), capped at 1.1× (end-tidal CO₂ falls when less blood reaches the lungs),
//   plus a slow seeded drift of ±0.6 mmHg; ventilated at 12 breaths/min, I:E 1:2, for the capnogram;
//   temperature 36.6 °C with a seeded random walk bounded to ±0.15 °C.
// HR, blood pressure and SpO₂ are measured from the waveforms by the engine, not set.
// Same seed + same inputs → identical samples (unit-tested). No Math.random.
import { Engine } from '../../engine/engine';
import { BeatClock, type HeartState } from '../../engine/physiology';
import type { ConditionId } from '../../engine/conditions';
import { mulberry32 } from './prng';
import type { Numerics } from '../types';

export const FS = 250;
export const RESP_RATE = 12;
const BREATH = 60 / RESP_RATE;

export interface PhysioStart { seed: number; hr: number; cond: ConditionId }

export interface Batch {
  /** time of the first sample (s since the session began) */
  t0: number;
  n: number;
  ecg: Float32Array;   // lead II, mV
  abp: Float32Array;   // arterial pressure, mmHg
  pleth: Float32Array; // pulse oximeter (arbitrary units, follows pressure ~200 ms later)
  co2: Float32Array;   // capnogram, mmHg
  cv: Float32Array;    // ventricular contraction 0..1 (drives the heart model)
  ca: Float32Array;    // atrial contraction 0..1
}

export function emptyBatch(n: number, t0 = 0): Batch {
  return { t0, n, ecg: new Float32Array(n), abp: new Float32Array(n), pleth: new Float32Array(n), co2: new Float32Array(n), cv: new Float32Array(n), ca: new Float32Array(n) };
}

export class PhysioCore {
  /** samples produced since the session began */
  n = 0;
  private e = new Engine();
  private s: HeartState;
  private rng: () => number;
  private temp = 36.6;
  private etDrift = 0;
  private etco2Now = 38;

  constructor(p: PhysioStart) {
    this.rng = mulberry32(p.seed);
    this.s = { cond: p.cond, treated: false, hr: p.hr, speed: 1, paused: false };
    // a fresh, seeded beat clock (the only randomness in the engine is the RR variability in atrial fibrillation)
    this.e.clock = new BeatClock(mulberry32((p.seed ^ 0x9e3779b9) >>> 0));
    this.e.reset(this.s);
    this.e.warmUp(this.s, 8);
    this.n = 0;
  }

  get t() { return this.n / FS; }

  /** Change the simulated condition (a scenario event such as an arrhythmia); the engine follows it from the next beat. */
  setCondition(cond: ConditionId) { this.s = { ...this.s, cond }; }

  setHeartRate(hr: number) { this.s = { ...this.s, hr: Math.max(30, Math.min(180, hr)) }; }

  /** Produce `count` samples at the fixed time step. */
  generate(count: number): Batch {
    const b = emptyBatch(count, this.t);
    const e = this.e, len = e.ecg.length;
    for (let i = 0; i < count; i++) {
      e.step(1 / FS, this.s);
      const k = (e.ecgHead - 1 + len) % len;
      b.ecg[i] = e.ecg[k]; b.abp[i] = e.abp[k]; b.pleth[i] = e.pleth[k];
      b.cv[i] = e.out.cv; b.ca[i] = e.out.ca;
      b.co2[i] = this.capno(this.n / FS);
      this.n++;
      if (this.n % FS === 0) this.slowDrift();
    }
    return b;
  }

  private slowDrift() {
    this.temp = Math.max(36.45, Math.min(36.75, this.temp + (this.rng() - 0.5) * 0.02));
    this.etDrift = Math.max(-0.6, Math.min(0.6, this.etDrift * 0.95 + (this.rng() - 0.5) * 0.2));
    const co = this.e.vitals(this.s).co;
    this.etco2Now = 38 * Math.sqrt(Math.min(1.1, Math.max(0, co / 5.2))) + this.etDrift;
  }

  /** Capnogram: ~0 while breathing in, a quick rise at the start of breathing out, a slowly rising plateau to EtCO₂. */
  private capno(t: number): number {
    const ph = (t % BREATH) / BREATH;          // 0..1 through one breath
    const insp = 1 / 3;                          // I:E 1:2
    if (ph < insp) { const fall = Math.max(0, 1 - ph / 0.03); return this.etco2Now * fall; }
    const x = (ph - insp) / (1 - insp);
    const rise = 1 - Math.exp(-x / 0.035);
    return this.etco2Now * rise * (0.9 + 0.1 * x);
  }

  numerics(): Numerics {
    const v = this.e.vitals(this.s);
    return {
      t: this.t, hr: v.hr == null ? null : Math.round(v.hr), sbp: v.sbp == null ? null : Math.round(v.sbp), dbp: v.dbp == null ? null : Math.round(v.dbp),
      map: Math.round(v.map), spo2: v.spo2 == null ? null : Math.round(v.spo2), etco2: Math.round(this.etco2Now), rr: RESP_RATE,
      temp: Math.round(this.temp * 10) / 10, co: Math.round(v.co * 10) / 10, rhythm: this.e.rhythm(this.s),
    };
  }
}
