import { Glasses, HeartPulse, Settings } from 'lucide-react';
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
  const link = (label: string, active: boolean, onClick: () => void) => (
    <button onClick={onClick} aria-current={active ? 'page' : undefined} className={`relative hidden h-12 px-3 text-[13.5px] transition-colors duration-300 sm:block ${active ? 'font-semibold text-[#111111]' : 'text-[#5d626b] hover:text-[#111111]'}`}>{label}{active && <span aria-hidden className="absolute inset-x-3 bottom-2.5 h-px bg-[#111111]" />}</button>
  );
  return (
    <header className="fixed inset-x-0 top-0 z-30 h-12 border-b border-[#e9ebee] bg-white/95">
      <nav className="flex h-12 items-center gap-1 px-4" aria-label="Main">
        <button onClick={goHome} aria-label="CARDIOVERSE home" className="mr-5 flex items-center gap-2.5">
          <span className="lp-metal flex h-7 w-7 items-center justify-center rounded-[9px]"><HeartPulse size={14} className="text-[#111111]" aria-hidden /></span>
          <span className="hidden text-[14px] font-semibold tracking-[0.08em] text-[#111111] min-[420px]:inline">CARDIOVERSE</span>
        </button>
        {link('Heart', screen === 'sim' && mode === 'explore', () => { if (mode === 'case') exitCase(); go('sim'); })}
        {link('Training', screen === 'sim' && mode === 'case', () => { go('sim'); setSheet('newcase'); })}
        {link('Quiz', sheet === 'quiz', () => { useApp.setState({ quiz: null }); setSheet('quiz'); })}
        {link('Progress', sheet === 'progress', () => setSheet('progress'))}
        {link('Help', false, () => setSheet('help'))}
        {link('Credits', false, () => setSheet('credits'))}
        <div className="flex-1" />
        <button className="mr-2 flex h-8 w-8 items-center justify-center rounded-[9px] text-[#5d626b] transition-colors hover:bg-[#f1f2f4] hover:text-[#111111]" aria-label="Settings" onClick={() => setSheet('settings')}><Settings size={17} /></button>
        <button className="pill pill-primary !min-h-8 !px-4 !text-[13px]" onClick={vr.enter} disabled={vr.state === 'checking'}
          title={vr.reason}>
          <Glasses size={16} aria-hidden /> <span className="max-sm:sr-only">{vr.state === 'presenting' ? 'Exit VR' : 'Enter VR'}</span>
        </button>
      </nav>
    </header>
  );
}
