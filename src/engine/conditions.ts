// The 8 training conditions, their patient cases, the diagnosis list and the hands-on treatments.
// Educational and simplified; not clinically validated.

export type ConditionId = 'normal' | 'mi' | 'vsd' | 'as' | 'mr' | 'af' | 'vf' | 'tamp' | 'chb';
export type DiagnosisId = Exclude<ConditionId, 'normal'>;
/** Hands-on treatments (see src/procedures/defs.ts for their steps). */
export type TreatmentId = 'stent' | 'occluder' | 'tavr' | 'clip' | 'cardioversion' | 'defib' | 'drain' | 'pacemaker' | 'pacemaker2' | 'vsdPatch' | 'avr' | 'mvRepair' | 'watchman' | 'pfa';

export interface Condition {
  name: string;
  short: string;
  rhythm: string;
  info: string;
}

export const CONDITIONS: Record<ConditionId, Condition> = {
  normal: {
    name: 'Normal heart', short: 'Normal', rhythm: 'Sinus rhythm',
    info: 'A healthy heart. Blue blood comes in on the right side and goes to the lungs; red blood comes back on the left side and is pumped to the body.',
  },
  mi: {
    name: 'Heart attack (blocked LAD)', short: 'Heart attack', rhythm: 'Sinus rhythm, ST elevation',
    info: 'The LAD coronary artery is blocked by plaque (yellow lump near the top front). The front wall of the left ventricle turns pale and barely moves. The ECG shows ST elevation.',
  },
  vsd: {
    name: 'Hole in the heart (VSD)', short: 'Hole in the heart', rhythm: 'Sinus rhythm',
    info: 'There is a hole in the septum between the ventricles. With every squeeze, red blood leaks from the left ventricle into the right (purple particles). Listen for a harsh murmur through systole.',
  },
  as: {
    name: 'Narrow aortic valve (stenosis)', short: 'Narrow aortic valve', rhythm: 'Sinus rhythm, LV hypertrophy',
    info: 'The aortic valve is stiff and calcified. It only opens about a third, so blood shoots through it as a fast jet and the left ventricle has to squeeze very hard. Crescendo-decrescendo murmur.',
  },
  mr: {
    name: 'Leaky mitral valve (regurgitation)', short: 'Leaky mitral valve', rhythm: 'Sinus rhythm',
    info: 'The mitral valve flaps do not meet. Each time the left ventricle squeezes, part of the blood jets back into the left atrium instead of going to the body. Blowing murmur through systole.',
  },
  af: {
    name: 'Atrial fibrillation', short: 'Atrial fibrillation', rhythm: 'Atrial fibrillation (irregular)',
    info: 'The upper chambers quiver instead of squeezing. The beat is fast and irregular and the ECG has no P waves. A clot can form in the left atrial appendage (dark lump) and travel to the brain.',
  },
  vf: {
    name: 'Ventricular fibrillation', short: 'Ventricular fibrillation', rhythm: 'Ventricular fibrillation',
    info: 'The ventricles quiver chaotically and pump almost no blood. There is no pulse and the pressure falls within seconds. This needs an immediate unsynchronised shock.',
  },
  tamp: {
    name: 'Cardiac tamponade', short: 'Tamponade', rhythm: 'Sinus tachycardia, low voltage',
    info: 'Fluid has filled the sac around the heart and squeezes it, so the chambers cannot fill. Low blood pressure that drops further when breathing in, fast rate, small ECG complexes that alternate in size.',
  },
  chb: {
    name: 'Complete heart block', short: 'Heart block', rhythm: 'Complete heart block',
    info: 'No signal crosses from the atria to the ventricles. The atria keep beating at their own rate (P waves) while the ventricles beat slowly on their own, out of step (wide QRS at about 35-40 per minute).',
  },
};

export interface Case { story: string; hints: [string, string]; treat: TreatmentId }

export const CASES: Record<DiagnosisId, Case> = {
  mi: { story: '58-year-old man. Crushing chest pain for 40 minutes, sweating and short of breath.',
    hints: ['Look at the colour and movement of the front wall of the left ventricle.', 'Check the ECG: is the line just after each spike raised?'], treat: 'stent' },
  vsd: { story: '19-year-old student with a loud murmur since childhood, now tired and breathless on exercise.',
    hints: ['Turn on X-ray and Blood flow. Is any red blood crossing to the right side?', 'Go inside the left ventricle and look at the septum wall.'], treat: 'occluder' },
  as: { story: '79-year-old woman. Faints when climbing stairs and gets breathless. Harsh murmur.',
    hints: ['Watch the aortic valve: does it open fully?', 'Look at the monitor: is there a big pressure difference across the aortic valve?'], treat: 'tavr' },
  mr: { story: '71-year-old man. Increasingly breathless lying flat, swollen ankles, a blowing murmur at the apex.',
    hints: ['Watch the mitral valve while the ventricle squeezes: do the flaps meet?', 'Turn on Blood flow: is any blood going backwards into the left atrium?'], treat: 'clip' },
  af: { story: '67-year-old man. Fast, irregular pounding in the chest for two days.',
    hints: ['Watch the upper chambers: are they squeezing or just quivering?', 'Is the ECG regular? Are there small P waves before each spike?'], treat: 'cardioversion' },
  vf: { story: 'Patient in the cardiac unit suddenly collapses after surgery. No pulse. The chest is open.',
    hints: ['Is the heart pumping blood at all? Look at the pressure trace.', 'Look at the ECG: are there any clear beats?'], treat: 'defib' },
  tamp: { story: '45-year-old woman, two days after heart surgery. Low blood pressure, fast pulse, swollen neck veins.',
    hints: ['Look around the outside of the heart: is something squeezing it?', 'Watch the pressure trace: does it fall with every breath in? Are the ECG complexes small?'], treat: 'drain' },
  chb: { story: '82-year-old woman. Dizzy spells and a very slow pulse of about 38.',
    hints: ['Compare the P waves and the QRS complexes on the ECG: are they linked?', 'Watch the atria and ventricles: do they beat together?'], treat: 'pacemaker' },
};

export const DIAGNOSES: [DiagnosisId, string][] = [
  ['mi', 'Heart attack'], ['vsd', 'Hole in the heart'], ['as', 'Narrow aortic valve'], ['mr', 'Leaky mitral valve'],
  ['af', 'Atrial fibrillation'], ['vf', 'Ventricular fibrillation'], ['tamp', 'Cardiac tamponade'], ['chb', 'Complete heart block'],
];

export const TREATMENTS: [TreatmentId, string][] = [
  ['stent', 'Coronary stent (catheter)'], ['occluder', 'Septal occluder (catheter)'], ['tavr', 'TAVR valve (catheter)'],
  ['clip', 'Mitral clip (catheter)'], ['cardioversion', 'Synchronised cardioversion'], ['defib', 'Internal defibrillation'],
  ['drain', 'Pericardial drain'], ['pacemaker', 'Leadless pacemaker (catheter)'], ['pacemaker2', 'Two-chamber leadless pacemaker (catheter)'],
  ['pfa', 'Pulsed field ablation (catheter)'], ['watchman', 'Watchman appendage plug (catheter)'],
  ['vsdPatch', 'Patch closure (open-heart surgery)'], ['avr', 'Aortic valve replacement (open-heart surgery)'], ['mvRepair', 'Mitral valve repair (open-heart surgery)'],
];

export const TREATMENT_FOR: Record<TreatmentId, DiagnosisId> = {
  stent: 'mi', occluder: 'vsd', tavr: 'as', clip: 'mr', cardioversion: 'af', defib: 'vf', drain: 'tamp', pacemaker: 'chb',
  vsdPatch: 'vsd', avr: 'as', mvRepair: 'mr', watchman: 'af', pfa: 'af', pacemaker2: 'chb',
};

export const TREATMENT_WHY: Record<TreatmentId, string> = {
  stent: 'Opening the blocked LAD with a balloon and stent restores blood to the front wall, so the muscle recovers and the ST segment falls.',
  occluder: 'A disc on each side of the septum closes the hole, so blood stops leaking from the left to the right ventricle.',
  tavr: 'A new valve expanded inside the old calcified one opens fully, so the left ventricle no longer has to push against a tiny opening.',
  clip: 'Clipping the two mitral flaps together in the middle makes the valve close again, so blood stops jetting back into the left atrium.',
  cardioversion: 'A shock timed to the R wave resets the atria to a regular rhythm. The clot in the appendage must be dealt with first, or the shock can send it to the brain.',
  defib: 'An unsynchronised shock stops the chaotic ventricular rhythm so the heart\u2019s own pacemaker can restart a normal beat.',
  drain: 'Draining the fluid from around the heart lets the chambers fill again, so the blood pressure comes back.',
  pacemaker: 'A pacemaker fixed in the right ventricle beats it at a normal rate when the signal from the atria cannot get through.',
  vsdPatch: 'With the heart stopped on the heart-lung machine, a fabric patch is sewn over the hole from the right side, closing the leak for good; the lining of the heart grows over it.',
  avr: 'With the heart stopped, the calcified cusps are cut out and a new valve is sewn into the ring, so blood leaves the left ventricle freely again.',
  mvRepair: 'With the heart stopped, the floppy flaps are stitched together in the middle and a support ring is sewn around the valve, so the flaps meet again and the leak stops.',
  pacemaker2: 'Two capsules, one in the right atrium and one in the right ventricle, talk to each other: the atrial one senses or paces each atrial beat and the ventricular one follows after a short delay, so the atria and ventricles beat in order again, as they do naturally.',
  pfa: 'Short electrical pulses leave a ring of scar around the opening of each of the four pulmonary veins. The stray signals that start atrial fibrillation come mostly from these veins; the rings stop them reaching the atrium, so the rhythm becomes regular again.',
  watchman: 'The plug seals the left atrial appendage, where most clots in atrial fibrillation form, so the stroke risk falls without lifelong blood thinners. It does not stop the irregular rhythm itself: that still needs rate or rhythm treatment.',
};

/** Score out of 100 for a finished case. */
export function scoreCase(o: { wrongDiagnoses: number; wrongTreatments: number; hints: number; secondsToDiagnosis: number; wrongActions?: number; complications?: number; solved?: boolean }): number {
  const timePenalty = Math.min(30, Math.max(0, (o.secondsToDiagnosis - 45) / 4));
  const base = 100 - 15 * o.wrongDiagnoses - 10 * o.wrongTreatments - 8 * o.hints - timePenalty - 4 * (o.wrongActions ?? 0) - 10 * (o.complications ?? 0);
  return Math.max(0, Math.round(o.solved === false ? Math.min(base, 40) : base));
}
