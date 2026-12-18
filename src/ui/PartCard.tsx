import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { X, HeartPulse } from 'lucide-react';
import { useApp } from '../app/store';
import { partText, type PartText } from './partText';

/** Details for the part the student clicked: what it is, how it works, when it goes wrong. */
export function PartCard() {
  const pick = useApp((s) => s.pick);
  const space = useApp((s) => s.space);
  const [t, setT] = useState<PartText | null>(null);
  useEffect(() => {
    let alive = true; setT(null);
    if (pick) partText(pick).then((r) => { if (alive) setT(r); });
    return () => { alive = false; };
  }, [pick]);
  if (!pick) return null;
  const where = pick.groups.filter((g) => g && g !== pick.name).slice(0, 2).join(' · ');
  return (
    <motion.div key={pick.name + pick.at.join()} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}
      className="card pointer-events-auto max-h-[calc(100vh-470px)] overflow-y-auto p-6" aria-live="polite">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[12px] font-semibold text-accent">{pick.system}{where ? ` · ${where}` : ''}</p>
          <h2 className="mt-1 text-[22px] font-semibold leading-tight">{pick.name}</h2>
        </div>
        <button className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-raised hover:bg-line" aria-label="Close details" onClick={() => useApp.getState().setPick(null)}><X size={16} /></button>
      </div>
      {!t ? <p className="mt-3 text-[15px] text-ink-2">Loading…</p> : (
        <div className="mt-3 space-y-3 text-[15px] leading-relaxed text-ink-strong">
          {t.what && <section><h3 className="text-[13px] font-semibold text-ink">What it is</h3><p>{t.what}</p></section>}
          {t.how && <section><h3 className="text-[13px] font-semibold text-ink">How it works</h3><p>{t.how}</p></section>}
          {t.wrong && <section><h3 className="text-[13px] font-semibold text-ink">When it goes wrong</h3><p>{t.wrong}</p></section>}
          {pick.kind === 'heart' && space === 'body' && (
            <button className="pill pill-primary mt-1 inline-flex items-center gap-2" onClick={() => useApp.getState().setSpace('heart')}><HeartPulse size={16} aria-hidden /> Open the heart</button>
          )}
          <button className="chip mt-1" onClick={() => useApp.getState().quizPart()}>Quiz me <span className="kbd" aria-hidden>K</span></button>
          {t.fromWiki && <p className="text-[11px] text-ink-2">Description: Wikipedia contributors, CC BY-SA 4.0, via Z-Anatomy.</p>}
        </div>
      )}
    </motion.div>
  );
}
