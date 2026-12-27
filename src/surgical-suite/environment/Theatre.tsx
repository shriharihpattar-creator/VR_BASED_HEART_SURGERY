// The theatre at runtime: the static scene merged into one mesh per material (about 22 draw calls), lit by the
// per-vertex bake (AO + ceiling light, tools/bake_suite.mjs), one real-time shadow-casting light (the surgical light),
// and reflections from a cube map of this room rendered once after loading (not a generic outdoor HDRI).
// Also the parts that move or change: the hermetic sliding door, the wall clock and the scrub-area sign.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { buildSuite, mergeSuite, vertexCounts, MATERIALS, TRANSPARENT, DOOR, TRAY, type Variant } from './theatre';
import { theatreMaterials } from './materials';
import { physio, useSuite } from '../app/store';
import type { Rect } from './nav';
import { InstrumentSets } from './InstrumentSets';
import { loaded } from '../../ui/curtain';
import { useApp } from '../../app/store';
import { STATION } from '../station/station';

const QUEST = typeof navigator !== 'undefined' && /OculusBrowser|Quest/i.test(navigator.userAgent);

async function loadBake(variant: Variant): Promise<{ keys: string[]; counts: number[]; data: Uint8Array; giRange: number } | null> {
  try {
    const base = import.meta.env.BASE_URL;
    const m = await (await fetch(`${base}models/suite/bake-${variant}.json`)).json() as { v: number; keys: string[]; counts: number[]; giRange: number };
    let buf = await (await fetch(`${base}models/suite/bake-${variant}.bin`)).arrayBuffer();
    const h = new Uint8Array(buf, 0, 2);
    if (h[0] === 0x1f && h[1] === 0x8b) buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    if (m.v !== 1 || !Array.isArray(m.keys) || !Array.isArray(m.counts)) return null;
    return { keys: m.keys, counts: m.counts, data: new Uint8Array(buf), giRange: m.giRange };
  } catch { return null; }
}

function Clock() {
  const { tex, g } = useMemo(() => { const c = document.createElement('canvas'); c.width = 256; c.height = 128; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return { tex: t, g: c.getContext('2d')! }; }, []);
  const last = useRef(-1);
  useFrame(() => {
    const s = Math.floor(physio.t); if (s === last.current) return; last.current = s;
    g.fillStyle = '#0e1012'; g.fillRect(0, 0, 256, 128);
    g.fillStyle = '#ff5a4e'; g.font = '600 56px Inter Variable, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(`${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`, 128, 58);
    g.fillStyle = '#8a9099'; g.font = '500 16px Inter Variable, system-ui, sans-serif'; g.fillText('ELAPSED', 128, 104);
    tex.needsUpdate = true;
  });
  useEffect(() => () => tex.dispose(), [tex]);
  return (
    <group position={[-1.2, 2.3, -3.47]}>
      <mesh position={[0, 0, -0.012]}><boxGeometry args={[0.56, 0.3, 0.02]} /><meshStandardMaterial color="#2a2e33" roughness={0.4} /></mesh>
      <mesh><planeGeometry args={[0.5, 0.25]} /><meshBasicMaterial map={tex} toneMapped={false} /></mesh>
    </group>
  );
}

/** The wall display of the light-handle camera: the operative field seen from above, live (a small render every few
 *  frames; less often on the Quest). */
function FieldCamera() {
  const { gl, scene } = useThree();
  const rt = useMemo(() => new THREE.WebGLRenderTarget(QUEST ? 256 : 448, QUEST ? 150 : 256, { colorSpace: THREE.SRGBColorSpace }), []);
  const cam = useMemo(() => { const c = new THREE.PerspectiveCamera(34, 448 / 256, 0.05, 6); c.position.set(-0.6, 1.98, -0.78); c.lookAt(-0.62, 1.1, -0.93); return c; }, []);
  const n = useRef(0);
  // it films where the work is: the open chest, or the heart on the workstation
  const station = useApp((a) => a.station);
  useEffect(() => { if (station) { cam.position.set(STATION.p.x + 0.06, 1.92, STATION.p.z + 0.3); cam.lookAt(STATION.p); } else { cam.position.set(-0.6, 1.98, -0.78); cam.lookAt(-0.62, 1.1, -0.93); } }, [cam, station]);
  useFrame(() => {
    if (n.current++ % ((QUEST ? 12 : 4) * (station ? 2 : 1)) !== 0) return;   // the detailed heart costs more to film
    const xr = gl.xr.enabled, sh = gl.shadowMap.autoUpdate, prev = gl.getRenderTarget();
    gl.xr.enabled = false; gl.shadowMap.autoUpdate = false;
    gl.setRenderTarget(rt); gl.render(scene, cam); gl.setRenderTarget(prev);
    gl.xr.enabled = xr; gl.shadowMap.autoUpdate = sh;
  });
  useEffect(() => () => rt.dispose(), [rt]);
  return (
    <group position={[0.95, 1.85, -3.442]}>
      <mesh name="field-camera-display"><planeGeometry args={[1.2, 0.69]} /><meshBasicMaterial map={rt.texture} toneMapped={false} /></mesh>
      <Sign text="Field camera" position={[-0.42, 0.42, 0]} rotation={[0, 0, 0]} />
    </group>
  );
}

/** The count board on the wall: the safety checklist steps; the swab, needle and instrument counts are left blank (not simulated). */
function CountBoard() {
  const to = useSuite((st) => (st.timeout?.done ? (st.timeout.skipped ? 'skipped' : '✓') : st.timeout ? 'in progress' : '—'));
  const tex = useMemo(() => {
    const c = document.createElement('canvas'); c.width = 512; c.height = 360; const g = c.getContext('2d')!;
    g.fillStyle = '#f7f8f9'; g.fillRect(0, 0, 512, 360);
    g.fillStyle = '#1d2a3a'; g.font = '700 30px Inter Variable, system-ui, sans-serif'; g.fillText('Theatre 1 · count board', 24, 46);
    g.font = '500 22px Inter Variable, system-ui, sans-serif'; g.fillStyle = '#3d4148';
    g.fillText('Patient: simulated patient (training)', 24, 86);
    const rows: [string, string][] = [['Sign in', '✓'], ['Time out', to], ['Sign out', '—'], ['Swabs', '—'], ['Needles', '—'], ['Instruments', '—']];
    rows.forEach(([a, b], i) => { g.fillStyle = '#3d4148'; g.fillText(a, 24, 132 + i * 36); g.fillStyle = '#1f7a45'; g.fillText(b, 300, 132 + i * 36); });
    g.strokeStyle = '#c6cbd1'; g.lineWidth = 2; g.strokeRect(10, 10, 492, 340);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }, [to]);
  useEffect(() => () => tex.dispose(), [tex]);
  return <mesh position={[-2.4, 1.6, -3.46]}><planeGeometry args={[0.96, 0.68]} /><meshStandardMaterial map={tex} roughness={0.6} /></mesh>;
}

function Sign({ text, position, rotation }: { text: string; position: [number, number, number]; rotation: [number, number, number] }) {
  const tex = useMemo(() => {
    const c = document.createElement('canvas'); c.width = 512; c.height = 128; const g = c.getContext('2d')!;
    g.fillStyle = '#2f6f9f'; g.fillRect(0, 0, 512, 128); g.fillStyle = '#fff'; g.font = '600 52px Inter Variable, system-ui, sans-serif'; g.textBaseline = 'middle'; g.fillText(text, 32, 66);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }, [text]);
  useEffect(() => () => tex.dispose(), [tex]);
  return <mesh position={position} rotation={rotation}><planeGeometry args={[0.6, 0.15]} /><meshStandardMaterial map={tex} roughness={0.5} /></mesh>;
}

/** What casts a shadow: the furniture and equipment, not the room's shell, the lights or clear things. */
const CASTS = new Set(['steel', 'steelDark', 'white', 'offWhite', 'grey', 'graphite', 'black', 'rubber', 'drape', 'gelPad', 'screen', 'red', 'blueAccent', 'tubeRed', 'tubeBlue', 'apron', 'wood']);

/** Draws nothing itself: only its shadow counts. */
const CASTER = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false, side: THREE.DoubleSide });

/** Hermetic sliding door: slides along the theatre side of the wall when someone is within 1.5 m. */
function SlidingDoor({ open }: { open: () => boolean }) {
  const leaf = useRef<THREE.Group>(null);
  const k = useRef(0);
  useFrame((_, dt) => {
    k.current = THREE.MathUtils.damp(k.current, open() ? 1 : 0, 3.5, dt);
    if (leaf.current) leaf.current.position.x = -1.6 - k.current * 1.62;
  });
  const w = DOOR.x1 - DOOR.x0 + 0.04;
  return (
    <group ref={leaf} position={[-1.6, DOOR.h / 2, DOOR.z - 0.06]} name="sliding-door">
      <mesh><boxGeometry args={[w, DOOR.h, 0.05]} /><meshPhysicalMaterial color="#e6e9ec" roughness={0.45} clearcoat={0.2} /></mesh>
      <mesh position={[0, 0.35, 0]}><boxGeometry args={[0.42, 0.52, 0.052]} /><meshPhysicalMaterial color="#cfe3ee" roughness={0.05} transparent opacity={0.3} /></mesh>
      <mesh position={[0.62, -0.05, 0.04]}><boxGeometry args={[0.03, 0.5, 0.03]} /><meshPhysicalMaterial color="#cfd4d8" metalness={1} roughness={0.3} /></mesh>
      <mesh position={[0, -DOOR.h / 2 + 0.1, 0.03]}><boxGeometry args={[w - 0.04, 0.18, 0.01]} /><meshPhysicalMaterial color="#cfd4d8" metalness={1} roughness={0.35} /></mesh>
    </group>
  );
}

export interface TheatreProps {
  variant: Variant;
  /** whether the learner (camera) is near enough to open the door */
  doorOpen: () => boolean;
  onColliders?: (c: Rect[]) => void;
  onFloorDoubleClick?: (p: THREE.Vector3) => void;
  trayGlow?: boolean;
}

export function Theatre({ variant, doorOpen, onColliders, onFloorDoubleClick, trayGlow }: TheatreProps) {
  const { scene, gl } = useThree();
  const built = useMemo(() => { const { parts, colliders } = buildSuite(variant); return { merged: mergeSuite(parts), colliders }; }, [variant]);
  const mats = useMemo(() => theatreMaterials(), []);
  const caster = useMemo(() => {
    const parts = MATERIALS.filter((k) => CASTS.has(k) && built.merged[k]).map((k) => { const s = built.merged[k], g = new THREE.BufferGeometry(); g.setAttribute('position', s.getAttribute('position').clone()); if (s.index) g.setIndex(s.index.clone()); return s.index ? g.toNonIndexed() : g; });
    return mergeGeometries(parts) ?? new THREE.BufferGeometry();
  }, [built]);
  useEffect(() => () => caster.dispose(), [caster]);
  const ready = useRef(false);

  useEffect(() => { onColliders?.(built.colliders as Rect[]); }, [built, onColliders]);

  // default bake until the real one arrives (AO 1, moderate light), then the real bake if it matches the geometry
  useEffect(() => {
    let alive = true;
    for (const g of Object.values(built.merged)) { const n = g.getAttribute('position').count; const a = new Uint8Array(n * 2); for (let i = 0; i < n; i++) { a[i * 2] = 255; a[i * 2 + 1] = 120; } g.setAttribute('aBake', new THREE.BufferAttribute(a, 2, true)); }
    loadBake(variant).finally(() => { if (alive) loaded.theatre = true; }).then((b) => {
      if (!alive || !b) { if (import.meta.env.DEV) console.warn('[suite] no lighting bake for', variant); return; }
      const counts = vertexCounts(built.merged);
      const ok = b.keys.every((k, i) => counts[k] === b.counts[i]) && Object.keys(counts).length === b.keys.length;
      if (!ok) { if (import.meta.env.DEV) console.warn('[suite] lighting bake is stale; run node tools/bake_suite.mjs'); return; }
      let o = 0;
      for (const [i, k] of b.keys.entries()) {
        const n = b.counts[i]; built.merged[k].setAttribute('aBake', new THREE.BufferAttribute(b.data.slice(o * 2, (o + n) * 2), 2, true)); o += n;
      }
      mats.bakeGI.value = b.giRange;
      ready.current = true;
    });
    return () => { alive = false; loaded.theatre = false; };
  }, [built, variant, mats]);

  // reflections: render this room into a cube map once, from the middle of the theatre (redone when the bake lands)
  const envDone = useRef(0);
  useFrame(() => {
    const want = ready.current ? 2 : 1;
    if (envDone.current >= want) return;
    envDone.current = want;
    const pmrem = new THREE.PMREMGenerator(gl);
    const rt = pmrem.fromScene(scene as THREE.Scene, 0.02, 0.05, 20, { size: QUEST ? 128 : 256, position: new THREE.Vector3(0, 1.6, -0.4) });
    const old = (scene as THREE.Scene).environment; (scene as THREE.Scene).environment = rt.texture; (scene as THREE.Scene).environmentIntensity = 0.9;
    if (old && old !== rt.texture) old.dispose();
    pmrem.dispose();
  });

  useEffect(() => () => { for (const g of Object.values(built.merged)) g.dispose(); }, [built]);
  useEffect(() => () => mats.dispose(), [mats]);

  const onFloor = (e: ThreeEvent<MouseEvent>) => { if (e.face && e.face.normal.y > 0.7 && onFloorDoubleClick) { e.stopPropagation(); onFloorDoubleClick(e.point.clone()); } };
  return (
    <group name="theatre">
      {MATERIALS.filter((k) => built.merged[k]).map((k) => (
        <mesh key={k} name={`theatre-${k}`} geometry={built.merged[k]} material={mats.byKey[k]} receiveShadow={!TRANSPARENT.has(k)}
          renderOrder={TRANSPARENT.has(k) ? 2 : 0} onDoubleClick={k === 'floor' ? onFloor : undefined} />
      ))}
      <SlidingDoor open={doorOpen} />
      <Clock />
      <FieldCamera />
      <CountBoard />
      <Sign text="Scrub area" position={[-3.44, 2.05, 4.15]} rotation={[0, Math.PI / 2, 0]} />
      <Sign text="Theatre 1" position={[-0.2, 2.25, 3.52]} rotation={[0, 0, 0]} />
      {!QUEST && <mesh name="theatre-shadow" geometry={caster} material={CASTER} castShadow raycast={() => {}} />}
      <InstrumentSets />
      <TheatreLights />
      <TrayRing glow={!!trayGlow} />
    </group>
  );
}

/** The heart's examination ring on the tray; it glows when the team points the learner to the tray. */
function TrayRing({ glow }: { glow: boolean }) {
  const m = useRef<THREE.MeshPhysicalMaterial>(null);
  useFrame(({ clock }) => { if (m.current) m.current.emissiveIntensity = glow ? 0.35 + 0.25 * Math.sin(clock.elapsedTime * 4) : 0; });
  return <mesh position={[TRAY.x, TRAY.y + 0.0245, TRAY.z]} rotation-x={-Math.PI / 2}><ringGeometry args={[0.072, 0.085, 48]} /><meshPhysicalMaterial ref={m} color="#cfd4d8" metalness={0.8} roughness={0.3} emissive="#2f8cff" emissiveIntensity={0} /></mesh>;
}

/** Shadow maps: the surgical light, and the ceiling canopy's soft light for the whole room (people and equipment stand on
 *  the floor instead of floating). Refreshed every second frame; none on the Quest. */
function ShadowClock() {
  const gl = useThree((t) => t.gl); const n = useRef(0);
  useEffect(() => { if (QUEST) return; gl.shadowMap.autoUpdate = false; gl.shadowMap.needsUpdate = true; return () => { gl.shadowMap.autoUpdate = true; }; }, [gl]);
  useFrame(() => { if (!QUEST && n.current++ % 2 === 0) gl.shadowMap.needsUpdate = true; });
  return null;
}

/** One real-time shadow-casting light: the surgical light (~4500 K) on the field and tray. Low fill; the bake does the rest. */
function TheatreLights() {
  const spot = useRef<THREE.SpotLight>(null);
  // the lamp is turned to the work: the tray and the chest, or the heart on the workstation
  const station = useApp((a) => a.station);
  useFrame((_, dt) => {
    const s = spot.current; if (!s) return; const k = 1 - Math.exp(-dt * 2.5), T = s.target.position;
    T.set(THREE.MathUtils.lerp(T.x || TRAY.x, station ? STATION.p.x : TRAY.x, k), THREE.MathUtils.lerp(T.y || TRAY.y, station ? STATION.p.y : TRAY.y, k), THREE.MathUtils.lerp(T.z || TRAY.z, station ? STATION.p.z : TRAY.z, k)); s.target.updateMatrixWorld();
    s.intensity = THREE.MathUtils.lerp(s.intensity, station ? 4.2 : 14, k);   // the heart on its stand is closer to the lamp
  });
  return (
    <>
      <hemisphereLight args={['#f3f7fb', '#8e979f', 0.35]} />
      {/* the canopy's light on people and loose objects (static surfaces already have it baked) */}
      <directionalLight position={[0.8, 3.0, 1.2]} intensity={0.7} color="#f4f8ff" />
      {/* the same light from almost straight above, with shadows; it starts below the ceiling canopy, so that casts none */}
      <directionalLight position={[0.3, 2.35, 0.2]} intensity={0.8} color="#f4f8ff" castShadow={!QUEST} shadow-mapSize-width={2048} shadow-mapSize-height={2048}
        shadow-camera-left={-3.6} shadow-camera-right={3.6} shadow-camera-top={3.6} shadow-camera-bottom={-3.6} shadow-camera-near={0} shadow-camera-far={3.2} shadow-radius={5} shadow-bias={-0.0006} shadow-normalBias={0.03} />
      <ShadowClock />
      <spotLight ref={spot} position={[0.45, 2.1, -0.42]} angle={0.55} penumbra={0.7} intensity={14} decay={2} color="#fff1e2"
        castShadow={!QUEST} shadow-mapSize-width={1024} shadow-mapSize-height={1024} shadow-camera-near={0.25} shadow-camera-far={3} shadow-radius={3} shadow-bias={-0.0004} shadow-normalBias={0.02} />
    </>
  );
}
