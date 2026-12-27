import { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { useApp } from './store';
import { world } from './world';
import { BODY_CAM, BODY_TGT, landingLift } from './Director';
import { ACTS, SECTION_HEART } from '../ui/Landing';

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * Landing page camera. The landing page lifts the real heart out of the body (the Director does the lift
 * from world.landing), and this camera then circles slowly in front of it, swinging a little left and right
 * so the beating heart is always seen from the front. world.landingR sets how close it stands.
 * While the page covers the 3D view, the canvas stops drawing to save power.
 */
export function LandingCamera() {
  const screen = useApp((s) => s.screen);
  // also while the heart is still loading: nothing worth drawing yet, and the free main thread gets the heart in sooner
  const covered = useApp((s) => (s.landingCovered || s.landingStill || s.heartLoad.state === 'loading') && s.screen === 'start' && !s.xr);
  const controls = useThree((s) => s.controls) as unknown as OrbitControlsImpl | null;
  const setFrameloop = useThree((s) => s.setFrameloop);
  const { camera, gl, size } = useThree();
  const v = useMemo(() => ({ cam: new THREE.Vector3(), tgt: new THREE.Vector3(), orbit: new THREE.Vector3(), r: 1.05, spin: 0, seen: 0 }), []);
  const reduce = useMemo(() => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches, []);

  useEffect(() => { setFrameloop(covered ? 'never' : 'always'); }, [covered, setFrameloop]);

  useFrame(({ clock }, dtRaw) => {
    if (screen !== 'start' || !controls || gl.xr.isPresenting || world.directing) return;
    const st = useApp.getState(); const sim = world.sim;
    if (st.space !== 'body' || st.inside || !sim) return;
    const dt = Math.min(dtRaw, 0.1);
    const e = landingLift(world.landingS);
    const narrow = size.width < 900;
    // coming back into view after the page covered it: already in its place, no zoom
    const now = performance.now(), back = now - v.seen > 500; v.seen = now; if (back) v.r = world.landingR * (narrow ? 1.35 : 1);
    v.r += ((world.landingR * (narrow ? 1.35 : 1)) - v.r) * (1 - Math.exp(-dt * 3));
    const t = reduce ? 0 : clock.elapsedTime;
    // the heart turns all the way round, slowly (one turn in ~22 s), and scrolling turns it a further half turn
    v.spin += ((world.landingSpin * Math.PI) - v.spin) * (1 - Math.exp(-dt * 4));
    const yaw = 0.24 + (reduce ? 0 : t * 0.285) + v.spin, pitch = 0.13 + 0.05 * Math.sin(t * 0.11);
    v.orbit.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(v.r).add(sim.HOME.p);
    v.cam.lerpVectors(BODY_CAM, v.orbit, e);
    v.tgt.copy(BODY_TGT).lerp(sim.HOME.p, e);
    const k = back ? 1 : 1 - Math.exp(-dt * 4);
    camera.position.lerp(v.cam, k); controls.target.lerp(v.tgt, k); controls.update();
  });
  return null;
}

/** Where the picture sits on screen: right of the words on the landing page, beside the panels in the simulator. Moves smoothly between the two. */
export function CameraFraming() {
  const { camera, size } = useThree();
  const cur = useMemo(() => ({ x: 0, y: 0, on: false, seen: 0 }), []);
  useFrame((_, dtRaw) => {
    const cam = camera as THREE.PerspectiveCamera;
    const w = size.width, h = size.height; const st = useApp.getState();
    if (st.xr) { if (cur.on) { cam.clearViewOffset(); cam.updateProjectionMatrix(); cur.on = false; } return; }
    let tx: number, ty: number;
    const e = smooth(0, 1, landingLift(world.landingS));
    if (w < 900) { tx = 0; ty = st.screen === 'start' ? 0.2 * h * e : 0; } // phones: the heart above the words
    else if (st.screen === 'start') {
      // the heart is the page's main object: under the words in the first two screens, then beside each section
      const sec = st.landingSection, side = st.landingDark && sec !== 'launch' ? ACTS[st.landingAct].side : sec === 'simulation' ? 'right' : SECTION_HEART[sec]?.side ?? 'center';
      tx = side === 'right' ? -0.23 * w : side === 'left' ? 0.23 * w : 0;
      ty = st.landingDark && sec !== 'launch' ? ACTS[st.landingAct].y * h : sec === 'launch' ? 0.17 * h : 0.02 * h;
    }
    else { tx = 40; ty = st.proc && st.cs?.stage === 'proc' ? 0.06 * h : 0; }
    const now = performance.now(); if (!cur.on || (st.screen === 'start' && now - cur.seen > 500)) { cur.x = tx; cur.y = ty; cur.on = false; } cur.seen = now;
    const k = 1 - Math.exp(-Math.min(dtRaw, 0.1) * 5);
    const nx = cur.x + (tx - cur.x) * k, ny = cur.y + (ty - cur.y) * k;
    const view = cam.view;
    // in the hero the heart scrolls up with the page, locked to it (not smoothed), like a picture on the page
    const ride = st.screen === 'start' && w >= 900 && st.landingSection !== 'simulation' ? world.landingScroll : 0;
    if (!cur.on || Math.abs(nx - cur.x) > 0.01 || Math.abs(ny - cur.y) > 0.01 || !view || view.fullWidth !== w || view.fullHeight !== h || Math.abs((view.offsetY ?? 0) - (ny + ride)) > 0.5) {
      cur.x = nx; cur.y = ny; cur.on = true;
      cam.setViewOffset(w, h, cur.x, cur.y + ride, w, h); cam.updateProjectionMatrix();
    }
  });
  return null;
}
