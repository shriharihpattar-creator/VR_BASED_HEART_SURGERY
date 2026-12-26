// Learning tools: topic quizzes (and "Quiz me" on a part), the progress screen, settings and the 3-step guide.
import { readCoachSettings, writeCoachSettings } from '../coach/coach';
import { openStation } from '../surgical-suite/station/stationRequest';
import { useComfort, SNAP_ANGLES, SEATED_RANGE, type VignetteMode } from '../vr/comfort';
import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, X, Download, Trash2, ArrowRight, MousePointerClick, ZoomIn, Stethoscope } from 'lucide-react';
import { useApp } from '../app/store';
import { Sheet } from './ProcUI';
import { TOPICS } from '../data/quiz';
import { CONDITIONS, CASES, type DiagnosisId } from '../engine/conditions';
import { clearProgress, downloadCSV, listAttempts, listQuizzes, type Attempt, type QuizResult } from '../app/attempts';

export function QuizSheet() {
  const sheet = useApp((s) => s.sheet); const qz = useApp((s) => s.quiz);
  const a = useApp.getState();
  const close = () => a.closeQuiz();
  return (
    <AnimatePresence>
      {sheet === 'quiz' && (
        <Sheet label={qz ? qz.title : 'Quiz'} onClose={close}>
          {!qz ? (
            <>
              <p className="mb-4 text-[15px] text-ink-strong">Eight questions, one at a time, each with the reason behind the answer. Results are saved in Progress.</p>
              <div className="flex flex-wrap gap-2">
                <button className="pill pill-primary" onClick={() => a.startQuiz('all')}>Mixed quiz</button>
                {TOPICS.map(([t, l]) => <button key={t} className="pill pill-quiet" onClick={() => a.startQuiz(t)}>{l}</button>)}
              </div>
            </>
          ) : qz.done ? (
            <div>
              <p className="text-[56px] font-semibold leading-none tabular-nums">{qz.correct}<span className="text-[28px] text-ink-2"> / {qz.qs.length}</span></p>
              <p className="mt-2 text-[15px] text-ink-strong">{qz.correct === qz.qs.length ? 'All correct.' : `Review: ${qz.wrong.length} question${qz.wrong.length > 1 ? 's' : ''} to look at again.`}</p>
              {qz.wrong.length > 0 && <ul className="mt-3 list-disc space-y-1 pl-5 text-[14px] text-ink-2">{qz.wrong.map((w) => <li key={w}>{w}</li>)}</ul>}
              <div className="mt-6 flex flex-wrap gap-3">
                {!qz.topic.startsWith('part:') && <button className="pill pill-primary" onClick={() => a.startQuiz(qz.topic.startsWith('Mixed') ? 'all' : (TOPICS.find(([, l]) => qz.title.startsWith(l))?.[0] ?? 'all'))}>New questions</button>}
                <button className="pill pill-quiet" onClick={() => useApp.setState({ quiz: null })}>Choose a topic</button>
                <button className="pill pill-quiet" onClick={close}>Close</button>
              </div>
            </div>
          ) : (
            <QuizQuestion />
          )}
        </Sheet>
      )}
    </AnimatePresence>
  );
}

function QuizQuestion() {
  const qz = useApp((s) => s.quiz); const a = useApp.getState();
  useEffect(() => {
    if (!qz) return;
    const onKey = (e: KeyboardEvent) => {
      if (/^[1-4]$/.test(e.key) && qz.picked == null) { e.preventDefault(); e.stopPropagation(); a.answerQuiz(Number(e.key) - 1); }
      if (e.key === 'Enter' && qz.picked != null) { e.preventDefault(); e.stopPropagation(); a.nextQuiz(); }
    };
    window.addEventListener('keydown', onKey, true); return () => window.removeEventListener('keydown', onKey, true);
  }, [qz, a]);
  // the store can clear the quiz while this sheet is still animating out
  if (!qz || qz.done) return null;
  const q = qz.qs[qz.i];
  return (
    <div>
      <p className="text-[12px] font-semibold text-ink-2">Question {qz.i + 1} of {qz.qs.length} · {qz.correct} right so far</p>
      <h3 className="mt-2 text-[19px] font-semibold leading-snug">{q.q}</h3>
      <div className="mt-4 flex flex-col gap-2" role="list">
        {q.options.map((o, i) => {
          const chosen = qz.picked === i, right = qz.picked != null && i === q.answer;
          const tone = right ? 'bg-[#e8f8ee] ring-2 ring-[#30d158]' : chosen ? 'bg-[#fdecea] ring-2 ring-[#ff3b30]' : 'bg-raised hover:bg-line';
          return (
            <button key={o} role="listitem" disabled={qz.picked != null} onClick={() => a.answerQuiz(i)}
              className={`flex items-center gap-3 rounded-[18px] px-4 py-3 text-left text-[15px] transition-colors disabled:cursor-default ${tone}`}>
              <span className="kbd" aria-hidden>{i + 1}</span><span className="flex-1">{o}</span>
              {right && <Check size={18} className="text-[#1f9d45]" aria-label="Correct answer" />}
              {chosen && !right && <X size={18} className="text-[#d70015]" aria-label="Your answer" />}
            </button>
          );
        })}
      </div>
      {qz.picked != null && (
        <div className="mt-4" aria-live="polite">
          <p className="text-[15px] font-semibold">{qz.picked === q.answer ? 'Right.' : 'Not quite.'}</p>
          <p className="mt-1 text-[15px] text-ink-strong">{q.why}</p>
          <button className="pill pill-primary mt-4" onClick={a.nextQuiz} autoFocus>{qz.i + 1 < qz.qs.length ? 'Next question' : 'See result'} <span className="kbd ml-2 !text-white" aria-hidden>Enter</span></button>
        </div>
      )}
    </div>
  );
}

function ScoreChart({ list }: { list: Attempt[] }) {
  const pts = list.slice(-20); if (pts.length < 2) return null;
  const W = 640, H = 140, P = 24;
  const x = (i: number) => P + (i * (W - 2 * P)) / (pts.length - 1), y = (v: number) => H - P - (v / 100) * (H - 2 * P);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Scores of the last ${pts.length} cases, from ${pts[0].score} to ${pts[pts.length - 1].score}`}>
      {[0, 50, 100].map((v) => <g key={v}><line x1={P} x2={W - P} y1={y(v)} y2={y(v)} stroke="#e5e5ea" /><text x={4} y={y(v) + 4} fontSize="10" fill="#6e6e73">{v}</text></g>)}
      <polyline fill="none" stroke="#0071e3" strokeWidth="2.5" points={pts.map((a, i) => `${x(i)},${y(a.score)}`).join(' ')} />
      {pts.map((a, i) => <circle key={i} cx={x(i)} cy={y(a.score)} r="4" fill={a.solved ? '#0071e3' : '#ff9f0a'}><title>{`${a.conditionName}: ${a.score}`}</title></circle>)}
    </svg>
  );
}

export function ProgressSheet() {
  const sheet = useApp((s) => s.sheet);
  const [att, setAtt] = useState<Attempt[] | null>(null); const [qs, setQs] = useState<QuizResult[]>([]); const [confirm, setConfirm] = useState(false);
  useEffect(() => { if (sheet === 'progress') { setConfirm(false); void listAttempts().then((l) => setAtt(l.sort((a, b) => a.date.localeCompare(b.date)))); void listQuizzes().then(setQs); } }, [sheet]);
  const close = () => useApp.getState().setSheet(null);
  const stats = useMemo(() => {
    const l = att ?? [];
    const avg = l.length ? Math.round(l.reduce((s, a) => s + a.score, 0) / l.length) : 0;
    const best = l.reduce((m, a) => Math.max(m, a.score), 0);
    const treated = l.length ? Math.round((100 * l.filter((a) => a.solved).length) / l.length) : 0;
    const qTot = qs.reduce((s, q) => s + q.total, 0), qOk = qs.reduce((s, q) => s + q.correct, 0);
    const by = (Object.keys(CASES) as DiagnosisId[]).map((k) => { const m = l.filter((a) => a.condition === k); return { k, n: m.length, best: m.reduce((x, a) => Math.max(x, a.score), 0), last: m[m.length - 1]?.score, solved: m.filter((a) => a.solved).length }; });
    return { avg, best, treated, qAcc: qTot ? Math.round((100 * qOk) / qTot) : null, by };
  }, [att, qs]);
  const tile = (label: string, value: string) => <div className="rounded-card bg-raised p-4"><p className="text-[12px] font-semibold text-ink-2">{label}</p><p className="mt-1 text-[28px] font-semibold tabular-nums">{value}</p></div>;
  return (
    <AnimatePresence>
      {sheet === 'progress' && (
        <Sheet label="Progress" onClose={close} wide>
          {att === null ? <p className="text-ink-2">Loading…</p> : att.length === 0 && qs.length === 0 ? (
            <div className="py-6">
              <p className="text-[17px] text-ink-strong">Nothing yet. Finish a training case or a quiz and your results appear here.</p>
              <div className="mt-5 flex gap-3">
                <button className="pill pill-primary" onClick={() => { useApp.getState().setSheet(null); openStation({ kind: 'case' }); }}>Start a case</button>
                <button className="pill pill-quiet" onClick={() => { useApp.getState().go('sim'); useApp.setState({ quiz: null, sheet: 'quiz' }); }}>Take a quiz</button>
              </div>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                {tile('Cases', String(att.length))}{tile('Average score', att.length ? String(stats.avg) : '—')}{tile('Patients treated', att.length ? `${stats.treated} %` : '—')}{tile('Quiz answers right', stats.qAcc == null ? '—' : `${stats.qAcc} %`)}
              </div>
              {att.length > 1 && <section className="mt-6"><h3 className="mb-2 text-[12px] font-semibold text-ink-2">Score, last {Math.min(20, att.length)} cases (orange = not treated)</h3><ScoreChart list={att} /></section>}
              <section className="mt-6">
                <h3 className="mb-2 text-[12px] font-semibold text-ink-2">By condition</h3>
                <table className="w-full text-left text-[14px]">
                  <thead><tr className="text-ink-2"><th className="py-1 font-semibold">Condition</th><th className="font-semibold">Cases</th><th className="font-semibold">Treated</th><th className="font-semibold">Best</th><th className="font-semibold">Last</th></tr></thead>
                  <tbody>{stats.by.map((r) => (
                    <tr key={r.k} className="border-t border-line"><td className="py-1.5">{CONDITIONS[r.k].name}</td><td className="tabular-nums">{r.n}</td><td className="tabular-nums">{r.n ? `${r.solved}/${r.n}` : '—'}</td><td className="tabular-nums">{r.n ? r.best : '—'}</td><td className="tabular-nums">{r.last ?? '—'}</td></tr>
                  ))}</tbody>
                </table>
              </section>
              {qs.length > 0 && (
                <section className="mt-6">
                  <h3 className="mb-2 text-[12px] font-semibold text-ink-2">Recent quizzes</h3>
                  <ul className="space-y-1 text-[14px]">{qs.slice(-6).reverse().map((q) => <li key={q.date} className="flex justify-between border-t border-line py-1.5"><span>{q.topic}</span><span className="tabular-nums text-ink-2">{q.correct}/{q.total} · {new Date(q.date).toLocaleDateString()}</span></li>)}</ul>
                </section>
              )}
              <div className="mt-6 flex flex-wrap gap-3">
                <button className="pill pill-primary inline-flex items-center gap-2" onClick={() => void downloadCSV()}><Download size={16} aria-hidden /> Export CSV</button>
                {!confirm ? <button className="pill pill-quiet inline-flex items-center gap-2" onClick={() => setConfirm(true)}><Trash2 size={16} aria-hidden /> Clear progress</button>
                  : <button className="pill inline-flex items-center gap-2 !bg-[#ff3b30] !text-white" onClick={async () => { await clearProgress(); setAtt([]); setQs([]); setConfirm(false); }}>Delete all saved results in this browser</button>}
              </div>
            </>
          )}
        </Sheet>
      )}
    </AnimatePresence>
  );
}

export function SettingsSheet() {
  const sheet = useApp((s) => s.sheet); const quality = useApp((s) => s.quality); const sound = useApp((s) => s.sound);
  const a = useApp.getState();
  const opt: [typeof quality, string, string][] = [['auto', 'Automatic', 'Lowers detail when the frame rate drops.'], ['high', 'High', 'Full resolution and every blood particle (laptop with a graphics card).'], ['quest', 'Light', 'Lower resolution and fewer particles, as on the Quest.']];
  return (
    <AnimatePresence>
      {sheet === 'settings' && (
        <Sheet label="Settings" onClose={() => a.setSheet(null)}>
          <h3 className="text-[12px] font-semibold text-ink-2">Picture quality</h3>
          <div className="mt-2 flex flex-col gap-2">
            {opt.map(([q, t, d]) => (
              <button key={q} aria-pressed={quality === q} onClick={() => a.setQuality(q)} className={`rounded-[18px] p-3 text-left transition-colors ${quality === q ? 'bg-accent text-white' : 'bg-raised hover:bg-line'}`}>
                <span className="block text-[15px] font-semibold">{t}</span><span className={`text-[13px] ${quality === q ? 'text-white/85' : 'text-ink-2'}`}>{d}</span>
              </button>
            ))}
          </div>
          <ComfortSettingsSection />
          <CoachSettingsSection />
          <div className="mt-6 flex flex-wrap gap-3">
            <button className="pill pill-quiet" aria-pressed={sound} onClick={a.toggleSound}>{sound ? 'Heart sounds on' : 'Heart sounds off'}</button>
            <button className="pill pill-quiet" onClick={() => { a.setSheet(null); a.go('sim'); a.setGuide(0); }}>Show the 3-step guide</button>
          </div>
        </Sheet>
      )}
    </AnimatePresence>
  );
}

const STEPS = [
  { icon: MousePointerClick, t: 'Explore the body', b: 'Drag to turn, scroll to zoom. Click any bone, organ or vessel for what it is and how it works. Switch layers such as skin and bones on the left.' },
  { icon: ZoomIn, t: 'Zoom into the heart', b: 'Scroll in on the chest to lift the heart out, then keep scrolling onto any wall to go inside that chamber. Scroll back out to leave. X-ray, Slice and the blood tour are on the left.' },
  { icon: Stethoscope, t: 'Train on a patient', b: 'Training starts a case: read the story, watch the monitor, diagnose, then treat it by hand with the instrument tray. Your scores and quizzes are kept in Progress.' },
];

/** First-visit guide, three short steps. */
export function Guide() {
  const step = useApp((s) => s.guide); const screen = useApp((s) => s.screen); const xr = useApp((s) => s.xr); const sheet = useApp((s) => s.sheet);
  useEffect(() => {
    // not while a sheet is open (Training, Quiz...): the person already knows where they are going
    if (screen !== 'sim' || useApp.getState().guide !== null || useApp.getState().sheet) return;
    let seen = true; try { seen = localStorage.getItem('cv.guide.done') === '1'; } catch { /* blocked storage: skip */ }
    if (!seen && !navigator.webdriver) useApp.getState().setGuide(0);
  }, [screen]);
  if (step === null || xr || sheet) return null;
  const s = STEPS[step]; const I = s.icon; const last = step === STEPS.length - 1;
  const set = useApp.getState().setGuide;
  return (
    // a floating card, not a wall: the page stays usable (step 1 asks you to drag and zoom)
    <motion.div className="pointer-events-none fixed inset-0 z-[35] flex items-end justify-center p-6 pb-28" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
      <motion.div key={step} role="dialog" aria-label={`Guide, step ${step + 1} of 3: ${s.t}`} className="card pointer-events-auto w-full max-w-[460px] p-7 shadow-card"
        initial={{ y: 16, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.4, ease: [0, 0, 0.5, 1] }}>
        <div className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-full bg-raised"><I size={20} className="text-accent" aria-hidden /></span>
          <p className="text-[12px] font-semibold text-ink-2">Step {step + 1} of 3</p></div>
        <h2 className="mt-3 text-[22px] font-semibold">{s.t}</h2>
        <p className="mt-2 text-[15px] leading-relaxed text-ink-strong">{s.b}</p>
        <div className="mt-5 flex items-center gap-3">
          <button className="pill pill-primary inline-flex items-center gap-2" onClick={() => set(last ? null : step + 1)} autoFocus>{last ? 'Start' : 'Next'} {!last && <ArrowRight size={16} aria-hidden />}</button>
          {step > 0 && <button className="pill pill-quiet" onClick={() => set(step - 1)}>Back</button>}
          <div className="flex-1" />
          {!last && <button className="text-[14px] text-ink-2 hover:text-ink" onClick={() => set(null)}>Skip</button>}
        </div>
        <div className="mt-4 flex gap-1.5" aria-hidden>{STEPS.map((_, i) => <span key={i} className={`h-1.5 flex-1 rounded-pill ${i <= step ? 'bg-accent' : 'bg-line'}`} />)}</div>
      </motion.div>
    </motion.div>
  );
}

/** VR comfort: vignette, seated height, snap-turn angle and the performance overlay (saved in this browser). */
function ComfortSettingsSection() {
  const c = useComfort();
  const chip = (on: boolean) => `rounded-full px-3 py-1.5 text-[13px] font-semibold transition-colors ${on ? 'bg-[#111111] text-white' : 'bg-raised hover:bg-line'}`;
  return (
    <section className="mt-6" aria-label="Comfort">
      <h3 className="text-[12px] font-semibold text-ink-2">Comfort (VR)</h3>
      {c.autoReason && <p className="mt-2 rounded-card bg-[#fff6e5] p-3 text-[13px] text-ink-strong">{c.autoReason}</p>}
      <div className="mt-2 grid grid-cols-[120px_1fr] items-center gap-x-3 gap-y-3 text-[14px]">
        <span>Vignette</span>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Vignette">
          {(['off', 'on', 'strong'] as VignetteMode[]).map((m) => <button key={m} aria-pressed={c.vignette === m} className={chip(c.vignette === m)} onClick={() => c.set({ vignette: m, autoReason: null })}>{m === 'off' ? 'Off' : m === 'on' ? 'On' : 'Strong'}</button>)}
        </div>
        <span>Snap turn</span>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Snap turn angle">
          {SNAP_ANGLES.map((d) => <button key={d} aria-pressed={c.snapDeg === d} className={chip(c.snapDeg === d)} onClick={() => c.set({ snapDeg: d })}>{d}°</button>)}
        </div>
        <span>Seated</span>
        <div className="flex flex-wrap items-center gap-3">
          <button aria-pressed={c.seated} className={chip(c.seated)} onClick={() => c.set({ seated: !c.seated })}>{c.seated ? 'Seated' : 'Standing'}</button>
          {c.seated && <label className="flex items-center gap-2 text-[13px] text-ink-2">Raise view
            <input type="range" min={SEATED_RANGE[0]} max={SEATED_RANGE[1]} step={0.05} value={c.seatedOffset} aria-label="Seated height offset (m)" onChange={(e) => c.set({ seatedOffset: Number(e.target.value) })} />
            <span className="w-12 tabular-nums">{c.seatedOffset.toFixed(2)} m</span></label>}
        </div>
        <span>Performance</span>
        <div><button aria-pressed={c.perfOverlay} className={chip(c.perfOverlay)} onClick={() => c.set({ perfOverlay: !c.perfOverlay })}>{c.perfOverlay ? 'Overlay on' : 'Overlay off'}</button></div>
      </div>
      <p className="mt-2 text-[12px] text-ink-2">The vignette darkens the edges of view only during guided moves (body to heart, entering a chamber), not when you move your head.</p>
    </section>
  );
}

/** Optional: a model endpoint for the Attending Coach. Empty = the local, offline coach only. */
function CoachSettingsSection() {
  const [v, setV] = useState(() => readCoachSettings().endpoint);
  return (
    <section className="mt-6" aria-label="Attending Coach">
      <h3 className="text-[12px] font-semibold text-ink-2">Attending Coach</h3>
      <p className="mt-1 text-[13px] text-ink-2">The coach (shortcut H in the simulator) answers from the simulator's own step and instrument data and works offline. Optionally, give the address of your own model service; it receives only the case state and its reply is shown only if it stays within that state. Leave empty to stay offline. Never paste keys here.</p>
      <input className="mt-2 w-full rounded-[12px] border border-line bg-white px-3 py-2 text-[14px]" type="url" inputMode="url" placeholder="https://… (optional)" aria-label="Coach model endpoint"
        value={v} onChange={(e) => { setV(e.target.value); writeCoachSettings({ v: 1, endpoint: e.target.value.trim() }); }} />
    </section>
  );
}
