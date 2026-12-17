import { useEffect, useRef } from 'react';
import { engine, ECG_RATE, ECG_SECONDS } from '../engine/engine';
import { CONDITIONS } from '../engine/conditions';
import { useApp, getHeartState } from '../app/store';

/** Patient monitor card: ECG lead II sweep plus heart rate, blood pressure and oxygen saturation. */
export function Monitor() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const c = ref.current; if (!c) return;
      const g = c.getContext('2d')!;
      const W = c.width, H = c.height;
      const st = useApp.getState(); const hs = getHeartState();
      const eff = st.treated ? 'normal' : st.cond; const cond = CONDITIONS[eff];
      const vf = eff === 'vf';
      g.fillStyle = '#1d1d1f'; g.fillRect(0, 0, W, H);
      // grid
      g.strokeStyle = 'rgba(77,255,154,0.08)'; g.lineWidth = 1;
      for (let x = 0; x < W; x += 30) { g.beginPath(); g.moveTo(x, 54); g.lineTo(x, H - 96); g.stroke(); }
      for (let y = 54; y < H - 96; y += 30) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
      // sweep trace from the engine ring buffer
      const n = engine.ecg.length, head = engine.ecgHead;
      const base = 54 + (H - 150) * 0.62, amp = 70;
      g.strokeStyle = '#4dff9a'; g.lineWidth = 3; g.lineJoin = 'round'; g.beginPath();
      const gapPx = 14; const headX = (head / n) * W;
      let pen = false;
      for (let x = 0; x < W; x++) {
        if (x > headX && x < headX + gapPx) { pen = false; continue; }
        const i = Math.floor((x / W) * n);
        const y = base - engine.ecg[i] * amp;
        if (!pen) { g.moveTo(x, y); pen = true; } else g.lineTo(x, y);
      }
      g.stroke();
      // labels and numbers
      g.font = '600 22px Inter Variable, system-ui, sans-serif'; g.fillStyle = 'rgba(255,255,255,0.6)'; g.fillText('ECG  II', 18, 34);
      const rhythm = st.mode === 'case' && st.cs?.stage !== 'done' ? 'Rhythm hidden' : st.treated ? 'Sinus rhythm' : cond.rhythm;
      g.textAlign = 'right'; g.fillText(rhythm, W - 18, 34); g.textAlign = 'left';
      const hr = vf ? '---' : String(engine.displayRate(hs));
      const bp = st.treated ? '118/78' : cond.bp; const sp = vf ? '--' : `${st.treated ? 98 : cond.spo2}%`;
      const cols: [string, string, string][] = [['HR', hr, '#4dff9a'], ['BP', bp, '#ff8a80'], ['SpO₂', sp, '#7cc4ff']];
      cols.forEach(([k, v, col], i) => {
        const x = 18 + i * (W / 3);
        g.fillStyle = col; g.font = '600 18px Inter Variable, system-ui, sans-serif'; g.fillText(k, x, H - 62);
        g.font = '700 44px Inter Variable, system-ui, sans-serif'; g.fillText(v, x, H - 18);
      });
      if (st.paused) { g.fillStyle = '#ffd166'; g.font = '600 18px Inter Variable, system-ui, sans-serif'; g.textAlign = 'right'; g.fillText('Paused', W - 18, H - 62); g.textAlign = 'left'; }
      if (vf) { g.fillStyle = '#ff5c74'; g.font = '700 18px Inter Variable, system-ui, sans-serif'; g.textAlign = 'right'; g.fillText('No pulse', W - 18, H - 18); g.textAlign = 'left'; }
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div className="card overflow-hidden p-2" aria-label="Patient monitor">
      <canvas ref={ref} width={720} height={330} className="block w-full rounded-[20px]" role="img"
        aria-label={`ECG trace, ${ECG_SECONDS} seconds at ${ECG_RATE} samples per second, with heart rate, blood pressure and oxygen saturation`} />
    </div>
  );
}
