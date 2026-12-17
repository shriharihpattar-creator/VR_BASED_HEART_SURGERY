// ECG lead II waveform per condition (millivolt-like units).
// tn = normalised time in the beat (0..REF_CYCLE seconds), absT = absolute simulation time.
import type { ConditionId } from './conditions';

const gauss = (x: number, m: number, s: number) => Math.exp(-((x - m) * (x - m)) / (2 * s * s));

export function ecgValue(tn: number, absT: number, cond: ConditionId, miLevel = 1): number {
  if (cond === 'vf') return 0.55 * Math.sin(absT * 31) * (0.6 + 0.4 * Math.sin(absT * 2.3)) + 0.25 * Math.sin(absT * 47 + 1.3);
  let v = 0;
  if (cond !== 'af') v += 0.15 * gauss(tn, 0.08, 0.022);                 // P wave
  else v += 0.05 * Math.sin(absT * 41) + 0.035 * Math.sin(absT * 67 + 2); // fibrillatory baseline
  const rAmp = cond === 'as' ? 1.75 : 1.2;                                // big QRS with a thick LV
  v += -0.12 * gauss(tn, 0.165, 0.007) + rAmp * gauss(tn, 0.18, 0.008) - 0.28 * gauss(tn, 0.195, 0.008);
  if (cond === 'mi') {                                                     // ST elevation
    const st = Math.min(1, Math.max(0, (tn - 0.2) / 0.03)) * (1 - Math.min(1, Math.max(0, (tn - 0.36) / 0.1)));
    v += miLevel * 0.38 * st;
  }
  v += (cond === 'as' ? -0.18 : 0.3) * gauss(tn, 0.4, 0.045);             // T wave
  return v;
}
