// Engine singleton: steps the beat clock and the haemodynamics at 250 Hz and records the
// ECG, arterial pressure (ABP) and pulse-oximeter (pleth) traces for the monitor.
// Framework-free so the 3D scene, the monitor and tests can all read it.
import { BeatClock, effective, type BeatEvent, type BeatOutputs, type HeartState } from './physiology';
import { ecgValue } from './ecg';
import { Hemo, hemoParams, type Overlays, type Vitals } from './hemo';
import type { ConditionId } from './conditions';

export const ECG_RATE = 250;            // samples per second
export const ECG_SECONDS = 5;           // shown across the monitor
const H = 1 / ECG_RATE;
const PLETH_DELAY = Math.round(0.2 * ECG_RATE); // finger pulse arrives ~200 ms after the aortic upstroke

export class Engine {
  clock = new BeatClock();
  hemo = new Hemo();
  out: BeatOutputs;
  ecg = new Float32Array(ECG_RATE * ECG_SECONDS);
  abp = new Float32Array(ECG_RATE * ECG_SECONDS);
  pleth = new Float32Array(ECG_RATE * ECG_SECONDS);
  ecgHead = 0;                           // next write index (shared by all three traces)
  private acc = 0;
  private abpHist = new Float32Array(64); private abpH = 0; private plethLP = 0;
  /** 1 = full heart-attack effect, falls to 0 after a stent. */
  miLevel = 1;
  /** Problems layered on top of the condition (pericardial fluid, blocked coronary, heart block, pacing). */
  get ov(): Overlays { return this.hemo.ov; }
  /** Sinus (atrial) rate while the ventricles beat on their own in heart block. */
  atrialRate = 72;

  constructor() {
    this.out = this.clock.step(0, { cond: 'normal', treated: false, hr: 72, speed: 1, paused: true });
    this.warmUp({ cond: 'normal', treated: false, hr: 72, speed: 1, paused: false }, 8);
  }

  reset(s: HeartState) { this.clock.reset(s, this.hemo.rate(s, effective(s))); }

  /** Condition used for the circulation: a stented heart attack recovers gradually through miLevel. */
  private hemoCond(s: HeartState): ConditionId { return s.cond === 'mi' && s.treated && this.miLevel > 0.01 ? 'mi' : effective(s); }

  /** Heart stopped with cardioplegia: no beats, a flat ECG; the heart-lung machine holds a steady, non-pulsatile pressure. */
  private arrested(dtSim: number, s: HeartState): BeatOutputs {
    this.acc += dtSim;
    while (this.acc >= H) {
      this.acc -= H; this.bypassT += H;
      const p = this.ov.bypass ? 64 + 1.5 * Math.sin(this.bypassT * 1.7) : 0;
      this.ecg[this.ecgHead] = 0.01 * Math.sin(this.bypassT * 31) * Math.sin(this.bypassT * 3.1);
      this.abp[this.ecgHead] = p; this.abpHist[this.abpH] = p; this.abpH = (this.abpH + 1) % this.abpHist.length;
      this.plethLP += (0 - this.plethLP) * (H / 0.3); this.pleth[this.ecgHead] = this.plethLP;
      this.ecgHead = (this.ecgHead + 1) % this.ecg.length;
    }
    this.out = { ...this.clock.step(0, { ...s, paused: true }), events: [] };
    return this.out;
  }
  private bypassT = 0;

  step(dt: number, s: HeartState): BeatOutputs {
    const dtSim = s.paused ? 0 : Math.min(0.25, dt * s.speed);
    if (dtSim <= 0) { this.out = this.clock.step(0, s); return this.out; }
    if (this.ov.arrest) return this.arrested(dtSim, s);
    const c = effective(s); const hc = this.hemoCond(s);
    this.hemo.par = hemoParams(hc, hc === 'mi' ? this.miLevel : 0, this.ov);
    const dissociated = (c === 'chb' || this.ov.block) && !this.ov.paced ? (this.atrialRate = s.hr) : 0;
    const unit: HeartState = { ...s, speed: 1, paused: false };
    const events: BeatEvent[] = [];
    this.acc += dtSim;
    let out = this.out;
    while (this.acc >= H) {
      this.acc -= H;
      const prevT = this.clock.T, prevTiming = this.clock.timing;
      out = this.clock.step(H, unit, this.hemo.rate(s, c), dissociated);
      if (out.events.includes('beat')) this.hemo.onBeat(prevT, prevTiming, out.timing, c, out.simTime);
      events.push(...out.events);
      const p = this.hemo.step(H, out, c);
      // traces
      this.ecg[this.ecgHead] = ecgValue(out.t, out.timing, out.simTime, c, this.miLevel,
        { beat: out.beats, fluid: this.ov.fluid, coronary: this.ov.coronary, block: this.ov.block, paced: this.ov.paced, atrialRate: this.atrialRate });
      this.abp[this.ecgHead] = p;
      this.abpHist[this.abpH] = p; this.abpH = (this.abpH + 1) % this.abpHist.length;
      const delayed = this.abpHist[(this.abpH - PLETH_DELAY + this.abpHist.length * 2) % this.abpHist.length];
      this.plethLP += (delayed - this.plethLP) * (H / 0.05);
      this.pleth[this.ecgHead] = this.plethLP;
      this.ecgHead = (this.ecgHead + 1) % this.ecg.length;
    }
    this.out = { ...out, events };
    return this.out;
  }

  /** Run the circulation for a few seconds so the first numbers are already steady. */
  warmUp(s: HeartState, seconds: number) { for (let i = 0; i < seconds * 30; i++) this.step(1 / 30, s); }

  vitals(s: HeartState): Vitals {
    const v = this.hemo.vitals(this.clock.rr, effective(s));
    if (this.ov.arrest) return { ...v, hr: null, pulse: false, spo2: null, sbp: this.ov.bypass ? 66 : null, dbp: this.ov.bypass ? 62 : null, map: this.ov.bypass ? 64 : 0, co: this.ov.bypass ? 4.8 : 0, sv: 0, ef: 0 };
    return v;
  }

  /** Beats per minute currently shown (0 when there is no organised beat). */
  displayRate(s: HeartState): number { const v = this.vitals(s); return v.hr ? Math.round(v.hr) : 0; }

  /** Rhythm name as a monitor would label it, from the measured rate. */
  rhythm(s: HeartState): string {
    if (this.ov.arrest) return this.ov.bypass ? 'Heart stopped (cardioplegia) · on bypass' : 'Asystole';
    const c = effective(s); const hr = this.vitals(s).hr ?? 0;
    const sinus = hr > 100 ? 'Sinus tachycardia' : hr < 60 ? 'Sinus bradycardia' : 'Sinus rhythm';
    if (this.ov.paced) return 'Ventricular paced rhythm';
    if (c === 'chb' || this.ov.block) return 'Complete heart block (3rd degree)';
    const extra = [this.ov.coronary ? 'ST elevation' : '', this.ov.fluid > 0.15 ? 'low voltage, alternans' : ''].filter(Boolean).join(', ');
    if (extra && c !== 'vf' && c !== 'af') return `${sinus}, ${extra}`;
    switch (c) {
      case 'vf': return 'Ventricular fibrillation';
      case 'af': return hr > 100 ? 'Atrial fibrillation, fast ventricular rate' : 'Atrial fibrillation';
      case 'mi': return `${sinus}, ST elevation`;
      case 'as': return `${sinus}, LV hypertrophy`;
      case 'mr': return `${sinus}, broad P waves`;
      case 'tamp': return `${sinus}, low voltage, alternans`;
      default: return s.cond === 'mi' && this.miLevel > 0.15 ? `${sinus}, ST elevation settling` : sinus;
    }
  }
}

export const engine = new Engine();
