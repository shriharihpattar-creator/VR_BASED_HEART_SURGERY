// Scenario data. Phase 1 ships the Anatomy Examination only; procedure scenarios (PCI, TEER, SAVR) arrive with
// their task graphs in Phase 7 and are not offered before then.
import type { Scenario, ScenarioKind } from './types';

export const EXAM: Scenario = {
  id: 'exam-heart',
  version: 1,
  kind: 'exam',
  title: 'The heart in the simulated patient',
  summary: 'A fictional patient on the operating table with the chest open (educational anatomy model). Examine the heart in place or lifted out, name its chambers and great vessels, practise with the instruments, or do the guided mitral valve repair practice.',
  patient: { label: 'Simulated patient “A. Demo”', age: 58, sex: 'M', note: 'Fictional. Stable sinus rhythm.' },
  physio: { cond: 'normal', hr: 72 },
  setting: 'Cardiac theatre: simulated patient on the operating table (educational anatomy model, Z-Anatomy)',
  sources: [
    // the anatomical model this scenario is built on (not a clinical reference)
    { title: 'Z-Anatomy 3D atlas (heart model, adapted)', publisher: 'Z-Anatomy, Gauthier Kervyn (CC BY-SA 4.0)', url: 'https://github.com/LluisV/Z-Anatomy' },
  ],
  medicalReviewStatus: 'unreviewed',
};

export const SCENARIOS: Scenario[] = [EXAM];
/** Scenario kinds with task data in this build. */
export const AVAILABLE_KINDS: readonly ScenarioKind[] = ['exam'];
