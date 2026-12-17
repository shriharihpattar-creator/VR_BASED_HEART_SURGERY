import { Glasses, HeartPulse } from 'lucide-react';
import { useApp } from '../app/store';
import { useVRSupport } from '../vr/useVRSupport';

export function GlobalBar() {
  const { screen, go, mode, startCase, exitCase, setSheet } = useApp();
  const vr = useVRSupport();
  const link = (label: string, active: boolean, onClick: () => void) => (
    <button onClick={onClick} className={`px-3 h-11 text-[14px] transition-colors duration-300 ${active ? 'text-ink font-semibold' : 'text-ink-2 hover:text-ink'}`}>{label}</button>
  );
  return (
    <header className="glass fixed inset-x-0 top-0 z-30 h-11 border-b border-line/60">
      <nav className="mx-auto flex h-11 max-w-[1240px] items-center gap-1 px-4" aria-label="Main">
        <button onClick={() => go('start')} className="mr-4 flex items-center gap-2 text-[15px] font-semibold tracking-tight">
          <HeartPulse size={18} className="text-critical" aria-hidden /> CARDIOVERSE
        </button>
        {link('Heart', screen === 'sim' && mode === 'explore', () => { if (mode === 'case') exitCase(); go('sim'); })}
        {link('Training', screen === 'sim' && mode === 'case', () => { go('sim'); startCase(); })}
        {link('Help', false, () => setSheet('help'))}
        {link('Credits', false, () => setSheet('credits'))}
        <div className="flex-1" />
        <button className="pill pill-primary !min-h-8 !px-4" onClick={vr.enter} disabled={vr.state === 'checking'}
          title={vr.reason}>
          <Glasses size={16} aria-hidden /> {vr.state === 'presenting' ? 'Exit VR' : 'Enter VR'}
        </button>
      </nav>
    </header>
  );
}
