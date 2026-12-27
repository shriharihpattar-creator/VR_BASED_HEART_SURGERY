import { useEffect, useRef, useState } from 'react';
import { BookOpen, ChartLine, CircleQuestionMark, Ellipsis, Glasses, Heart, HeartPulse, Hospital, ListChecks, Settings, Stethoscope, type LucideIcon } from 'lucide-react';
import { useSuiteRoute } from '../surgical-suite/route';
import { openStation } from '../surgical-suite/station/stationRequest';
import { useApp } from '../app/store';
import { useVRSupport } from '../vr/useVRSupport';
import { AnimatePresence, motion } from 'framer-motion';
import { LandingNav } from './Landing';

export function GlobalBar() {
  // the two top bars cross-fade when entering or leaving the simulator, instead of swapping in one frame
  const start = useApp((s) => s.screen) === 'start';
  return (
    <AnimatePresence initial={false}>
      <motion.div key={start ? 'landing' : 'sim'} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.35, ease: [0.4, 0, 0.2, 1] }}>
        {start ? <LandingNav /> : <SimBar />}
      </motion.div>
    </AnimatePresence>
  );
}

const EASE = [0.4, 0, 0.2, 1] as const;
const SHELL = 'border border-[#e6e8eb] bg-white/[0.96] shadow-[0_10px_30px_-14px_rgba(16,18,22,0.28),inset_0_1px_0_#fff]';

/** The simulator's top bar: a floating pill with the three main places (the current one shows its name), a ⋯ menu
 *  for the rest, and a separate round button for VR. */
function SimBar() {
  const { screen, go, mode, exitCase, setSheet, sheet } = useApp();
  const vr = useVRSupport();
  // back to the landing page: leave any case, scene or chamber and put the heart back in the body
  const goHome = () => {
    const s = useApp.getState();
    if (s.mode === 'case') s.exitCase();
    if (s.scene) s.endScene();
    s.setSheet(null);
    useApp.setState({ view: { xray: false, slice: false, elec: false, flow: true, labels: false, cut: false, explode: false }, pick: null });
    s.setSpace('body');
    go('start');
  };
  const quiz = sheet === 'quiz';
  const items: { label: string; icon: LucideIcon; active: boolean; act: () => void }[] = [
    { label: 'Heart', icon: Heart, active: screen === 'sim' && mode === 'explore' && !quiz, act: () => { if (mode === 'case') exitCase(); setSheet(null); go('sim'); } },
    // patient cases and operations are on the Surgical Suite's heart workstation
    { label: 'Training', icon: Stethoscope, active: false, act: () => openStation({ kind: 'case' }) },
    { label: 'Quiz', icon: ListChecks, active: quiz, act: () => { useApp.setState({ quiz: null }); setSheet('quiz'); } },
  ];
  const presenting = vr.state === 'presenting';
  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-30 h-14">
      <nav className="flex h-14 items-center gap-3 px-4" aria-label="Main">
        <button onClick={goHome} aria-label="CARDIOVERSE home" className="pointer-events-auto mr-1 flex items-center gap-2.5">
          <span className="lp-metal flex h-8 w-8 items-center justify-center rounded-[10px]"><HeartPulse size={15} className="text-[#111111]" aria-hidden /></span>
          <span className="hidden text-[14px] font-semibold tracking-[0.08em] text-[#111111] lg:inline">CARDIOVERSE</span>
        </button>
        <div className={`pointer-events-auto flex h-11 items-center gap-0.5 rounded-full p-1 ${SHELL}`}>
          {items.map(({ label, icon: Icon, active, act }) => (
            <button key={label} onClick={act} aria-label={label} title={label} aria-current={active ? 'page' : undefined}
              className={`relative flex h-9 items-center rounded-full outline-offset-2 transition-colors duration-300 ${active ? 'px-3.5 text-[#111111]' : 'w-10 justify-center text-[#6b7079] hover:text-[#111111]'}`}>
              {active && <motion.span layoutId="sim-nav" aria-hidden className="absolute inset-0 rounded-full bg-[#eef0f2]" transition={{ duration: 0.35, ease: EASE }} />}
              <Icon size={18} strokeWidth={active ? 2.2 : 1.8} fill={active ? 'currentColor' : 'none'} className="relative" aria-hidden />
              {active && <span className="relative ml-2 hidden text-[13.5px] font-semibold min-[420px]:inline">{label}</span>}
            </button>
          ))}
          <MoreMenu />
        </div>
        <div className="flex-1" />
        <button onClick={() => { setSheet(null); useSuiteRoute.getState().openSuite(); }} className="pill pointer-events-auto !min-h-11 !bg-[#ce1126] !text-white max-sm:!px-3" aria-label="Operating theatre">
          <Hospital size={18} aria-hidden /><span className="hidden text-[13px] font-semibold sm:inline">Operating theatre</span>
        </button>
        <button onClick={vr.enter} disabled={vr.state === 'checking'} title={vr.reason} aria-label={presenting ? 'Exit VR' : 'Enter VR'}
          className={`pointer-events-auto flex h-11 items-center justify-center rounded-full bg-[#111111] text-white shadow-[0_10px_26px_-12px_rgba(16,18,22,0.55),inset_0_1px_0_rgba(255,255,255,0.14)] transition-colors duration-300 hover:bg-[#2a2d33] disabled:opacity-60 max-md:w-11 md:gap-2 md:px-4`}>
          <Glasses size={18} aria-hidden />
          <span className="hidden text-[13px] font-semibold md:inline">{presenting ? 'Exit VR' : 'Enter VR'}</span>
        </button>
      </nav>
    </header>
  );
}

/** ⋯: the less frequent places (progress, help, credits, settings) in a small menu. */
function MoreMenu() {
  const { sheet, setSheet } = useApp();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const entries: { label: string; icon: LucideIcon; key: 'progress' | 'help' | 'credits' | 'settings' }[] = [
    { label: 'Progress', icon: ChartLine, key: 'progress' },
    { label: 'Help', icon: CircleQuestionMark, key: 'help' },
    { label: 'Credits', icon: BookOpen, key: 'credits' },
    { label: 'Settings', icon: Settings, key: 'settings' },
  ];
  const active = entries.some((e) => e.key === sheet);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); root.current?.querySelector('button')?.focus(); } };
    document.addEventListener('pointerdown', away); document.addEventListener('keydown', esc, true);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc, true); };
  }, [open]);
  return (
    <div ref={root} className="relative">
      <button onClick={() => setOpen((o) => !o)} aria-label="More" title="More" aria-haspopup="menu" aria-expanded={open}
        className={`flex h-9 w-10 items-center justify-center rounded-full transition-colors duration-300 ${open || active ? 'bg-[#eef0f2] text-[#111111]' : 'text-[#6b7079] hover:text-[#111111]'}`}>
        <Ellipsis size={18} aria-hidden />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div role="menu" aria-label="More" initial={{ opacity: 0, y: -6, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.18, ease: EASE }} style={{ transformOrigin: 'top left' }}
            className={`absolute left-0 top-12 w-56 rounded-[18px] p-1.5 ${SHELL}`}>
            {entries.map(({ label, icon: Icon, key }) => (
              <button key={key} role="menuitem" onClick={() => { setOpen(false); setSheet(key); }}
                className={`flex w-full items-center gap-3 rounded-[12px] px-3 py-2 text-left text-[13.5px] transition-colors ${sheet === key ? 'bg-[#eef0f2] font-semibold text-[#111111]' : 'text-[#3d4148] hover:bg-[#f4f5f7] hover:text-[#111111]'}`}>
                <Icon size={16} aria-hidden /> {label}
              </button>
            ))}
            <div className="my-1 h-px bg-[#eef0f2]" aria-hidden />
            <button role="menuitem" onClick={() => { setOpen(false); setSheet(null); useSuiteRoute.getState().openSuite(); }}
              className="flex w-full items-center gap-3 rounded-[12px] px-3 py-2 text-left text-[13.5px] text-[#3d4148] transition-colors hover:bg-[#f4f5f7] hover:text-[#111111]">
              <Hospital size={16} aria-hidden /> Surgical Suite <span className="ml-auto rounded-full bg-[#f1f2f4] px-1.5 py-0.5 text-[10.5px] font-semibold text-[#5d626b]">Beta</span>
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
