import { describe, expect, it } from 'vitest';
import { BeatClock, beatTiming, flowSpeed, type HeartState } from '../src/engine/physiology';
import { ecgValue } from '../src/engine/ecg';
import { scoreCase } from '../src/engine/conditions';

const base: HeartState = { cond: 'normal', treated: false, hr: 72, speed: 1, paused: false };

describe('beat clock', () => {
  it('runs one beat in 60/HR seconds', () => {
    const c = new BeatClock(); c.reset(base);
    expect(c.T).toBeCloseTo(60 / 72, 5);
  });
  it('closes the AV valves during ventricular squeeze and opens the outflow valves', () => {
    const c = new BeatClock(); c.reset(base);
    const b = c.timing;
    let o = c.step((b.tSLo + b.tSLc) / 2, base);
    expect(o.ph).toBeGreaterThan(0.25); expect(o.ph).toBeLessThan(0.4);
    expect(o.avOpen).toBeLessThan(0.05);
    expect(o.aorticOpen).toBeGreaterThan(0.9);
    expect(o.cv).toBeGreaterThan(0.9);
    o = c.step(c.T * 0.85 - c.t, base); // late diastole: filling
    expect(o.avOpen).toBeGreaterThan(0.95);
    expect(o.aorticOpen).toBeLessThan(0.05);
  });
  it('limits the aortic valve to 30% in aortic stenosis, and restores it after treatment', () => {
    const s = { ...base, cond: 'as' as const };
    const c = new BeatClock(); c.reset(s);
    const mid = (b: ReturnType<typeof beatTiming>) => (b.tSLo + b.tSLc) / 2;
    expect(c.step(mid(c.timing), s).aorticOpen).toBeCloseTo(0.3, 1);
    const t = { ...s, treated: true }; const c2 = new BeatClock(); c2.reset(t);
    expect(c2.step(mid(c2.timing), t).aorticOpen).toBeGreaterThan(0.9);
  });
  it('emits lub then dub once per beat and nothing while paused', () => {
    const c = new BeatClock(); c.reset(base);
    const ev: string[] = [];
    for (let i = 0; i < 100; i++) ev.push(...c.step(0.0083, base).events);
    expect(ev.filter((e) => e === 'lub').length).toBe(1);
    expect(ev.filter((e) => e === 'dub').length).toBe(1);
    expect(c.step(0.5, { ...base, paused: true }).events.length).toBe(0);
  });
  it('has no organised contraction in ventricular fibrillation', () => {
    const s = { ...base, cond: 'vf' as const }; const c = new BeatClock(); c.reset(s);
    const o = c.step(0.3, s); expect(o.cv).toBeLessThan(0.1); expect(o.qv).toBe(1); expect(o.events).not.toContain('lub');
  });
});

describe('ECG', () => {
  const b = beatTiming(60 / 72, 'normal');
  it('has a tall R wave and a P wave in sinus rhythm', () => {
    expect(ecgValue(b.q0 + 0.035, b, 0, 'normal')).toBeGreaterThan(1);
    expect(ecgValue(0.045, b, 0, 'normal')).toBeGreaterThan(0.1);
  });
  it('has no P wave in atrial fibrillation and ST elevation in heart attack', () => {
    const a = beatTiming(60 / 72, 'af');
    expect(Math.abs(ecgValue(0.045, a, 0, 'af'))).toBeLessThan(0.1);
    expect(ecgValue(b.q0 + 0.15, b, 0, 'mi')).toBeGreaterThan(ecgValue(b.q0 + 0.15, b, 0, 'normal') + 0.3);
  });
});

describe('blood flow and scoring', () => {
  it('stops blood crossing the AV valve during systole', () => {
    expect(flowSpeed(1, 0.3, 'normal')).toBe(0);
    expect(flowSpeed(1, 0.8, 'normal')).toBeGreaterThan(0);
    expect(flowSpeed(3, 0.3, 'normal')).toBeGreaterThan(flowSpeed(3, 0.8, 'normal'));
  });
  it('scores a clean fast case 100 and penalises mistakes', () => {
    expect(scoreCase({ wrongDiagnoses: 0, wrongTreatments: 0, hints: 0, secondsToDiagnosis: 30 })).toBe(100);
    expect(scoreCase({ wrongDiagnoses: 1, wrongTreatments: 1, hints: 1, secondsToDiagnosis: 30 })).toBe(67);
  });
});
