import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useXRInputSourceState } from '@react-three/xr';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { useApp } from './store';
import { bus } from './bus';
import { world } from './world';
import { BODY_POS } from '../body/BodyScene';

// the heart sits just above the pedestal (apex about 4 cm over its rim); the camera looks slightly down at it
const HEART_CAM = new THREE.Vector3(0.24, 1.42, 0.32), HEART_TGT = new THREE.Vector3(0, 1.12, -0.7);
export const BODY_TGT = new THREE.Vector3(0, 0.98, BODY_POS.z), BODY_CAM = new THREE.Vector3(0.3, 1.12, BODY_POS.z + 2.35);
const anchor = new THREE.Object3D(); anchor.position.copy(BODY_POS); anchor.updateMatrixWorld();
const DUR = 1.5;   // body ↔ heart and landing → simulator: long enough to follow, short enough not to wait
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const sstep = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Landing page scroll (0 to 1) to how far the heart has lifted out of the body. */
export const landingLift = (p: number) => sstep(0.3, 0.62, p);
export { HEART_CAM, HEART_TGT };

/** Moves between the body and the heart: lifts the heart out of the chest, fades the body, flies the camera. */
export function Director() {
  const space = useApp((s) => s.space);
  const { camera, gl } = useThree();
  const controls = useThree((s) => s.controls) as unknown as OrbitControlsImpl | null;
  const anim = useRef<null | { t: number; k0: number; k1: number; cam0: THREE.Vector3; tgt0: THREE.Vector3; cam1: THREE.Vector3; tgt1: THREE.Vector3; p0: THREE.Vector3; q0: THREE.Quaternion; s0: number }>(null);
  const shown = useRef<string | null>(null);
  const framed = useRef(false);

  // first time the desktop camera controls exist: frame the current space without animating
  useEffect(() => {
    if (!controls || framed.current || gl.xr.isPresenting) return;
    framed.current = true;
    const body = useApp.getState().space === 'body';
    camera.position.copy(body ? BODY_CAM : HEART_CAM); controls.target.copy(body ? BODY_TGT : HEART_TGT); controls.update();
  }, [controls, camera, gl]);

  useEffect(() => {
    const body = space === 'body';
    if (controls) {
      controls.minDistance = body ? 0.12 : 0.06; controls.maxDistance = body ? 6 : 3;
      (controls as unknown as { zoomToCursor: boolean }).zoomToCursor = true;
      controls.zoomSpeed = body ? 1 : 1.6;
    }
    if (shown.current === null) { shown.current = space; world.transition = body ? 0 : 1; return; }
    if (shown.current === space) return;
    shown.current = space;
    const sim = world.sim;
    anim.current = {
      t: 0, k0: world.transition, k1: space === 'heart' ? 1 : 0,
      cam0: camera.position.clone(), tgt0: controls ? controls.target.clone() : HEART_TGT.clone(),
      cam1: space === 'heart' ? HEART_CAM : BODY_CAM, tgt1: space === 'heart' ? HEART_TGT : BODY_TGT,
      p0: sim ? sim.root.position.clone() : new THREE.Vector3(), q0: sim ? sim.root.quaternion.clone() : new THREE.Quaternion(), s0: sim ? sim.root.scale.x : 1,
    };
  }, [space, camera, controls, gl]);

  // back to the whole body, from wherever the camera and the heart are (also used when leaving the landing page,
  // whose scroll may have lifted the heart part of the way out)
  const toBody = () => {
    if (gl.xr.isPresenting || !controls) return;
    anim.current = { t: 0, k0: world.transition, k1: 0, cam0: camera.position.clone(), tgt0: controls.target.clone(), cam1: BODY_CAM, tgt1: BODY_TGT,
      p0: world.sim?.root.position.clone() ?? new THREE.Vector3(), q0: world.sim?.root.quaternion.clone() ?? new THREE.Quaternion(), s0: world.sim?.root.scale.x ?? 1 };
  };
  useEffect(() => bus.on((c) => { if (c.type === 'resetView' && useApp.getState().space === 'body') toBody(); }));
  const screen = useApp((s) => s.screen);
  const lastScreen = useRef(screen);
  useEffect(() => {
    const was = lastScreen.current; lastScreen.current = screen;
    if (was === 'start' && screen !== 'start' && useApp.getState().space === 'body' && !anim.current) toBody();
  });

  useFrame((_, dtRaw) => {
    world.frames++;
    const sim = world.sim, body = world.body; if (!sim) return;
    const dt = Math.min(dtRaw, 0.25);
    // landing page: a smoothed copy of the scroll, so wheel notches turn into one gliding move
    const onLanding = useApp.getState().screen === 'start' && !gl.xr.isPresenting;
    world.landingS += ((onLanding ? world.landing : 0) - world.landingS) * (1 - Math.exp(-dt * 5));
    const bp = sim.bodyPose(anchor);
    if (bp) world.heartAt = [bp.p.x, bp.p.y, bp.p.z];
    const a = anim.current;
    world.directing = !!a;
    if (a) {
      a.t = Math.min(1, a.t + dt / DUR); const e = ease(a.t);
      world.transition = a.k0 + (a.k1 - a.k0) * e;
      if (bp && !useApp.getState().inside) {
        const toHeart = a.k1 > 0.5; // where the heart is going (also when it is already there, as after the landing page lifted it)
        const tp = toHeart ? sim.HOME.p : bp.p, tq = toHeart ? sim.HOME.q : bp.q, ts = toHeart ? sim.HOME.s : bp.s;
        if (a.k1 === a.k0) { sim.root.position.copy(tp); sim.root.quaternion.copy(tq); sim.root.scale.setScalar(ts); }
        else {
          sim.root.position.lerpVectors(a.p0, tp, e);
          sim.root.quaternion.slerpQuaternions(a.q0, tq, e);
          sim.root.scale.setScalar(Math.exp(Math.log(a.s0) + (Math.log(ts) - Math.log(a.s0)) * e));
        }
      }
      if (!gl.xr.isPresenting && controls) {
        camera.position.lerpVectors(a.cam0, a.cam1, e); controls.target.lerpVectors(a.tgt0, a.tgt1, e); controls.update();
      }
      if (a.t >= 1) anim.current = null;
    } else if (useApp.getState().space === 'body' && bp && !useApp.getState().inside) {
      // on the landing page the scroll lifts the heart out of the chest, exactly as zooming in does
      const lift = onLanding ? landingLift(world.landingS) : 0;
      world.transition = lift;
      if (lift <= 0) { sim.root.position.copy(bp.p); sim.root.quaternion.copy(bp.q); sim.root.scale.setScalar(bp.s); }
      else {
        const e = ease(lift);
        sim.root.position.lerpVectors(bp.p, sim.HOME.p, e);
        sim.root.quaternion.slerpQuaternions(bp.q, sim.HOME.q, e);
        sim.root.scale.setScalar(Math.exp(Math.log(bp.s) + (Math.log(sim.HOME.s) - Math.log(bp.s)) * e));
      }
    }
    const k = world.transition;
    body?.setFade(1 - THREE.MathUtils.smoothstep(k, 0.05, 0.75));
    const L = useApp.getState().layers;
    sim.root.visible = L.heart || k > 0.02;
  });

  return (
    <>
      <PickMarker />
      <VRButtons />
      <InfoPanel3D />
    </>
  );
}

/** A small blue dot where the picked part was clicked. */
function PickMarker() {
  const pick = useApp((s) => s.pick);
  const mesh = useMemo(() => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshBasicMaterial({ color: 0x0a84ff, depthTest: false, transparent: true, opacity: 0.95 }));
    m.renderOrder = 999; m.visible = false; m.raycast = () => {}; return m;
  }, []);
  const ring = useMemo(() => {
    const m = new THREE.Mesh(new THREE.RingGeometry(1.6, 2.1, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true, opacity: 0.9, side: THREE.DoubleSide }));
    m.renderOrder = 998; m.visible = false; m.raycast = () => {}; return m;
  }, []);
  const { camera } = useThree();
  useFrame(({ clock }) => {
    const on = !!pick && !useApp.getState().inside;
    mesh.visible = ring.visible = on; if (!on || !pick) return;
    mesh.position.fromArray(pick.at); ring.position.copy(mesh.position);
    const cp = new THREE.Vector3(); camera.getWorldPosition(cp);
    const d = cp.distanceTo(mesh.position); const s = d * 0.0045 * (1 + 0.15 * Math.sin(clock.elapsedTime * 4));
    mesh.scale.setScalar(s); ring.scale.setScalar(s); ring.lookAt(cp);
  });
  return <><primitive object={mesh} /><primitive object={ring} /></>;
}

/** Quest controller buttons: A = heart/body, B = close details, X = skin, Y = blood flow. */
function VRButtons() {
  const right = useXRInputSourceState('controller', 'right');
  const left = useXRInputSourceState('controller', 'left');
  const prev = useRef<Record<string, boolean>>({});
  useFrame(() => {
    const read = (c: typeof right, id: string) => c?.gamepad?.[id]?.state === 'pressed';
    const edge = (key: string, now: boolean) => { const was = prev.current[key]; prev.current[key] = now; return now && !was; };
    const s = useApp.getState();
    if (edge('a', read(right, 'a-button'))) s.setSpace(s.space === 'body' ? 'heart' : 'body');
    if (edge('b', read(right, 'b-button'))) s.setPick(null);
    if (edge('x', read(left, 'x-button'))) s.toggleLayer('skin');
    if (edge('y', read(left, 'y-button'))) s.toggleLayer('flow');
  });
  return null;
}

/** In the headset, the details card floats next to the picked part (HTML cards are not visible in VR). */
function InfoPanel3D() {
  const pick = useApp((s) => s.pick);
  const { gl, camera } = useThree();
  const { mesh, canvas, tex } = useMemo(() => {
    const canvas = document.createElement('canvas'); canvas.width = 1024; canvas.height = 640;
    const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.2625), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false }));
    mesh.renderOrder = 1000; mesh.visible = false; mesh.raycast = () => {};
    return { mesh, canvas, tex };
  }, []);
  useEffect(() => {
    if (!pick) return;
    let alive = true;
    import('../ui/partText').then(({ partSummary }) => partSummary(pick)).then((sum) => {
      if (!alive) return;
      const g = canvas.getContext('2d')!; g.clearRect(0, 0, 1024, 640);
      g.fillStyle = 'rgba(255,255,255,0.96)'; g.beginPath(); g.roundRect(0, 0, 1024, 640, 48); g.fill();
      g.fillStyle = '#6e6e73'; g.font = '600 30px Inter, system-ui, sans-serif'; g.fillText(pick.system.toUpperCase(), 52, 78);
      g.fillStyle = '#1d1d1f'; g.font = '600 52px Inter, system-ui, sans-serif'; g.fillText(pick.name.slice(0, 34), 52, 140);
      g.font = '400 30px Inter, system-ui, sans-serif'; g.fillStyle = '#424245';
      const words = sum.split(' '); let line = '', y = 200;
      for (const w of words) { if (g.measureText(line + w).width > 920) { g.fillText(line, 52, y); y += 42; line = ''; if (y > 560) break; } line += w + ' '; }
      if (y <= 560) g.fillText(line, 52, y);
      g.fillStyle = '#0066cc'; g.font = '600 26px Inter, system-ui, sans-serif'; g.fillText('A: heart / body    B: close', 52, 612);
      tex.needsUpdate = true;
    });
    return () => { alive = false; };
  }, [pick, canvas, tex]);
  useFrame(() => {
    const on = !!pick && gl.xr.isPresenting; mesh.visible = on; if (!on || !pick) return;
    const head = new THREE.Vector3(); camera.getWorldPosition(head);
    const p = new THREE.Vector3().fromArray(pick.at); const toHead = head.clone().sub(p).normalize();
    const side = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), toHead).normalize();
    mesh.position.copy(p).addScaledVector(toHead, 0.25).addScaledVector(side, 0.25).add(new THREE.Vector3(0, 0.08, 0));
    mesh.lookAt(head);
  });
  return <primitive object={mesh} />;
}
