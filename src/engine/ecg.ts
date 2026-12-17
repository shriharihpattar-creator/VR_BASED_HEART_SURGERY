// ECG lead II per condition, in millivolts, drawn in real time within the beat:
// P wave 90 ms, PR interval from the rate, QRS 80 ms, ST segment, T wave ending at QT (Bazett).
import type { ConditionId } from './conditions';
import type { BeatTiming } from './physiology';

const gauss = (x: number, m: number, s: number) => Math.exp(-((x - m) * (x - m)) / (2 * s * s));

export interface EcgExtras {
  beat: number;        // beat counter (electrical alternans)
  fluid: number;       // pericardial fluid 0..1: low voltage
  coronary: boolean;   // a blocked coronary: ST elevation
  block: boolean;      // complete heart block: P waves march through, wide escape QRS
  paced: boolean;      // pacing spike before a wide QRS
  atrialRate: number;  // P-wave rate when the atria beat on their own
}
const NONE: EcgExtras = { beat: 0, fluid: 0, coronary: false, block: false, paced: false, atrialRate: 72 };

/** t = seconds since the beat started (P-wave onset), absT = simulation time (for fibrillation and free-running P waves). */
export function ecgValue(t: number, b: BeatTiming, absT: number, cond: ConditionId, miLevel = 1, x: EcgExtras = NONE): number {
  if (cond === 'vf') return 0.55 * Math.sin(absT * 31) * (0.6 + 0.4 * Math.sin(absT * 2.3)) + 0.25 * Math.sin(absT * 47 + 1.3);
  const block = (cond === 'chb' || x.block) && !x.paced;
  const wide = block || x.paced;
  let v = 0;
  if (block) {                                                               // P waves at their own rate, unrelated to the QRS
    const Ta = 60 / x.atrialRate, tp = absT % Ta;
    v += 0.15 * (gauss(tp, 0.045, 0.02) + gauss(tp - Ta, 0.045, 0.02));
  } else if (cond === 'af') v += 0.05 * Math.sin(absT * 41) + 0.035 * Math.sin(absT * 67 + 2); // fibrillatory baseline, no P waves
  else if (cond === 'mr') v += 0.11 * gauss(t, 0.035, 0.018) + 0.11 * gauss(t, 0.075, 0.018);   // broad notched "P mitrale" (big left atrium)
  else if (!x.paced) v += 0.15 * gauss(t, 0.045, 0.02);                    // P wave
  const q = b.q0;
  const rAmp = cond === 'as' ? 1.75 : 1.2;                                 // tall R with a thick (hypertrophied) LV
  const w = wide ? 1.9 : 1;                                                // escape and paced beats start in the ventricle: wide QRS
  if (x.paced) v += 1.4 * gauss(t, q - 0.006, 0.0035);                      // pacing spike
  v += -0.12 * gauss(t, q + 0.012 * w, 0.006 * w) + rAmp * gauss(t, q + 0.035 * w, 0.009 * w) - 0.28 * gauss(t, q + 0.06 * w, 0.008 * w);
  const tPeak = q + b.qt - 0.1 + (wide ? 0.04 : 0), tW = 0.045 * Math.sqrt(b.T / 0.83) * (wide ? 1.3 : 1);
  const stLevel = cond === 'mi' ? miLevel : x.coronary ? 1 : 0;
  if (stLevel > 0) {                                                        // ST elevation from the J point
    const st = Math.min(1, Math.max(0, (t - (q + 0.07 * w)) / 0.025)) * (1 - Math.min(1, Math.max(0, (t - tPeak) / 0.08)));
    v += stLevel * 0.38 * st;
  }
  v += (cond === 'as' || wide ? -0.18 : 0.3) * gauss(t, tPeak, tW);         // T wave (inverted in LV strain and in wide beats)
  const fluid = cond === 'tamp' ? Math.max(x.fluid, 0) : x.fluid;
  if (fluid > 0) v *= (1 - 0.55 * fluid) * (x.beat % 2 ? 1 - 0.3 * fluid : 1); // low voltage and electrical alternans
  return v;
}
