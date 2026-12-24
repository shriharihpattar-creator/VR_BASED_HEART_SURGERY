import { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { useApp } from './store';
import { world } from './world';
import { BODY_CAM, BODY_TGT, HEART_CAM, HEART_TGT } from './Director';

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * Landing page camera. As the opening section scrolls, the camera glides from the whole body to the
 * chest, then pulls back while the heart lifts out of the body (the Director lifts it from the same
 * smoothed scroll), ending on the usual heart view. While the page has scrolled past the
 * opening (the 3D view is covered), the canvas stops drawing to save power.
 */
export function LandingCamera() {
  const screen = useApp((s) => s.screen);
  const covered = useApp((s) => s.landingCovered && s.screen === 'start' && !s.xr);
  const controls = useThree((s) => s.controls) as unknown as OrbitControlsImpl | null;
  const setFrameloop = useThree((s) => s.setFrameloop);
  const { camera, gl } = useThree();
  const v = useMemo(() => ({ cam: new THREE.Vector3(), tgt: new THREE.Vector3(), c1: new THREE.Vector3(), heart: new THREE.Vector3(0.0, 1.3, -1.0) }), []);
  const reduce = useMemo(() => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches, []);

  useEffect(() => { setFrameloop(covered ? 'never' : 'always'); }, [covered, setFrameloop]);

  useFrame(({ clock }, dtRaw) => {
    if (screen !== 'start' || !controls || gl.xr.isPresenting || world.directing) return;
    const st = useApp.getState();
    if (st.space !== 'body' || st.inside) return;
    if (world.heartAt) v.heart.fromArray(world.heartAt);
    const p = world.landingS; // already 0 with reduced motion (the landing page passes no scroll)
    const e1 = smooth(0.02, 0.3, p), e2 = smooth(0.3, 0.62, p);
    // whole body -> close in front of the chest -> back out to the heart view as the heart rises
    v.c1.set(v.heart.x + 0.17, v.heart.y + 0.06, v.heart.z + 0.62);
    v.cam.lerpVectors(BODY_CAM, v.c1, e1).lerp(HEART_CAM, e2);
    v.tgt.copy(BODY_TGT).lerp(v.heart, e1).lerp(HEART_TGT, e2);
    // a slow drift so the picture is never quite still
    if (!reduce) { const t = clock.elapsedTime * 0.18; v.cam.x += Math.sin(t) * 0.06 * (1 - 0.5 * e1); v.cam.y += Math.sin(t * 0.7) * 0.015; }
    const k = 1 - Math.exp(-Math.min(dtRaw, 0.1) * 7);
    camera.position.lerp(v.cam, k); controls.target.lerp(v.tgt, k); controls.update();
  });
  return null;
}

/** Where the picture sits on screen: right of the text on the landing page, beside the panels in the simulator. Moves smoothly between the two. */
export function CameraFraming() {
  const { camera, size } = useThree();
  const cur = useMemo(() => ({ x: 0, y: 0, on: false }), []);
  useFrame((_, dtRaw) => {
    const cam = camera as THREE.PerspectiveCamera;
    const w = size.width, h = size.height; const st = useApp.getState();
    if (st.xr) { if (cur.on) { cam.clearViewOffset(); cam.updateProjectionMatrix(); cur.on = false; } return; }
    let tx: number, ty: number;
    const pS = world.landingS;
    if (w < 900) {
      // phones and narrow windows: no side panels; on the landing page the body sits low under the words,
      // and the lifted heart sits high above the caption
      tx = 0; ty = st.screen === 'start' ? h * (-0.16 * (1 - smooth(0.02, 0.3, pS)) + 0.12 * smooth(0.3, 0.62, pS)) : 0;
    } else if (st.screen === 'start') { const e = smooth(0.05, 0.3, pS); tx = -w * (0.2 - 0.06 * e); ty = 0.03 * h * (1 - e); }
    else { tx = 40; ty = st.proc && st.cs?.stage === 'proc' ? 0.06 * h : 0; }
    if (!cur.on) { cur.x = tx; cur.y = ty; }
    const k = 1 - Math.exp(-Math.min(dtRaw, 0.1) * 5);
    const nx = cur.x + (tx - cur.x) * k, ny = cur.y + (ty - cur.y) * k;
    const view = cam.view;
    if (!cur.on || Math.abs(nx - cur.x) > 0.01 || Math.abs(ny - cur.y) > 0.01 || !view || view.fullWidth !== w || view.fullHeight !== h) {
      cur.x = nx; cur.y = ny; cur.on = true;
      cam.setViewOffset(w, h, cur.x, cur.y, w, h); cam.updateProjectionMatrix();
    }
  });
  return null;
}
