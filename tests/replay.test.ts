// Action logs replay deterministically; damaged logs and logs from another step-list version are refused or
// reported, never silently misread; the scripted reference completes every procedure.
import { describe, expect, it } from 'vitest';
import { ProcedureRun } from '../src/procedures/runtime';
import { TREATMENTS } from '../src/engine/conditions';
import { ActionLogger } from '../src/replay/drive';
import { scriptedReference, REFERENCE_LABEL } from '../src/replay/reference';
import { replay, checkLog } from '../src/replay/replay';
import { REPLAY_VERSION, type ActionLog } from '../src/replay/types';
import { procedureVersion } from '../src/assessment/version';
import { geo } from './helpers';

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

describe('scripted reference', () => {
  it.each(TREATMENTS.map(([t]) => t))('%s: completes with no errors and is labelled', (id) => {
    const r = scriptedReference(id, geo);
    expect(r.metrics.solved).toBe(true);
    expect(r.metrics.totals.wrong).toBe(0);
    expect(r.metrics.totals.complications).toBe(0);
    expect(r.label).toBe(REFERENCE_LABEL);
    expect(r.log.source).toBe('scripted-reference');
    expect(r.log.procedureVersion).toBe(procedureVersion(id));
  });
  it('is deterministic: two references are byte-identical', () => {
    expect(JSON.stringify(scriptedReference('clip', geo))).toBe(JSON.stringify(scriptedReference('clip', geo)));
  });
  it('a surprise drill reference rescues the patient', () => {
    const r = scriptedReference('stent', geo, { surprise: true });
    expect(r.log.surprise).toBe('vf');
    expect(r.metrics.surprise?.rescueS).not.toBeNull();
  });
});

describe('replay', () => {
  it.each(['stent', 'tavr', 'avr', 'drain', 'pfa'] as const)('%s: replaying the JSON log reproduces the run exactly', (id) => {
    const ref = scriptedReference(id, geo);
    const r = replay(clone(ref.log), geo);
    expect(r.ok).toBe(true); if (!r.ok) return;
    expect(r.identical).toBe(true);
    expect(r.missing).toEqual([]); expect(r.extra).toEqual([]);
    expect(r.run.solved).toBe(true);
    expect(JSON.stringify(r.metrics)).toBe(JSON.stringify(ref.metrics));
  });

  it('replays a student-style log with uneven frame times, wrong actions and a hint exactly', () => {
    const run = new ProcedureRun('stent', geo, () => {});
    const L = new ActionLogger(run, { seed: 42, surprise: null, fluid: 0, source: 'student' });
    L.act({ a: 'pick', target: 'pads' }); // wrong tool
    L.act({ a: 'hint', free: 0 });
    const dts = [0.0161, 0.0172, 0.0168, 0.0334, 0.0101];
    for (let k = 0; k < 400; k++) L.frame(dts[k % dts.length], 0, false, 0, 0);
    L.act({ a: 'pick', target: 'sheath' }); L.act({ a: 'click', target: 'accessArtery' }); L.act({ a: 'pick', target: 'guidewire' });
    for (let k = 0; k < 900 && run.i === 1; k++) L.frame(dts[k % dts.length], 1, false, dts[k % dts.length], 0);
    const log = clone(L.log());
    expect(log.seed).toBe(42);
    const r = replay(log, geo);
    expect(r.ok).toBe(true); if (!r.ok) return;
    expect(r.identical).toBe(true);
    expect(r.run.i).toBe(run.i); expect(r.run.wrong).toBe(run.wrong); expect(r.run.hints).toBe(run.hints);
    expect(r.run.t).toBeCloseTo(run.t, 9);
    expect(r.run.d.dev?.tip).toBe(run.d.dev?.tip);
  });

  it('reports missing events when the log claims something the replay does not reproduce', () => {
    const log = clone(scriptedReference('stent', geo).log);
    log.events.push([1, 'complication', 'A complication that never happened.']);
    const r = replay(log, geo);
    expect(r.ok && r.missing).toEqual(['complication: A complication that never happened.']);
    expect(r.ok && r.identical).toBe(false);
  });

  it('reports what is missing when actions were lost (truncated log)', () => {
    const log = clone(scriptedReference('stent', geo).log);
    log.actions = log.actions.slice(0, Math.floor(log.actions.length / 2));
    const r = replay(log, geo);
    expect(r.ok).toBe(true); if (!r.ok) return;
    expect(r.run.done).toBe(false);
    expect(r.missing.length).toBeGreaterThan(0);
  });

  it('refuses a log recorded on another version of the step list', () => {
    const log = clone(scriptedReference('stent', geo).log); log.procedureVersion = 'deadbeef';
    const r = replay(log, geo);
    expect(r.ok).toBe(false); expect(!r.ok && r.error).toBe('version-mismatch');
  });

  it('refuses other log formats, versions and procedures', () => {
    const good = clone(scriptedReference('stent', geo).log);
    expect(checkLog(null).ok).toBe(false);
    expect(checkLog({ ...good, format: 'other' })).toMatchObject({ ok: false, error: 'bad-format' });
    expect(checkLog({ ...good, version: REPLAY_VERSION + 1 })).toMatchObject({ ok: false, error: 'unsupported-version' });
    expect(checkLog({ ...good, procedure: 'nope' } as unknown as ActionLog)).toMatchObject({ ok: false, error: 'unknown-procedure' });
  });
});
