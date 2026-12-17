// Conditions, training cases, diagnoses and treatments.
// Educational and simplified; reviewed text lives in src/data later phases.

export type ConditionId = 'normal' | 'mi' | 'vsd' | 'as' | 'af' | 'vf';

export interface Condition {
  name: string;
  short: string;
  hrFactor: number; // multiplies the chosen heart rate (0 = no organised beat)
  bp: string;
  spo2: number;
  rhythm: string;
  info: string;
}

export const CONDITIONS: Record<ConditionId, Condition> = {
  normal: {
    name: 'Normal heart', short: 'Normal', hrFactor: 1, bp: '120/80', spo2: 98, rhythm: 'Sinus rhythm',
    info: 'A healthy heart. Blue blood comes in on the right side and goes to the lungs; red blood comes back on the left side and is pumped to the body.',
  },
  mi: {
    name: 'Heart attack (blocked LAD)', short: 'Heart attack', hrFactor: 98 / 72, bp: '104/68', spo2: 95, rhythm: 'Sinus tachycardia, ST elevation',
    info: 'The LAD coronary artery is blocked by plaque (yellow lump near the top front). The front wall of the left ventricle turns pale and barely moves. The ECG shows ST elevation.',
  },
  vsd: {
    name: 'Hole in the heart (VSD)', short: 'Hole in the heart', hrFactor: 110 / 72, bp: '95/60', spo2: 97, rhythm: 'Sinus rhythm',
    info: 'There is a hole in the septum between the ventricles. With every squeeze, red blood leaks from the left ventricle into the right (purple particles). Listen for a murmur.',
  },
  as: {
    name: 'Narrow aortic valve (stenosis)', short: 'Narrow aortic valve', hrFactor: 80 / 72, bp: '100/84', spo2: 97, rhythm: 'Sinus rhythm, large QRS',
    info: 'The aortic valve is stiff and calcified. It only opens a little, so blood shoots through it as a fast jet. Harsh murmur between the beats.',
  },
  af: {
    name: 'Atrial fibrillation', short: 'Atrial fibrillation', hrFactor: 118 / 72, bp: '112/72', spo2: 97, rhythm: 'Atrial fibrillation (irregular)',
    info: 'The upper chambers quiver instead of squeezing. The beat is irregular and the ECG has no P waves. A clot can form in the left atrial appendage (dark lump).',
  },
  vf: {
    name: 'Ventricular fibrillation', short: 'Ventricular fibrillation', hrFactor: 0, bp: '--/--', spo2: 0, rhythm: 'Ventricular fibrillation',
    info: 'The ventricles quiver chaotically and pump almost no blood. There is no pulse. This needs an immediate shock.',
  },
};

export type TreatmentId = 'stent' | 'patch' | 'avr' | 'mvr' | 'cardio' | 'defib';
export type DiagnosisId = Exclude<ConditionId, 'normal'> | 'mr';

export interface Case { story: string; hints: [string, string]; treat: TreatmentId }

export const CASES: Record<Exclude<ConditionId, 'normal'>, Case> = {
  mi: { story: '58-year-old man. Crushing chest pain for 40 minutes, sweating and short of breath.',
    hints: ['Look at the colour and movement of the front wall of the left ventricle.', 'Check the ECG: is the line just after each spike raised?'], treat: 'stent' },
  vsd: { story: '6-month-old baby. Poor feeding, fast breathing and a loud murmur across the chest.',
    hints: ['Turn on X-ray and Blood flow. Is any red blood crossing to the right side?', 'Go inside the left ventricle and look at the septum wall.'], treat: 'patch' },
  as: { story: '74-year-old woman. Faints when climbing stairs and gets breathless. Harsh murmur.',
    hints: ['Watch the aortic valve: does it open fully?', 'Turn the sound on and listen between the beats.'], treat: 'avr' },
  af: { story: '67-year-old man. Fast, irregular pounding in the chest for two days.',
    hints: ['Watch the upper chambers: are they squeezing or just quivering?', 'Is the ECG regular? Are there small P waves before each spike?'], treat: 'cardio' },
  vf: { story: 'Patient on the ward suddenly collapses. No pulse.',
    hints: ['Is the heart pumping blood at all?', 'Look at the ECG: are there any clear beats?'], treat: 'defib' },
};

export const DIAGNOSES: [DiagnosisId, string][] = [
  ['mi', 'Heart attack'], ['vsd', 'Hole in the heart'], ['as', 'Narrow aortic valve'],
  ['mr', 'Leaky mitral valve'], ['af', 'Atrial fibrillation'], ['vf', 'Ventricular fibrillation'],
];

export const TREATMENTS: [TreatmentId, string][] = [
  ['stent', 'Stent the blocked artery'], ['patch', 'Patch the hole'], ['avr', 'Replace the aortic valve'],
  ['mvr', 'Repair the mitral valve'], ['cardio', 'Cardioversion + blood thinner'], ['defib', 'Defibrillation shock'],
];

export const TREATMENT_WHY: Record<TreatmentId, string> = {
  stent: 'Opening the blocked coronary artery restores blood to the muscle.',
  patch: 'A patch over the hole stops blood leaking between the ventricles.',
  avr: 'A new valve opens fully, so the left ventricle no longer strains.',
  mvr: 'The mitral valve is not the problem here.',
  cardio: 'A timed shock resets the rhythm; a blood thinner stops a clot travelling to the brain.',
  defib: 'A shock stops the chaotic rhythm so a normal beat can restart.',
};

/** Score out of 100 for a finished case. */
export function scoreCase(o: { wrongDiagnoses: number; wrongTreatments: number; hints: number; secondsToDiagnosis: number }): number {
  const timePenalty = Math.min(30, Math.max(0, (o.secondsToDiagnosis - 45) / 4));
  return Math.max(0, Math.round(100 - 15 * o.wrongDiagnoses - 10 * o.wrongTreatments - 8 * o.hints - timePenalty));
}
