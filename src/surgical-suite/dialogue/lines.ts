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
    text: 'This is the chest of our simulated patient. We open it layer by layer with the instruments on the tray: the skin, the tissue down to the breastbone, the breastbone, then the pericardium. Then you can lift the heart and examine it.',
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
  { id: 'heart.intro', speaker: 'SURGEON', priority: 'GUIDANCE', cooldown: 600, audioId: 'surgeon_heart_intro',
    text: 'Today we practise a mitral valve repair on our simulated patient. I will guide you step by step. This is an educational sequence, not a clinical one.',
    conditions: (v) => v.stage === 'SKILLS', effects: [{ kind: 'none' }] },
  { id: 'heart.select', speaker: 'SURGEON', priority: 'GUIDANCE', cooldown: 25, audioId: 'surgeon_heart_select',
    text: 'Please select the indicated instrument.',
    conditions: (v) => v.stage === 'SKILLS', effects: [{ kind: 'highlight', target: 'tray' }] },
  { id: 'chest.skin', speaker: 'SURGEON', priority: 'GUIDANCE', cooldown: 600, audioId: 'surgeon_chest_skin',
    text: 'Follow the marked line over the breastbone with the scalpel, from top to bottom, through the skin.',
    conditions: (v) => v.stage === 'ANATOMY_EXAM' || v.stage === 'SKILLS', effects: [{ kind: 'none' }] },
  { id: 'chest.deep', speaker: 'SURGEON', priority: 'GUIDANCE', cooldown: 600, audioId: 'surgeon_chest_deep',
    text: 'Good. Now along the same line again, deeper, down to the breastbone.',
    conditions: (v) => v.stage === 'ANATOMY_EXAM' || v.stage === 'SKILLS', effects: [{ kind: 'none' }] },
  { id: 'chest.spread', speaker: 'SURGEON', priority: 'GUIDANCE', cooldown: 600, audioId: 'surgeon_chest_spread',
    text: 'In theatre we would divide the breastbone with a saw. Here, place the retractor on the mark to open the chest.',
    conditions: (v) => v.stage === 'ANATOMY_EXAM' || v.stage === 'SKILLS', effects: [{ kind: 'none' }] },
  { id: 'chest.peri', speaker: 'SURGEON', priority: 'GUIDANCE', cooldown: 600, audioId: 'surgeon_chest_peri',
    text: 'There is the pericardium, the sac around the heart. Cut it open along the line with the scissors.',
    conditions: (v) => v.stage === 'ANATOMY_EXAM' || v.stage === 'SKILLS', effects: [{ kind: 'none' }] },
  { id: 'chest.done', speaker: 'SURGEON', priority: 'GUIDANCE', cooldown: 600, audioId: 'surgeon_chest_done',
    text: 'The heart is exposed. Lift it out and examine it.',
    conditions: (v) => v.stage === 'ANATOMY_EXAM', effects: [{ kind: 'highlight', target: 'heart' }] },
  { id: 'give.scalpel', speaker: 'SCRUB_NURSE', priority: 'GUIDANCE', cooldown: 4, audioId: 'nurse_give_scalpel',
    text: 'Scalpel.',
    conditions: (v) => v.stage === 'ANATOMY_EXAM' || v.stage === 'SKILLS', effects: [{ kind: 'highlight', target: 'tray' }] },
  { id: 'give.forceps', speaker: 'SCRUB_NURSE', priority: 'GUIDANCE', cooldown: 4, audioId: 'nurse_give_forceps',
    text: 'Forceps.',
    conditions: (v) => v.stage === 'ANATOMY_EXAM' || v.stage === 'SKILLS', effects: [{ kind: 'highlight', target: 'tray' }] },
  { id: 'give.retractor', speaker: 'SCRUB_NURSE', priority: 'GUIDANCE', cooldown: 4, audioId: 'nurse_give_retractor',
    text: 'Retractor.',
    conditions: (v) => v.stage === 'ANATOMY_EXAM' || v.stage === 'SKILLS', effects: [{ kind: 'highlight', target: 'tray' }] },
  { id: 'give.needleHolder', speaker: 'SCRUB_NURSE', priority: 'GUIDANCE', cooldown: 4, audioId: 'nurse_give_needleHolder',
    text: 'Needle holder.',
    conditions: (v) => v.stage === 'ANATOMY_EXAM' || v.stage === 'SKILLS', effects: [{ kind: 'highlight', target: 'tray' }] },
  { id: 'give.ring', speaker: 'SCRUB_NURSE', priority: 'GUIDANCE', cooldown: 4, audioId: 'nurse_give_ring',
    text: 'The annuloplasty ring.',
    conditions: (v) => v.stage === 'ANATOMY_EXAM' || v.stage === 'SKILLS', effects: [{ kind: 'highlight', target: 'tray' }] },
  { id: 'give.scissors', speaker: 'SCRUB_NURSE', priority: 'GUIDANCE', cooldown: 4, audioId: 'nurse_give_scissors',
    text: 'Scissors.',
    conditions: (v) => v.stage === 'ANATOMY_EXAM' || v.stage === 'SKILLS', effects: [{ kind: 'highlight', target: 'tray' }] },
  { id: 'timeout.0', speaker: 'SCRUB_NURSE', priority: 'GUIDANCE', cooldown: 30, audioId: 'nurse_timeout_0',
    text: 'Time out, before the first incision. I am the scrub nurse; our surgeon and anaesthetist are here, and you are the trainee surgeon today.',
    conditions: (v) => v.stage === 'ANATOMY_EXAM' || v.stage === 'SKILLS', effects: [{ kind: 'none' }] },
  { id: 'timeout.1', speaker: 'SURGEON', priority: 'GUIDANCE', cooldown: 30, audioId: 'surgeon_timeout_1',
    text: 'This is our simulated patient. The procedure: opening the chest along the middle of the breastbone, to reach the heart.',
    conditions: (v) => v.stage === 'ANATOMY_EXAM' || v.stage === 'SKILLS', effects: [{ kind: 'none' }] },
  { id: 'timeout.2', speaker: 'ANAESTHETIST', priority: 'GUIDANCE', cooldown: 30, audioId: 'anaes_timeout_2',
    text: 'Antibiotics do not apply in this simulation. No patient-specific concerns, and the monitoring is connected.',
    conditions: (v) => v.stage === 'ANATOMY_EXAM' || v.stage === 'SKILLS', effects: [{ kind: 'highlight', target: 'monitor' }] },
  { id: 'timeout.3', speaker: 'SCRUB_NURSE', priority: 'GUIDANCE', cooldown: 30, audioId: 'nurse_timeout_3',
    text: 'The instruments are sterile and on the tray, and there are no equipment issues.',
    conditions: (v) => v.stage === 'ANATOMY_EXAM' || v.stage === 'SKILLS', effects: [{ kind: 'highlight', target: 'tray' }] },
  { id: 'timeout.4', speaker: 'SURGEON', priority: 'GUIDANCE', cooldown: 30, audioId: 'surgeon_timeout_4',
    text: 'Critical steps today: opening the chest, then the heart. Essential imaging does not apply in this simulation.',
    conditions: (v) => v.stage === 'ANATOMY_EXAM' || v.stage === 'SKILLS', effects: [{ kind: 'none' }] },
  { id: 'timeout.done', speaker: 'SURGEON', priority: 'GUIDANCE', cooldown: 30, audioId: 'surgeon_timeout_done',
    text: 'Thank you, everyone. Time out complete. We can begin.',
    conditions: (v) => v.stage === 'ANATOMY_EXAM' || v.stage === 'SKILLS', effects: [{ kind: 'none' }] },
  { id: 'heart.identify', speaker: 'SURGEON', priority: 'GUIDANCE', cooldown: 600, audioId: 'surgeon_heart_identify',
    text: 'Look at the opened heart. Find the mitral valve, between the left atrium and the left ventricle, and point at it.',
    conditions: (v) => v.stage === 'SKILLS', effects: [{ kind: 'highlight', target: 'heart' }] },
  { id: 'heart.stitch', speaker: 'SURGEON', priority: 'GUIDANCE', cooldown: 600, audioId: 'surgeon_heart_stitch',
    text: 'Each stitch goes in at a blue mark and comes out at its white mark. Take your time.',
    conditions: (v) => v.stage === 'SKILLS', effects: [{ kind: 'none' }] },
  { id: 'heart.test', speaker: 'SURGEON', priority: 'GUIDANCE', cooldown: 600, audioId: 'surgeon_heart_test',
    text: 'Now we test the repair with saline.',
    conditions: (v) => v.stage === 'SKILLS', effects: [{ kind: 'none' }] },
  { id: 'heart.demo', speaker: 'SURGEON', priority: 'GUIDANCE', cooldown: 20, audioId: 'surgeon_heart_demo',
    text: 'Your previous interaction was not completed correctly. Let me demonstrate the intended training interaction.',
    conditions: (v) => v.stage === 'SKILLS', effects: [{ kind: 'none' }] },
  { id: 'comp.af', speaker: 'ANAESTHETIST', priority: 'GUIDANCE', cooldown: 600, audioId: 'anaes_comp_af',
    text: 'The rhythm has changed: the monitor shows atrial fibrillation. This is a simulated complication. Please look at the monitor.',
    conditions: (v) => v.stage === 'SKILLS', effects: [{ kind: 'highlight', target: 'monitor' }] },
  { id: 'comp.af.ack', speaker: 'ANAESTHETIST', priority: 'GUIDANCE', cooldown: 600, audioId: 'anaes_comp_af_ack',
    text: 'Thank you. I am treating it; the rate is coming down. You can carry on.',
    conditions: (v) => v.stage === 'SKILLS', effects: [{ kind: 'none' }] },
  { id: 'comp.af.missed', speaker: 'ANAESTHETIST', priority: 'GUIDANCE', cooldown: 600, audioId: 'anaes_comp_af_missed',
    text: 'Remember to keep an eye on the monitor during the operation.',
    conditions: (v) => v.stage === 'SKILLS', effects: [{ kind: 'highlight', target: 'monitor' }] },
  { id: 'comp.af.end', speaker: 'ANAESTHETIST', priority: 'GUIDANCE', cooldown: 600, audioId: 'anaes_comp_af_end',
    text: 'Back in sinus rhythm on the monitor.',
    conditions: (v) => v.stage === 'SKILLS', effects: [{ kind: 'none' }] },
  { id: 'heart.done', speaker: 'SURGEON', priority: 'GUIDANCE', cooldown: 600, audioId: 'surgeon_heart_done',
    text: 'Good. The ring is seated, the saline test shows the flaps meeting, and that is the end of this practice repair. Your training session is complete. Let us review the results.',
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
