// Haemodynamics: turns each simulated heartbeat into blood pressure, cardiac output and oxygen saturation.
//
// Per beat (Frank-Starling): end-diastolic volume depends on how long the ventricle had to fill
// (shorter at fast rates, no atrial kick in atrial fibrillation); stroke volume = EDV x ejection fraction,
// where EF falls with weak muscle (heart attack) and with high afterload.
// Within the beat: a 3-element Windkessel aorta (characteristic impedance Zc, compliance C, systemic resistance R)
// is filled by the ejection flow, so systolic, diastolic and mean pressure are measured from the waveform itself.
// A slow baroreflex raises heart rate, resistance and contractility when mean pressure falls.
// Reference adult at 72 bpm: EDV 120 mL, EF 60 %, SV 72 mL, CO 5.2 L/min, BP about 120/80, MAP about 93.
import { clamp, type BeatOutputs, type BeatTiming, type HeartState } from './physiology';
import type { ConditionId } from './conditions';

export interface HemoParams {
  contract: number;   // relative contractility
  edv0: number;       // end-diastolic volume at 72 bpm (mL)
  ef0: number;        // ejection fraction at normal afterload
  shunt: number;      // fraction of LV output crossing a VSD to the right side
  kick: number;       // 1 = atria contract, 0 = atrial fibrillation
  svr: number;        // systemic vascular resistance (mmHg·min/L, i.e. Wood units)
  comp: number;       // arterial compliance (mL/mmHg)
  cvp: number;        // right atrial / venous pressure (mmHg)
  sao2: number;       // arterial oxygen saturation when the circulation is working (%)
  ava: number;        // aortic valve area (cm²)
  skew: number;       // >1 = slow, late-peaking ejection (aortic stenosis)
  regurg: number;     // fraction of each LV stroke going back into the LA (mitral regurgitation)
  pulsus: number;     // fall in stroke volume on breathing in (tamponade)
}

/** Problems that can sit on top of the condition (some are caused by the student's tools). */
export interface Overlays {
  fluid: number;      // pericardial fluid 0..1 (tamponade)
  coronary: boolean;  // a coronary opening blocked (e.g. a TAVR valve set too high)
  block: boolean;     // complete heart block (e.g. a device pressing on the conduction path)
  paced: boolean;     // a pacemaker is driving the ventricles
  bypass: boolean;    // heart-lung machine running (open-heart surgery)
  arrest: boolean;    // heart stopped with cardioplegia while on bypass
}
export const NO_OVERLAYS: Overlays = { fluid: 0, coronary: false, block: false, paced: false, bypass: false, arrest: false };

export function hemoParams(cond: ConditionId, miLevel: number, ov: Overlays = NO_OVERLAYS): HemoParams {
  let p = baseParams(cond, miLevel);
  if (ov.fluid > 0) p = { ...p, edv0: p.edv0 * (1 - 0.5 * ov.fluid), cvp: p.cvp + 13 * ov.fluid, pulsus: Math.max(p.pulsus, 0.14 * ov.fluid), sao2: Math.min(p.sao2, 97) };
  if (ov.coronary) p = { ...p, contract: p.contract * 0.62, cvp: p.cvp + 4 };
  if (ov.block && !ov.paced) p = { ...p, kick: Math.min(p.kick, 0.3) };
  return p;
}

function baseParams(cond: ConditionId, miLevel: number): HemoParams {
  const p: HemoParams = { contract: 1, edv0: 120, ef0: 0.6, shunt: 0, kick: 1, svr: 17.4, comp: 1.45, cvp: 4, sao2: 98, ava: 3.2, skew: 0.8, regurg: 0, pulsus: 0 };
  switch (cond) {
    case 'mi': return { ...p, contract: 1 - 0.4 * miLevel, edv0: 120 + 18 * miLevel, cvp: 4 + 6 * miLevel, sao2: 98 - 4 * miLevel };
    case 'vsd': return { ...p, edv0: 150, shunt: 0.42, cvp: 6, sao2: 97 };
    case 'as': return { ...p, ef0: 0.5, ava: 0.75, skew: 1.65, sao2: 97 };
    case 'af': return { ...p, kick: 0, sao2: 97 };
    case 'mr': return { ...p, edv0: 165, ef0: 0.68, regurg: 0.45, cvp: 7, sao2: 94 };
    case 'tamp': return { ...p, sao2: 97 };            // the fluid itself comes in through the overlays
    case 'chb': return { ...p, kick: 0.3 };
    case 'vf': return { ...p, contract: 0, cvp: 7, sao2: 97 };
    default: return p;
  }
}

export interface Vitals {
  hr: number | null;          // measured from the last RR intervals
  sbp: number | null; dbp: number | null; map: number; // measured from the arterial waveform
  pulse: boolean;
  spo2: number | null;        // null when the oximeter has no pulsatile signal
  co: number; sv: number; ef: number; edv: number;
  lvsp: number;               // peak left-ventricular pressure (mmHg)
  rf: number;                 // regurgitant fraction (mitral)
  cvp: number;                // central venous pressure (mmHg)
  gradient: number;           // peak aortic-valve gradient (mmHg)
  qpqs: number;               // pulmonary : systemic flow ratio
}

const MAP_SET = 96;
const ZC = 0.04;             // mmHg·s/mL

export class Hemo {
  P = 80;                    // aortic (Windkessel) pressure, mmHg
  Q = 0;                     // aortic flow, mL/s
  sao2 = 98; spo2Shown = 98;
  symp = 0;                  // sympathetic drive from the baroreflex (−0.7 .. 1.3)
  mapAvg = MAP_SET;
  edv = 120; ef = 0.6; lvSV = 72; sysSV = 72;
  private norm = 0.5; private skew = 0.8;
  private wMax = -1e9; private wMin = 1e9; private wSum = 0; private wN = 0; private qPk = 0;
  private hist: { sbp: number; dbp: number; map: number; qpk: number }[] = [];
  private coAvg = 5.2;
  par: HemoParams = hemoParams('normal', 0);

  ov: Overlays = { ...NO_OVERLAYS };

  /** Ventricular rate the clock should use next (bpm). */
  rate(s: HeartState, cond: ConditionId): number {
    const up = Math.max(0, this.symp);
    if (this.ov.paced) return clamp(s.hr, 50, 130);                       // the pacemaker sets the rate
    if (cond === 'chb' || this.ov.block) return clamp(38 + 6 * up, 30, 48); // slow ventricular escape rhythm
    if (cond === 'af') return clamp(Math.max(s.hr, 72) * 1.55 + 18 * up, 90, 175);
    // a sick heart is driven faster by the baroreflex; a healthy one keeps the rate the student sets
    const sick = cond === 'mi' || cond === 'vsd' || cond === 'as' || cond === 'mr' || cond === 'tamp' || this.ov.fluid > 0.05 || this.ov.coronary;
    return clamp(s.hr + (sick ? 38 * up : 0), 30, 200);
  }

  /** Called when a new beat starts. tSim drives breathing (pulsus paradoxus in tamponade). */
  onBeat(prevT: number, prevTiming: BeatTiming, b: BeatTiming, cond: ConditionId, tSim = 0) {
    // close the measurement window of the beat that just ended
    if (this.wN > 0) {
      this.hist.push({ sbp: this.wMax, dbp: this.wMin, map: this.wSum / this.wN, qpk: this.qPk });
      if (this.hist.length > 4) this.hist.shift();
    }
    this.wMax = -1e9; this.wMin = 1e9; this.wSum = 0; this.wN = 0; this.qPk = 0;
    const p = this.par;
    // filling time = diastole of the last beat + atrial systole of this one
    const td = Math.max(0.02, prevT - prevTiming.tAVo) + b.tAVc;
    const tdRef = 0.415, tau = 0.16;
    const fill = clamp((1 - Math.exp(-td / tau)) / (1 - Math.exp(-tdRef / tau)) + 0.35 * (1 - Math.exp(-Math.max(0, td - tdRef) / 0.6)), 0.25, 1.4);
    this.edv = p.edv0 * (0.8 * fill + 0.2 * p.kick * Math.min(1, fill));
    const after = clamp(1 - 0.0035 * (this.mapAvg - MAP_SET), 0.75, 1.15);
    const contr = p.contract * (1 + 0.1 * Math.max(0, this.symp));
    this.ef = cond === 'vf' ? 0 : clamp(p.ef0 * contr * after, 0.08, 0.8);
    // breathing in lowers left-ventricular filling a little; a lot when the heart is squeezed (pulsus paradoxus)
    const insp = 0.5 + 0.5 * Math.sin((2 * Math.PI * tSim) / 4.5);
    this.lvSV = this.edv * this.ef * (1 - (0.02 + p.pulsus) * insp);
    // the heart can only pump what returns to it: venous return rises a little at fast rates (Guyton),
    // so pacing faster raises cardiac output only modestly while stroke volume falls
    const hr = 60 / b.T;
    const vrVol = 86.4 * (1 + 0.25 * Math.tanh((hr - 72) / 60)) * b.T;
    const fwd = (1 - p.shunt) * (1 - p.regurg);
    this.sysSV = Math.min(this.lvSV * fwd, vrVol);
    this.lvSV = this.sysSV / fwd;
    if (this.ef > 0) this.edv = Math.min(this.edv, this.lvSV / this.ef + 0.0001);
    // ejection-flow shape normalisation
    this.skew = p.skew; let s = 0; const N = 48;
    for (let i = 0; i < N; i++) s += shape((i + 0.5) / N, this.skew);
    this.norm = s / N;
  }

  /** Advance by h seconds at time t within the current beat. Returns the arterial (radial-line) pressure sample. */
  step(h: number, o: BeatOutputs, cond: ConditionId): number {
    const b = o.timing, p = this.par, t = o.t;
    let Q = 0;
    if (cond !== 'vf') {
      if (t >= b.tSLo && t < b.tSLo + b.lvet) Q = (this.sysSV / (b.lvet * this.norm)) * shape((t - b.tSLo) / b.lvet, this.skew);
      else if (t >= b.tSLc && t < b.tSLc + 0.022 && p.skew < 1.2) Q = -120 * Math.sin((Math.PI * (t - b.tSLc)) / 0.022); // valve closure: dicrotic notch
    }
    this.Q = Q;
    const R = p.svr * (1 + 0.22 * this.symp) * 0.06;  // mmHg·s/mL
    const n = Math.max(1, Math.ceil(h / 0.001)), dt = h / n;
    for (let i = 0; i < n; i++) this.P += (dt * (Q - (this.P - p.cvp) / R)) / p.comp;
    const abp = this.P + ZC * Math.max(0, Q);
    // per-beat measurement window
    this.wMax = Math.max(this.wMax, abp); this.wMin = Math.min(this.wMin, abp); this.wSum += abp; this.wN++;
    this.qPk = Math.max(this.qPk, Q);
    // slow loops: baroreflex (about 4 s) and oxygen
    this.mapAvg += ((this.P - this.mapAvg) * h) / 1.5;
    const target = clamp((MAP_SET - this.mapAvg) / 22, -0.7, 1.3);
    this.symp += ((cond === 'vf' ? 0 : target - this.symp) * h) / 2.5;
    const coNow = (this.sysSV * 60) / Math.max(0.2, b.T) / 1000;
    this.coAvg += ((coNow - this.coAvg) * h) / 3;
    const satTarget = this.coAvg < 1.5 ? 40 : p.sao2;
    this.sao2 += ((satTarget - this.sao2) * h) / (satTarget < this.sao2 ? 30 : 10);
    this.spo2Shown += ((this.sao2 - this.spo2Shown) * h) / 5;
    return abp;
  }

  vitals(rr: number[], cond: ConditionId): Vitals {
    const last = this.hist.slice(-3);
    const avg = (f: (x: { sbp: number; dbp: number; map: number; qpk: number }) => number) => (last.length ? last.reduce((a, x) => a + f(x), 0) / last.length : 0);
    const sbp = avg((x) => x.sbp), dbp = avg((x) => x.dbp), map = last.length ? avg((x) => x.map) : this.P;
    const pulse = cond !== 'vf' && last.length > 0 && sbp - dbp > 8;
    const recent = rr.slice(-4);
    const hr = cond === 'vf' || !recent.length ? null : 60 / (recent.reduce((a, x) => a + x, 0) / recent.length);
    const qpk = avg((x) => x.qpk); const v = qpk / (this.par.ava * 100); // m/s
    const gradient = 4 * v * v;
    return {
      hr, sbp: pulse ? sbp : null, dbp: pulse ? dbp : null, map, pulse,
      spo2: pulse ? this.spo2Shown : null,
      co: hr ? (this.sysSV * hr) / 1000 : 0, sv: this.sysSV, ef: this.ef, edv: this.edv,
      lvsp: pulse ? sbp + gradient : map, gradient: pulse ? gradient : 0,
      qpqs: this.par.shunt > 0 ? 1 / (1 - this.par.shunt) : 1,
      rf: this.par.regurg, cvp: this.par.cvp,
    };
  }
}

/** Ejection flow profile over ejection time x 0..1. skew < 1 peaks early (normal), > 1 peaks late (stenosis). */
function shape(x: number, skew: number) { return Math.pow(Math.sin(Math.PI * Math.pow(clamp(x, 0, 1), skew)), 1.2); }
