// The opening of the starting page: the logo appears out of the dark. The heart lights up and beats twice, a pulse line
// runs across to the name, the name is wiped in with a passing shine. It keeps beating until the live 3D heart is drawing,
// then the name leaves and the live heart takes over in the same place. Shown when the
// site is opened at its starting page (not for links straight to an operation); a click, a key or Skip ends it.
import { useCallback, useEffect, useState } from 'react';
import { useApp } from '../app/store';
import { world } from '../app/world';

const SRC = `${import.meta.env.BASE_URL}landing/logo-reveal.webp`;
const LENGTH = 3700, LATEST = 11000, OUT = 1100;
/** The live heart is drawing (or will not come): the page behind is ready to be shown. */
const pageReady = () => { const s = useApp.getState(); return s.heartLoad.state === 'error' || s.landingStill || (s.heartLoad.state === 'ready' && !!world.sim && world.frames > 12); };
const wanted = () => location.hash.length < 2 && !new URLSearchParams(location.search).has('nointro');

export function Intro() {
  const [on, setOn] = useState(wanted), [ready, setReady] = useState(false), [out, setOut] = useState(false);
  const end = useCallback(() => setOut(true), []);
  useEffect(() => {
    if (!on || ready) return;
    const i = new Image(); i.onload = () => setReady(true); i.onerror = () => setOn(false); i.src = SRC;
    const id = window.setTimeout(() => setOn(false), 6000);   // never in the way: a picture that does not come is skipped
    return () => { window.clearTimeout(id); i.onload = i.onerror = null; };
  }, [on, ready]);
  useEffect(() => {
    if (!on || !ready) return;
    const t0 = performance.now(); const id = window.setInterval(() => { const t = performance.now() - t0; if (t > LATEST || (t > LENGTH && pageReady())) end(); }, 100); window.addEventListener('keydown', end);
    return () => { window.clearInterval(id); window.removeEventListener('keydown', end); };
  }, [on, ready, end]);
  useEffect(() => { if (!out) return; const id = window.setTimeout(() => setOn(false), OUT); return () => window.clearTimeout(id); }, [out]);
  if (!on) return null;
  const bg = { backgroundImage: `url(${SRC})` };
  return (
    <div className={`intro ${ready ? 'intro-run' : ''} ${out ? 'intro-out' : ''}`} data-testid="intro" onPointerDown={end}>
      <div className="intro-stage" role="img" aria-label="CARDIOVERSE, Heart Surgery Clinic">
        <div className="intro-glow" />
        <div className="intro-heart" style={bg} />
        <svg className="intro-line" viewBox="0 0 640 80" fill="none" aria-hidden><path pathLength={100} d="M0 44H190l14-12 14 12h26l10 8 18-46 18 62 12-24h28l16-14 16 14H640" stroke="#e0202c" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
        <div className="intro-name" style={bg} />
        <div className="intro-sub" style={bg} />
        <div className="intro-shine" style={bg} />
      </div>
      <button className="intro-skip" onClick={end}>Skip</button>
    </div>
  );
}
