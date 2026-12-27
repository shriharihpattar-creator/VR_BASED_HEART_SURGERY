// The opening of the starting page. On black, a glass heart is lit by a passing light and melts into a real one (drawn
// as physically based surfaces by intro.worker.ts, on its own thread); the name rises letter by letter. The heart keeps
// beating until the live 3D heart behind is drawing, then glides to that heart's place and gives way to it. Shown when
// the site is opened at its starting page (not for links straight to an operation); a click, a key or Skip ends it.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '../app/store';
import { world } from '../app/world';

const pic = (n: string) => new URL(`${import.meta.env.BASE_URL}landing/${n}.webp`, location.href).href;
const LENGTH = 4600, LATEST = 11000, OUT = 1500;
/** The live heart is drawing (or will not come): the page behind is ready to be shown. */
const pageReady = () => { const s = useApp.getState(); return s.heartLoad.state === 'error' || s.landingStill || (s.heartLoad.state === 'ready' && !!world.sim && world.frames > 12); };
const wanted = () => location.hash.length < 2 && !new URLSearchParams(location.search).has('nointro');

export function Intro() {
  const [on, setOn] = useState(wanted), [ready, setReady] = useState<false | 'live' | 'picture'>(false), [out, setOut] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const end = useCallback(() => setOut(true), []);
  useEffect(() => {
    const el = box.current; if (!on || !el) return;
    const picture = () => setReady((r) => r || 'picture');
    const c = document.createElement('canvas'); let w: Worker | null = null;
    // without a worker canvas the second heart is shown as a plain picture
    if (typeof c.transferControlToOffscreen !== 'function') { picture(); return; }
    try {
      w = new Worker(new URL('./intro.worker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (e) => { if (e.data === 'ready') setReady('live'); else picture(); }; w.onerror = picture;
      el.appendChild(c); const size = Math.min(1100, Math.round(el.clientWidth * Math.min(1.5, devicePixelRatio || 1))), canvas = c.transferControlToOffscreen();
      w.postMessage({ canvas, size, urls: [pic('hearts'), pic('hearts-surface')], still: matchMedia('(prefers-reduced-motion: reduce)').matches }, [canvas]);
    } catch { picture(); }
    const id = window.setTimeout(picture, 4000);
    return () => { window.clearTimeout(id); w?.postMessage('stop'); c.remove(); };
  }, [on]);
  useEffect(() => {
    if (!on || !ready) return;
    const t0 = performance.now(); const id = window.setInterval(() => { const t = performance.now() - t0; if (t > LATEST || (t > LENGTH && pageReady())) end(); }, 100); window.addEventListener('keydown', end);
    return () => { window.clearInterval(id); window.removeEventListener('keydown', end); };
  }, [on, ready, end]);
  useEffect(() => { if (!out) return; const id = window.setTimeout(() => setOn(false), OUT); return () => window.clearTimeout(id); }, [out]);
  if (!on) return null;
  return (
    <div className={`intro ${ready ? 'intro-run' : ''} ${out ? 'intro-out' : ''}`} data-testid="intro" onPointerDown={end}>
      <div className="intro-glow" />
      <div className="intro-heart"><div ref={box} className="intro-beat">{ready === 'picture' && <img src={pic('heart-still')} alt="" />}</div></div>
      <p className="intro-name" aria-label="CARDIOVERSE">{[...'CARDIOVERSE'].map((l, i) => <span key={i} aria-hidden><i style={{ '--i': i } as React.CSSProperties}>{l}</i></span>)}</p>
      <button className="intro-skip" onClick={end}>Skip</button>
    </div>
  );
}
