import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Pause, Play, RotateCcw, Minus, Plus, Volume2, VolumeX, LocateFixed, ChevronLeft, ChevronRight, X, ScanLine, Slice, SquareDashed, Boxes, Zap, Droplets, Tags, Route, User, BicepsFlexed, Bone, Activity, Brain, CircleDot, Heart, Stethoscope, BookOpenCheck, ChartLine, Waypoints, ClipboardCheck, Syringe, Lightbulb, FileText, LogOut, Scissors, Cable, ArrowLeft, ArrowRight, TriangleAlert, ChevronDown, ChevronUp } from 'lucide-react';
import { SURPRISES } from '../procedures/surprises';
import { SCENES } from '../data/scenes';
import { SearchBox } from './SearchBox';
import { LAYER_LABELS } from '../body/BodyScene';
import { PartCard } from './PartCard';
import { useApp, type ViewKey } from '../app/store';
import { bus } from '../app/bus';
import { CONDITIONS, DIAGNOSES, TREATMENTS, type ConditionId } from '../engine/conditions';
import { OPEN_SURGERY, PROCEDURES } from '../procedures/defs';
import { Monitor } from './Monitor';
import type { SliceId } from '../heart/HeartSim';
import { ProcRail, ToolTray, ImagingCards, StrokeBanner, NewCaseSheet, Debrief } from './ProcUI';
import { CoachPanel } from '../coach/CoachPanel';
import { GLASS } from './style';
import { useSuiteRoute } from '../surgical-suite/route';
import { LayerPills, HeartHotspot, VitalsCard } from './BodyUI';

type Icon = typeof ScanLine;
const VIEWS: [ViewKey, string, string, Icon][] = [['xray', 'X-ray', 'X', ScanLine], ['slice', 'Slice', 'C', Slice], ['cut', 'Cutaway', 'V', SquareDashed], ['explode', 'Exploded', 'U', Boxes],
  ['elec', 'Electrical', 'E', Zap], ['flow', 'Blood flow', 'B', Droplets], ['labels', 'Labels', 'L', Tags]];
const SLICES: [SliceId, string][] = [['free', 'Free'], ['a4c', 'Four-chamber'], ['plax', 'Long axis'], ['saxMid', 'Short axis'], ['saxAv', 'Valve level']];
const STOPS: [string, string, string, string][] = [['RA', 'Right atrium', 'RA', '1'], ['RV', 'Right ventricle', 'RV', '2'], ['LA', 'Left atrium', 'LA', '3'], ['LV', 'Left ventricle', 'LV', '4']];
const LAYER_ICONS: Partial<Record<string, Icon>> = { skin: User, muscles: BicepsFlexed, skeleton: Bone, organs: Activity, brain: Brain, arteries: CircleDot, veins: CircleDot, flow: Droplets, heart: Heart };
const KIND_NAME = { vf: 'VF', block: 'heart block', tamp: 'tamponade' } as const;
const GROUP_OF = (id: string) => (OPEN_SURGERY.has(id) ? 'Open-heart surgery' : ['cardioversion', 'defib', 'drain'].includes(id) ? 'Rhythm and emergency' : 'Catheter');

/** A toggle or action in the side panel. On: solid dark with white text, so the state reads at a glance; off or a
 *  plain action: white with a hairline. The keyboard shortcut is in the tooltip (and aria-keyshortcuts). */
function Tile({ icon: I, label, k, on, onClick, wide, dot }: { icon?: Icon; label: string; k?: string; on?: boolean; onClick: () => void; wide?: boolean; dot?: string }) {
  return (
    <button aria-pressed={on === undefined ? undefined : !!on} onClick={onClick} title={k ? `${label} (${k})` : label} aria-keyshortcuts={k}
      className={`ix ix-pop group flex min-h-10 min-w-0 items-center gap-2 rounded-[10px] px-2.5 py-1.5 text-left text-[13px] leading-[1.15] transition-[background-color,color,box-shadow] duration-200 ${wide ? 'col-span-2' : ''}
        ${on ? 'bg-[#111111] font-medium text-white shadow-[0_1px_2px_rgba(16,18,22,.18)]' : 'ix-light bg-white text-[#2b2e33] shadow-[0_0_0_1px_rgba(17,17,17,.08)] hover:bg-[#f7f7f9] hover:text-[#111111] hover:shadow-[0_0_0_1px_rgba(17,17,17,.16)]'}`}>
      {dot ? <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: dot }} />
        : I && <I size={15} strokeWidth={on ? 2.1 : 1.8} aria-hidden className={`shrink-0 transition-colors ${on ? 'text-white' : 'text-[#7a7f88] group-hover:text-[#3c4047]'}`} />}
      {/* labels wrap instead of being cut off ("Right ventricle" on a narrow sidebar) */}
      <span className="min-w-0 flex-1 break-words">{label}</span>
    </button>
  );
}

/** An on/off row with a switch (the body's layers): many can be on at once, so a switch reads better than a fill. */
function SwitchRow({ icon: I, label, on, onClick, dot }: { icon?: Icon; label: string; on: boolean; onClick: () => void; dot?: string }) {
  return (
    <button role="switch" aria-checked={on} onClick={onClick}
      className="ix ix-light group flex h-9 w-full items-center gap-2.5 rounded-[10px] px-2.5 text-left text-[13px] text-[#2b2e33] hover:bg-[#f4f4f6] hover:text-[#111111]">
      {dot ? <span aria-hidden className="mx-[2.5px] h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: dot, opacity: on ? 1 : 0.4 }} />
        : I && <I size={15} strokeWidth={1.9} aria-hidden className={`shrink-0 ${on ? 'text-[#111111]' : 'text-[#9a9ea6]'}`} />}
      <span className={`flex-1 text-left leading-snug ${on ? 'font-medium text-[#111111]' : ''}`}>{label}</span>
      <span aria-hidden className={`relative h-[18px] w-[30px] shrink-0 rounded-full transition-colors duration-200 ${on ? 'bg-[#111111]' : 'bg-[#d6d8dd]'}`}>
        <span className={`absolute top-[2px] h-[14px] w-[14px] rounded-full bg-white shadow-[0_1px_2px_rgba(0,0,0,.25)] transition-transform duration-200 ${on ? 'translate-x-[14px]' : 'translate-x-[2px]'}`} />
      </span>
    </button>
  );
}

/** A full-width row in a list (scenes, procedures). */
function Row({ icon: I, label, on, onClick, hint }: { icon: Icon; label: string; on?: boolean; onClick: () => void; hint?: string }) {
  return (
    <button aria-pressed={on === undefined ? undefined : !!on} onClick={onClick} title={hint}
      className={`ix group flex h-9 w-full items-center gap-2.5 rounded-[10px] px-2.5 text-left text-[13px] ${on ? 'bg-[#111111] font-medium text-white' : 'ix-light text-[#2b2e33] hover:bg-[#f2f2f4]'}`}>
      <I size={15} strokeWidth={1.9} aria-hidden className={`shrink-0 ${on ? 'text-white' : 'text-[#8a8f98] group-hover:text-[#5f636b]'}`} />
      <span className="truncate">{label}</span>
      <ChevronRight size={14} aria-hidden className={`ml-auto shrink-0 transition-transform duration-200 group-hover:translate-x-0.5 ${on ? 'text-white/70' : 'text-[#c3c7cd]'}`} />
    </button>
  );
}

/** A titled group in the side panel. `grid` lays its children out two to a row. */
function Section({ title, children, grid = true, aside }: { title: string; children: React.ReactNode; grid?: boolean; aside?: React.ReactNode }) {
  return (
    <section className="pb-4 pt-1 last:pb-1">
      <h2 className="mb-2 flex items-center text-[12.5px] font-semibold text-[#111111]/55">{title}<span className="ml-auto font-medium">{aside}</span></h2>
      <div className={grid ? 'grid grid-cols-2 gap-1.5' : 'space-y-0.5'}>{children}</div>
    </section>
  );
}

const PANEL = `pointer-events-auto absolute left-4 top-16 z-20 flex max-h-[calc(100%-10rem)] w-[300px] flex-col overflow-hidden rounded-[20px] max-md:!bottom-2 max-md:!left-2 max-md:!top-auto max-md:!w-[calc(100%-16px)] max-md:!max-h-[46svh] ${GLASS}`;

/** The panel's header: where you are, and the way back. */
function PanelHead({ title, sub, back }: { title: string; sub: string; back?: { label: string; onClick: () => void } }) {
  return (
    <div className="flex items-center gap-3 px-4 pb-3 pt-4">
      {back && (
        <button className="ix ix-light grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#f2f2f4] text-[#3c4047] transition-colors hover:bg-[#e8e8ec] hover:text-[#111111]" onClick={back.onClick} aria-label={back.label} title={back.label}>
          <ArrowLeft size={16} aria-hidden />
        </button>
      )}
      <div className="min-w-0">
        <p className="text-[16px] font-semibold tracking-[-0.01em] text-[#111111]">{title}</p>
        <p className="truncate text-[12px] text-[#5f636b]">{sub}</p>
      </div>
    </div>
  );
}

function BodyRail() {
  const s = useApp();
  return (
    <aside className={PANEL} aria-label="Body controls">
      <PanelHead title="Human body" sub="Click any part to learn about it" />
      <div className="flex-1 overflow-y-auto px-4 pb-4">
        <div className="mb-3"><SearchBox /></div>
        <Section title="Show or hide" grid={false}>
          {LAYER_LABELS.map(([k, l]) => <SwitchRow key={k} icon={LAYER_ICONS[k]} dot={k === 'arteries' ? '#d0242a' : k === 'veins' ? '#2f5fd6' : undefined} label={l} on={!!s.layers[k]} onClick={() => s.toggleLayer(k)} />)}
        </Section>
        <Section title="Blood colors" grid={false}>
          <div className="space-y-1.5 text-[12.5px] leading-relaxed text-[#5f636b]">
            <p className="flex items-center gap-2"><span className="h-2 w-2 shrink-0 rounded-full bg-[#d0242a]" /> Oxygen-rich: arteries, pulmonary veins</p>
            <p className="flex items-center gap-2"><span className="h-2 w-2 shrink-0 rounded-full bg-[#2f5fd6]" /> Low-oxygen: veins, pulmonary arteries</p>
          </div>
        </Section>
      </div>
    </aside>
  );
}

/** The slice's echo views and a slider that moves the cut, with its position in millimetres. */
function SlicePanel() {
  const s = useApp();
  return (
    <div className="col-span-2 mt-1 rounded-[12px] bg-[#f2f2f4] p-3" aria-label="Slice">
      <p className="mb-2 text-[12.5px] font-semibold text-[#111111]/55">Echo views</p>
      <div className="flex flex-wrap gap-1.5">{SLICES.map(([id, l]) => (
        <button key={id} aria-pressed={s.sliceView === id} onClick={() => s.setSliceView(id)}
          className={`h-8 rounded-[9px] px-2.5 text-[12.5px] font-medium transition-colors ${s.sliceView === id ? 'bg-[#111111] text-white' : 'bg-white text-[#3c4047] hover:text-[#111111]'}`}>{l}</button>
      ))}</div>
      <label className="mt-3 block text-[12px] text-[#5d626b]">
        <span className="flex justify-between"><span>Cut position</span><span className="font-semibold tabular-nums text-[#111111]">{s.sliceMm > 0 ? '+' : ''}{s.sliceMm} mm</span></span>
        <input type="range" min={-40} max={40} step={1} value={s.sliceMm} onChange={(e) => s.setSliceMm(+e.target.value)} className="mt-1 w-full accent-[#111111]" aria-label="Cut position in millimeters" />
      </label>
      <p className="mt-1 text-[11.5px] text-[#6b7079]">{s.sliceView === 'free' ? 'W and S move the cut; A, D, Q and E turn it.' : 'W and S move the cut. The heart turns so you look straight at it.'}</p>
    </div>
  );
}


/** What moved to the Surgical Suite: the main simulator keeps the body, the beating heart, its electrical and flow
 *  views, labels, conditions, guided scenes and the quiz. */
const MAIN_VIEWS = VIEWS.filter(([k]) => k === 'elec' || k === 'flow' || k === 'labels');

/** The Surgical Suite's heart workstation: every view (X-ray, slice with echo views, cutaway, exploded, electrical,
 *  flow, labels), going inside the chambers, the operations (open-heart, catheter, rhythm and emergency), the
 *  complication drills and patient cases. Used inside the Suite only. */
export function HeartWorkbench({ onBack }: { onBack: () => void }) {
  const s = useApp();
  const groups = ['Open-heart surgery', 'Catheter', 'Rhythm and emergency'];
  // operations first; during a patient case, or inside the heart, the looking tools
  const [chosen, setTab] = useState<'operate' | 'look'>('operate');
  const tab = s.cs || s.inside || s.tour ? 'look' : chosen;
  const caseSub = s.cs ? `${s.cs.tm === 'learn' ? 'Learn mode' : s.cs.tm === 'practice' ? 'Practice mode' : 'Exam mode'}${s.cs.level ? `, level ${s.cs.level}` : ''}` : '';
  return (
    <aside className={`ui-in-left ${PANEL} !max-h-[calc(100%-5rem)]`} aria-label="Heart workstation">
      <PanelHead title="Heart workstation" sub={s.cs ? caseSub : 'Choose what to do with the heart'} back={{ label: 'Put the heart back in the chest', onClick: onBack }} />
      <div className="flex-1 overflow-y-auto px-4 pb-4 pt-1">
        {s.cs && (
          <Section title={s.cs.stage === 'diag' ? 'Your diagnosis' : s.cs.stage === 'treat' ? 'Choose the treatment' : 'Case'} grid={false}>
            {s.cs.stage === 'explore' && <Row icon={ClipboardCheck} label="Diagnose" onClick={s.openDiagnosis} />}
            {s.cs.stage === 'diag' && DIAGNOSES.map(([id, l]) => <Row key={id} icon={Stethoscope} label={l} onClick={() => s.diagnose(id)} />)}
            {s.cs.stage === 'treat' && TREATMENTS.map(([id, l]) => <Row key={id} icon={Syringe} label={l} onClick={() => s.treat(id)} />)}
            {s.cs.stage !== 'done' && s.cs.tm !== 'exam' && <Row icon={Lightbulb} label={s.cs.tm === 'learn' ? 'Hint' : 'Hint (−8)'} onClick={s.hint} />}
            {s.cs.stage === 'done' && <Row icon={FileText} label="Operation report" onClick={() => s.setSheet('debrief')} />}
            <Row icon={LogOut} label="Stop the operation" onClick={s.exitCase} />
          </Section>
        )}
        {!s.cs && (
          <div className="mb-3 flex gap-1 rounded-[14px] bg-[#111111]/[0.06] p-1" role="tablist" aria-label="Heart workstation">
            {([['operate', 'Operate'], ['look', 'Look']] as const).map(([id, l]) => (
              <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`ix flex-1 rounded-[10px] py-2 text-[13px] font-semibold ${tab === id ? 'bg-white text-[#111111] shadow-sm' : 'text-[#5f636b]'}`}>{l}</button>
            ))}
          </div>
        )}
        {tab === 'look' && <div key="look" className="ui-in">
        <Section title="View">
          {VIEWS.map(([k, l, , I]) => <Tile key={k} icon={I} label={l} on={s.view[k]} onClick={() => s.toggleView(k)} />)}
          {s.view.slice && !s.proc && !s.inside && <SlicePanel />}
        </Section>
        <Section title="Go inside" aside={s.inside ? <button className="text-[12px] font-medium text-[#111111] hover:underline" onClick={() => bus.emit({ type: 'outside' })}>Back outside</button> : null}>
          {STOPS.map(([id, l]) => <Tile key={id} label={l} on={s.inside === id} onClick={() => bus.emit({ type: 'inside', id })} />)}
          <Tile wide icon={Route} label="Blood tour" on={s.tour} onClick={() => { if (s.tour) bus.emit({ type: 'outside' }); else { useApp.setState({ tour: true }); bus.emit({ type: 'inside', id: 'RA' }); } }} />
        </Section>
        </div>}
        {tab === 'operate' && <div key="operate" className="ui-in">
        {!s.cs && (
          <>
            {groups.map((g) => (
              <Section key={g} title={g === 'Catheter' ? 'Catheter procedures (live X-ray)' : g} grid={false}>
                {TREATMENTS.filter(([id]) => GROUP_OF(id) === g).map(([id]) => <Row key={id} icon={g === 'Open-heart surgery' ? Scissors : g === 'Catheter' ? Cable : Zap} label={PROCEDURES[id].name} onClick={() => s.practise(id)} />)}
              </Section>
            ))}
            <Section title="Complication drills" grid={false} aside={<span className="text-[#c4161c]">emergency</span>}>
              {SURPRISES.map((x) => <Row key={x.proc} icon={TriangleAlert} label={`${PROCEDURES[x.proc].name} · ${KIND_NAME[x.kind]}`} hint={x.name} onClick={() => s.practise(x.proc, { surprise: true })} />)}
            </Section>
            <button className="pill pill-primary mb-2 w-full" onClick={() => s.setSheet('newcase')}><Stethoscope size={16} aria-hidden /> Start a patient case</button>
          </>
        )}
        </div>}
      </div>
    </aside>
  );
}

/** The way into the operating room: a button of its own on the dashboard, with a picture of the room behind the door. */
function RoomButton() {
  return (
    <button onClick={() => useSuiteRoute.getState().openSuite()} data-testid="enter-room"
      className="group pointer-events-auto relative isolate block h-[132px] w-full shrink-0 overflow-hidden rounded-[20px] bg-[#0d1a24] text-left text-white shadow-[0_18px_40px_-22px_rgba(16,18,22,.6)] outline-offset-4 focus-visible:outline-2 focus-visible:outline-[#ce1126] active:scale-[.985] transition-transform duration-200">
      <img src={`${import.meta.env.BASE_URL}landing/operating-room.webp`} alt="" className="absolute inset-0 -z-10 h-full w-full object-cover transition-transform duration-700 ease-[cubic-bezier(.22,1,.36,1)] group-hover:scale-[1.07]" />
      <span aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-black/85 via-black/35 to-black/0" />
      <span className="absolute inset-x-4 bottom-3.5 flex items-center justify-between gap-3">
        <span className="text-[17px] font-semibold leading-tight tracking-[-0.01em]">Enter the operating room</span>
        <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#ce1126] transition-transform duration-300 group-hover:translate-x-1"><ArrowRight size={19} /></span>
      </span>
    </button>
  );
}

type Tab = 'explore' | 'learn';
const TABS: [Tab, string][] = [['explore', 'Explore'], ['learn', 'Learn']];
const tabKey = 'cv.railTab';
function readTab(): Tab { try { const t = sessionStorage.getItem(tabKey); return t === 'learn' ? t : 'explore'; } catch { return 'explore'; } }

function Rail() {
  const s = useApp();
  const [tab, setTab] = useState<Tab>(readTab);
  const pick = (t: Tab) => { setTab(t); try { sessionStorage.setItem(tabKey, t); } catch { /* private mode */ } };
  // a guided scene that is running belongs to the Learn tab: show it there
  useEffect(() => { if (s.scene && tab !== 'learn') pick('learn'); }, [s.scene]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <aside className={PANEL} aria-label="Controls">
      <PanelHead title="The heart" sub="Live and beating. Click any part." back={{ label: 'Back to the body', onClick: () => s.setSpace('body') }} />
      <div className="px-4 pb-3">
        <SearchBox />
        <div role="tablist" aria-label="Panel" className="mt-3 grid grid-cols-2 rounded-[11px] bg-[#f2f2f4] p-1">
          {TABS.map(([id, l]) => (
            <button key={id} role="tab" aria-selected={tab === id} onClick={() => pick(id)}
              className={`relative h-8 rounded-[8px] text-[13px] font-medium transition-colors ${tab === id ? 'text-[#111111]' : 'text-[#5f636b] hover:text-[#111111]'}`}>
              {tab === id && <motion.span layoutId="rail-tab" aria-hidden className="absolute inset-0 -z-0 rounded-[8px] bg-white shadow-[0_1px_2px_rgba(16,18,22,.12)]" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
              <span className="relative">{l}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="flex-1 overflow-y-auto px-4 pb-4 pt-1">
        {tab === 'explore' && (
          <>
            <Section title="View">
              {MAIN_VIEWS.map(([k, l, key, I]) => <Tile key={k} icon={I} label={l} k={key} on={s.view[k]} onClick={() => s.toggleView(k)} />)}
            </Section>
            <Section title="Condition" aside={<span className="text-[#5f636b]">{CONDITIONS[s.cond].short}</span>}>
              {(Object.keys(CONDITIONS) as ConditionId[]).map((c) => <Tile key={c} label={CONDITIONS[c].short} on={s.cond === c} onClick={() => s.setCond(c)} />)}
            </Section>
          </>
        )}
        {tab === 'learn' && (
          <>
            <Section title="Guided scenes" grid={false}>
              {SCENES.map((sc) => <Row key={sc.id} icon={Waypoints} label={sc.title} on={s.scene?.id === sc.id} onClick={() => (s.scene?.id === sc.id ? s.endScene() : s.startScene(sc.id))} />)}
            </Section>
            <Section title="Check yourself">
              <Tile icon={BookOpenCheck} label="Quiz" k="K" onClick={() => { useApp.setState({ quiz: null }); s.setSheet('quiz'); }} />
              <Tile icon={ChartLine} label="Progress" k="P" onClick={() => s.setSheet('progress')} />
            </Section>
          </>
        )}
      </div>
    </aside>
  );
}

function PlaybackBar() {
  const s = useApp();
  const seg = (v: 0.25 | 1 | 2, l: string) => (
    <button key={v} onClick={() => s.setSpeed(v)} aria-pressed={s.speed === v}
      className={`ix ix-light relative h-7 rounded-[8px] px-2.5 text-[12.5px] font-semibold ${s.speed === v ? 'text-[#111111]' : 'text-[#5d626b] hover:text-[#111111]'}`}>
      {s.speed === v && <motion.span layoutId="speed-thumb" aria-hidden className="absolute inset-0 -z-10 rounded-[8px] bg-white shadow-[0_1px_2px_rgba(16,18,22,.14)]" transition={{ type: 'spring', stiffness: 500, damping: 36 }} />}
      {l}</button>
  );
  const icon = 'ix ix-light flex h-9 w-9 items-center justify-center rounded-[10px] text-[#2b2e33] hover:bg-[#f1f2f4] hover:text-[#111111] [&_svg]:transition-transform [&_svg]:duration-200 hover:[&_svg]:scale-110';
  const sep = <span aria-hidden className="mx-1 h-6 w-px bg-black/[0.07]" />;
  return (
    <div className={`pointer-events-auto absolute bottom-6 left-1/2 z-20 flex max-w-[calc(100vw-16px)] -translate-x-1/2 items-center gap-1 overflow-x-auto rounded-[16px] px-2 py-1.5 ${GLASS}`} role="toolbar" aria-label="Heartbeat controls">
      <button className={icon} onClick={s.togglePause} aria-label={s.paused ? 'Play' : 'Pause'} title={s.paused ? 'Play' : 'Pause'}>{s.paused ? <Play size={17} /> : <Pause size={17} />}</button>
      <button className={icon} onClick={s.restart} aria-label="Restart the beat" title="Restart the beat"><RotateCcw size={17} /></button>
      {sep}
      <div className="flex rounded-[10px] bg-[#f2f2f4] p-1" role="group" aria-label="Speed">{seg(0.25, '0.25×')}{seg(1, '1×')}{seg(2, '2×')}</div>
      {sep}
      <button className={icon} onClick={() => s.setHr(-6)} aria-label="Lower the base heart rate" title="Lower the base heart rate"><Minus size={17} /></button>
      <span className="w-[84px] text-center leading-tight" title="Sinus (SA node) rate you set, in beats per minute. The monitor's HR is the measured ventricular rate: in complete heart block the ventricles beat slowly on their own (about 40/min) while the atria keep this rate; atrial fibrillation and other rhythms also change it.">
        <span className="block text-[15px] font-semibold tabular-nums text-[#111111]">{s.hr}</span>
        <span className="block text-[11px] font-medium text-[#5f636b]">beats/min</span>
      </span>
      <button className={icon} onClick={() => s.setHr(6)} aria-label="Raise the base heart rate" title="Raise the base heart rate"><Plus size={17} /></button>
      {sep}
      <button className={icon} onClick={s.toggleSound} aria-pressed={s.sound} aria-label={s.sound ? 'Sound off' : 'Sound on'} title={s.sound ? 'Sound off' : 'Sound on'}>{s.sound ? <Volume2 size={17} /> : <VolumeX size={17} />}</button>
      <button className={icon} onClick={() => bus.emit({ type: 'resetView' })} aria-label="Reset view" title="Reset view"><LocateFixed size={17} /></button>
    </div>
  );
}

/** Step controls of a guided scene: dots, back, next, end. */
function SceneSteps() {
  const s = useApp(); const sc = s.scene!; const scene = SCENES.find((x) => x.id === sc.id)!; const n = scene.steps.length;
  return (
    <div className="mt-3 flex items-center gap-2 border-t border-black/[0.06] pt-3">
      <span className="mr-auto text-[12px] font-semibold text-ink-2">{scene.title}, step {sc.i + 1} of {n}</span>
      <button className="chip !h-8 !px-2.5" onClick={() => s.sceneStep(-1)} disabled={sc.i === 0} aria-label="Previous step"><ChevronLeft size={16} aria-hidden /></button>
      {sc.i < n - 1
        ? <button className="pill pill-primary !h-8 inline-flex items-center gap-1 !px-3 text-[13px]" onClick={() => s.sceneStep(1)} aria-label="Next step">Next <ChevronRight size={15} aria-hidden /></button>
        : <button className="pill pill-primary !h-8 !px-3 text-[13px]" onClick={s.endScene}>Done</button>}
      <button className="chip !h-8 !px-2.5" onClick={s.endScene} aria-label="End the scene"><X size={15} aria-hidden /></button>
    </div>
  );
}

export function InfoCard() {
  const msg = useApp((s) => s.msg); const scene = useApp((s) => s.scene);
  // can be folded to its title to give the heart more room; new information unfolds it again
  const [open, setOpen] = useState(true);
  useEffect(() => { setOpen(true); }, [msg.t, msg.b]);
  return (
    <div className={`pointer-events-auto rounded-[20px] px-4 py-3.5 ${GLASS}`} aria-live="polite">
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={msg.t + msg.b} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
          <div className="flex items-start gap-2">
            <h2 className="min-w-0 flex-1 pt-0.5 text-[16px] font-semibold leading-snug text-[#111111]">{msg.t}</h2>
            <button onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={open ? 'Fold the information card' : 'Unfold the information card'}
              className="ix ix-light -mr-1 grid h-7 w-7 shrink-0 place-items-center rounded-full text-[#5f636b] hover:bg-[#f2f2f4] hover:text-[#111111]">
              {open ? <ChevronUp size={16} aria-hidden /> : <ChevronDown size={16} aria-hidden />}
            </button>
          </div>
          {open && <p className="mt-1.5 text-[13.5px] leading-relaxed text-[#424245]">{msg.b}</p>}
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

/** Mounts the panels a few frames apart after the simulator opens, so no single frame does all the work
 *  (measured on a laptop GPU: one 76 ms frame at the click before, as everything mounted at once). */
function useStaged(times: number[]) {
  const [n, setN] = useState(0);
  useEffect(() => { const ids = times.map((t, i) => window.setTimeout(() => setN((v) => Math.max(v, i + 1)), t)); return () => ids.forEach(clearTimeout); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return n;
}

export function SimScreen() {
  const space = useApp((s) => s.space); const pick = useApp((s) => s.pick);
  const inProc = useApp((s) => !!s.proc && s.cs?.stage === 'proc');
  const stage = useStaged([40, 110, 180, 250]);
  const [panel, setPanel] = useState(false);   // on a phone the panel opens from a button, so the heart is seen first
  return (
    <motion.div className="pointer-events-none absolute inset-0 z-10" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.3, ease: [0.4, 0, 1, 1] } }} transition={{ duration: 0.45, delay: 0.15, ease: [0, 0, 0.5, 1] }}>
      {/* the panels arrive one after another as the heart settles: left, top, right, then the controls */}
      {stage >= 4 && space === 'body' && !inProc && <><HeartHotspot /><Slide from="up" delay={0.25}><LayerPills /></Slide></>}
      {stage >= 1 && <Slide from="left" delay={0.38}><div className={`contents ${inProc || panel ? '' : 'max-md:[&>aside]:hidden'} max-md:[&>aside]:!bottom-[84px]`}>{inProc ? <ProcRail /> : space === 'body' ? <BodyRail /> : <Rail />}</div></Slide>}
      {!inProc && <button onClick={() => setPanel((v) => !v)} aria-expanded={panel} className="pill pointer-events-auto absolute right-4 top-16 z-30 !min-h-11 border border-[#e6e8eb] !bg-white !px-5 md:hidden">{panel ? 'Close' : 'Explore'}</button>}
      <ToolTray />
      <ImagingCards />
      <StrokeBanner />
      <NewCaseSheet />
      <Debrief />
      <CoachPanel />
      {stage >= 2 && <Slide from="right" delay={0.44}>
        <div className="pointer-events-none absolute right-4 top-16 z-20 flex w-[320px] flex-col gap-4 max-md:hidden">
          {pick ? <PartCard /> : <InfoCard />}
          {!pick && !inProc && <RoomButton />}
          {space === 'body' && !inProc && <VitalsCard />}
        </div>
        {/* the bedside monitor belongs to the heart view; it stays mounted (VR shows its canvas) */}
        <div className={`pointer-events-auto absolute bottom-24 right-4 z-20 w-[320px] max-md:hidden ${space === 'body' && !inProc ? 'hidden' : ''}`}><Monitor /></div>
      </Slide>}
      {stage >= 3 && !inProc && <Slide from="up" delay={0.5}><PlaybackBar /></Slide>}
    </motion.div>
  );
}

