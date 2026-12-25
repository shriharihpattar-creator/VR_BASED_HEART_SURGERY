// Getting around. Desktop: W A S D (Shift to walk faster) moves you, drag looks around, double-click the floor to
// step there; walls and equipment stop you. VR: teleport (point at the floor), snap turn (angle and seated height
// from the comfort settings). "Enter the theatre" walks you in from the scrub area: a short guided walk on desktop
// (a cut with reduced motion), an instant move in VR (no forced camera motion in the headset).
import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { XROrigin, TeleportTarget, useXRControllerLocomotion, IfInSessionMode } from '@react-three/xr';
import * as THREE from 'three';
import { useComfort } from '../../vr/comfort';
import { slide, walkable, AREAS, type Rect } from './nav';
import { SPAWN } from './theatre';

export const EYE = 1.62;
export const VIEW = {
  scrub: { eye: new THREE.Vector3(SPAWN.scrub[0], EYE, SPAWN.scrub[2]), target: new THREE.Vector3(-1.2, 1.35, 4.3) },
  theatre: { eye: new THREE.Vector3(0.02, EYE, 0.55), target: new THREE.Vector3(0.12, 1.08, -0.6) },
};

type Controls = { target: THREE.Vector3; update: () => void; enabled: boolean } | null;
interface Glide { pts: { eye: THREE.Vector3; target: THREE.Vector3 }[]; t: number; dur: number; done?: () => void }

/** Shared navigation state (outside React). */
export const nav = {
  colliders: [] as Rect[],
  glide: null as Glide | null,
  xrOrigin: null as THREE.Group | null,
  camera: null as THREE.Camera | null,
  controls: null as Controls,
  /** world position of the learner's eyes (desktop camera or VR head) */
  eye: new THREE.Vector3(),
  doorOpen() { return Math.hypot(nav.eye.x + 1.6, nav.eye.z - 3.5) < 1.7 || !!nav.glide; },
};

const reduceMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Walk from the scrub area into the theatre (through the door). */
export function walkIn(done?: () => void) {
  // the VR origin always moves (instantly; no forced motion in the headset), whether or not VR is on right now
  if (nav.xrOrigin) nav.xrOrigin.position.set(SPAWN.theatre[0], nav.xrOrigin.position.y, SPAWN.theatre[2]);
  if (nav.xrOrigin && nav.xrOrigin.userData.presenting) { done?.(); return; }
  const d = VIEW.theatre;
  if (reduceMotion()) { nav.glide = { pts: [d], t: 1, dur: 0.001, done }; return; }
  nav.glide = {
    pts: [
      { eye: new THREE.Vector3(-1.6, EYE, 4.4), target: new THREE.Vector3(-1.6, 1.45, 2.4) },
      { eye: new THREE.Vector3(-1.6, EYE, 2.6), target: new THREE.Vector3(-0.6, 1.3, 0.6) },
      d,
    ], t: 0, dur: 3.2, done,
  };
}

/** Put the desktop camera at a view (no motion). */
export function place(camera: THREE.Camera, controls: Controls, v: { eye: THREE.Vector3; target: THREE.Vector3 }) {
  camera.position.copy(v.eye); if (controls) { controls.target.copy(v.target); controls.update(); }
}

export function DesktopNav({ start }: { start: 'scrub' | 'theatre' }) {
  const { camera, controls, gl } = useThree() as unknown as { camera: THREE.Camera; controls: Controls; gl: THREE.WebGLRenderer };
  const keys = useRef(new Set<string>());
  const from = useRef<{ eye: THREE.Vector3; target: THREE.Vector3 } | null>(null);
  useEffect(() => { nav.camera = camera; nav.controls = controls; place(camera, controls, VIEW[start]); nav.glide = null; }, [camera, controls, start]);
  useEffect(() => {
    const down = (e: KeyboardEvent) => { const t = e.target as HTMLElement | null; if (t && /input|textarea|select/i.test(t.tagName)) return; keys.current.add(e.key.toLowerCase()); };
    const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    const blur = () => keys.current.clear();
    window.addEventListener('keydown', down); window.addEventListener('keyup', up); window.addEventListener('blur', blur);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('blur', blur); };
  }, []);
  useFrame((_, dt) => {
    if (gl.xr.isPresenting) return;
    camera.getWorldPosition(nav.eye);
    const g = nav.glide;
    if (g) {
      if (!from.current) from.current = { eye: camera.position.clone(), target: controls?.target.clone() ?? new THREE.Vector3() };
      g.t = Math.min(1, g.t + dt / g.dur);
      const pts = [from.current, ...g.pts], seg = (pts.length - 1) * (g.t * g.t * (3 - 2 * g.t)), i = Math.min(pts.length - 2, Math.floor(seg)), f = seg - i;
      camera.position.lerpVectors(pts[i].eye, pts[i + 1].eye, f);
      if (controls) { controls.target.lerpVectors(pts[i].target, pts[i + 1].target, f); controls.update(); }
      if (g.t >= 1) { nav.glide = null; from.current = null; g.done?.(); }
      return;
    }
    const k = keys.current; if (!k.size) return;
    const f = (k.has('w') ? 1 : 0) - (k.has('s') ? 1 : 0), r = (k.has('d') ? 1 : 0) - (k.has('a') ? 1 : 0);
    if (!f && !r) return;
    const speed = (k.has('shift') ? 2.2 : 1.2) * dt;
    const fwd = new THREE.Vector3(); camera.getWorldDirection(fwd); fwd.y = 0; fwd.normalize();
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    const mv = fwd.multiplyScalar(f * speed).add(right.multiplyScalar(r * speed));
    const [nx, nz] = slide(camera.position.x, camera.position.z, mv.x, mv.z, nav.colliders, nav.doorOpen());
    const dx = nx - camera.position.x, dz = nz - camera.position.z;
    camera.position.x = nx; camera.position.z = nz;
    if (controls) { controls.target.x += dx; controls.target.z += dz; controls.update(); }
  });
  return null;
}

/** Double-click on the floor: step there (keeping the view direction). */
export function stepTo(p: THREE.Vector3) {
  const camera = nav.camera, controls = nav.controls;
  if (!camera || !walkable(p.x, p.z, nav.colliders, nav.doorOpen())) return false;
  const off = new THREE.Vector3(p.x - camera.position.x, 0, p.z - camera.position.z);
  camera.position.add(off); if (controls) { controls.target.add(off); controls.update(); }
  return true;
}

export function XRNav({ start }: { start: 'scrub' | 'theatre' }) {
  const origin = useRef<THREE.Group>(null);
  const comfort = useComfort();
  const seatedY = comfort.seated ? comfort.seatedOffset : 0;
  useXRControllerLocomotion(origin, false, { type: 'snap', degrees: comfort.snapDeg, deadZone: 0.6 }, 'left');
  const { gl, camera } = useThree();
  useEffect(() => { const o = origin.current; if (!o) return; nav.xrOrigin = o; const s = SPAWN[start]; o.position.set(s[0], seatedY, s[2]); o.rotation.y = 0; return () => { nav.xrOrigin = null; }; }, [start, seatedY]);
  useFrame(() => { const o = origin.current; if (!o) return; o.userData.presenting = gl.xr.isPresenting; if (gl.xr.isPresenting) camera.getWorldPosition(nav.eye); });
  return (
    <>
      <XROrigin ref={origin} />
      <IfInSessionMode allow="immersive-vr">
        <TeleportTarget onTeleport={(p) => { if (origin.current && walkable(p.x, p.z, nav.colliders, nav.doorOpen())) origin.current.position.set(p.x, seatedY, p.z); }}>
          {AREAS.map(([x0, z0, x1, z1]) => (
            <mesh key={`${x0},${z0}`} rotation-x={-Math.PI / 2} position={[(x0 + x1) / 2, 0.003, (z0 + z1) / 2]} pointerEventsType={{ allow: 'teleport' }}>
              <planeGeometry args={[x1 - x0, z1 - z0]} />
              <meshBasicMaterial transparent opacity={0} depthWrite={false} />
            </mesh>
          ))}
        </TeleportTarget>
      </IfInSessionMode>
    </>
  );
}
