// The Attending Coach answers only from its state payload; the same state gives the same answer; model replies
// that name other procedures or instruments are rejected. Storage summaries and migration are versioned.
import { describe, expect, it } from 'vitest';
import { localCoach, groundedReply, askCoach, PROCEDURE_IDS, INSTRUMENT_IDS, type CoachState } from '../src/coach/coach';
import { PROCEDURES } from '../src/procedures/defs';
import { summarise, addToProgress, EMPTY_PROGRESS, migrate, STORAGE_VERSION, KEYS } from '../src/app/storage';
import { canonicalUrl } from '../src/ui/canonical';

const base = (o: Partial<CoachState> = {}): CoachState => ({
  v: 1, procedureId: 'stent', procedureName: PROCEDURES.stent.name, stepIndex: 1, stepCount: 5,
  step: { kind: 'reach', text: PROCEDURES.stent.steps[1].text, label: null, instrument: 'guidewire' }, selectedInstrument: 'guidewire',
  vitals: { hr: 88, sbp: 112, dbp: 74, spo2: 97, rhythm: 'Sinus rhythm, ST elevation' }, complicationActive: null, trainingMode: 'practice', caseDone: false, position: null, assessment: null, ...o,
});

describe('Attending Coach', () => {
  it('covers exactly the 14 procedures and 24 instruments', () => { expect(PROCEDURE_IDS).toHaveLength(14); expect(INSTRUMENT_IDS).toHaveLength(24); });
  it('is deterministic', () => { expect(localCoach('explain', base())).toEqual(localCoach('explain', base())); });
  it('hint: tells you to pick up the right instrument first', () => {
    const a = localCoach('hint', base({ selectedInstrument: 'sheath' }));
    expect(a.lines[0]).toMatch(/Pick up the Guidewire first/); expect(a.source).toBe('local');
  });
  it('hint: says what to do for the step kind', () => { expect(localCoach('hint', base()).lines[0]).toMatch(/Push the device forward/); });
  it('explain: instrument card, procedure summary and the live vitals', () => {
    const l = localCoach('explain', base()).lines.join(' ');
    expect(l).toMatch(/Guidewire/); expect(l).toMatch(/Coronary stent|stent/i); expect(l).toMatch(/heart rate 88/);
  });
  it('a surprise not yet recognized: the hint points to the monitor and does not name it', () => {
    const a = localCoach('hint', base({ complicationActive: { name: 'Ventricular fibrillation', why: 'x', recognized: false } }));
    expect(a.lines[0]).toMatch(/monitor/); expect(a.lines.join(' ')).not.toMatch(/Ventricular fibrillation/);
  });
  it('no coaching in the exam; debrief only after the case', () => {
    expect(localCoach('hint', base({ trainingMode: 'exam' })).lines[0]).toMatch(/No coaching in the exam/);
    expect(localCoach('debrief', base()).lines[0]).toMatch(/when the case is finished/);
  });
  it('debrief uses the assessment and its label', () => {
    const a = localCoach('debrief', base({ caseDone: true, assessment: { overall: 4.2, label: 'Training feedback, not clinically validated.', feedback: ['f1', 'f2'],
      domains: [{ id: 'knowledge', name: 'Procedural knowledge', score: 5, basis: 'b1' }, { id: 'flow', name: 'Flow of operation', score: 3, basis: 'b2' }] } }));
    expect(a.title).toMatch(/4.2\/5/); expect(a.lines.join(' ')).toMatch(/Work on: flow of operation/); expect(a.lines).toContain('Training feedback, not clinically validated.');
  });
  it('model replies naming other procedures or instruments are rejected', () => {
    expect(groundedReply('Advance the Guidewire slowly past the plaque.', base())).toBe(true);
    expect(groundedReply('Now deploy the TAVR valve.', base())).toBe(false);
  });
  it('offline or no endpoint: the local answer', async () => {
    expect((await askCoach('hint', base(), { endpoint: '' })).source).toBe('local');
    expect((await askCoach('hint', base(), { endpoint: 'https://example.invalid', online: false })).source).toBe('local');
  });
});

describe('versioned storage', () => {
  it('progress summary from attempts', () => {
    const p = summarise([{ date: '2026-12-01', solved: true, score: 80, procedure: 'stent' }, { date: '2026-12-02', solved: false, score: 40, procedure: 'tavr' }, { date: '2026-12-03', solved: true, score: 95, procedure: 'stent' }]);
    expect(p).toMatchObject({ v: 1, cases: 3, treated: 2, bestScore: 95, lastDate: '2026-12-03', best: { stent: 95, tavr: 40 } });
    expect(addToProgress(EMPTY_PROGRESS, { date: 'd', solved: false, score: 0 }).cases).toBe(1);
  });
  it('migration drops invalid values and records the schema version', () => {
    const m = new Map<string, string>([[KEYS.quality, 'ultra'], [KEYS.comfort, '{bad'], [KEYS.surprises, '1']]);
    const st = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) } as unknown as Storage;
    migrate(st);
    expect(m.has(KEYS.quality)).toBe(false); expect(m.has(KEYS.comfort)).toBe(false); expect(m.get(KEYS.surprises)).toBe('1'); expect(m.get(KEYS.schema)).toBe(String(STORAGE_VERSION));
  });
});

describe('canonical address', () => {
  it('one trailing slash, no repeated slashes, no index.html', () => {
    const o = 'https://shriharihpattar-creator.github.io';
    for (const p of ['/VR_BASED_HEART_SURGERY//', '/VR_BASED_HEART_SURGERY', '//VR_BASED_HEART_SURGERY///index.html', '/VR_BASED_HEART_SURGERY/'])
      expect(canonicalUrl({ origin: o, pathname: p })).toBe('https://shriharihpattar-creator.github.io/VR_BASED_HEART_SURGERY/');
  });
});
