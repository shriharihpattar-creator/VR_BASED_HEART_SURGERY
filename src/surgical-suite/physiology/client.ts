// Main-thread side of the physiology worker. Waveform samples go straight into ring buffers (for the monitor and the
// heart model) and into the recorder; they never pass through React state. A playback cursor runs ~250 ms behind the
// newest sample so the sweep stays smooth despite 100 ms batches.
import type { ConditionId } from '../../engine/conditions';
import type { Numerics } from '../types';
import { FS } from './model';
import { isFromWorker, type ToWorker } from './protocol';
import { SuiteRecorder } from './recorder';

const RING = FS * 12;
const LAG = Math.round(FS * 0.25);
export const CHANNELS = ['ecg', 'abp', 'pleth', 'co2', 'cv', 'ca'] as const;
export type Channel = (typeof CHANNELS)[number];

export class PhysioClient {
  readonly rings: Record<Channel, Float32Array> = { ecg: new Float32Array(RING), abp: new Float32Array(RING), pleth: new Float32Array(RING), co2: new Float32Array(RING), cv: new Float32Array(RING), ca: new Float32Array(RING) };
  /** absolute index of the next sample to be written */
  written = 0;
  /** absolute (fractional) playback position */
  cursor = 0;
  numerics: Numerics | null = null;
  recorder = new SuiteRecorder();
  batches = 0;
  lastBatchAt = 0;
  paused = false;
  private worker: Worker | null = null;
  private playWall = 0; private playAt = 0;
  private listeners = new Set<(n: Numerics) => void>();

  start(seed: number, hr: number, cond: ConditionId) {
    this.stop();
    this.worker = new Worker(new URL('./physio.worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (e) => this.onMessage(e.data);
    this.worker.onerror = () => { this.lastBatchAt = -1; };
    this.send({ type: 'start', seed, hr, cond });
    this.lastBatchAt = performance.now();
  }

  private send(m: ToWorker) { this.worker?.postMessage(m); }

  private onMessage(m: unknown) {
    if (!isFromWorker(m)) return;
    if (m.type === 'numerics') { this.numerics = m.v; this.recorder.pushNumerics(m.v); for (const l of this.listeners) l(m.v); return; }
    if (m.type !== 'batch') return;
    const start = Math.round(m.t0 * FS);
    for (const ch of CHANNELS) { const src = m[ch], dst = this.rings[ch]; for (let i = 0; i < m.n; i++) dst[(start + i) % RING] = src[i]; }
    this.written = start + m.n;
    this.recorder.pushEcg(m.t0, m.ecg);
    this.batches++; this.lastBatchAt = performance.now();
    if (this.batches === 1) { this.cursor = Math.max(0, this.written - LAG); this.playAt = this.cursor; this.playWall = performance.now(); }
  }

  /** Advance the playback cursor with the wall clock (call once per frame); never passes the newest sample. */
  advance(now = performance.now()) {
    if (this.paused || !this.batches) return this.cursor;
    const want = this.playAt + ((now - this.playWall) / 1000) * FS;
    const max = this.written - 1;
    if (want > max) { this.cursor = max; this.playAt = max; this.playWall = now; }          // starved: wait
    else if (max - want > FS) { this.cursor = max - LAG; this.playAt = this.cursor; this.playWall = now; } // too far behind: catch up
    else this.cursor = want;
    return this.cursor;
  }

  sample(ch: Channel, abs: number) { return this.rings[ch][((Math.floor(abs) % RING) + RING) % RING]; }

  /** Seconds since the worker last sent samples (the monitor shows a "no signal" alarm after 2 s). */
  silentFor(now = performance.now()) { return this.lastBatchAt < 0 ? Infinity : (now - this.lastBatchAt) / 1000; }

  /** Session time (s) of the newest sample. */
  get t() { return this.written / FS; }

  onNumerics(f: (n: Numerics) => void) { this.listeners.add(f); return () => this.listeners.delete(f); }
  /** Scenario event: change the simulated condition (e.g. an arrhythmia, then back to normal). */
  setCondition(cond: ConditionId) { this.send({ type: 'setCond', cond }); }
  pause() { this.paused = true; this.send({ type: 'pause' }); }
  resume() { this.paused = false; this.playWall = performance.now(); this.playAt = this.cursor; this.lastBatchAt = performance.now(); this.send({ type: 'resume' }); }
  /** Back to a fresh session: no worker, empty buffers and recording. */
  reset() { this.stop(); this.recorder = new SuiteRecorder(); this.written = 0; this.cursor = 0; this.batches = 0; this.numerics = null; this.paused = false; for (const ch of CHANNELS) this.rings[ch].fill(0); }
  stop() { if (this.worker) { this.send({ type: 'stop' }); this.worker.terminate(); this.worker = null; } }
}
