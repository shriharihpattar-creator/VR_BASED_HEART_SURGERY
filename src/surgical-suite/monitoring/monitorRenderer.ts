// Patient monitor drawn into a 2D canvas (used as a CanvasTexture in the theatre): sweep-style traces with an erase bar,
// drawn incrementally outside React; numerics redrawn at ≤ 4 Hz. Colours follow common monitor conventions
// (ECG green, arterial pressure red, SpO₂ cyan, CO₂ yellow). Every frame is tagged SIMULATED.
import { monitorEvent } from './monitorEvent';
import type { Channel } from '../physiology/client';
import type { MonitorFeed } from './engineFeed';
import { FS } from '../physiology/model';

export const MON_W = 1024, MON_H = 640;
const TRACE_W = 720, WINDOW_S = 6, ERASE = 16;
const ROWS: { ch: Channel; label: string; color: string; range: (c: MonitorFeed) => [number, number] }[] = [
  { ch: 'ecg', label: 'II', color: '#39e75f', range: () => [-0.8, 1.6] },
  { ch: 'abp', label: 'ART', color: '#ff4d4d', range: () => [40, 170] },
  { ch: 'pleth', label: 'PLETH', color: '#36d6f5', range: () => [0, 1] }, // normalised below
  { ch: 'co2', label: 'CO₂', color: '#ffd23f', range: () => [0, 50] },
];
const TOP = 46, ROW_H = (MON_H - TOP - 40) / ROWS.length;

export class MonitorRenderer {
  readonly canvas: HTMLCanvasElement;
  private g: CanvasRenderingContext2D;
  private drawn = -1;          // last absolute sample drawn
  private last: (number | null)[] = ROWS.map(() => null);
  private lastNumAt = 0;
  private plethLo = 60; private plethHi = 120;
  constructor(private c: MonitorFeed) {
    this.canvas = document.createElement('canvas'); this.canvas.width = MON_W; this.canvas.height = MON_H;
    this.g = this.canvas.getContext('2d')!;
    this.clearAll();
  }

  private clearAll() {
    const g = this.g;
    g.fillStyle = '#050607'; g.fillRect(0, 0, MON_W, MON_H);
    g.fillStyle = '#0b0d10'; g.fillRect(TRACE_W, 0, MON_W - TRACE_W, MON_H);
    g.fillStyle = '#e8eaed'; g.font = '600 20px Inter Variable, system-ui, sans-serif'; g.textBaseline = 'middle';
    g.fillText('Simulated patient  ·  Bed 1', 16, 22);
    g.fillStyle = '#ffb020'; g.font = '700 16px Inter Variable, system-ui, sans-serif'; g.fillText('SIMULATED', TRACE_W - 108, 22);
    ROWS.forEach((r, i) => { g.fillStyle = r.color; g.font = '600 16px Inter Variable, system-ui, sans-serif'; g.fillText(r.label, 10, TOP + i * ROW_H + 14); });
    g.fillStyle = '#8a9099'; g.font = '13px Inter Variable, system-ui, sans-serif';
    g.fillText('Educational simulation — not clinically validated.', 16, MON_H - 18);
  }

  private y(row: number, v: number) {
    const [lo, hi] = ROWS[row].ch === 'pleth' ? [this.plethLo, this.plethHi] : ROWS[row].range(this.c);
    const k = Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
    return TOP + row * ROW_H + ROW_H * 0.9 - k * ROW_H * 0.8;
  }
  private x(abs: number) { return 40 + ((abs / FS) % WINDOW_S) / WINDOW_S * (TRACE_W - 52); }

  /** Draw everything new up to the playback cursor. Returns true if the canvas changed. */
  draw(now = performance.now()): boolean {
    const c = this.c, g = this.g, cur = Math.floor(c.cursor);
    let changed = false;
    if (c.batches && cur > this.drawn) {
      let from = Math.max(this.drawn + 1, cur - FS * WINDOW_S + 1);
      if (from > this.drawn + 1) this.last = ROWS.map(() => null);
      // pleth auto-scale from the last 4 s
      let lo = Infinity, hi = -Infinity;
      for (let a = cur - FS * 4; a <= cur; a += 5) { const v = c.sample('pleth', a); if (v < lo) lo = v; if (v > hi) hi = v; }
      if (hi - lo > 1) { this.plethLo += (lo - 2 - this.plethLo) * 0.2; this.plethHi += (hi + 2 - this.plethHi) * 0.2; }
      g.lineWidth = 2.2; g.lineJoin = 'round';
      for (; from <= cur; from++) {
        const x = this.x(from), px = this.x(from - 1), wrapped = x < px;
        // erase bar ahead of the sweep
        g.fillStyle = '#050607'; g.fillRect(Math.floor(x) + 1, TOP - 4, ERASE, MON_H - TOP - 36);
        ROWS.forEach((r, i) => {
          const y = this.y(i, c.sample(r.ch, from)), ly = this.last[i];
          if (ly != null && !wrapped) { g.strokeStyle = r.color; g.beginPath(); g.moveTo(px, ly); g.lineTo(x, y); g.stroke(); }
          this.last[i] = y;
        });
      }
      this.drawn = cur; changed = true;
    }
    if (now - this.lastNumAt > 250) { this.numerics(now); this.lastNumAt = now; changed = true; }
    return changed;
  }

  private numerics(now: number) {
    const g = this.g, n = this.c.numerics, X = TRACE_W + 18;
    g.fillStyle = '#0b0d10'; g.fillRect(TRACE_W, 40, MON_W - TRACE_W, MON_H - 80);
    const silent = this.c.batches > 0 && this.c.silentFor(now) > 2 && !this.c.paused;
    const big = (label: string, value: string, unit: string, color: string, y: number, size = 64) => {
      g.fillStyle = color; g.font = '600 15px Inter Variable, system-ui, sans-serif'; g.fillText(label, X, y);
      g.font = `600 ${size}px Inter Variable, system-ui, sans-serif`; g.fillText(value, X, y + size * 0.62);
      g.font = '500 14px Inter Variable, system-ui, sans-serif'; g.fillStyle = '#9aa1ab'; g.fillText(unit, X + 150, y);
    };
    const dash = (x: number | null | undefined) => (x == null ? '—' : String(x));
    big('HR', dash(n?.hr), 'bpm', '#39e75f', 70);
    big('ART', n ? `${dash(n.sbp)}/${dash(n.dbp)}` : '—', `(${n ? n.map : '—'}) mmHg`, '#ff4d4d', 175, 50);
    big('SpO₂', dash(n?.spo2), '%', '#36d6f5', 265);
    big('EtCO₂', dash(n?.etco2), `RR ${n?.rr ?? '—'}`, '#ffd23f', 370, 50);
    big('TEMP', n ? n.temp.toFixed(1) : '—', '°C', '#e8eaed', 460, 40);
    g.fillStyle = '#c9ced6'; g.font = '500 15px Inter Variable, system-ui, sans-serif';
    g.fillText(n?.rhythm ?? 'Waiting for signal…', X, 548);
    // patient status and the latest scenario event (simulated)
    if (monitorEvent.text) {
      g.fillStyle = monitorEvent.alarm ? '#b3261e' : '#1f5f3a'; g.fillRect(16, 32, 520, 30);
      g.fillStyle = '#fff'; g.font = '700 16px Inter Variable, system-ui, sans-serif'; g.fillText(monitorEvent.text, 26, 53);
    }
    if (silent || this.c.paused) {
      g.fillStyle = silent ? '#d93025' : '#3c4043'; g.fillRect(TRACE_W - 430, 8, 310, 30);
      g.fillStyle = '#fff'; g.font = '700 15px Inter Variable, system-ui, sans-serif';
      g.fillText(silent ? 'NO SIGNAL: simulation not responding' : 'PAUSED', TRACE_W - 420, 23);
    } else { g.fillStyle = '#050607'; g.fillRect(TRACE_W - 430, 8, 310, 30); }
  }
}
