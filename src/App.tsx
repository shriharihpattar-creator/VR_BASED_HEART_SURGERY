import { Suspense, useEffect } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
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
import { useShortcuts } from './ui/useShortcuts';
import { useApp } from './app/store';
import { bus } from './app/bus';
import { fadeThen } from './ui/fade';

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
        <Canvas camera={{ position: [0.35, 1.15, 1.7], fov: 45, near: 0.005, far: 60 }} dpr={[1, 2]}
          gl={{ antialias: true, stencil: true, powerPreference: 'high-performance' }}>
          <XR store={xrStore}>
            <CameraFraming />
            <IfInSessionMode deny={['immersive-vr', 'immersive-ar']}>
              <OrbitControls makeDefault target={[0, 0.95, -1.05]} enableDamping minDistance={0.12} maxDistance={6} />
            </IfInSessionMode>
            <Lab />
            <HeadLamp />
            <Suspense fallback={null}><HeartView /></Suspense>
            <Suspense fallback={null}><BodyView /></Suspense>
            <Director />
            <VRRig />
          </XR>
        </Canvas>
      </div>
      <GlobalBar />
      {screen === 'start' ? <StartScreen /> : <SimScreen />}
      <Sheets />
      <div id="fade" className="pointer-events-none fixed inset-0 z-50 opacity-0 transition-opacity duration-200" aria-hidden />
    </div>
  );
}
