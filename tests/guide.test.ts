import { describe, expect, it } from 'vitest';
import { PROCEDURES } from '../src/procedures/defs';
import { splitStep } from '../src/procedures/guide';

describe('the learning board: one instruction at a time', () => {
  it('takes the instrument out of the sentence', () => {
    const g = splitStep('Take the scissors and cut along the dotted line on the aorta, from the first mark to the last. Stay on the line.', 'scissors');
    expect(g).toEqual({ take: 'scissors', main: 'Cut along the dotted line on the aorta, from the first mark to the last.', tip: 'Stay on the line.' });
    expect(splitStep('Take the guidewire. Push it up the aorta.', 'guidewire').main).toBe('Push it up the aorta.');
    expect(splitStep('Take the clamp off the aorta. Warm blood returns.', null).main).toBe('Take the clamp off the aorta.');
  });
  it('gives every step of every procedure an action, never "take" twice, and loses no sentence', () => {
    for (const p of Object.values(PROCEDURES)) for (const s of p.steps) {
      const g = splitStep(s.text, s.tool ?? null), all = `${g.main} ${g.tip}`;
      expect(g.main.length, `${p.id}: ${s.text}`).toBeGreaterThan(5);
      if (s.tool) expect(g.main, p.id).not.toMatch(/^Take the .*(\.|,| and )/);
      for (const w of s.text.replace(/[^\w\s-]/g, ' ').split(/\s+/).slice(-3)) expect(all.toLowerCase(), `${p.id}: ${s.text}`).toContain(w.toLowerCase());
    }
  });
});
