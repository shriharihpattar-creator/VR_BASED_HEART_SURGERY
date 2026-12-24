// Heart sounds, murmurs, monitor beep and defibrillator zap, made with Web Audio.
// Audio starts only after a user gesture (browser rule).

export class HeartAudio {
  private ctx: AudioContext | null = null;
  private noiseBuf: AudioBuffer | null = null;
  enabled = false;

  enable() {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC();
      const b = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
      const d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = b;
    }
    void this.ctx.resume();
    this.enabled = true;
  }
  disable() { this.enabled = false; }

  private thump(f: number, dur: number, gain: number) {
    const ctx = this.ctx!; const t = ctx.currentTime;
    const o = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 180;
    o.frequency.setValueAtTime(f * 1.6, t); o.frequency.exponentialRampToValueAtTime(f, t + dur * 0.5);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(lp).connect(g).connect(ctx.destination); o.start(t); o.stop(t + dur + 0.02);
  }
  private noise(dur: number, freq: number, gain: number, diamond: boolean) {
    const ctx = this.ctx!; const t = ctx.currentTime;
    const s = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = this.noiseBuf; bp.type = 'bandpass'; bp.frequency.value = freq; bp.Q.value = 1.2;
    g.gain.setValueAtTime(0.0001, t);
    if (diamond) { g.gain.linearRampToValueAtTime(gain, t + dur * 0.5); g.gain.linearRampToValueAtTime(0.0001, t + dur); }
    else { g.gain.linearRampToValueAtTime(gain, t + 0.03); g.gain.setValueAtTime(gain, t + dur - 0.03); g.gain.linearRampToValueAtTime(0.0001, t + dur); }
    s.connect(bp).connect(g).connect(ctx.destination); s.start(t); s.stop(t + dur + 0.05);
  }
  private beep() {
    const ctx = this.ctx!; const t = ctx.currentTime;
    const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.value = 960;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.05, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + 0.1);
  }

  /** The monitor alarm: three quick high beeps (only with sound on). */
  alarm() { if (!this.enabled || !this.ctx) return; [0, 180, 360].forEach((d) => setTimeout(() => { if (this.ctx) this.beep(); }, d)); }

  /** Play the sounds for this frame's beat events. */
  play(events: string[], cond: string, beatSeconds: number) {
    if (!this.enabled || !this.ctx) return;
    for (const e of events) {
      if (e === 'lub') this.thump(55, 0.16, 0.9);
      else if (e === 'dub') this.thump(75, 0.11, 0.6);
      else if (e === 'qrs') this.beep();
      else if (e === 'murmur-systolic') {
        if (cond === 'as') this.noise(beatSeconds * 0.24, 380, 0.25, true);
        if (cond === 'vsd') this.noise(beatSeconds * 0.28, 300, 0.18, false);
      }
    }
  }
  zap() { if (!this.ctx) return; this.noise(0.35, 900, 0.5, false); this.thump(40, 0.4, 1.0); }
}

export const heartAudio = new HeartAudio();
