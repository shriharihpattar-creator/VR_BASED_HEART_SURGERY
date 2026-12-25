// Laboratory furnishing for the heart lab: benches with a microscope, glassware, a tube rack, a centrifuge and an
// incubator, wall shelves with bottles, a data screen, and a large wall display. Shapes are merged per material at build
// time (a handful of draw calls). Screens show the simulated patient's live values from the physiology worker, never
// invented numbers.
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { physio, useSuite } from '../app/store';
import { useSkills, stepsFor, examHeart } from '../procedures/Instruments';

/** Walk colliders [x0, z0, x1, z1]: the back bench and the right-hand bench. */
export const LAB_COLLIDERS: [number, number, number, number][] = [[-2.95, -3.5, 0.25, -2.8], [2.8, -3.05, 3.5, -0.55]];

type Key = 'body' | 'top' | 'steel' | 'dark' | 'glass' | 'liquidR' | 'liquidB' | 'amber' | 'white';
const MAT: Record<Key, THREE.Material> = {
  body: new THREE.MeshStandardMaterial({ color: '#eef1f4', roughness: 0.55 }),
  top: new THREE.MeshStandardMaterial({ color: '#2b3036', roughness: 0.35, metalness: 0.1 }),
  steel: new THREE.MeshStandardMaterial({ color: '#c3c9d0', roughness: 0.25, metalness: 0.9 }),
  dark: new THREE.MeshStandardMaterial({ color: '#3a4048', roughness: 0.45, metalness: 0.3 }),
  glass: new THREE.MeshPhysicalMaterial({ color: '#e8f6ff', roughness: 0.05, transparent: true, opacity: 0.32, depthWrite: false, clearcoat: 1 }),
  liquidR: new THREE.MeshStandardMaterial({ color: '#d2384a', roughness: 0.2, transparent: true, opacity: 0.8 }),
  liquidB: new THREE.MeshStandardMaterial({ color: '#3a9be0', roughness: 0.2, transparent: true, opacity: 0.8 }),
  amber: new THREE.MeshStandardMaterial({ color: '#8a5a22', roughness: 0.25, transparent: true, opacity: 0.85 }),
  white: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4 }),
};

function buildLab() {
  const parts: Partial<Record<Key, THREE.BufferGeometry[]>> = {};
  const add = (k: Key, g: THREE.BufferGeometry, p: [number, number, number], r: [number, number, number] = [0, 0, 0]) => {
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(1, 1, 1)));
    (parts[k] ??= []).push(g.index ? g.toNonIndexed() : g);
  };
  const box = (k: Key, s: [number, number, number], p: [number, number, number], r?: [number, number, number]) => add(k, new THREE.BoxGeometry(...s), p, r);
  const cyl = (k: Key, rt: number, rb: number, h: number, p: [number, number, number], n = 20, r?: [number, number, number]) => add(k, new THREE.CylinderGeometry(rt, rb, h, n), p, r);
  const TOP = 0.92;

  // back bench (along the back wall, left of centre) with cupboards and wall shelves
  const bx = -1.35, bz = -3.15, bl = 3.1;
  box('body', [bl, 0.86, 0.6], [bx, 0.43, bz]);
  box('top', [bl + 0.04, 0.04, 0.64], [bx, 0.9, bz]);
  for (let i = 0; i < 6; i++) box('steel', [0.18, 0.015, 0.02], [bx - bl / 2 + 0.26 + i * 0.52, 0.72, bz + 0.31]);
  for (const y of [1.45, 1.82]) { box('steel', [bl, 0.02, 0.26], [bx, y, -3.36]); }
  for (let i = 0; i < 14; i++) {
    const x = bx - bl / 2 + 0.2 + i * 0.21, y = i % 2 ? 1.82 : 1.45, k: Key = (['amber', 'liquidB', 'white', 'glass'] as Key[])[i % 4];
    cyl(k, 0.035, 0.035, 0.16, [x, y + 0.09, -3.36], 14); cyl('dark', 0.018, 0.018, 0.03, [x, y + 0.185, -3.36], 10);
  }
  // microscope
  box('white', [0.18, 0.03, 0.22], [-2.45, TOP + 0.015, bz]); box('white', [0.05, 0.3, 0.06], [-2.45, TOP + 0.17, bz - 0.07]);
  box('white', [0.06, 0.06, 0.2], [-2.45, TOP + 0.33, bz - 0.0], [-0.5, 0, 0]); cyl('dark', 0.02, 0.02, 0.12, [-2.45, TOP + 0.4, bz + 0.04], 14, [-0.5, 0, 0]);
  cyl('steel', 0.06, 0.06, 0.012, [-2.45, TOP + 0.13, bz + 0.02], 20); cyl('dark', 0.012, 0.012, 0.08, [-2.45, TOP + 0.2, bz + 0.03], 10);
  // beakers with liquid, flasks
  [-2.0, -1.88, -1.76].forEach((x, i) => { cyl('glass', 0.04, 0.04, 0.12, [x, TOP + 0.06, bz + 0.05], 18); cyl(i === 1 ? 'liquidB' : 'liquidR', 0.037, 0.037, 0.06 + i * 0.015, [x, TOP + 0.035 + i * 0.008, bz + 0.05], 18); });
  [-1.55, -1.4].forEach((x, i) => { cyl('glass', 0.012, 0.07, 0.13, [x, TOP + 0.065, bz - 0.05], 20); cyl('glass', 0.014, 0.014, 0.07, [x, TOP + 0.165, bz - 0.05], 12); cyl(i ? 'liquidB' : 'liquidR', 0.02, 0.064, 0.06, [x, TOP + 0.03, bz - 0.05], 20); });
  // test tube rack
  box('white', [0.3, 0.02, 0.09], [-1.05, TOP + 0.07, bz + 0.02]); box('white', [0.3, 0.02, 0.09], [-1.05, TOP + 0.01, bz + 0.02]);
  for (let i = 0; i < 6; i++) { const x = -1.18 + i * 0.052; cyl('glass', 0.009, 0.009, 0.13, [x, TOP + 0.075, bz + 0.02], 10); cyl(i % 2 ? 'liquidB' : 'liquidR', 0.008, 0.008, 0.06, [x, TOP + 0.04, bz + 0.02], 10); }
  // centrifuge and a pipette stand
  cyl('white', 0.15, 0.16, 0.2, [-0.6, TOP + 0.1, bz], 32); cyl('dark', 0.13, 0.13, 0.012, [-0.6, TOP + 0.205, bz], 32); box('dark', [0.08, 0.04, 0.01], [-0.6, TOP + 0.12, bz + 0.16]);
  cyl('dark', 0.05, 0.06, 0.02, [-0.15, TOP + 0.01, bz], 20); cyl('steel', 0.006, 0.006, 0.3, [-0.15, TOP + 0.16, bz], 8);
  for (const a of [0, 2.1, 4.2]) cyl('white', 0.009, 0.004, 0.2, [-0.15 + Math.sin(a) * 0.04, TOP + 0.13, bz + Math.cos(a) * 0.04], 8);

  // right-hand bench (along the right wall) with an incubator and a second microscope
  const rx = 3.15, rz = -1.8, rl = 2.4;
  box('body', [0.6, 0.86, rl], [rx, 0.43, rz]);
  box('top', [0.64, 0.04, rl + 0.04], [rx, 0.9, rz]);
  box('white', [0.45, 0.5, 0.5], [rx + 0.02, TOP + 0.25, -1.75]); box('glass', [0.01, 0.4, 0.4], [rx - 0.21, TOP + 0.25, -1.75]); box('steel', [0.02, 0.12, 0.02], [rx - 0.22, TOP + 0.28, -1.55]);
  box('white', [0.22, 0.03, 0.18], [rx, TOP + 0.015, -1.0]); box('white', [0.06, 0.3, 0.05], [rx + 0.07, TOP + 0.17, -1.0]); box('white', [0.2, 0.06, 0.06], [rx, TOP + 0.33, -1.0], [0, 0, 0.5]);
  [-0.75, -0.65].forEach((z, i) => { cyl('glass', 0.04, 0.04, 0.12, [rx - 0.05, TOP + 0.06, z], 18); cyl(i ? 'liquidR' : 'liquidB', 0.037, 0.037, 0.07, [rx - 0.05, TOP + 0.04, z], 18); });
  box('dark', [0.04, 0.32, 0.5], [rx + 0.05, TOP + 0.26, -2.55]); box('dark', [0.12, 0.02, 0.18], [rx + 0.05, TOP + 0.01, -2.55]); // data screen frame (picture added below)

  const out: { key: Key; geo: THREE.BufferGeometry }[] = [];
  for (const [k, list] of Object.entries(parts) as [Key, THREE.BufferGeometry[]][]) { const g = mergeGeometries(list); if (g) out.push({ key: k, geo: g }); }
  return out;
}

/** A screen whose picture is drawn from the live simulation (redrawn twice a second). */
function LiveScreen({ w, h, position, rotation, draw }: { w: number; h: number; position: [number, number, number]; rotation?: [number, number, number]; draw: (g: CanvasRenderingContext2D, W: number, H: number) => void }) {
  const { c, tex } = useMemo(() => { const cv = document.createElement('canvas'); cv.width = 1024; cv.height = Math.round(1024 * h / w); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return { c: cv, tex: t }; }, [w, h]);
  const last = useRef(-1);
  useFrame((st) => {
    if (st.clock.elapsedTime - last.current < 0.5) return; last.current = st.clock.elapsedTime;
    const g = c.getContext('2d'); if (!g) return; draw(g, c.width, c.height); tex.needsUpdate = true;
  });
  return <mesh position={position} rotation={rotation}><planeGeometry args={[w, h]} /><meshBasicMaterial map={tex} toneMapped={false} /></mesh>;
}

function ecgPath(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, secs = 4) {
  if (!physio.batches) return;
  const FS = 250, cur = physio.cursor, span = FS * secs;
  g.beginPath();
  for (let k = 0; k <= 300; k++) { const a = cur - span + (k / 300) * span; const v = physio.sample('ecg', a); const px = x + (k / 300) * w, py = y + h * 0.6 - v * h * 0.35; if (k) g.lineTo(px, py); else g.moveTo(px, py); }
  g.stroke();
}

function drawWall(g: CanvasRenderingContext2D, W: number, H: number) {
  const v = useSuite.getState().vitals; const k = useSkills.getState(); const S = stepsFor(k.mode);
  g.fillStyle = '#0b1622'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#7fd4ff'; g.font = '700 46px Inter Variable, system-ui, sans-serif'; g.fillText('HEART LAB · Perfusion tank 1', 40, 70);
  g.fillStyle = '#ffb4ab'; g.font = '500 24px Inter Variable, system-ui, sans-serif'; g.fillText('Educational simulation — not clinically validated', 40, 108);
  const rows: [string, string, string][] = [
    ['Heart rate', v?.hr != null ? `${v.hr} /min` : '—', '#5dff9b'], ['Blood pressure', v?.sbp != null ? `${v.sbp}/${v.dbp} mmHg` : '—', '#ff6b6b'],
    ['SpO₂', v?.spo2 != null ? `${v.spo2} %` : '—', '#7fd4ff'], ['Temperature', v ? `${v.temp} °C` : '—', '#ffd27f'],
  ];
  rows.forEach(([l, val, col], i) => { const y = 180 + i * 64; g.fillStyle = '#9fb3c8'; g.font = '500 28px Inter Variable, system-ui, sans-serif'; g.fillText(l, 40, y); g.fillStyle = col; g.font = '700 40px Inter Variable, system-ui, sans-serif'; g.fillText(val, 290, y); });
  g.strokeStyle = '#5dff9b'; g.lineWidth = 4; ecgPath(g, 560, 140, W - 600, 200);
  g.fillStyle = '#9fb3c8'; g.font = '500 26px Inter Variable, system-ui, sans-serif';
  g.fillText(`Tank: ${examHeart.tankOpen ? 'open' : 'closed'}`, 560, 400);
  g.fillText(k.step < S.length ? `Task: ${k.mode === 'heart' ? 'heart operation' : 'practice pad'}, step ${k.step + 1} of ${S.length}` : 'Task: complete', 560, 440);
}

function drawData(g: CanvasRenderingContext2D, W: number, H: number) {
  g.fillStyle = '#08121c'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#7fd4ff'; g.font = '700 54px Inter Variable, system-ui, sans-serif'; g.fillText('ECG II · live (simulated)', 40, 80);
  g.strokeStyle = 'rgba(127,212,255,0.15)'; g.lineWidth = 1; for (let x = 40; x < W - 40; x += 40) { g.beginPath(); g.moveTo(x, 120); g.lineTo(x, H - 40); g.stroke(); }
  g.strokeStyle = '#5dff9b'; g.lineWidth = 5; ecgPath(g, 40, 120, W - 80, H - 160, 6);
}

export function LabProps() {
  const lab = useMemo(() => buildLab(), []);
  return (
    <group name="lab">
      {lab.map(({ key, geo }) => <mesh key={key} geometry={geo} material={MAT[key]} receiveShadow />)}
      <LiveScreen w={1.6} h={0.75} position={[1.55, 1.75, -3.47]} draw={drawWall} />
      <LiveScreen w={0.48} h={0.3} position={[3.12, 1.18, -2.55]} rotation={[0, -Math.PI / 2, 0]} draw={drawData} />
    </group>
  );
}
