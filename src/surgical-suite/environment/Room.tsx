// Phase 1 theatre shell, built in real-world metres from simple procedural geometry (no third-party assets yet).
// Reference dimensions used (generic, unbranded): room 7.0 × 7.0 m (49 m²) with a 3.0 m ceiling; laminar-airflow
// canopy 2.6 × 2.6 m over the table; operating table top 0.55 × 2.0 m at 0.95 m (adjustable range in real tables is
// about 0.65–1.05 m); twin surgical light domes about 1.0–1.1 m above the table; Mayo stand / examination tray top at
// 0.98 m; patient monitor screen 0.60 × 0.375 m at eye level on a boom. Props, materials and baked lighting are Phase 2.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { physio } from '../app/store';

const steel = () => new THREE.MeshPhysicalMaterial({ color: '#c9ced3', metalness: 0.9, roughness: 0.32, clearcoat: 0.2 });
const plastic = (c: string, r = 0.55) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: 0 });

export const TRAY = new THREE.Vector3(0, 0.985, -0.22);
export const ROOM = { w: 7, d: 7, h: 3 };

function Box({ p, s, m, r }: { p: [number, number, number]; s: [number, number, number]; m: THREE.Material; r?: [number, number, number] }) {
  return <mesh position={p} rotation={r} material={m}><boxGeometry args={s} /></mesh>;
}

/** A thin rod between two points (light arms). */
function Rod({ a, b, r, m }: { a: THREE.Vector3; b: THREE.Vector3; r: number; m: THREE.Material }) {
  const dir = b.clone().sub(a), len = dir.length();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return <mesh position={a.clone().add(b).multiplyScalar(0.5)} quaternion={q} material={m}><cylinderGeometry args={[r, r, len, 10]} /></mesh>;
}

/** Wall clock showing the session's elapsed simulated time. */
function Clock() {
  const { tex, g } = useMemo(() => { const c = document.createElement('canvas'); c.width = 256; c.height = 128; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return { tex: t, g: c.getContext('2d')! }; }, []);
  const last = useRef(-1);
  useFrame(() => {
    const s = Math.floor(physio.t); if (s === last.current) return; last.current = s;
    g.fillStyle = '#101214'; g.fillRect(0, 0, 256, 128);
    g.fillStyle = '#ff5a4e'; g.font = '600 56px Inter Variable, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(`${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`, 128, 58);
    g.fillStyle = '#8a9099'; g.font = '500 16px Inter Variable, system-ui, sans-serif'; g.fillText('ELAPSED', 128, 104);
    tex.needsUpdate = true;
  });
  useEffect(() => () => tex.dispose(), [tex]);
  return <mesh position={[1.2, 2.25, -ROOM.d / 2 + 0.02]}><planeGeometry args={[0.5, 0.25]} /><meshBasicMaterial map={tex} toneMapped={false} /></mesh>;
}

export function Room({ trayGlow = false }: { trayGlow?: boolean }) {
  const m = useMemo(() => ({
    floor: new THREE.MeshPhysicalMaterial({ color: '#b8c3c9', roughness: 0.55, clearcoat: 0.35, clearcoatRoughness: 0.4 }),
    wall: plastic('#e7ecee', 0.7), ceil: plastic('#f2f4f5', 0.9), canopy: new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#f4f8ff', emissiveIntensity: 0.55, roughness: 0.9 }),
    steel: steel(), dark: plastic('#2b2f34', 0.45), graphite: plastic('#4a5058', 0.5), white: plastic('#f4f5f6', 0.6), drape: plastic('#4c7a93', 0.95),
    pad: plastic('#30353b', 0.7), lamp: new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#fff4e6', emissiveIntensity: 1.2 }),
    tray: new THREE.MeshPhysicalMaterial({ color: '#cfd4d8', metalness: 0.85, roughness: 0.42, emissive: '#2f8cff', emissiveIntensity: 0 }),
    glass: new THREE.MeshPhysicalMaterial({ color: '#cfe3ee', roughness: 0.08, transmission: 0, opacity: 0.35, transparent: true }),
  }), []);
  useEffect(() => () => { for (const x of Object.values(m)) x.dispose(); }, [m]);
  useFrame(({ clock }) => { m.tray.emissiveIntensity = trayGlow ? 0.25 + 0.2 * Math.sin(clock.elapsedTime * 4) : 0; });
  const { w, d, h } = ROOM;
  return (
    <group>
      {/* shell */}
      <mesh rotation-x={-Math.PI / 2} material={m.floor} receiveShadow name="floor"><planeGeometry args={[w, d]} /></mesh>
      <mesh position={[0, h, 0]} rotation-x={Math.PI / 2} material={m.ceil}><planeGeometry args={[w, d]} /></mesh>
      <mesh position={[0, h / 2, -d / 2]} material={m.wall}><planeGeometry args={[w, h]} /></mesh>
      <mesh position={[0, h / 2, d / 2]} rotation-y={Math.PI} material={m.wall}><planeGeometry args={[w, h]} /></mesh>
      <mesh position={[-w / 2, h / 2, 0]} rotation-y={Math.PI / 2} material={m.wall}><planeGeometry args={[d, h]} /></mesh>
      <mesh position={[w / 2, h / 2, 0]} rotation-y={-Math.PI / 2} material={m.wall}><planeGeometry args={[d, h]} /></mesh>
      {/* coved skirting and wall panel joints */}
      {[-d / 2 + 0.05, d / 2 - 0.05].map((z) => <Box key={z} p={[0, 0.06, z]} s={[w, 0.12, 0.1]} m={m.white} />)}
      {[-2.1, -0.7, 0.7, 2.1].map((x) => <Box key={x} p={[x, h / 2, -d / 2 + 0.006]} s={[0.012, h, 0.01]} m={m.graphite} />)}
      {/* laminar-airflow canopy over the table */}
      <Box p={[0, h - 0.04, -0.9]} s={[2.6, 0.06, 2.6]} m={m.canopy} />
      {/* sliding door with a vision panel, behind the learner */}
      <Box p={[-1.6, 1.05, d / 2 - 0.03]} s={[1.6, 2.1, 0.05]} m={m.white} />
      <Box p={[-1.6, 1.45, d / 2 - 0.06]} s={[0.5, 0.35, 0.02]} m={m.glass} />
      {/* operating table, draped */}
      <Box p={[0, 0.45, -0.9]} s={[0.35, 0.9, 0.5]} m={m.graphite} />
      <Box p={[0, 0.03, -0.9]} s={[0.7, 0.06, 1.0]} m={m.graphite} />
      <Box p={[0, 0.92, -0.9]} s={[2.0, 0.06, 0.55]} m={m.pad} />
      <Box p={[0, 0.955, -0.9]} s={[2.04, 0.012, 0.62]} m={m.drape} />
      {/* Mayo stand with the examination tray */}
      <Box p={[0.32, 0.48, -0.22]} s={[0.03, 0.96, 0.03]} m={m.steel} />
      <Box p={[0.32, 0.02, -0.22]} s={[0.5, 0.03, 0.4]} m={m.steel} />
      <Box p={[TRAY.x, TRAY.y - 0.012, TRAY.z]} s={[0.52, 0.012, 0.38]} m={m.steel} />
      <Box p={[TRAY.x, TRAY.y - 0.002, TRAY.z]} s={[0.48, 0.01, 0.34]} m={m.drape} />
      <mesh position={[TRAY.x, TRAY.y + 0.012, TRAY.z]} material={m.tray} name="exam-tray"><cylinderGeometry args={[0.07, 0.08, 0.024, 32]} /></mesh>
      {/* twin surgical light domes on articulated arms from a ceiling pendant */}
      <Box p={[0, h - 0.25, -0.9]} s={[0.12, 0.5, 0.12]} m={m.white} />
      {[[-0.38, 2.1, -0.75], [0.4, 2.15, -0.45]].map(([x, y, z]) => (
        <group key={x} position={[x, y, z]}>
          <Rod a={new THREE.Vector3(-x, h - 0.5 - y, -0.9 - z)} b={new THREE.Vector3(0, 0.3, 0)} r={0.025} m={m.white} />
          <mesh material={m.white}><sphereGeometry args={[0.32, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2.4]} /></mesh>
          <mesh position={[0, -0.02, 0]} rotation-x={Math.PI / 2} material={m.lamp}><circleGeometry args={[0.24, 32]} /></mesh>
        </group>
      ))}
      {/* anaesthesia workstation at the head end */}
      <Box p={[-1.55, 0.65, -0.9]} s={[0.6, 1.3, 0.7]} m={m.white} />
      <Box p={[-1.55, 1.45, -0.75]} s={[0.42, 0.3, 0.04]} m={m.dark} />
      {/* back table and a storage cabinet */}
      <Box p={[1.45, 0.88, -1.6]} s={[1.2, 0.04, 0.6]} m={m.steel} />
      <Box p={[1.45, 0.44, -1.6]} s={[1.1, 0.02, 0.5]} m={m.steel} />
      <Box p={[-2.8, 1.0, -3.2]} s={[1.2, 2.0, 0.55]} m={m.white} />
      <Clock />
    </group>
  );
}

/** Theatre lighting: soft cool-white ambient, a fill light, and the surgical light (~4500 K) on the field and tray. */
export function TheatreLights() {
  const spot = useRef<THREE.SpotLight>(null);
  useEffect(() => { if (spot.current) { spot.current.target.position.copy(TRAY); spot.current.target.updateMatrixWorld(); } }, []);
  return (
    <>
      <hemisphereLight args={['#f3f7fb', '#8e979f', 1.25]} />
      <directionalLight position={[2, 3, 2]} intensity={0.9} color="#f4f8ff" />
      <spotLight ref={spot} position={[0.4, 2.1, -0.45]} angle={0.5} penumbra={0.6} intensity={9} decay={2} color="#fff1e2" />
    </>
  );
}
