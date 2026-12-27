// Desktop controls for the hands-on procedures: the step card with its controls, the instrument tray,
// the live X-ray and ICE images, the case-mode chooser and the debrief.
import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Info, ChevronUp, ChevronDown, RotateCcw, RotateCw, X, Download, Lightbulb, Timer, GraduationCap, Hand, Play, Check, ChevronsRight, Layers } from 'lucide-react';
import { useApp, type TrainMode } from '../app/store';
import { session } from '../procedures/session';
import { OPEN_SURGERY, PROCEDURES, TOOLS, lower, TRAY, type ToolId } from '../procedures/defs';
import { guideOf, howTo, isWarning, splitStep } from '../procedures/guide';
import { printReport } from './reportPrint';
import { imaging } from '../procedures/Imaging';
import { GLASS, DEVICE } from './style';
import { CONDITIONS, TREATMENT_FOR, TREATMENT_WHY, CASES, DIAGNOSES } from '../engine/conditions';
import { downloadCSV, downloadJSON, listAttempts, type Attempt } from '../app/attempts';
import type { Assessment } from '../assessment/types';
import { updateAttempt } from '../app/attempts';
import { adaptiveCase, generateCase, newSeed, type SeededCase } from '../training/cases';
import { useComfort, fmsAdjust, clampFms, FMS_MAX } from '../vr/comfort';
import { METRIC_SOURCES } from '../assessment/types';
import { useDemo, runDemo, stopDemo } from '../surgical-suite/station/demo';
import { scriptedReference, REFERENCE_LABEL, type Reference } from '../replay/reference';
import type { TreatmentId } from '../engine/conditions';
import { RECOGNISE_S, RESCUE_S } from '../procedures/surprises';

const TOOL_SHORT: Partial<Record<ToolId, string>> = { needle: 'Drain needle', pacingWire: 'Pacing wire', transseptal: 'Transseptal', leadless: 'Leadless pacer', pads: 'Pads', paddles: 'Paddles', stent: 'Stent', tavr: 'TAVR valve', occluder: 'Occluder', needleHolder: 'Needle holder', prosthesis: 'Surgical valve', ring: 'Mitral ring', watchman: 'Watchman plug', pfa: 'PFA catheter' };

/** A button that acts while it is held down (mouse, touch or pen). */
function HoldButton({ onHold, children, label, className = 'pill pill-quiet', k }: { onHold: (on: boolean) => void; children: React.ReactNode; label: string; className?: string; k?: string }) {
  const on = useRef(false);
  const end = () => { if (on.current) { on.current = false; onHold(false); } };
  return (
    <button className={`${className} select-none touch-none`} aria-label={label}
      onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture?.(e.pointerId); on.current = true; onHold(true); }}
      onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}
      onKeyDown={(e) => { if ((e.key === ' ' || e.key === 'Enter') && !on.current) { e.preventDefault(); e.stopPropagation(); on.current = true; onHold(true); } }}
      onKeyUp={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.stopPropagation(); end(); } }}>
      {children}{k && <span className="kbd ml-2" aria-hidden>{k}</span>}
    </button>
  );
}

function Meter({ value, label, tone = 'accent' }: { value: number; label: string; tone?: 'accent' | 'warn' | 'ok' }) {
  const c = tone === 'warn' ? 'bg-[#ff3b30]' : tone === 'ok' ? 'bg-[#30d158]' : 'bg-accent';
  return (
    <div className="mt-2">
      <div className="mb-1 flex justify-between text-[12px] font-semibold text-ink-2"><span>{label}</span></div>
      <div className="h-2 overflow-hidden rounded-pill bg-raised"><div className={`h-full ${c} transition-[width] duration-100`} style={{ width: `${Math.round(Math.min(1, Math.max(0, value)) * 100)}%` }} /></div>
    </div>
  );
}

function offsetText(off: number, tol: number | null) {
  const a = Math.abs(off);
  if (tol != null && a <= tol) return `On the mark (${off >= 0 ? '+' : '−'}${a.toFixed(1)} mm)`;
  return off < 0 ? `${a.toFixed(1)} mm short of the mark: push` : `${a.toFixed(1)} mm past the mark: pull back`;
}

/** The parts of an open-heart operation, with the current one marked, so the learner knows where in it they are. */
const PHASES = ['Stop the heart', 'Open', 'Repair', 'Close', 'Restart'];
function phaseOf(): number | null {
  const run = session.run, s = run?.step; if (!run || !OPEN_SURGERY.has(run.id)) return null;
  if (run.done) return PHASES.length;
  if (!s || s.urgent) return null;
  if (s.kind === 'target' && s.target === 'sternum') return 0;
  if (s.kind === 'press' && (s.label === 'Start bypass' || s.label.startsWith('Clamp the aorta'))) return 0;
  if ((s.kind === 'points' && s.act === 'cut') || (s.kind === 'target' && s.target.endsWith('Open'))) return 1;
  if (s.kind === 'points' && s.pts[0].endsWith('Close1')) return 3;
  return run.d.open.clamp && !(s.kind === 'choice' && s.question.startsWith('Before taking the clamp')) && !(s.kind === 'press' && s.label === 'Release the clamp') ? 2 : 4;
}
/** "Part 2 of 5: Open", so the learner knows where in the operation they are. */
function phaseText() { const k = phaseOf(); return k == null || k >= PHASES.length ? null : PHASES[k]; }
/** Watch the step being done, or the rest of the operation (counts as a hint; not in Exam). Only at the workstation. */
function DemoButtons() {
  const station = useApp((s) => s.station), done = useApp((s) => !!s.proc?.done), tm = useApp((s) => s.cs?.tm);
  const d = useDemo();
  if (!station || done || tm === 'exam') return null;
  if (d.on) return <button className="pill mt-4 w-full border border-line bg-white" onClick={stopDemo}><X size={15} aria-hidden /> Stop, I will do it</button>;
  return (
    <div className="mt-4 flex gap-1.5">
      <button className="chip flex-1 justify-center whitespace-nowrap !px-3" onClick={() => void runDemo(false)} title={tm === 'practice' ? 'Costs the points of a hint' : undefined}><Play size={14} aria-hidden /> Do this step for me</button>
      <button className="chip justify-center whitespace-nowrap !px-3" onClick={() => void runDemo(true)} title="Watch the rest of the operation">Watch all</button>
    </div>
  );
}

/** One line of the step: a number (a tick once done), what to do, and its controls while it is the current one. */
function Do({ n, state, title, children }: { n: number; state: 'done' | 'now' | 'later'; title: string; children?: React.ReactNode }) {
  return (
    <li className="flex gap-3" aria-current={state === 'now' ? 'step' : undefined}>
      <span aria-hidden className={`mt-px grid h-6 w-6 shrink-0 place-items-center rounded-full text-[12px] font-semibold transition-colors duration-300 ${state === 'done' ? 'bg-[#1f9d45] text-white' : state === 'now' ? 'bg-[#111] text-white' : 'border border-line text-ink-2'}`}>
        {state === 'done' ? <Check size={14} strokeWidth={3} /> : n}</span>
      <div className="min-w-0 flex-1">
        <p className={state === 'now' ? 'text-[16px] font-semibold leading-snug text-ink' : `text-[14px] leading-6 ${state === 'done' ? 'text-[#1f7a45]' : 'text-ink-2'}`}>{title}</p>
        {state === 'now' && children}
      </div>
    </li>
  );
}

/** What just happened: a tick when the last step went well, a warning (with what to do) when something was wrong. */
function Feedback() {
  const msg = useApp((s) => s.msg); const i = useApp((s) => s.proc?.i ?? 0);
  const tm = useApp((s) => s.cs?.tm), last = session.run?.steps[i - 1], prev = last?.done, warn = isWarning(msg.t);
  if (!warn && msg.t !== prev) return null;
  // a wrong answer that lets the operation go on (its harm comes later) is not a success: say why it was wrong
  if (!warn && last?.kind === 'choice') {
    const l = [...session.run!.log].reverse().find((x) => last.options.some((o) => x.text.startsWith(`${o.label}: `)));
    const o = l && last.options.find((x) => l.text.startsWith(`${x.label}: `));
    if (o && !o.ok) return tm === 'exam' ? null : <div role="alert" className="ui-in mt-3 rounded-xl bg-[#fff4d6] px-3 py-2 text-[13px] leading-snug text-[#5c4300]"><b>Not the safe choice.</b> {o.why}</div>;
  }
  const body = warn && msg.b !== session.run?.step?.text ? msg.b : '';
  return warn
    ? <div key={msg.t + msg.b} role="alert" className="ui-in mt-3 rounded-xl bg-[#fff4d6] px-3 py-2 text-[13px] leading-snug text-[#5c4300]"><b>{msg.t}.</b> {body}</div>
    : <p key={msg.t} className="ui-in mt-3 flex gap-2 text-[13px] leading-snug text-[#1f7a45]"><Check size={16} strokeWidth={2.6} aria-hidden className="mt-px shrink-0" />{msg.t}</p>;
}

/** The learning board: one step at a time, in the order the hands do it (take the instrument, then the action). */
export function ProcRail() {
  const p = useApp((s) => s.proc); const cs = useApp((s) => s.cs); const coach = useApp((s) => s.coach); const demo = useDemo((s) => s.on);
  const { holdAction, pressAction, chooseOption, hint, exitCase } = useApp.getState();
  const [now, setNow] = useState(0);
  useEffect(() => { const id = setInterval(() => setNow(performance.now()), 500); return () => clearInterval(id); }, []);
  if (!p || !cs) return null;
  const move = (dir: number, slow = false) => (on: boolean) => { session.input.dir = on ? dir : 0; session.input.slow = slow; };
  const turn = (dir: number) => (on: boolean) => { session.input.turn = on ? dir : 0; };
  const needTool = !!p.tool && p.held !== p.tool;
  const secs = Math.max(0, Math.round(((now || performance.now()) - cs.t0) / 1000));
  const g = guideOf(p), how = howTo(p), phase = phaseText();
  const nx = cs.tm !== 'exam' && !p.done && !p.urgent ? session.run?.steps[p.i + 1] : undefined, next = nx && splitStep(nx.text, nx.tool ?? null);
  const near = p.offMm != null && p.tol != null && Math.abs(p.offMm) <= p.tol;
  // which way to move: that button glows
  const want = p.showGuide && p.moving && !near && p.offMm != null ? (p.offMm < 0 ? 1 : -1) : 0;
  const total = session.run?.step?.kind === 'points' ? session.run.step.pts.length : 0;
  return (
    <aside className={`ui-in-left pointer-events-auto absolute left-4 top-16 z-20 max-h-[calc(100%-6rem)] w-[300px] max-md:!bottom-2 max-md:!left-2 max-md:!top-auto max-md:!w-[calc(100%-16px)] max-md:!max-h-[44svh] overflow-y-auto rounded-[20px] p-5 ${GLASS}`} aria-label="Procedure">
      <div className="flex items-center justify-between gap-2 text-[12px] font-semibold">
        <p className="truncate text-ink">{p.name}</p>
        {cs.timeLimit ? (() => { const left = Math.max(0, cs.timeLimit - secs); return (
          <span className={`inline-flex shrink-0 items-center gap-1 tabular-nums ${left < 60 ? 'text-[#c4161c]' : 'text-ink-2'}`} aria-label={`Time left ${Math.floor(left / 60)} minutes ${left % 60} seconds`} data-testid="time-left">
            <Timer size={13} aria-hidden />{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')} left</span>); })()
          : cs.tm === 'exam' ? <span className="inline-flex shrink-0 items-center gap-1 tabular-nums text-ink-2"><Timer size={13} aria-hidden />{Math.floor(secs / 60)}:{String(secs % 60).padStart(2, '0')}</span>
          : <span className="shrink-0 text-ink-2">{cs.tm === 'learn' ? 'Learn' : 'Practice'}</span>}
      </div>
      <div className="mt-2.5 flex gap-1" aria-hidden>
        {Array.from({ length: p.n }, (_, i) => <span key={i} className={`h-1.5 flex-1 rounded-pill transition-colors duration-500 ${i < p.i || p.done ? 'bg-[#30d158]' : i === p.i ? 'bg-[#111]' : 'bg-line'}`} />)}
      </div>
      <p className="mt-1.5 text-[12px] text-ink-2">Step {p.i + 1} of {p.n}{phase && <> · <span className="font-semibold text-ink">{phase}</span></>}</p>
      {p.alarm && <AlarmCard a={p.alarm} />}
      <Feedback />
      {p.done ? <h2 className="ui-in mt-3 text-[17px] font-semibold">Finished</h2> : (
        <ol key={p.i} className="ui-in mt-4 flex flex-col gap-3.5" aria-live="polite" aria-label="What to do now">
          {g.take && (
            <Do n={1} state={needTool ? 'now' : 'done'} title={p.showGuide || !needTool ? `Take the ${g.take}` : 'Take the right instrument'}>
              {p.showGuide
                ? <><button className="pill pill-primary mt-2.5 w-full" disabled={demo} onClick={() => useApp.getState().pickTool(p.tool!)}><Hand size={16} aria-hidden /> Take it</button>
                    {!OPEN_SURGERY.has(p.id) && <p className="mt-2 text-[12.5px] leading-snug text-ink-2">{TOOLS[p.tool!].what}</p>}</>
                : <p className="mt-1.5 text-[13px] text-ink-2">Choose it from the tray below.</p>}
            </Do>
          )}
          <Do n={g.take ? 2 : 1} state={needTool ? 'later' : 'now'} title={p.kind === 'choice' && p.question ? p.question : g.main}>
            {p.kind === 'choice' ? (
              <div className="mt-2.5 flex flex-col gap-2">{p.options.map((o, i) => (
                <button key={o.id} className={`pill h-auto min-h-[40px] !justify-start whitespace-normal border bg-white py-2 text-left !text-[14px] leading-snug ${p.urgent ? 'border-[#f1d0cd] hover:bg-[#fff6f5]' : 'border-line hover:border-[#111]'}`} onClick={() => chooseOption(o.id)}>
                  <span className="kbd mr-1 shrink-0" aria-hidden>{i + 1}</span>{o.label}
                </button>
              ))}</div>
            ) : how && <p className="mt-1.5 text-[13.5px] leading-snug text-[#1f7a45]">{how}</p>}

            {p.kind === 'points' && (
              <div className="mt-2.5 flex items-center gap-1.5" aria-label={`${total - p.ptsLeft} of ${total} done`}>
                {Array.from({ length: total }, (_, i) => <span key={i} aria-hidden className={`h-2.5 w-2.5 rounded-full transition-colors duration-300 ${i < total - p.ptsLeft ? 'bg-[#1f9d45]' : 'border-[1.5px] border-[#a9afb8]'}`} />)}
                <span className="ml-1 text-[12.5px] font-semibold tabular-nums text-ink-2">{total - p.ptsLeft} of {total}</span>
              </div>
            )}
            {p.kind === 'points' && p.showGuide && p.riskyPts.length > 0 && <p className="mt-2 text-[12.5px] leading-snug text-[#8a5300]">Keep off the orange marks: the heart's wiring runs there.</p>}

            {p.moving && (
              <div className="mt-2.5">
                {p.offMm != null && p.kind !== 'rotate' && <p className={`mb-2 text-[14px] font-semibold tabular-nums ${near ? 'text-[#1f7a45]' : 'text-ink'}`} aria-live="off">{offsetText(p.offMm, p.tol)}</p>}
                <div className="grid grid-cols-2 gap-1.5">
                  <HoldButton label="Push the catheter" onHold={move(1)} k="↑" className={`pill pill-quiet !px-3 ${want > 0 ? 'ix-hint' : ''}`}><ChevronUp size={16} aria-hidden /> Push</HoldButton>
                  <HoldButton label="Pull the catheter back" onHold={move(-1)} k="↓" className={`pill pill-quiet !px-3 ${want < 0 ? 'ix-hint' : ''}`}><ChevronDown size={16} aria-hidden /> Pull</HoldButton>
                  {p.kind !== 'reach' && <><HoldButton label="Push slowly" onHold={move(1, true)} className="chip justify-center">Slowly in</HoldButton>
                  <HoldButton label="Pull back slowly" onHold={move(-1, true)} className="chip justify-center">Slowly out</HoldButton></>}
                </div>
                {p.force > 0.05 && <Meter value={p.force} label={`Pressing on the wall: ${Math.round(p.force * 100)} %`} tone={p.force > 0.6 ? 'warn' : 'accent'} />}
              </div>
            )}
            {p.kind === 'rotate' && (
              <div className="mt-2.5">
                <div className="grid grid-cols-2 gap-1.5">
                  <HoldButton label={`Turn the ${p.id === 'pfa' ? 'catheter' : 'clip'} left`} onHold={turn(-1)} k="←" className="pill pill-quiet !px-3"><RotateCcw size={16} aria-hidden /> Turn</HoldButton>
                  <HoldButton label={`Turn the ${p.id === 'pfa' ? 'catheter' : 'clip'} right`} onHold={turn(1)} k="→" className="pill pill-quiet !px-3"><RotateCw size={16} aria-hidden /> Turn</HoldButton>
                </div>
                {p.angle != null && <p className={`mt-2 text-[14px] font-semibold ${Math.abs(p.angle) <= 12 ? 'text-[#1f7a45]' : ''}`}>{p.id === 'pfa' ? `Splines ${Math.abs(Math.round(p.angle))}° from the gaps` : `Arms ${Math.abs(Math.round(p.angle))}° off the leak`}</p>}
              </div>
            )}
            {(p.kind === 'press' || p.kind === 'rotate') && <button className="pill pill-primary mt-2.5 h-auto min-h-[44px] w-full whitespace-normal py-2 leading-snug" onClick={pressAction}>{p.label} <span className="kbd ml-1 !text-white" aria-hidden>Enter</span></button>}
            {p.kind === 'hold' && (
              <div className="mt-2.5">
                <HoldButton label={p.label ?? 'Hold'} onHold={holdAction} className="pill pill-primary w-full" k="Space">{p.label}</HoldButton>
                {p.gauge && <Meter value={p.gauge.value} label={p.gauge.label} tone={p.gauge.value > 1.05 ? 'warn' : p.gauge.value >= 1 ? 'ok' : 'accent'} />}
              </div>
            )}
            {g.tip && !(p.riskyPts.length && p.showGuide) && <p className="mt-2.5 text-[12.5px] leading-relaxed text-ink-2">{g.tip}</p>}
          </Do>
        </ol>
      )}

      <DemoButtons />
      <div className="mt-3 flex items-center gap-1 border-t border-line pt-3 text-[12.5px]">
        {cs.tm === 'practice' && !p.done && <button className="chip whitespace-nowrap !px-2.5" onClick={hint}><Lightbulb size={14} aria-hidden /> Hint (−8)</button>}
        <button className="chip whitespace-nowrap !px-2.5" aria-pressed={coach} onClick={() => useApp.getState().setCoach(!coach)} title="Ask why (H)" aria-keyshortcuts="H"><GraduationCap size={14} aria-hidden /> Coach</button>
        <button className="chip ml-auto whitespace-nowrap !px-2.5 !border-[#f0c9cc] !text-[#b4232b] hover:!border-[#e59aa0] hover:!bg-[#fff6f6]" onClick={exitCase} title="Stop the procedure"><X size={14} aria-hidden /> End</button>
      </div>
      {(p.wrong > 0 || p.complications > 0) && <p className="mt-2 text-[12px] text-ink-2">Mistakes {p.wrong} · Complications {p.complications}</p>}
      {next && <p className="mt-2.5 flex gap-1.5 text-[12px] leading-snug text-ink-2"><ChevronsRight size={14} aria-hidden className="mt-px shrink-0" /><span>Next: {nx!.tool && nx!.tool !== p.tool ? `take the ${next.take}` : lower(next.main.replace(/\.$/, '').replace(/^(.{24,}?)(, | so | until ).*$/s, '$1'))}</span></p>}
    </aside>
  );
}

/** The tray has two sections, like two trolleys: catheter-lab instruments and surgical instruments. */
const groupOf = (t: ToolId): 'cath' | 'open' => (TOOLS[t].kind === 'open' ? 'open' : 'cath');

export function ToolTray() {
  const p = useApp((s) => s.proc); const cs = useApp((s) => s.cs);
  const [grp, setGrp] = useState<'cath' | 'open'>('cath'); const [all, setAll] = useState(false);
  const id = p?.id, guided = !!p && !!cs && (cs.tm === 'learn' || p.showGuide), need = p?.tool ?? null, held = p?.held ?? null;
  // a new procedure opens its own section; a held tool shows where it came from; with the guide on, the section of the needed tool opens
  useEffect(() => { if (id) setGrp(OPEN_SURGERY.has(id) || id === 'drain' || id === 'defib' ? 'open' : 'cath'); }, [id]);
  useEffect(() => { if (held) setGrp(groupOf(held)); }, [held]);
  useEffect(() => { if (guided && need) setGrp(groupOf(need)); }, [guided, need]);
  if (!p || p.done || !cs) return null;
  // guided: only this operation's instruments, in the order they are used (the whole trolley is one click away)
  const set = guided && !all ? [...new Set((session.run?.steps ?? []).map((x) => x.tool).filter((x): x is ToolId => !!x))] : null;
  const glow = (t: ToolId) => p.tool === t && p.held !== t && (cs.tm === 'learn' || p.showGuide);
  const tab = (g: 'cath' | 'open', label: string) => (
    <button role="tab" aria-selected={grp === g} onClick={() => setGrp(g)}
      className={`chip !h-7 !min-h-0 !px-3.5 !text-[12px] ${grp === g ? '!bg-ink !text-white' : ''} ${guided && need && groupOf(need) === g && grp !== g ? 'ix-hint' : ''}`}>{label}</button>
  );
  return (
    <div className={`ui-in pointer-events-auto absolute bottom-3 z-20 rounded-[20px] px-2 py-2 ${session.run && useApp.getState().proc?.showGuide ? 'max-md:hidden' : 'max-md:!left-2 max-md:!right-2 max-md:!max-w-none max-md:!translate-x-0 max-md:!bottom-[calc(44svh+16px)]'} ${set ? 'left-1/2 max-w-[calc(100vw-690px)] -translate-x-1/2 min-w-[300px]' : 'left-[332px] right-[352px]'} ${GLASS}`} role="toolbar" aria-label="Instrument tray">
      {!set && <div className="mb-1.5 flex justify-center gap-1" role="tablist" aria-label="Tray section">
        {tab('cath', 'Catheter lab')}{tab('open', 'Surgical')}
        {guided && <button className="chip !h-7 !min-h-0 !px-3 !text-[12px]" onClick={() => setAll(false)}>Only what I need</button>}
        <button className="chip !h-7 !min-h-0 !px-3 !text-[12px] inline-flex items-center gap-1" onClick={() => useApp.getState().openToolCard(p.held ?? p.tool ?? (grp === 'open' ? 'scissors' : 'sheath'))}
          aria-label="Tool cards: what each instrument is and how it works"><Info size={12} aria-hidden /> Tool cards</button>
      </div>}
      <div className="flex flex-wrap justify-center gap-1.5">
        {(set ?? TRAY.filter((t) => groupOf(t) === grp)).map((t) => (
          <button key={t} title={`${TOOLS[t].name}: ${TOOLS[t].what} ${TOOLS[t].how} (right-click for its card)`} aria-label={TOOLS[t].name} aria-pressed={p.held === t} onClick={() => (p.held === t ? useApp.getState().putBackTool() : useApp.getState().pickTool(t))}
            onContextMenu={(e) => { e.preventDefault(); useApp.getState().openToolCard(t); }}
            className={`chip ix-pop !h-8 !min-h-0 !px-3 !text-[12.5px] ${glow(t) ? 'ix-hint' : ''}`}>{TOOL_SHORT[t] ?? TOOLS[t].name}</button>
        ))}
        {set && <button className="chip !h-8 !min-h-0 !px-2.5 !text-[12.5px] !border-transparent !bg-transparent text-ink-2" onClick={() => setAll(true)} title="The whole trolley, and a card about each instrument"><Layers size={13} aria-hidden /> All instruments</button>}
      </div>
    </div>
  );
}

function CanvasSlot({ el, label }: { el: HTMLCanvasElement; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { const box = ref.current; if (!box) return; el.className = 'block h-full w-full rounded-[14px]'; el.setAttribute('role', 'img'); el.setAttribute('aria-label', label); box.appendChild(el); return () => { if (el.parentElement === box) box.removeChild(el); }; }, [el, label]);
  return <div ref={ref} className="h-[168px] w-[168px] overflow-hidden rounded-[15px] bg-black" />;
}

export function ImagingCards() {
  const p = useApp((s) => s.proc); const xr = useApp((s) => s.xr);
  const [ice, setIce] = useState(false);
  useEffect(() => { const id = setInterval(() => setIce(imaging.iceOn), 300); return () => clearInterval(id); }, []);
  // open-heart surgery is watched directly, not on X-ray
  if (!p || p.done || xr || OPEN_SURGERY.has(p.id)) return null;
  return (
    <div className="pointer-events-none absolute right-4 top-16 z-20 flex flex-col gap-2">
      <figure className={DEVICE}><CanvasSlot el={imaging.fluoro} label="Simulated X-ray image of the heart and the instruments" /><figcaption className="px-2 pb-1 pt-1.5 text-[12px] font-semibold text-white">X-ray <span className="font-normal text-white/55">(simulated)</span></figcaption></figure>
      {ice && <figure className={DEVICE}><CanvasSlot el={imaging.ice} label="ICE ultrasound image from the right atrium" /><figcaption className="px-2 pb-1 pt-1.5 text-[12px] font-semibold text-white">ICE ultrasound</figcaption></figure>}
    </div>
  );
}

export function StrokeBanner() {
  const stroke = useApp((s) => s.stroke);
  if (!stroke) return null;
  return (
    <div className="pointer-events-auto absolute left-1/2 top-16 z-30 -translate-x-1/2 rounded-pill bg-[#ff3b30] px-5 py-2 text-[14px] font-semibold text-white shadow-card" role="alert">
      Stroke warning: a clot from the heart has reached the brain
    </div>
  );
}

export function Sheet({ label, children, onClose, wide }: { label: string; children: React.ReactNode; onClose: () => void; wide?: boolean }) {
  return (
    <motion.div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-ink/20 p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
      <motion.div role="dialog" aria-modal="true" aria-label={label} className={`max-h-[88vh] w-full ${wide ? 'max-w-[760px]' : 'max-w-[560px]'} overflow-y-auto rounded-sheet bg-surface p-8 shadow-card max-md:p-5`}
        initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 24, opacity: 0 }} transition={{ duration: 0.4, ease: [0, 0, 0.5, 1] }} onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-[28px] font-semibold">{label}</h2>
          <button className="flex h-10 w-10 items-center justify-center rounded-full bg-raised hover:bg-line" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>
        {children}
      </motion.div>
    </motion.div>
  );
}

const MODES: [TrainMode, string, string][] = [
  ['learn', 'Learn', 'Hints are free, labels are on and every target lights up.'],
  ['practice', 'Practice', 'Hints on request, each costs 8 points.'],
  ['exam', 'Exam', 'No hints, a timer, and the condition is revealed only at the end.'],
];

/** The emergency card: a pulsing alarm, the time since it went off, and how much of the time to act is used. */
function AlarmCard({ a }: { a: { secs: number; recognised: boolean; name: string; why: string } }) {
  const limit = a.recognised ? RESCUE_S : RECOGNISE_S; const used = Math.min(1, a.secs / limit); const late = a.secs > limit;
  return (
    <div className="mt-3 rounded-[14px] border border-[#ffd0cc] bg-[#fff2f1] p-3" role="alert">
      <p className="flex items-center gap-2 text-[12.5px] font-semibold text-[#c4161c]">
        <span className="relative flex h-2.5 w-2.5" aria-hidden><span className="absolute inset-0 animate-ping rounded-full bg-[#ff3b30]/60" /><span className="relative h-2.5 w-2.5 rounded-full bg-[#ff3b30]" /></span>
        Emergency <span className="ml-auto tabular-nums">{a.secs} s</span>
      </p>
      <p className="mt-1.5 text-[13px] leading-snug text-[#5b1d1a]">{a.recognised ? <><b>{a.name}.</b> {a.why}</> : 'The patient’s condition has suddenly changed. Read the monitor, then answer below.'}</p>
      <div className="mt-2 h-1 overflow-hidden rounded-full bg-[#ffd9d5]" aria-hidden>
        <div className={`h-full rounded-full transition-[width] duration-500 ${late ? 'bg-[#c4161c]' : 'bg-[#ff3b30]'}`} style={{ width: `${used * 100}%` }} />
      </div>
      <p className="mt-1 text-[11px] text-[#8a3a35]">{a.recognised ? `Rescue within ${RESCUE_S} s` : `Recognize it within ${RECOGNISE_S} s`}{late ? ': too late, it now counts as a complication.' : ''}</p>
    </div>
  );
}

export function NewCaseSheet() {
  const sheet = useApp((s) => s.sheet);
  const [fms, setFms] = useState<number | null>(null);
  return (
    <AnimatePresence>
      {sheet === 'newcase' && (
        <Sheet label="New case" onClose={() => useApp.getState().setSheet(null)}>
          <p className="mb-5 text-[15px] text-ink-strong">A patient arrives. Explore the heart, diagnose the problem, then treat it with the instruments.</p>
          <AdaptiveCase fms={fms} />
          <div className="flex flex-col gap-3">
            {MODES.map(([m, t, d]) => (
              <button key={m} className="rounded-card bg-raised p-4 text-left transition-colors hover:bg-line" onClick={() => { useApp.getState().startCase(m); const c = useApp.getState().cs; if (c) useApp.setState({ cs: { ...c, fmsPre: fms } }); }}>
                <span className="block text-[17px] font-semibold">{t}</span><span className="text-[14px] text-ink-2">{d}</span>
              </button>
            ))}
          </div>
          <SurpriseSwitch />
          <FmsInput label="Before you start: how do you feel?" value={fms} onChange={setFms} />
        </Sheet>
      )}
    </AnimatePresence>
  );
}

/** Practice and exam cases: may an emergency happen during the procedure? */
function SurpriseSwitch() {
  const on = useApp((s) => s.surprises);
  return (
    <button role="switch" aria-checked={on} onClick={() => useApp.getState().setSurprises(!on)}
      className="mt-4 flex w-full items-center gap-4 rounded-card border border-line p-4 text-left transition-colors hover:bg-raised/60">
      <span className="flex-1"><span className="block text-[15px] font-semibold">Surprise complications</span>
        <span className="text-[13px] text-ink-2">In Practice and Exam, an emergency can happen during the procedure even when every step is right. Recognize it from the monitor, then rescue the patient.</span></span>
      <span aria-hidden className={`relative h-[26px] w-[44px] shrink-0 rounded-full transition-colors duration-300 ${on ? 'bg-ink' : 'bg-line'}`}>
        <span className={`absolute top-[3px] h-5 w-5 rounded-full bg-white shadow transition-[left] duration-300 ${on ? 'left-[21px]' : 'left-[3px]'}`} />
      </span>
    </button>
  );
}

const mmss = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const verdictOf = (solved: boolean, score: number, bad: number) => (!solved ? 'The patient was not treated' : score >= 95 && !bad ? 'Patient treated, with a clean operation' : score >= 80 ? 'Patient treated' : 'Patient treated, with things to correct');

/** The score as a ring that fills once. */
function ScoreRing({ score, solved }: { score: number; solved: boolean }) {
  const c = 2 * Math.PI * 52, col = !solved || score < 60 ? '#ce1126' : score < 80 ? '#c77700' : '#1f9d45';
  return (
    <div className="relative h-[124px] w-[124px] shrink-0" role="img" aria-label={`Score ${score} of 100`}>
      <svg viewBox="0 0 124 124" className="-rotate-90" aria-hidden><circle cx="62" cy="62" r="52" fill="none" stroke="#eceef1" strokeWidth="9" />
        <motion.circle cx="62" cy="62" r="52" fill="none" stroke={col} strokeWidth="9" strokeLinecap="round" strokeDasharray={c} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - score / 100) }} transition={{ duration: 1.2, delay: 0.25, ease: [0.22, 1, 0.36, 1] }} /></svg>
      <p className="absolute inset-0 grid place-items-center text-[40px] font-semibold leading-none tracking-[-0.03em] tabular-nums" aria-hidden>{score}</p>
    </div>
  );
}

/** One mistake: what happened, and what to do instead. */
interface Fix { t: number; kind: string; what: string; instead: string }
function fixesOf(a: Assessment | undefined, events: { t: number; kind: string; text: string }[], steps: readonly { text: string; tool?: ToolId }[]): Fix[] {
  const list: { t: number; kind: string; text: string; step?: number }[] = a ? a.events : events;
  return list.filter((e) => e.kind === 'wrong' || e.kind === 'complication').map((e) => {
    const d = e.step != null && e.kind === 'wrong' ? steps[e.step] : undefined;   // (a complication's own sentence says why it came)
    const g = d ? splitStep(d.text, d.tool ?? null) : null;
    // the simulator's sentence may end with the step's own text: that is the "instead" part here
    const what = d && e.text.includes(d.text) ? e.text.replace(d.text, '').trim() : e.text;
    return { t: e.t, kind: e.kind, what, instead: g ? `${g.take ? `Take the ${g.take}. ` : ''}${g.main}` : '' };
  });
}

type RTab = 'summary' | 'steps' | 'skills' | 'log';
const RTABS: [RTab, string][] = [['summary', 'Summary'], ['steps', 'Step by step'], ['skills', 'Skills'], ['log', 'Full log']];

/** The report after an operation or a patient case. */
export function Debrief() {
  const sheet = useApp((s) => s.sheet); const cs = useApp((s) => s.cs);
  const [hist, setHist] = useState<Attempt[]>([]); const [tab, setTab] = useState<RTab>('summary'); const [name, setName] = useState('');
  const open = sheet === 'debrief';
  useEffect(() => { if (!open) return; setTab('summary'); void listAttempts().then(setHist); }, [open]);
  const close = () => useApp.getState().setSheet(null);
  const run = session.run;
  if (!cs || cs.stage !== 'done') return <AnimatePresence />;
  const a = cs.assessment, score = cs.score ?? 0, wrong = run?.wrong ?? 0, comp = run?.complications ?? 0, learn = cs.tm === 'learn', hints = cs.hints + (run?.hints ?? 0);
  const fixes = fixesOf(a, cs.events, run?.steps ?? []), clean = a ? a.steps.filter((x) => !x.wrong && !x.complications).length : 0;
  const op = cs.treatment ? PROCEDURES[cs.treatment].name : CONDITIONS[cs.k].name, solved = !!cs.solved;
  // the score, line by line (engine/conditions: scoreCase); what the lines do not explain is the time taken to diagnose, or the cap
  const ledger: [string, number][] = [['Start', 100]];
  const add = (l: string, n: number, each: number) => { if (n > 0) ledger.push([`${n} ${l}${n > 1 ? 's' : ''}, ${each} points each`, -n * each]); };
  add('wrong diagnosis', cs.wrongD, 15); add('wrong treatment', cs.wrongT, 10); if (!learn) add('hint', hints, 8); add('mistake', wrong, 4); add('complication', comp, 10);
  const rest = score - ledger.reduce((x, [, n]) => x + n, 0); if (rest < 0) ledger.push([solved ? 'Time to the diagnosis' : 'Patient not treated', rest]);
  const mine = hist.filter((h) => h.procedure === run?.id).sort((x, y) => x.date.localeCompare(y.date)), last = mine.slice(-8), before = mine.at(-2);
  const diff = before ? score - before.score : null;
  const facts: [string, string][] = [['Time', mmss(a?.totals.seconds ?? cs.total ?? 0)], ...(a ? [['Steps without a mistake', `${clean} of ${a.steps.length}`] as [string, string]] : []), ['Mistakes', String(wrong)], ['Complications', String(comp)], ['Hints', `${hints}${learn && hints ? ' (free in Learn)' : ''}`]];
  // a step's own button names it; otherwise its action (without "Take the …")
  const stepName = (i: number, label: string) => { const d = run?.steps[i]; if (!d || !d.text.startsWith(label.replace(/\s*(\.{3}|…)$/, '').slice(0, 24))) return label; const g = splitStep(d.text, d.tool ?? null); return (d.kind === 'choice' ? d.question : g.main).replace(/[.:]$/, ''); };
  const modeName = learn ? 'Learn mode' : cs.tm === 'practice' ? 'Practice mode' : 'Exam mode';
  const print = () => printReport({ name: name.trim(), operation: op, patient: `Patient with ${lower(CONDITIONS[cs.k].name)}`, date: new Date().toLocaleString(undefined, { dateStyle: 'long', timeStyle: 'short' }), mode: modeName, score, solved, ledger, facts,
    fixes: fixes.map((f) => ({ time: mmss(f.t), what: f.what, instead: f.instead })), steps: (a?.steps ?? []).map((x) => ({ label: stepName(x.index, x.label), time: `${x.seconds.toFixed(1)} s`, result: x.complications ? 'Complication' : x.wrong ? `${x.wrong} mistake${x.wrong > 1 ? 's' : ''}` : 'Correct' })),
    skills: (a?.domains ?? []).map((d) => ({ name: d.name, score: d.score == null ? 'Not scored' : `${d.score}/5`, basis: d.basis })), note: `${a?.label ?? 'Educational simulation results, not clinically validated.'} Made with CARDIOVERSE, a heart surgery training simulator.` });
  const again = () => (cs.direct ? useApp.getState().practise(cs.treatment ?? CASES[cs.k].treat, { surprise: cs.surprise }) : useApp.getState().startCase(cs.tm, cs.k));
  const h3 = 'text-[15px] font-semibold text-ink';
  return (
    <AnimatePresence>
      {open && (
        <Sheet label="Operation report" onClose={close} wide>
          <div className="flex flex-wrap items-center gap-x-7 gap-y-4">
            <ScoreRing score={score} solved={solved} />
            <div className="min-w-0 flex-1">
              <p className="text-[24px] font-semibold leading-tight tracking-[-0.02em]">{verdictOf(solved, score, wrong + comp)}</p>
              <p className="mt-1 text-[15px] text-ink-2">{op}, {lower(modeName)}</p>
              {diff != null && <p className={`mt-2 text-[14px] font-semibold ${diff > 0 ? 'text-[#1f7a45]' : diff < 0 ? 'text-[#a35c00]' : 'text-ink-2'}`}>{diff > 0 ? `${diff} points better than last time` : diff < 0 ? `${-diff} points below last time` : 'The same score as last time'}</p>}
            </div>
            {last.length > 1 && (
              <div className="flex h-[72px] items-end gap-1.5" role="img" aria-label={`Your last ${last.length} scores: ${last.map((x) => x.score).join(', ')}`}>
                {last.map((x, i) => <span key={x.date} title={`${x.score}`} className={`w-3 rounded-[4px] ${i === last.length - 1 ? 'bg-[#111]' : 'bg-[#d3d7dc]'}`} style={{ height: `${Math.max(8, x.score * 0.72)}px` }} />)}
              </div>
            )}
          </div>

          <div className="mt-6 flex gap-1 rounded-[14px] bg-[#111]/[0.06] p-1" role="tablist" aria-label="Report">
            {RTABS.map(([id, l]) => <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`ix flex-1 rounded-[10px] px-2 py-2 text-[13.5px] font-semibold ${tab === id ? 'bg-white text-ink shadow-sm' : 'text-ink-2'}`}>{l}</button>)}
          </div>

          <div key={tab} className="ui-in mt-6 min-h-[280px]" role="tabpanel">
            {tab === 'summary' && (
              <>
                <dl className="flex flex-wrap gap-x-10 gap-y-4 border-b border-line pb-6">
                  {facts.map(([k, v]) => <div key={k}><dt className="text-[13px] text-ink-2">{k}</dt><dd className={`mt-0.5 text-[20px] font-semibold tabular-nums ${(k === 'Mistakes' && wrong) || (k === 'Complications' && comp) ? 'text-[#ce1126]' : ''}`}>{v}</dd></div>)}
                </dl>
                <section className="mt-6">
                  <h3 className={h3}>{fixes.length ? 'What to correct next time' : 'Nothing to correct'}</h3>
                  {fixes.length ? (
                    <ol className="mt-3 flex flex-col gap-2.5">{fixes.map((f, i) => (
                      <li key={i} className="grid grid-cols-[44px_1fr] gap-x-3 rounded-[16px] border border-line p-4 text-[14px] leading-relaxed">
                        <span className="tabular-nums text-ink-2">{mmss(f.t)}</span>
                        <div><p><b className={f.kind === 'complication' ? 'text-[#ce1126]' : 'text-[#a35c00]'}>{f.kind === 'complication' ? 'Complication.' : 'Mistake.'}</b> {f.what}</p>
                          {f.instead && <p className="mt-1.5 flex gap-2 text-[#1f7a45]"><Check size={16} strokeWidth={2.6} aria-hidden className="mt-[3px] shrink-0" /><span><span className="sr-only">Do this instead: </span>{f.instead}</span></p>}</div>
                      </li>))}</ol>
                  ) : <p className="mt-1.5 text-[14px] text-ink-2">{solved ? 'Every action was right. Try it in Practice or Exam, or with a surprise complication.' : 'No wrong actions were recorded, but the treatment did not help this patient.'}</p>}
                </section>
                {run?.sx && run.surprise && (
                  <section className="mt-6 rounded-[16px] border border-[#ffd0cc] bg-[#fff6f5] p-4 text-[14px]">
                    <h3 className={h3}>Emergency: {lower(run.surprise.name)}</h3>
                    <p className="mt-1 text-ink-strong">{run.surprise.why}</p>
                    <p className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-ink-2">
                      <span>Recognized: <b className="text-ink">{run.sx.recognised != null ? `${Math.round(run.sx.recognised - run.sx.t0)} s` : 'no'}</b>{run.sx.lateRecognise ? ' (late)' : ''}</span>
                      <span>Rescued: <b className="text-ink">{run.sx.rescued != null ? `${Math.round(run.sx.rescued - run.sx.t0)} s` : 'no'}</b>{run.sx.lateRescue ? ' (late)' : ''}</span>
                      <span>Target: recognize in {RECOGNISE_S} s, rescue in {RESCUE_S} s</span>
                    </p>
                  </section>
                )}
                <div className="mt-7 grid gap-8 md:grid-cols-2">
                  <section>
                    <h3 className={h3}>How the score was made</h3>
                    <table className="mt-2 w-full text-[14px] tabular-nums"><tbody>
                      {ledger.map(([l, n]) => <tr key={l} className="border-b border-line"><td className="py-2 pr-3">{l}</td><td className={`py-2 text-right font-semibold ${n < 0 ? 'text-[#ce1126]' : ''}`}>{n < 0 ? `−${-n}` : n}</td></tr>)}
                      <tr><td className="py-2 font-semibold">Your score</td><td className="py-2 text-right text-[17px] font-semibold">{score}</td></tr></tbody></table>
                  </section>
                  <section className="text-[14px] leading-relaxed">
                    <h3 className={h3}>The patient</h3>
                    <p className="mt-2 font-semibold">{CONDITIONS[cs.k].name}</p><p className="text-ink-strong">{CONDITIONS[cs.k].info}</p>
                    <p className="mt-2 text-ink-strong">{TREATMENT_WHY[cs.treatment && TREATMENT_FOR[cs.treatment] === cs.k ? cs.treatment : CASES[cs.k].treat]}</p>
                    {!cs.direct && <p className="mt-2 text-ink-2">Your diagnosis: <b className="text-ink">{DIAGNOSES.find(([d]) => d === cs.firstDiag)?.[1] ?? 'none'}</b> ({cs.firstDiag === cs.k ? 'right' : 'not right'}), after {Math.round(cs.tDiag)} s. Clues: {CASES[cs.k].hints.join(' ')}</p>}
                  </section>
                </div>
              </>
            )}
            {tab === 'steps' && (a ? <StepList a={a} name={stepName} /> : <p className="text-[14px] text-ink-2">No steps were recorded for this case.</p>)}
            {tab === 'skills' && (a ? <><AssessmentPanel a={a} />{cs.treatment && <ReferenceComparison a={a} id={cs.treatment} surprise={!!cs.surprise} />}<FmsPost /></> : <><p className="text-[14px] text-ink-2">Skills are scored after an operation.</p><FmsPost /></>)}
            {tab === 'log' && (
              <>
                <ol className="max-h-[380px] overflow-y-auto rounded-[16px] border border-line">
                  {cs.events.map((e, i) => (
                    <li key={i} className="flex gap-3 border-b border-line px-4 py-2 text-[14px] last:border-0">
                      <span className="w-12 shrink-0 tabular-nums text-ink-2">{mmss(e.t)}</span>
                      <span className={`mt-[7px] h-2 w-2 shrink-0 rounded-full ${e.kind === 'ok' ? 'bg-[#30d158]' : e.kind === 'wrong' ? 'bg-[#ff9f0a]' : e.kind === 'complication' ? 'bg-[#ff3b30]' : 'bg-line'}`} aria-label={e.kind} />
                      <span>{e.text}</span>
                    </li>
                  ))}
                </ol>
                <div className="mt-4 flex flex-wrap items-center gap-2 text-[13px] text-ink-2"><span className="mr-1">{hist.length} {hist.length === 1 ? 'attempt' : 'attempts'} saved in this browser.</span>
                  <button className="chip" onClick={() => void downloadCSV()}><Download size={14} aria-hidden /> All attempts (CSV)</button>
                  <button className="chip" onClick={() => void downloadJSON()}><Download size={14} aria-hidden /> With step data (JSON)</button></div>
              </>
            )}
          </div>

          <p className="mt-6 text-[12px] text-ink-2">Educational simulation results — not clinically validated.</p>
          <div className="sticky -bottom-8 -mx-8 -mb-8 mt-3 max-md:-bottom-5 max-md:-mx-5 max-md:-mb-5 max-md:!px-5 flex flex-wrap items-center gap-2 border-t border-line bg-white px-8 py-4">
            <button className="pill pill-primary" onClick={again}><RotateCcw size={16} aria-hidden /> Try again</button>
            <button className="pill pill-quiet !px-4" onClick={() => useApp.getState().startCase(cs.tm)}>Next case</button>
            <button className="pill pill-quiet !px-4" onClick={() => useApp.getState().exitCase()}>Exit</button>
            <span className="flex-1" />
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="Your name (optional)" aria-label="Your name for the printed report" className="h-10 w-[176px] rounded-full border border-line px-4 text-[13.5px]" />
            <button className="pill !bg-[#ce1126] !px-4 !text-white" onClick={print}><Download size={16} aria-hidden /> Save as PDF</button>
          </div>
        </Sheet>
      )}
    </AnimatePresence>
  );
}

/** Every step of the operation in order: right or not, and how long it took. */
function StepList({ a, name }: { a: Assessment; name: (i: number, label: string) => string }) {
  const max = Math.max(1, ...a.steps.map((s) => s.seconds));
  return (
    <ol className="flex flex-col">
      {a.steps.map((s, i) => { const bad = s.wrong + s.complications; return (
        <li key={`${s.index}-${s.start}`} className="grid grid-cols-[28px_minmax(0,1fr)_120px_52px] max-md:grid-cols-[28px_minmax(0,1fr)_52px] items-center gap-3 border-b border-line py-2.5 text-[14px] last:border-0">
          <span className={`grid h-6 w-6 place-items-center rounded-full text-white ${s.complications ? 'bg-[#ce1126]' : bad ? 'bg-[#c77700]' : 'bg-[#1f9d45]'}`} aria-hidden>{bad ? <X size={13} strokeWidth={3} /> : <Check size={14} strokeWidth={3} />}</span>
          <span className="leading-snug"><span className="tabular-nums text-ink-2">{i + 1}.</span> {name(s.index, s.label)}<span className={bad ? `block text-[12.5px] ${s.complications ? 'text-[#ce1126]' : 'text-[#a35c00]'}` : 'sr-only'}>{bad ? [s.wrong && `${s.wrong} mistake${s.wrong > 1 ? 's' : ''}`, s.complications && `${s.complications} complication${s.complications > 1 ? 's' : ''}`].filter(Boolean).join(', ') : 'Correct'}</span></span>
          <span aria-hidden className="h-1.5 rounded-full bg-[#eceef1] max-md:hidden"><span className="block h-full rounded-full bg-[#9aa1ab]" style={{ width: `${Math.max(3, (s.seconds / max) * 100)}%` }} /></span>
          <span className="text-right tabular-nums text-ink-2">{s.seconds.toFixed(1)} s</span>
        </li>); })}
    </ol>
  );
}

const EV_COLOR: Record<string, string> = { wrong: '#ff9f0a', complication: '#ff3b30' };
const fmtS = (t: number) => `${Math.floor(t / 60)}:${String(Math.round(t % 60)).padStart(2, '0')}`;

/** Objective procedure assessment: domain scores, feedback, an error timeline and per-step numbers. */
function AssessmentPanel({ a }: { a: Assessment }) {
  const T = Math.max(1, a.totals.seconds);
  const marks = a.events.filter((e) => e.kind === 'wrong' || e.kind === 'complication');
  return (
    <section className="mt-5 rounded-card border border-line p-4" aria-label="Procedure assessment">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-[16px] font-semibold">Procedure assessment <span className="text-ink-2 font-normal">· {a.overall}/5</span></h3>
        <p className="text-[12px] text-ink-2">{a.version} · steps {a.procedureVersion}</p>
      </div>
      <p className="mt-1 text-[13px] font-semibold text-[#b25000]" data-testid="assessment-label">{a.label}</p>
      <ul className="mt-3 space-y-2" aria-label="Domain scores">
        {a.domains.map((d) => (
          <li key={d.id} className="grid grid-cols-[150px_1fr_34px] items-center gap-3 text-[14px]">
            <span>{d.name}</span>
            <span className="relative h-2 rounded-full bg-raised" title={d.basis}>
              {d.score != null && <span className="absolute inset-y-0 left-0 rounded-full bg-[#111111]" style={{ width: `${(d.score / 5) * 100}%` }} />}
            </span>
            <span className="text-right font-semibold tabular-nums">{d.score ?? '–'}</span>
            <span className="col-span-3 -mt-1 text-[12px] text-ink-2">{d.basis}</span>
          </li>
        ))}
      </ul>
      <ul className="mt-4 list-disc space-y-1 pl-5 text-[14px] text-ink-strong" aria-label="Feedback">
        {a.feedback.map((f, i) => <li key={i}>{f}</li>)}
      </ul>
      <div className="mt-4">
        <p className="text-[12px] font-semibold text-ink-2">Errors and complications over the procedure ({fmtS(T)})</p>
        <div className="relative mt-2 h-6 rounded-md bg-raised" role="img" aria-label={`${marks.length} errors or complications`}>
          {a.steps.map((st) => <span key={`s${st.index}-${st.start}`} className="absolute inset-y-1 w-px bg-line" style={{ left: `${(st.start / T) * 100}%` }} />)}
          {marks.map((e, i) => <span key={i} title={`${fmtS(e.t)} ${e.text}`} className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-white" style={{ left: `${Math.min(100, (e.t / T) * 100)}%`, background: EV_COLOR[e.kind] }} />)}
        </div>
        <p className="mt-1 flex gap-4 text-[12px] text-ink-2"><span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-[#ff9f0a]" />wrong action</span><span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-[#ff3b30]" />complication</span><span>lines: step starts</span></p>
      </div>
      <details className="mt-4">
        <summary className="cursor-pointer text-[13px] font-semibold">Step by step ({a.steps.length} steps)</summary>
        <div className="mt-2 max-h-[240px] overflow-auto">
          <table className="w-full text-left text-[12px] tabular-nums">
            <thead className="text-ink-2"><tr><th className="py-1 pr-2 font-semibold">Step</th><th className="pr-2">Time</th><th className="pr-2">Tip travel</th><th className="pr-2">Peak force</th><th className="pr-2">Pauses</th><th>Errors</th></tr></thead>
            <tbody>
              {a.steps.map((st) => (
                <tr key={`${st.index}-${st.start}`} className="border-t border-line">
                  <td className="py-1 pr-2">{st.label}</td><td className="pr-2">{st.seconds.toFixed(1)} s</td><td className="pr-2">{st.pathMm ? `${Math.round(st.pathMm)} mm` : '–'}</td>
                  <td className="pr-2">{st.peakForce ? `${Math.round(st.peakForce * 100)}%` : '–'}</td><td className="pr-2">{st.hesitations || '–'}</td><td>{st.wrong + st.complications || '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-[12px] text-ink-2">Force is the simulator's wall-force model ({METRIC_SOURCES.peakForce}), not a measured force. Times, distances and counts are {METRIC_SOURCES.seconds} from your input in the virtual scene. Nothing here is {'hardware-measured or clinically validated'}.</p>
      </details>
    </section>
  );
}

/** The student's run next to the scripted reference run of the same procedure (computed here, deterministic). */
function ReferenceComparison({ a, id, surprise }: { a: Assessment; id: TreatmentId; surprise: boolean }) {
  const [ref, setRef] = useState<Reference | null>(null);
  useEffect(() => {
    const geo = session.geo; if (!geo) return;
    const h = window.setTimeout(() => { try { setRef(scriptedReference(id, geo, { surprise })); } catch { setRef(null); } }, 60);
    return () => window.clearTimeout(h);
  }, [id, surprise]);
  if (!ref) return null;
  const r = ref.metrics;
  // match steps by id and occurrence (recovery steps inserted after a mistake have no reference counterpart)
  const seen = new Map<string, number>(); const refSteps = new Map<string, number>();
  for (const st of r.steps) { const k = `${st.id}#${(seen.get(st.id) ?? 0)}`; seen.set(st.id, (seen.get(st.id) ?? 0) + 1); refSteps.set(k, st.seconds); }
  seen.clear();
  const rows = a.steps.map((st) => { const k = `${st.id}#${(seen.get(st.id) ?? 0)}`; seen.set(st.id, (seen.get(st.id) ?? 0) + 1); return { st, ref: refSteps.get(k) }; });
  const max = Math.max(1, ...rows.map((x) => Math.max(x.st.seconds, x.ref ?? 0)));
  const cmp = (you: number, them: number, unit: string) => `${Math.round(you)} ${unit} vs ${Math.round(them)} ${unit}`;
  return (
    <section className="mt-4 rounded-card border border-line p-4" aria-label="Scripted reference comparison">
      <h3 className="text-[16px] font-semibold">Compared with the scripted reference</h3>
      <p className="mt-1 text-[13px] font-semibold text-[#b25000]" data-testid="reference-label">{REFERENCE_LABEL}</p>
      <p className="mt-1 text-[12px] text-ink-2">The reference is the simulator following the steps by rule (right tool, straight to each mark, exact hold times). It shows what is possible in this simulator, not how an expert would operate.</p>
      <dl className="mt-3 grid grid-cols-3 gap-3 text-[13px]">
        <div className="rounded-card bg-raised p-3"><dt className="text-ink-2">Procedure time</dt><dd className="font-semibold tabular-nums">{cmp(a.totals.seconds, r.totals.seconds, 's')}</dd></div>
        <div className="rounded-card bg-raised p-3"><dt className="text-ink-2">Tip travel</dt><dd className="font-semibold tabular-nums">{a.totals.pathMm >= 5 || r.totals.pathMm >= 5 ? cmp(a.totals.pathMm, r.totals.pathMm, 'mm') : '–'}</dd></div>
        <div className="rounded-card bg-raised p-3"><dt className="text-ink-2">Steps</dt><dd className="font-semibold tabular-nums">{a.totals.steps} vs {r.totals.steps}</dd></div>
      </dl>
      <details className="mt-3">
        <summary className="cursor-pointer text-[13px] font-semibold">Time per step: you (dark) and the reference (light)</summary>
        <ul className="mt-2 max-h-[220px] space-y-1.5 overflow-auto text-[12px]">
          {rows.map(({ st, ref: rs }) => (
            <li key={`${st.index}-${st.start}`} className="grid grid-cols-[minmax(0,1fr)_140px] items-center gap-3">
              <span className="truncate">{st.label}</span>
              <span className="flex flex-col gap-0.5" title={`${st.seconds.toFixed(1)} s vs ${rs != null ? `${rs.toFixed(1)} s` : 'no reference step'}`}>
                <span className="h-1.5 rounded-full bg-[#111111]" style={{ width: `${Math.max(2, (st.seconds / max) * 100)}%` }} />
                {rs != null ? <span className="h-1.5 rounded-full bg-[#c7cbd1]" style={{ width: `${Math.max(2, (rs / max) * 100)}%` }} /> : <span className="text-[11px] text-ink-2">extra step</span>}
              </span>
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}

/** Fast Motion Sickness scale (Keshavarz & Hecht, 2011): 0 = no sickness at all, 20 = frank sickness. Optional. */
function FmsInput({ label, value, onChange }: { label: string; value: number | null; onChange: (v: number | null) => void }) {
  return (
    <div className="mt-4 rounded-card border border-line p-4" aria-label="Motion sickness rating">
      <p className="text-[15px] font-semibold">{label}</p>
      <p className="text-[13px] text-ink-2">Motion sickness, 0 = none at all, 20 = severe (Fast Motion Sickness scale). Optional; saved with this attempt.</p>
      <div className="mt-3 flex items-center gap-3">
        <input type="range" min={0} max={FMS_MAX} step={1} value={value ?? 0} aria-label="Motion sickness 0 to 20" className="flex-1"
          onChange={(e) => onChange(clampFms(Number(e.target.value)))} />
        <span className="w-14 text-right text-[15px] font-semibold tabular-nums" data-testid="fms-value">{value == null ? '–' : `${value}/20`}</span>
        {value != null && <button className="text-[13px] text-ink-2 underline" onClick={() => onChange(null)}>Clear</button>}
      </div>
    </div>
  );
}

/** After the case: the second rating, saved onto the attempt; a high or rising score turns the vignette up. */
function FmsPost() {
  const cs = useApp((s) => s.cs);
  const [v, setV] = useState<number | null>(null); const [msg, setMsg] = useState<string | null>(null);
  if (!cs || cs.stage !== 'done') return null;
  const save = async () => {
    const c = useApp.getState().cs; if (!c) return;
    const adj = fmsAdjust(useComfort.getState().vignette, c.fmsPre ?? null, v);
    if (adj) useComfort.getState().set({ vignette: adj.mode, autoReason: adj.reason });
    const comfort = c.comfort ? { ...c.comfort, fmsPost: v } : undefined;
    const ok = c.attemptId != null && comfort ? await updateAttempt(c.attemptId, { comfort }) : false;
    useApp.setState({ cs: { ...c, comfort } });
    setMsg(`${ok ? 'Saved with this attempt.' : 'Noted for this visit (the attempt could not be updated in this browser).'}${adj ? ` ${adj.reason}` : ''}`);
  };
  return (
    <div className="mt-4">
      <FmsInput label="After the case: how do you feel now?" value={v} onChange={(x) => { setV(x); setMsg(null); }} />
      <div className="mt-2 flex items-center gap-3">
        <button className="pill pill-quiet" disabled={v == null} onClick={() => void save()}>Save rating</button>
        {cs.fmsPre != null && <span className="text-[13px] text-ink-2">Before: {cs.fmsPre}/20</span>}
        {msg && <span className="text-[13px] text-ink-strong" role="status">{msg}</span>}
      </div>
    </div>
  );
}

/** The next case chosen from this browser's results (level and condition), or any case by its seed. */
function AdaptiveCase({ fms }: { fms: number | null }) {
  const [next, setNext] = useState<SeededCase | null>(null);
  const [seedText, setSeedText] = useState('');
  useEffect(() => {
    void listAttempts().then((l) => setNext(adaptiveCase(l.map((a) => ({
      condition: a.condition, solved: a.solved, score: a.score, overall: a.assessment?.overall ?? null, complications: a.complications, level: a.level ?? null, date: a.date,
      weakest: a.assessment ? [...a.assessment.domains].filter((d) => d.score != null).sort((x, y) => x.score! - y.score!)[0]?.name ?? null : null,
    })), newSeed())));
  }, []);
  const start = (c: SeededCase) => {
    const tm: TrainMode = c.level === 1 ? 'learn' : c.level === 3 ? 'exam' : 'practice';
    useApp.getState().startCase(tm, undefined, c);
    const cs = useApp.getState().cs; if (cs) useApp.setState({ cs: { ...cs, fmsPre: fms } });
  };
  const seed = Number(seedText.trim());
  const seedOk = /^\d{1,10}$/.test(seedText.trim()) && seed > 0 && seed <= 0xffffffff;
  return (
    <div className="mb-4 rounded-card border border-line p-4" aria-label="Adaptive case">
      <p className="text-[15px] font-semibold">Next case for you</p>
      {next ? <>
        <p className="mt-1 text-[13px] text-ink-2" data-testid="adaptive-reason">{next.reason}</p>
        <p className="mt-1 text-[13px] text-ink-2">Level {next.level} of 3 ({next.level === 1 ? 'Learn' : next.level === 3 ? 'Exam' : 'Practice'}){next.timeLimit ? ` · ${Math.round(next.timeLimit / 60)} min limit` : ''}{next.surprise ? ' · a surprise complication may happen' : ''} · case seed {next.seed}</p>
        <button className="pill pill-primary mt-3" onClick={() => start(next)}>Start this case</button>
      </> : <p className="mt-1 text-[13px] text-ink-2">Reading your results…</p>}
      <div className="mt-3 flex items-center gap-2 border-t border-line pt-3">
        <input className="h-9 w-40 rounded-[10px] border border-line px-3 text-[14px]" inputMode="numeric" placeholder="Case seed" aria-label="Case seed" value={seedText} onChange={(e) => setSeedText(e.target.value)} />
        <button className="pill pill-quiet" disabled={!seedOk} onClick={() => start(generateCase(seed, { level: 2 }))}>Open seeded case</button>
      </div>
      <p className="mt-1 text-[12px] text-ink-2">The same seed gives the same patient, rate and time limit on any device (share it with a classmate).</p>
    </div>
  );
}
