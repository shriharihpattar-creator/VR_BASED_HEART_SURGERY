// The preparation station: a trolley beside the learner with a cap, a mask, alcohol hand rub, a sterile gown pack and
// sterile gloves. Take each item (click it, or grip / trigger it in VR) in order; it is "put on" (it moves to you) and
// the checklist ticks it off. In VR the learner's hands and gown change as they are put on (vr/gloves.tsx).
// The camera turns to the trolley on the desktop while preparing. Educational simulation.
import { pbr } from '../../app/pbr';
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { PREP } from '../environment/theatre';
import { useSuite } from '../app/store';
import { handOf } from '../../vr/haptics';
import { PREP_ORDER, type Hand, type PrepItem } from '../types';

const PREP_STAGES = ['PREP_CAP_MASK', 'SCRUB', 'GOWN_GLOVE'];
const SLOT: Record<PrepItem, [number, number, number]> = {
  cap: [PREP.x - 0.27, PREP.y + 0.03, PREP.z], mask: [PREP.x - 0.13, PREP.y + 0.012, PREP.z],
  rub: [PREP.x + 0.0, PREP.y + 0.09, PREP.z - 0.1], gown: [PREP.x + 0.14, PREP.y + 0.035, PREP.z + 0.05], gloves: [PREP.x + 0.29, PREP.y + 0.012, PREP.z],
};

function Item({ item }: { item: PrepItem }) {
  const done = useSuite((s) => s.prep[item]);
  const stage = useSuite((s) => s.stage);
  const ref = useRef<THREE.Group>(null);
  const fly = useRef<number | null>(null);
  const { camera } = useThree();
  const mats = useMemo(() => ({
    cap: new THREE.MeshStandardMaterial({ color: '#6fa8dc', ...pbr('cloth'), roughness: 1 }),
    mask: new THREE.MeshStandardMaterial({ color: '#9cc9ec', ...pbr('cloth'), roughness: 1 }),
    white: new THREE.MeshStandardMaterial({ color: '#f4f6f8', ...pbr('plastic'), roughness: 1 }),
    red: new THREE.MeshStandardMaterial({ color: '#c62828', ...pbr('plastic'), roughness: 1 }),
    gown: new THREE.MeshStandardMaterial({ color: '#5f93c4', ...pbr('cloth'), roughness: 1 }),
    glove: new THREE.MeshStandardMaterial({ color: '#e3cfa6', ...pbr('latex'), roughness: 1 }),
    paper: new THREE.MeshStandardMaterial({ color: '#ffffff', ...pbr('cloth'), roughness: 1 }),
  }), []);
  useEffect(() => { if (done && fly.current === null) fly.current = performance.now(); if (!done) { fly.current = null; if (ref.current) { ref.current.visible = true; ref.current.position.set(...SLOT[item]); } } }, [done, item]);
  useFrame(() => {
    const g = ref.current; if (!g || fly.current === null) return;
    const k = Math.min(1, (performance.now() - fly.current) / 600);
    const to = camera.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, -0.25, 0));
    g.position.lerpVectors(new THREE.Vector3(...SLOT[item]), to, k * k);
    g.scale.setScalar(1 - 0.7 * k);
    g.visible = k < 1;
  });
  const take = (e: ThreeEvent<PointerEvent>) => {
    if (!PREP_STAGES.includes(useSuite.getState().stage) || useSuite.getState().prep[item]) return;
    e.stopPropagation();
    const hand: Hand = e.pointerType === 'mouse' ? 'mouse' : (handOf(e) as Hand);
    useSuite.getState().don(item, hand);
  };
  const show = PREP_STAGES.includes(stage) || stage === 'TEAM_BRIEFING' || stage === 'ENTRY';
  return (
    <group ref={ref} position={SLOT[item]} visible={show} name={`prep-${item}`} onPointerDown={take}>
      {item === 'cap' && <mesh material={mats.cap} scale={[1, 0.35, 1]}><sphereGeometry args={[0.075, 20, 12]} /></mesh>}
      {item === 'mask' && (
        <group>
          <mesh material={mats.mask}><boxGeometry args={[0.17, 0.01, 0.09]} /></mesh>
          {[-1, 1].map((s) => <mesh key={s} material={mats.white} position={[s * 0.1, 0.004, 0]} rotation-x={Math.PI / 2}><torusGeometry args={[0.028, 0.002, 6, 20]} /></mesh>)}
        </group>
      )}
      {item === 'rub' && (
        <group>
          <mesh material={mats.white}><cylinderGeometry args={[0.035, 0.038, 0.17, 20]} /></mesh>
          <mesh material={mats.red} position={[0, 0.0, 0.036]}><boxGeometry args={[0.05, 0.07, 0.004]} /></mesh>
          <mesh material={mats.white} position={[0, 0.1, 0]}><cylinderGeometry args={[0.012, 0.012, 0.035, 10]} /></mesh>
          <mesh material={mats.white} position={[0.02, 0.12, 0]} rotation-z={Math.PI / 2}><cylinderGeometry args={[0.007, 0.007, 0.05, 8]} /></mesh>
        </group>
      )}
      {item === 'gown' && (
        <group>
          <mesh material={mats.gown}><boxGeometry args={[0.2, 0.06, 0.26]} /></mesh>
          <mesh material={mats.paper} position={[0, 0.031, 0]}><boxGeometry args={[0.1, 0.002, 0.06]} /></mesh>
        </group>
      )}
      {item === 'gloves' && (
        <group>
          <mesh material={mats.paper}><boxGeometry args={[0.13, 0.012, 0.24]} /></mesh>
          {[-1, 1].map((s) => <mesh key={s} material={mats.glove} position={[s * 0.03, 0.009, 0]}><boxGeometry args={[0.045, 0.006, 0.17]} /></mesh>)}
        </group>
      )}
      {/* invisible, slightly larger box: easy to click or grab */}
      <mesh visible={false}><boxGeometry args={[0.16, 0.14, 0.2]} /></mesh>
    </group>
  );
}

/** The ring under the item to take next. */
function NextRing() {
  const ref = useRef<THREE.Mesh>(null);
  useFrame((st) => {
    const s = useSuite.getState(); const m = ref.current; if (!m) return;
    const next = PREP_STAGES.includes(s.stage) ? PREP_ORDER.find((k) => !s.prep[k]) : undefined;
    m.visible = !!next; if (!next) return;
    const p = SLOT[next]; m.position.set(p[0], PREP.y + 0.004, p[2]);
    (m.material as THREE.MeshBasicMaterial).opacity = 0.45 + 0.35 * Math.sin(st.clock.elapsedTime * 5);
  });
  return <mesh ref={ref} rotation-x={-Math.PI / 2}><ringGeometry args={[0.075, 0.085, 40]} /><meshBasicMaterial color="#3fa9ff" transparent opacity={0.6} depthWrite={false} /></mesh>;
}

/** Desktop: turn the view to the trolley while preparing, and back to the table afterwards. */
function PrepCamera() {
  const { camera, controls, gl } = useThree() as unknown as { camera: THREE.Camera; controls: { target: THREE.Vector3 } | null; gl: THREE.WebGLRenderer };
  const stage = useSuite((s) => s.stage);
  const prepping = PREP_STAGES.includes(stage);
  const was = useRef(false);
  useEffect(() => {
    if (gl.xr.isPresenting || !controls) return;
    if (prepping === was.current) return;
    was.current = prepping;
    const fromP = camera.position.clone(), fromT = controls.target.clone();
    const toP = prepping ? new THREE.Vector3(-0.25, 1.58, -0.05) : new THREE.Vector3(-0.3, 1.62, 0.3);
    const toT = prepping ? new THREE.Vector3(PREP.x, PREP.y, PREP.z) : new THREE.Vector3(-0.5, 1.05, -0.78);
    const t0 = performance.now(); let raf = 0;
    const tick = () => { const k = Math.min(1, (performance.now() - t0) / 1200); const e = k * k * (3 - 2 * k); camera.position.lerpVectors(fromP, toP, e); controls.target.lerpVectors(fromT, toT, e); if (k < 1) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [prepping, camera, controls, gl]);
  return null;
}

export function PrepStation() {
  return (
    <group name="prep-station">
      {PREP_ORDER.map((k) => <Item key={k} item={k} />)}
      <NextRing />
      <PrepCamera />
    </group>
  );
}
