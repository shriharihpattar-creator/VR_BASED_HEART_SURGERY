import { useEffect, useRef, useState } from 'react';
import { Minimize2, Maximize2 } from 'lucide-react';
import { DEVICE } from './style';
import { engine, ECG_RATE, ECG_SECONDS } from '../engine/engine';
import { effective } from '../engine/physiology';
import { useApp, getHeartState } from '../app/store';

const GREEN = '#4dff9a', RED = '#ff6b6b', CYAN = '#5ad1ff', AMBER = '#ffd166', ALARM = '#ff4d6d';
const FONT = 'Inter Variable, system-ui, sans-serif';
/** The live monitor canvas, reused as a texture for the monitor in VR. */
export const monitorCanvas: { el: HTMLCanvasElement | null } = { el: null };

/** Bedside monitor: ECG lead II, arterial pressure and pleth sweeps, with values measured from the simulated waveforms. */
export function Monitor() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let raf = 0;
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      const c = ref.current; if (!c) return; monitorCanvas.el = c;
      const g = c.getContext('2d')!;
      const W = c.width, H = c.height;
      const st = useApp.getState(); const hs = getHeartState();
      const eff = effective(hs); const vf = eff === 'vf';
      const v = engine.vitals(hs);
      const blink = Math.floor(now / 500) % 2 === 0;
      g.fillStyle = '#111113'; g.fillRect(0, 0, W, H);

      const n = engine.ecg.length, head = engine.ecgHead, gap = 16, headX = (head / n) * W;
      const trace = (buf: Float32Array, y0: number, y1: number, map: (x: number) => number, col: string, width = 3) => {
        g.strokeStyle = col; g.lineWidth = width; g.lineJoin = 'round'; g.beginPath(); let pen = false;
        for (let x = 0; x < W; x++) {
          if (x > headX && x < headX + gap) { pen = false; continue; }
          const y = y1 - Math.min(1, Math.max(0, map(buf[Math.floor((x / W) * n)]))) * (y1 - y0);
          if (!pen) { g.moveTo(x, y); pen = true; } else g.lineTo(x, y);
        }
        g.stroke();
      };
      const label = (t: string, x: number, y: number, col: string, size = 20, w = 600, align: CanvasTextAlign = 'left') => {
        g.fillStyle = col; g.font = `${w} ${size}px ${FONT}`; g.textAlign = align; g.fillText(t, x, y); g.textAlign = 'left';
      };

      // ECG (lead II), 1 mV spans about 60 px
      const cs = st.cs;
      const caseHidden = st.mode === 'case' && !!cs && cs.stage !== 'done' && (cs.tm === 'exam' || cs.stage === 'explore' || cs.stage === 'diag') && !cs.direct;
      label('ECG  II', 18, 30, 'rgba(255,255,255,0.6)');
      label(caseHidden ? 'Rhythm hidden' : engine.rhythm(hs), W - 18, 30, 'rgba(255,255,255,0.6)', 20, 600, 'right');
      trace(engine.ecg, 44, 168, (x) => (x + 0.6) / 2.2, GREEN);

      // arterial pressure, 0-160 mmHg with reference lines at 120 and 80
      const a0 = 182, a1 = 300, mm = (p: number) => (p - 40) / 130;
      g.strokeStyle = 'rgba(255,107,107,0.18)'; g.lineWidth = 1; g.setLineDash([6, 8]);
      for (const p of [80, 120]) { const y = a1 - mm(p) * (a1 - a0); g.beginPath(); g.moveTo(40, y); g.lineTo(W, y); g.stroke(); label(String(p), 4, y + 5, 'rgba(255,107,107,0.55)', 14, 500); }
      g.setLineDash([]);
      label('ABP', 18, a0 - 2, 'rgba(255,107,107,0.75)', 16);
      trace(engine.abp, a0, a1, mm, RED, 2.5);

      // pleth (finger pulse), auto-scaled
      const p0 = 314, p1 = 360; let lo = 1e9, hi = -1e9;
      for (let i = 0; i < n; i += 4) { lo = Math.min(lo, engine.pleth[i]); hi = Math.max(hi, engine.pleth[i]); }
      label('Pleth', 18, p0 - 2, 'rgba(90,209,255,0.75)', 16);
      if (v.pulse && hi - lo > 4) trace(engine.pleth, p0, p1, (x) => (x - lo) / (hi - lo), CYAN, 2.5);
      else { g.strokeStyle = CYAN; g.lineWidth = 2; g.beginPath(); g.moveTo(0, p1 - 4); g.lineTo(W, p1 - 4); g.stroke(); }

      // numbers, measured from the waveforms
      const ny = 420, col = W / 3;
      const hr = v.hr === null ? null : Math.round(v.hr);
      const hrCol = hr === null ? ALARM : hr > 150 || hr < 40 ? (blink ? ALARM : '#7a2232') : hr > 100 || hr < 50 ? AMBER : GREEN;
      label('HR', 18, ny - 36, GREEN, 18); label('bpm', 18 + 52, ny - 36, 'rgba(255,255,255,0.45)', 15, 500);
      label(hr === null ? '---' : String(hr), 18, ny + 18, hrCol, 56, 700);
      const sbp = v.sbp === null ? null : Math.round(v.sbp), dbp = v.dbp === null ? null : Math.round(v.dbp);
      const bpCol = sbp === null ? ALARM : sbp < 70 ? (blink ? ALARM : '#7a2232') : sbp < 90 || sbp > 160 ? AMBER : RED;
      label('ABP', col + 8, ny - 36, RED, 18); label('mmHg', col + 8 + 50, ny - 36, 'rgba(255,255,255,0.45)', 15, 500);
      label(sbp === null ? '--/--' : `${sbp}/${dbp}`, col + 8, ny + 18, bpCol, 46, 700);
      label(`(${Math.round(v.map)})`, col + 8, ny + 50, bpCol, 22, 600);
      const sp = v.spo2 === null ? null : Math.round(v.spo2);
      const spCol = sp === null ? ALARM : sp < 85 ? (blink ? ALARM : '#7a2232') : sp < 92 ? AMBER : CYAN;
      label('SpO₂', 2 * col + 8, ny - 36, CYAN, 18); label('%', 2 * col + 8 + 54, ny - 36, 'rgba(255,255,255,0.45)', 15, 500);
      label(sp === null ? '--' : String(sp), 2 * col + 8, ny + 18, spCol, 56, 700);

      // derived values
      const extra = vf ? 'No cardiac output' : engine.ov.arrest ? (engine.ov.bypass ? `Heart-lung machine flow ${v.co.toFixed(1)} L/min   ·   heart stopped` : 'No cardiac output') : [
        `CO ${v.co.toFixed(1)} L/min`, `SV ${Math.round(v.sv)} mL`, `EF ${Math.round(v.ef * 100)}%`,
        ...(v.gradient > 25 ? [`AV gradient ${Math.round(v.gradient)} mmHg`] : []),
        ...(v.qpqs > 1.05 ? [`Qp:Qs ${v.qpqs.toFixed(1)}`] : []),
      ].join('   ·   ');
      label(extra, 18, H - 18, 'rgba(255,255,255,0.62)', 18, 500);
      if (st.paused) label('Paused', W - 18, ny - 36, AMBER, 18, 600, 'right');
      if (vf) {
        g.fillStyle = blink ? ALARM : 'rgba(255,77,109,0.35)'; g.beginPath(); g.roundRect(W - 230, 44, 212, 40, 12); g.fill();
        label('VF · NO PULSE', W - 124, 72, '#fff', 20, 700, 'center');
      }
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);

  // folded: only the three numbers (the canvas keeps drawing, hidden, because VR shows it as a texture)
  const [small, setSmall] = useState(false);
  const [nums, setNums] = useState<{ hr: string; bp: string; sp: string }>({ hr: '--', bp: '--/--', sp: '--' });
  useEffect(() => {
    if (!small) return;
    const tick = () => { const v = engine.vitals(getHeartState());
      setNums({ hr: v.hr === null ? '---' : String(Math.round(v.hr)), bp: v.sbp === null ? '--/--' : `${Math.round(v.sbp)}/${Math.round(v.dbp!)}`, sp: v.spo2 === null ? '--' : String(Math.round(v.spo2)) }); };
    tick(); const id = setInterval(tick, 400); return () => clearInterval(id);
  }, [small]);
  return (
    <div className={`group relative overflow-hidden ${DEVICE}`} aria-label="Patient monitor">
      <canvas ref={ref} width={760} height={540} className={small ? 'hidden' : 'block w-full rounded-[15px]'} role="img"
        aria-label={`Patient monitor: ECG lead II, arterial pressure and pulse oximeter traces over ${ECG_SECONDS} seconds at ${ECG_RATE} samples per second, with heart rate, blood pressure and oxygen saturation measured from them`} />
      {small && (
        <div className="flex items-end gap-5 px-3 pb-2 pt-2.5 pr-10 tabular-nums" aria-live="off">
          <p><span className="block text-[11px] font-semibold text-[#4dff9a]">HR</span><span className="text-[24px] font-bold leading-none text-[#4dff9a]">{nums.hr}</span></p>
          <p><span className="block text-[11px] font-semibold text-[#ff6b6b]">ABP</span><span className="text-[20px] font-bold leading-none text-[#ff6b6b]">{nums.bp}</span></p>
          <p><span className="block text-[11px] font-semibold text-[#5ad1ff]">SpO₂</span><span className="text-[24px] font-bold leading-none text-[#5ad1ff]">{nums.sp}</span></p>
        </div>
      )}
      <button onClick={() => setSmall((v) => !v)} aria-label={small ? 'Show the full monitor' : 'Fold the monitor to its numbers'} title={small ? 'Show the full monitor' : 'Fold the monitor'}
        className={`absolute right-2.5 grid h-7 w-7 place-items-center rounded-full bg-white/10 text-white/80 transition-opacity hover:bg-white/20 hover:text-white focus-visible:opacity-100 ${small ? 'top-1/2 -translate-y-1/2' : 'bottom-2.5 opacity-0 group-hover:opacity-100'}`}>
        {small ? <Maximize2 size={13} aria-hidden /> : <Minimize2 size={13} aria-hidden />}
      </button>
    </div>
  );
}
