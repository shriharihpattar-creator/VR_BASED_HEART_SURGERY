import { motion } from 'framer-motion';
import { ArrowRight, Activity, Droplets, Stethoscope, Footprints } from 'lucide-react';
import { useApp } from '../app/store';
import { bus } from '../app/bus';
import { useVRSupport } from '../vr/useVRSupport';

/** Start screen: the live beating heart is the picture; one primary action. */
export function StartScreen() {
  const { go, startCase, toggleView, view } = useApp();
  const vr = useVRSupport();
  const tiles = [
    { icon: Activity, t: 'Explore anatomy', d: 'Turn, slice and label the beating heart.', fn: () => go('sim') },
    { icon: Droplets, t: 'Blood circulation', d: 'See blue and red blood move with each beat.', fn: () => { go('sim'); if (!view.xray) toggleView('xray'); } },
    { icon: Footprints, t: 'Go inside', d: 'Ride the blood through all four chambers.', fn: () => { go('sim'); useApp.setState({ tour: true }); bus.emit({ type: 'inside', id: 'RA' }); } },
    { icon: Stethoscope, t: 'Complication training', d: 'Diagnose and treat a patient case.', fn: () => { go('sim'); startCase(); } },
  ];
  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex flex-col pt-11">
      <div className="mx-auto flex w-full max-w-[1240px] flex-1 flex-col justify-center px-6 md:px-10">
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease: [0, 0, 0.5, 1] }}
          className="pointer-events-auto max-w-[560px]">
          <p className="mb-3 text-[17px] font-semibold text-critical">VR-based surgical complication training</p>
          <h1 className="text-[44px] font-semibold leading-[1.05] tracking-tight md:text-[80px]">See the heart from the inside.</h1>
          <p className="mt-5 max-w-[460px] text-[20px] leading-[1.4] text-ink-strong">
            A beating 3D heart you can open, enter and treat. Built for the laptop and the Meta Quest 3.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-6">
            <button className="pill pill-primary !min-h-12 !px-7 !text-[17px]" onClick={() => go('sim')}>Start simulation</button>
            <button className="flex items-center gap-1 text-[17px] text-accent hover:underline" onClick={vr.enter}>
              Enter VR <ArrowRight size={16} aria-hidden />
            </button>
          </div>
        </motion.div>
      </div>
      <div className="pointer-events-auto mx-auto mb-6 grid w-full max-w-[1240px] grid-cols-1 gap-4 px-6 sm:grid-cols-2 md:px-10 lg:grid-cols-4">
        {tiles.map(({ icon: I, t, d, fn }, i) => (
          <motion.button key={t} onClick={fn} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.15 + i * 0.06 }}
            className="card group flex flex-col items-start gap-2 p-6 text-left transition-transform duration-300 hover:-translate-y-0.5">
            <I size={22} className="text-accent" aria-hidden />
            <span className="text-[17px] font-semibold">{t}</span>
            <span className="text-[14px] leading-snug text-ink-2">{d}</span>
          </motion.button>
        ))}
      </div>
      <p className="mb-4 text-center text-[12px] text-ink-2">Educational simulation. Not a clinically validated training system.</p>
    </div>
  );
}
