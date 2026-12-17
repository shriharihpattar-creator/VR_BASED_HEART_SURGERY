// ECG lead II per condition, in millivolts, drawn in real time within the beat:
// P wave 90 ms, PR interval from the rate, QRS 80 ms, ST segment, T wave ending at QT (Bazett).
import type { ConditionId } from './conditions';
import type { BeatTiming } from './physiology';

const gauss = (x: number, m: number, s: number) => Math.exp(-((x - m) * (x - m)) / (2 * s * s));

/** t = seconds since the beat started (P-wave onset), absT = simulation time (for fibrillation). */
export function ecgValue(t: number, b: BeatTiming, absT: number, cond: ConditionId, miLevel = 1): number {
  if (cond === 'vf') return 0.55 * Math.sin(absT * 31) * (0.6 + 0.4 * Math.sin(absT * 2.3)) + 0.25 * Math.sin(absT * 47 + 1.3);
  let v = 0;
  if (cond !== 'af') v += 0.15 * gauss(t, 0.045, 0.02);                    // P wave
  else v += 0.05 * Math.sin(absT * 41) + 0.035 * Math.sin(absT * 67 + 2);  // fibrillatory baseline, no P waves
  const q = b.q0;
  const rAmp = cond === 'as' ? 1.75 : 1.2;                                 // tall R with a thick (hypertrophied) LV
  v += -0.12 * gauss(t, q + 0.012, 0.006) + rAmp * gauss(t, q + 0.035, 0.009) - 0.28 * gauss(t, q + 0.06, 0.008);
  const tPeak = q + b.qt - 0.1, tW = 0.045 * Math.sqrt(b.T / 0.83);
  if (cond === 'mi') {                                                      // ST elevation from the J point
    const st = Math.min(1, Math.max(0, (t - (q + 0.07)) / 0.025)) * (1 - Math.min(1, Math.max(0, (t - tPeak) / 0.08)));
    v += miLevel * 0.38 * st;
  }
  v += (cond === 'as' ? -0.18 : 0.3) * gauss(t, tPeak, tW);                 // T wave (inverted "strain" T in LV hypertrophy)
  return v;
}
