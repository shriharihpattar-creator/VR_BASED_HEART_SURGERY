// Around the floating heart above the stand: the stand's glowing emitter ring and a live ECG strip beside the heart.
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { physio, useSuite } from '../app/store';
import { FIELD, PROJECTOR_TOP } from '../environment/theatre';
import { examHeart, openTank } from '../procedures/Instruments';
import { handOf } from '../../vr/haptics';
import type { Hand } from '../types';

export const HOLO_CENTER = new THREE.Vector3(FIELD.x, 1.4, FIELD.z);
const CENTER = HOLO_CENTER;
const CYAN = new THREE.Color('#7fd4ff');




function additive(color: THREE.Color, opacity: number) {
  return new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false });
}

/** The live ECG (lead II) from the simulated patient, as a glowing strip beside the hologram (last 4 s, redrawn ~30×/s). */
function EcgStrip({ panel = false }: { panel?: boolean }) {
  const { canvas, tex } = useMemo(() => {
    const c = document.createElement('canvas'); c.width = 512; c.height = 160;
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return { canvas: c, tex: t };
  }, []);
  const frame = useRef(0);
  useFrame(() => {
    if (++frame.current % 2) return;
    const g = canvas.getContext('2d'); if (!g) return;
    g.clearRect(0, 0, 512, 160);
    g.strokeStyle = 'rgba(127,212,255,0.35)'; g.lineWidth = 2; g.strokeRect(2, 2, 508, 156);
    const v = useSuite.getState().vitals;
    g.fillStyle = '#7fd4ff'; g.font = '600 22px Inter Variable, system-ui, sans-serif'; g.fillText('ECG II · live (simulated)', 14, 30);
    g.fillStyle = '#5dff9b'; g.font = '700 30px Inter Variable, system-ui, sans-serif'; g.textAlign = 'right'; g.fillText(v?.hr != null ? `HR ${v.hr}` : 'HR —', 498, 32); g.textAlign = 'left';
    if (!physio.batches) return;
    const FS = 250, cur = physio.cursor, span = FS * 4;
    g.strokeStyle = '#5dff9b'; g.lineWidth = 3; g.shadowColor = '#5dff9b'; g.shadowBlur = 8; g.beginPath();
    for (let k = 0; k <= 250; k++) {
      const a = cur - span + (k / 250) * span; const y = 108 - physio.sample('ecg', a) * 48;
      if (k === 0) g.moveTo(10, y); else g.lineTo(10 + k * (492 / 250), Math.max(40, Math.min(154, y)));
    }
    g.stroke(); g.shadowBlur = 0;
    tex.needsUpdate = true;
  });
  return (
    <mesh position={panel ? [0, 0, 0.001] : [0.5, 0.02, 0.14]} rotation-y={panel ? 0 : -0.35}>
      <planeGeometry args={panel ? [0.2, 0.0625] : [0.38, 0.12]} />
      {panel ? <meshBasicMaterial map={tex} color="#ffffff" toneMapped={false} /> : <meshBasicMaterial map={tex} transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} side={THREE.DoubleSide} />}
    </mesh>
  );
}

const TANK = { r: 0.3, y0: PROJECTOR_TOP + 0.12, y1: 1.84 };   // glass from the base cap to the top cap (world y)

const YB = TANK.y0 - CENTER.y, YT = TANK.y1 - CENTER.y;
const tube = (pts: [number, number, number][], r = 0.008) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 32, r, 8);

/** Bubbles rising through the fluid (instanced, wrap at the surface). */
function Bubbles({ count = 36 }: { count?: number }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const seeds = useMemo(() => { let s = 7; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647); return Array.from({ length: count }, () => ({ a: r() * Math.PI * 2, rr: 0.05 + r() * 0.2, y: r(), v: 0.04 + r() * 0.07, k: 0.5 + r() })); }, [count]);
  const m = useMemo(() => new THREE.Matrix4(), []);
  useFrame((st) => {
    const g = ref.current; if (!g) return; const t = st.clock.elapsedTime; const h = TANK.y1 - TANK.y0 - 0.06;
    seeds.forEach((b, i) => {
      const y = ((b.y + t * b.v) % 1) * h; const w = Math.sin(t * 2 + i) * 0.006;
      m.makeScale(b.k, b.k, b.k).setPosition(Math.cos(b.a) * b.rr + w, TANK.y0 - CENTER.y + 0.03 + y, Math.sin(b.a) * b.rr);
      g.setMatrixAt(i, m);
    });
    g.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, count]} frustumCulled={false}>
      <sphereGeometry args={[0.005, 8, 6]} />
      <meshStandardMaterial color="#e8f8ff" roughness={0.1} metalness={0} transparent opacity={0.55} depthWrite={false} />
    </instancedMesh>
  );
}

/** A robotic arm on a floor base, its tool pointing at the heart; idles with small joint motions. */
function RobotArm({ base, phase }: { base: [number, number, number]; phase: number }) {
  const yaw = useRef<THREE.Group>(null), up = useRef<THREE.Group>(null), fore = useRef<THREE.Group>(null);
  const mats = useMemo(() => ({
    white: new THREE.MeshStandardMaterial({ color: '#e9ecef', roughness: 0.35, metalness: 0.2 }),
    steel: new THREE.MeshStandardMaterial({ color: '#b8bfc7', roughness: 0.25, metalness: 0.9 }),
    dark: new THREE.MeshStandardMaterial({ color: '#2a2f36', roughness: 0.5, metalness: 0.4 }),
  }), []);
  const facing = Math.atan2(CENTER.x - base[0], CENTER.z - base[2]);
  useFrame((st) => {
    const t = st.clock.elapsedTime + phase;
    if (yaw.current) yaw.current.rotation.y = facing + Math.sin(t * 0.4) * 0.12;
    if (up.current) up.current.rotation.x = 0.55 + Math.sin(t * 0.5) * 0.06;
    if (fore.current) fore.current.rotation.x = 1.05 + Math.sin(t * 0.7) * 0.08;
  });
  const link = (len: number, r: number) => (
    <>
      <mesh material={mats.white} position-y={len / 2}><cylinderGeometry args={[r, r * 1.1, len, 20]} /></mesh>
      <mesh material={mats.steel} position-y={len}><sphereGeometry args={[r * 1.25, 18, 14]} /></mesh>
    </>
  );
  return (
    <group position={[base[0] - CENTER.x, base[1] - CENTER.y, base[2] - CENTER.z]}>
      <mesh material={mats.dark} position-y={0.04}><cylinderGeometry args={[0.16, 0.18, 0.08, 28]} /></mesh>
      <group ref={yaw} position-y={0.08}>
        {link(0.75, 0.06)}
        <group position-y={0.75} ref={up}>
          {link(0.45, 0.05)}
          <group position-y={0.45} ref={fore}>
            {link(0.3, 0.04)}
            <group position-y={0.3}>
              <mesh material={mats.steel} position-y={0.13}><cylinderGeometry args={[0.003, 0.008, 0.1, 10]} /></mesh>
            </group>
          </group>
        </group>
      </group>
    </group>
  );
}

/** The heart's tank on the stand (as in the project's reference): steel base and top caps, a glass cylinder of blue
 *  fluid with rising bubbles, tubes down to the heart and out of the base, a live ECG display on the base, and two
 *  robotic arms. During the heart operation the glass and fluid lower into the base so the heart can be reached. */
export function HeartHologram({ visible }: { visible: boolean }) {
  const glass = useRef<THREE.Group>(null);
  const fluid = useRef<THREE.Group>(null);
  const button = useRef<THREE.MeshStandardMaterial>(null);
  const lowered = useRef(0);
  const mats = useMemo(() => ({
    steel: new THREE.MeshStandardMaterial({ color: '#c3c9d0', roughness: 0.22, metalness: 0.95 }),
    steelDark: new THREE.MeshStandardMaterial({ color: '#7d858e', roughness: 0.35, metalness: 0.9 }),
    glass: new THREE.MeshPhysicalMaterial({ color: '#dff4ff', roughness: 0.04, metalness: 0, transparent: true, opacity: 0.16, clearcoat: 1, clearcoatRoughness: 0.03, depthWrite: false, side: THREE.DoubleSide }),
    fluid: new THREE.MeshBasicMaterial({ color: "#2aa8ff", transparent: true, opacity: 0.26, depthWrite: false, side: THREE.BackSide }),
    surface: new THREE.MeshBasicMaterial({ color: '#9fe2ff', transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
    glow: additive(CYAN, 0.55),
    tube: new THREE.MeshPhysicalMaterial({ color: '#e6f6ff', roughness: 0.15, transparent: true, opacity: 0.45, depthWrite: false }),
  }), []);
  const yb = YB, yt = YT, h = TANK.y1 - TANK.y0;
  const posts = useMemo(() => mergeGeometries([1.05, 3.14, 5.24].map((a) => new THREE.CylinderGeometry(0.012, 0.012, TANK.y1 - TANK.y0, 10).translate(Math.sin(a) * 0.335, (YB + YT) / 2, Math.cos(a) * 0.335)))!, []);
  const tubes = useMemo(() => mergeGeometries([
    tube([[-0.06, YT, 0.02], [-0.07, YT - 0.15, 0.03], [-0.04, 0.2, 0.0]]),
    tube([[0.05, YT, -0.03], [0.06, YT - 0.18, -0.02], [0.03, 0.22, -0.02]]),
    tube([[0.0, YT, 0.07], [0.01, YT - 0.2, 0.06], [0.0, 0.18, 0.04]], 0.006),
    tube([[0.22, YB - 0.06, 0.25], [0.45, YB - 0.25, 0.42], [0.55, -CENTER.y + 0.02, 0.5]], 0.012),
    tube([[-0.22, YB - 0.06, 0.25], [-0.45, YB - 0.3, 0.4], [-0.6, -CENTER.y + 0.02, 0.45]], 0.012),
  ])!, []);
  useFrame((st, dt) => {
    // opening the tank: the fluid drains first, then the glass sinks into the base (and the reverse when it closes)
    const want = examHeart.tankOpen ? 1 : 0;
    lowered.current = THREE.MathUtils.clamp(lowered.current + Math.sign(want - lowered.current) * dt * 0.4, 0, 1);
    const f = THREE.MathUtils.clamp(1 - lowered.current * 2, 0, 1), gl = THREE.MathUtils.clamp(2 - lowered.current * 2, 0, 1);
    if (fluid.current) { fluid.current.scale.y = Math.max(0.01, f); fluid.current.visible = f > 0.02; }
    if (glass.current) { glass.current.scale.y = Math.max(0.01, gl); glass.current.visible = gl > 0.02; }
    // the open button pulses while the step asks for it
    if (button.current) button.current.emissiveIntensity = examHeart.tankOpen ? 0.2 : 0.8 + 0.6 * Math.sin(st.clock.elapsedTime * 5);
  });
  return (
    <group name="heart-tank" position={CENTER.toArray()} visible={visible}>
      {/* base cap with a live ECG display, the glow ring the heart floats above */}
      <mesh material={mats.steel} position-y={yb - 0.06}><cylinderGeometry args={[0.36, 0.38, 0.12, 48]} /></mesh>
      <mesh material={mats.steelDark} position-y={yb + 0.004}><cylinderGeometry args={[0.33, 0.33, 0.01, 48]} /></mesh>
      <mesh material={mats.glow} position-y={yb + 0.012} rotation-x={-Math.PI / 2}><ringGeometry args={[0.22, 0.29, 72]} /></mesh>
      {/* glass and fluid (scaled down from the base when lowered) */}
      <group ref={glass} position-y={yb}>
        <mesh material={mats.glass} position-y={h / 2}><cylinderGeometry args={[TANK.r, TANK.r, h, 64, 1, true]} /></mesh>
      </group>
      <group ref={fluid} position-y={yb}>
        <mesh material={mats.fluid} position-y={(h - 0.06) / 2}><cylinderGeometry args={[TANK.r - 0.006, TANK.r - 0.006, h - 0.06, 48, 1, true]} /></mesh>
        <mesh material={mats.surface} position-y={h - 0.06} rotation-x={-Math.PI / 2}><circleGeometry args={[TANK.r - 0.006, 48]} /></mesh>
        <Bubbles />
      </group>
      {/* top cap on three posts, with tubes down to the heart */}
      <mesh material={mats.steel} position-y={yt + 0.07}><cylinderGeometry args={[0.34, 0.36, 0.14, 48]} /></mesh>
      <mesh geometry={posts} material={mats.steelDark} />
      <mesh geometry={tubes} material={mats.tube} />
      <group position={[0, yb - 0.06, 0.381]}><EcgStrip panel /></group>
      {/* (the large live ECG is on the wall display and the data screen; the base shows a small one) */}
      {/* the tank's open control: a green button on the base (click, or point and pull the trigger in VR) */}
      <group position={[0.17, yb - 0.06, 0.37]} rotation-y={0.45}>
        <mesh material={mats.steelDark} rotation-x={Math.PI / 2}><cylinderGeometry args={[0.03, 0.03, 0.02, 24]} /></mesh>
        <mesh name="tank-open-button" position-z={0.012} rotation-x={Math.PI / 2}
          onClick={(e) => { e.stopPropagation(); openTank((e.nativeEvent as PointerEvent).pointerType === 'mouse' ? 'mouse' : (handOf(e) as Hand)); }}>
          <cylinderGeometry args={[0.022, 0.022, 0.012, 24]} />
          <meshStandardMaterial ref={button} color="#2fd06f" emissive="#22c060" emissiveIntensity={0.8} roughness={0.3} />
        </mesh>
      </group>
      <RobotArm base={[0.62, 0, -1.3]} phase={0} />
      <RobotArm base={[-0.72, 0, -1.25]} phase={2.1} />
    </group>
  );
}
