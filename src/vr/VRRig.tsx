// VR core: room-scale origin with teleport and snap-turn (angle and seated height from the comfort settings), comfort fades, the wrist menu,
// grabbing and two-hand resizing of the heart, and haptic heartbeats while holding it.
import { useMemo, useRef } from 'react';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { XROrigin, TeleportTarget, useXRControllerLocomotion, useXRInputSourceState, IfInSessionMode } from '@react-three/xr';
import * as THREE from 'three';
import { useApp } from '../app/store';
import { bus } from '../app/bus';
import { world } from '../app/world';
import { engine } from '../engine/engine';
import { fadeState, fadeThen } from '../ui/fade';
import { handOf, pulse } from './haptics';
import { Button3D, Panel3D, grid } from './ui3d';
import { VRPanel, VRMonitor, VRImaging } from './VRPanel';
import { session } from '../procedures/session';
import { xrStore } from './xrStore';
import { useComfort } from './comfort';

export const vrOrigin: { obj: THREE.Group | null } = { obj: null };

/* ------------------------------------------------------------------ grab and resize the heart */
const grabs = new Map<number, { pos: THREE.Vector3; quat: THREE.Quaternion; hand: 'left' | 'right' | 'both' }>();
let one: { offset: THREE.Matrix4 } | null = null;
let two: { d0: number; s0: number; p0: THREE.Vector3; m0: THREE.Vector3 } | null = null;
export const grabState = { holding: () => grabs.size > 0 };

function rootOf() { return world.sim?.root ?? null; }
function startOne() {
  const root = rootOf(); const [g] = [...grabs.values()]; if (!root || !g) return;
  const hand = new THREE.Matrix4().compose(g.pos, g.quat, new THREE.Vector3(1, 1, 1));
  root.updateMatrixWorld(); one = { offset: hand.invert().multiply(root.matrixWorld.clone()) }; two = null;
}
function startTwo() {
  const root = rootOf(); const [a, b] = [...grabs.values()]; if (!root || !a || !b) return;
  two = { d0: a.pos.distanceTo(b.pos), s0: root.scale.x, p0: root.position.clone(), m0: a.pos.clone().add(b.pos).multiplyScalar(0.5) }; one = null;
}

/** Pointer handlers for the heart: only the near "grab" pointer (grip button / hand pinch-grab) moves it. */
export function heartGrabHandlers() {
  const ok = (e: ThreeEvent<PointerEvent>) => e.pointerType === 'grab' && useApp.getState().space === 'heart' && !useApp.getState().inside;
  return {
    onPointerDown: (e: ThreeEvent<PointerEvent>) => {
      if (!ok(e)) return; e.stopPropagation();
      (e.target as unknown as { setPointerCapture?: (id: number) => void }).setPointerCapture?.(e.pointerId);
      const pe = e as unknown as { pointerPosition: THREE.Vector3; pointerQuaternion: THREE.Quaternion };
      grabs.set(e.pointerId, { pos: pe.pointerPosition.clone(), quat: pe.pointerQuaternion.clone(), hand: handOf(e) });
      if (grabs.size === 1) startOne(); else startTwo();
      pulse(handOf(e), 0.6, 40);
    },
    onPointerMove: (e: ThreeEvent<PointerEvent>) => {
      const g = grabs.get(e.pointerId); if (!g) return; e.stopPropagation();
      const pe = e as unknown as { pointerPosition: THREE.Vector3; pointerQuaternion: THREE.Quaternion };
      g.pos.copy(pe.pointerPosition); g.quat.copy(pe.pointerQuaternion);
      const root = rootOf(); if (!root) return;
      if (grabs.size === 1 && one) {
        const m = new THREE.Matrix4().compose(g.pos, g.quat, new THREE.Vector3(1, 1, 1)).multiply(one.offset);
        const s = new THREE.Vector3(); m.decompose(root.position, root.quaternion, s);
      } else if (grabs.size >= 2 && two) {
        const [a, b] = [...grabs.values()];
        const sc = THREE.MathUtils.clamp(two.s0 * (a.pos.distanceTo(b.pos) / Math.max(1e-3, two.d0)), 0.08, 1.2);
        const mid = a.pos.clone().add(b.pos).multiplyScalar(0.5);
        root.scale.setScalar(sc);
        root.position.copy(mid).add(two.p0.clone().sub(two.m0).multiplyScalar(sc / two.s0));
      }
    },
    onPointerUp: (e: ThreeEvent<PointerEvent>) => {
      if (!grabs.delete(e.pointerId)) return; e.stopPropagation();
      if (grabs.size === 1) startOne(); else { one = null; two = null; }
    },
  };
}

/* ------------------------------------------------------------------ rig */
export function VRRig() {
  const origin = useRef<THREE.Group>(null);
  const snapDeg = useComfort((c) => c.snapDeg);
  const seatedY = useComfort((c) => (c.seated ? c.seatedOffset : 0));
  useXRControllerLocomotion(origin, false, { type: 'snap', degrees: snapDeg, deadZone: 0.6 }, 'left');
  const left = useXRInputSourceState('controller', 'left');
  const buzz = useRef(0);
  useFrame((_, dt) => {
    vrOrigin.obj = origin.current;
    // seated mode: raise the view so a seated person sees the scene at standing height
    if (origin.current && origin.current.position.y !== seatedY) origin.current.position.y = seatedY;
    // heartbeat in the hand while holding the heart
    if (grabState.holding() && engine.out.events.includes('qrs')) for (const g of grabs.values()) pulse(g.hand, 0.3, 35);
    // during a procedure the left stick pushes (forward) or pulls (back) the catheter; wall contact buzzes the hand
    const run = session.run;
    const y = left?.gamepad?.['xr-standard-thumbstick']?.yAxis ?? 0;
    session.input.stick = run && !run.done ? -y : 0;
    buzz.current += dt;
    if (run && run.force > 0.2 && buzz.current > 0.12) { buzz.current = 0; pulse('left', Math.min(1, run.force), 60); }
  });
  return (
    <>
      <XROrigin ref={origin} />
      <IfInSessionMode allow="immersive-vr">
        <TeleportTarget onTeleport={(p) => fadeThen(() => { if (origin.current) origin.current.position.set(p.x, seatedY, p.z); })}>
          <mesh rotation-x={-Math.PI / 2} position={[0, 0.002, 0]} name="teleport-floor" pointerEventsType={{ allow: 'teleport' }}>
            <circleGeometry args={[4, 48]} />
            <meshBasicMaterial transparent opacity={0} depthWrite={false} />
          </mesh>
        </TeleportTarget>
        <VRPanel />
        <VRMonitor />
        <VRImaging />
        <WristMenu />
        <VRFade />
      </IfInSessionMode>
    </>
  );
}

/** Black (or white for shocks) sphere around the head that follows the page fade. */
function VRFade() {
  const { camera } = useThree();
  const mesh = useMemo(() => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.3, 24, 16), new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.BackSide, transparent: true, opacity: 0, depthTest: false, depthWrite: false }));
    m.renderOrder = 10000; m.frustumCulled = false; m.raycast = () => {}; return m;
  }, []);
  useFrame((_, dt) => {
    const mat = mesh.material as THREE.MeshBasicMaterial;
    mat.opacity += (fadeState.target - mat.opacity) * Math.min(1, dt / 0.08);
    mat.color.set(fadeState.color);
    mesh.visible = mat.opacity > 0.01;
    camera.getWorldPosition(mesh.position);
  });
  return <primitive object={mesh} />;
}

/** Menu on the left wrist: shown when the left controller is turned towards the face. */
function WristMenu() {
  const left = useXRInputSourceState('controller', 'left');
  const { camera } = useThree();
  const group = useRef<THREE.Group>(null);
  const s = useApp();
  useFrame(() => {
    const g = group.current; const obj = left?.object; if (!g) return;
    if (!obj) { g.visible = false; return; }
    obj.updateWorldMatrix(true, false);
    const p = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3(); obj.matrixWorld.decompose(p, q, sc);
    const head = new THREE.Vector3(); camera.getWorldPosition(head);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
    const toHead = head.clone().sub(p).normalize();
    const look = new THREE.Vector3(); camera.getWorldDirection(look);
    const show = up.dot(toHead) > 0.6 && look.dot(p.clone().sub(head).normalize()) > 0.8;
    g.visible = show;
    if (!show) return;
    g.position.copy(p).addScaledVector(up, 0.07);
    g.lookAt(head);
  });
  const items: [string, () => void, boolean?][] = [
    [s.space === 'body' ? 'Open the heart' : 'Back to body', () => s.setSpace(s.space === 'body' ? 'heart' : 'body')],
    ['Skin', () => s.toggleLayer('skin'), s.layers.skin],
    ['Blood flow', () => (s.space === 'body' ? s.toggleLayer('flow') : s.toggleView('flow')), s.space === 'body' ? s.layers.flow : s.view.flow],
    ['Reset heart', () => bus.emit({ type: 'resetView' })],
    ['Close card', () => s.setPick(null)],
    ['Exit VR', () => void xrStore.getState().session?.end()],
  ];
  const pos = grid(items.length, 2, 0.1, 0.036, -0.105, 0.075, 0.008);
  return (
    <group ref={group} visible={false} name="vr-wrist-menu">
      <Panel3D w={0.23} h={0.18}>
        {items.map(([l, f, on], i) => <Button3D key={l} label={l} active={!!on} w={0.1} h={0.036} position={pos[i]} onPress={f} />)}
      </Panel3D>
    </group>
  );
}
