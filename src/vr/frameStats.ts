// Frame-time log: the last N frame times in a fixed ring buffer (no allocation per frame), summarised on demand.
// Times come from the render loop (requestAnimationFrame, or the XR session's frame loop in VR). They show how
// long frames took in the browser; they are not GPU timings. The headset's target refresh rate is read from
// XRSession.frameRate when the browser exposes it, otherwise it is unknown.
export const FRAME_LOG = 900; // ~15 s at 60 Hz, 10 s at 90 Hz
const HIST_MS = 0.5, HIST_BINS = 250;

export class FrameStats {
  private buf = new Float32Array(FRAME_LOG);
  private n = 0; private i = 0;
  /** Target refresh rate of the XR session (Hz), when exposed; null = unknown. */
  xrFrameRate: number | null = null;

  // whole-attempt histogram: 0.5 ms bins up to 125 ms (the last bin holds everything longer)
  private hist = new Uint32Array(HIST_BINS);
  private hn = 0; private hsum = 0;

  push(ms: number) {
    if (!(ms > 0) || ms > 1000) return; // pauses (tab hidden) are not frames
    this.buf[this.i] = ms; this.i = (this.i + 1) % FRAME_LOG; if (this.n < FRAME_LOG) this.n++;
    this.hist[Math.min(HIST_BINS - 1, (ms / HIST_MS) | 0)]++; this.hn++; this.hsum += ms;
  }

  /** Start a new attempt's histogram (the rolling window is kept for the overlay). */
  resetAttempt() { this.hist.fill(0); this.hn = 0; this.hsum = 0; }

  /** Summary of every frame since resetAttempt(); percentiles to the 0.5 ms bin (upper edge). */
  attemptSummary(targetHz?: number | null): FrameSummary | null {
    if (!this.hn) return null;
    const at = (p: number) => { const k = Math.ceil(p * this.hn); let c = 0; for (let b = 0; b < HIST_BINS; b++) { c += this.hist[b]; if (c >= k) return (b + 1) * HIST_MS; } return HIST_BINS * HIST_MS; };
    const hz = targetHz ?? this.xrFrameRate ?? null;
    let slow: number | null = null;
    if (hz) { const lim = 1.5 * (1000 / hz); let c = 0; for (let b = 0; b < HIST_BINS; b++) if (b * HIST_MS >= lim) c += this.hist[b]; slow = Math.round((c / this.hn) * 1000) / 1000; }
    const r = (v: number) => Math.round(v * 10) / 10;
    return { frames: this.hn, p50: at(0.5), p95: at(0.95), p99: at(0.99), fps: r(1000 / (this.hsum / this.hn)), targetHz: hz, slowShare: slow };
  }
  clear() { this.n = 0; this.i = 0; }
  get count() { return this.n; }

  /** Percentiles in ms, mean frames per second and the share of frames over 1.5x the target frame time. */
  summary(targetHz?: number | null): FrameSummary | null {
    if (!this.n) return null;
    const a = Array.from(this.buf.subarray(0, this.n)).sort((x, y) => x - y);
    const q = (p: number) => a[Math.min(a.length - 1, Math.floor(p * (a.length - 1) + 0.5))];
    const mean = a.reduce((s, v) => s + v, 0) / a.length;
    const hz = targetHz ?? this.xrFrameRate ?? null;
    const slow = hz ? a.filter((v) => v > 1.5 * (1000 / hz)).length / a.length : null;
    const r = (v: number) => Math.round(v * 10) / 10;
    return { frames: a.length, p50: r(q(0.5)), p95: r(q(0.95)), p99: r(q(0.99)), fps: r(1000 / mean), targetHz: hz, slowShare: slow == null ? null : Math.round(slow * 1000) / 1000 };
  }
}

export interface FrameSummary { frames: number; p50: number; p95: number; p99: number; fps: number; targetHz: number | null; slowShare: number | null }

export const frameStats = new FrameStats();
