// Surgical Suite (Phase 1): stage machine, physiology determinism and timing, recorder codec and windows, dialogue
// scheduler, report built only from recorded data, record validation against hostile input, CSV injection.
import { describe, expect, it } from 'vitest';
import { canTransition, nextStage, ACTIVE, type FlowContext } from '../src/surgical-suite/app/stageMachine';
import { PhysioCore, FS } from '../src/surgical-suite/physiology/model';
import { mulberry32 } from '../src/surgical-suite/physiology/prng';
import { decodeDelta, encodeDelta, SuiteRecorder, UV } from '../src/surgical-suite/physiology/recorder';
import { DialogueScheduler } from '../src/surgical-suite/dialogue/scheduler';
import { LINES, renderText, type Line } from '../src/surgical-suite/dialogue/lines';
import { buildReport } from '../src/surgical-suite/reporting/report';
import { validateReport, MAX_RECORD_BYTES } from '../src/surgical-suite/persistence/validate';
import { upgrade } from '../src/surgical-suite/persistence/suiteDb';
import { sanitizeCsvCell, safeFileName, toCsv } from '../src/surgical-suite/security/csv';
import { isFromWorker, isToWorker } from '../src/surgical-suite/physiology/protocol';
import { EXAM } from '../src/surgical-suite/scenarios';
import type { Numerics, Stage, SuiteEvent } from '../src/surgical-suite/types';

const ctx = (o: Partial<FlowContext> = {}): FlowContext => ({ scenarioKind: null, availableKinds: ['exam'], prepComplete: false, readinessPassed: false, timeOutDone: false, signOutDone: false, ...o });

describe('stage machine', () => {
  it('walks the anatomy-examination path ENTRY → REPORT', () => {
    const c = ctx({ scenarioKind: 'exam' });
    const path: Stage[] = ['ENTRY', 'TEAM_BRIEFING', 'SCENARIO_SELECT', 'ANATOMY_EXAM', 'COMPLETE', 'REPORT'];
    for (let i = 0; i < path.length - 1; i++) expect(canTransition(path[i], path[i + 1], c)).toEqual({ ok: true, to: path[i + 1] });
    expect(nextStage('SCENARIO_SELECT', c)).toBe('ANATOMY_EXAM');
  });
  it('blocks the examination until a scenario is chosen, and blocks unavailable procedure scenarios', () => {
    expect(canTransition('SCENARIO_SELECT', 'ANATOMY_EXAM', ctx()).ok).toBe(false);
    const pci = canTransition('SCENARIO_SELECT', 'PREP_CAP_MASK', ctx({ scenarioKind: 'pci' }));
    expect(pci.ok).toBe(false);
    if (!pci.ok) expect(pci.reason).toMatch(/not available/);
  });
  it('guards the procedure behind preparation, readiness and the Time Out', () => {
    const c = ctx({ scenarioKind: 'pci', availableKinds: ['pci'] });
    expect(canTransition('GOWN_GLOVE', 'READINESS_AND_SIGN_IN', c).ok).toBe(false);
    expect(canTransition('READINESS_AND_SIGN_IN', 'TIME_OUT', { ...c, prepComplete: true }).ok).toBe(false);
    expect(canTransition('TIME_OUT', 'PROCEDURE', { ...c, timeOutDone: false }).ok).toBe(false);
    expect(canTransition('TIME_OUT', 'PROCEDURE', { ...c, timeOutDone: true }).ok).toBe(true);
  });
  it('allows abort from every active stage only, and never skips stages', () => {
    for (const s of ACTIVE) expect(canTransition(s, 'ABORTED', ctx()).ok).toBe(true);
    for (const s of ['ENTRY', 'COMPLETE', 'REPORT'] as Stage[]) expect(canTransition(s, 'ABORTED', ctx()).ok).toBe(false);
    expect(canTransition('ENTRY', 'REPORT', ctx({ scenarioKind: 'exam' })).ok).toBe(false);
    expect(canTransition('TEAM_BRIEFING', 'ANATOMY_EXAM', ctx({ scenarioKind: 'exam' })).ok).toBe(false);
  });
});

describe('physiology core (reused engine, seeded)', () => {
  it('same seed → identical samples and numerics; different seed differs where randomness is used (AF)', () => {
    const run = (seed: number, cond: 'normal' | 'af') => { const p = new PhysioCore({ seed, hr: 80, cond }); const b = p.generate(FS * 6); return { ecg: Array.from(b.ecg), n: p.numerics() }; };
    expect(run(42, 'normal')).toEqual(run(42, 'normal'));
    expect(run(7, 'af')).toEqual(run(7, 'af'));
    expect(run(7, 'af').ecg).not.toEqual(run(8, 'af').ecg);
  });
  it('produces exactly the requested samples at 250 Hz, in order', () => {
    const p = new PhysioCore({ seed: 1, hr: 72, cond: 'normal' });
    const a = p.generate(25), b = p.generate(25);
    expect(a.n).toBe(25); expect(b.t0).toBeCloseTo(25 / FS, 10); expect(p.n).toBe(50);
  });
  it.each([60, 72, 110])('R-peak intervals match the heart rate (%i bpm)', (hr) => {
    const p = new PhysioCore({ seed: 3, hr, cond: 'normal' });
    const b = p.generate(FS * 20);
    const peaks: number[] = [];
    for (let i = 1; i < b.n - 1; i++) if (b.ecg[i] > 0.6 && b.ecg[i] >= b.ecg[i - 1] && b.ecg[i] > b.ecg[i + 1] && (!peaks.length || i - peaks[peaks.length - 1] > FS * 0.25)) peaks.push(i);
    const rr = peaks.slice(1).map((x, k) => (x - peaks[k]) / FS);
    const mean = rr.reduce((a, c) => a + c, 0) / rr.length;
    expect(Math.abs(mean - 60 / hr) / (60 / hr)).toBeLessThan(0.03);
    const n = p.numerics();
    expect(Math.abs((n.hr ?? 0) - hr)).toBeLessThanOrEqual(3);
  });
  it('keeps numerics in plausible documented ranges for a stable patient', () => {
    const p = new PhysioCore({ seed: 11, hr: 72, cond: 'normal' });
    p.generate(FS * 30); const n = p.numerics();
    expect(n.sbp! > 90 && n.sbp! < 160).toBe(true);
    expect(n.dbp! > 50 && n.dbp! < 100).toBe(true);
    expect(n.spo2! >= 94 && n.spo2! <= 100).toBe(true);
    expect(n.etco2 >= 30 && n.etco2 <= 45).toBe(true);
    expect(n.temp >= 36.4 && n.temp <= 36.8).toBe(true);
    expect(n.rr).toBe(12);
  });
  it('the capnogram is ~0 in inspiration and reaches EtCO₂ in expiration', () => {
    const p = new PhysioCore({ seed: 5, hr: 72, cond: 'normal' });
    const b = p.generate(FS * 10);
    const breath = FS * 5;
    expect(b.co2[Math.round(breath * 0.2)]).toBeLessThan(2);
    expect(Math.max(...Array.from(b.co2.slice(Math.round(breath * 0.6), breath)))).toBeGreaterThan(30);
  });
  it('mulberry32 is deterministic and in [0, 1)', () => {
    const a = mulberry32(9), b = mulberry32(9);
    for (let i = 0; i < 100; i++) { const x = a(); expect(x).toBe(b()); expect(x >= 0 && x < 1).toBe(true); }
  });
});

describe('recorder', () => {
  it('Int16 delta coding round-trips to 1 µV', () => {
    const p = new PhysioCore({ seed: 2, hr: 90, cond: 'normal' });
    const x = p.generate(FS * 4).ecg;
    const y = decodeDelta(encodeDelta(x));
    let worst = 0; for (let i = 0; i < x.length; i++) worst = Math.max(worst, Math.abs(x[i] - y[i]));
    expect(worst).toBeLessThanOrEqual(0.5 / UV + 1e-7);
  });
  it('keeps baseline, ±10 s event strips, a strip each minute and the last 30 s', () => {
    const r = new SuiteRecorder(); const p = new PhysioCore({ seed: 4, hr: 72, cond: 'normal' });
    for (let s = 0; s < 75; s++) {
      const b = p.generate(FS); r.pushEcg(b.t0, b.ecg);
      r.pushNumerics({ ...p.numerics(), t: s });
      if (s === 40) r.mark(40.5, 'test event');
    }
    const rec = r.finish();
    const kinds = rec.strips.map((s) => s.kind);
    expect(kinds).toEqual(expect.arrayContaining(['baseline', 'event', 'periodic', 'end']));
    const ev = rec.strips.find((s) => s.kind === 'event')!;
    expect(ev.t0).toBeCloseTo(30.5, 1); expect(ev.n / FS).toBeCloseTo(20, 1);
    expect(rec.strips.find((s) => s.kind === 'baseline')!.n).toBe(30 * FS);
    expect(rec.numerics.length).toBe(75);
    expect(rec.markers).toEqual([{ t: 40.5, label: 'test event' }]);
  });
});

describe('dialogue scheduler', () => {
  const mk = (id: string, priority: Line['priority'], cooldown = 0): Line => ({ id, speaker: 'SURGEON', text: id, audioId: id, priority, cooldown, conditions: () => true, effects: [] });
  it('plays one line at a time in priority order; a higher priority interrupts; cooldowns hold', () => {
    let t = 0; const spoken: string[] = []; const stopped: string[] = []; let done: (() => void) | null = null; let cur = '';
    const s = new DialogueScheduler({ speak: (l, _x, d) => { spoken.push(l.id); cur = l.id; done = d; }, stop: () => { stopped.push(cur); done?.(); } }, () => t);
    s.say(mk('a', 'GUIDANCE'), 'a'); s.say(mk('b', 'AMBIENT'), 'b'); s.say(mk('c', 'GUIDANCE'), 'c');
    expect(spoken).toEqual(['a']); expect(s.pending).toBe(2);
    s.say(mk('safety', 'SAFETY'), 'x');
    expect(stopped).toEqual(['a']); expect(spoken).toEqual(['a', 'safety']);
    done!(); expect(spoken).toEqual(['a', 'safety', 'c']);
    done!(); expect(spoken).toEqual(['a', 'safety', 'c', 'b']);
    done!();
    const cool = mk('cool', 'GUIDANCE', 30);
    expect(s.say(cool, 'x')).toBe(true); done!(); t = 10;
    expect(s.say(cool, 'x')).toBe(false); t = 31;
    expect(s.say(cool, 'x')).toBe(true);
  });
  it('context lines use real values and are skipped when a value is missing', () => {
    const v = { t: 0, hr: 74, sbp: 121, dbp: 79, map: 93, spo2: 98, etco2: 38, rr: 12, temp: 36.6, co: 5.1, rhythm: 'Sinus rhythm' } as Numerics;
    const line = LINES.find((l) => l.id === 'exam.vitals')!;
    expect(renderText(line.text, v)).toBe('Heart rate is 74, pressure 121 over 79, saturation 98 percent. All steady on the monitor.');
    expect(renderText(line.text, { ...v, spo2: null })).toBeNull();
  });
});

function session(events: SuiteEvent[], seconds = 70) {
  const r = new SuiteRecorder(); const p = new PhysioCore({ seed: 6, hr: 72, cond: 'normal' });
  for (let s = 0; s < seconds; s++) { const b = p.generate(FS); r.pushEcg(b.t0, b.ecg); r.pushNumerics({ ...p.numerics(), t: s }); }
  return buildReport({ id: 'test1', createdAt: '2026-12-25T12:00:00.000Z', seed: 6, scenario: EXAM, events, recording: r.finish(), endedAt: seconds });
}

describe('report', () => {
  const events: SuiteEvent[] = [
    { t: 1, type: 'stage', payload: { from: 'ENTRY', to: 'TEAM_BRIEFING' } },
    { t: 5, type: 'stage', payload: { from: 'TEAM_BRIEFING', to: 'SCENARIO_SELECT' } },
    { t: 8, type: 'stage', payload: { from: 'SCENARIO_SELECT', to: 'ANATOMY_EXAM' } },
    { t: 10, type: 'exam.grab', payload: { hand: 'mouse' } },
    { t: 12, type: 'exam.rotate', payload: { deg: 120, hand: 'mouse' } },
    { t: 14, type: 'exam.rotate', payload: { deg: -150, hand: 'mouse' } },
    { t: 15, type: 'exam.inspect', payload: { part: 'Left ventricle' } },
    { t: 16, type: 'exam.inspect', payload: { part: 'Left ventricle' } },
    { t: 20, type: 'exam.release', payload: { hand: 'mouse', heldS: 10, returnedToTray: true, dropped: false } },
    { t: 30, type: 'monitor.look', payload: { via: 'hover' } },
    { t: 60, type: 'stage', payload: { from: 'ANATOMY_EXAM', to: 'COMPLETE' } },
  ];
  it('counts only what the event log and recording contain', () => {
    const r = session(events);
    expect(r.completion).toBe('complete');
    expect(r.interactions).toEqual({ grabs: 1, heldS: 10, rotationDeg: 270, inspected: ['Left ventricle'], monitorChecks: 1, drops: 0, returnedToTray: 1 });
    expect(r.stages).toEqual(['ENTRY', 'TEAM_BRIEFING', 'SCENARIO_SELECT', 'ANATOMY_EXAM', 'COMPLETE']);
    expect(r.vitals.hr.mean).not.toBeNull();
    expect(r.vitals.hr.min! <= r.vitals.hr.mean! && r.vitals.hr.mean! <= r.vitals.hr.max!).toBe(true);
    expect(r.label).toBe('Educational simulation results — not clinically validated.');
    expect(r.finalOutcome).toMatch(/stable at the end \(simulated\)/);
  });
  it('an empty session reports nothing was done, and an abort is a partial report', () => {
    const empty = session([], 5);
    expect(empty.interactions.grabs).toBe(0);
    expect(empty.feedback.join(' ')).toMatch(/not picked up/);
    const ab = session([{ t: 3, type: 'session.abort', payload: { at: 'ANATOMY_EXAM' } }], 5);
    expect(ab.completion).toBe('aborted'); expect(ab.feedback[0]).toMatch(/partial report/);
  });
  it('the same inputs give the same report (no hidden state)', () => {
    expect(JSON.stringify(session(events))).toBe(JSON.stringify(session(events)));
  });
});

describe('record validation (storage is untrusted)', () => {
  const good = () => session([{ t: 1, type: 'stage', payload: { from: 'ENTRY', to: 'TEAM_BRIEFING' } }], 5);
  it('accepts a real report', () => { expect(validateReport(good()).ok).toBe(true); });
  it.each<[string, (r: Record<string, unknown>) => unknown]>([
    ['null', () => null],
    ['array', () => []],
    ['wrong version', (r) => ({ ...r, v: 2 })],
    ['script in id', (r) => ({ ...r, id: '<img src=x onerror=alert(1)>' })],
    ['bad date', (r) => ({ ...r, createdAt: 'yesterday' })],
    ['negative duration', (r) => ({ ...r, durationS: -1 })],
    ['NaN seed', (r) => ({ ...r, seed: NaN })],
    ['unknown event type', (r) => ({ ...r, events: [{ t: 0, type: 'eval', payload: {} }] })],
    ['event without payload', (r) => ({ ...r, events: [{ t: 0, type: 'stage' }] })],
    ['numerics wrong type', (r) => ({ ...r, recording: { ...(r.recording as object), numerics: [{ t: 0, hr: '72' }] } })],
    ['strip as plain array', (r) => ({ ...r, recording: { ...(r.recording as object), strips: [{ label: 'x', t0: 0, fs: 250, n: 2, codes: [1, 2] }] } })],
    ['too many events', (r) => ({ ...r, events: Array.from({ length: 20001 }, () => ({ t: 0, type: 'stage', payload: {} })) })],
    ['oversized feedback', (r) => ({ ...r, feedback: ['x'.repeat(401)] })],
    ['huge record', (r) => ({ ...r, junk: 'x'.repeat(MAX_RECORD_BYTES) })],
  ])('rejects %s', (_n, f) => { expect(validateReport(f(good() as unknown as Record<string, unknown>)).ok).toBe(false); });
  it('creates the v1 store on upgrade from nothing, and leaves an existing store alone', () => {
    const made: string[] = [];
    const db = { objectStoreNames: { contains: (n: string) => made.includes(n) }, createObjectStore: (n: string) => { made.push(n); return {} as IDBObjectStore; } };
    upgrade(db as never, 0); upgrade(db as never, 0); upgrade(db as never, 1);
    expect(made).toEqual(['sessions']);
  });
});

describe('worker message validation', () => {
  it('accepts only well-formed messages', () => {
    expect(isToWorker({ type: 'start', seed: 1, hr: 72, cond: 'normal' })).toBe(true);
    expect(isToWorker({ type: 'start', seed: 'x', hr: 72, cond: 'normal' })).toBe(false);
    expect(isToWorker({ type: 'start', seed: 1, hr: 72, cond: 'normal', timeScale: 1e9 })).toBe(false);
    expect(isToWorker({ type: 'rm -rf' })).toBe(false);
    expect(isFromWorker({ type: 'batch', t0: 0, n: 2, ecg: new Float32Array(2) })).toBe(true);
    expect(isFromWorker({ type: 'batch', t0: 0, n: 3, ecg: new Float32Array(2) })).toBe(false);
    expect(isFromWorker({ type: 'batch', t0: 0, n: 99999, ecg: new Float32Array(99999) })).toBe(false);
  });
});

describe('CSV and file names', () => {
  it.each(['=HYPERLINK("http://x")', '+1+1', '-2+3', '@SUM(A1)', '\tcmd', '\rcmd'])('neutralises formula %j', (v) => {
    expect(sanitizeCsvCell(v).replace(/^"/, '').startsWith("'")).toBe(true);
  });
  it('quotes commas, quotes and newlines; leaves numbers alone', () => {
    expect(sanitizeCsvCell('a,b')).toBe('"a,b"'); expect(sanitizeCsvCell('say "hi"')).toBe('"say ""hi"""');
    expect(sanitizeCsvCell(72)).toBe('72'); expect(sanitizeCsvCell(null)).toBe('');
    expect(toCsv(['t', 'hr'], [[0, 72], [1, '=1+1']])).toBe("t,hr\r\n0,72\r\n1,'=1+1");
  });
  it('makes safe file names', () => {
    expect(safeFileName('../../etc/passwd', 'csv')).toBe('etc-passwd.csv');
    expect(safeFileName('Report <script>', 'j<s>on')).toBe('Report-script-.json');
    expect(safeFileName('', 'csv')).toBe('cardioverse.csv');
  });
});

describe('secret scan', () => {
  it('flags a credential and a dangerous API, and passes clean code', async () => {
    const { mkdtempSync, writeFileSync } = await import('node:fs');
    const { spawnSync } = await import('node:child_process');
    const { tmpdir } = await import('node:os'); const { join } = await import('node:path');
    const run = (content: string) => { const d = mkdtempSync(join(tmpdir(), 'scan-')); writeFileSync(join(d, 'x.ts'), content); return spawnSync(process.execPath, ['scripts/secret-scan.mjs', d], { encoding: 'utf8' }); };
    const fake = ['AKIA', 'ABCDEFGHIJKLMNOP'].join(''); // assembled so this test file itself never contains a key-shaped string
    const bad = run(`const k = "${fake}";`);
    expect(bad.status).toBe(1); expect(bad.stdout).toMatch(/AWS access key/); expect(bad.stdout).not.toContain(fake);
    expect(run(['el.inner', 'HTML = userText;'].join('')).status).toBe(1);
    expect(run('export const ok = (a: number) => a + 1;').status).toBe(0);
  });
});

describe('security headers (dev and preview servers)', () => {
  it('hashes only executable inline scripts and builds the documented policy', async () => {
    const { inlineScriptHashes, csp, BASE_HEADERS } = await import('../tools/securityHeaders');
    const { createHash } = await import('node:crypto');
    const html = '<script>alert(1)</script><script type="application/ld+json">{"a":1}</script><script type="module" src="/x.js"></script>';
    const h = inlineScriptHashes(html);
    expect(h).toEqual([`'sha256-${createHash('sha256').update('alert(1)').digest('base64')}'`]);
    const p = csp(h);
    for (const d of ["default-src 'self'", "object-src 'none'", "frame-ancestors 'none'", "connect-src 'self' blob: data:", "base-uri 'self'", "'wasm-unsafe-eval'", h[0]]) expect(p).toContain(d);
    expect(p).not.toContain("'unsafe-eval'");
    expect(BASE_HEADERS['X-Content-Type-Options']).toBe('nosniff');
    expect(BASE_HEADERS['Permissions-Policy']).toContain('xr-spatial-tracking=(self)');
  });
});

describe('theatre (Phase 2)', () => {
  it('the committed lighting bake matches the geometry of every variant (run node tools/bake_suite.mjs after changing the scene)', async () => {
    const { readFileSync } = await import('node:fs');
    const { buildSuite, mergeSuite, vertexCounts, VARIANTS } = await import('../src/surgical-suite/environment/theatre.js');
    for (const v of VARIANTS) {
      const counts = vertexCounts(mergeSuite(buildSuite(v).parts));
      const m = JSON.parse(readFileSync(`public/models/suite/bake-${v}.json`, 'utf8')) as { keys: string[]; counts: number[] };
      expect(m.keys.map((k, i) => [k, m.counts[i]])).toEqual(Object.entries(counts));
    }
  });
  it('stays within the draw-call and triangle budget for the static scene', async () => {
    const { buildSuite, mergeSuite, VARIANTS } = await import('../src/surgical-suite/environment/theatre.js');
    for (const v of VARIANTS) {
      const merged = mergeSuite(buildSuite(v).parts);
      const tris = Object.values(merged).reduce((a, g) => a + (g.index ? g.index.count : g.getAttribute('position').count) / 3, 0);
      expect(Object.keys(merged).length).toBeLessThanOrEqual(30);
      expect(tris).toBeLessThan(150000);
    }
  });
  it('walking: rooms and the open doorway are walkable; walls, closed door and equipment are not', async () => {
    const { walkable, slide } = await import('../src/surgical-suite/environment/nav');
    const { buildSuite } = await import('../src/surgical-suite/environment/theatre.js');
    const col = buildSuite('cardiac').colliders as [number, number, number, number][];
    expect(walkable(-0.5, 0.15, col, false)).toBe(true);        // learner's place beside the table
    expect(walkable(0.35, 0.62, col, false)).toBe(false);       // preparation trolley
    expect(walkable(-2.7, 5.4, col, false)).toBe(true);         // scrub-area spawn
    expect(walkable(-1.6, 3.5, col, false)).toBe(false);        // closed door
    expect(walkable(-1.6, 3.5, col, true)).toBe(true);          // open door
    expect(walkable(0, -0.9, col, true)).toBe(false);           // operating table
    expect(walkable(5, 0, col, true)).toBe(false);              // outside the building
    expect(slide(-0.3, 0.3, 0, -0.15, col, true)).toEqual([-0.3, 0.3]);      // a step into the Mayo stand: no move
    expect(slide(-0.3, 0.3, -0.1, -0.15, col, true)).toEqual([-0.4, 0.3]);   // sliding along it
  });
  it('realism matrix: catheter procedures never open the chest; heart handling only in exam or SAVR exposure; nothing ships reviewed', async () => {
    const { REALISM } = await import('../src/surgical-suite/procedures/realismMatrix');
    for (const r of REALISM) {
      if (r.kind === 'pci' || r.kind === 'teer' || r.kind === 'tavr') { expect(r.openChest).toBe(false); expect(r.heartHandling).toBe('none'); expect(r.environment).toBe('hybrid'); }
      if (r.kind === 'savr') expect(r.environment).toBe('cardiac');
      expect(r.medicalReviewStatus).toBe('unreviewed');
      expect(r.sources.every((x) => /^https:\/\//.test(x.url))).toBe(true);
    }
    expect(REALISM.filter((r) => r.available).map((r) => r.kind)).toEqual(['exam']);
  });
});

describe('surgical instruments task', () => {
  it('is reachable from the scenario choice and after the examination, and ends in a report', async () => {
    const { AVAILABLE_KINDS } = await import('../src/surgical-suite/scenarios');
    const c = { scenarioKind: 'exam' as const, availableKinds: AVAILABLE_KINDS, prepComplete: false, readinessPassed: false, timeOutDone: false, signOutDone: false };
    expect(canTransition('SCENARIO_SELECT', 'SKILLS', c).ok).toBe(true);
    expect(canTransition('ANATOMY_EXAM', 'SKILLS', c).ok).toBe(true);
    expect(canTransition('SKILLS', 'COMPLETE', c).ok).toBe(true);
    expect(canTransition('SKILLS', 'ABORTED', c).ok).toBe(true);
    expect(canTransition('SCENARIO_SELECT', 'SKILLS', { ...c, scenarioKind: null }).ok).toBe(false);
  });
  it('report counts instrument actions and wrong picks from the log only', async () => {
    const { SKILL_ACTIONS } = await import('../src/surgical-suite/reporting/report');
    const events = [
      { t: 1, type: 'stage', payload: { from: 'SCENARIO_SELECT', to: 'SKILLS' } },
      { t: 2, type: 'skills.pick', payload: { tool: 'forceps', hand: 'mouse', correct: false } },
      { t: 3, type: 'skills.pick', payload: { tool: 'scalpel', hand: 'mouse', correct: true } },
      { t: 4, type: 'skills.step', payload: { step: 'incision along the line', tool: 'scalpel', hand: 'mouse' } },
    ] as never[];
    const r = buildReport({ id: 'abc', createdAt: new Date().toISOString(), seed: 1, scenario: EXAM, events, recording: { v: 1, numerics: [], strips: [], markers: [] } as never, endedAt: 5 });
    expect(r.feedback.some((f) => f.includes(`1 of ${SKILL_ACTIONS} instrument actions`))).toBe(true);
    expect(r.feedback.some((f) => f.includes('did not need 1 time'))).toBe(true);
    expect(r.timeline.some((x) => x.text.includes('Done: incision'))).toBe(true);
    const v = validateReport(JSON.parse(JSON.stringify(r)));
    expect(v.ok || (v as { reason: string }).reason !== 'bad event').toBe(true);
  });
});

describe('scenario events (Phase 9)', () => {
  it('the engine follows a condition change at run time (simulated complication and recovery)', () => {
    const core = new PhysioCore({ seed: 1, hr: 72, cond: 'normal' });
    core.generate(FS * 3);
    expect(core.numerics().rhythm).toMatch(/sinus/i);
    core.setCondition('af'); core.generate(FS * 6);
    expect(core.numerics().rhythm).toMatch(/fibrillation/i);
    core.setCondition('normal'); core.generate(FS * 6);
    expect(core.numerics().rhythm).toMatch(/sinus/i);
  });
  it('the worker protocol accepts only known conditions', () => {
    expect(isToWorker({ type: 'setCond', cond: 'af' })).toBe(true);
    expect(isToWorker({ type: 'setCond', cond: 'zombie' })).toBe(false);
  });
});

describe('training report (Phase 10)', () => {
  it('lists completed and missed tasks, correct and incorrect interactions, complications and mistakes from the log', async () => {
    const { summariseTasks } = await import('../src/surgical-suite/reporting/report');
    const ev = [
      { t: 1, type: 'prep.skip', payload: {} },
      { t: 2, type: 'stage', payload: { from: 'SCENARIO_SELECT', to: 'SKILLS' } },
      { t: 3, type: 'skills.pick', payload: { tool: 'scalpel', hand: 'mouse', correct: true } },
      { t: 4, type: 'skills.step', payload: { step: 'heart: cut through the skin along the breastbone (scalpel)', tool: 'scalpel', hand: 'mouse' } },
      { t: 5, type: 'skills.error', payload: { step: 'identify the mitral valve', kind: 'chose the left atrium' } },
      { t: 6, type: 'skills.demo', payload: { step: 'identify the mitral valve' } },
      { t: 7, type: 'skills.step', payload: { step: 'heart: identified the mitral valve', tool: 'retractor', hand: 'mouse' } },
      { t: 8, type: 'complication', payload: { id: 'af', phase: 'start', label: 'Atrial fibrillation (simulated)' } },
      { t: 15, type: 'complication', payload: { id: 'af', phase: 'ack', label: 'Monitor checked' } },
    ] as never[];
    const k = summariseTasks(ev);
    expect(k.procedure).toMatch(/Mitral valve repair practice/);
    expect(k.completed.map((c) => c.name)).toEqual(['Cut the skin', 'Identify the mitral valve']);
    expect(k.missed).toContain('Open the pericardium');
    expect(k.missed).toContain('Saline test');
    expect(k.incorrect).toBe(1);
    expect(k.demonstrations).toBe(1);
    expect(k.complications).toEqual([{ label: 'Atrial fibrillation (simulated)', t: 8, acknowledgedAfterS: 7 }]);
    expect(k.mistakes[0].text).toMatch(/chose the left atrium/);
    expect(k.assessment.score).toBeGreaterThanOrEqual(0);
    expect(k.assessment.note).toMatch(/not a measure of clinical competence/);
  });
});

describe('opening the chest with the instruments', () => {
  it('has five tool steps that open the four layers, and the heart operation starts with them', async () => {
    const { CHEST_STEPS, HEART_STEPS, chestStepFor, stepsFor } = await import('../src/surgical-suite/procedures/Instruments');
    expect(CHEST_STEPS.filter((x) => x.act !== 'pick').map((x) => x.tool)).toEqual(['scalpel', 'diathermy', 'retractor', 'forceps', 'scissors']);
    expect(CHEST_STEPS.filter((x) => x.opens).map((x) => x.layer)).toEqual([0, 1, 2, 3]);
    expect(HEART_STEPS.slice(0, CHEST_STEPS.length)).toEqual(CHEST_STEPS);
    expect(stepsFor('chest')).toBe(CHEST_STEPS);
    // every pick is followed by a step with that instrument
    CHEST_STEPS.forEach((x, i) => { if (x.act === 'pick') expect(CHEST_STEPS[i + 1].tool).toBe(x.tool); });
    expect([0, 1, 2, 3, 4].map(chestStepFor)).toEqual([0, 2, 4, 6, CHEST_STEPS.length]);
    // the steps that stand in for instruments the simulator does not have say so
    expect(CHEST_STEPS.find((x) => x.act === 'spread')!.text).toMatch(/sternal saw/);
    expect(CHEST_STEPS.find((x) => x.cut === 'deep')!.text).toMatch(/diathermy/);
  });
  it('places the cut lines on the patient: skin over the breastbone, the pericardium in front of the heart', async () => {
    const { CUTS, cutPoint, SPREAD_AT, PERI_MARK, skinY } = await import('../src/surgical-suite/procedures/Instruments');
    const { HEART_WORLD } = await import('../src/surgical-suite/anatomy/Patient');
    for (const u of [0, 0.5, 1]) {
      const p = cutPoint('skin', u);
      expect(p.y).toBeGreaterThan(1.1); expect(p.y).toBeLessThan(1.25);
      expect(cutPoint('deep', u).y).toBeLessThan(p.y);
    }
    // the incision runs over the heart, along the body's midline (world z of the sternum)
    expect(CUTS.skin.x0).toBeLessThan(HEART_WORLD.x); expect(CUTS.skin.x1).toBeGreaterThan(HEART_WORLD.x);
    expect(Math.abs(CUTS.skin.z - HEART_WORLD.z)).toBeLessThan(0.02);
    // the breastbone mark lies under the skin and above the pericardium; the pericardium in front of the heart
    expect(SPREAD_AT.y).toBeLessThan(skinY(SPREAD_AT.x)); expect(SPREAD_AT.y).toBeGreaterThan(PERI_MARK.y);
    expect(PERI_MARK.y).toBeGreaterThan(HEART_WORLD.y);
    expect(PERI_MARK.distanceTo(HEART_WORLD)).toBeLessThan(0.08);
  });
  it('reports the examination chest steps, and counts skipped ones as missed', async () => {
    const { summariseTasks } = await import('../src/surgical-suite/reporting/report');
    const ev = [
      { t: 1, type: 'stage', payload: { from: 'SCENARIO_SELECT', to: 'ANATOMY_EXAM' } },
      { t: 3, type: 'skills.step', payload: { step: 'chest: cut through the skin along the breastbone (scalpel)', tool: 'scalpel', hand: 'mouse' } },
      { t: 5, type: 'skills.error', payload: { step: 'cut down to the breastbone', kind: 'cut away from the line' } },
      { t: 9, type: 'skills.step', payload: { step: 'chest: cut down to the breastbone (diathermy pen)', tool: 'diathermy pen', hand: 'mouse' } },
    ] as never[];
    const k = summariseTasks(ev);
    expect(k.procedure).toMatch(/Opening the chest with the instruments/);
    expect(k.completed.map((c) => c.name)).toEqual(['Cut the skin', 'Cut down to the breastbone']);
    expect(k.missed).toEqual(['Spread the breastbone', 'Lift the pericardium', 'Open the pericardium']);
    expect(k.incorrect).toBe(1);
  });
});

describe('time-out, voice requests and assessment mode', () => {
  it('understands spoken instrument requests, confirmations and the monitor', async () => {
    const { parseCommand } = await import('../src/surgical-suite/audio/listen');
    expect(parseCommand('Scalpel please')).toEqual({ kind: 'tool', tool: 'scalpel' });
    expect(parseCommand('can I have the needle holder')).toEqual({ kind: 'tool', tool: 'needleHolder' });
    expect(parseCommand('diathermy')).toEqual({ kind: 'tool', tool: 'diathermy' });
    expect(parseCommand('annuloplasty ring')).toEqual({ kind: 'tool', tool: 'ring' });
    expect(parseCommand('Confirmed.')).toEqual({ kind: 'confirm' });
    expect(parseCommand('check the monitor')?.kind).toBe('confirm');   // "check" confirms; "monitor" alone checks it
    expect(parseCommand('monitor')).toEqual({ kind: 'monitor' });
    expect(parseCommand('good morning')).toBeNull();
  });
  it('has the five WHO time-out items and reports a completed or skipped time-out', async () => {
    const { TIMEOUT_ITEMS } = await import('../src/surgical-suite/dialogue/timeout');
    const { lineById } = await import('../src/surgical-suite/dialogue/lines');
    expect(TIMEOUT_ITEMS).toHaveLength(5);
    for (const ti of TIMEOUT_ITEMS) expect(lineById(ti.line)).toBeTruthy();
    const { summariseTasks } = await import('../src/surgical-suite/reporting/report');
    const done = summariseTasks(TIMEOUT_ITEMS.map((ti, i) => ({ t: i + 1, type: 'timeout', payload: { item: i, text: ti.item } })) as never[]);
    expect(done.completed.map((c) => c.name)).toContain('WHO time-out');
    const skipped = summariseTasks([{ t: 1, type: 'timeout', payload: { item: 0, text: 'x' } }, { t: 2, type: 'timeout', payload: { item: -1, text: 'time out skipped', skipped: true } }] as never[]);
    expect(skipped.missed).toContain('WHO time-out');
  });
  it('labels an assessment-mode session', async () => {
    const { summariseTasks } = await import('../src/surgical-suite/reporting/report');
    const k = summariseTasks([{ t: 0, type: 'mode', payload: { mode: 'assessment' } }, { t: 1, type: 'stage', payload: { from: 'SCENARIO_SELECT', to: 'ANATOMY_EXAM' } }] as never[]);
    expect(k.procedure).toMatch(/assessment mode/);
  });
});

describe('heart workstation', () => {
  it('reports the operations started and finished on the workstation by name', async () => {
    const ev = [
      { t: 0, type: 'stage', payload: { from: 'ENTRY', to: 'TEAM_BRIEFING' } },
      { t: 5, type: 'station', payload: { action: 'heart to the workstation' } },
      { t: 9, type: 'station', payload: { action: 'started: avr' } },
      { t: 60, type: 'station', payload: { action: 'finished: avr' } },
    ] as never[];
    const r = buildReport({ id: 'x', createdAt: new Date(0).toISOString(), seed: 1, scenario: EXAM, events: ev, recording: { v: 1, numerics: [], strips: [], markers: [] } as never, endedAt: 70 });
    expect(r.feedback.join(' ')).toMatch(/Heart workstation: .*operations started: Aortic valve replacement; finished: Aortic valve replacement/);
  });
  it('sends the landing page and deep links to the workstation', async () => {
    const g = globalThis as unknown as { location?: unknown; history?: unknown };
    g.location ??= { hash: '', pathname: '/', search: '' }; g.history ??= { replaceState: () => {} };
    const { stationRequest, openStation } = await import('../src/surgical-suite/station/stationRequest');
    const { useSuiteRoute } = await import('../src/surgical-suite/route');
    openStation({ kind: 'proc', id: 'stent', surprise: false });
    expect(stationRequest.pending).toEqual({ kind: 'proc', id: 'stent', surprise: false });
    expect(useSuiteRoute.getState().open).toBe(true);
  });
});
