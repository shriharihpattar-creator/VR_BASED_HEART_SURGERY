// Seeded cases are reproducible and bounded; the adaptive picker follows its stated rules.
import { describe, expect, it } from 'vitest';
import { generateCase, adaptiveCase, storyFor, rng, TIME_LIMIT_RANGE, type HistoryItem } from '../src/training/cases';
import { CASES } from '../src/engine/conditions';

describe('seeded cases', () => {
  it('the same seed gives the same case', () => { expect(generateCase(12345)).toEqual(generateCase(12345)); });
  it('different seeds vary the case', () => { expect(new Set(Array.from({ length: 40 }, (_, i) => generateCase(i + 1).condition)).size).toBeGreaterThan(4); });
  it('rates, ages and time limits stay in bounds', () => {
    for (let i = 1; i < 500; i++) for (const level of [1, 2, 3] as const) {
      const c = generateCase(i * 7919, { level });
      expect(c.sinusRate).toBeGreaterThanOrEqual(60); expect(c.sinusRate).toBeLessThanOrEqual(120);
      expect(c.patient.age).toBeGreaterThanOrEqual(16); expect(c.patient.age).toBeLessThanOrEqual(90);
      if (level === 1) { expect(c.timeLimit).toBeNull(); expect(c.surprise).toBe(false); }
      else { expect(c.timeLimit!).toBeGreaterThanOrEqual(TIME_LIMIT_RANGE[0]); expect(c.timeLimit!).toBeLessThanOrEqual(TIME_LIMIT_RANGE[1]); }
    }
  });
  it('the story keeps its clinical part and uses this patient', () => {
    const c = generateCase(99, { condition: 'mi' });
    expect(storyFor(c)).toContain(`${c.patient.age}-year-old ${c.patient.sex}`);
    expect(storyFor(c)).toContain(CASES.mi.story.replace(/^\d+-year-old (woman|man)/, '').trim().slice(0, 20));
  });
  it('the generator is a fixed sequence', () => { const r = rng(1); expect([r(), r()].map((x) => x.toFixed(6))).toEqual((() => { const q = rng(1); return [q(), q()].map((x) => x.toFixed(6)); })()); });
});

describe('adaptive difficulty', () => {
  const h = (o: Partial<HistoryItem>): HistoryItem => ({ condition: 'mi', solved: true, score: 90, overall: 4.6, complications: 0, level: 2, date: '2026-12-01', weakest: null, ...o });
  it('starts at level 2 with a condition not tried yet', () => { const c = adaptiveCase([], 5); expect(c.level).toBe(2); expect(c.reason).toMatch(/not tried yet/); });
  it('three strong clean results move up a level', () => {
    expect(adaptiveCase([h({ date: '1' }), h({ date: '2' }), h({ date: '3' })], 5).level).toBe(3);
  });
  it('two unsolved in a row move down a level', () => {
    expect(adaptiveCase([h({ date: '3', solved: false, overall: 3.5 }), h({ date: '2', solved: false, overall: 3.5 })], 5).level).toBe(1);
  });
  it('a complication keeps the level', () => { expect(adaptiveCase([h({ complications: 1 }), h({ date: '2' }), h({ date: '3' })], 5).level).toBe(2); });
  it('when every condition was tried, the lowest best score comes next', () => {
    const all = Object.keys(CASES).map((k, i) => h({ condition: k, score: k === 'af' ? 20 : 90, date: String(i) }));
    expect(adaptiveCase(all, 5).condition).toBe('af');
  });
  it('is deterministic for a history and a seed', () => { const l = [h({})]; expect(adaptiveCase(l, 77)).toEqual(adaptiveCase(l, 77)); });
});
