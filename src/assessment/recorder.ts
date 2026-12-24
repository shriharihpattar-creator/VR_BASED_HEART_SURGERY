// Observes a running procedure and measures it. Read-only: it never changes the run, so the simulation and
// the step checks behave exactly as without it. It samples at SAMPLE_HZ in run time (not frame time), so the
// numbers do not depend on the display's frame rate. Allocation per sample is limited to new log events.
import type { ProcedureRun } from '../procedures/runtime';
import { RECOGNISE_S, RESCUE_S } from '../procedures/surprises';
import { stepId, stepLabel, procedureVersion } from './version';
import {
  ASSESSMENT_VERSION, CONTACT_FORCE, HESITATE_S, HIGH_FORCE, SAMPLE_HZ,
  type AssessmentEvent, type AttemptMetrics, type StepMetrics,
} from './types';

const STEP_DT = 1 / SAMPLE_HZ;
const r2 = (v: number) => Math.round(v * 100) / 100;

export class AssessmentRecorder {
  private lastT: number;
  private steps: StepMetrics[] = [];
  private events: AssessmentEvent[] = [];
  private logN = 0;
  // device tip tracking (in route units)
  private tipKey = ''; private tip = 0; private tipStart = 0; private tipMax = 0;
  private net = 0;
  private tool: string | null;
  // input activity: a cheap signature of everything the student can change
  private sig = ''; private idleFrom: number;
  private stepIdx = -1;

  constructor(run: ProcedureRun) {
    this.lastT = run.t; this.idleFrom = run.t; this.tool = run.tool;
    this.openStep(run, run.i);
    this.sig = this.signature(run);
  }

  private openStep(run: ProcedureRun, i: number) {
    const s = run.steps[i];
    this.stepIdx = i;
    this.steps.push({
      index: i, id: s ? stepId(s) : 'end', label: s ? stepLabel(s) : 'End', tool: s?.tool ?? null,
      start: run.t, end: null, seconds: 0, pathMm: 0, contactS: 0, forceIntegral: 0, highForceS: 0, peakForce: 0,
      hesitations: 0, hesitationS: 0, toolSwaps: 0, wrong: 0, complications: 0,
    });
  }

  private get cur(): StepMetrics { return this.steps[this.steps.length - 1]; }

  private signature(run: ProcedureRun): string {
    const dv = run.d.dev;
    return `${run.i}|${run.tool}|${dv ? Math.round(dv.tip / run.mm * 2) : ''}|${run.d.needle != null ? Math.round(run.d.needle / run.mm * 2) : ''}|${run.holding ? 1 : 0}|${Math.round(run.hold * 4)}|${Math.round(run.d.clip.angle)}|${run.log.length}`;
  }

  /** Call after run.update(); cheap when no sample is due. */
  sample(run: ProcedureRun, force = false) {
    const dt = run.t - this.lastT;
    if (!force && dt < STEP_DT - 1e-9) return;
    this.lastT = run.t;
    const c = this.cur;

    // simulated wall force over the interval (sampled value held for dt)
    const f = run.force;
    if (f > c.peakForce) c.peakForce = f;
    if (f > 0) c.forceIntegral += f * dt;
    if (f >= CONTACT_FORCE) c.contactS += dt;
    if (f >= HIGH_FORCE) c.highForceS += dt;

    // device or needle tip travel along its path
    const dv = run.d.dev;
    const key = dv ? `${dv.tool}:${dv.route}` : run.d.needle != null ? 'needle' : '';
    const tip = dv ? dv.tip : run.d.needle ?? 0;
    if (key && key === this.tipKey) {
      c.pathMm += Math.abs(tip - this.tip) / run.mm;
      if (tip > this.tipMax) this.tipMax = tip;
    } else {
      if (this.tipKey) this.net += Math.max(0, this.tipMax - this.tipStart) / run.mm;
      this.tipKey = key; this.tipStart = tip; this.tipMax = tip;
    }
    this.tip = tip;

    // tool changes
    if (run.tool !== this.tool) { if (run.tool) c.toolSwaps++; this.tool = run.tool; }

    // hesitation: no change in any input for longer than HESITATE_S
    const sig = this.signature(run);
    if (sig !== this.sig) { this.closeIdle(run.t); this.sig = sig; this.idleFrom = run.t; }

    // new log entries (wrong actions, complications, completed steps) belong to the step that was current
    for (; this.logN < run.log.length; this.logN++) {
      const l = run.log[this.logN];
      this.events.push({ t: r2(l.t), kind: l.kind, text: l.text, step: this.stepIdx });
      if (l.kind === 'wrong') c.wrong++;
      else if (l.kind === 'complication') c.complications++;
    }

    // step changes (several can pass between samples: choices and clicks take no simulated time)
    if (run.i !== this.stepIdx) {
      for (let i = this.stepIdx + 1; i <= run.i; i++) { this.endStep(run.t); this.openStep(run, i); }
      if (run.i < this.stepIdx) { this.endStep(run.t); this.openStep(run, run.i); }
    }
  }

  private closeIdle(t: number) {
    const idle = t - this.idleFrom;
    if (idle > HESITATE_S) { this.cur.hesitations++; this.cur.hesitationS += idle; }
  }

  private endStep(t: number) {
    const c = this.cur; c.end = t; c.seconds = t - c.start;
  }

  /** Final sample and the totals. Call once when the run is done (or abandoned). */
  finish(run: ProcedureRun): AttemptMetrics {
    this.sample(run, true);
    this.closeIdle(run.t);
    this.idleFrom = run.t;
    if (this.tipKey) { this.net += Math.max(0, this.tipMax - this.tipStart) / run.mm; this.tipKey = ''; }
    if (this.cur.end == null) this.endStep(run.t);
    const steps = this.steps.filter((s) => s.id !== 'end');
    for (const s of steps) {
      s.seconds = r2(s.seconds); s.pathMm = r2(s.pathMm); s.contactS = r2(s.contactS); s.forceIntegral = r2(s.forceIntegral);
      s.highForceS = r2(s.highForceS); s.peakForce = r2(s.peakForce); s.hesitationS = r2(s.hesitationS);
    }
    const sum = (k: keyof StepMetrics) => r2(steps.reduce((a, s) => a + (s[k] as number), 0));
    let required = 0; let held: string | undefined;
    for (const s of run.steps.slice(0, Math.max(run.i, run.done ? run.steps.length : run.i))) {
      if (s.tool && s.tool !== held) { required++; held = s.tool; }
    }
    const sx = run.sx, sp = run.surprise;
    return {
      version: ASSESSMENT_VERSION, procedure: run.id, procedureVersion: procedureVersion(run.id), sampleHz: SAMPLE_HZ,
      totals: {
        seconds: r2(run.t), pathMm: sum('pathMm'), netMm: r2(this.net), contactS: sum('contactS'), forceIntegral: sum('forceIntegral'),
        highForceS: sum('highForceS'), peakForce: r2(Math.max(0, ...steps.map((s) => s.peakForce))),
        hesitations: sum('hesitations'), hesitationS: sum('hesitationS'), toolSwaps: sum('toolSwaps'), requiredToolSwaps: required,
        wrong: run.wrong, complications: run.complications, hints: run.hints, steps: steps.length,
      },
      steps, events: this.events,
      surprise: sx && sp ? {
        name: sp.name, recogniseS: sx.recognised != null ? r2(sx.recognised - sx.t0) : null, rescueS: sx.rescued != null ? r2(sx.rescued - sx.t0) : null,
        recogniseTarget: RECOGNISE_S, rescueTarget: RESCUE_S,
      } : null,
      solved: run.solved,
    };
  }
}
