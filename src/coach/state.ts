// Builds the coach's JSON state payload from the running simulator (read-only).
import { useApp, getHeartState } from '../app/store';
import { engine } from '../engine/engine';
import { session } from '../procedures/session';
import { PROCEDURES } from '../procedures/defs';
import { stepLabel } from '../assessment/version';
import type { CoachState } from './coach';

export function coachState(): CoachState {
  const st = useApp.getState(); const run = session.run; const cs = st.cs; const hs = getHeartState();
  const v = engine.vitals(hs);
  const step = run && !run.done ? run.step : undefined;
  const ti = run && step && run.ctx(step) ? run.tipInfo() : null;
  const tol = step && 'tol' in step && typeof step.tol === 'number' ? step.tol : step && step.kind === 'hold' && step.needs ? step.needs.tol : null;
  return {
    v: 1,
    procedureId: run ? run.id : cs?.treatment ?? null,
    procedureName: run ? PROCEDURES[run.id].name : cs?.treatment ? PROCEDURES[cs.treatment].name : null,
    stepIndex: run && !run.done ? run.i : null,
    stepCount: run ? run.steps.length : null,
    step: step ? { kind: step.kind, text: step.text, label: 'label' in step && typeof step.label === 'string' ? step.label : stepLabel(step), instrument: step.tool ?? null } : null,
    selectedInstrument: run ? run.tool : null,
    vitals: { hr: v.hr, sbp: v.sbp, dbp: v.dbp, spo2: v.spo2, rhythm: engine.rhythm(hs) },
    complicationActive: run?.sx && run.surprise && run.sx.rescued == null ? { name: run.surprise.name, why: run.surprise.why, recognized: run.sx.recognised != null } : null,
    trainingMode: cs ? cs.tm : null,
    caseDone: !!cs && cs.stage === 'done',
    position: ti && ti.offMm != null && tol != null ? { offMm: Math.round(ti.offMm * 10) / 10, tolMm: tol } : null,
    assessment: cs?.assessment ? { overall: cs.assessment.overall, domains: cs.assessment.domains, feedback: cs.assessment.feedback, label: cs.assessment.label } : null,
  };
}
