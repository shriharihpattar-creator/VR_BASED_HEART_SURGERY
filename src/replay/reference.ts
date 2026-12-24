// The scripted reference: a fixed-step, rule-following run of a procedure (right tool, steer to each mark, hold
// for the required time, pick the correct answers). It shows one way to complete the steps in this simulator.
// It is NOT an expert's performance and NOT a clinical benchmark.
import { ProcedureRun } from '../procedures/runtime';
import { SURPRISE_FOR } from '../procedures/surprises';
import type { ProcGeometry } from '../procedures/geometry';
import type { TreatmentId } from '../engine/conditions';
import { AssessmentRecorder } from '../assessment/recorder';
import type { AttemptMetrics } from '../assessment/types';
import { ActionLogger } from './drive';
import type { ActionLog } from './types';

export const REFERENCE_LABEL = 'Scripted reference performance — not an expert clinical benchmark.';
/** The reference advances in fixed 20 ms frames (exact in whole milliseconds). */
export const REFERENCE_FRAME_MS = 20;

export interface Reference { log: ActionLog; metrics: AttemptMetrics; label: string }

export function scriptedReference(id: TreatmentId, geo: ProcGeometry, opts: { surprise?: boolean; fluid?: number; seed?: number | null } = {}, maxIter = 60000): Reference {
  const sp = opts.surprise ? SURPRISE_FOR[id] : undefined;
  const fluid = opts.fluid ?? (id === 'drain' ? 1 : 0);
  const run = new ProcedureRun(id, geo, () => {}, { fluid, surprise: sp });
  const L = new ActionLogger(run, { seed: opts.seed ?? null, surprise: sp?.kind ?? null, fluid, source: 'scripted-reference' });
  const rec = new AssessmentRecorder(run);
  const dt = REFERENCE_FRAME_MS / 1000;
  const frame = (dir = 0, slow = false) => { L.frame(dt, dir, slow, dir ? dt : 0, 0); rec.sample(run); };
  let n = 0;
  while (!run.done && n++ < maxIter) {
    const s = run.step!;
    if (s.tool && run.tool !== s.tool) L.act({ a: 'pick', target: s.tool });
    if (s.kind === 'target') { L.act({ a: 'click', target: s.target }); continue; }
    if (s.kind === 'choice') { L.act({ a: 'choose', target: s.options.find((o) => o.ok)!.id }); continue; }
    if (s.kind === 'points') { const next = s.pts.find((p) => !run.d.open.marks[p]); if (next) L.act({ a: 'click', target: next }); continue; }
    if (s.kind === 'rotate') { const a = run.d.clip.angle; if (Math.abs(a) > s.tol * 0.5) L.act({ a: 'rotate', v: -Math.sign(a) * Math.min(4, Math.abs(a)) }); else L.act({ a: 'press' }); continue; }
    if (s.kind === 'reach') { frame(1); continue; }
    const ti = run.ctx(s) ? run.tipInfo() : null;
    if (ti && ti.offMm != null && Math.abs(ti.offMm) > 0.8) { frame(-Math.sign(ti.offMm), Math.abs(ti.offMm) < 4); continue; }
    if (s.kind === 'place') { frame(); continue; }
    if (s.kind === 'press') { L.act({ a: 'press' }); continue; }
    if (s.kind !== 'hold') continue;
    if (!run.holding) L.act({ a: 'holdStart' });
    for (let k = 0; k < Math.ceil((s.seconds + 0.05) / dt) && run.step === s; k++) frame();
    if (run.step === s) L.act({ a: 'holdEnd' });
  }
  return { log: L.log(), metrics: rec.finish(run), label: REFERENCE_LABEL };
}
