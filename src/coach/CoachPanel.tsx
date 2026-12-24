// The Attending Coach panel inside the simulator (shortcut H): Hint, Explain and, after the case, Debrief.
import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { GraduationCap, X } from 'lucide-react';
import { useApp } from '../app/store';
import { askCoach, readCoachSettings, type CoachAnswer, type CoachMode } from './coach';
import { coachState } from './state';

const MODES: [CoachMode, string][] = [['hint', 'Hint'], ['explain', 'Explain'], ['debrief', 'Debrief']];

export function CoachPanel() {
  const open = useApp((s) => s.coach); const screen = useApp((s) => s.screen); const xr = useApp((s) => s.xr);
  const stepKey = useApp((s) => (s.proc ? `${s.proc.i}|${s.proc.done}` : 'none'));
  const caseDone = useApp((s) => !!s.cs && s.cs.stage === 'done');
  const tm = useApp((s) => s.cs?.tm ?? null);
  const [mode, setMode] = useState<CoachMode>('explain');
  const [ans, setAns] = useState<CoachAnswer | null>(null);
  const [busy, setBusy] = useState(false);

  // follow the procedure: a new step (or the end of the case) refreshes the answer; no hint is charged here
  useEffect(() => {
    if (!open) return;
    const m: CoachMode = caseDone ? 'debrief' : mode === 'debrief' ? 'explain' : mode;
    if (m !== mode) setMode(m);
    let live = true; setBusy(true);
    void askCoach(m, coachState()).then((a) => { if (live) { setAns(a); setBusy(false); } });
    return () => { live = false; };
  }, [open, stepKey, caseDone, mode]);

  const pick = (m: CoachMode) => {
    // asking for a hint during a procedure counts as a hint (free in Learn), exactly like the Hint button
    if (m === 'hint' && useApp.getState().proc && !caseDone && tm !== 'exam') useApp.getState().hint();
    setMode(m);
  };

  if (screen !== 'sim' || xr) return null;
  const endpoint = !!readCoachSettings().endpoint;
  return (
    <AnimatePresence>
      {open && (
        <motion.section key="coach" role="dialog" aria-label="Attending Coach" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }} transition={{ duration: 0.25 }}
          className="pointer-events-auto absolute bottom-[128px] left-1/2 z-30 w-[min(440px,calc(100vw-32px))] -translate-x-1/2 rounded-[20px] border border-[#e6e8eb] bg-white/[.97] p-4 shadow-card">
          <header className="flex items-center gap-2">
            <GraduationCap size={17} aria-hidden className="text-[#111111]" />
            <h2 className="text-[15px] font-semibold text-[#111111]">Attending Coach</h2>
            <span className="rounded-full bg-[#f1f2f4] px-2 py-0.5 text-[11px] font-semibold text-[#4a4f57]" data-testid="coach-source">
              {ans?.source === 'model' ? 'Model reply, checked against the state' : endpoint ? 'Local (model not reached)' : 'Local · offline'}
            </span>
            <span className="flex-1" />
            <span className="kbd" aria-hidden>H</span>
            <button className="flex h-7 w-7 items-center justify-center rounded-full text-[#4a4f57] hover:bg-[#eef0f2]" aria-label="Close the coach" onClick={() => useApp.getState().setCoach(false)}><X size={15} /></button>
          </header>
          <div className="mt-3 flex gap-1.5" role="tablist" aria-label="Coach mode">
            {MODES.map(([m, t]) => {
              const off = (m === 'debrief' && !caseDone) || (m !== 'debrief' && caseDone);
              return (
                <button key={m} role="tab" aria-selected={mode === m} disabled={off} onClick={() => pick(m)}
                  className={`rounded-full px-3 py-1 text-[13px] font-semibold transition-colors ${mode === m ? 'bg-[#111111] text-white' : 'bg-[#f1f2f4] text-[#2b2e33] hover:bg-[#e6e8eb]'} disabled:opacity-40`}>
                  {t}{m === 'hint' && tm === 'practice' && !caseDone ? ' (−8)' : ''}
                </button>
              );
            })}
          </div>
          <div className="mt-3 max-h-[220px] overflow-y-auto text-[14px] leading-snug text-[#2b2e33]" aria-live="polite" data-testid="coach-answer">
            {ans && <p className="mb-1.5 text-[12px] font-semibold uppercase tracking-[.08em] text-[#5f636b]">{ans.title}</p>}
            {busy && !ans ? <p className="text-[#5f636b]">…</p> : ans?.lines.map((l, i) => <p key={i} className="mt-1.5 first:mt-0">{l}</p>)}
          </div>
          <p className="mt-3 border-t border-[#eef0f2] pt-2 text-[11px] text-[#5f636b]">Answers come only from this case's state and the simulator's step and instrument data. Training guidance, not clinical advice.</p>
        </motion.section>
      )}
    </AnimatePresence>
  );
}
