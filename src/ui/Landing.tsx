import { createContext, useContext, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { AnimatePresence, animate, motion, useInView, useIsPresent, useMotionValueEvent, useReducedMotion, useScroll, useTransform, type MotionValue } from 'framer-motion';
import {
  Activity, ArrowRight, ArrowUpRight, BookOpenCheck, Box, Check, Copy, Glasses, Hand, HeartPulse, Keyboard, Layers, LineChart,
  MousePointerClick, Move3d, Scissors, Search, X, Zap,
} from 'lucide-react';
import { useApp, type ViewKey } from '../app/store';
import { bus } from '../app/bus';
import { world } from '../app/world';
import { useVRSupport } from '../vr/useVRSupport';
import { canonicalUrl } from './canonical';
import { OPEN_SURGERY, PROCEDURES, TOOLS, TRAY } from '../procedures/defs';
import { CASES, CONDITIONS, TREATMENT_FOR, type ConditionId, type TreatmentId } from '../engine/conditions';
import { SURPRISE_FOR } from '../procedures/surprises';
import { engine } from '../engine/engine';
import { EcgStrip } from './EcgStrip';
import { QUESTIONS } from '../data/quiz';
import { listAttempts } from '../app/attempts';
import { readProgress, summarise, writeProgress, type ProgressSummary } from '../app/storage';

/* ================================================================== shared */

const EASE = [0.22, 1, 0.36, 1] as const;
const img = (n: string) => `${import.meta.env.BASE_URL}landing/${n}.webp`;
const Root = createContext<RefObject<HTMLDivElement | null> | null>(null);
const LIFT_MS = 1600; // the Director takes 1.5 s to move the heart
const CLEAN: Record<ViewKey, boolean> = { xray: false, slice: false, elec: false, flow: true, labels: false, cut: false, explode: false };
/** Where the heart stands and what it shows in each part of the page: in the middle for the first two screens, then
 *  beside each section, showing the part that section is about. (The preview section sets its own views.) */
export const SECTION_HEART: Record<string, { side: 'center' | 'left' | 'right'; r: number; view: Partial<Record<ViewKey, boolean>> }> = {
  top: { side: 'center', r: 1.95, view: {} },
  about: { side: 'center', r: 1.55, view: {} },
  experience: { side: 'right', r: 1.75, view: { labels: true } },            // anatomy: every part named
  procedures: { side: 'left', r: 1.75, view: { xray: true } },              // the arteries and valves the procedures work on
  instruments: { side: 'right', r: 1.75, view: { cut: true } },             // opened up, where the instruments go
  how: { side: 'left', r: 1.75, view: { elec: true } },                     // the heart working: its electrical system
  launch: { side: 'center', r: 1.7, view: {} },
};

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
  const enter = (keep = false) => {
    if (!keep) useApp.setState({ view: { ...CLEAN } });
    if (s().cond !== 'normal' && s().mode === 'explore') s().setCond('normal'); // a rhythm preview from the landing page ends here
    s().go('sim');
  };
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

/** A sentence whose words light up one after another as it scrolls through the view (tied to the scroll, both ways). *word* is bold. */
function Scrub({ text, className = '' }: { text: string; className?: string }) {
  const root = useContext(Root); const ref = useRef<HTMLParagraphElement>(null); const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ container: root ?? undefined, target: ref, offset: ['start 0.85', 'end 0.45'] });
  const words = text.split(' ');
  return (
    <p ref={ref} className={`lp-statement ${className}`}>
      {words.map((w, i) => <ScrubWord key={i} p={scrollYProgress} i={i} n={words.length} w={w} still={!!reduce} />)}
    </p>
  );
}
function ScrubWord({ p, i, n, w, still }: { p: MotionValue<number>; i: number; n: number; w: string; still: boolean }) {
  const o = useTransform(p, [i / n, (i + 1) / n], [0.16, 1]);
  const y = useTransform(p, [i / n, (i + 1) / n], [6, 0]);
  const bold = w.startsWith('*'); const word = w.replace(/\*/g, '');
  return <><motion.span className={`inline-block ${bold ? 'font-[650] text-[#111111]' : ''}`} style={still ? undefined : { opacity: o, y }}>{word}</motion.span>{' '}</>;
}

/** A number that is correct on the first paint (no count-up from 0). */
function Count({ to }: { to: number }) { return <span>{to}</span>; }

const H2 = ({ children, className = '' }: { children: ReactNode; className?: string }) =>
  <h2 className={`lp-display text-[40px] font-semibold leading-[1.02] md:text-[64px] ${className}`}>{children}</h2>;
const Lead = ({ children, className = '' }: { children: ReactNode; className?: string }) =>
  <p className={`text-[18px] leading-[1.55] text-[#5d626b] md:text-[20px] ${className}`}>{children}</p>;
function More({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button onClick={onClick} className="group inline-flex items-center gap-1.5 text-[15px] font-semibold text-[#111111]">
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
    <header className="lp fixed inset-x-0 top-0 z-30 h-14 bg-white/[0.94]">
      <nav className="relative mx-auto flex h-14 max-w-[1240px] items-center gap-2 px-5 md:px-8" aria-label="Main">
        <button onClick={() => jumpTo('top')} aria-label="CARDIOVERSE home" className="mr-4 flex items-center gap-2.5">
          <span className="lp-metal flex h-8 w-8 items-center justify-center rounded-[10px]"><HeartPulse size={16} className="text-[#111111]" aria-hidden /></span>
          <span className="text-[15px] font-semibold tracking-[0.08em]">CARDIOVERSE</span>
        </button>
        <div className="absolute left-1/2 hidden -translate-x-1/2 items-center lg:flex">
          {NAV.map(([id, l]) => (
            <button key={id} onClick={() => jumpTo(id)} aria-current={section === id ? 'true' : undefined}
              className={`relative h-14 px-3.5 text-[14px] transition-colors duration-300 ${section === id ? 'font-semibold text-[#111111]' : 'text-[#5d626b] hover:text-[#111111]'}`}>
              {l}
              {section === id && <motion.span layoutId="lp-nav" className="absolute inset-x-3.5 bottom-3 h-px bg-[#111111]" transition={{ duration: 0.4, ease: EASE }} />}
            </button>
          ))}
          <button onClick={go.newCase} className="h-14 px-3.5 text-[14px] text-[#5d626b] transition-colors duration-300 hover:text-[#111111]">Training</button>
        </div>
        <div className="flex-1" />
        <div className="flex items-center gap-2.5">
          <button onClick={vr.enter} title={vr.reason} className="hidden h-9 items-center gap-1.5 rounded-full bg-[#f1f2f4] px-3.5 text-[13px] font-semibold leading-none text-[#111111] transition-colors duration-300 hover:bg-[#e6e8eb] sm:inline-flex">
            <Glasses size={15} aria-hidden /> Enter VR
          </button>
          <button onClick={go.simulator} className="lp-btn !h-9 !min-h-9 !px-4 !text-[13px] leading-none">Enter the Simulation</button>
        </div>
      </nav>
    </header>
  );
}

/* ================================================================== page */

const STEPS: { key: string; t: string; d: string; view: Partial<Record<ViewKey, boolean>>; icon: typeof Layers }[] = [
  { key: 'anatomy', t: 'Anatomy', icon: Layers, view: { labels: true }, d: 'Every chamber, valve and great vessel, labeled on the real Z-Anatomy heart. Click any part in the simulator to read what it is and how it works.' },
  { key: 'flow', t: 'Blood flow', icon: Activity, view: { xray: true, flow: true }, d: 'See through the wall: oxygen-rich blood in red on the left side, oxygen-poor blood in blue on the right, moving with every beat.' },
  { key: 'structure', t: 'Structure', icon: Box, view: { explode: true, labels: true }, d: 'Pull the heart apart into its chambers and great vessels, each one labeled, then let it click back together.' },
  { key: 'electrical', t: 'Electrical system', icon: Zap, view: { elec: true }, d: 'Follow the electrical wave from the SA node, through the AV node, down to the ventricles, in step with the ECG.' },
];

const ALL = Object.keys(PROCEDURES) as TreatmentId[];
const GROUPS: { id: string; t: string; ids: TreatmentId[] }[] = [
  { id: 'all', t: 'All', ids: ALL },
  { id: 'catheter', t: 'Catheter', ids: ALL.filter((id) => PROCEDURES[id].kind === 'catheter') },
  { id: 'open', t: 'Open-heart surgery', ids: ALL.filter((id) => OPEN_SURGERY.has(id)) },
  { id: 'emergency', t: 'Rhythm and emergency', ids: ['cardioversion', 'defib', 'drain'] },
];

let deepLinked = false;

/** The landing page: the live 3D heart, then the experience, a live preview, the procedure library and how to start. */
export function Landing() {
  const ref = useRef<HTMLDivElement>(null);
  const hero = useRef<HTMLElement>(null);
  const preview = useRef<HTMLElement>(null);
  const present = useIsPresent();
  const go = launch();
  const vr = useVRSupport();
  const reduce = useReducedMotion();
  const hr = useApp((s) => s.hr); const still = useApp((s) => s.landingStill);
  const seen = useRef({ hero: true, preview: false });

  // deep links: #practice/<procedure> and #drill/<procedure> open that procedure (on load, and when the hash changes)
  useEffect(() => {
    const open = (first: boolean) => {
      const m = /^#(practice|practise|drill)\/([A-Za-z0-9]+)$/.exec(location.hash);
      if (!m || !(m[2] in PROCEDURES)) return;
      if (first && deepLinked) return; deepLinked = true;
      const id = m[2] as TreatmentId; const drill = m[1] === 'drill' && !!SURPRISE_FOR[id];
      window.setTimeout(() => go.practise(id, drill), 400);
    };
    open(true); deepLinked = true;
    const onHash = () => open(false);
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // lift the real heart out of the body as the page opens
  useEffect(() => {
    pv.step = 0; pv.visible = false;
    useApp.setState({ view: { ...CLEAN }, landingCovered: false, landingSection: 'top' });
    world.landingR = 1.95;
    ref.current?.focus({ preventScroll: true });
    // the heart rises the last part of the way out of the body as soon as it is ready (not from the moment the page
    // mounted: on a fast machine that made it appear small and late)
    let a: ReturnType<typeof animate> | null = null;
    const lift = () => { a = animate(reduce ? 1 : 0.55, 1, { duration: reduce ? 0 : 0.9, ease: [0.2, 0.7, 0.2, 1], onUpdate: (v) => { world.landing = v; } }); };
    world.landing = world.landingS = reduce ? 1 : 0.55; // no smoothing lag at the start
    let unsub: (() => void) | null = null;
    if (useApp.getState().heartLoad.state === 'ready') lift();
    else unsub = useApp.subscribe((st) => { if (st.heartLoad.state === 'ready' && !a) { unsub?.(); unsub = null; lift(); } });
    return () => { a?.stop(); unsub?.(); world.landing = 0; };
  }, [reduce]);

  // which 3D sections are on screen: the canvas draws only then, and the preview sets its view
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const apply = () => {
      const { preview: p } = seen.current;
      useApp.setState({ landingCovered: false });   // the heart stays behind the page all the way down
      // the preview counts only while it is the section in the middle of the screen (its edge may still show)
      const sec = useApp.getState().landingSection, inPreview = p && sec === 'simulation';
      world.landingR = inPreview ? 1.2 : (SECTION_HEART[sec]?.r ?? 1.95);
      pv.visible = inPreview;
      if (useApp.getState().screen !== 'start') return;
      useApp.setState({ view: inPreview ? { ...CLEAN, ...STEPS[pv.step].view } : { ...CLEAN, ...(SECTION_HEART[sec]?.view ?? {}) } });
    };
    const io = new IntersectionObserver((es) => {
      for (const e of es) { if (e.target === hero.current) seen.current.hero = e.isIntersecting; if (e.target === preview.current) seen.current.preview = e.isIntersecting; }
      apply();
    }, { root: el, threshold: 0 });
    if (hero.current) io.observe(hero.current); if (preview.current) io.observe(preview.current);
    const sec = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) useApp.setState({ landingSection: e.target.id }); }, { root: el, rootMargin: '-45% 0px -50% 0px' });
    ['top', 'about', 'instruments', 'launch', ...NAV.map(([id]) => id)].forEach((id) => { const s = el.querySelector(`#${id}`); if (s) sec.observe(s); });
    return () => { io.disconnect(); sec.disconnect(); };
  }, []);

  const section = useApp((s) => s.landingSection);
  useEffect(() => {
    if (useApp.getState().screen !== 'start') return;
    if (section === 'simulation') { pv.visible = true; world.landingR = 1.2; useApp.setState({ view: { ...CLEAN, ...STEPS[pv.step].view } }); return; }
    pv.visible = false;
    const h = SECTION_HEART[section]; if (!h) return;
    world.landingR = h.r;
    useApp.setState({ view: { ...CLEAN, ...h.view } });
  }, [section]);
  const { scrollYProgress: hp } = useScroll({ container: ref, target: hero, offset: ['start start', 'end start'] });
  const heroY = useTransform(hp, [0, 1], [0, -160]);
  const heroO = useTransform(hp, [0, 0.6], [1, 0]);
  const { scrollY: pageY } = useScroll({ container: ref });
  useMotionValueEvent(pageY, 'change', (v) => { world.landingSpin = v / Math.max(1, ref.current?.clientHeight ?? 900); });   // scrolling turns the heart: half a turn per screen
  useEffect(() => {
    const el = ref.current; if (!el) return;
    world.landingScroll = 0;
    return () => { world.landingSpin = 0; world.landingScroll = 0; };
  }, []);

  return (
    <motion.div id="landing" ref={ref} tabIndex={-1} aria-label="CARDIOVERSE: Immersive VR heart surgery simulator"
      className={`lp absolute inset-0 z-10 overflow-y-auto overflow-x-hidden outline-none ${present ? '' : 'pointer-events-none'}`}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.55, ease: [0, 0, 0.5, 1] }}>
      <Root.Provider value={ref}>

        {/* ---------------------------------------------------- hero, over the live heart */}
        <section id="top" ref={hero} className="relative flex min-h-[100svh] flex-col pt-14" aria-label="Introduction">
          {/* the 3D heart fades in from white as it lifts out */}
          <motion.div aria-hidden className="pointer-events-none absolute inset-0 bg-white" initial={{ opacity: 1 }} animate={{ opacity: 0 }} transition={{ duration: reduce ? 0 : 0.5, ease: [0.4, 0, 0.2, 1] }} />
          <HeroStill />
          {/* a soft glow behind the heart (screen blend: it only lightens, so the heart's own colors stay true) */}
          <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(34%_40%_at_50%_72%,rgba(255,255,255,0)_0%,rgba(255,255,255,0)_62%,rgba(255,255,255,0.6)_100%)]" />
          <motion.div style={{ y: heroY, opacity: heroO, willChange: 'transform, opacity' }} className="relative mx-auto flex w-full max-w-[1240px] flex-col items-center px-5 pt-[5vh] text-center md:px-8">
            {/* leaving for the simulator: the words lift away while the heart glides to the middle */}
            <motion.div className="flex flex-col items-center" exit={reduce ? { opacity: 0 } : { y: -40, opacity: 0, filter: 'blur(6px)', transition: { duration: 0.45, ease: [0.4, 0, 1, 1] } }}>
              <motion.p initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease: EASE }} className="mb-6 flex items-center gap-2.5 text-[13px] text-[#5d626b]">
                <span className="flex -space-x-2" aria-hidden>
                  {['explode', 'surgery', 'vr', 'toolcard'].map((n) => <img key={n} src={img(n)} alt="" width={24} height={24} className="h-6 w-6 rounded-full object-cover ring-2 ring-white" />)}
                </span>
                Built on <span className="font-semibold text-[#111111]">real anatomy</span> models
              </motion.p>
              <h1 className="lp-hero max-w-[980px]" style={{ fontSize: 'clamp(44px, min(6.6vw, 9.4vh), 104px)' }}>
                <Words now text="Step inside the" delay={0.1} /><br /><Words now text="human heart." delay={0.3} />
              </h1>
              <motion.p initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 1, delay: 0.18, ease: EASE }}
                className="mt-5 max-w-[440px] text-[17px] leading-[1.5] text-[#3c4047] md:text-[19px]">
                Heart surgery training on a beating 3D heart, in your browser and in VR.
              </motion.p>
              <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 1, delay: 0.28, ease: EASE }} className="mt-7 flex flex-wrap items-center justify-center gap-3">
                <button className="lp-btn group" onClick={go.simulator}>Enter the Simulation <ArrowRight size={16} aria-hidden className="transition-transform duration-300 group-hover:translate-x-0.5" /></button>
                <button className="lp-btn-ghost" onClick={() => jumpTo('experience')}>Explore the Experience</button>
              </motion.div>
              <p className="mt-3 text-[12px] text-[#6b7079]">An educational simulation, not clinically validated and not medical advice.</p>
              {still && (
                <p className="mt-2 max-w-[460px] text-[13px] text-[#3c4047]" role="status">
                  Showing a still picture: this device draws the live heart slowly.{' '}
                  <button className="font-semibold text-[#111111] underline underline-offset-4" onClick={() => useApp.setState({ landingStill: false })}>Show the live heart</button>
                </p>
              )}
            </motion.div>
          </motion.div>
          <div className="flex-1" />
          {/* lead II, live from the same simulated heart, along the bottom of the page under the heart */}
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 1, delay: 0.55, ease: EASE }}
            exit={reduce ? { opacity: 0 } : { y: 28, opacity: 0, transition: { duration: 0.4, ease: [0.4, 0, 1, 1] } }} className="relative w-full pb-3">
            <div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 md:px-8">
              <p className="text-[12.5px] text-[#5f636b]"><span className="font-semibold text-[#ce1126]">Lead II</span>, live from the simulated heart. {ALL.length} procedures, {TRAY.length} instruments, {Object.keys(CASES).length} patient cases.</p>
              <LiveBadge hr={hr} />
            </div>
            <EcgStrip className="mt-1 !h-[72px]" />
          </motion.div>
        </section>

        <div className="relative">
          {/* ---------------------------------------------------- statement */}
          <section id="about" className="relative min-h-[100svh] px-5 pb-6 pt-24 md:px-8 md:pt-28">
            <Scrub className="mx-auto max-w-[1000px] text-center" text="Meet CARDIOVERSE, a training ground built for the *heart*. Turn it, *slice* it, step *inside* it, then treat it with the *instruments* a cardiac team uses, on a *live* *patient* whose vital signs answer every move." />
          </section>
          {/* ---------------------------------------------------- experience */}
          <section id="experience" className="relative px-5 py-20 md:px-8 md:py-24">
            <div className="mx-auto max-w-[1240px]">
              <Reveal className="max-w-[640px] md:w-[58%]">
                <H2><Words text="More than observation." /></H2>
                <Lead className="mt-5 max-w-[560px]">Textbooks show the heart from one side. Here it beats beside you, every part named.</Lead>
              </Reveal>
              <div className="mt-14 grid gap-4 md:w-[58%] md:grid-cols-6" data-testid="bento">
                <Feature className="md:col-span-4 md:row-span-2" wide n="01" src="explode" icon={Layers} t="Explore Anatomy" d="Examine the heart's chambers, valves, arteries and veins on a real anatomical model. Click any part to learn what it does." cta="Explore the anatomy" onClick={go.anatomy} delay={0} />
                <Feature className="md:col-span-2" n="02" src="surgery" icon={Scissors} t="Surgical Interaction" d="Pick up virtual instruments and follow procedural steps on a live patient: catheters, valves, clips, stitches and shocks." cta="Try a guided procedure" onClick={() => go.practise('tavr')} delay={0.07} />
                <Feature className="md:col-span-2" n="03" src="vr" icon={Glasses} t="Immersive VR" d="Stand beside the heart in a spatial operating room built for the Meta Quest 3, with your hands or controllers." cta="Enter VR" onClick={vr.enter} delay={0.14} />
                <BentoQuiz className="md:col-span-3" />
                <BentoProgress className="md:col-span-3" />
              </div>
            </div>
          </section>

          {/* ---------------------------------------------------- live preview, over the live heart */}
          <Preview sref={preview} openView={go.keepView} />

          {/* ---------------------------------------------------- procedure library */}
          <Library onPractise={go.practise} onCase={go.newCase} />

          {/* ---------------------------------------------------- instruments */}
          <section id="instruments" className="relative overflow-hidden py-20 md:py-24">
            <div className="mx-auto grid max-w-[1240px] items-center gap-10 px-5 md:px-8 md:pr-[42%]">
              <Reveal>
                <p className="lp-eyebrow mb-4">Instruments</p>
                <h3 className="lp-display text-[34px] font-semibold leading-[1.05] md:text-[46px]">{TRAY.length} instruments. Each one explained.</h3>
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
          <section id="how" className="relative px-5 py-24 md:px-8 md:py-32">
            <div className="mx-auto max-w-[1240px] md:pl-[40%]">
              <Reveal className="max-w-[760px]"><p className="lp-eyebrow mb-4">How it works</p><H2><Words text="Three steps to the operating table." /></H2></Reveal>
              <div className="relative mt-16 grid gap-10 md:gap-8">
                
                <HowStep n={1} t="Enter the CARDIOVERSE experience" d="Open it in Chrome or Edge on a laptop, or in the Meta Quest Browser. Nothing to install, no account." cta="Enter the Simulation" onClick={go.simulator} delay={0} />
                <HowStep n={2} t="Explore the heart in 3D or VR" d="Lift the heart out of the body, see through it, slice it, ride the blood through the chambers, or stand beside it in VR." cta="Take the blood tour" onClick={go.tour} delay={0.07} />
                <HowStep n={3} t="Interact with anatomy and instruments" d="Click any structure to learn it, then take a patient case: diagnose, choose a treatment and carry it out." cta="Start a patient case" onClick={go.newCase} delay={0.14} />
              </div>
              <div className="mt-16 grid gap-5">
                <Reveal className="lp-card p-7 md:p-9">
                  <p className="flex items-center gap-2 text-[13px] font-semibold text-[#6b7079]"><Glasses size={16} aria-hidden /> In the headset</p>
                  <ol className="mt-5 space-y-5">
                    <Num n={1} t="Open the Meta Quest Browser." />
                    <Num n={2} t="Go to this address:"><CopyLink /></Num>
                    <Num n={3} t="Press Enter VR at the top of the page." />
                  </ol>
                  <p className="mt-6 text-[12px] leading-snug text-[#6b7079]">Tested in Meta's WebXR emulator; checks on a real Quest are still to be done.</p>
                </Reveal>
                <Reveal delay={0.08} className="lp-card p-7 md:p-9">
                  <p className="flex items-center gap-2 text-[13px] font-semibold text-[#6b7079]"><Keyboard size={16} aria-hidden /> On a laptop</p>
                  <dl className="mt-5 grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-3 text-[15px]">
                    {([['X', 'X-ray'], ['C', 'Slice'], ['U', 'Exploded view'], ['E', 'Electrical system'], ['1–4', 'Go inside a chamber'], ['N', 'New patient case']] as const).map(([k, l]) => (
                      <div key={k} className="contents"><dt><span className="lp-metal inline-flex h-6 min-w-6 items-center justify-center rounded-md px-1.5 text-[12px] font-semibold">{k}</span></dt><dd className="text-[#3c4047]">{l}</dd></div>
                    ))}
                  </dl>
                  <button className="mt-6 text-[14px] font-semibold text-[#111111] underline-offset-4 hover:underline" onClick={() => useApp.getState().setSheet('help')}>All shortcuts</button>
                </Reveal>
              </div>
            </div>
          </section>

          {/* ---------------------------------------------------- closing */}
          <section id="launch" className="relative flex min-h-[100svh] flex-col justify-end overflow-hidden px-5 pb-20 pt-10 md:px-8 md:pb-24">
            <div className="relative mx-auto max-w-[860px] text-center">
              <Reveal><H2><Words text="The future of cardiac learning" /> <Words text="is immersive." delay={0.25} /></H2></Reveal>
              <Reveal delay={0.08}><Lead className="mx-auto mt-5 max-w-[560px]">Open the simulator now. It runs in your browser and in the Meta Quest 3.</Lead></Reveal>
              <Reveal delay={0.14} className="mt-9 flex flex-wrap items-center justify-center gap-3">
                <button className="lp-btn !min-h-[52px] !px-8 !text-[16px]" onClick={go.simulator}>Launch CARDIOVERSE <ArrowRight size={17} aria-hidden /></button>
                <button className="lp-btn-ghost !min-h-[52px]" onClick={vr.enter}><Glasses size={17} aria-hidden /> Enter VR</button>
              </Reveal>
              <p className="mt-4 text-[12.5px] text-[#5f636b]">An educational simulation, not clinically validated and not medical advice.</p>
            </div>
          </section>

          <footer className="border-t border-[#e4e6ea] bg-white px-5 py-10 text-[12px] leading-relaxed text-[#6b7079] md:px-8">
            <div className="mx-auto flex max-w-[1240px] flex-col gap-5 md:flex-row md:items-start md:justify-between">
              <div className="max-w-[660px] space-y-2">
                <p className="flex items-center gap-2 text-[13px] font-semibold text-[#111111]"><HeartPulse size={15} aria-hidden /> CARDIOVERSE: VR-Based Surgical Complication Training System – Human Heart</p>
                <p>Educational simulation. Not a clinically validated training system, and not medical advice.</p>
                <p>Body and heart models: Z-Anatomy by Gauthier Kervyn (CC BY-SA 4.0), built on BodyParts3D by DBCLS (CC BY 4.0). The adapted models are shared under CC BY-SA 4.0.</p>
              </div>
              <div className="flex flex-wrap gap-x-5 gap-y-2 text-[13px]">
                <button className="hover:text-[#111111]" onClick={() => useApp.getState().setSheet('help')}>Help</button>
                <button className="hover:text-[#111111]" onClick={() => useApp.getState().setSheet('credits')}>Credits</button>
                <a className="hover:text-[#111111]" href="https://github.com/shriharihpattar-creator/VR_BASED_HEART_SURGERY" target="_blank" rel="noreferrer">Source on GitHub</a>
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
                  <span className={`text-[16px] font-semibold transition-colors duration-500 ${i === step ? 'text-[#111111]' : 'text-[#6b7079]'}`}>{st.t}</span>
                </span>
                <AnimatePresence initial={false}>
                  {i === step && (
                    <motion.span initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.45, ease: EASE }}
                      className="block overflow-hidden pl-11 pt-1.5 text-[14px] leading-snug text-[#5d626b]">{st.d}</motion.span>
                  )}
                </AnimatePresence>
                {i === step && auto && (
                  <span aria-hidden key={step} className="absolute inset-x-4 bottom-1 h-[2px] origin-left rounded-full bg-[#111111]/70"
                    style={{ animation: `lp-progress ${AUTO_MS}ms linear forwards`, animationPlayState: inView ? 'running' : 'paused' }} />
                )}
              </button>
            ))}
          </div>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button className="lp-btn !min-h-10 !px-5 !text-[14px]" onClick={openView}>Open this view <ArrowUpRight size={15} aria-hidden /></button>
            <span className="text-[12px] text-[#6b7079]">{auto ? 'Changes every few seconds' : 'Pick a view'}</span>
          </div>
        </Reveal>
        <div className="relative hidden md:block">
          <div className="lp-glass absolute bottom-0 right-0 w-[290px] rounded-2xl p-4">
            <p className="text-[12px] font-semibold text-[#6b7079]">How you interact</p>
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

function Feature({ n, src, icon: I, t, d, cta, onClick, delay, className = '', wide = false }: { n: string; src: string; icon: typeof Layers; t: string; d: string; cta: string; onClick: () => void; delay: number; className?: string; wide?: boolean }) {
  return (
    <Reveal delay={delay} className={className}>
      <article className="lp-bento group flex h-full flex-col overflow-hidden">
        <button onClick={onClick} aria-label={`${t}: ${cta}`} className={`relative m-2 block overflow-hidden rounded-[18px] bg-[#f5f5f7] ${wide ? 'aspect-[16/10] md:flex-1 md:aspect-auto md:min-h-[300px]' : 'aspect-[16/10]'}`}>
          <Settle><img src={img(src)} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover transition-transform duration-[1200ms] ease-[cubic-bezier(.22,1,.36,1)] group-hover:scale-[1.05]" /></Settle>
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

/** All 14 procedures: search, group tabs, a drills-only switch; each card is a link (#practice/<id> or #drill/<id>). */
function Library({ onPractise, onCase }: { onPractise: (id: TreatmentId, surprise?: boolean) => void; onCase: () => void }) {
  const [g, setG] = useState('all'); const [q, setQ] = useState(''); const [drills, setDrills] = useState(false);
  const ql = q.trim().toLowerCase();
  const match = (id: TreatmentId) => (!drills || !!SURPRISE_FOR[id]) && (!ql || [PROCEDURES[id].name, PROCEDURES[id].summary, CONDITIONS[TREATMENT_FOR[id]].name, SURPRISE_FOR[id]?.name ?? '']
    .join(' ').toLowerCase().includes(ql));
  const list = GROUPS.find((x) => x.id === g)!.ids.filter(match);
  const root = useContext(Root);
  return (
    <section id="procedures" className="relative px-5 py-24 md:px-8 md:py-32">
      <div className="mx-auto max-w-[1240px] md:pl-[40%]">
        <div className="grid gap-6">
          <Reveal><p className="lp-eyebrow mb-4">Procedure library</p><H2><Count to={ALL.length} /> <Words text="procedures." /><br /><Words text="One beating heart." delay={0.15} /></H2></Reveal>
          <Reveal delay={0.08}><Lead>From a coronary stent to open-heart valve surgery. Each runs step by step with real instruments and live vital signs. Complication drills add an emergency that strikes even when you do everything right.</Lead></Reveal>
        </div>
        <div className="mt-10 flex flex-wrap items-center gap-3">
          <label className="relative flex h-11 min-w-[260px] flex-1 items-center sm:max-w-[360px]">
            <Search size={16} aria-hidden className="pointer-events-none absolute left-4 text-[#5f636b]" />
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search procedures, conditions…" aria-label="Search procedures"
              className="h-11 w-full rounded-full border border-[#dfe2e6] bg-white pl-10 pr-4 text-[14px] text-[#111111] placeholder:text-[#6b7079] focus:border-[#111111] focus:outline-none" />
          </label>
          <button role="switch" aria-checked={drills} onClick={() => setDrills(!drills)} className="flex h-11 items-center gap-2.5 whitespace-nowrap rounded-full border border-[#dfe2e6] bg-white px-4 text-[14px] font-medium text-[#3c4047]">
            <span aria-hidden className={`relative h-[18px] w-[30px] rounded-full transition-colors duration-300 ${drills ? 'bg-[#111111]' : 'bg-[#d5d8dd]'}`}>
              <span className={`absolute top-[2px] h-[14px] w-[14px] rounded-full bg-white shadow transition-[left] duration-300 ${drills ? 'left-[14px]' : 'left-[2px]'}`} />
            </span>
            Complication drills only
          </button>
          <div className="flex-1" />
          <span className="whitespace-nowrap"><More onClick={onCase}>Or start a patient case</More></span>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <div role="tablist" aria-label="Procedure groups" className="flex flex-wrap gap-2">
            {GROUPS.map((x) => {
              const n = x.ids.filter(match).length;
              return (
                <button key={x.id} role="tab" aria-selected={g === x.id} onClick={() => setG(x.id)}
                  className={`relative h-10 rounded-full px-4 text-[14px] font-medium transition-colors duration-300 ${g === x.id ? 'text-white' : 'bg-white text-[#3c4047] hover:bg-[#eceef1]'}`}>
                  {g === x.id && <motion.span layoutId="lp-tab" className="absolute inset-0 rounded-full bg-[#111111]" transition={{ duration: 0.4, ease: EASE }} />}
                  <span className="relative">{x.t} <span className={g === x.id ? 'text-white/70' : 'text-[#6b7079]'}>{n}</span></span>
                </button>
              );
            })}
          </div>
        </div>
        <p className="mt-4 text-[13px] text-[#5f636b]" aria-live="polite" data-testid="library-count">Showing {list.length} of {ALL.length} {ALL.length === 1 ? 'procedure' : 'procedures'}{drills ? ' with a complication drill' : ''}{ql ? ` matching “${q.trim()}”` : ''}</p>
        <motion.div layout className="mt-5 grid gap-4 sm:grid-cols-2" initial="hide" whileInView="show" viewport={{ root: root ?? undefined, once: true, amount: 0.1 }}
          transition={{ staggerChildren: 0.05 }}>
          <AnimatePresence mode="popLayout" initial={false}>
            {list.map((id) => {
              const p = PROCEDURES[id]; const drill = drills ? SURPRISE_FOR[id] : undefined;
              const tools = new Set(p.steps.map((s) => s.tool).filter(Boolean)).size;
              const href = `#${drill ? 'drill' : 'practice'}/${id}`;
              return (
                <motion.a layout key={(drill ? 'd-' : '') + id} href={href}
                  onClick={(e) => { e.preventDefault(); try { history.replaceState(null, '', href); } catch { /* ignore */ } onPractise(id, !!drill); }}
                  variants={{ hide: { opacity: 0, y: 24 }, show: { opacity: 1, y: 0 } }} exit={{ opacity: 0, scale: 0.97 }}
                  transition={{ duration: 0.6, ease: EASE }} aria-label={drill ? `Drill: ${p.name}, ${drill.name.toLowerCase()}` : `Practice ${p.name}`}
                  className="lp-bento group flex flex-col p-6 text-left">
                  <span className="flex items-center justify-between gap-3">
                    {drill
                      ? <span className="inline-flex items-center gap-1.5 rounded-full bg-[#fff1f0] px-2.5 py-1 text-[11px] font-semibold text-[#b0141a]"><span className="h-1.5 w-1.5 rounded-full bg-[#d70015]" aria-hidden />Emergency drill</span>
                      : <span className="rounded-full bg-[#f1f2f4] px-2.5 py-1 text-[11px] font-semibold text-[#4a4f57]">{CONDITIONS[TREATMENT_FOR[id]].name}</span>}
                    <span className="lp-metal flex h-8 w-8 items-center justify-center rounded-full opacity-0 transition-all duration-500 group-hover:opacity-100"><ArrowUpRight size={15} aria-hidden /></span>
                  </span>
                  <span className="mt-4 text-[19px] font-semibold tracking-[-0.01em] text-[#111111]">{p.name}</span>
                  <span className="mt-1.5 line-clamp-2 text-[14px] leading-snug text-[#5d626b]">{drill ? `${drill.name}. Recognize it from the monitor, then rescue the patient.` : p.summary}</span>
                  <span className="mt-5 flex items-center gap-4 border-t border-[#eef0f2] pt-4 text-[12px] font-medium text-[#5f636b]">
                    <span>{p.steps.length} {p.steps.length === 1 ? 'step' : 'steps'}</span><span>{tools} {tools === 1 ? 'instrument' : 'instruments'}</span>
                    <span className="ml-auto text-[#111111]">{drill ? 'Start drill' : 'Practice'}</span>
                  </span>
                </motion.a>
              );
            })}
          </AnimatePresence>
        </motion.div>
        {!list.length && (
          <div className="mt-6 rounded-[20px] border border-dashed border-[#d5d8dd] p-8 text-center text-[15px] text-[#3c4047]">
            No procedure matches{ql ? ` “${q.trim()}”` : ''}{drills ? ' with a complication drill' : ''}.
            <button className="ml-2 font-semibold text-[#111111] underline-offset-4 hover:underline" onClick={() => { setQ(''); setDrills(false); setG('all'); }}>Show all</button>
          </div>
        )}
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

const RHYTHMS: [ConditionId, string][] = [['normal', 'Sinus'], ['af', 'AFib'], ['vf', 'VFib'], ['chb', 'Block']];

/** Live heart rate with a pulse on every real beat (QRS from the engine), and rhythm previews on the live heart. */
function LiveBadge({ hr }: { hr: number }) {
  const cond = useApp((s) => s.cond); const reduce = useReducedMotion();
  const icon = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (reduce) return;
    let raf = 0, seen = -1;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      if (world.frames === seen) return; seen = world.frames; // only new simulation frames
      if (engine.out.events.includes('qrs')) icon.current?.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.28)' }, { transform: 'scale(1)' }], { duration: 280, easing: 'cubic-bezier(.2,.8,.2,1)' });
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [reduce]);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <p className="flex items-center gap-2 text-[14px] font-semibold tabular-nums text-[#111111]">
        <span ref={icon} className="inline-flex"><HeartPulse size={17} className="text-[#ce1126]" aria-hidden /></span>
        <span data-testid="live-rate">{hr > 0 ? `${hr} bpm` : 'No organized beat'}, {lc(CONDITIONS[cond].rhythm)}</span>
      </p>
      <div className="flex gap-1 rounded-full bg-[#f1f2f4] p-1" role="group" aria-label="Preview a rhythm on the live heart">
        {RHYTHMS.map(([c, t]) => (
          <button key={c} aria-pressed={cond === c} onClick={() => useApp.getState().setCond(c)}
            className={`h-7 rounded-full px-3 text-[12px] font-semibold transition-colors duration-200 ${cond === c ? (c === 'vf' ? 'bg-[#d70015] text-white' : 'bg-[#111111] text-white') : 'text-[#3c4047] hover:bg-white'}`}>{t}</button>
        ))}
      </div>
    </div>
  );
}
const lc = (x: string) => x.charAt(0).toLowerCase() + x.slice(1);

/**
 * A still, muted picture of the heart until the live one is drawing. It stays (and the canvas stops drawing on this
 * page) when frames come too slowly, with a button to show the live heart anyway.
 */
function HeroStill() {
  const [state, setState] = useState<'wait' | 'live' | 'still'>(() => (world.sim && world.frames > 30 ? 'live' : 'wait'));
  useEffect(() => {
    if (state !== 'wait') return;
    const t0 = performance.now(); let f0 = -1;
    const id = window.setInterval(() => {
      if (!world.sim || useApp.getState().heartLoad.state !== 'ready') { if (performance.now() - t0 > 12000) setState('still'); return; }
      if (f0 < 0) { f0 = world.frames; return; }
      if (world.frames - f0 >= 2) setState('live'); // the live heart is drawing: show it now
    }, 50);
    return () => window.clearInterval(id);
  }, [state]);
  // then, quietly: if the device draws the live heart very slowly, fall back to the still picture
  useEffect(() => {
    if (state !== 'live' || useApp.getState().landingStill) return;
    const f0 = world.frames, t0 = performance.now();
    const t = window.setTimeout(() => {
      const fps = ((world.frames - f0) * 1000) / (performance.now() - t0);
      if (useApp.getState().screen === 'start' && fps < 12) { setState('still'); useApp.setState({ landingStill: true }); }
    }, 2500);
    return () => window.clearTimeout(t);
  }, [state]);
  const stillFlag = useApp((s) => s.landingStill);
  const load = useApp((s) => s.heartLoad);
  const [slow, setSlow] = useState(false);
  useEffect(() => { const t = window.setTimeout(() => setSlow(true), 400); return () => window.clearTimeout(t); }, []);
  useEffect(() => { if (state === 'still' && !stillFlag && world.sim) setState('live'); }, [stillFlag, state]);
  const show = state !== 'live';
  return (
    <AnimatePresence>
      {show && (
        <motion.div key="still" aria-hidden={state === 'wait'} className={`pointer-events-none absolute inset-0 z-0 ${state === 'still' ? 'bg-[#f5f5f7]' : ''}`} initial={{ opacity: 1 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.35 }}>
          <img src={img('heart')} alt={state === 'still' ? 'A still picture of the heart' : ''} width={640} height={640} decoding="async" fetchPriority="high"
            className="absolute left-1/2 top-[56vh] w-[min(62vw,300px)] -translate-x-1/2 opacity-60 [filter:grayscale(.25)] md:top-[55vh] md:w-[min(26vw,30vh)]" />
          {/* inside the heart's frame: a quiet progress note after 400 ms, and a retry if the download failed */}
          {load.state !== 'ready' && (slow || load.state === 'error') && (
            <div className="absolute left-1/2 top-[calc(56vh+min(62vw,300px)+8px)] flex -translate-x-1/2 items-center gap-2 rounded-full border border-[#e4e6ea] bg-white/90 px-3 py-1.5 text-[12px] font-medium text-[#3c4047] md:top-[calc(55vh+min(26vw,30vh)+8px)]"
              role="status" aria-live="polite" data-testid="heart-loading">
              {load.state === 'error'
                ? <>Couldn't load the 3D heart. <button className="pointer-events-auto font-semibold text-[#111111] underline underline-offset-2" onClick={() => useApp.getState().retryHeart()}>Try again</button></>
                : <><span aria-hidden className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#111111]" />Loading the 3D heart{load.progress != null ? ` · ${Math.round(load.progress * 100)}%` : '…'}</>}
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function BentoQuiz({ className = '' }: { className?: string }) {
  return (
    <Reveal className={className}>
      <article className="lp-bento flex h-full flex-col p-6">
        <span className="lp-metal flex h-11 w-11 items-center justify-center rounded-2xl"><BookOpenCheck size={19} aria-hidden /></span>
        <p className="mt-4 text-[19px] font-semibold text-[#111111]">Quiz</p>
        <p className="mt-1.5 text-[15px] leading-relaxed text-[#5d626b]">{QUESTIONS.length} questions on anatomy, blood flow, rhythms, conditions and instruments, each answer with its reason.</p>
        <div className="mt-auto pt-5"><More onClick={() => { useApp.setState({ quiz: null }); useApp.getState().setSheet('quiz'); }}>Start a quiz</More></div>
      </article>
    </Reveal>
  );
}

/** Progress from this browser (a small summary kept in localStorage; rebuilt once from IndexedDB if missing). */
function BentoProgress({ className = '' }: { className?: string }) {
  const [p, setP] = useState<ProgressSummary | null>(() => readProgress());
  useEffect(() => {
    if (p) return;
    void listAttempts().then((l) => { const sum = summarise(l); writeProgress(sum); setP(sum); });
  }, [p]);
  const done = p ? Object.keys(p.best).length : 0;
  return (
    <Reveal className={className}>
      <article className="lp-bento flex h-full flex-col p-6" data-testid="progress-card">
        <span className="lp-metal flex h-11 w-11 items-center justify-center rounded-2xl"><LineChart size={19} aria-hidden /></span>
        <p className="mt-4 text-[19px] font-semibold text-[#111111]">Progress</p>
        {p && p.cases > 0 ? (
          <dl className="mt-3 grid grid-cols-3 gap-3">
            {([[p.cases, p.cases === 1 ? 'case' : 'cases'], [p.treated, 'treated'], [p.bestScore ?? '–', 'best score']] as const).map(([n, l]) => (
              <div key={l}><dd className="text-[24px] font-semibold tabular-nums tracking-[-0.02em] text-[#111111]">{n}</dd><dt className="text-[12px] text-[#5f636b]">{l}</dt></div>
            ))}
          </dl>
        ) : <p className="mt-1.5 text-[15px] leading-relaxed text-[#5d626b]">No cases yet. Every case and quiz is saved in this browser only, with CSV and JSON export.</p>}
        {p && p.cases > 0 && <p className="mt-2 text-[13px] text-[#5f636b]">Procedures practiced: {done} of {ALL.length}{p.lastDate ? ` · last ${new Date(p.lastDate).toLocaleDateString()}` : ''}</p>}
        <div className="mt-auto pt-5"><More onClick={() => useApp.getState().setSheet('progress')}>See progress</More></div>
      </article>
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


function Marquee({ items }: { items: string[] }) {
  // two identical rows scroll as one strip; screen readers get the first as a list and skip the repeat
  const row = (hidden: boolean) => (
    <ul className="flex shrink-0 gap-3 pr-3" {...(hidden ? { 'aria-hidden': true } : { 'aria-label': `The ${items.length} instruments` })}>
      {items.map((n) => <li key={n} className="whitespace-nowrap rounded-full border border-[#e4e6ea] bg-[#f7f8f9] px-5 py-2.5 text-[14px] font-medium text-[#3c4047]">{n}</li>)}
    </ul>
  );
  return (
    <div className="group relative mt-16 overflow-hidden [mask-image:linear-gradient(90deg,transparent,#000_12%,#000_88%,transparent)]">
      <div className="flex w-max animate-[marquee_60s_linear_infinite] group-hover:[animation-play-state:paused]" data-testid="marquee">{row(false)}{row(true)}</div>
    </div>
  );
}

function CopyLink() {
  const url = canonicalUrl();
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
