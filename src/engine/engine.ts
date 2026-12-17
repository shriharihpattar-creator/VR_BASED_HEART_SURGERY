// Engine singleton: steps the beat clock once per frame and records the ECG trace.
// Framework-free so the 3D scene, the monitor and tests can all read it.
import { BeatClock, REF_CYCLE, effective, type BeatOutputs, type HeartState } from './physiology';
import { ecgValue } from './ecg';

export const ECG_RATE = 250;            // samples per second
export const ECG_SECONDS = 4;           // shown across the monitor

export class Engine {
  clock = new BeatClock();
  out: BeatOutputs;
  ecg = new Float32Array(ECG_RATE * ECG_SECONDS);
  ecgHead = 0;                           // next write index
  private ecgAcc = 0;
  /** 1 = full heart-attack effect, falls to 0 after a stent. */
  miLevel = 1;

  constructor() {
    this.out = this.clock.step(0, { cond: 'normal', treated: false, hr: 72, speed: 1, paused: true });
  }

  reset(s: HeartState) { this.clock.reset(s); }

  step(dt: number, s: HeartState): BeatOutputs {
    const t0 = this.clock.t, T0 = this.clock.T;
    const out = this.clock.step(dt, s);
    this.out = out;
    const dtSim = s.paused ? 0 : dt * s.speed;
    if (dtSim > 0) {
      const c = effective(s);
      this.ecgAcc += dtSim * ECG_RATE;
      const n = Math.floor(this.ecgAcc); this.ecgAcc -= n;
      for (let i = 1; i <= n; i++) {
        let tt = t0 + (dtSim * i) / n;
        let T = T0;
        if (tt >= T0) { tt -= T0; T = out.T; }
        const tn = (tt / T) * REF_CYCLE;
        this.ecg[this.ecgHead] = ecgValue(tn, out.simTime - dtSim + (dtSim * i) / n, c, this.miLevel);
        this.ecgHead = (this.ecgHead + 1) % this.ecg.length;
      }
    }
    return out;
  }

  /** Beats per minute currently shown (0 when there is no organised beat). */
  displayRate(s: HeartState): number {
    return effective(s) === 'vf' ? 0 : Math.round(60 / this.out.T);
  }
}

export const engine = new Engine();
