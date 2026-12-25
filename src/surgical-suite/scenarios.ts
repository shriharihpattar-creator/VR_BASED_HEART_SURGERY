// Scenario data. Phase 1 ships the Anatomy Examination only; procedure scenarios (PCI, TEER, SAVR) arrive with
// their task graphs in Phase 7 and are not offered before then.
import type { Scenario, ScenarioKind } from './types';

export const EXAM: Scenario = {
  id: 'exam-heart',
  version: 1,
  kind: 'exam',
  title: 'Anatomy examination: the heart',
  summary: 'A heart model on a sterile examination tray, clearly an educational model. Pick it up, turn it, and name its chambers and great vessels while the monitor shows the simulated patient.',
  patient: { label: 'Simulated patient “A. Demo”', age: 58, sex: 'M', note: 'Fictional. Stable sinus rhythm.' },
  physio: { cond: 'normal', hr: 72 },
  setting: 'Anatomy Examination Mode (educational heart model on a sterile tray in the cardiac theatre)',
  sources: [
    // the anatomical model this scenario is built on (not a clinical reference)
    { title: 'Z-Anatomy 3D atlas (heart model, adapted)', publisher: 'Z-Anatomy, Gauthier Kervyn (CC BY-SA 4.0)', url: 'https://github.com/LluisV/Z-Anatomy' },
  ],
  medicalReviewStatus: 'unreviewed',
};

export const SCENARIOS: Scenario[] = [EXAM];
/** Scenario kinds with task data in this build. */
export const AVAILABLE_KINDS: readonly ScenarioKind[] = ['exam'];
