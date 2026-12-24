// Comfort settings, the vignette rule, the frame-time log and the motion-sickness adjustment.
import { describe, expect, it } from 'vitest';
import { parseComfort, DEFAULT_COMFORT, vignetteTarget, easeVignette, comfortPulse, motion, fmsAdjust, clampFms, VIGNETTE_STRENGTH } from '../src/vr/comfort';
import { FrameStats } from '../src/vr/frameStats';

describe('comfort settings', () => {
  it('missing or damaged settings fall back to the defaults', () => {
    expect(parseComfort(null)).toEqual(DEFAULT_COMFORT);
    expect(parseComfort('not json')).toEqual(DEFAULT_COMFORT);
    expect(parseComfort(JSON.stringify({ vignette: 'max', snapDeg: 33, seatedOffset: 'x' }))).toEqual(DEFAULT_COMFORT);
  });
  it('valid settings round-trip; the seated offset is clamped', () => {
    const c = parseComfort(JSON.stringify({ vignette: 'strong', seated: true, seatedOffset: 5, snapDeg: 45, perfOverlay: true }));
    expect(c).toMatchObject({ vignette: 'strong', seated: true, seatedOffset: 0.8, snapDeg: 45, perfOverlay: true });
    expect(parseComfort(JSON.stringify(c))).toEqual(c);
  });
});

describe('vignette', () => {
  it('shows only during guided moves or a pulse, at the mode strength', () => {
    motion.pulseUntil = 0;
    expect(vignetteTarget('on', false, 10)).toBe(0);
    expect(vignetteTarget('on', true, 10)).toBe(VIGNETTE_STRENGTH.on);
    expect(vignetteTarget('off', true, 10)).toBe(0);
    comfortPulse(10, 1.2);
    expect(vignetteTarget('strong', false, 10.5)).toBe(VIGNETTE_STRENGTH.strong);
    expect(vignetteTarget('strong', false, 11.3)).toBe(0);
  });
  it('fades in fast and out slowly', () => {
    let l = 0; for (let i = 0; i < 9; i++) l = easeVignette(l, 0.6, 1 / 60);
    expect(l).toBeGreaterThan(0.3);
    let o = 0.6; for (let i = 0; i < 9; i++) o = easeVignette(o, 0, 1 / 60);
    expect(o).toBeGreaterThan(0.3);
  });
});

describe('Fast Motion Sickness adjustment', () => {
  it('a high rating or a large rise turns the vignette up one level', () => {
    expect(fmsAdjust('off', null, 3)).toBeNull();
    expect(fmsAdjust('off', null, 10)?.mode).toBe('on');
    expect(fmsAdjust('on', 2, 8)?.mode).toBe('strong');
    expect(fmsAdjust('strong', 2, 15)).toBeNull();
    expect(fmsAdjust('on', null, null)).toBeNull();
    expect(fmsAdjust('off', 12, null)?.reason).toMatch(/12\/20/);
  });
  it('ratings are whole numbers from 0 to 20', () => {
    expect(clampFms(-3)).toBe(0); expect(clampFms(25)).toBe(20); expect(clampFms(7.6)).toBe(8);
  });
});

describe('frame-time log', () => {
  it('summarises the rolling window and the whole attempt', () => {
    const f = new FrameStats();
    for (let i = 0; i < 100; i++) f.push(i < 90 ? 11.1 : 30);
    const s = f.summary(90)!;
    expect(s.frames).toBe(100); expect(s.p50).toBeCloseTo(11.1, 1); expect(s.p95).toBe(30); expect(s.slowShare).toBe(0.1);
    const a = f.attemptSummary(90)!;
    expect(a.frames).toBe(100); expect(a.p50).toBe(11.5); expect(a.p95).toBe(30.5); expect(a.slowShare).toBe(0.1);
    f.resetAttempt(); expect(f.attemptSummary()).toBeNull(); expect(f.summary()!.frames).toBe(100);
  });
  it('ignores pauses and unknown target rates stay unknown', () => {
    const f = new FrameStats(); f.push(0); f.push(5000); f.push(16.7);
    expect(f.count).toBe(1); expect(f.summary()!.targetHz).toBeNull(); expect(f.summary()!.slowShare).toBeNull();
  });
  it('the ring buffer keeps the last 900 frames', () => {
    const f = new FrameStats(); for (let i = 0; i < 2000; i++) f.push(10); expect(f.count).toBe(900);
  });
});
