// Checks the simulated vital signs against textbook adult physiology.
import { describe, expect, it } from 'vitest';
import { Engine } from '../src/engine/engine';
import { beatTiming, type HeartState } from '../src/engine/physiology';
import { ecgValue } from '../src/engine/ecg';

const base: HeartState = { cond: 'normal', treated: false, hr: 72, speed: 1, paused: false };
function run(s: HeartState, seconds = 40, mi = 1) {
  const e = new Engine(); e.miLevel = mi;
  for (let i = 0; i < seconds * 60; i++) e.step(1 / 60, s);
  return { e, v: e.vitals(s) };
}
const normal = run(base).v;

describe('normal adult at rest', () => {
  it('reads about 120/80, MAP between diastolic and systolic, CO about 5 L/min', () => {
    expect(normal.hr).toBeCloseTo(72, 0);
    expect(normal.sbp!).toBeGreaterThan(110); expect(normal.sbp!).toBeLessThan(130);
    expect(normal.dbp!).toBeGreaterThan(70); expect(normal.dbp!).toBeLessThan(86);
    expect(normal.map).toBeGreaterThan(normal.dbp!); expect(normal.map).toBeLessThan(normal.sbp!);
    expect(normal.co).toBeGreaterThan(4.5); expect(normal.co).toBeLessThan(6);
    expect(normal.sv).toBeGreaterThan(60); expect(normal.sv).toBeLessThan(85);
    expect(normal.ef).toBeGreaterThan(0.55); expect(normal.ef).toBeLessThan(0.7);
    expect(normal.spo2!).toBeGreaterThan(96);
  });
  it('shows exactly the heart rate the student sets', () => {
    for (const hr of [50, 100, 150]) expect(run({ ...base, hr }, 25).v.hr).toBeCloseTo(hr, 0);
  });
  it('fast pacing lowers stroke volume and raises cardiac output only modestly', () => {
    const fast = run({ ...base, hr: 150 }).v;
    expect(fast.sv).toBeLessThan(normal.sv * 0.7);
    expect(fast.co).toBeGreaterThan(normal.co); expect(fast.co).toBeLessThan(normal.co * 1.35);
  });
  it('slow rate widens the pulse pressure', () => {
    const slow = run({ ...base, hr: 40 }).v;
    expect(slow.sbp! - slow.dbp!).toBeGreaterThan(normal.sbp! - normal.dbp! + 10);
  });
});

describe('beat timing', () => {
  it('shortens diastole far more than systole as the rate rises (QT by Bazett)', () => {
    const a = beatTiming(1.0, 'normal'), b = beatTiming(0.4, 'normal');
    expect(b.tSLc / b.T).toBeGreaterThan(a.tSLc / a.T);
    expect(b.qt).toBeLessThan(a.qt); expect(a.qt).toBeCloseTo(0.4, 2);
  });
  it('has a QRS about 80-100 ms wide', () => {
    const b = beatTiming(60 / 72, 'normal'); let first = -1, last = -1;
    for (let t = 0; t < b.T; t += 0.001) if (Math.abs(ecgValue(t, b, 0, 'normal')) > 0.05 && t > b.q0 - 0.02 && t < b.q0 + 0.15) { if (first < 0) first = t; last = t; }
    expect(last - first).toBeGreaterThan(0.06); expect(last - first).toBeLessThan(0.11);
  });
});

describe('conditions', () => {
  it('heart attack: lower pressure, faster rate, low ejection fraction; recovers after a stent', () => {
    const mi = run({ ...base, cond: 'mi' }).v;
    expect(mi.sbp!).toBeLessThan(normal.sbp! - 8); expect(mi.hr!).toBeGreaterThan(80); expect(mi.ef).toBeLessThan(0.45);
    const fixed = run({ ...base, cond: 'mi', treated: true }, 40, 0).v;
    expect(fixed.sbp!).toBeGreaterThan(110); expect(fixed.ef).toBeGreaterThan(0.55);
  });
  it('narrow aortic valve: big gradient and narrow pulse pressure', () => {
    const as = run({ ...base, cond: 'as' }).v;
    expect(as.gradient).toBeGreaterThan(60); expect(as.lvsp).toBeGreaterThan(as.sbp! + 60);
    expect(as.sbp! - as.dbp!).toBeLessThan(normal.sbp! - normal.dbp!);
  });
  it('hole in the heart: lungs get more flow than the body', () => {
    expect(run({ ...base, cond: 'vsd' }).v.qpqs).toBeGreaterThan(1.5);
  });
  it('atrial fibrillation: fast and irregularly irregular', () => {
    const { e, v } = run({ ...base, cond: 'af' });
    expect(v.hr!).toBeGreaterThan(90);
    const rr = e.clock.rr; const m = rr.reduce((a, x) => a + x, 0) / rr.length;
    const sd = Math.sqrt(rr.reduce((a, x) => a + (x - m) ** 2, 0) / rr.length);
    expect(sd / m).toBeGreaterThan(0.1);
  });
  it('ventricular fibrillation: no pulse, pressure falls within seconds, no oximeter reading', () => {
    const v = run({ ...base, cond: 'vf' }, 10).v;
    expect(v.pulse).toBe(false); expect(v.hr).toBeNull(); expect(v.spo2).toBeNull(); expect(v.map).toBeLessThan(15);
  });
});
