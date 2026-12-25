// The body view's own controls, in the style of an anatomy atlas: layer presets as pills along the top, a live
// hotspot on the heart with a card, and the vital signs as tiles.
import { useEffect, useRef, useState } from 'react';
import { HeartPulse, TriangleAlert } from 'lucide-react';
import { useApp, getHeartState } from '../app/store';
import { world } from '../app/world';
import { engine } from '../engine/engine';
import type { LayerKey } from '../body/BodyScene';
import { GLASS } from './style';

/** The heart hotspot sits on top of the heart: pass the mouse wheel through to the 3D view, so scrolling onto the heart
 *  still zooms and lifts it out of the body (the button would otherwise swallow the wheel). */
function forwardWheel(e: React.WheelEvent) {
  const canvas = document.querySelector<HTMLCanvasElement>('[aria-label="3D heart view"] canvas') ?? document.querySelector('canvas');
  if (!canvas) return;
  const n = e.nativeEvent;
  canvas.dispatchEvent(new WheelEvent('wheel', { deltaX: n.deltaX, deltaY: n.deltaY, deltaZ: n.deltaZ, deltaMode: n.deltaMode, clientX: n.clientX, clientY: n.clientY, screenX: n.screenX, screenY: n.screenY, ctrlKey: n.ctrlKey, shiftKey: n.shiftKey, altKey: n.altKey, metaKey: n.metaKey, bubbles: true, cancelable: true }));
}

type Preset = { id: string; label: string; on: LayerKey[]; see?: boolean };
const ALL: LayerKey[] = ['skin', 'muscles', 'skeleton', 'organs', 'brain', 'arteries', 'veins', 'flow', 'heart'];
const PRESETS: Preset[] = [
  { id: 'full', label: 'Muscles', on: ['skin', 'muscles', 'skeleton', 'organs', 'brain', 'arteries', 'veins', 'flow', 'heart'] },
  { id: 'all', label: 'All systems', on: ['skin', 'muscles', 'skeleton', 'organs', 'brain', 'arteries', 'veins', 'flow', 'heart'], see: true },
  { id: 'skin', label: 'Skin', on: ['skin', 'skeleton', 'organs', 'brain', 'arteries', 'veins', 'flow', 'heart'] },
  { id: 'skeleton', label: 'Skeleton', on: ['skeleton'] },
  { id: 'organs', label: 'Organs', on: ['organs', 'brain', 'heart', 'skeleton'] },
  { id: 'vessels', label: 'Blood vessels', on: ['arteries', 'veins', 'flow', 'heart', 'skeleton'] },
];

export function LayerPills() {
  const layers = useApp((s) => s.layers); const see = useApp((s) => s.seeThrough);
  const active = PRESETS.find((p) => !!p.see === see && ALL.every((k) => layers[k] === p.on.includes(k)))?.id;
  return (
    <nav className={`pointer-events-auto absolute left-1/2 top-16 z-20 flex -translate-x-1/2 items-center gap-0.5 rounded-full p-1 ${GLASS}`} aria-label="Body layers">
      {PRESETS.map((p) => (
        <button key={p.id} aria-pressed={active === p.id}
          onClick={() => useApp.setState({ seeThrough: !!p.see, layers: Object.fromEntries(ALL.map((k) => [k, p.on.includes(k)])) as Record<LayerKey, boolean> })}
          className={`ix h-8 rounded-full px-3.5 text-[13px] font-medium transition-colors ${active === p.id ? 'bg-white text-[#111111] shadow-[0_1px_3px_rgba(16,18,22,.14)]' : 'ix-light text-[#5f636b] hover:text-[#111111]'}`}>
          {p.label}
        </button>
      ))}
    </nav>
  );
}

type Vit = { hr: number | null; sbp: number | null; dbp: number | null; spo2: number | null; rhythm: string };
function useVitals(ms = 500): Vit {
  const read = (): Vit => { const hs = getHeartState(); const v = engine.vitals(hs);
    return { hr: v.hr === null ? null : Math.round(v.hr), sbp: v.sbp === null ? null : Math.round(v.sbp), dbp: v.dbp === null ? null : Math.round(v.dbp), spo2: v.spo2 === null ? null : Math.round(v.spo2), rhythm: engine.rhythm(hs) }; };
  const [v, setV] = useState<Vit>(read);
  useEffect(() => { const id = setInterval(() => setV(read()), ms); return () => clearInterval(id); }, [ms]);
  return v;
}

/** A pulsing marker on the heart inside the body, with a leader line to a small live card. */
export function HeartHotspot() {
  const dot = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);
  const v = useVitals(700);
  const setSpace = useApp((s) => s.setSpace);
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const p = world.heartScreen, el = dot.current; if (!el) return;
      const ok = !!p && !world.directing && world.transition < 0.02;
      if (ok !== shown) setShown(ok);
      if (p) el.style.transform = `translate(${p.x}px, ${p.y}px)`;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [shown]);
  return (
    <div ref={dot} className={`pointer-events-none absolute left-0 top-0 z-10 transition-opacity duration-300 ${shown ? 'opacity-100' : 'opacity-0'}`} aria-hidden={!shown}>
      <button onClick={() => setSpace('heart')} onWheel={forwardWheel} aria-label="Open the heart" tabIndex={shown ? 0 : -1}
        className="pointer-events-auto absolute -left-[18px] -top-[18px] grid h-9 w-9 place-items-center rounded-full bg-white/90 shadow-[0_4px_14px_rgba(200,20,30,.35)] ring-2 ring-[#e0303a]">
        <span aria-hidden className="absolute inset-0 animate-ping rounded-full bg-[#e0303a]/25 [animation-duration:1.6s]" />
        <HeartPulse size={17} className="relative text-[#d0242a]" aria-hidden />
      </button>
      <svg aria-hidden className="absolute left-0 top-0 overflow-visible" width="1" height="1"><path d="M 18 -6 C 60 -40, 70 -70, 110 -78" fill="none" stroke="#e0303a" strokeWidth="1.5" strokeOpacity=".7" /></svg>
      <div className={`pointer-events-auto absolute left-[110px] top-[-118px] w-[190px] rounded-[16px] px-3.5 py-3 ${GLASS}`}>
        <p className="text-[14px] font-semibold text-[#111111]">Heart</p>
        <p className="text-[12px] text-[#5f636b]">{v.rhythm}{v.hr != null ? `, ${v.hr} bpm` : ''}</p>
        <button onClick={() => setSpace('heart')} className="mt-2 text-[12.5px] font-semibold text-[#0066cc] hover:underline" tabIndex={shown ? 0 : -1}>Open the heart</button>
      </div>
    </div>
  );
}

function Tile({ label, status, value, unit, alarm, text }: { label: string; status: string; value: string; unit?: string; alarm?: boolean; text?: boolean }) {
  return (
    <div className={`rounded-[14px] px-3 py-2.5 ${alarm ? 'bg-[#fff5f5] ring-1 ring-[#f1a1a6]' : 'bg-[#f3f5f8]'}`}>
      <p className={`flex items-center gap-1 text-[11.5px] ${alarm ? 'text-[#b4232b]' : 'text-[#5f636b]'}`}>{label} · {status}{alarm && <TriangleAlert size={12} aria-hidden />}</p>
      <p className="mt-0.5 tabular-nums"><span className={`${text ? 'text-[15px] leading-snug' : 'text-[20px]'} font-semibold text-[#111111]`}>{value}</span>{unit && <span className="ml-1 text-[12px] text-[#5f636b]">{unit}</span>}</p>
    </div>
  );
}

/** The patient's vital signs as tiles (the full bedside monitor is in the heart view). */
export function VitalsCard() {
  const v = useVitals();
  const setSpace = useApp((s) => s.setSpace);
  const hrS = v.hr == null ? 'No pulse' : v.hr > 100 ? 'High' : v.hr < 50 ? 'Low' : 'Normal';
  const bpS = v.sbp == null ? 'None' : v.sbp < 90 ? 'Low' : v.sbp > 140 ? 'High' : 'Normal range';
  const spS = v.spo2 == null ? 'No signal' : v.spo2 < 92 ? 'Low' : 'Normal';
  return (
    <div className={`pointer-events-auto rounded-[20px] p-4 ${GLASS}`} aria-label="Vital signs">
      <div className="flex items-baseline justify-between">
        <p className="text-[16px] font-semibold text-[#111111]">Vital signs</p>
        <p className="text-[12px] text-[#5f636b]">live, simulated</p>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Tile label="HR" status={hrS} value={v.hr == null ? '---' : String(v.hr)} unit="bpm" alarm={hrS !== 'Normal'} />
        <Tile label="BP" status={bpS} value={v.sbp == null ? '--/--' : `${v.sbp}/${v.dbp}`} unit="mmHg" alarm={bpS !== 'Normal range'} />
        <Tile label="SpO₂" status={spS} value={v.spo2 == null ? '--' : String(v.spo2)} unit="%" alarm={spS !== 'Normal'} />
        <Tile label="Rhythm" status="ECG" value={v.rhythm.split(',')[0]} text />
      </div>
      <button className="pill pill-primary mt-3 w-full" onClick={() => setSpace('heart')}><HeartPulse size={16} aria-hidden /> Open the heart</button>
    </div>
  );
}
