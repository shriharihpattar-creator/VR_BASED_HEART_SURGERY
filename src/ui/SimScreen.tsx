import { AnimatePresence, motion } from 'framer-motion';
import { Pause, Play, RotateCcw, Minus, Plus, Volume2, VolumeX, LocateFixed, HeartPulse, PersonStanding, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { SCENES } from '../data/scenes';
import { SearchBox } from './SearchBox';
import { LAYER_LABELS } from '../body/BodyScene';
import { PartCard } from './PartCard';
import { useApp, type ViewKey } from '../app/store';
import { bus } from '../app/bus';
import { CONDITIONS, DIAGNOSES, TREATMENTS, type ConditionId } from '../engine/conditions';
import { PROCEDURES } from '../procedures/defs';
import { Monitor } from './Monitor';
import type { SliceId } from '../heart/HeartSim';
import { ProcRail, ToolTray, ImagingCards, StrokeBanner, NewCaseSheet, Debrief } from './ProcUI';

const VIEWS: [ViewKey, string, string][] = [['xray', 'X-ray', 'X'], ['slice', 'Slice', 'C'], ['cut', 'Cutaway', 'V'], ['explode', 'Exploded', 'U'], ['elec', 'Electrical', 'E'], ['flow', 'Blood flow', 'B'], ['labels', 'Labels', 'L']];
const SLICES: [SliceId, string][] = [['free', 'Free'], ['a4c', 'Four-chamber'], ['plax', 'Long axis'], ['saxMid', 'Short axis'], ['saxAv', 'Valve level']];
const STOPS: [string, string, string][] = [['RA', 'Right atrium', '1'], ['RV', 'Right ventricle', '2'], ['LA', 'Left atrium', '3'], ['LV', 'Left ventricle', '4']];

function Chip({ on, label, k, onClick }: { on?: boolean; label: string; k?: string; onClick: () => void }) {
  return (
    <button className="chip" aria-pressed={!!on} onClick={onClick}>
      {label}{k && <span className="kbd" aria-hidden>{k}</span>}
    </button>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-5">
      <h2 className="mb-2 text-[12px] font-semibold text-ink-2">{title}</h2>
      <div className="flex flex-wrap gap-2">{children}</div>
    </section>
  );
}

function BodyRail() {
  const s = useApp();
  return (
    <aside className="glass pointer-events-auto absolute bottom-24 left-4 top-16 z-20 w-[300px] overflow-y-auto rounded-card p-5 shadow-card" aria-label="Body controls">
      <SearchBox />
      <Section title="Layers">{LAYER_LABELS.map(([k, l]) => <Chip key={k} on={s.layers[k]} label={l} onClick={() => s.toggleLayer(k)} />)}</Section>
      <section className="mb-5">
        <h2 className="mb-2 text-[12px] font-semibold text-ink-2">Heart</h2>
        <button className="pill pill-primary inline-flex items-center gap-2" onClick={() => s.setSpace('heart')}><HeartPulse size={16} aria-hidden /> Open the heart</button>
      </section>
      <section className="text-[13px] leading-relaxed text-ink-2">
        <h2 className="mb-2 text-[12px] font-semibold text-ink-2">Blood flow</h2>
        <p className="flex items-center gap-2"><span className="inline-block h-2.5 w-2.5 rounded-full bg-[#d0242a]" /> Oxygen-rich blood (arteries, pulmonary veins)</p>
        <p className="mt-1 flex items-center gap-2"><span className="inline-block h-2.5 w-2.5 rounded-full bg-[#2f5fd6]" /> Low-oxygen blood (veins, pulmonary arteries)</p>
        <p className="mt-2">The bright wave running out along the arteries is the pulse from each heartbeat. Click any part to see what it is and how it works.</p>
      </section>
    </aside>
  );
}

/** The slice's echo views and a slider that moves the cut, with its position in millimetres. */
function SlicePanel() {
  const s = useApp();
  return (
    <section className="mb-5 rounded-[14px] p-3" style={{ background: 'rgba(0,0,0,0.035)' }} aria-label="Slice">
      <h2 className="mb-2 text-[12px] font-semibold text-ink-2">Slice: echo views</h2>
      <div className="flex flex-wrap gap-1.5">{SLICES.map(([id, l]) => <Chip key={id} on={s.sliceView === id} label={l} onClick={() => s.setSliceView(id)} />)}</div>
      <label className="mt-3 block text-[12px] text-ink-2">
        <span className="flex justify-between"><span>Cut position</span><span className="font-semibold tabular-nums text-ink">{s.sliceMm > 0 ? '+' : ''}{s.sliceMm} mm</span></span>
        <input type="range" min={-40} max={40} step={1} value={s.sliceMm} onChange={(e) => s.setSliceMm(+e.target.value)} className="mt-1 w-full accent-[#0071e3]" aria-label="Cut position in millimetres" />
      </label>
      <p className="mt-1 text-[11.5px] text-ink-2">{s.sliceView === 'free' ? 'W and S move the cut; A, D, Q and E turn it.' : 'W and S move the cut. The heart turns so you look straight at it.'}</p>
    </section>
  );
}

function Rail() {
  const s = useApp();
  const insideChips = (
    <Section title="Go inside">
      {STOPS.map(([id, l, k]) => <Chip key={id} on={s.inside === id} label={l} k={k} onClick={() => bus.emit({ type: 'inside', id })} />)}
      <Chip on={s.tour} label="Blood tour" k="T" onClick={() => { if (s.tour) bus.emit({ type: 'outside' }); else { useApp.setState({ tour: true }); bus.emit({ type: 'inside', id: 'RA' }); } }} />
      {s.inside && <Chip label="Back outside" k="O" onClick={() => bus.emit({ type: 'outside' })} />}
    </Section>
  );
  return (
    <aside className="glass pointer-events-auto absolute bottom-24 left-4 top-16 z-20 w-[300px] overflow-y-auto rounded-card p-5 shadow-card" aria-label="Controls">
      <button className="mb-4 inline-flex items-center gap-2 text-[15px] font-semibold text-accent hover:underline" onClick={() => s.setSpace('body')}><PersonStanding size={16} aria-hidden /> Back to the body</button>
      {s.mode === 'explore' && <SearchBox />}
      {s.mode === 'explore' && <Section title="Guided scenes">{SCENES.map((sc) => <Chip key={sc.id} on={s.scene?.id === sc.id} label={sc.title} onClick={() => (s.scene?.id === sc.id ? s.endScene() : s.startScene(sc.id))} />)}</Section>}
      <Section title="View">{VIEWS.map(([k, l, key]) => <Chip key={k} on={s.view[k]} label={l} k={key} onClick={() => s.toggleView(k)} />)}</Section>
      {s.view.slice && !s.proc && !s.inside && <SlicePanel />}
      {insideChips}
      {s.mode === 'explore' ? (
        <>
          <Section title="Condition">
            {(Object.keys(CONDITIONS) as ConditionId[]).map((c) => <Chip key={c} on={s.cond === c} label={CONDITIONS[c].short} onClick={() => s.setCond(c)} />)}
          </Section>
          <Section title="Training">
            <Chip label="Start a case" k="N" onClick={() => s.setSheet('newcase')} />
            <Chip label="Quiz" k="K" onClick={() => { useApp.setState({ quiz: null }); s.setSheet('quiz'); }} />
            <Chip label="Progress" k="P" onClick={() => s.setSheet('progress')} />
          </Section>
          <Section title="Practise a procedure">
            {TREATMENTS.map(([id]) => <Chip key={id} label={PROCEDURES[id].name} onClick={() => s.practise(id)} />)}
          </Section>
        </>
      ) : s.cs && (
        <Section title={s.cs.stage === 'diag' ? 'Your diagnosis' : s.cs.stage === 'treat' ? 'Choose the treatment' : `Training case · ${s.cs.tm === 'learn' ? 'Learn' : s.cs.tm === 'practice' ? 'Practice' : 'Exam'}`}>
          {s.cs.stage === 'explore' && <Chip label="Diagnose" k="D" onClick={s.openDiagnosis} />}
          {s.cs.stage === 'diag' && DIAGNOSES.map(([id, l]) => <Chip key={id} label={l} onClick={() => s.diagnose(id)} />)}
          {s.cs.stage === 'treat' && TREATMENTS.map(([id, l]) => <Chip key={id} label={l} onClick={() => s.treat(id)} />)}
          {s.cs.stage !== 'done' && s.cs.tm !== 'exam' && <Chip label={s.cs.tm === 'learn' ? 'Hint' : 'Hint (−8)'} k="H" onClick={s.hint} />}
          {s.cs.stage === 'done' && <Chip label="Debrief" onClick={() => s.setSheet('debrief')} />}
          <Chip label="New case" k="N" onClick={() => s.setSheet('newcase')} />
          <Chip label="Exit training" onClick={s.exitCase} />
        </Section>
      )}
    </aside>
  );
}

function PlaybackBar() {
  const s = useApp();
  const seg = (v: 0.25 | 1 | 2, l: string) => (
    <button key={v} onClick={() => s.setSpeed(v)} aria-pressed={s.speed === v}
      className={`h-8 rounded-pill px-3 text-[14px] font-semibold transition-colors duration-300 ${s.speed === v ? 'bg-surface text-ink shadow-card' : 'text-ink-2 hover:text-ink'}`}>{l}</button>
  );
  const icon = 'flex h-10 w-10 items-center justify-center rounded-full hover:bg-raised transition-colors duration-300';
  return (
    <div className="glass pointer-events-auto absolute bottom-6 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-pill px-3 py-2 shadow-card" role="toolbar" aria-label="Heartbeat controls">
      <button className={icon} onClick={s.togglePause} aria-label={s.paused ? 'Play' : 'Pause'}>{s.paused ? <Play size={18} /> : <Pause size={18} />}</button>
      <button className={icon} onClick={s.restart} aria-label="Restart the beat"><RotateCcw size={18} /></button>
      <div className="mx-1 flex rounded-pill bg-raised p-1" role="group" aria-label="Speed">{seg(0.25, '0.25×')}{seg(1, '1×')}{seg(2, '2×')}</div>
      <button className={icon} onClick={() => s.setHr(-6)} aria-label="Lower the base heart rate"><Minus size={18} /></button>
      <span className="w-[96px] text-center text-[14px] font-semibold tabular-nums" title="Base (sinus) heart rate you set. The monitor shows the measured rate, which a disease can change.">Set {s.hr} bpm</span>
      <button className={icon} onClick={() => s.setHr(6)} aria-label="Raise the base heart rate"><Plus size={18} /></button>
      <button className={icon} onClick={s.toggleSound} aria-pressed={s.sound} aria-label={s.sound ? 'Sound off' : 'Sound on'}>{s.sound ? <Volume2 size={18} /> : <VolumeX size={18} />}</button>
      <button className={icon} onClick={() => bus.emit({ type: 'resetView' })} aria-label="Reset view"><LocateFixed size={18} /></button>
    </div>
  );
}

/** Step controls of a guided scene: dots, back, next, end. */
function SceneSteps() {
  const s = useApp(); const sc = s.scene!; const scene = SCENES.find((x) => x.id === sc.id)!; const n = scene.steps.length;
  return (
    <div className="mt-4 flex items-center gap-2 border-t border-black/5 pt-3">
      <span className="mr-auto text-[12px] font-semibold text-ink-2">{scene.title} · step {sc.i + 1} of {n}</span>
      <button className="chip !h-8 !px-2.5" onClick={() => s.sceneStep(-1)} disabled={sc.i === 0} aria-label="Previous step"><ChevronLeft size={16} aria-hidden /></button>
      {sc.i < n - 1
        ? <button className="pill pill-primary !h-8 inline-flex items-center gap-1 !px-3 text-[13px]" onClick={() => s.sceneStep(1)} aria-label="Next step">Next <ChevronRight size={15} aria-hidden /></button>
        : <button className="pill pill-primary !h-8 !px-3 text-[13px]" onClick={s.endScene}>Done</button>}
      <button className="chip !h-8 !px-2.5" onClick={s.endScene} aria-label="End the scene"><X size={15} aria-hidden /></button>
    </div>
  );
}

function InfoCard() {
  const msg = useApp((s) => s.msg); const mode = useApp((s) => s.mode); const scene = useApp((s) => s.scene);
  return (
    <div className="card pointer-events-auto p-6" aria-live="polite">
      <AnimatePresence mode="wait">
        <motion.div key={msg.t + msg.b} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.24 }}>
          <p className="text-[12px] font-semibold text-ink-2">{mode === 'case' ? 'Training' : 'Information'}</p>
          <h2 className="mt-1 text-[20px] font-semibold leading-tight">{msg.t}</h2>
          <p className="mt-2 text-[15px] leading-relaxed text-ink-strong">{msg.b}</p>
        </motion.div>
      </AnimatePresence>
      {scene && <SceneSteps />}
    </div>
  );
}

/** Slides a group of panels in when the simulator opens. Same box as the screen, so the panels keep their positions. */
function Slide({ from, delay, children }: { from: 'left' | 'right' | 'up'; delay: number; children: React.ReactNode }) {
  const d = from === 'left' ? { x: -28 } : from === 'right' ? { x: 28 } : { y: 20 };
  return (
    <motion.div className="pointer-events-none absolute inset-0" initial={{ opacity: 0, ...d }} animate={{ opacity: 1, x: 0, y: 0 }}
      transition={{ duration: 0.8, delay, ease: [0.22, 1, 0.36, 1] }}>{children}</motion.div>
  );
}

export function SimScreen() {
  const space = useApp((s) => s.space); const pick = useApp((s) => s.pick);
  const inProc = useApp((s) => !!s.proc && s.cs?.stage === 'proc');
  return (
    <motion.div className="pointer-events-none absolute inset-0 z-10" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.5, delay: 0.2, ease: [0, 0, 0.5, 1] }}>
      <Slide from="left" delay={0.75}>{inProc ? <ProcRail /> : space === 'body' ? <BodyRail /> : <Rail />}</Slide>
      <ToolTray />
      <ImagingCards />
      <StrokeBanner />
      <NewCaseSheet />
      <Debrief />
      <Slide from="right" delay={0.85}>
        <div className="pointer-events-none absolute right-4 top-16 z-20 flex w-[380px] flex-col gap-4">
          {pick ? <PartCard /> : <InfoCard />}
        </div>
        <div className="pointer-events-auto absolute bottom-24 right-4 z-20 w-[380px]"><Monitor /></div>
      </Slide>
      {!inProc && <Slide from="up" delay={0.95}><PlaybackBar /></Slide>}
      <Entering />
    </motion.div>
  );
}

/** A small caption while the camera flies in from the landing page. */
function Entering() {
  return (
    <motion.div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-8 z-30 flex justify-center"
      initial={{ opacity: 0, y: 8 }} animate={{ opacity: [0, 1, 1, 0], y: [8, 0, 0, -6] }} transition={{ duration: 2.1, times: [0, 0.15, 0.75, 1], ease: 'easeInOut' }}>
      <div className="flex items-center gap-3 rounded-full bg-white/95 px-5 py-2.5 text-[13px] font-medium text-ink-strong shadow-card">
        <span>Entering the simulation</span>
        <span className="relative h-[2px] w-16 overflow-hidden rounded-full bg-line">
          <motion.span className="absolute inset-y-0 left-0 w-full origin-left rounded-full bg-ink" initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 1.7, ease: [0.4, 0, 0.2, 1] }} />
        </span>
      </div>
    </motion.div>
  );
}
