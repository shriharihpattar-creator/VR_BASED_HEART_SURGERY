// Replays an action log on a fresh run and checks the outcome against the events the log recorded.
import { ProcedureRun } from '../procedures/runtime';
import { SURPRISES } from '../procedures/surprises';
import type { ProcGeometry } from '../procedures/geometry';
import { PROCEDURES } from '../procedures/defs';
import type { TreatmentId } from '../engine/conditions';
import { procedureVersion } from '../assessment/version';
import { AssessmentRecorder } from '../assessment/recorder';
import type { AttemptMetrics } from '../assessment/types';
import { apply } from './drive';
import { REPLAY_FORMAT, REPLAY_VERSION, type ActionLog } from './types';

export type ReplayResult =
  | { ok: true; run: ProcedureRun; metrics: AttemptMetrics; missing: string[]; extra: string[]; identical: boolean }
  | { ok: false; error: 'bad-format' | 'unsupported-version' | 'unknown-procedure' | 'version-mismatch'; detail: string };

/** Checks a parsed JSON value is an action log this build can replay. */
export function checkLog(x: unknown): { ok: true; log: ActionLog } | { ok: false; error: 'bad-format' | 'unsupported-version' | 'unknown-procedure' | 'version-mismatch'; detail: string } {
  const l = x as Partial<ActionLog> | null;
  if (!l || typeof l !== 'object' || l.format !== REPLAY_FORMAT || !Array.isArray(l.actions) || !Array.isArray(l.events)) return { ok: false, error: 'bad-format', detail: 'Not a CARDIOVERSE replay log.' };
  if (l.version !== REPLAY_VERSION) return { ok: false, error: 'unsupported-version', detail: `Log format ${l.version}, this build reads ${REPLAY_VERSION}.` };
  if (!l.procedure || !(l.procedure in PROCEDURES)) return { ok: false, error: 'unknown-procedure', detail: `Unknown procedure "${l.procedure}".` };
  const v = procedureVersion(l.procedure as TreatmentId);
  if (l.procedureVersion !== v) return { ok: false, error: 'version-mismatch', detail: `Recorded on step list ${l.procedureVersion}; this build has ${v}. The steps changed, so the replay would not match.` };
  return { ok: true, log: l as ActionLog };
}

export function replay(x: unknown, geo: ProcGeometry): ReplayResult {
  const c = checkLog(x); if (!c.ok) return c;
  const log = c.log;
  const surprise = log.surprise ? SURPRISES.find((s) => s.proc === log.procedure && s.kind === log.surprise) : undefined;
  const run = new ProcedureRun(log.procedure as TreatmentId, geo, () => {}, { fluid: log.fluid, surprise });
  const rec = new AssessmentRecorder(run);
  for (const a of log.actions) {
    if (a.a === 'frames') for (const f of a.f) { apply(run, { a: 'frames', f: [f] }); rec.sample(run); }
    else { apply(run, a); rec.sample(run); }
  }
  const metrics = rec.finish(run);
  // compare outcomes as multisets of "kind: text" (missing = logged but not reproduced)
  const key = (k: string, t: string) => `${k}: ${t}`;
  const want = log.events.map(([, k, t]) => key(k, t)); const got = run.log.map((l) => key(l.kind, l.text));
  const pool = [...got]; const missing: string[] = [];
  for (const w of want) { const i = pool.indexOf(w); if (i < 0) missing.push(w); else pool.splice(i, 1); }
  const identical = missing.length === 0 && pool.length === 0 && log.events.every(([t, k, x], i) => run.log[i] && Math.abs(run.log[i].t - t) < 0.0015 && run.log[i].kind === k && run.log[i].text === x);
  return { ok: true, run, metrics, missing, extra: pool, identical };
}
