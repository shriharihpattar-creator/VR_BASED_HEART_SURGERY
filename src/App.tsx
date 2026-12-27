import { Component, Suspense, lazy, useCallback, useEffect, useState, type ReactNode } from 'react';
import { AppBoundary, SceneBoundary, ContextGuard } from './ui/Recover';
import { ComfortRig, ComfortDOM } from './vr/Comfort';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls, PerformanceMonitor } from '@react-three/drei';
import { XR, IfInSessionMode } from '@react-three/xr';
import { xrStore } from './vr/xrStore';
import { HeartView } from './heart/HeartView';
import { BodyView } from './body/BodyView';
import { Director } from './app/Director';
import { VRRig } from './vr/VRRig';
import { Lab, HeadLamp } from './heart/Lab';
import { GlobalBar } from './ui/GlobalBar';
import { Landing } from './ui/Landing';
import { LandingStage } from './app/LandingStage';
import { LandingCamera, CameraFraming } from './app/LandingCamera';
import { AnimatePresence, MotionConfig } from 'framer-motion';
import { SimScreen } from './ui/SimScreen';
import { Sheets } from './ui/Sheets';
import { ToolCardSheet } from './ui/ToolCards';
import { Tray3D } from './vr/Tray3D';
import { QuizSheet, ProgressSheet, SettingsSheet, Guide } from './ui/Learning';
import { useShortcuts } from './ui/useShortcuts';
import { useApp } from './app/store';
import { bus } from './app/bus';
import { world } from './app/world';
import { fadeThen } from './ui/fade';
import { LIGHT, PHONE } from './app/device';
import { Curtain } from './ui/Curtain';
import { Intro } from './ui/Intro';
import { useSuiteRoute } from './surgical-suite/route';

// the Surgical Suite is a separate route, loaded only when opened
const SuiteApp = lazy(() => import('./surgical-suite/SuiteApp'));

/** Picture quality: fixed High or Light, or Automatic (drops resolution and particle counts when frames run slow). */
function Perf() {
  const quality = useApp((s) => s.quality); const setDpr = useThree((s) => s.setDpr);
  const quest = LIGHT;
  const hi = Math.min(2, window.devicePixelRatio || 1);
  // the landing page draws the heart behind text and panels: a lighter resolution keeps its scrolling smooth
  const landing = useApp((s) => s.screen === 'start' && !s.xr);
  const cap = landing ? 1 : hi;
  useEffect(() => {
    if (quality === 'high') { world.detail = 'high'; setDpr(cap); }
    if (quality === 'quest') { world.detail = 'low'; setDpr(1); }
    if (quality === 'auto') { world.detail = quest ? 'low' : 'high'; setDpr(quest ? 1 : cap); }
  }, [quality, setDpr, cap, quest]);
  if (quality !== 'auto') return null;
  // a hidden or unfocused window is throttled by the browser: that is not a slow computer, so it changes nothing
  const watched = () => document.visibilityState === 'visible' && document.hasFocus();
  const low = () => { if (!watched()) return; world.detail = 'low'; setDpr(1); };
  return <PerformanceMonitor flipflops={Infinity} onDecline={low} onIncline={() => { if (!quest && watched()) { world.detail = 'high'; setDpr(cap); } }} />;
}

/** Shows a clear message instead of a blank page when the browser cannot draw 3D (no WebGL). */
class GLBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="fixed inset-0 z-[60] flex items-center justify-center bg-white p-8 text-center" role="alert">
        <div className="card max-w-[520px] p-8">
          <h1 className="text-[24px] font-semibold">3D graphics are switched off in this browser</h1>
          <p className="mt-3 text-[15px] text-ink-strong">CARDIOVERSE needs WebGL. Open it in Chrome or Edge on a computer with graphics turned on
            (Settings → System → Use graphics acceleration), or in the Meta Quest Browser.</p>
        </div>
      </div>
    );
  }
}

function GLMissing(): ReactNode { throw new Error('WebGL unavailable'); }
const hasWebGL = (() => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; } })();

export default function App() { return <><Main /><Intro /><Curtain /></>; }

function Main() {
  const screen = useApp((s) => s.screen);
  // a fresh canvas (new WebGL context) when the 3D view fails or the graphics card resets
  const [gen, setGen] = useState(0); const restart = useCallback(() => setGen((g) => g + 1), []);
  const suite = useSuiteRoute((s) => s.open);
  // on a phone the 3D view is built when the simulator opens (behind the curtain), not under the starting page
  const [stage, setStage] = useState(!PHONE);
  useEffect(() => { if (screen !== 'start') setStage(true); }, [screen]);
  useShortcuts(!suite);
  useEffect(() => bus.on((c) => { if (c.type === 'flash') fadeThen(() => {}, c.color, 60); }), []);

  // while the Suite is open the simulator's canvas is unmounted (one WebGL context; rebuilt on return, as after a context loss)
  if (suite) return (
    <MotionConfig reducedMotion="user">
      <AppBoundary>
        <Suspense fallback={<div className="fixed inset-0 bg-white" />}>
          <SuiteApp onExit={() => useSuiteRoute.getState().closeSuite()} />
        </Suspense>
      </AppBoundary>
    </MotionConfig>
  );

  return (
    <MotionConfig reducedMotion="user">
    <div className="relative h-full w-full">
      <div className="absolute inset-0" role="region" aria-label="3D heart view">
        <GLBoundary>{!hasWebGL ? <GLMissing /> : !stage ? null : <SceneBoundary onRestart={restart}><Canvas key={gen} camera={{ position: [0.35, 1.15, 1.7], fov: 45, near: 0.005, far: 60 }} dpr={[1, 2]}
          gl={{ antialias: true, stencil: true, powerPreference: 'high-performance' }}>
          <XR store={xrStore}>
            <ContextGuard onRestart={restart} />
            <CameraFraming />
            <Perf />
            <IfInSessionMode deny={['immersive-vr', 'immersive-ar']}>
              <OrbitControls makeDefault target={[0, 0.95, -1.05]} enableDamping minDistance={0.12} maxDistance={6} />
            </IfInSessionMode>
            <Lab />
            <HeadLamp />
            <Suspense fallback={null}><HeartView /></Suspense>
            <Tray3D />
            <Suspense fallback={null}><BodyView /></Suspense>
            <Director />
            <LandingCamera />
            <LandingStage />
            <VRRig />
            <ComfortRig />
          </XR>
        </Canvas></SceneBoundary>}</GLBoundary>
      </div>
      <AppBoundary>
      <GlobalBar />
      <ComfortDOM />
      <AnimatePresence>{screen === 'start' && <Landing key="landing" />}</AnimatePresence>
      <AnimatePresence>{screen !== 'start' && <SimScreen key="sim" />}</AnimatePresence>
      <Sheets />
      <ToolCardSheet />
      <QuizSheet />
      <ProgressSheet />
      <SettingsSheet />
      <Guide />
      </AppBoundary>
      <div id="fade" className="pointer-events-none fixed inset-0 z-50 opacity-0 transition-opacity duration-200" aria-hidden />
    </div>
    </MotionConfig>
  );
}
