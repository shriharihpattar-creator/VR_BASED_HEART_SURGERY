// The Suite's experience flow as an explicit finite state machine: a transition table plus guards.
// Pure functions only (no React, no store), so every rule is unit-tested.
import type { ScenarioKind, Stage } from '../types';

/** What the guards look at. Kept small and serialisable. */
export interface FlowContext {
  scenarioKind: ScenarioKind | null;
  /** scenario kinds that have task data in this build (Phase 1: the anatomy examination only) */
  availableKinds: readonly ScenarioKind[];
  prepComplete: boolean;
  /** preparation path before the scenario (undefined in the procedure path, which has its own guards) */
  capMask?: boolean;
  handRub?: boolean;
  readinessPassed: boolean;
  timeOutDone: boolean;
  signOutDone: boolean;
}

export type Guard = (c: FlowContext) => string | null; // null = allowed, otherwise the reason it is blocked

const ok: Guard = () => null;
const hasScenario: Guard = (c) => (c.scenarioKind ? null : 'Choose a scenario first.');
const kindAvailable: Guard = (c) => (c.scenarioKind && c.availableKinds.includes(c.scenarioKind) ? null : 'This scenario is not available in this build.');
const isExam: Guard = (c) => (c.scenarioKind === 'exam' ? null : 'The examination path is only for the anatomy examination.');
const isProcedure: Guard = (c) => (c.scenarioKind && c.scenarioKind !== 'exam' ? null : 'Preparation is for procedure scenarios.');
const all = (...gs: Guard[]): Guard => (c) => { for (const g of gs) { const r = g(c); if (r) return r; } return null; };

/** Allowed transitions. ABORTED is added for every active stage below. */
export const TRANSITIONS: Partial<Record<Stage, Partial<Record<Stage, Guard>>>> = {
  ENTRY: { TEAM_BRIEFING: ok },
  // preparation before the scenario (cap and mask → hand rub → gown and gloves); it can be skipped (logged)
  TEAM_BRIEFING: { SCENARIO_SELECT: ok, PREP_CAP_MASK: ok },
  SCENARIO_SELECT: {
    ANATOMY_EXAM: all(hasScenario, kindAvailable, isExam),
    PREP_CAP_MASK: all(hasScenario, kindAvailable, isProcedure),
    SKILLS: all(hasScenario, kindAvailable, isExam),
  },
  PREP_CAP_MASK: { SCRUB: (c) => (c.capMask === false ? 'Put on the cap and the mask first.' : null) },
  SCRUB: { GOWN_GLOVE: (c) => (c.handRub === false ? 'Clean your hands with the alcohol rub first.' : null) },
  GOWN_GLOVE: { READINESS_AND_SIGN_IN: (c) => (c.prepComplete ? null : 'Finish cap, mask, scrub, gown and gloves first.'), SCENARIO_SELECT: (c) => (c.prepComplete ? null : 'Put on the gown and the gloves first.') },
  READINESS_AND_SIGN_IN: { TIME_OUT: (c) => (c.readinessPassed ? null : 'Every readiness check must pass.') },
  TIME_OUT: { PROCEDURE: (c) => (c.timeOutDone ? null : 'Complete the Time Out with the team first.') },
  PROCEDURE: { ANATOMY_EXAM: ok, COMPLETE: ok },
  SKILLS: { COMPLETE: ok },
  ANATOMY_EXAM: { PROCEDURE: (c) => (c.scenarioKind !== 'exam' ? null : 'There is no procedure in the anatomy examination.'), COMPLETE: ok, SKILLS: all(hasScenario, isExam) },
  COMPLETE: { SIGN_OUT: (c) => (c.scenarioKind !== 'exam' ? null : 'Sign Out is for procedures.'), REPORT: (c) => (c.scenarioKind === 'exam' ? null : 'Do the Sign Out first.') },
  ABORTED: { REPORT: ok },
  SIGN_OUT: { REPORT: (c) => (c.signOutDone ? null : 'Complete the Sign Out first.') },
  REPORT: { REPLAY: ok, ENTRY: ok },
  REPLAY: { REPORT: ok },
};

/** Stages from which the learner can abort (the session then ends with a partial report). */
export const ACTIVE: readonly Stage[] = ['TEAM_BRIEFING', 'SCENARIO_SELECT', 'PREP_CAP_MASK', 'SCRUB', 'GOWN_GLOVE', 'READINESS_AND_SIGN_IN', 'TIME_OUT', 'PROCEDURE', 'ANATOMY_EXAM', 'SKILLS'];

export type TransitionResult = { ok: true; to: Stage } | { ok: false; reason: string };

export function canTransition(from: Stage, to: Stage, c: FlowContext): TransitionResult {
  if (to === 'ABORTED') return ACTIVE.includes(from) ? { ok: true, to } : { ok: false, reason: `Nothing to abort at ${from}.` };
  const g = TRANSITIONS[from]?.[to];
  if (!g) return { ok: false, reason: `${from} → ${to} is not a transition.` };
  const r = g(c);
  return r ? { ok: false, reason: r } : { ok: true, to };
}

/** Where "next" goes from a stage for the given context: the first allowed transition in table order (never ABORTED). */
export function nextStage(from: Stage, c: FlowContext): Stage | null {
  for (const to of Object.keys(TRANSITIONS[from] ?? {}) as Stage[]) if (canTransition(from, to, c).ok) return to;
  return null;
}
