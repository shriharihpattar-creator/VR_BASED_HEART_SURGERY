// The procedure assessment: the observer does not change a run, its numbers are deterministic, the scores
// follow the published thresholds, and old saved attempts (before assessments existed) still load and export.
import { describe, expect, it } from 'vitest';
import { ProcedureRun } from '../src/procedures/runtime';
import { SURPRISE_FOR } from '../src/procedures/surprises';
import { TREATMENTS, type TreatmentId } from '../src/engine/conditions';
import { AssessmentRecorder } from '../src/assessment/recorder';
import { assess, scoreDomains, THRESHOLDS } from '../src/assessment/scoring';
import { procedureVersion } from '../src/assessment/version';
import { ASSESSMENT_LABEL, ASSESSMENT_VERSION, type AttemptMetrics } from '../src/assessment/types';
import { normalizeAttempt, toCSV, toJSON, type Attempt } from '../src/app/attempts';
import { geo, dt, solve } from './helpers';

function measured(id: TreatmentId, opts: { surprise?: boolean } = {}) {
  const run = new ProcedureRun(id, geo, () => {}, { surprise: opts.surprise ? SURPRISE_FOR[id] : undefined });
  const rec = new AssessmentRecorder(run);
  solve(run, 40000, (r) => rec.sample(r));
  return { run, a: assess(rec.finish(run)) };
}

const metrics = (o: Partial<AttemptMetrics['totals']> = {}, extra: Partial<AttemptMetrics> = {}): AttemptMetrics => ({
  version: ASSESSMENT_VERSION, procedure: 'stent', procedureVersion: 'x', sampleHz: 10, steps: [], events: [], surprise: null, solved: true,
  totals: { seconds: 100, pathMm: 0, netMm: 0, contactS: 0, forceIntegral: 0, highForceS: 0, peakForce: 0, hesitations: 0, hesitationS: 0,
    toolSwaps: 0, requiredToolSwaps: 0, wrong: 0, complications: 0, hints: 0, steps: 5, ...o },
  ...extra,
});
const dom = (m: AttemptMetrics, id: string) => scoreDomains(m).find((d) => d.id === id)!.score;

describe('assessment observer', () => {
  it('does not change the run (same steps, time and log with and without it)', () => {
    const plain = new ProcedureRun('stent', geo, () => {}); solve(plain);
    const { run } = measured('stent');
    expect(run.solved).toBe(true);
    expect(run.t).toBeCloseTo(plain.t, 6);
    expect(run.log.map((l) => l.text)).toEqual(plain.log.map((l) => l.text));
  });

  it('is deterministic: the same run gives identical metrics', () => {
    expect(JSON.stringify(measured('tavr').a)).toBe(JSON.stringify(measured('tavr').a));
  });

  it.each(TREATMENTS.map(([t]) => t))('%s: every step is measured and labelled', (id) => {
    const { run, a } = measured(id);
    expect(a.version).toBe(ASSESSMENT_VERSION);
    expect(a.label).toBe(ASSESSMENT_LABEL);
    expect(a.procedureVersion).toBe(procedureVersion(id));
    expect(a.steps.length).toBe(run.steps.length);
    expect(a.totals.seconds).toBeCloseTo(run.t, 1);
    expect(a.domains).toHaveLength(5);
    for (const d of a.domains) if (d.score != null) expect(d.score).toBeGreaterThanOrEqual(1), expect(d.score).toBeLessThanOrEqual(5);
    expect(a.feedback.length).toBeGreaterThanOrEqual(2);
  });

  it('a careful catheter run measures tip travel and simulated force, and a clean run scores well', () => {
    const { a } = measured('stent');
    expect(a.totals.pathMm).toBeGreaterThan(50);
    expect(a.totals.netMm).toBeGreaterThan(0);
    expect(a.totals.wrong).toBe(0);
    expect(a.domains.find((d) => d.id === 'knowledge')!.score).toBe(5);
    expect(a.domains.find((d) => d.id === 'safety')!.score).toBe(5);
  });

  it('records wrong actions and complications against the step where they happened', () => {
    const run = new ProcedureRun('stent', geo, () => {});
    const rec = new AssessmentRecorder(run);
    run.pickTool('pads'); // wrong tool for the first step
    for (let k = 0; k < 10; k++) { run.update(dt); rec.sample(run); }
    solve(run, 40000, (r) => rec.sample(r));
    const a = assess(rec.finish(run));
    expect(a.totals.wrong).toBeGreaterThan(0);
    expect(a.steps[0].wrong).toBeGreaterThan(0);
    expect(a.events.some((e) => e.kind === 'wrong' && e.step === 0)).toBe(true);
    expect(a.domains.find((d) => d.id === 'knowledge')!.score).toBeLessThan(5);
  });

  it('a pause longer than 2 s is a hesitation', () => {
    const run = new ProcedureRun('stent', geo, () => {});
    const rec = new AssessmentRecorder(run);
    for (let k = 0; k < 60 * 5; k++) { run.update(dt); rec.sample(run); } // 5 s idle
    solve(run, 40000, (r) => rec.sample(r));
    const a = assess(rec.finish(run));
    expect(a.totals.hesitations).toBeGreaterThanOrEqual(1);
    expect(a.totals.hesitationS).toBeGreaterThanOrEqual(4.5);
  });

  it('surprise drills record recognition and rescue times', () => {
    const { a } = measured('stent', { surprise: true });
    expect(a.surprise).not.toBeNull();
    expect(a.surprise!.recogniseS).not.toBeNull();
    expect(a.surprise!.rescueS).not.toBeNull();
  });
});

describe('scoring thresholds (osats-inspired-1.0)', () => {
  it('knowledge: wrong actions plus hints', () => {
    expect(dom(metrics(), 'knowledge')).toBe(5);
    expect(dom(metrics({ wrong: 1 }), 'knowledge')).toBe(4);
    expect(dom(metrics({ wrong: 2, hints: 1 }), 'knowledge')).toBe(3);
    expect(dom(metrics({ wrong: 5 }), 'knowledge')).toBe(2);
    expect(dom(metrics({ wrong: 6 }), 'knowledge')).toBe(1);
  });
  it('handling: the worse of high-force time and extra tool changes', () => {
    expect(dom(metrics({ highForceS: 0.4 }), 'handling')).toBe(5);
    expect(dom(metrics({ highForceS: 3 }), 'handling')).toBe(3);
    expect(dom(metrics({ toolSwaps: 8, requiredToolSwaps: 2 }), 'handling')).toBe(1);
  });
  it('flow: share of time in pauses', () => {
    expect(dom(metrics({ hesitationS: 5 }), 'flow')).toBe(5);
    expect(dom(metrics({ hesitationS: 15 }), 'flow')).toBe(3);
    expect(dom(metrics({ hesitationS: 50 }), 'flow')).toBe(1);
  });
  it('safety: complications, and an unrescued surprise is 1', () => {
    expect(dom(metrics(), 'safety')).toBe(5);
    expect(dom(metrics({ complications: 1 }), 'safety')).toBe(3);
    expect(dom(metrics({ complications: 3 }), 'safety')).toBe(1);
    expect(dom(metrics({}, { surprise: { name: 'x', recogniseS: 5, rescueS: null, recogniseTarget: 20, rescueTarget: 90 } }), 'safety')).toBe(1);
  });
  it('efficiency: economy of motion, not scored without tip travel', () => {
    expect(dom(metrics({ pathMm: 0 }), 'efficiency')).toBeNull();
    expect(dom(metrics({ pathMm: 100, netMm: 95 }), 'efficiency')).toBe(5);
    expect(dom(metrics({ pathMm: 100, netMm: 50 }), 'efficiency')).toBe(2);
    expect(THRESHOLDS.minPathMm).toBe(5);
  });
  it('overall is the mean of scored domains', () => {
    const a = assess(metrics({ wrong: 1 }));
    expect(a.overall).toBe(Math.round(((4 + 5 + 5 + 5) / 4) * 10) / 10);
  });
});

describe('saved attempts: old records and exports', () => {
  const old = { id: 3, date: '2026-11-01T10:00:00.000Z', mode: 'practice', condition: 'stemi', conditionName: 'Heart attack', diagnosis: 'Heart attack',
    diagnosisCorrect: true, treatment: 'Stent', treatmentCorrect: true, wrongDiagnoses: 0, wrongTreatments: 0, wrongActions: 1, complications: 0,
    hints: 0, secondsToDiagnosis: 30, totalSeconds: 200, solved: true, score: 92 };

  it('an attempt saved before assessments loads unchanged, as format 1 without an assessment', () => {
    const n = normalizeAttempt(old);
    expect(n.v).toBe(1); expect(n.assessment).toBeUndefined(); expect(n.score).toBe(92); expect(n.id).toBe(3);
  });
  it('a damaged record does not throw', () => {
    expect(() => normalizeAttempt(null)).not.toThrow();
    expect(normalizeAttempt({ score: 'x', assessment: { bad: 1 } }).assessment).toBeUndefined();
  });
  it('CSV mixes old and new attempts with the same columns', () => {
    const { a } = measured('stent');
    const csv = toCSV([old as Attempt, { ...(old as Attempt), procedure: 'stent', assessment: a, v: 2 }]).split('\n');
    const head = csv[0].split(',');
    expect(head).toContain('overall'); expect(head).toContain('pathMm'); expect(head).toContain('assessmentNote');
    expect(csv[1].split(',').length).toBe(head.length);
    expect(csv[2]).toContain(ASSESSMENT_LABEL);
  });
  it('JSON export carries versions and the label', () => {
    const j = JSON.parse(toJSON([old as Attempt], []));
    expect(j.assessmentVersion).toBe(ASSESSMENT_VERSION); expect(j.note).toBe(ASSESSMENT_LABEL); expect(j.attempts[0].v).toBe(1);
  });
});
