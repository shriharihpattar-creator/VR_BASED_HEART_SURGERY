// Drives a procedure run and logs every input, so the same log can drive a fresh run later.
// The live app, the scripted reference and the replayer all go through apply() and applyFrame(), so the
// three can never disagree about what an action does.
import type { ProcedureRun } from '../procedures/runtime';
import { stepId, procedureVersion } from '../assessment/version';
import { REPLAY_FORMAT, REPLAY_VERSION, type Action, type ActionLog, type Frame, type LoggedAction } from './types';
import type { SurpriseKind } from '../procedures/surprises';

/** Apply one discrete action to a run. */
export function apply(run: ProcedureRun, x: Action) {
  switch (x.a) {
    case 'pick': run.pickTool(x.target); break;
    case 'putBack': run.putBack(); break;
    case 'click': run.clickTarget(x.target); break;
    case 'surface': run.clickSurface(x.v); break;
    case 'holdStart': run.holdStart(); break;
    case 'holdEnd': run.holdEnd(); break;
    case 'press': run.press(); break;
    case 'choose': run.choose(x.target); break;
    case 'rotate': run.rotate(x.v); break;
    case 'nudge': run.move(x.v, x.md / 1e5, false); break;
    case 'hint': run.hint(); if (x.free) run.hints--; break;
    case 'frames': for (const f of x.f) applyFrame(run, f); break;
  }
}

/** One simulation frame: move, rotate, then advance time. */
export function applyFrame(run: ProcedureRun, f: Frame) {
  const dt = f[0] / 1000;
  if (f.length === 5) {
    if (f[1]) run.move(f[1], f[3] / 1e5, f[2] === 1);
    if (f[4]) run.rotate(f[4] / 100);
  }
  run.update(dt);
}

/** Frames are kept in one growing number buffer while a case runs (no array per frame); log() builds the JSON. */
const FW = 6; // full flag, ms, dir, slow, move (1/100 ms), rotation (1/100 degree)

type Entry = LoggedAction | { a: 'frames'; t: number; step: number; stepId: string; from: number; to: number };

export class ActionLogger {
  private entries: Entry[] = [];
  private open: { a: 'frames'; t: number; step: number; stepId: string; from: number; to: number } | null = null;
  private buf = new Float64Array(FW * 4096); private n = 0;
  private carry = 0;
  constructor(private run: ProcedureRun, private meta: { seed: number | null; surprise: SurpriseKind | null; fluid: number; source: ActionLog['source'] }) {}

  private stamp(): { t: number; step: number; stepId: string } {
    const r = this.run; const s = r.steps[r.i];
    return { t: Math.round(r.t * 1000) / 1000, step: r.i, stepId: s ? stepId(s) : 'end' };
  }

  /** Log and apply a discrete action. */
  act(x: Exclude<Action, { a: 'frames' }>) {
    this.open = null;
    this.entries.push({ ...x, ...this.stamp() } as LoggedAction);
    apply(this.run, x);
  }

  /**
   * Log and apply one frame. Times are rounded to whole milliseconds (the remainder carries to the next frame,
   * so simulated time does not drift); the rounded values are what the run sees and what the log stores.
   * moveDt is the move time (dt, or less for a partly tilted thumbstick); turnDeg the rotation this frame.
   */
  frame(dt: number, dir: number, slow: boolean, moveDt: number, turnDeg: number) {
    const c = dt + this.carry; const ms = Math.round(c * 1000); this.carry = c - ms / 1000;
    if (ms <= 0) return;
    const d = dir > 0 ? 1 : dir < 0 ? -1 : 0; const full = d || turnDeg ? 1 : 0;
    const md = full && d ? Math.round(moveDt * 1e5) : 0, rd = full ? Math.round(turnDeg * 100) : 0, sl = full && slow ? 1 : 0;
    if (!this.open) { this.open = { a: 'frames', from: this.n, to: this.n, ...this.stamp() }; this.entries.push(this.open); }
    if ((this.n + 1) * FW > this.buf.length) { const b = new Float64Array(this.buf.length * 2); b.set(this.buf); this.buf = b; }
    const o = this.n * FW; this.buf[o] = full; this.buf[o + 1] = ms; this.buf[o + 2] = d; this.buf[o + 3] = sl; this.buf[o + 4] = md; this.buf[o + 5] = rd;
    this.n++; this.open.to = this.n;
    // same effect as applyFrame on the stored frame
    if (full) { if (d) this.run.move(d, md / 1e5, sl === 1); if (rd) this.run.rotate(rd / 100); }
    this.run.update(ms / 1000);
  }

  /** The actions as logged (frames materialised from the buffer). */
  get actions(): LoggedAction[] {
    return this.entries.map((e) => {
      if (!('from' in e)) return e;
      const f: Frame[] = [];
      for (let k = e.from; k < e.to; k++) { const o = k * FW; f.push(this.buf[o] ? [this.buf[o + 1], this.buf[o + 2], this.buf[o + 3], this.buf[o + 4], this.buf[o + 5]] : [this.buf[o + 1]]); }
      return { a: 'frames', f, t: e.t, step: e.step, stepId: e.stepId } as LoggedAction;
    });
  }

  log(): ActionLog {
    const r = this.run;
    return {
      format: REPLAY_FORMAT, version: REPLAY_VERSION, procedure: r.id, procedureVersion: procedureVersion(r.id),
      seed: this.meta.seed, surprise: this.meta.surprise, fluid: this.meta.fluid, source: this.meta.source,
      actions: this.actions, events: r.log.map((l) => [Math.round(l.t * 1000) / 1000, l.kind, l.text]),
    };
  }
}
