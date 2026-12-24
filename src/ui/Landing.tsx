import { createContext, useContext, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { AnimatePresence, animate, motion, useInView, useIsPresent, useReducedMotion, useScroll, useTransform } from 'framer-motion';
import {
  Activity, ArrowRight, ArrowUpRight, BookOpenCheck, Box, Check, ChevronDown, Copy, Glasses, Hand, HeartPulse, Keyboard, Layers, LineChart,
  MousePointerClick, Move3d, Scissors, X, Zap,
} from 'lucide-react';
import { useApp, type ViewKey } from '../app/store';
import { bus } from '../app/bus';
import { world } from '../app/world';
import { useVRSupport } from '../vr/useVRSupport';
import { OPEN_SURGERY, PROCEDURES, TOOLS, TRAY } from '../procedures/defs';
import { CASES, CONDITIONS, TREATMENT_FOR, type TreatmentId } from '../engine/conditions';
import { SCENES } from '../data/scenes';
import { SURPRISES, SURPRISE_FOR } from '../procedures/surprises';

/* ================================================================== shared */

const EASE = [0.22, 1, 0.36, 1] as const;
const img = (n: string) => `${import.meta.env.BASE_URL}landing/${n}.webp`;
const Root = createContext<RefObject<HTMLDivElement | null> | null>(null);
const LIFT_MS = 1900; // the Director takes 1.8 s to move the heart
const CLEAN: Record<ViewKey, boolean> = { xray: false, slice: false, elec: false, flow: true, labels: false, cut: false, explode: false };

/** Scrolls the landing page to a section, below the top bar. */
export function jumpTo(id: string) {
  const el = document.getElementById('landing'); if (!el) return;
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (id === 'top') { el.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' }); return; }
  const s = el.querySelector<HTMLElement>(`#${id}`); if (!s) return;
  el.scrollTo({ top: el.scrollTop + s.getBoundingClientRect().top - el.getBoundingClientRect().top - 56, behavior: reduce ? 'auto' : 'smooth' });
}

/**
 * Every way into the simulator from the landing page. Each leaves the page, and the camera flies to the
 * chosen place in the real simulator (nothing here is a mock-up). keepView keeps the view the preview showed.
 */
export function launch() {
  const s = useApp.getState;
  const enter = (keep = false) => { if (!keep) useApp.setState({ view: { ...CLEAN } }); s().go('sim'); };
  const toHeart = (then?: () => void, keep = false) => {
    enter(keep);
    if (s().space === 'heart') { then?.(); return; }
    s().setSpace('heart');
    if (then) window.setTimeout(() => { if (s().screen === 'sim' && s().space === 'heart') then(); }, LIFT_MS);
  };
  return {
    simulator: () => toHeart(),
    body: () => enter(),
    anatomy: () => toHeart(() => useApp.setState({ view: { ...s().view, labels: true } })),
    keepView: () => toHeart(undefined, true),
    tour: () => toHeart(() => { useApp.setState({ tour: true }); bus.emit({ type: 'inside', id: 'RA' }); }),
    practise: (id: TreatmentId, surprise = false) => toHeart(() => { if (s().mode !== 'case') s().practise(id, { surprise }); }),
    newCase: () => toHeart(() => s().setSheet('newcase')),
  };
}

function Reveal({ children, delay = 0, y = 28, className = '' }: { children: ReactNode; delay?: number; y?: number; className?: string }) {
  const root = useContext(Root);
  return (
    <motion.div className={className} initial={{ opacity: 0, y }} whileInView={{ opacity: 1, y: 0 }}
      viewport={{ root: root ?? undefined, once: true, amount: 0.2 }} transition={{ duration: 0.9, delay, ease: EASE }}>
      {children}
    </motion.div>
  );
}

/** Words that rise into place one after another (on scroll, or straight away with `now`). Transform and opacity only. */
function Words({ text, silver, now, delay = 0 }: { text: string; silver?: boolean; now?: boolean; delay?: number }) {
  const root = useContext(Root); const reduce = useReducedMotion();
  const words = text.split(' ');
  const trig = reduce ? { initial: false as const } : now ? { initial: 'hide', animate: 'show' } : { initial: 'hide', whileInView: 'show', viewport: { root: root ?? undefined, once: true, amount: 0.5 } };
  return (
    <motion.span {...trig} transition={{ staggerChildren: 0.055, delayChildren: delay }}>
      {words.map((w, i) => (
        <span key={i} className="inline-block overflow-hidden pb-[0.14em] -mb-[0.14em] align-bottom">
          <motion.span className={`inline-block will-change-transform ${silver ? 'lp-silver-text' : ''}`}
            variants={{ hide: { y: '108%', opacity: 0 }, show: { y: '0%', opacity: 1, transition: { duration: 0.9, ease: EASE } } }}>{w}</motion.span>
          {i < words.length - 1 ? '\u00a0' : ''}
        </span>
      ))}
    </motion.span>
  );
}

function Count({ to }: { to: number }) {
  const ref = useRef<HTMLSpanElement>(null); const root = useContext(Root); const reduce = useReducedMotion();
  const seen = useInView(ref, { root: root ?? undefined, once: true, amount: 0.3 });
  useEffect(() => {
    if (!seen || !ref.current || reduce) return;
    const c = animate(0, to, { duration: 1.6, ease: EASE, onUpdate: (v) => { if (ref.current) ref.current.textContent = String(Math.round(v)); } });
    return () => c.stop();
  }, [seen, to, reduce]);
  return <span ref={ref}>{reduce ? to : 0}</span>;
}

const H2 = ({ children, className = '' }: { children: ReactNode; className?: string }) =>
  <h2 className={`text-[38px] font-semibold leading-[1.04] tracking-[-0.03em] md:text-[60px] ${className}`}>{children}</h2>;
const Lead = ({ children, className = '' }: { children: ReactNode; className?: string }) =>
  <p className={`text-[18px] leading-[1.55] text-[#5d626b] md:text-[20px] ${className}`}>{children}</p>;
function More({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button onClick={onClick} className="group inline-flex items-center gap-1.5 text-[15px] font-semibold text-[#15171b]">
      <span className="border-b border-transparent transition-colors duration-300 group-hover:border-current">{children}</span>
      <ArrowRight size={16} aria-hidden className="transition-transform duration-300 group-hover:translate-x-1" />
    </button>
  );
}

/* ================================================================== top bar */

const NAV: [string, string][] = [['experience', 'Experience'], ['simulation', 'Simulation'], ['procedures', 'Procedures'], ['how', 'How it works']];

/** The landing page's top bar (the simulator has its own). */
export function LandingNav() {
  const section = useApp((s) => s.landingSection);
  const vr = useVRSupport(); const go = launch();
  return (
    <header className="lp fixed inset-x-0 top-0 z-30 h-14 border-b border-[#e9ebee] bg-white/[0.94]">
      <nav className="mx-auto flex h-14 max-w-[1240px] items-center gap-2 px-5 md:px-8" aria-label="Main">
        <button onClick={() => jumpTo('top')} aria-label="CARDIOVERSE home" className="mr-4 flex items-center gap-2.5">
          <span className="lp-metal flex h-8 w-8 items-center justify-center rounded-[10px]"><HeartPulse size={16} className="text-[#15171b]" aria-hidden /></span>
          <span className="text-[15px] font-semibold tracking-[0.08em]">CARDIOVERSE</span>
        </button>
        <div className="hidden items-center lg:flex">
          {NAV.map(([id, l]) => (
            <button key={id} onClick={() => jumpTo(id)} aria-current={section === id ? 'true' : undefined}
              className={`relative h-14 px-3.5 text-[14px] transition-colors duration-300 ${section === id ? 'font-semibold text-[#15171b]' : 'text-[#5d626b] hover:text-[#15171b]'}`}>
              {l}
              {section === id && <motion.span layoutId="lp-nav" className="absolute inset-x-3.5 bottom-3 h-px bg-[#15171b]" transition={{ duration: 0.4, ease: EASE }} />}
            </button>
          ))}
          <button onClick={go.newCase} className="h-14 px-3.5 text-[14px] text-[#5d626b] transition-colors duration-300 hover:text-[#15171b]">Training</button>
        </div>
        <div className="flex-1" />
        <button onClick={vr.enter} title={vr.reason} className="mr-1 hidden h-9 items-center gap-1.5 rounded-full px-3.5 text-[14px] font-medium text-[#15171b] transition-colors duration-300 hover:bg-[#f0f1f3] sm:flex">
          <Glasses size={16} aria-hidden /> Enter VR
        </button>
        <button onClick={go.simulator} className="lp-btn !min-h-9 !px-4 !text-[13px]">Enter the Simulation</button>
      </nav>
    </header>
  );
}

/* ================================================================== page */

const STEPS: { key: string; t: string; d: string; view: Partial<Record<ViewKey, boolean>>; icon: typeof Layers }[] = [
  { key: 'anatomy', t: 'Anatomy', icon: Layers, view: { labels: true }, d: 'Every chamber, valve and great vessel, labelled on the real Z-Anatomy heart. Click any part in the simulator to read what it is and how it works.' },
  { key: 'flow', t: 'Blood flow', icon: Activity, view: { xray: true, flow: true }, d: 'See through the wall: oxygen-rich blood in red on the left side, oxygen-poor blood in blue on the right, moving with every beat.' },
  { key: 'structure', t: 'Structure', icon: Box, view: { explode: true, labels: true }, d: 'Pull the heart apart into its chambers and great vessels, each one labelled, then let it click back together.' },
  { key: 'electrical', t: 'Electrical system', icon: Zap, view: { elec: true }, d: 'Follow the electrical wave from the SA node, through the AV node, down to the ventricles, in step with the ECG.' },
];

const ALL = Object.keys(PROCEDURES) as TreatmentId[];
const GROUPS: { id: string; t: string; ids: TreatmentId[] }[] = [
  { id: 'all', t: 'All', ids: ALL },
  { id: 'catheter', t: 'Catheter', ids: ALL.filter((id) => PROCEDURES[id].kind === 'catheter') },
  { id: 'open', t: 'Open-heart surgery', ids: ALL.filter((id) => OPEN_SURGERY.has(id)) },
  { id: 'emergency', t: 'Rhythm and emergency', ids: ['cardioversion', 'defib', 'drain'] },
  { id: 'drills', t: 'Complication drills', ids: SURPRISES.map((x) => x.proc) },
];

/** The landing page: the live 3D heart, then the experience, a live preview, the procedure library and how to start. */
export function Landing() {
  const ref = useRef<HTMLDivElement>(null);
  const hero = useRef<HTMLElement>(null);
  const preview = useRef<HTMLElement>(null);
  const present = useIsPresent();
  const go = launch();
  const vr = useVRSupport();
  const reduce = useReducedMotion();
  const hr = useApp((s) => s.hr);
  const seen = useRef({ hero: true, preview: false });

  // lift the real heart out of the body as the page opens
  useEffect(() => {
    pv.step = 0; pv.visible = false;
    useApp.setState({ view: { ...CLEAN }, landingCovered: false, landingSection: 'top' });
    world.landingR = 1.05;
    ref.current?.focus({ preventScroll: true });
    const a = animate(0, 1, { duration: reduce ? 0 : 2.2, ease: [0.45, 0, 0.2, 1], onUpdate: (v) => { world.landing = v; } });
    return () => { a.stop(); world.landing = 0; };
  }, [reduce]);

  // which 3D sections are on screen: the canvas draws only then, and the preview sets its view
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const apply = () => {
      const { hero: h, preview: p } = seen.current;
      useApp.setState({ landingCovered: !h && !p });
      world.landingR = p && !h ? 1.2 : 1.05;
      pv.visible = p;
      if (useApp.getState().screen !== 'start') return;
      useApp.setState({ view: p ? { ...CLEAN, ...STEPS[pv.step].view } : { ...CLEAN } });
    };
    const io = new IntersectionObserver((es) => {
      for (const e of es) { if (e.target === hero.current) seen.current.hero = e.isIntersecting; if (e.target === preview.current) seen.current.preview = e.isIntersecting; }
      apply();
    }, { root: el, threshold: 0 });
    if (hero.current) io.observe(hero.current); if (preview.current) io.observe(preview.current);
    const sec = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) useApp.setState({ landingSection: e.target.id }); }, { root: el, rootMargin: '-45% 0px -50% 0px' });
    ['top', ...NAV.map(([id]) => id)].forEach((id) => { const s = el.querySelector(`#${id}`); if (s) sec.observe(s); });
    return () => { io.disconnect(); sec.disconnect(); };
  }, []);

  const { scrollYProgress: hp } = useScroll({ container: ref, target: hero, offset: ['start start', 'end start'] });
  const heroY = useTransform(hp, [0, 1], [0, -90]);
  const heroO = useTransform(hp, [0, 0.7], [1, 0]);

  return (
    <motion.div id="landing" ref={ref} tabIndex={-1} aria-label="CARDIOVERSE: Immersive VR heart surgery simulator"
      className={`lp absolute inset-0 z-10 overflow-y-auto overflow-x-hidden outline-none ${present ? '' : 'pointer-events-none'}`}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.55, ease: [0, 0, 0.5, 1] }}>
      <Root.Provider value={ref}>

        {/* ---------------------------------------------------- hero, over the live heart */}
        <section id="top" ref={hero} className="relative flex min-h-[100svh] flex-col pt-14" aria-label="Introduction">
          {/* the 3D heart fades in from white as it lifts out */}
          <motion.div aria-hidden className="pointer-events-none absolute inset-0 bg-white" initial={{ opacity: 1 }} animate={{ opacity: 0 }} transition={{ duration: reduce ? 0 : 1.6, delay: 0.25, ease: [0.4, 0, 0.2, 1] }} />
          <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(110%_80%_at_72%_42%,rgba(255,255,255,0)_0%,rgba(255,255,255,0)_45%,rgba(244,245,247,0.9)_100%)]" />
          <motion.div style={{ y: heroY, opacity: heroO, willChange: 'transform, opacity' }} className="relative mx-auto flex w-full max-w-[1240px] flex-1 flex-col justify-end px-5 pb-10 md:justify-center md:px-8 md:pb-0">
            <div className="max-w-[600px]">
              <motion.p initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease: EASE }} className="lp-eyebrow mb-5 flex items-center gap-2.5">
                <span className="relative inline-flex h-2 w-2" aria-hidden><span className="absolute inset-0 animate-[beat_0.83s_ease-out_infinite] rounded-full bg-[#15171b]/30" /><span className="relative h-2 w-2 rounded-full bg-[#15171b]" /></span>
                Immersive cardiac simulation
              </motion.p>
              <h1 className="text-[48px] font-semibold leading-[0.98] tracking-[-0.04em] md:text-[72px] xl:text-[86px]">
                <Words now text="Step Inside the" delay={0.1} /> <Words now silver text="Human Heart." delay={0.32} />
              </h1>
              <motion.p initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 1, delay: 0.18, ease: EASE }}
                className="mt-6 max-w-[480px] text-[18px] leading-[1.55] text-[#5d626b] md:text-[20px]">
                Explore cardiac anatomy and experience immersive, interactive heart surgery through virtual reality.
              </motion.p>
              <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 1, delay: 0.28, ease: EASE }} className="mt-9 flex flex-wrap items-center gap-3">
                <button className="lp-btn" onClick={go.simulator}>Enter the Simulation <ArrowRight size={16} aria-hidden /></button>
                <button className="lp-btn-ghost" onClick={() => jumpTo('experience')}>Explore the Experience</button>
              </motion.div>
              <motion.dl initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 1, delay: 0.5 }} className="mt-12 grid max-w-[520px] grid-cols-4 gap-4 border-t border-[#e4e6ea] pt-6">
                {([[ALL.length, 'procedures'], [TRAY.length, 'instruments'], [Object.keys(CASES).length, 'patient cases'], [SCENES.length, 'guided scenes']] as const).map(([n, l]) => (
                  <div key={l}><dt className="sr-only">{l}</dt><dd className="text-[26px] font-semibold tracking-[-0.02em] md:text-[30px]">{n}</dd><p className="text-[12px] text-[#8b9099] md:text-[13px]">{l}</p></div>
                ))}
              </motion.dl>
            </div>
          </motion.div>
          {/* live readouts beside the heart */}
          <motion.div initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 1, delay: 0.9, ease: EASE }}
            className="lp-glass absolute right-[5vw] top-[20vh] hidden items-center gap-3 rounded-2xl px-4 py-3 lg:flex">
            <HeartPulse size={18} className="text-[#15171b]" aria-hidden />
            <div><p className="text-[12px] text-[#8b9099]">Live heart</p><p className="text-[15px] font-semibold tabular-nums">{hr} bpm · sinus rhythm</p></div>
          </motion.div>
          <motion.div initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 1, delay: 1.05, ease: EASE }}
            className="lp-glass absolute bottom-[14vh] right-[6vw] hidden max-w-[240px] rounded-2xl px-4 py-3 lg:block">
            <p className="text-[12px] text-[#8b9099]">Real anatomy</p>
            <p className="text-[14px] font-medium leading-snug">Z-Anatomy and BodyParts3D models, beating in real time</p>
          </motion.div>
          <button onClick={() => jumpTo('experience')} aria-label="Scroll to the experience" className="relative mx-auto mb-6 hidden flex-col items-center gap-1 text-[12px] font-medium text-[#8b9099] md:flex">
            Scroll <ChevronDown size={16} aria-hidden className="animate-[nudge_1.8s_ease-in-out_infinite]" />
          </button>
        </section>

        <div className="relative">
          {/* ---------------------------------------------------- experience */}
          <section id="experience" className="bg-white px-5 py-24 md:px-8 md:py-32">
            <div className="mx-auto max-w-[1240px]">
              <div className="grid gap-6 md:grid-cols-[1.1fr_1fr] md:items-end">
                <Reveal><p className="lp-eyebrow mb-4">The experience</p><H2><Words text="More Than Observation." /><br /><Words silver text="Experience." delay={0.2} /></H2></Reveal>
                <Reveal delay={0.08}><Lead>Textbooks show the heart from one side. Here it beats in front of you: turn it, open it, step inside it, and treat it with the instruments a cardiac team uses.</Lead></Reveal>
              </div>
              <div className="mt-14 grid gap-5 md:grid-cols-3">
                <Feature n="01" src="explode" icon={Layers} t="Explore Anatomy" d="Examine the heart's chambers, valves, arteries and veins on a real anatomical model. Click any part to learn what it does." cta="Explore the anatomy" onClick={go.anatomy} delay={0} />
                <Feature n="02" src="surgery" icon={Scissors} t="Surgical Interaction" d="Pick up virtual instruments and follow procedural steps on a live patient: catheters, valves, clips, stitches and shocks." cta="Try a guided procedure" onClick={() => go.practise('tavr')} delay={0.07} />
                <Feature n="03" src="vr" icon={Glasses} t="Immersive VR" d="Stand beside the heart in a spatial operating room built for the Meta Quest 3, with your hands or controllers." cta="Enter VR" onClick={vr.enter} delay={0.14} />
              </div>
            </div>
          </section>

          {/* ---------------------------------------------------- live preview, over the live heart */}
          <Preview sref={preview} openView={go.keepView} />

          {/* ---------------------------------------------------- procedure library */}
          <Library onPractise={go.practise} onCase={go.newCase} />

          {/* ---------------------------------------------------- instruments */}
          <section className="overflow-hidden bg-white py-20 md:py-24">
            <div className="mx-auto grid max-w-[1240px] items-center gap-10 px-5 md:grid-cols-[1fr_1.1fr] md:px-8">
              <Reveal>
                <p className="lp-eyebrow mb-4">Instruments</p>
                <h3 className="text-[32px] font-semibold leading-[1.08] tracking-[-0.03em] md:text-[44px]">{TRAY.length} instruments. Each one explained.</h3>
                <Lead className="mt-5">Every instrument has a card: what it is, how it works and how to use it here, with a 3D close-up you can turn. The probe names any part without costing a mark.</Lead>
                <div className="mt-7"><More onClick={() => useApp.getState().openToolCard('sheath')}>Open the tool cards</More></div>
              </Reveal>
              <Reveal delay={0.08}>
                <div className="lp-card overflow-hidden p-2"><div className="overflow-hidden rounded-[22px]"><Settle><img src={img('toolcard')} alt="Tool card for the mitral clip with a 3D close-up" width={860} height={880} loading="lazy" decoding="async" className="aspect-[4/3] w-full object-cover object-top" /></Settle></div></div>
              </Reveal>
            </div>
            <Marquee items={TRAY.map((t) => TOOLS[t].name)} />
          </section>

          {/* ---------------------------------------------------- how it works */}
          <section id="how" className="bg-[#f4f5f7] px-5 py-24 md:px-8 md:py-32">
            <div className="mx-auto max-w-[1240px]">
              <Reveal className="mx-auto max-w-[760px] text-center"><p className="lp-eyebrow mb-4">How it works</p><H2><Words text="Three steps to the operating table." /></H2></Reveal>
              <div className="relative mt-16 grid gap-10 md:grid-cols-3 md:gap-5">
                <div aria-hidden className="absolute left-[16%] right-[16%] top-[34px] hidden h-px bg-gradient-to-r from-transparent via-[#cfd4da] to-transparent md:block" />
                <HowStep n={1} t="Enter the CARDIOVERSE experience" d="Open it in Chrome or Edge on a laptop, or in the Meta Quest Browser. Nothing to install, no account." cta="Enter the Simulation" onClick={go.simulator} delay={0} />
                <HowStep n={2} t="Explore the heart in 3D or VR" d="Lift the heart out of the body, see through it, slice it, ride the blood through the chambers, or stand beside it in VR." cta="Take the blood tour" onClick={go.tour} delay={0.07} />
                <HowStep n={3} t="Interact with anatomy and instruments" d="Click any structure to learn it, then take a patient case: diagnose, choose a treatment and carry it out." cta="Start a patient case" onClick={go.newCase} delay={0.14} />
              </div>
              <div className="mt-16 grid gap-5 md:grid-cols-[1.3fr_1fr]">
                <Reveal className="lp-card p-7 md:p-9">
                  <p className="flex items-center gap-2 text-[13px] font-semibold text-[#8b9099]"><Glasses size={16} aria-hidden /> In the headset</p>
                  <ol className="mt-5 space-y-5">
                    <Num n={1} t="Open the Meta Quest Browser." />
                    <Num n={2} t="Go to this address:"><CopyLink /></Num>
                    <Num n={3} t="Press Enter VR at the top of the page." />
                  </ol>
                  <p className="mt-6 text-[12px] leading-snug text-[#8b9099]">Tested in Meta's WebXR emulator; checks on a real Quest are still to be done.</p>
                </Reveal>
                <Reveal delay={0.08} className="lp-card p-7 md:p-9">
                  <p className="flex items-center gap-2 text-[13px] font-semibold text-[#8b9099]"><Keyboard size={16} aria-hidden /> On a laptop</p>
                  <dl className="mt-5 grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-3 text-[15px]">
                    {([['X', 'X-ray'], ['C', 'Slice'], ['U', 'Exploded view'], ['E', 'Electrical system'], ['1–4', 'Go inside a chamber'], ['N', 'New patient case']] as const).map(([k, l]) => (
                      <div key={k} className="contents"><dt><span className="lp-metal inline-flex h-6 min-w-6 items-center justify-center rounded-md px-1.5 text-[12px] font-semibold">{k}</span></dt><dd className="text-[#3c4047]">{l}</dd></div>
                    ))}
                  </dl>
                  <button className="mt-6 text-[14px] font-semibold text-[#15171b] underline-offset-4 hover:underline" onClick={() => useApp.getState().setSheet('help')}>All shortcuts</button>
                </Reveal>
              </div>
              <div className="mt-5 grid gap-5 md:grid-cols-2">
                <MiniCard icon={BookOpenCheck} t="Quiz" d="Anatomy, blood flow, rhythms, conditions and instruments." cta="Start a quiz" onClick={() => { useApp.setState({ quiz: null }); useApp.getState().setSheet('quiz'); }} />
                <MiniCard icon={LineChart} t="Progress" d="Every case and quiz saved in this browser, with CSV export." cta="See progress" onClick={() => useApp.getState().setSheet('progress')} />
              </div>
            </div>
          </section>

          {/* ---------------------------------------------------- closing */}
          <section className="relative overflow-hidden bg-[#f5f5f7] px-5 pb-28 pt-10 md:px-8 md:pb-32">
            <ClosingHeart />
            <div className="relative mx-auto -mt-6 max-w-[860px] text-center">
              <Reveal><H2><Words text="The Future of Cardiac Learning" /> <Words silver text="Is Immersive." delay={0.25} /></H2></Reveal>
              <Reveal delay={0.08}><Lead className="mx-auto mt-5 max-w-[560px]">Open the simulator now. It runs in your browser and in the Meta Quest 3.</Lead></Reveal>
              <Reveal delay={0.14} className="mt-9 flex flex-wrap items-center justify-center gap-3">
                <button className="lp-btn !min-h-[52px] !px-8 !text-[16px]" onClick={go.simulator}>Launch CARDIOVERSE <ArrowRight size={17} aria-hidden /></button>
                <button className="lp-btn-ghost !min-h-[52px]" onClick={vr.enter}><Glasses size={17} aria-hidden /> Enter VR</button>
              </Reveal>
            </div>
          </section>

          <footer className="border-t border-[#e4e6ea] bg-white px-5 py-10 text-[12px] leading-relaxed text-[#8b9099] md:px-8">
            <div className="mx-auto flex max-w-[1240px] flex-col gap-5 md:flex-row md:items-start md:justify-between">
              <div className="max-w-[660px] space-y-2">
                <p className="flex items-center gap-2 text-[13px] font-semibold text-[#15171b]"><HeartPulse size={15} aria-hidden /> CARDIOVERSE · VR-Based Surgical Complication Training System – Human Heart</p>
                <p>Educational simulation. Not a clinically validated training system, and not medical advice.</p>
                <p>Body and heart models: Z-Anatomy by Gauthier Kervyn (CC BY-SA 4.0), built on BodyParts3D by DBCLS (CC BY 4.0). The adapted models are shared under CC BY-SA 4.0.</p>
              </div>
              <div className="flex flex-wrap gap-x-5 gap-y-2 text-[13px]">
                <button className="hover:text-[#15171b]" onClick={() => useApp.getState().setSheet('help')}>Help</button>
                <button className="hover:text-[#15171b]" onClick={() => useApp.getState().setSheet('credits')}>Credits</button>
                <a className="hover:text-[#15171b]" href="https://github.com/shriharihpattar-creator/VR_BASED_HEART_SURGERY" target="_blank" rel="noreferrer">Source on GitHub</a>
              </div>
            </div>
          </footer>
        </div>
      </Root.Provider>
      <Toast />
    </motion.div>
  );
}

/* ================================================================== pieces */

/** Shared with the page: which preview view is chosen, and whether the preview is on screen. */
const pv = { step: 0, visible: false };

/**
 * The live preview: the real heart behind the page shows one view at a time. It scrolls like any other
 * section (nothing is pinned). The views change on their own every few seconds while it is on screen,
 * until the visitor picks one; a thin line on the chosen tab shows the time to the next.
 */
const AUTO_MS = 5000;
function Preview({ sref, openView }: { sref: RefObject<HTMLElement | null>; openView: () => void }) {
  const root = useContext(Root); const reduce = useReducedMotion();
  const [step, setStep] = useState(pv.step);
  const [auto, setAuto] = useState(!reduce);
  const inView = useInView(sref, { root: root ?? undefined, amount: 0.45 });

  const select = (i: number) => {
    if (i === pv.step) return;
    pv.step = i; setStep(i);
    if (!pv.visible || useApp.getState().screen !== 'start') return;
    const apply = () => { if (pv.step === i && pv.visible && useApp.getState().screen === 'start') useApp.setState({ view: { ...CLEAN, ...STEPS[i].view } }); };
    const cv = document.querySelector<HTMLElement>('[aria-label="3D heart view"]');
    if (reduce || !cv?.animate) { apply(); return; }
    // dip the picture, switch the view at the bottom of the dip, bring it back (opacity only: no extra 3D work)
    cv.animate([{ opacity: 1 }, { opacity: 0.15, offset: 0.45 }, { opacity: 0.15, offset: 0.55 }, { opacity: 1 }], { duration: 640, easing: 'cubic-bezier(.4,0,.2,1)' });
    window.setTimeout(apply, 300);
  };
  useEffect(() => {
    if (!auto || !inView) return;
    const t = window.setTimeout(() => select((pv.step + 1) % STEPS.length), AUTO_MS);
    return () => window.clearTimeout(t);
  });

  return (
    <section id="simulation" ref={sref} className="relative flex min-h-[100svh] items-end pb-6 pt-20 md:items-center md:pb-10" aria-label="Simulation preview">
      <div className="mx-auto grid w-full max-w-[1240px] gap-8 px-5 md:grid-cols-[420px_1fr] md:px-8">
        <Reveal className="lp-glass rounded-[28px] p-5 md:p-8">
          <p className="lp-eyebrow">Live simulation preview</p>
          <h2 className="mt-3 text-[26px] font-semibold leading-[1.08] tracking-[-0.03em] md:text-[36px]">The real simulator, running behind this page.</h2>
          <div className="mt-5 space-y-1" role="tablist" aria-label="Preview views">
            {STEPS.map((st, i) => (
              <button key={st.key} role="tab" aria-selected={i === step} onClick={() => { setAuto(false); select(i); }}
                className={`relative w-full overflow-hidden rounded-2xl px-3 py-2.5 text-left transition-colors duration-500 md:px-4 md:py-3 ${i === step ? 'bg-white shadow-[0_1px_2px_rgba(16,18,22,.06)]' : 'hover:bg-white/70'}`}>
                <span className="flex items-center gap-3">
                  <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] transition-all duration-500 ${i === step ? 'lp-metal' : 'bg-[#eef0f2]'}`}><st.icon size={15} aria-hidden /></span>
                  <span className={`text-[16px] font-semibold transition-colors duration-500 ${i === step ? 'text-[#15171b]' : 'text-[#8b9099]'}`}>{st.t}</span>
                </span>
                <AnimatePresence initial={false}>
                  {i === step && (
                    <motion.span initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.45, ease: EASE }}
                      className="block overflow-hidden pl-11 pt-1.5 text-[14px] leading-snug text-[#5d626b]">{st.d}</motion.span>
                  )}
                </AnimatePresence>
                {i === step && auto && (
                  <span aria-hidden key={step} className="absolute inset-x-4 bottom-1 h-[2px] origin-left rounded-full bg-[#15171b]/70"
                    style={{ animation: `lp-progress ${AUTO_MS}ms linear forwards`, animationPlayState: inView ? 'running' : 'paused' }} />
                )}
              </button>
            ))}
          </div>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button className="lp-btn !min-h-10 !px-5 !text-[14px]" onClick={openView}>Open this view <ArrowUpRight size={15} aria-hidden /></button>
            <span className="text-[12px] text-[#8b9099]">{auto ? 'Changes every few seconds' : 'Pick a view'}</span>
          </div>
        </Reveal>
        <div className="relative hidden md:block">
          <div className="lp-glass absolute bottom-0 right-0 w-[290px] rounded-2xl p-4">
            <p className="text-[12px] font-semibold text-[#8b9099]">How you interact</p>
            <ul className="mt-2 space-y-1.5 text-[13px] text-[#3c4047]">
              <li className="flex items-center gap-2"><Move3d size={14} aria-hidden /> Drag to turn, scroll to zoom</li>
              <li className="flex items-center gap-2"><MousePointerClick size={14} aria-hidden /> Click any part for details</li>
              <li className="flex items-center gap-2"><Hand size={14} aria-hidden /> In VR: grab it with your hands</li>
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}

function Feature({ n, src, icon: I, t, d, cta, onClick, delay }: { n: string; src: string; icon: typeof Layers; t: string; d: string; cta: string; onClick: () => void; delay: number }) {
  return (
    <Reveal delay={delay}>
      <article className="lp-card group flex h-full flex-col overflow-hidden transition-transform duration-500 ease-[cubic-bezier(.22,1,.36,1)] hover:-translate-y-1">
        <button onClick={onClick} aria-label={`${t}: ${cta}`} className="relative m-2 block aspect-[4/3] overflow-hidden rounded-[22px] bg-[#f5f5f7]">
          <Settle><img src={img(src)} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover transition-transform duration-[1200ms] ease-[cubic-bezier(.22,1,.36,1)] group-hover:scale-[1.05]" /></Settle>
          <span className="lp-glass absolute left-3 top-3 rounded-full px-2.5 py-1 text-[11px] font-semibold tracking-[0.12em] text-[#5d626b]">{n}</span>
        </button>
        <div className="flex flex-1 flex-col p-6 pt-4">
          <p className="flex items-center gap-2 text-[20px] font-semibold tracking-[-0.01em]"><I size={18} className="text-[#5d626b]" aria-hidden /> {t}</p>
          <p className="mt-2 text-[15px] leading-relaxed text-[#5d626b]">{d}</p>
          <div className="mt-auto pt-6"><More onClick={onClick}>{cta}</More></div>
        </div>
      </article>
    </Reveal>
  );
}

/** A picture that eases down from a slight zoom the first time it comes into view. */
function Settle({ children }: { children: ReactNode }) {
  const root = useContext(Root);
  return (
    <motion.div className="h-full w-full" initial={{ scale: 1.12, opacity: 0 }} whileInView={{ scale: 1, opacity: 1 }}
      viewport={{ root: root ?? undefined, once: true, amount: 0.3 }} transition={{ duration: 1.3, ease: EASE }}>{children}</motion.div>
  );
}

/** All 14 procedures, filterable; each card starts a guided practice run in the simulator. */
function Library({ onPractise, onCase }: { onPractise: (id: TreatmentId, surprise?: boolean) => void; onCase: () => void }) {
  const [g, setG] = useState('all');
  const list = GROUPS.find((x) => x.id === g)!.ids;
  return (
    <section id="procedures" className="bg-[#f4f5f7] px-5 py-24 md:px-8 md:py-32">
      <div className="mx-auto max-w-[1240px]">
        <div className="grid gap-6 md:grid-cols-[1.1fr_1fr] md:items-end">
          <Reveal><p className="lp-eyebrow mb-4">Procedure library</p><H2><Count to={ALL.length} /> <Words text="procedures." /><br /><Words silver text="One beating heart." delay={0.15} /></H2></Reveal>
          <Reveal delay={0.08}><Lead>From a coronary stent to open-heart valve surgery. Each runs step by step with real instruments and live vital signs. Complication drills add an emergency that strikes even when you do everything right.</Lead></Reveal>
        </div>
        <Reveal delay={0.1} className="mt-10 flex flex-wrap items-center gap-3">
          <div role="tablist" aria-label="Procedure groups" className="flex flex-wrap gap-2">
            {GROUPS.map((x) => (
              <button key={x.id} role="tab" aria-selected={g === x.id} onClick={() => setG(x.id)}
                className={`relative h-10 rounded-full px-4 text-[14px] font-medium transition-colors duration-300 ${g === x.id ? 'text-white' : 'bg-white text-[#3c4047] hover:bg-[#eceef1]'}`}>
                {g === x.id && <motion.span layoutId="lp-tab" className="absolute inset-0 rounded-full bg-[#15171b]" transition={{ duration: 0.4, ease: EASE }} />}
                <span className="relative">{x.t} <span className={g === x.id ? 'text-white/60' : 'text-[#8b9099]'}>{x.ids.length}</span></span>
              </button>
            ))}
          </div>
          <div className="flex-1" />
          <More onClick={onCase}>Or start a patient case</More>
        </Reveal>
        <motion.div layout className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3" initial="hide" whileInView="show" viewport={{ root: useContext(Root) ?? undefined, once: true, amount: 0.1 }}
          transition={{ staggerChildren: 0.05 }}>
          <AnimatePresence mode="popLayout" initial={false}>
            {list.map((id) => {
              const p = PROCEDURES[id]; const drill = g === 'drills' ? SURPRISE_FOR[id] : undefined;
              const tools = new Set(p.steps.map((s) => s.tool).filter(Boolean)).size;
              return (
                <motion.button layout key={(drill ? 'd-' : '') + id} onClick={() => onPractise(id, !!drill)} variants={{ hide: { opacity: 0, y: 24 }, show: { opacity: 1, y: 0 } }} exit={{ opacity: 0, scale: 0.97 }}
                  transition={{ duration: 0.6, ease: EASE }} aria-label={drill ? `Drill: ${p.name}, ${drill.name.toLowerCase()}` : `Practise ${p.name}`}
                  className="lp-card group flex flex-col p-6 text-left transition-shadow duration-500 hover:shadow-[0_1px_2px_rgba(16,18,22,.05),0_30px_60px_-30px_rgba(16,18,22,.3)]">
                  <span className="flex items-center justify-between gap-3">
                    {drill
                      ? <span className="inline-flex items-center gap-1.5 rounded-full bg-[#fff1f0] px-2.5 py-1 text-[11px] font-semibold text-[#c4161c]"><span className="h-1.5 w-1.5 rounded-full bg-[#ff3b30]" aria-hidden />Emergency drill</span>
                      : <span className="rounded-full bg-[#f1f2f4] px-2.5 py-1 text-[11px] font-semibold text-[#5d626b]">{CONDITIONS[TREATMENT_FOR[id]].name}</span>}
                    <span className="lp-metal flex h-8 w-8 items-center justify-center rounded-full opacity-0 transition-all duration-500 group-hover:opacity-100"><ArrowUpRight size={15} aria-hidden /></span>
                  </span>
                  <span className="mt-4 text-[19px] font-semibold tracking-[-0.01em]">{p.name}</span>
                  <span className="mt-1.5 line-clamp-2 text-[14px] leading-snug text-[#5d626b]">{drill ? `${drill.name}. Recognise it from the monitor, then rescue the patient.` : p.summary}</span>
                  <span className="mt-5 flex items-center gap-4 border-t border-[#eef0f2] pt-4 text-[12px] font-medium text-[#8b9099]">
                    <span>{p.steps.length} steps</span><span>{tools} instruments</span><span className="ml-auto text-[#15171b]">{drill ? 'Start drill' : 'Practise'}</span>
                  </span>
                </motion.button>
              );
            })}
          </AnimatePresence>
        </motion.div>
      </div>
    </section>
  );
}

function HowStep({ n, t, d, cta, onClick, delay }: { n: number; t: string; d: string; cta: string; onClick: () => void; delay: number }) {
  return (
    <Reveal delay={delay} className="relative text-center">
      <span className="lp-metal mx-auto flex h-[68px] w-[68px] items-center justify-center rounded-full text-[22px] font-semibold">{n}</span>
      <h3 className="mx-auto mt-6 max-w-[300px] text-[21px] font-semibold leading-tight tracking-[-0.01em]">{t}</h3>
      <p className="mx-auto mt-2 max-w-[320px] text-[15px] leading-relaxed text-[#5d626b]">{d}</p>
      <div className="mt-5"><More onClick={onClick}>{cta}</More></div>
    </Reveal>
  );
}

function MiniCard({ icon: I, t, d, cta, onClick }: { icon: typeof Layers; t: string; d: string; cta: string; onClick: () => void }) {
  return (
    <Reveal className="lp-card flex items-center gap-5 p-6">
      <span className="lp-metal flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl"><I size={20} aria-hidden /></span>
      <div className="min-w-0 flex-1"><p className="text-[17px] font-semibold">{t}</p><p className="text-[14px] text-[#5d626b]">{d}</p></div>
      <button className="lp-btn-ghost !min-h-10 !px-4 !text-[13px]" onClick={onClick}>{cta}</button>
    </Reveal>
  );
}

function Num({ n, t, children }: { n: number; t: string; children?: ReactNode }) {
  return (
    <li className="flex gap-4">
      <span className="lp-metal flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold">{n}</span>
      <div className="min-w-0 flex-1 pt-0.5"><p className="text-[16px] font-medium">{t}</p>{children}</div>
    </li>
  );
}

/** The closing picture of the heart, drifting slightly slower than the page. */
function ClosingHeart() {
  const root = useContext(Root); const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ container: root ?? undefined, target: ref, offset: ['start end', 'end start'] });
  const y = useTransform(scrollYProgress, [0, 1], [50, -50]);
  const scale = useTransform(scrollYProgress, [0, 0.5], [0.9, 1]);
  return (
    <div ref={ref} className="mx-auto aspect-square w-[240px] md:w-[320px]">
      <motion.img src={img('heart')} alt="The CARDIOVERSE heart" loading="lazy" decoding="async" style={{ y, scale }} className="h-full w-full object-contain" />
    </div>
  );
}

function Marquee({ items }: { items: string[] }) {
  const row = [...items, ...items];
  return (
    <div className="group relative mt-16 overflow-hidden [mask-image:linear-gradient(90deg,transparent,#000_12%,#000_88%,transparent)]" aria-hidden>
      <div className="flex w-max animate-[marquee_60s_linear_infinite] gap-3 group-hover:[animation-play-state:paused]">
        {row.map((n, i) => <span key={i} className="whitespace-nowrap rounded-full border border-[#e4e6ea] bg-[#f7f8f9] px-5 py-2.5 text-[14px] font-medium text-[#3c4047]">{n}</span>)}
      </div>
    </div>
  );
}

function CopyLink() {
  const url = `${location.origin}${location.pathname}`;
  const [done, setDone] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); } catch {
      const r = document.createRange(); const el = document.getElementById('vr-url'); if (el) { r.selectNodeContents(el); const s = getSelection(); s?.removeAllRanges(); s?.addRange(r); }
    }
    setDone(true); window.setTimeout(() => setDone(false), 1800);
  };
  return (
    <div className="mt-2 flex items-center gap-2 rounded-2xl border border-[#e4e6ea] bg-[#f7f8f9] p-1.5 pl-4">
      <code id="vr-url" className="min-w-0 flex-1 truncate text-[13px] text-[#3c4047]">{url.replace(/^https?:\/\//, '')}</code>
      <button onClick={copy} className="lp-btn !min-h-9 !px-3.5 !text-[13px]" aria-live="polite">
        <AnimatePresence mode="wait" initial={false}>
          <motion.span key={done ? 'y' : 'n'} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.18 }} className="inline-flex items-center gap-1.5">
            {done ? <><Check size={14} aria-hidden /> Copied</> : <><Copy size={14} aria-hidden /> Copy</>}
          </motion.span>
        </AnimatePresence>
      </button>
    </div>
  );
}

function Toast() {
  const toast = useApp((s) => s.toast);
  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => { if (useApp.getState().toast?.id === toast.id) useApp.setState({ toast: null }); }, 7000);
    return () => window.clearTimeout(id);
  }, [toast]);
  return (
    <AnimatePresence>
      {toast && (
        <motion.div key={toast.id} role="status" initial={{ opacity: 0, y: 24, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 16 }} transition={{ duration: 0.4, ease: EASE }}
          className="lp-glass fixed bottom-6 left-1/2 z-30 flex w-[min(520px,calc(100vw-32px))] -translate-x-1/2 items-start gap-3 rounded-[20px] p-4 pl-5">
          <Glasses size={20} className="mt-0.5 shrink-0" aria-hidden />
          <div className="flex-1"><p className="text-[15px] font-semibold">{toast.t}</p><p className="mt-0.5 text-[14px] leading-snug text-[#5d626b]">{toast.b}</p></div>
          <button className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[#5d626b] hover:bg-[#eef0f2]" aria-label="Close" onClick={() => useApp.setState({ toast: null })}><X size={15} /></button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
