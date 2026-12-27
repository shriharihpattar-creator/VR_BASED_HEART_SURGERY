// First-person hands in VR. In the Surgical Suite the controllers are drawn as the learner's own hands (bare skin, or
// sterile gloves once they are put on) with a gown sleeve, following the real controller grip pose; with hand tracking
// the tracked hand model is shaded the same way. Outside the Suite the default controller and hand models are used.
// The hands also notice touching the heart (a haptic tap on contact; vibration only, no force feedback).
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { create } from 'zustand';
import { DefaultXRController, DefaultXRHand, XRSpace, useXRInputSourceStateContext } from '@react-three/xr';
import { pulse } from './haptics';

interface Look { suite: boolean; gloves: boolean; gown: boolean; holding: boolean; set: (p: Partial<Look>) => void }
/** What the learner's own body looks like in VR (set by the Surgical Suite and its preparation). */
export const useFirstPerson = create<Look>((set) => ({ suite: false, gloves: false, gown: false, holding: false, set: (p) => set(p) }));
/** Things a hand can touch (world positions and radii), registered by the Suite each frame. */
export const touchables: { name: string; pos: THREE.Vector3; r: number }[] = [];
/** The current world positions of the hands (for tests and touch checks). */
export const handPos: Record<'left' | 'right', THREE.Vector3 | null> = { left: null, right: null };

const SKIN = new THREE.Color('#d6a48a'), GLOVE = new THREE.Color('#e3cfa6'), GOWN = new THREE.Color('#5f93c4');
const POINTERS = { teleportPointer: { clickThresholdMs: 1500 }, rayPointer: { clickThresholdMs: 1500 } };

/** The learner's hand, bare or gloved: the hand of the theatre's characters (relaxed, or closed when the grip or trigger is pulled). Loaded only in the
 *  Suite. */
function GloveModel({ side, gown, mat }: { side: 'left' | 'right'; gown: boolean; mat: THREE.Material }) {
  const [h, setH] = useState<THREE.Object3D[] | null>(null);
  const state = useXRInputSourceStateContext();
  useEffect(() => {
    let on = true;
    void import('../surgical-suite/characters/Team').then((t) => Promise.all([t.loadGloveHand(0.4), t.loadGloveHand(1.3)]).then((m) => m.map(t.copyHand))).then((m) => {
      if (!on) return;
      setH(m.map((o) => {
        const c = o, f = o.userData.f as THREE.Vector3, n = o.userData.n as THREE.Vector3;
        // grip space of the right hand: fingers forward and a little down, palm towards the left
        const B = (a: THREE.Vector3, b: THREE.Vector3) => { const x = a.clone().normalize(), z = b.clone().addScaledVector(x, -b.dot(x)).normalize(); return new THREE.Matrix4().makeBasis(x, new THREE.Vector3().crossVectors(z, x), z); };
        c.quaternion.setFromRotationMatrix(B(new THREE.Vector3(0, -0.35, -1), new THREE.Vector3(-1, 0, 0)).multiply(B(f, n).invert()));
        return c;
      }));
    }).catch(() => { /* only the pointer is shown */ });
    return () => { on = false; };
  }, []);
  useFrame(() => {
    if (!h) return; const gp = (state as unknown as { inputSource?: XRInputSource }).inputSource?.gamepad;
    const closed = Math.max(gp?.buttons[1]?.value ?? 0, gp?.buttons[0]?.value ?? 0) > 0.35; h[0].visible = !closed; h[1].visible = closed;
    for (const o of h) { (o.children[0] as THREE.Mesh).material = mat; if (o.children[1]) o.children[1].visible = gown; }
  });
  if (!h) return null;
  return <group scale={[side === 'left' ? -1 : 1, 1, 1]}>{h.map((o) => <primitive key={o.uuid} object={o} />)}</group>;
}

function useTouch(side: 'left' | 'right', ref: React.RefObject<THREE.Object3D | null>) {
  const inside = useRef<string | null>(null);
  useFrame(() => {
    const o = ref.current; if (!o) return;
    const p = (handPos[side] ??= new THREE.Vector3()); o.getWorldPosition(p);
    const hit = touchables.find((t) => t.pos.distanceTo(p) < t.r) ?? null;
    if (hit && inside.current !== hit.name) pulse(side, 0.45, 30);
    inside.current = hit?.name ?? null;
  });
}

/** Controller: in the Suite, the learner's hand and gown sleeve at the grip pose (with the normal pointers); else default. */
export function SuiteController() {
  const suite = useFirstPerson((s) => s.suite);
  const gloves = useFirstPerson((s) => s.gloves);
  const gown = useFirstPerson((s) => s.gown);
  const holding = useFirstPerson((s) => s.holding);
  const state = useXRInputSourceStateContext('controller');
  const side = state.inputSource.handedness === 'left' ? 'left' : 'right';
  const handMat = useMemo(() => new THREE.MeshStandardMaterial({ roughness: 0.55 }), []);
  handMat.color.copy(gloves ? GLOVE : SKIN); handMat.roughness = gloves ? 0.4 : 0.6;
  const anchor = useRef<THREE.Group>(null);
  useTouch(side, anchor);
  if (!suite) return <DefaultXRController {...POINTERS} />;
  return (
    <>
      <DefaultXRController model={false} {...POINTERS} />
      {state.inputSource.gripSpace && (
        <XRSpace space={state.inputSource.gripSpace}>
          <group ref={anchor} name={`hand-${side}`}>
            {!(holding && side === 'right') && <GloveModel side={side} gown={gown} mat={handMat} />}
          </group>
        </XRSpace>
      )}
    </>
  );
}

/** Tracked hands: the default hand model, shaded as skin or glove in the Suite. */
export function SuiteHand() {
  const suite = useFirstPerson((s) => s.suite);
  const gloves = useFirstPerson((s) => s.gloves);
  const ref = useRef<THREE.Group>(null);
  const state = useXRInputSourceStateContext('hand');
  const side = state.inputSource.handedness === 'left' ? 'left' : 'right';
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ roughness: 0.5 }), []);
  mat.color.copy(gloves ? GLOVE : SKIN);
  useTouch(side, ref);
  useFrame(() => {
    if (!suite || !ref.current) return;
    ref.current.traverse((o) => { const m = o as THREE.SkinnedMesh; if (m.isSkinnedMesh && m.material !== mat) m.material = mat; });
  });
  return <group ref={ref}><DefaultXRHand {...POINTERS} /></group>;
}

/** The learner's gown seen when looking down in VR: a torso that follows the headset (yaw only). */
export function GownBody() {
  const gown = useFirstPerson((s) => s.gown);
  const ref = useRef<THREE.Group>(null);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color: GOWN, roughness: 0.92 }), []);
  const profile = useMemo(() => [[0.0, 0.0], [0.17, 0.0], [0.2, 0.3], [0.19, 0.55], [0.21, 0.72], [0.16, 0.8], [0.06, 0.84]].map(([r, y]) => new THREE.Vector2(r, y)), []);
  useFrame(({ camera }) => {
    const g = ref.current; if (!g) return;
    const p = camera.getWorldPosition(new THREE.Vector3()); const d = camera.getWorldDirection(new THREE.Vector3());
    const yaw = Math.atan2(d.x, d.z);
    g.position.set(p.x - Math.sin(yaw) * 0.06, p.y - 1.08, p.z - Math.cos(yaw) * 0.06);
    g.rotation.y = yaw;
  });
  if (!gown) return null;
  return <group ref={ref}><mesh material={mat} scale={[1, 1, 0.62]}><latheGeometry args={[profile, 24]} /></mesh></group>;
}
