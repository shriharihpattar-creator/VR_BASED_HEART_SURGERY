// Dialogue lines are data. Conditions are pure predicates over a small view of the session; effects come from a
// whitelist. Text may use {hr}, {sbp}, {dbp}, {spo2} placeholders, filled from the live physiology snapshot.
import type { Numerics, Speaker, Stage } from '../types';

export type Priority = 'AMBIENT' | 'GUIDANCE' | 'CORRECTION' | 'SAFETY';
export const RANK: Record<Priority, number> = { AMBIENT: 0, GUIDANCE: 1, CORRECTION: 2, SAFETY: 3 };

export type Effect = { kind: 'highlight'; target: 'tray' | 'monitor' | 'heart' } | { kind: 'none' };

export interface LineView { stage: Stage; vitals: Numerics | null; heldOnce: boolean; lookedAtMonitor: boolean }

export interface Line {
  id: string;
  speaker: Speaker;
  text: string;
  /** pre-generated audio id (tier 1); none are generated in this build */
  audioId: string;
  priority: Priority;
  /** seconds before the same line may play again */
  cooldown: number;
  conditions: (v: LineView) => boolean;
  effects: Effect[];
}

export const SPEAKER_NAME: Record<Speaker, string> = { SURGEON: 'Surgeon', SCRUB_NURSE: 'Scrub nurse', ANAESTHETIST: 'Anaesthetist' };

export const LINES: Line[] = [
  { id: 'brief.welcome', speaker: 'SURGEON', priority: 'GUIDANCE', cooldown: 600, audioId: 'surgeon_brief_welcome',
    text: "Welcome to the cardiac operating theatre. Today you're joining a supervised training simulation.",
    conditions: (v) => v.stage === 'TEAM_BRIEFING', effects: [{ kind: 'none' }] },
  { id: 'brief.monitor', speaker: 'ANAESTHETIST', priority: 'GUIDANCE', cooldown: 600, audioId: 'anaes_brief_monitor',
    text: 'Before we start, check the monitor with me: rhythm, pressure and saturation.',
    conditions: (v) => v.stage === 'TEAM_BRIEFING' || v.stage === 'SCENARIO_SELECT', effects: [{ kind: 'highlight', target: 'monitor' }] },
  { id: 'prep.welcome', speaker: 'SCRUB_NURSE', priority: 'GUIDANCE', cooldown: 600, audioId: 'nurse_prep_welcome',
    text: 'Before we go to the table, let us get you ready. The trolley is beside you: cap first, then the mask.',
    conditions: (v) => v.stage === 'PREP_CAP_MASK', effects: [{ kind: 'none' }] },
  { id: 'prep.rub', speaker: 'SCRUB_NURSE', priority: 'GUIDANCE', cooldown: 600, audioId: 'nurse_prep_rub',
    text: 'Good. Now clean your hands with the alcohol hand rub.',
    conditions: (v) => v.stage === 'SCRUB', effects: [{ kind: 'none' }] },
  { id: 'prep.gown', speaker: 'SCRUB_NURSE', priority: 'GUIDANCE', cooldown: 600, audioId: 'nurse_prep_gown',
    text: 'Now the sterile gown, and then the sterile gloves.',
    conditions: (v) => v.stage === 'GOWN_GLOVE', effects: [{ kind: 'none' }] },
  { id: 'prep.order', speaker: 'SCRUB_NURSE', priority: 'GUIDANCE', cooldown: 8, audioId: 'nurse_prep_order',
    text: 'Not yet. Follow the order on the checklist.',
    conditions: (v) => v.stage === 'PREP_CAP_MASK' || v.stage === 'SCRUB' || v.stage === 'GOWN_GLOVE', effects: [{ kind: 'none' }] },
  { id: 'prep.done', speaker: 'SURGEON', priority: 'GUIDANCE', cooldown: 600, audioId: 'surgeon_prep_done',
    text: "Your preparation is complete. Let us review today's training scenario.",
    conditions: (v) => v.stage === 'SCENARIO_SELECT', effects: [{ kind: 'none' }] },
  { id: 'exam.intro', speaker: 'SURGEON', priority: 'GUIDANCE', cooldown: 600, audioId: 'surgeon_exam_intro',
    text: 'This is the chest of our simulated patient. Open it layer by layer: skin, muscles, the rib cage, then the lungs and the pericardium. Then you can lift the heart and examine it.',
    conditions: (v) => v.stage === 'ANATOMY_EXAM', effects: [{ kind: 'highlight', target: 'tray' }] },
  { id: 'exam.hint.grab', speaker: 'SCRUB_NURSE', priority: 'GUIDANCE', cooldown: 45, audioId: 'nurse_exam_hint_grab',
    text: 'The heart is exposed in the open chest. Take hold of it to lift it out and examine it.',
    conditions: (v) => v.stage === 'ANATOMY_EXAM' && !v.heldOnce, effects: [{ kind: 'highlight', target: 'heart' }] },
  { id: 'exam.vitals', speaker: 'ANAESTHETIST', priority: 'GUIDANCE', cooldown: 120, audioId: 'anaes_exam_vitals',
    text: 'Heart rate is {hr}, pressure {sbp} over {dbp}, saturation {spo2} percent. All steady on the monitor.',
    conditions: (v) => v.vitals != null && v.vitals.hr != null && v.vitals.sbp != null && v.vitals.spo2 != null, effects: [{ kind: 'highlight', target: 'monitor' }] },
  { id: 'skills.intro', speaker: 'SCRUB_NURSE', priority: 'GUIDANCE', cooldown: 600, audioId: 'nurse_skills_intro',
    text: 'Your instruments are on the tray: scalpel, forceps, needle holder and scissors. We practise on the synthetic pad. Start with the scalpel.',
    conditions: (v) => v.stage === 'SKILLS', effects: [{ kind: 'highlight', target: 'tray' }] },
  { id: 'skills.done', speaker: 'SURGEON', priority: 'GUIDANCE', cooldown: 600, audioId: 'surgeon_skills_done',
    text: 'Neat work: one incision, three stitches, and the ends cut. Finish when you are ready.',
    conditions: (v) => v.stage === 'SKILLS', effects: [{ kind: 'none' }] },
  { id: 'heart.done', speaker: 'SURGEON', priority: 'GUIDANCE', cooldown: 600, audioId: 'surgeon_heart_done',
    text: 'Good. The ring is seated on three stitches around the mitral valve. That is the end of this practice repair.',
    conditions: (v) => v.stage === 'SKILLS', effects: [{ kind: 'none' }] },
  { id: 'exam.done', speaker: 'SURGEON', priority: 'GUIDANCE', cooldown: 600, audioId: 'surgeon_exam_done',
    text: "Well done. Let's go through your report together.",
    conditions: (v) => v.stage === 'COMPLETE', effects: [{ kind: 'none' }] },
];

export const lineById = (id: string) => LINES.find((l) => l.id === id) ?? null;

/** Fill {hr} etc. from real values; returns null if a needed value is missing (the line is then not spoken). */
export function renderText(text: string, v: Numerics | null): string | null {
  let missing = false;
  const out = text.replace(/\{(hr|sbp|dbp|spo2)\}/g, (_, k: 'hr' | 'sbp' | 'dbp' | 'spo2') => {
    const x = v?.[k]; if (x == null) { missing = true; return ''; } return String(x);
  });
  return missing ? null : out;
}
