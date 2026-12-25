import { useEffect, useRef } from 'react';
import { engine } from '../engine/engine';
import { useApp } from '../app/store';

/** Lead II as a smooth stand-in, for when the simulation isn't stepping (still picture, slow device): P, QRS, T. */
function synth(phase: number) {
  const g = (c: number, w: number, a: number) => a * Math.exp(-(((phase - c) / w) ** 2));
  return g(0.16, 0.035, 0.12) + g(0.285, 0.012, -0.12) + g(0.305, 0.011, 1.05) + g(0.325, 0.012, -0.24) + g(0.56, 0.06, 0.28);
}

/**
 * The landing page's signature: lead II drawn live from the same simulation that beats the heart above it,
 * sweeping across the page like a bedside monitor on faint ECG paper. Falls back to a steady sinus trace when the
 * simulation isn't stepping. Reduced motion: a still trace.
 */
export function EcgStrip({ className = '' }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current; if (!c) return;
    const ctx = c.getContext('2d'); if (!ctx) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, w = 0, h = 0, dpr = 1;
    const size = () => { dpr = Math.min(2, window.devicePixelRatio || 1); w = c.clientWidth; h = c.clientHeight; c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); };
    size(); const ro = new ResizeObserver(size); ro.observe(c);
    const n = engine.ecg.length, own = new Float32Array(n); let ownHead = 0, ownT = 0, lastHead = -1, stale = 0, last = performance.now();
    for (let i = 0; i < n; i++) own[i] = synth(((i / 250) * 1.2) % 1);
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      // the simulation's own trace while it runs; otherwise a steady one at the current rate
      stale = engine.ecgHead === lastHead ? stale + 1 : 0; lastHead = engine.ecgHead;
      const live = stale < 20;
      if (!live && !reduce) {
        const hr = Math.max(40, useApp.getState().hr || 72);
        for (let k = Math.round(dt * 250); k > 0; k--) { ownT += 1 / 250; own[ownHead] = synth((ownT * hr / 60) % 1); ownHead = (ownHead + 1) % n; }
      }
      const buf = live ? engine.ecg : own, head = live ? engine.ecgHead : ownHead;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
      // ECG paper: pink 1 mm and 5 mm squares, as on a printed trace, kept faint
      ctx.lineWidth = 1;
      for (let x = 0.5, i = 0; x < w; x += 8, i++) { ctx.strokeStyle = i % 5 === 0 ? 'rgba(255,255,255,0.09)' : 'rgba(255,255,255,0.04)'; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
      for (let y = h - 0.5, i = 0; y > 0; y -= 8, i++) { ctx.strokeStyle = i % 5 === 0 ? 'rgba(255,255,255,0.09)' : 'rgba(255,255,255,0.04)'; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
      // the trace: older samples fade, a gap ahead of the write head, a dot at the head
      const base = h * 0.66, amp = h * 0.5, gap = Math.max(10, Math.round(n * 0.025)), hx = (head / n) * w;
      const y = (v: number) => base - Math.max(-0.7, Math.min(1.6, v)) * amp;
      // the trace in heart red: the newest beat bright with a soft glow, older beats paler
      ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.lineWidth = 2;
      for (const [from, to, alpha] of [[head + gap, n, 0.38], [0, head, 1]] as const) {
        if (to - from < 2) continue;
        ctx.beginPath(); ctx.strokeStyle = `rgba(255,255,255,${alpha === 1 ? 0.96 : 0.32})`;   // white on the red and black page, with a red glow
        ctx.shadowColor = alpha === 1 ? 'rgba(255,30,50,0.95)' : 'transparent'; ctx.shadowBlur = alpha === 1 ? 12 : 0;
        for (let i = from; i < to; i++) { const x = (i / n) * w; if (i === from) ctx.moveTo(x, y(buf[i])); else ctx.lineTo(x, y(buf[i])); }
        ctx.stroke();
      }
      ctx.shadowBlur = 0;
      if (!reduce) {   // the write head: a bright dot with a halo
        const v = buf[(head - 1 + n) % n];
        ctx.fillStyle = 'rgba(255,45,64,0.35)'; ctx.beginPath(); ctx.arc(hx, y(v), 8, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(hx, y(v), 3, 0, Math.PI * 2); ctx.fill();
      }
      if (reduce) cancelAnimationFrame(raf);
    };
    raf = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, []);
  return <canvas ref={ref} aria-hidden className={`block h-[88px] w-full [mask-image:linear-gradient(90deg,transparent,#000_6%,#000_94%,transparent)] ${className}`} />;
}
