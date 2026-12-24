// Surprise complications: events that can happen during a procedure even when every step is done right.
// The monitor changes first; the student must recognise what is happening (a timed question), then rescue
// the patient with real instruments. Simplified for teaching, not a clinical protocol.
import type { TreatmentId } from '../engine/conditions';
import { RECOVERY, type Option, type Step } from './defs';

export type SurpriseKind = 'vf' | 'block' | 'tamp';

export interface Surprise {
  proc: TreatmentId;
  kind: SurpriseKind;
  /** Fires right after the step with this button label is completed. */
  after: string;
  /** Short name, shown once it has been recognised (and in the drill list). */
  name: string;
  /** Why this can happen here (shown after it is recognised, and in the debrief). */
  why: string;
  /** Open chest: a shock is given with internal paddles. */
  open?: boolean;
}

/** Seconds to recognise the event, and to finish the rescue, before it counts as a complication. */
export const RECOGNISE_S = 20, RESCUE_S = 90;

export const SURPRISES: Surprise[] = [
  { proc: 'stent', kind: 'vf', after: 'Inflate', name: 'Ventricular fibrillation as the artery opens',
    why: 'Blood rushing back into heart muscle that was starved of it can set off ventricular fibrillation (a reperfusion arrhythmia).' },
  { proc: 'tavr', kind: 'block', after: 'Expand valve', name: 'Complete heart block after the valve opens',
    why: 'The conduction path runs just below the aortic valve. Even at the right depth, the new frame can press on it.' },
  { proc: 'occluder', kind: 'block', after: 'Open right disc', name: 'Complete heart block after closing the hole',
    why: 'The conduction bundle runs along the edge of the hole in the septum; the discs can press on it.' },
  { proc: 'clip', kind: 'tamp', after: 'Puncture septum', name: 'Tamponade after the septal puncture',
    why: 'The transseptal needle can nick the wall of the atrium: blood slowly fills the sac around the heart.' },
  { proc: 'watchman', kind: 'tamp', after: 'Puncture septum', name: 'Tamponade after the septal puncture',
    why: 'The transseptal needle can nick the wall of the atrium: blood slowly fills the sac around the heart.' },
  { proc: 'pfa', kind: 'tamp', after: 'Puncture septum', name: 'Tamponade after the septal puncture',
    why: 'The transseptal needle can nick the wall of the atrium: blood slowly fills the sac around the heart.' },
  { proc: 'pacemaker', kind: 'tamp', after: 'Twist to fix', name: 'Tamponade: the capsule went through the wall',
    why: 'The right-ventricular wall is thin; the fixation tines can go through it and blood leaks into the sac.' },
  { proc: 'pacemaker2', kind: 'tamp', after: 'Twist to fix', name: 'Tamponade: the capsule went through the wall',
    why: 'The right-ventricular wall is thin; the fixation tines can go through it and blood leaks into the sac.' },
  { proc: 'avr', kind: 'block', after: 'Come off bypass', open: true, name: 'Complete heart block after valve replacement',
    why: 'Swelling and stitches around the new valve ring can press on the conduction path just below it.' },
  { proc: 'mvRepair', kind: 'vf', after: 'Come off bypass', open: true, name: 'Ventricular fibrillation coming off bypass',
    why: 'A heart that has just been stopped, cooled and restarted is irritable: it can fall into ventricular fibrillation.' },
  { proc: 'vsdPatch', kind: 'vf', after: 'Come off bypass', open: true, name: 'Ventricular fibrillation coming off bypass',
    why: 'A heart that has just been stopped, cooled and restarted is irritable: it can fall into ventricular fibrillation.' },
];

export const SURPRISE_FOR: Partial<Record<TreatmentId, Surprise>> = Object.fromEntries(SURPRISES.map((s) => [s.proc, s]));

/** What each problem looks like on the monitor, and what is actually there in this event. */
const LOOKS: Record<SurpriseKind | 'calm', string> = {
  vf: 'Ventricular fibrillation is a fast, chaotic wavy ECG with no QRS complexes and no blood pressure.',
  block: 'Complete heart block shows regular P waves, but a slow QRS (about 40 a minute) that ignores them.',
  tamp: 'Tamponade shows a falling blood pressure, a rising heart rate and a smaller ECG as blood fills the sac around the heart.',
  calm: 'The monitor has clearly changed: carrying on would leave the patient in danger.',
};
const HERE: Record<SurpriseKind, string> = {
  vf: 'Here the ECG has no QRS complexes at all and the blood pressure has gone.',
  block: 'Here the QRS is slow and regular, and the P waves do not lead to it.',
  tamp: 'Here the pressure keeps falling while the heart rate climbs.',
};
export const LATE: Record<SurpriseKind, string> = {
  vf: 'every minute without a shock lowers the chance of survival.',
  block: 'the very slow heart rate starved the brain of blood and the patient fainted.',
  tamp: 'the pressure fell further as the sac filled with blood.',
};

/** The timed question that opens every surprise. */
export function recogniseStep(sx: Surprise): Step {
  const opt = (id: SurpriseKind | 'calm', label: string): Option =>
    ({ id: 'sx-' + id, label, ok: id === sx.kind, why: id === sx.kind ? `${LOOKS[sx.kind]} ${sx.why}` : `${LOOKS[id]} ${HERE[sx.kind]}` });
  return {
    kind: 'choice', urgent: true,
    question: 'Alarm! The monitor has changed. What is happening?',
    text: 'Emergency: the patient\u2019s monitor has suddenly changed. Look at the ECG, the blood pressure and the heart rate.',
    done: 'Recognised.',
    options: [
      opt('vf', 'Ventricular fibrillation: no pulse'),
      opt('block', 'Complete heart block: very slow pulse'),
      opt('tamp', 'Tamponade: blood filling the sac around the heart'),
      opt('calm', 'Nothing serious: carry on'),
    ],
  };
}

/** The hands-on rescue for each event; its last step ends the emergency. */
export function rescueSteps(sx: Surprise): Step[] {
  const end = (steps: Step[]) => steps.map((s, i) => ({ ...s, urgent: true, endsSurprise: i === steps.length - 1 }));
  if (sx.kind === 'vf' && sx.open) {
    return end(RECOVERY.vfOpen.map((s, i) => i === 0 ? { ...s, text: 'Ventricular fibrillation: the heart is quivering, not pumping. Take the internal paddles and place one on the right ventricle.' } : s));
  }
  if (sx.kind === 'vf') {
    return end([
      { tool: 'pads', kind: 'hold', seconds: 1.2, gauge: 'charge', label: 'Charge 200 J', text: 'Ventricular fibrillation: no pulse. Take the defibrillator pads and charge for an unsynchronised 200 J shock.', done: 'Charged.' },
      { tool: 'pads', kind: 'press', label: 'Shock (unsynchronised)', text: 'Stand clear and shock.', done: 'Defibrillated: a normal rhythm is back.' },
    ]);
  }
  if (sx.kind === 'block') {
    return end([{ tool: 'pacingWire', kind: 'target', target: 'rvPacing', text: 'Complete heart block. Take a temporary pacing wire and touch the right-ventricular septum to pace the heart at a normal rate.', done: 'Temporary pacing on: the ventricles beat at a normal rate again.' }]);
  }
  return end(RECOVERY.tamponade.map((s, i) => i === 0 ? { ...s, text: 'Tamponade: blood is filling the sac around the heart and squeezing it. Take the pericardial needle and choose the entry below the breastbone.' } : s));
}
