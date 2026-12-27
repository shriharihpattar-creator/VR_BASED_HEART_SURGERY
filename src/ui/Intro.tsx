// The opening of the starting page. On black, the project's own 3D heart is lit and turns towards us (drawn as a
// physically based surface by intro.worker.ts, on its own thread); on a strong beat, blood cells leave it and settle into
// the letters of the name. It keeps beating until the live 3D heart behind is drawing; then the letters break up into
// cells that return to the heart, while it glides to the live heart's place and gives way to it. Shown when the site is
// opened at its starting page (not for links straight to an operation); a click, a key or Skip ends it.
import { useCallback, useEffect, useRef, useState } from 'react';
import { PHONE } from '../app/device';
import { useApp } from '../app/store';
import { world } from '../app/world';
import type { OpeningStart } from './intro.worker';

const pic = (n: string) => new URL(`${import.meta.env.BASE_URL}landing/${n}.webp`, location.href).href;
const LENGTH = 5200, LATEST = 11000, OUT = 1500;
/** The live heart is drawing (or will not come): the page behind is ready to be shown. */
const pageReady = () => { const s = useApp.getState(); return s.heartLoad.state === 'error' || s.landingStill || (s.heartLoad.state === 'ready' && !!world.sim && world.frames > 12); };
const wanted = () => location.hash.length < 2 && !new URLSearchParams(location.search).has('nointro');

const CELLS = PHONE ? 3000 : 7000;
/** Points spread over the letters of the name, where they stand on the page (CSS pixels): where the blood cells settle. */
async function letterPoints(name: HTMLElement): Promise<Float32Array> {
  const cs = getComputedStyle(name), font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  await Promise.race([document.fonts.load(font, 'CARDIOVERSE'), new Promise((r) => setTimeout(r, 1200))]).catch(() => { /* the fallback face is used on both */ });
  const c = document.createElement('canvas'); c.width = innerWidth; c.height = innerHeight; const g = c.getContext('2d', { willReadFrequently: true })!; g.font = font; g.fillStyle = '#fff';
  const em = parseFloat(cs.fontSize);
  for (const s of name.querySelectorAll('span')) { const r = s.getBoundingClientRect(), m = g.measureText('X'); g.fillText(s.textContent ?? '', r.left + em * 0.03, r.top + r.height / 2 + (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2); }
  const px = g.getImageData(0, 0, c.width, c.height).data, on: number[] = [];
  for (let i = 3; i < px.length; i += 4) if (px[i] > 127) on.push((i - 3) / 4);
  const n = on.length ? Math.min(CELLS, on.length * 2) : 0, out = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { const k = on[Math.floor(Math.random() * on.length)]; out[i * 2] = (k % c.width) + Math.random(); out[i * 2 + 1] = Math.floor(k / c.width) + Math.random(); }
  return out;
}

export function Intro() {
  const [on, setOn] = useState(wanted), [ready, setReady] = useState<false | 'live' | 'picture'>(false), [out, setOut] = useState(false);
  const box = useRef<HTMLDivElement>(null), name = useRef<HTMLParagraphElement>(null), worker = useRef<Worker | null>(null);
  const end = useCallback(() => setOut(true), []);
  useEffect(() => {
    const el = box.current; if (!on || !el) return;
    const picture = () => setReady((r) => r || 'picture');
    const c = document.createElement('canvas'); let w: Worker | null = null;
    // without a worker canvas the heart is shown as a plain picture
    if (typeof c.transferControlToOffscreen !== 'function') { picture(); return; }
    try {
      w = worker.current = new Worker(new URL('./intro.worker.ts', import.meta.url), { type: 'module' }); const W = w;
      w.onmessage = (e) => { if (e.data === 'ready') setReady('live'); else picture(); }; w.onerror = picture;
      el.appendChild(c); const canvas = c.transferControlToOffscreen(), dpr = Math.min(devicePixelRatio || 1, PHONE ? 1.5 : 2, Math.sqrt(2.6e6 / (innerWidth * innerHeight)));
      void letterPoints(name.current!).then((letters) => {
        const m: OpeningStart = { canvas, w: innerWidth, h: innerHeight, dpr, letters, url: new URL(`${import.meta.env.BASE_URL}models/opening_heart.bin`, location.href).href, still: matchMedia('(prefers-reduced-motion: reduce)').matches };
        W.postMessage(m, [canvas, letters.buffer as ArrayBuffer]);
      }).catch(picture);
    } catch { picture(); }
    const id = window.setTimeout(picture, 7000);
    return () => { window.clearTimeout(id); w?.postMessage('stop'); worker.current = null; c.remove(); };
  }, [on]);
  useEffect(() => {
    if (!on || !ready) return;
    const t0 = performance.now(); const id = window.setInterval(() => { const t = performance.now() - t0; if (t > LATEST || (t > LENGTH && pageReady())) end(); }, 100); window.addEventListener('keydown', end);
    return () => { window.clearInterval(id); window.removeEventListener('keydown', end); };
  }, [on, ready, end]);
  useEffect(() => { if (!out) return; worker.current?.postMessage('out'); const id = window.setTimeout(() => setOn(false), OUT); return () => window.clearTimeout(id); }, [out]);
  if (!on) return null;
  return (
    <div className={`intro ${ready ? 'intro-run' : ''} ${out ? 'intro-out' : ''}`} data-testid="intro" onPointerDown={end}>
      <div className="intro-glow" />
      <div ref={box} className="intro-scene">{ready === 'picture' && <img src={pic('opening-heart')} alt="" />}</div>
      <p ref={name} className="intro-name" aria-label="CARDIOVERSE">{[...'CARDIOVERSE'].map((l, i) => <span key={i} aria-hidden style={{ '--i': i } as React.CSSProperties}>{l}</span>)}</p>
      <button className="intro-skip" onClick={end}>Skip</button>
    </div>
  );
}
