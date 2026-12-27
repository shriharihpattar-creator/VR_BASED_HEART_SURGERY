import { useSuiteRoute } from '../surgical-suite/route';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { AnimatePresence, animate, motion, useInView, useIsPresent, useMotionValueEvent, useReducedMotion, useScroll, useTransform } from 'framer-motion';
import { Activity, BookOpenCheck, Box, Glasses, HeartPulse, Layers, LineChart, Scissors, X, Zap, Hospital, ChevronRight } from 'lucide-react';
import { useApp, type ViewKey } from '../app/store';
import { world } from '../app/world';
import { PHONE } from '../app/device';
import { through } from './curtain';
import { canonicalUrl } from './canonical';
import { OPEN_SURGERY, PROCEDURES, TOOLS, TRAY } from '../procedures/defs';
import { CONDITIONS, TREATMENT_FOR, type TreatmentId } from '../engine/conditions';
import { SURPRISE_FOR } from '../procedures/surprises';
import { openStation } from '../surgical-suite/station/stationRequest';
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
  launch: { side: 'center', r: 1.5, view: {} },
};

/** The opening's story, told on the dark stage while the page is scrolled: where the heart stands (it starts exactly
 *  where the opening's heart was) and what it shows. Its size stays the same throughout. */
export const ACTS: { side: 'center' | 'left' | 'right'; y: number; r: number; view: Partial<Record<ViewKey, boolean>> }[] = [
  { side: 'left', y: -0.02, r: 1.1, view: {} },
  { side: 'right', y: -0.02, r: 1.1, view: { xray: true } },
  { side: 'left', y: -0.02, r: 1.1, view: {} },
];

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
    // a phone builds the 3D heart now: behind the curtain, which lifts when the heart is beating
    if (PHONE && !(world.sim && world.frames > 20)) { through('Preparing the heart', () => { enter(keep); s().setSpace('heart'); then?.(); }, () => !!world.sim && world.frames > 6 && s().heartLoad.state === 'ready'); return; }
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
    // the blood tour, the operations and patient cases now live on the Surgical Suite's heart workstation
    tour: () => openStation({ kind: 'tour' }),
    practise: (id: TreatmentId, surprise = false) => openStation({ kind: 'proc', id, surprise }),
    newCase: () => openStation({ kind: 'case' }),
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

/** A number that is correct on the first paint (no count-up from 0). */
function Count({ to }: { to: number }) { return <span>{to}</span>; }

const H2 = ({ children, className = '' }: { children: ReactNode; className?: string }) =>
  <h2 className={`lp-display text-[40px] font-semibold leading-[1.02] md:text-[64px] ${className}`}>{children}</h2>;
function More({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return <button className="group/more ix inline-flex items-center gap-1.5 rounded-full text-[15px] font-semibold text-[#ce1126] underline-offset-4 hover:underline" onClick={onClick}>{children}<ChevronRight size={16} className="transition-transform duration-300 group-hover/more:translate-x-1" aria-hidden /></button>;
}

/* ================================================================== top bar */

const NAV: [string, string][] = [['experience', 'Experience'], ['simulation', 'Simulation'], ['procedures', 'Procedures'], ['how', 'How it works']];

/** The landing page's top bar (the simulator has its own). */
export function LandingNav() {
  const section = useApp((a) => a.landingSection), dark = useApp((a) => a.landingDark && a.landingSection !== 'experience' && a.landingSection !== 'how');
  return (
    <header className={`lp fixed inset-x-0 top-0 z-30 h-14 transition-colors duration-500 ${dark ? 'bg-gradient-to-b from-black via-black/85 to-transparent !text-white' : 'bg-white'}`}>
      <nav className="relative mx-auto flex h-14 max-w-[1240px] items-center gap-2 px-5 md:px-8" aria-label="Main">
        <button onClick={() => jumpTo('top')} aria-label="CARDIOVERSE home" className="mr-4 flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-[#ce1126]"><HeartPulse size={16} className="text-white" aria-hidden /></span>
          <span className="text-[15px] font-semibold tracking-[0.08em]">CARDIOVERSE</span>
        </button>
        <div className="flex-1" />
        <div className="hidden items-center gap-1 md:flex">
          {NAV.map(([id, l]) => <button key={id} onClick={() => jumpTo(id)} aria-current={section === id ? 'true' : undefined} className={`ix rounded-full px-3 py-2 text-[13.5px] font-medium transition-colors duration-300 ${dark ? (section === id ? 'text-white' : 'text-white/65 hover:text-white') : section === id ? 'text-[#ce1126]' : 'text-[#5d626b] hover:text-[#111111]'}`}>{l}</button>)}
        </div>
        <button className="pill !min-h-10 !bg-[#ce1126] !px-4 !text-[13px] !text-white" onClick={() => useSuiteRoute.getState().openSuite()}><Hospital size={16} aria-hidden /> Operating theatre</button>
      </nav>
    </header>
  );
}

/* ================================================================== page */

const STEPS: { key: string; t: string; d: string; view: Partial<Record<ViewKey, boolean>>; icon: typeof Layers }[] = [
  { key: 'anatomy', t: 'Anatomy', icon: Layers, view: { labels: true }, d: 'Every chamber, valve and vessel, labeled.' },
  { key: 'flow', t: 'Blood flow', icon: Activity, view: { xray: true, flow: true }, d: 'Oxygen-rich blood in red, oxygen-poor in blue.' },
  { key: 'structure', t: 'Structure', icon: Box, view: { explode: true, labels: true }, d: 'The heart pulled apart, piece by piece.' },
  { key: 'electrical', t: 'Electrical system', icon: Zap, view: { elec: true }, d: 'The signal from the SA node to the ventricles.' },
];

const ALL = Object.keys(PROCEDURES) as TreatmentId[];
const GROUPS: { id: string; t: string; ids: TreatmentId[] }[] = [
  { id: 'all', t: 'All', ids: ALL },
  { id: 'catheter', t: 'Catheter', ids: ALL.filter((id) => PROCEDURES[id].kind === 'catheter') },
  { id: 'open', t: 'Open-heart surgery', ids: ALL.filter((id) => OPEN_SURGERY.has(id)) },
  { id: 'emergency', t: 'Rhythm and emergency', ids: ['cardioversion', 'defib', 'drain'] },
];

/** Where the words stand on the stage: beside the heart on a wide screen, under it on a phone. */
const ACT_BASE = 'absolute inset-x-5 bottom-10 md:inset-x-auto md:bottom-auto md:top-1/2 md:-mt-6 md:w-[44vw] md:[translate:0_-50%]';
const ACT_L = `${ACT_BASE} md:left-[49vw]`, ACT_R = `${ACT_BASE} md:left-[7vw]`;

let deepLinked = false;

/** The landing page: the live 3D heart, then the experience, a live preview, the procedure library and how to start. */
export function Landing() {
  const ref = useRef<HTMLDivElement>(null);
  const hero = useRef<HTMLElement>(null);
  const preview = useRef<HTMLElement>(null);
  const present = useIsPresent();
  const go = launch();
  const reduce = useReducedMotion();
  const hr = useApp((s) => s.hr); const still = useApp((s) => s.landingStill);
  const seen = useRef({ hero: true, preview: false, end: false });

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
    useApp.setState({ view: { ...CLEAN }, landingCovered: false, landingSection: 'top', landingDark: true, landingAct: 0 });
    world.landingR = ACTS[0].r;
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
      const { preview: p, hero: h0, end } = seen.current;
      useApp.setState({ landingDark: h0 || end, landingCovered: !h0 && !p && !end });   // hidden behind the white sections: nothing to draw, so scrolling stays smooth
      // the preview counts only while it is the section in the middle of the screen (its edge may still show)
      const sec = useApp.getState().landingSection, inPreview = p && sec === 'simulation';
      const act = h0 ? ACTS[useApp.getState().landingAct] : null;
      world.landingR = act ? act.r : inPreview ? 1.1 : (SECTION_HEART[sec]?.r ?? 1.95);
      pv.visible = inPreview;
      if (useApp.getState().screen !== 'start') return;
      useApp.setState({ view: inPreview ? { ...CLEAN, ...STEPS[pv.step].view } : { ...CLEAN, ...(act?.view ?? SECTION_HEART[sec]?.view ?? {}) } });
    };
    const io = new IntersectionObserver((es) => {
      for (const e of es) { if (e.target === hero.current) seen.current.hero = e.isIntersecting; if (e.target === preview.current) seen.current.preview = e.isIntersecting; if (e.target === last) seen.current.end = e.isIntersecting; }
      apply();
    }, { root: el, rootMargin: '-60px 0px 0px 0px', threshold: 0 });   // (the strip under the top bar does not count)
    const last = el.querySelector('#launch'); if (last) io.observe(last);
    if (hero.current) io.observe(hero.current); if (preview.current) io.observe(preview.current);
    const sec = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) useApp.setState({ landingSection: e.target.id }); }, { root: el, rootMargin: '-45% 0px -50% 0px' });
    ['top', 'about', 'instruments', 'launch', ...NAV.map(([id]) => id)].forEach((id) => { const s = el.querySelector(`#${id}`); if (s) sec.observe(s); });
    return () => { io.disconnect(); sec.disconnect(); };
  }, []);

  const section = useApp((s) => s.landingSection);
  useEffect(() => {
    if (useApp.getState().screen !== 'start' || seen.current.hero) return;   // (the opening sets its own)
    if (section === 'simulation') { pv.visible = true; world.landingR = 1.1; useApp.setState({ view: { ...CLEAN, ...STEPS[pv.step].view } }); return; }
    pv.visible = false;
    const h = SECTION_HEART[section]; if (!h) return;
    world.landingR = h.r;
    useApp.setState({ view: { ...CLEAN, ...h.view } });
  }, [section]);
  // the opening: three screens long, held still while its three parts follow one another
  const { scrollYProgress: hp } = useScroll({ container: ref, target: hero, offset: ['start start', 'end end'] });
  const dip = useRef<HTMLDivElement>(null);
  useMotionValueEvent(hp, 'change', (v) => {
    const act = v < 0.32 ? 0 : v < 0.7 ? 1 : 2; if (act === useApp.getState().landingAct || !seen.current.hero) return;
    useApp.setState({ landingAct: act }); world.landingR = ACTS[act].r;
    const apply = () => { if (useApp.getState().screen === 'start' && seen.current.hero && useApp.getState().landingAct === act) useApp.setState({ view: { ...CLEAN, ...ACTS[act].view } }); };
    if (reduce || !dip.current?.animate) { apply(); return; }
    // the stage dims for a moment as the heart moves across, and comes back changed
    dip.current.animate([{ opacity: 0 }, { opacity: 0.94, offset: 0.42 }, { opacity: 0.94, offset: 0.55 }, { opacity: 0 }], { duration: 900, easing: 'cubic-bezier(.4,0,.2,1)' }); window.setTimeout(apply, 420);
  });
  const o0 = useTransform(hp, [0, 0.16, 0.28], [1, 1, 0]), y0 = useTransform(hp, [0, 0.28], [0, -90]);
  const o1 = useTransform(hp, [0.36, 0.44, 0.58, 0.67], [0, 1, 1, 0]), y1 = useTransform(hp, [0.36, 0.67], [70, -70]);
  const o2 = useTransform(hp, [0.73, 0.82], [0, 1]), y2 = useTransform(hp, [0.73, 0.9], [70, 0]);
  const v0 = useTransform(o0, (v) => (v > 0.02 ? 'visible' : 'hidden')), v1 = useTransform(o1, (v) => (v > 0.02 ? 'visible' : 'hidden')), v2 = useTransform(o2, (v) => (v > 0.02 ? 'visible' : 'hidden'));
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
        <section id="top" ref={hero} className="relative h-[300svh]" aria-label="Introduction">
          <div className="sticky top-0 h-[100svh] overflow-hidden text-white">
            <HeroStill />
            <div ref={dip} aria-hidden className="pointer-events-none absolute inset-0 bg-black opacity-0" />
            {/* the words keep their contrast on a phone, where they stand over the heart */}
            <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-[62%] bg-gradient-to-t from-black via-black/80 to-transparent md:hidden" />
            <motion.div className="absolute inset-0" exit={reduce ? { opacity: 0 } : { y: -40, opacity: 0, transition: { duration: 0.45, ease: [0.4, 0, 1, 1] } }}>
              <motion.div style={{ opacity: o0, y: y0, visibility: v0 }} className={ACT_L}>
                <h1 className="lp-hero !text-white" style={{ fontSize: 'clamp(46px, min(6.4vw, 12vh), 108px)' }}>Step inside<br />the human<br />heart.</h1>
                <p className="mt-6 max-w-[400px] text-[17px] leading-[1.5] text-white/70 md:text-[19px]">A beating 3D heart, a full operating theatre, and your hands on the instruments.</p>
                <div className="mt-8 flex flex-wrap gap-3">
                  <button className="pill !min-h-12 !bg-[#ce1126] !px-7 !text-white" onClick={() => useSuiteRoute.getState().openSuite()}><Hospital size={18} aria-hidden /> Enter the operating theatre</button>
                  <button className="pill !min-h-12 border border-white/25 !bg-white/5 !px-6 !text-white hover:!bg-white/15" onClick={() => (PHONE ? go.simulator() : useApp.getState().go('sim'))}>Explore the heart</button>
                </div>
                {still && !PHONE && <p className="mt-4 max-w-[420px] text-[13px] text-white/60" role="status">Showing a still picture: this device draws the live heart slowly.{' '}
                  <button className="font-semibold text-white underline underline-offset-4" onClick={() => useApp.setState({ landingStill: false })}>Show the live heart</button></p>}
              </motion.div>
              <motion.div style={{ opacity: o1, y: y1, visibility: v1 }} className={ACT_R}>
                <h2 className="lp-hero !text-white" style={{ fontSize: 'clamp(40px, min(5.6vw, 10.5vh), 92px)' }}>See the blood<br />move.</h2>
                <p className="mt-6 max-w-[380px] text-[17px] leading-[1.5] text-white/70 md:text-[19px]">The wall turns to glass. Blue comes in, red goes out, seventy-two times a minute.</p>
                <button className="mt-7 inline-flex items-center gap-1.5 text-[15px] font-semibold text-white underline decoration-[#ce1126] decoration-2 underline-offset-8 transition-[text-underline-offset] hover:underline-offset-[10px]" onClick={go.tour}>Travel with the blood <ChevronRight size={16} aria-hidden /></button>
              </motion.div>
              <motion.div style={{ opacity: o2, y: y2, visibility: v2 }} className={ACT_L}>
                <h2 className="lp-hero !text-white" style={{ fontSize: 'clamp(40px, min(5.6vw, 10.5vh), 92px)' }}>Then pick up<br />the scissors.</h2>
                <p className="mt-6 max-w-[420px] text-[17px] leading-[1.5] text-white/70 md:text-[19px]">{ALL.length} operations and {TRAY.length} instruments. The nurse hands you the next one, and the board tells you where to cut.</p>
                <button className="pill mt-8 !min-h-12 !bg-white !px-7 !text-[#111]" onClick={() => go.practise('avr')}><Scissors size={17} aria-hidden /> Replace a heart valve</button>
              </motion.div>
            </motion.div>
            {/* lead II, live from the same simulated heart */}
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 1.2, delay: 0.4 }} exit={{ opacity: 0 }} className="absolute inset-x-0 bottom-0 pb-3 max-md:hidden">
              <div className="flex justify-end px-8 [&_p]:!text-white/80"><LiveBadge hr={hr} /></div>
              <EcgStrip className="mt-1 !h-[64px]" />
            </motion.div>
          </div>
        </section>

        {/* the white page slides up over the stage */}
        <div className={`relative ${PHONE ? 'bg-black' : ''}`}>
          {/* ---------------------------------------------------- experience */}
          <section id="experience" className="relative rounded-t-[36px] bg-white px-5 md:rounded-t-[64px] py-20 md:px-8 md:py-28">
            <div className="mx-auto max-w-[1240px]">
              <Reveal className="max-w-[640px]">
                <H2><Words text="More than observation." /></H2>
              </Reveal>
              <div className="mt-12 grid gap-4 md:grid-cols-6" data-testid="bento">
                <Feature className="md:col-span-4 md:row-span-2" wide n="01" src="explode" icon={Layers} t="Explore Anatomy" d="Click any part of the heart to learn it." cta="Explore the anatomy" onClick={go.anatomy} delay={0} />
                <Feature className="md:col-span-2" n="02" src="surgery" icon={Scissors} t="Surgical Interaction" d="Real steps, real instruments, live vital signs." cta="Try a guided procedure" onClick={() => go.practise('tavr')} delay={0.07} />
                <Feature className="md:col-span-2" n="03" src="vr" icon={Glasses} t="Immersive VR" d="Operate with your own hands." cta="Enter VR" onClick={() => useSuiteRoute.getState().openSuite()} delay={0.14} />
                <BentoQuiz className="md:col-span-3" />
                <BentoProgress className="md:col-span-3" />
              </div>
            </div>
          </section>

          {/* ---------------------------------------------------- live preview, over the live heart */}
          {!PHONE && <Preview sref={preview} openView={go.keepView} />}

          {/* ---------------------------------------------------- procedure library */}
          <Library onPractise={go.practise} onCase={go.newCase} />

          {/* ---------------------------------------------------- instruments */}
          <section id="instruments" className="relative overflow-hidden bg-white py-20 md:py-28">
            <div className="mx-auto grid max-w-[1240px] items-center gap-10 px-5 md:grid-cols-2 md:px-8">
              <Reveal>
                <p className="lp-eyebrow mb-4">Instruments</p>
                <h3 className="lp-display text-[34px] font-semibold leading-[1.05] md:text-[46px]">{TRAY.length} instruments. Each one explained.</h3>
                <div className="mt-7"><More onClick={() => useApp.getState().openToolCard('sheath')}>Open the tool cards</More></div>
              </Reveal>
              <Reveal delay={0.08}>
                <div className="lp-card overflow-hidden p-2"><div className="overflow-hidden rounded-[22px]"><Settle><img src={img('toolcard')} alt="Tool card for the mitral clip with a 3D close-up" width={860} height={880} loading="lazy" decoding="async" className="aspect-[4/3] w-full object-cover object-top" /></Settle></div></div>
              </Reveal>
            </div>
            <Marquee items={TRAY.map((t) => TOOLS[t].name)} />
          </section>

          {/* ---------------------------------------------------- how it works */}
          <section id="how" className="relative rounded-b-[36px] bg-white px-5 md:rounded-b-[64px] py-24 md:px-8 md:py-28">
            <div className="mx-auto max-w-[1240px]">
              <Reveal className="max-w-[760px]"><p className="lp-eyebrow mb-4">How it works</p><H2><Words text="Three steps to the operating table." /></H2></Reveal>
              <div className="relative mt-16 grid gap-10 md:grid-cols-3 md:gap-8">
                
                <HowStep n={1} t="Enter the CARDIOVERSE experience" d="In your browser or headset. Nothing to install." cta="Enter the operating theatre" onClick={() => useSuiteRoute.getState().openSuite()} delay={0} />
                <HowStep n={2} t="Explore the heart in 3D or VR" d="Turn it, see through it, go inside it." cta="Take the blood tour" onClick={go.tour} delay={0.07} />
                <HowStep n={3} t="Interact with anatomy and instruments" d="Diagnose, choose a treatment, carry it out." cta="Start a patient case" onClick={go.newCase} delay={0.14} />
              </div>
              <div className="mx-auto mt-16 max-w-[720px]">
                <Reveal className="lp-card p-7 md:p-9">
                  <p className="flex items-center gap-2 text-[13px] font-semibold text-[#6b7079]"><Glasses size={16} aria-hidden /> In the headset</p>
                  <ol className="mt-5 space-y-5">
                    <Num n={1} t="Open the Meta Quest Browser." />
                    <Num n={2} t="Go to this address:"><CopyLink /></Num>
                    <Num n={3} t="Press “Enter the operating theatre”, then “Enter in VR”." />
                  </ol>
                  <p className="mt-6 text-[12px] leading-snug text-[#6b7079]">Tested in Meta's WebXR emulator; checks on a real Quest are still to be done.</p>
                </Reveal>
              </div>
            </div>
          </section>

          {/* ---------------------------------------------------- closing */}
          <section id="launch" className={`relative flex min-h-[100svh] flex-col justify-end overflow-hidden px-5 pb-20 pt-10 text-white md:px-8 md:pb-24 ${PHONE ? 'bg-black' : ''}`}>
            {PHONE && <div aria-hidden className="pointer-events-none absolute left-1/2 top-[8svh] aspect-square w-[78vw] -translate-x-1/2 bg-contain bg-center bg-no-repeat" style={{ backgroundImage: `url(${img('opening-heart')})` }} />}
            <div className="relative mx-auto max-w-[860px] text-center">
              <Reveal><H2><Words text="The future of cardiac learning" /> <Words text="is immersive." delay={0.25} /></H2></Reveal>
              <Reveal delay={0.08} className="mt-8 flex flex-wrap justify-center gap-3"><button className="pill !min-h-12 !bg-[#ce1126] !px-7 !text-white" onClick={() => useSuiteRoute.getState().openSuite()}><Hospital size={18} aria-hidden /> Enter the operating theatre</button><button className="pill !min-h-12 border border-white/25 !bg-white/5 !px-6 !text-white hover:!bg-white/15" onClick={go.simulator}>Explore the heart</button></Reveal>
<EnterBar />
              <p className="mx-auto mt-6 max-w-[640px] text-[11.5px] leading-relaxed text-white/50">Body and heart models: Z-Anatomy by Gauthier Kervyn (CC BY-SA 4.0), built on BodyParts3D by DBCLS (CC BY 4.0); the adapted models are shared under CC BY-SA 4.0. <a className="underline underline-offset-2 hover:text-white" href="https://github.com/shriharihpattar-creator/VR_BASED_HEART_SURGERY" target="_blank" rel="noreferrer">Source on GitHub</a></p>
            </div>
          </section>

        </div>
      </Root.Provider>
      <Toast />
    </motion.div>
  );
}

/* ================================================================== pieces */

/** The end of the page: once the reader reaches the bottom, a red line fills and the simulator opens. Scrolling back up
 *  cancels it. (Enter on the keyboard still opens it at any time.) */
function EnterBar() {
  const root = useContext(Root); const [armed, setArmed] = useState(false); const reduce = useReducedMotion();
  useEffect(() => {
    const el = root?.current; if (!el || PHONE) return;   // (on a phone the page simply ends: a swipe must not open the simulator)
    let t = 0;
    const check = () => {
      const atEnd = el.scrollTop + el.clientHeight >= el.scrollHeight - 4 && el.scrollTop > el.clientHeight;
      setArmed(atEnd);
      window.clearTimeout(t);
      if (atEnd) t = window.setTimeout(() => { if (useApp.getState().screen === 'start') launch().simulator(); }, reduce ? 600 : 1500);
    };
    el.addEventListener('scroll', check, { passive: true }); check();
    return () => { el.removeEventListener('scroll', check); window.clearTimeout(t); };
  }, [root, reduce]);
  if (PHONE) return null;
  return (
    <div className="mx-auto mt-10 flex max-w-[360px] flex-col items-center gap-3" data-testid="enter-bar" role="status" aria-live="polite">
      <p className="text-[14px] font-semibold text-white/85">{armed ? 'Stepping inside…' : 'Keep scrolling to enter the simulation'}</p>
      <span className="relative h-[3px] w-full overflow-hidden rounded-full bg-white/15">
        <span className="absolute inset-y-0 left-0 w-full origin-left rounded-full bg-[#ce1126]" style={{ transform: `scaleX(${armed ? 1 : 0})`, transition: armed ? `transform ${reduce ? 0.6 : 1.5}s linear` : 'transform .3s ease' }} />
      </span>
    </div>
  );
}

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
  const [auto] = useState(!reduce);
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
          <div className="mt-5 space-y-1" role="group" aria-label="Preview views">
            {STEPS.map((st, i) => (
              <button key={st.key} onClick={() => select(i)} aria-pressed={i === step} className={`relative block w-full rounded-2xl px-4 py-3 text-left transition-colors duration-300 ${i === step ? 'bg-[#f7f8f9]' : 'hover:bg-[#fafafa]'}`}>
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
        </Reveal>
      </div>
    </section>
  );
}

function Feature({ n, src, icon: I, t, d, cta, onClick, delay, className = '', wide = false }: { n: string; src: string; icon: typeof Layers; t: string; d: string; cta: string; onClick: () => void; delay: number; className?: string; wide?: boolean }) {
  return (
    <Reveal delay={delay} className={className}>
      <article className="lp-bento group flex h-full flex-col overflow-hidden">
        <div className={`relative m-2 block overflow-hidden rounded-[18px] bg-white ${wide ? 'aspect-[16/10] md:flex-1 md:aspect-auto md:min-h-[300px]' : 'aspect-[16/10]'}`}>
          <Settle><img src={img(src)} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover transition-transform duration-[1200ms] ease-[cubic-bezier(.22,1,.36,1)] group-hover:scale-[1.05]" /></Settle>
        </div>
        <div className={`flex flex-col p-6 pt-4 ${wide ? '' : 'flex-1'}`}>
          <p className="flex items-center gap-2 text-[20px] font-semibold tracking-[-0.01em]"><I size={18} className="text-[#ce1126]" aria-hidden /> {t}</p>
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
  const g = 'all', q = '', drills = false;
  const ql = q.trim().toLowerCase();
  const match = (id: TreatmentId) => (!drills || !!SURPRISE_FOR[id]) && (!ql || [PROCEDURES[id].name, PROCEDURES[id].summary, CONDITIONS[TREATMENT_FOR[id]].name, SURPRISE_FOR[id]?.name ?? '']
    .join(' ').toLowerCase().includes(ql));
  const list = GROUPS.find((x) => x.id === g)!.ids.filter(match);
  const root = useContext(Root);
  return (
    <section id="procedures" className="relative bg-white px-5 py-24 md:px-8 md:py-28">
      <div className="mx-auto max-w-[1240px]">
        <div className="grid gap-6">
          <Reveal><p className="lp-eyebrow mb-4">Procedure library</p><H2><Count to={ALL.length} /> <Words text="procedures." /><br /><Words text="One beating heart." delay={0.15} /></H2></Reveal>
        </div>
        <p className="sr-only" aria-live="polite" data-testid="library-count">Showing {list.length} of {ALL.length} {ALL.length === 1 ? 'procedure' : 'procedures'}{drills ? ' with a complication drill' : ''}{ql ? ` matching “${q.trim()}”` : ''}</p>
        <motion.div layout className="mt-12 border-t border-[#e4e6ea]" initial="hide" whileInView="show" viewport={{ root: root ?? undefined, once: true, amount: 0.1 }}
          transition={{ staggerChildren: 0.05 }}>
          <AnimatePresence mode="popLayout" initial={false}>
            {list.map((id) => {
              const p = PROCEDURES[id]; const drill = drills ? SURPRISE_FOR[id] : undefined;
              const tools = new Set(p.steps.map((s) => s.tool).filter(Boolean)).size;
              return (
                <motion.button layout onClick={() => onPractise(id, !!drill)} key={(drill ? 'd-' : '') + id}
                  variants={{ hide: { opacity: 0, y: 24 }, show: { opacity: 1, y: 0 } }} exit={{ opacity: 0, scale: 0.97 }}
                  transition={{ duration: 0.6, ease: EASE }} aria-label={drill ? `Drill: ${p.name}, ${drill.name.toLowerCase()}` : `Practice ${p.name}`}
                  className="lp-row group">
                  <span className="lp-row-name">{p.name}</span>
                  <span className="lp-row-for">{drill ? 'Emergency drill' : CONDITIONS[TREATMENT_FOR[id]].name}</span>
                  <span className="lp-row-n">{p.steps.length} steps, {tools} {tools === 1 ? 'instrument' : 'instruments'}</span>
                  <ChevronRight size={22} className="lp-row-go" aria-hidden />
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
      <span className="mx-auto flex h-[60px] w-[60px] items-center justify-center rounded-full border-2 border-[#ce1126] text-[22px] font-semibold text-[#ce1126]">{n}</span>
      <h3 className="mx-auto mt-6 max-w-[300px] text-[21px] font-semibold leading-tight tracking-[-0.01em]">{t}</h3>
      <p className="mx-auto mt-2 max-w-[320px] text-[15px] leading-relaxed text-[#5d626b]">{d}</p>
      <div className="mt-5"><More onClick={onClick}>{cta}</More></div>
    </Reveal>
  );
}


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
    </div>
  );
}
const lc = (x: string) => x.charAt(0).toLowerCase() + x.slice(1);

/**
 * A still, muted picture of the heart until the live one is drawing. It stays (and the canvas stops drawing on this
 * page) when frames come too slowly, with a button to show the live heart anyway.
 */
function HeroStill() {
  const [state, setState] = useState<'wait' | 'live' | 'still'>(() => (PHONE ? 'still' : world.sim && world.frames > 30 ? 'live' : 'wait'));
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
  const show = state !== 'live', act = useApp((s) => s.landingAct);
  return (
    <AnimatePresence>
      {show && (
        <motion.div key="still" aria-hidden={state === 'wait'} className="pointer-events-none absolute inset-0 z-0 grid place-items-center bg-black" initial={{ opacity: 1 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.9, ease: [0.4, 0, 0.2, 1] }}>
          <div className="intro-still" role={state === 'still' ? 'img' : undefined} aria-label={state === 'still' ? 'A still picture of the heart' : undefined} style={{ backgroundImage: `url(${img('opening-heart')})`, opacity: act === 1 ? 0 : 1 }} />
          <div className="intro-still intro-still-2" aria-hidden style={{ backgroundImage: `url(${img('opening-glass')})`, opacity: act === 1 ? 1 : 0 }} />
          {/* inside the heart's frame: a quiet progress note after 400 ms, and a retry if the download failed */}
          {!PHONE && load.state !== 'ready' && (slow || load.state === 'error') && (
            <div className="absolute bottom-24 left-[26%] flex -translate-x-1/2 items-center gap-2 rounded-full border border-white/20 bg-black/60 px-3 py-1.5 text-[12px] font-medium text-white/80"
              role="status" aria-live="polite" data-testid="heart-loading">
              {load.state === 'error'
                ? <>Couldn't load the 3D heart. <button className="pointer-events-auto font-semibold text-white underline underline-offset-2" onClick={() => useApp.getState().retryHeart()}>Try again</button></>
                : <><span aria-hidden className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#ff4a57]" />Loading the 3D heart{load.progress != null ? ` · ${Math.round(load.progress * 100)}%` : '…'}</>}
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
        <p className="mt-1.5 text-[15px] leading-relaxed text-[#5d626b]">{QUESTIONS.length} questions, each answer explained.</p>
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
        ) : <p className="mt-1.5 text-[15px] leading-relaxed text-[#5d626b]">No cases yet. Saved in this browser only.</p>}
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
  return (
    <div className="mt-2 rounded-2xl border border-[#e4e6ea] bg-[#f7f8f9] px-4 py-2.5">
      <code id="vr-url" className="block truncate text-[13px] text-[#3c4047]">{url.replace(/^https?:\/\//, '')}</code>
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
