// Session recording, which the report reads exclusively:
//  - numerics at 1 Hz for the whole session;
//  - full-resolution ECG strips: the first 30 s (baseline), ±10 s around every marked event, 10 s every minute,
//    and the last 30 s before the session ended;
//  - strips stored as Int16 delta codes of the signal quantised to 1 µV (exact to ±0.5 µV after decoding).
import type { Numerics } from '../types';
import { FS } from './model';

export const UV = 1000; // codes per mV
const RING_S = 30;
const MAX_STRIPS = 120;

export type StripKind = 'baseline' | 'event' | 'periodic' | 'end';
export interface Strip { kind: StripKind; label: string; t0: number; fs: number; n: number; codes: Int16Array }
export interface Marker { t: number; label: string }
export interface Recording { v: 1; fs: number; numerics: Numerics[]; strips: Strip[]; markers: Marker[]; samples: number }

/** Quantise to 1 µV and delta-code. Deltas beyond Int16 are clamped (never reached by a ±5 mV ECG at 250 Hz). */
export function encodeDelta(x: ArrayLike<number>): Int16Array {
  const out = new Int16Array(x.length); let prev = 0;
  for (let i = 0; i < x.length; i++) {
    const q = Math.round(x[i] * UV); let d = q - prev;
    if (d > 32767) d = 32767; else if (d < -32768) d = -32768;
    out[i] = d; prev += d;
  }
  return out;
}
export function decodeDelta(codes: ArrayLike<number>): Float32Array {
  const out = new Float32Array(codes.length); let acc = 0;
  for (let i = 0; i < codes.length; i++) { acc += codes[i]; out[i] = acc / UV; }
  return out;
}

interface Pending { kind: StripKind; label: string; start: number; end: number } // absolute sample indices

export class SuiteRecorder {
  readonly numerics: Numerics[] = [];
  readonly strips: Strip[] = [];
  readonly markers: Marker[] = [];
  private ring = new Float32Array(RING_S * FS);
  private total = 0; // samples seen
  private pending: Pending[] = [{ kind: 'baseline', label: 'Baseline (first 30 s)', start: 0, end: RING_S * FS }];
  private nextPeriodic = 60 * FS;

  get samples() { return this.total; }
  get seconds() { return this.total / FS; }

  pushNumerics(v: Numerics) { const last = this.numerics[this.numerics.length - 1]; if (!last || Math.floor(v.t) > Math.floor(last.t)) this.numerics.push(v); }

  pushEcg(t0: number, ecg: ArrayLike<number>) {
    // samples must arrive in order; a gap (t0 ahead) is filled with the last value so time stays exact
    const start = Math.round(t0 * FS);
    if (start < this.total) return; // duplicate batch
    const last = this.total ? this.ring[(this.total - 1) % this.ring.length] : 0;
    while (this.total < start) this.write(last);
    for (let i = 0; i < ecg.length; i++) this.write(ecg[i]);
  }

  private write(v: number) {
    this.ring[this.total % this.ring.length] = v; this.total++;
    if (this.total >= this.nextPeriodic) {
      this.pending.push({ kind: 'periodic', label: `Minute ${Math.round(this.nextPeriodic / FS / 60)}`, start: this.total, end: this.total + 10 * FS });
      this.nextPeriodic += 60 * FS;
    }
    if (this.pending.length && this.pending.some((p) => p.end <= this.total)) this.flush(false);
  }

  /** Mark an event: keeps the ECG from 10 s before to 10 s after it. */
  mark(t: number, label: string) {
    this.markers.push({ t, label });
    const at = Math.round(t * FS);
    this.pending.push({ kind: 'event', label, start: Math.max(0, at - 10 * FS), end: at + 10 * FS });
  }

  private cut(start: number, end: number): Int16Array | null {
    const from = Math.max(start, this.total - this.ring.length), to = Math.min(end, this.total);
    if (to - from < FS) return null; // under a second: nothing useful
    const x = new Float32Array(to - from);
    for (let i = from; i < to; i++) x[i - from] = this.ring[i % this.ring.length];
    return encodeDelta(x);
  }

  private flush(all: boolean) {
    const keep: Pending[] = [];
    for (const p of this.pending) {
      if (!all && p.end > this.total) { keep.push(p); continue; }
      const from = Math.max(p.start, this.total - this.ring.length);
      const codes = this.cut(p.start, p.end);
      if (codes && this.strips.length < MAX_STRIPS) this.strips.push({ kind: p.kind, label: p.label, t0: from / FS, fs: FS, n: codes.length, codes });
    }
    this.pending = keep;
  }

  /** End of session: close open strips and keep the last 30 s. */
  finish(): Recording {
    this.flush(true);
    const codes = this.cut(this.total - RING_S * FS, this.total);
    if (codes) this.strips.push({ kind: 'end', label: 'End of session (last 30 s)', t0: Math.max(0, this.total - RING_S * FS) / FS, fs: FS, n: codes.length, codes });
    return { v: 1, fs: FS, numerics: [...this.numerics], strips: [...this.strips], markers: [...this.markers], samples: this.total };
  }
}
