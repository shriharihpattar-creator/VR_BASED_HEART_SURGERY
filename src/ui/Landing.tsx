import { createContext, useContext, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { AnimatePresence, animate, motion, useInView, useIsPresent, useMotionValueEvent, useReducedMotion, useScroll, useTransform, type MotionValue } from 'framer-motion';
import {
  Activity, ArrowRight, ArrowUpRight, BookOpenCheck, Check, ChevronDown, Copy, Droplets, Footprints, Glasses, Hand, Keyboard, LineChart, MonitorSmartphone, Move3d, Pointer, ScanLine, Stethoscope, X,
} from 'lucide-react';
import { useApp } from '../app/store';
import { bus } from '../app/bus';
import { world } from '../app/world';
import { useVRSupport } from '../vr/useVRSupport';
import { OPEN_SURGERY, PROCEDURES, TOOLS, TRAY } from '../procedures/defs';
import { CASES, CONDITIONS, TREATMENTS, TREATMENT_FOR, type TreatmentId } from '../engine/conditions';
import { SCENES } from '../data/scenes';

/* ------------------------------------------------------------------ helpers */

const EASE = [0.22, 1, 0.36, 1] as const;
const img = (n: string) => `${import.meta.env.BASE_URL}landing/${n}.webp`;
const short = (s: string) => s.replace(/\s*\(.*\)$/, '');
const Root = createContext<RefObject<HTMLDivElement | null> | null>(null);
const LIFT_MS = 1900; // the Director takes 1.8 s to lift the heart out of the body

/** Every way into the simulator from this page. Each one leaves the page, then the camera flies to the right place. */
function launch() {
  const s = useApp.getState;
  const enter = () => s().go('sim');
  const toHeart = (then?: () => void) => {
    enter();
    if (s().space === 'heart') { then?.(); return; }
    s().setSpace('heart');
    if (then) window.setTimeout(() => { if (s().screen === 'sim' && s().space === 'heart') then(); }, LIFT_MS);
  };
  return {
    body: () => { enter(); bus.emit({ type: 'resetView' }); },
    circulation: () => {
      useApp.setState({ layers: { ...s().layers, skin: true, skeleton: false, organs: false, brain: false, arteries: true, veins: true, flow: true } });
      enter(); bus.emit({ type: 'resetView' });
    },
    heart: () => toHeart(),
    xray: () => { toHeart(); useApp.setState({ view: { ...s().view, xray: true } }); },
    slice: () => toHeart(() => s().setSliceView('a4c')),
    explode: () => toHeart(() => { if (!s().view.explode) s().toggleView('explode'); }),
    inside: () => toHeart(() => bus.emit({ type: 'inside', id: 'RV' })),
    tour: () => toHeart(() => { useApp.setState({ tour: true }); bus.emit({ type: 'inside', id: 'RA' }); }),
    scene: (id: string) => {
      const first = SCENES.find((x) => x.id === id)?.steps[0]?.space ?? 'heart';
      if (first === 'heart') toHeart(() => s().startScene(id)); else { enter(); s().startScene(id); }
    },
    practise: (id: TreatmentId) => toHeart(() => { if (s().mode !== 'case') s().practise(id); }),
    newCase: () => toHeart(() => s().setSheet('newcase')),
  };
}

/** Fades and lifts its children into place the first time they scroll into view. */
function Reveal({ children, delay = 0, y = 32, className = '' }: { children: ReactNode; delay?: number; y?: number; className?: string }) {
  const root = useContext(Root);
  return (
    <motion.div className={className} initial={{ opacity: 0, y }} whileInView={{ opacity: 1, y: 0 }}
      viewport={{ root: root ?? undefined, once: true, amount: 0.2 }} transition={{ duration: 0.9, delay, ease: EASE }}>
      {children}
    </motion.div>
  );
}

/** A picture that settles into place and drifts slightly slower than the page. */
function Shot({ src, alt, className = '', drift = 36, zoom = true, w, h }: { src: string; alt: string; className?: string; drift?: number; zoom?: boolean; w?: number; h?: number }) {
  const root = useContext(Root); const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ container: root ?? undefined, target: ref, offset: ['start end', 'end start'] });
  const y = useTransform(scrollYProgress, [0, 1], [drift, -drift]);
  const scale = useTransform(scrollYProgress, [0, 0.4], zoom ? [0.92, 1] : [1, 1]);
  const opacity = useTransform(scrollYProgress, [0, 0.22], [0, 1]);
  return (
    <div ref={ref} className={className}>
      <motion.img src={src} alt={alt} width={w} height={h} loading="lazy" decoding="async" draggable={false} style={{ y, scale, opacity }} className="h-full w-full select-none object-contain" />
    </div>
  );
}

/** Counts up from zero when it comes into view. */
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

function Eyebrow({ children, dark }: { children: ReactNode; dark?: boolean }) {
  return <p className={`mb-3 text-[17px] font-semibold md:text-[19px] ${dark ? 'text-[#ff6b81]' : 'text-critical'}`}>{children}</p>;
}
function H2({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <h2 className={`text-[40px] font-semibold leading-[1.06] tracking-[-0.02em] md:text-[64px] ${className}`}>{children}</h2>;
}
function Lead({ children, dark, className = '' }: { children: ReactNode; dark?: boolean; className?: string }) {
  return <p className={`text-[19px] leading-[1.45] md:text-[21px] ${dark ? 'text-[#a1a1a6]' : 'text-ink-2'} ${className}`}>{children}</p>;
}
function TextLink({ children, onClick, dark }: { children: ReactNode; onClick: () => void; dark?: boolean }) {
  return (
    <button onClick={onClick} className={`group inline-flex items-center gap-1 text-[17px] font-medium md:text-[19px] ${dark ? 'text-[#2997ff]' : 'text-accent'}`}>
      <span className="group-hover:underline">{children}</span>
      <ArrowRight size={17} aria-hidden className="transition-transform duration-300 ease-out group-hover:translate-x-1" />
    </button>
  );
}

/* ------------------------------------------------------------------ page */

const SECTIONS: [string, string][] = [['intro', 'Overview'], ['body', 'Body'], ['heart', 'Heart'], ['training', 'Training'], ['instruments', 'Instruments'], ['vr', 'VR'], ['learn', 'Learn']];

/** The landing page: a scrolling story over the live 3D body, then one section per part of the simulator. */
export function Landing() {
  const ref = useRef<HTMLDivElement>(null);
  const hero = useRef<HTMLElement>(null);
  const present = useIsPresent();
  const go = launch();
  const vr = useVRSupport();
  const [nav, setNav] = useState(false);
  const [active, setActive] = useState('intro');
  // with reduced motion the words still change as you scroll, but the camera and the heart stay put
  const reduce = useReducedMotion();

  const { scrollYProgress: p } = useScroll({ container: ref, target: hero, offset: ['start start', 'end end'] });
  useMotionValueEvent(p, 'change', (v) => {
    world.landing = reduce ? 0 : v;
    const st = useApp.getState();
    if (v >= 0.97 && !st.landingCovered) useApp.setState({ landingCovered: true });
    else if (v < 0.94 && st.landingCovered) useApp.setState({ landingCovered: false });
    setNav(v >= 0.995);
  });
  useEffect(() => {
    world.landing = 0; useApp.setState({ landingCovered: false });
    ref.current?.focus({ preventScroll: true });
    return () => { world.landing = 0; };
  }, []);
  // which section is in the middle of the screen, for the section bar
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) setActive(e.target.id); }, { root: el, rootMargin: '-45% 0px -50% 0px' });
    SECTIONS.forEach(([id]) => { const s = el.querySelector(`#${id}`); if (s) io.observe(s); });
    return () => io.disconnect();
  }, []);
  const jump = (id: string) => {
    const el = ref.current, s = el?.querySelector<HTMLElement>(`#${id}`); if (!el || !s) return;
    // section bar (52 px) under the main bar (44 px), plus a little air
    el.scrollTo({ top: el.scrollTop + s.getBoundingClientRect().top - el.getBoundingClientRect().top - 96, behavior: reduce ? 'auto' : 'smooth' });
  };

  // opening section: the words give way to the chest, then the page fades in over the 3D view
  const aOpacity = useTransform(p, [0, 0.2], [1, 0]);
  const aY = useTransform(p, [0, 0.2], [0, -70]);
  const cue = useTransform(p, [0, 0.05], [1, 0]);
  const bOpacity = useTransform(p, [0.14, 0.22, 0.3, 0.38], [0, 1, 1, 0]);
  const bY = useTransform(p, [0.14, 0.22, 0.3, 0.38], [40, 0, 0, -30]);
  const cOpacity = useTransform(p, [0.5, 0.6, 0.76, 0.86], [0, 1, 1, 0]);
  const cY = useTransform(p, [0.5, 0.6, 0.76, 0.86], [40, 0, 0, -30]);
  const veil = useTransform(p, [0.8, 0.96], [0, 1]);

  return (
    <motion.div id="landing" ref={ref} tabIndex={-1} aria-label="CARDIOVERSE: about the simulator"
      className={`absolute inset-0 z-10 overflow-y-auto overflow-x-hidden outline-none ${present ? '' : 'pointer-events-none'}`}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.55, ease: [0, 0, 0.5, 1] }}>
      <Root.Provider value={ref}>
        {/* covers the 3D view once the opening section has played */}
        <motion.div aria-hidden className="pointer-events-none fixed inset-0 bg-subtle" style={{ opacity: veil }} />

        <SectionBar on={nav} active={active} jump={jump} start={go.body} />

        {/* ---------------- opening: over the live body */}
        <section ref={hero} className="relative h-[320vh]" aria-label="Introduction">
          <div className="sticky top-0 flex h-screen flex-col pt-11">
            {/* phones: a soft wash behind the words, over the body */}
            <motion.div aria-hidden style={{ opacity: aOpacity }} className="pointer-events-none absolute inset-x-0 top-0 h-[78%] bg-gradient-to-b from-subtle via-subtle/80 to-transparent md:hidden" />
            <motion.div style={{ opacity: aOpacity, y: aY }} className="mx-auto flex w-full max-w-[1240px] flex-1 flex-col justify-center px-6 md:px-10">
              <div className="max-w-[600px]">
                <motion.p initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease: EASE }}
                  className="mb-4 flex items-center gap-2 text-[17px] font-semibold text-critical"><Pulse /> VR-based surgical complication training</motion.p>
                <motion.h1 initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 1, delay: 0.08, ease: EASE }}
                  className="text-[48px] font-semibold leading-[1.03] tracking-[-0.025em] md:text-[68px] xl:text-[84px]">From the body to inside the heart.</motion.h1>
                <motion.p initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 1, delay: 0.18, ease: EASE }}
                  className="mt-6 max-w-[500px] text-[19px] leading-[1.45] text-ink-strong md:text-[21px]">
                  A real human body with blood moving through every vessel. Lift out the beating heart, step inside it and treat what goes wrong. On a laptop, or in a Meta Quest 3.
                </motion.p>
                <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 1, delay: 0.28, ease: EASE }} className="mt-9 flex flex-wrap items-center gap-4 md:gap-6">
                  <button className="pill pill-primary !min-h-12 !px-7 !text-[17px]" onClick={go.body}>Start simulation</button>
                  <button className="pill pill-quiet !min-h-12 !px-6 !text-[17px]" onClick={go.heart}>Open the heart</button>
                  <button className="group flex items-center gap-1 text-[17px] text-accent" onClick={vr.enter}>
                    <span className="group-hover:underline">Enter VR</span> <ArrowRight size={16} aria-hidden className="transition-transform duration-300 group-hover:translate-x-1" />
                  </button>
                </motion.div>
                {/* shortcuts: small icon pills */}
                <div className="mt-8 flex max-w-[560px] flex-wrap gap-2">
                  {([[Activity, 'Explore the body', go.body], [Droplets, 'Blood circulation', go.circulation], [Footprints, 'Go inside the heart', go.tour],
                    [Stethoscope, 'Complication training', go.newCase], [BookOpenCheck, 'Quiz', () => { useApp.setState({ quiz: null }); useApp.getState().setSheet('quiz'); }],
                    [LineChart, 'Progress', () => useApp.getState().setSheet('progress')]] as const).map(([I, t, fn], i) => (
                    <motion.button key={t} onClick={fn} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, delay: 0.38 + i * 0.05, ease: EASE }}
                      className="group inline-flex h-9 items-center gap-1.5 rounded-pill border border-white/70 bg-white/60 px-3.5 text-[13px] font-medium text-ink-strong shadow-[0_1px_2px_rgba(0,0,0,0.05)] backdrop-blur-md transition-all duration-300 hover:-translate-y-px hover:bg-white hover:text-ink hover:shadow-[0_4px_14px_-6px_rgba(0,0,0,0.18)]">
                      <I size={14} strokeWidth={2} className="text-accent transition-transform duration-300 group-hover:scale-110" aria-hidden /> {t}
                    </motion.button>
                  ))}
                </div>
              </div>
            </motion.div>
            <motion.button style={{ opacity: cue }} onClick={() => jump('intro')} aria-label="Scroll to learn more"
              className="mx-auto mb-7 flex flex-col items-center gap-1 text-[13px] font-medium text-ink-2">
              Scroll to explore <ChevronDown size={18} aria-hidden className="animate-[nudge_1.8s_ease-in-out_infinite]" />
            </motion.button>

            {/* second line, at the chest */}
            <Caption opacity={bOpacity} y={bY}
              title={<><span className="bg-gradient-to-r from-[#c8102e] to-[#2463d6] bg-clip-text text-transparent">Every vessel.</span><br />Every beat.</>}
              text="Red blood leaves the heart, blue blood comes back. Built from real anatomy, not drawings." />
            {/* third line, beside the heart as it lifts out */}
            <Caption opacity={cOpacity} y={cY}
              title={<>Then lift the<br /><span className="bg-gradient-to-r from-[#c8102e] to-[#7a1f5c] bg-clip-text text-transparent">heart out.</span></>}
              text="Still beating, ready to see through, cut open and step inside. Every chamber and valve is a model from Z-Anatomy and BodyParts3D." />
          </div>
        </section>

        <div className="relative">
          {/* ---------------- overview */}
          <section id="intro" className="bg-subtle px-6 pb-28 pt-24 md:pb-36 md:pt-32">
            <div className="mx-auto max-w-[980px] text-center">
              <Reveal><H2>A heart lab you can walk into.</H2></Reveal>
              <Reveal delay={0.08}>
                <Lead className="mx-auto mt-6 max-w-[760px]">
                  CARDIOVERSE is a simulation for learning <span className="text-ink">how the heart works and how its problems are treated</span>. Explore on your own, follow a guided scene, or take a patient from diagnosis to recovery.
                </Lead>
              </Reveal>
            </div>
            <div className="mx-auto mt-16 grid max-w-[1080px] grid-cols-2 gap-y-12 md:grid-cols-4">
              {([[Object.keys(PROCEDURES).length, 'treatments to practise'], [TRAY.length, 'instruments, each explained'], [Object.keys(CASES).length, 'patient cases'], [SCENES.length, 'guided scenes']] as const).map(([n, l], i) => (
                <Reveal key={l} delay={0.06 * i} className="text-center">
                  <p className="text-[56px] font-semibold leading-none tracking-[-0.03em] md:text-[72px]"><Count to={n} /></p>
                  <p className="mt-2 text-[15px] text-ink-2 md:text-[17px]">{l}</p>
                </Reveal>
              ))}
            </div>
          </section>

          {/* ---------------- body */}
          <section id="body" className="overflow-hidden bg-subtle px-6 pb-24 md:pb-32">
            <div className="mx-auto grid max-w-[1180px] items-center gap-10 md:grid-cols-[1fr_1.05fr] md:gap-16">
              <Shot src={img('body')} alt="The whole body with arteries in red and veins in blue, the heart in the chest" className="mx-auto aspect-[4/5] w-full max-w-[480px]" />
              <div>
                <Reveal><Eyebrow>The body</Eyebrow><H2>The whole body. Every vessel.</H2></Reveal>
                <Reveal delay={0.08}>
                  <Lead className="mt-6">
                    Skin, bones, organs, the brain, arteries and veins, each a real model you can turn and peel away layer by layer.
                    <span className="text-ink"> Watch red blood leave the heart and blue blood come back with every beat.</span> Click anything to see its name and what it does.
                  </Lead>
                </Reveal>
                <Reveal delay={0.14} className="mt-8 flex flex-wrap gap-x-8 gap-y-3">
                  <TextLink onClick={go.body}>Explore the body</TextLink>
                  <TextLink onClick={go.circulation}>Watch the circulation</TextLink>
                </Reveal>
              </div>
            </div>
          </section>

          {/* ---------------- heart */}
          <section id="heart" className="bg-surface px-6 py-24 md:py-32">
            <div className="mx-auto max-w-[1180px]">
              <div className="mx-auto max-w-[820px] text-center">
                <Reveal><Eyebrow>The heart</Eyebrow><H2>See through it. Cut it open. Step inside.</H2></Reveal>
                <Reveal delay={0.08}>
                  <Lead className="mt-6">Zoom in and the beating heart rises out of the chest. Look through its walls, slice it into echo views, pull it apart, or <span className="text-ink">ride the blood through all four chambers</span>.</Lead>
                </Reveal>
              </div>
              <div className="mt-14 grid gap-5 md:grid-cols-3">
                <Tile wide dark src={img('inside')} k="1–4" t="Go inside" d="Stand in each chamber and watch the valves open and close around you." onClick={go.inside} delay={0} />
                <Tile src={img('xray')} k="X" t="X-ray" d="Look through the wall: red blood on the left, blue on the right." onClick={go.xray} delay={0.06} />
                <Tile src={img('slice')} k="C" t="Slice" d="Cut it open into the echo views: four-chamber, long axis, short axis, valves." onClick={go.slice} delay={0} />
                <Tile src={img('explode')} k="U" t="Exploded view" d="Chambers and great vessels pull apart, labelled, then click back together." onClick={go.explode} delay={0.06} />
                <Reveal delay={0.12} className="flex flex-col rounded-card bg-subtle p-7">
                  <p className="text-[13px] font-semibold text-ink-2">Guided scenes</p>
                  <h3 className="mt-1 text-[24px] font-semibold leading-tight">Step through it, one idea at a time.</h3>
                  <div className="mt-5 flex flex-wrap gap-2">
                    {SCENES.map((sc) => <button key={sc.id} className="chip !bg-surface hover:!bg-raised" onClick={() => go.scene(sc.id)}>{sc.title}</button>)}
                  </div>
                  <div className="mt-auto pt-6"><TextLink onClick={go.tour}>Take the blood tour</TextLink></div>
                </Reveal>
              </div>
            </div>
          </section>

          {/* ---------------- training */}
          <section id="training" className="bg-black px-6 py-24 text-white md:py-36">
            <div className="mx-auto max-w-[1180px]">
              <div className="mx-auto max-w-[860px] text-center">
                <Reveal><Eyebrow dark>Complication training</Eyebrow><H2>Diagnose. Decide. Treat.</H2></Reveal>
                <Reveal delay={0.08}>
                  <Lead dark className="mt-6">
                    Every case starts with a patient: their story, a live ECG, blood pressure and oxygen. Find the problem, choose the treatment and carry it out step by step with real instruments.
                    <span className="text-white"> Take the wrong tool or push too far and complications happen.</span> A debrief shows what went well.
                  </Lead>
                </Reveal>
              </div>
              <Device />
              <div className="mx-auto mt-16 max-w-[980px]">
                <Reveal><h3 className="text-center text-[24px] font-semibold md:text-[28px]">{TREATMENTS.length} treatments to practise</h3></Reveal>
                {([['Catheter and bedside', TREATMENTS.filter(([id]) => !OPEN_SURGERY.has(id))], ['Open-heart surgery', TREATMENTS.filter(([id]) => OPEN_SURGERY.has(id))]] as const).map(([g, list], gi) => (
                  <Reveal key={g} delay={0.06 * gi} className="mt-8 text-center">
                    <p className="mb-3 text-[14px] font-semibold text-[#86868b]">{g}</p>
                    <div className="flex flex-wrap justify-center gap-2">
                      {list.map(([id, name]) => (
                        <button key={id} onClick={() => go.practise(id)} title={`For ${CONDITIONS[TREATMENT_FOR[id]].name.toLowerCase()}. Opens a guided practice run.`}
                          className="group inline-flex min-h-10 items-center gap-1.5 rounded-pill bg-white/10 px-4 text-[15px] font-medium text-white transition-colors duration-300 hover:bg-white/20">
                          {short(name)} <ArrowUpRight size={14} aria-hidden className="opacity-0 transition-all duration-300 group-hover:opacity-80" />
                        </button>
                      ))}
                    </div>
                  </Reveal>
                ))}
                <Reveal delay={0.1} className="mt-12 flex justify-center">
                  <button className="pill pill-primary !min-h-12 !bg-[#0071e3] !px-7 !text-[17px] hover:!bg-[#0077ed]" onClick={go.newCase}>Start a patient case</button>
                </Reveal>
              </div>
            </div>
          </section>

          {/* ---------------- instruments */}
          <section id="instruments" className="overflow-hidden bg-subtle py-24 md:py-32">
            <div className="mx-auto grid max-w-[1180px] items-center gap-12 px-6 md:grid-cols-2 md:gap-16">
              <div>
                <Reveal><Eyebrow>Instruments</Eyebrow><H2>{TRAY.length} instruments. Each one explained.</H2></Reveal>
                <Reveal delay={0.08}>
                  <Lead className="mt-6">
                    From the guidewire to the Watchman plug, every instrument has a card: <span className="text-ink">what it is, how it works and how to use it here</span>, with a 3D close-up you can turn. Pick up the probe to name any part without losing a mark.
                  </Lead>
                </Reveal>
                <Reveal delay={0.14} className="mt-8"><TextLink onClick={() => useApp.getState().openToolCard('sheath')}>Open the tool cards</TextLink></Reveal>
              </div>
              <Reveal delay={0.06}>
                <div className="relative mx-auto max-w-[520px]">
                  <Shot src={img('toolcard')} alt="Tool card for the mitral clip: a 3D close-up with what it is, how it works and how to use it" className="aspect-[860/880] overflow-hidden rounded-[22px] shadow-[0_30px_80px_-30px_rgba(0,0,0,0.35)]" drift={18} zoom={false} w={860} h={880} />
                </div>
              </Reveal>
            </div>
            <Marquee items={TRAY.map((t) => TOOLS[t].name)} />
          </section>

          {/* ---------------- VR */}
          <section id="vr" className="bg-surface px-6 py-24 md:py-32">
            <div className="mx-auto max-w-[1180px]">
              <div className="mx-auto max-w-[860px] text-center">
                <Reveal><Eyebrow>Virtual reality</Eyebrow><H2>Step inside with Meta&nbsp;Quest&nbsp;3.</H2></Reveal>
                <Reveal delay={0.08}>
                  <Lead className="mt-6">Built on WebXR, so it runs in the headset's browser with nothing to install. <span className="text-ink">Grab the heart with either hand, pull it bigger with two</span>, pick instruments from a tray at your side and walk around the patient.</Lead>
                </Reveal>
              </div>
              <Reveal delay={0.1} className="mt-14">
                <div className="overflow-hidden rounded-[28px] bg-subtle">
                  <Shot src={img('vr')} alt="In the headset: the heart on its stand, the X-ray and the monitor, and the 3D instrument tray beside you" className="mx-auto aspect-[1220/960] max-h-[640px]" drift={20} zoom={false} />
                </div>
              </Reveal>
              <div className="mt-10 grid gap-5 md:grid-cols-4">
                {([[Hand, 'Grab and resize', 'Either hand moves the heart; both hands make it bigger or smaller.'], [Pointer, 'Point and pick', 'Aim at a button, a zone on the heart or an instrument, then pull the trigger or pinch.'],
                  [Move3d, 'Walk around', 'Teleport and snap turn with the thumbsticks, or just step around it.'], [ScanLine, 'Hands or controllers', 'Works with Quest controllers or hand tracking.']] as const).map(([I, t, d], i) => (
                  <Reveal key={t} delay={0.05 * i} className="rounded-card bg-subtle p-6">
                    <I size={22} className="text-accent" aria-hidden />
                    <p className="mt-3 text-[17px] font-semibold">{t}</p>
                    <p className="mt-1 text-[15px] leading-snug text-ink-2">{d}</p>
                  </Reveal>
                ))}
              </div>
              <div className="mt-16 grid gap-6 md:grid-cols-[1.25fr_1fr]">
                <Reveal className="rounded-card bg-subtle p-7 md:p-9">
                  <p className="flex items-center gap-2 text-[13px] font-semibold text-ink-2"><Glasses size={16} aria-hidden /> In the headset</p>
                  <ol className="mt-5 space-y-5">
                    <Step n={1} t="Open the Meta Quest Browser." />
                    <Step n={2} t="Go to this address:"><CopyLink /></Step>
                    <Step n={3} t="Press Enter VR at the top of the page." />
                  </ol>
                  <p className="mt-6 text-[13px] leading-snug text-ink-2">Headset support is still being checked on a real Quest; it has been tested in Meta's WebXR emulator.</p>
                </Reveal>
                <Reveal delay={0.08} className="rounded-card bg-subtle p-7 md:p-9">
                  <p className="flex items-center gap-2 text-[13px] font-semibold text-ink-2"><Keyboard size={16} aria-hidden /> No headset? Use the keyboard</p>
                  <dl className="mt-5 grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-3 text-[15px]">
                    {([['X', 'X-ray'], ['C', 'Slice'], ['U', 'Exploded view'], ['1–4', 'Go inside a chamber'], ['N', 'New patient case'], ['?', 'All shortcuts']] as const).map(([k, l]) => (
                      <div key={k} className="contents"><dt><span className="kbd !text-[12px] !leading-[20px]">{k}</span></dt><dd className="text-ink-strong">{l}</dd></div>
                    ))}
                  </dl>
                  <button className="mt-6 inline-flex items-center gap-1 text-[15px] font-medium text-accent hover:underline" onClick={() => useApp.getState().setSheet('help')}><MonitorSmartphone size={16} aria-hidden /> Help and shortcuts</button>
                </Reveal>
              </div>
            </div>
          </section>

          {/* ---------------- learn */}
          <section id="learn" className="bg-subtle px-6 py-24 md:py-32">
            <div className="mx-auto max-w-[1180px]">
              <div className="mx-auto max-w-[820px] text-center">
                <Reveal><Eyebrow>Learn</Eyebrow><H2>Learn it. Then prove it.</H2></Reveal>
              </div>
              <div className="mt-14 grid gap-5 md:grid-cols-2">
                <Reveal className="card flex flex-col p-8 md:p-10">
                  <BookOpenCheck size={26} className="text-accent" aria-hidden />
                  <h3 className="mt-4 text-[28px] font-semibold leading-tight">Quiz</h3>
                  <p className="mt-2 text-[17px] leading-snug text-ink-2">Anatomy, blood flow, heart rhythms, conditions and instruments. Pick a topic, or quiz yourself on any part you click.</p>
                  <div className="mt-auto pt-8"><button className="pill pill-quiet !min-h-11 !text-[15px]" onClick={() => { useApp.setState({ quiz: null }); useApp.getState().setSheet('quiz'); }}>Start a quiz</button></div>
                </Reveal>
                <Reveal delay={0.08} className="card flex flex-col p-8 md:p-10">
                  <LineChart size={26} className="text-accent" aria-hidden />
                  <h3 className="mt-4 text-[28px] font-semibold leading-tight">Progress</h3>
                  <p className="mt-2 text-[17px] leading-snug text-ink-2">Every case and quiz is saved in this browser: time, wrong moves, complications and score. Export it as a CSV for your report.</p>
                  <div className="mt-auto pt-8"><button className="pill pill-quiet !min-h-11 !text-[15px]" onClick={() => useApp.getState().setSheet('progress')}>See progress</button></div>
                </Reveal>
              </div>
            </div>
          </section>

          {/* ---------------- closing */}
          <section className="relative overflow-hidden bg-subtle px-6 pb-28 pt-10 md:pb-36 md:pt-12">
            <Shot src={img('heart')} alt="" className="mx-auto aspect-square w-[260px] md:w-[340px]" drift={40} />
            <div className="mx-auto mt-6 max-w-[820px] text-center">
              <Reveal><H2>Ready to scrub in?</H2></Reveal>
              <Reveal delay={0.08}><Lead className="mt-5">It runs in your browser. No account, nothing to install.</Lead></Reveal>
              <Reveal delay={0.14} className="mt-9 flex flex-wrap items-center justify-center gap-4 md:gap-6">
                <button className="pill pill-primary !min-h-12 !px-7 !text-[17px]" onClick={go.body}>Start simulation</button>
                <button className="pill pill-quiet !min-h-12 !px-6 !text-[17px]" onClick={go.heart}>Open the heart</button>
                <button className="group flex items-center gap-1 text-[17px] text-accent" onClick={vr.enter}>
                  <span className="group-hover:underline">Enter VR</span> <ArrowRight size={16} aria-hidden className="transition-transform duration-300 group-hover:translate-x-1" />
                </button>
              </Reveal>
            </div>
          </section>

          <footer className="border-t border-line/70 bg-subtle px-6 py-10 text-[12px] leading-relaxed text-ink-2">
            <div className="mx-auto flex max-w-[1180px] flex-col gap-4 md:flex-row md:items-start md:justify-between">
              <div className="max-w-[640px] space-y-2">
                <p className="font-semibold text-ink-strong">VR-Based Surgical Complication Training System – Human Heart</p>
                <p>Educational simulation. Not a clinically validated training system, and not medical advice.</p>
                <p>Body and heart models: Z-Anatomy by Gauthier Kervyn (CC BY-SA 4.0), built on BodyParts3D by DBCLS (CC BY 4.0). The adapted models are shared under CC BY-SA 4.0.</p>
              </div>
              <div className="flex flex-wrap gap-x-5 gap-y-2 text-[13px]">
                <button className="hover:text-ink hover:underline" onClick={() => useApp.getState().setSheet('help')}>Help</button>
                <button className="hover:text-ink hover:underline" onClick={() => useApp.getState().setSheet('credits')}>Credits</button>
                <a className="hover:text-ink hover:underline" href="https://github.com/shriharihpattar-creator/VR_BASED_HEART_SURGERY" target="_blank" rel="noreferrer">Source on GitHub</a>
              </div>
            </div>
          </footer>
        </div>
      </Root.Provider>
      <Toast />
    </motion.div>
  );
}

/* ------------------------------------------------------------------ pieces */

/** A line of the opening story, on the left beside the 3D view. */
function Caption({ opacity, y, title, text }: { opacity: MotionValue<number>; y: MotionValue<number>; title: ReactNode; text: string }) {
  return (
    <motion.div style={{ opacity, y }} className="pointer-events-none absolute inset-x-0 bottom-[10vh] mx-auto w-full max-w-[1240px] px-6 md:bottom-auto md:top-1/2 md:-translate-y-1/2 md:px-10">
      <div className="relative max-w-[440px]">
        <div aria-hidden className="absolute -inset-x-6 -bottom-[10vh] -top-16 bg-gradient-to-t from-subtle via-subtle/85 to-transparent md:hidden" />
        <p className="relative text-[40px] font-semibold leading-[1.05] tracking-[-0.02em] md:text-[60px]">{title}</p>
        <p className="relative mt-4 text-[19px] leading-[1.45] text-ink-strong">{text}</p>
      </div>
    </motion.div>
  );
}

/** A small beating dot. */
function Pulse() {
  return (
    <span className="relative inline-flex h-2.5 w-2.5" aria-hidden>
      <span className="absolute inset-0 animate-[beat_0.83s_ease-out_infinite] rounded-full bg-critical/40" />
      <span className="relative h-2.5 w-2.5 rounded-full bg-critical" />
    </span>
  );
}

/** The section bar that slides in under the main bar once the opening has played. */
function SectionBar({ on, active, jump, start }: { on: boolean; active: string; jump: (id: string) => void; start: () => void }) {
  return (
    <AnimatePresence>
      {on && (
        <motion.nav initial={{ y: -52, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -52, opacity: 0 }} transition={{ duration: 0.45, ease: EASE }}
          className="glass fixed inset-x-0 top-11 z-20 h-[52px] border-b border-line/60" aria-label="Sections">
          <div className="mx-auto flex h-full max-w-[1240px] items-center gap-6 px-6">
            <p className="text-[19px] font-semibold tracking-tight">Heart simulator</p>
            <div className="flex-1" />
            <div className="hidden items-center gap-5 md:flex">
              {SECTIONS.map(([id, l]) => (
                <button key={id} onClick={() => jump(id)} className={`text-[13px] transition-colors duration-300 ${active === id ? 'font-semibold text-ink' : 'text-ink-2 hover:text-ink'}`} aria-current={active === id ? 'true' : undefined}>{l}</button>
              ))}
            </div>
            <button className="pill pill-primary !min-h-7 !px-3.5 !text-[12px]" onClick={start}>Start</button>
          </div>
        </motion.nav>
      )}
    </AnimatePresence>
  );
}

/** A picture card in the heart section; clicking it opens that view in the simulator. */
function Tile({ src, t, d, k, onClick, wide, dark, delay }: { src: string; t: string; d: string; k: string; onClick: () => void; wide?: boolean; dark?: boolean; delay: number }) {
  return (
    <Reveal delay={delay} className={wide ? 'md:col-span-2' : ''}>
      <button onClick={onClick} aria-label={`${t}: open it in the simulator`}
        className={`group relative block h-[420px] w-full overflow-hidden rounded-card text-left ${dark ? 'bg-[#3a0d10]' : 'bg-subtle'}`}>
        <img src={src} alt="" loading="lazy" decoding="async" draggable={false}
          className={`absolute inset-0 h-full w-full transition-transform duration-[1200ms] ease-[cubic-bezier(.22,1,.36,1)] group-hover:scale-[1.04] ${wide ? 'object-cover' : 'object-contain pt-24'}`} />
        {dark && <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-black/10 to-transparent" />}
        <div className="relative p-7">
          <p className={`text-[13px] font-semibold ${dark ? 'text-white/70' : 'text-ink-2'}`}>Key <span className={`kbd ${dark ? '!border-white/40 !text-white/80' : ''}`}>{k}</span></p>
          <h3 className={`mt-1 text-[28px] font-semibold leading-tight ${dark ? 'text-white' : ''}`}>{t}</h3>
          <p className={`mt-1 max-w-[340px] text-[15px] leading-snug ${dark ? 'text-white/80' : 'text-ink-2'}`}>{d}</p>
        </div>
        <span className={`absolute bottom-5 right-5 flex h-9 w-9 items-center justify-center rounded-full transition-all duration-500 group-hover:rotate-45 ${dark ? 'bg-white/20 text-white' : 'bg-surface text-ink shadow-card'}`}>
          <ArrowUpRight size={18} aria-hidden className="-rotate-45" />
        </span>
      </button>
    </Reveal>
  );
}

/** The training screenshot, growing into place as it scrolls up. */
function Device() {
  const root = useContext(Root); const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ container: root ?? undefined, target: ref, offset: ['start end', 'center center'] });
  const scale = useTransform(scrollYProgress, [0, 1], [0.86, 1]);
  const opacity = useTransform(scrollYProgress, [0, 0.35], [0, 1]);
  const rx = useTransform(scrollYProgress, [0, 1], [14, 0]);
  return (
    <div ref={ref} className="mx-auto mt-14 max-w-[1080px] [perspective:1600px]">
      <motion.div style={{ scale, opacity, rotateX: rx }} className="overflow-hidden rounded-[22px] border border-white/10 bg-[#1d1d1f] p-1.5 shadow-[0_40px_120px_-40px_rgba(41,151,255,0.35)] md:rounded-[28px] md:p-2">
        <img src={img('procedure')} alt="A Watchman procedure in progress: steps on the left, X-ray and ultrasound, the heart, the monitor and the instrument tray" loading="lazy" decoding="async"
          width={1440} height={860} className="aspect-[1440/860] w-full rounded-[16px] md:rounded-[22px]" />
      </motion.div>
    </div>
  );
}

/** Instrument names sliding past. */
function Marquee({ items }: { items: string[] }) {
  const row = [...items, ...items];
  return (
    <div className="group relative mt-20 overflow-hidden [mask-image:linear-gradient(90deg,transparent,#000_12%,#000_88%,transparent)]" aria-hidden>
      <div className="flex w-max animate-[marquee_60s_linear_infinite] gap-3 group-hover:[animation-play-state:paused]">
        {row.map((n, i) => <span key={i} className="whitespace-nowrap rounded-pill bg-surface px-5 py-2.5 text-[15px] font-medium text-ink-strong shadow-card">{n}</span>)}
      </div>
    </div>
  );
}

function Step({ n, t, children }: { n: number; t: string; children?: ReactNode }) {
  return (
    <li className="flex gap-4">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-ink text-[13px] font-semibold text-white">{n}</span>
      <div className="min-w-0 flex-1 pt-0.5"><p className="text-[17px] font-medium">{t}</p>{children}</div>
    </li>
  );
}

/** This page's address with a copy button, for typing into the headset. */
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
    <div className="mt-2 flex items-center gap-2 rounded-[14px] bg-surface p-1.5 pl-4">
      <code id="vr-url" className="min-w-0 flex-1 truncate text-[14px] text-ink-strong">{url.replace(/^https?:\/\//, '')}</code>
      <button onClick={copy} className="pill pill-quiet !min-h-9 !px-3.5 !text-[13px]" aria-live="polite">
        <AnimatePresence mode="wait" initial={false}>
          <motion.span key={done ? 'y' : 'n'} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.18 }} className="inline-flex items-center gap-1.5">
            {done ? <><Check size={14} aria-hidden /> Copied</> : <><Copy size={14} aria-hidden /> Copy</>}
          </motion.span>
        </AnimatePresence>
      </button>
    </div>
  );
}

/** A short floating message (for example when VR is not available in this browser). */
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
          className="glass fixed bottom-6 left-1/2 z-30 flex w-[min(520px,calc(100vw-32px))] -translate-x-1/2 items-start gap-3 rounded-[20px] p-4 pl-5 shadow-[0_20px_60px_-20px_rgba(0,0,0,0.35)]">
          <Glasses size={20} className="mt-0.5 shrink-0 text-accent" aria-hidden />
          <div className="flex-1"><p className="text-[15px] font-semibold">{toast.t}</p><p className="mt-0.5 text-[14px] leading-snug text-ink-2">{toast.b}</p></div>
          <button className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-ink-2 hover:bg-raised" aria-label="Close" onClick={() => useApp.setState({ toast: null })}><X size={15} /></button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
