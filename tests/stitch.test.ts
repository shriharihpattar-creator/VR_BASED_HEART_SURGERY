import { describe, it, expect } from 'vitest';
import { stitchPieces } from '../src/body/stitch';

describe('stitchPieces', () => {
  it('closes a small gap between two pieces and leaves a hole inside one piece alone', () => {
    // piece A: a quad from y 0 to 1; piece B: a quad from y 1.004 to 2 (a 4 mm crack)
    const pos = new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 1.004, 0, 1, 1.004, 0, 1, 2, 0, 0, 2, 0]);
    const idx = [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7];
    const n = stitchPieces(pos, idx, () => true, 0.006);
    expect(n).toBe(4);
    expect(pos[3 * 3 + 1]).toBeCloseTo(1.002, 6); expect(pos[4 * 3 + 1]).toBeCloseTo(1.002, 6);
    expect(pos[0 * 3 + 1]).toBe(0);
  });
  it('does nothing when the gap is wider than the limit', () => {
    const pos = new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 1.02, 0, 1, 1.02, 0, 1, 2, 0, 0, 2, 0]);
    expect(stitchPieces(pos, [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7], () => true, 0.006)).toBe(0);
  });
});
