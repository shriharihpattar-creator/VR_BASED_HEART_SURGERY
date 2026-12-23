import { Component, Suspense, useEffect, type ReactNode } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls, PerformanceMonitor } from '@react-three/drei';
import { XR, IfInSessionMode } from '@react-three/xr';
import * as THREE from 'three';
import { xrStore } from './vr/xrStore';
import { HeartView } from './heart/HeartView';
import { BodyView } from './body/BodyView';
import { Director } from './app/Director';
import { VRRig } from './vr/VRRig';
import { Lab, HeadLamp } from './heart/Lab';
import { GlobalBar } from './ui/GlobalBar';
import { StartScreen } from './ui/StartScreen';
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

/** Picture quality: fixed High or Light, or Automatic (drops resolution and particle counts when frames run slow). */
function Perf() {
  const quality = useApp((s) => s.quality); const setDpr = useThree((s) => s.setDpr);
  const quest = /OculusBrowser|Quest/i.test(navigator.userAgent);
  const hi = Math.min(2, window.devicePixelRatio || 1);
  useEffect(() => {
    if (quality === 'high') { world.detail = 'high'; setDpr(hi); }
    if (quality === 'quest') { world.detail = 'low'; setDpr(1); }
    if (quality === 'auto') { world.detail = quest ? 'low' : 'high'; setDpr(quest ? 1 : hi); }
  }, [quality, setDpr, hi, quest]);
  if (quality !== 'auto') return null;
  // a hidden or unfocused window is throttled by the browser: that is not a slow computer, so it changes nothing
  const watched = () => document.visibilityState === 'visible' && document.hasFocus();
  const low = () => { if (!watched()) return; world.detail = 'low'; setDpr(1); };
  return <PerformanceMonitor flipflops={Infinity} onDecline={low} onIncline={() => { if (!quest && watched()) { world.detail = 'high'; setDpr(hi); } }} />;
}

/** Shows a clear message instead of a blank page when the browser cannot draw 3D (no WebGL). */
class GLBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#f5f5f7] p-8 text-center" role="alert">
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

/** Shifts the picture so the heart sits in the free space beside the panels. */
function CameraFraming() {
  const screen = useApp((s) => s.screen);
  // during a procedure the instrument tray takes the bottom of the screen: lift the picture
  const inProc = useApp((s) => !!s.proc && s.cs?.stage === 'proc');
  const { camera, size } = useThree();
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    const w = size.width, h = size.height;
    if (w < 900) cam.clearViewOffset();
    else if (screen === 'start') cam.setViewOffset(w, h, -0.2 * w, 0.03 * h, w, h);
    else cam.setViewOffset(w, h, 40, inProc ? 0.06 * h : 0, w, h);
    cam.updateProjectionMatrix();
  }, [screen, camera, size, inProc]);
  return null;
}

export default function App() {
  const screen = useApp((s) => s.screen);
  useShortcuts();
  useEffect(() => bus.on((c) => { if (c.type === 'flash') fadeThen(() => {}, c.color, 60); }), []);

  return (
    <div className="relative h-full w-full">
      <div className="absolute inset-0" aria-label="3D heart view">
        <GLBoundary>{!hasWebGL ? <GLMissing /> : <Canvas camera={{ position: [0.35, 1.15, 1.7], fov: 45, near: 0.005, far: 60 }} dpr={[1, 2]}
          gl={{ antialias: true, stencil: true, powerPreference: 'high-performance' }}>
          <XR store={xrStore}>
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
            <VRRig />
          </XR>
        </Canvas>}</GLBoundary>
      </div>
      <GlobalBar />
      {screen === 'start' ? <StartScreen /> : <SimScreen />}
      <Sheets />
      <ToolCardSheet />
      <QuizSheet />
      <ProgressSheet />
      <SettingsSheet />
      <Guide />
      <div id="fade" className="pointer-events-none fixed inset-0 z-50 opacity-0 transition-opacity duration-200" aria-hidden />
    </div>
  );
}
