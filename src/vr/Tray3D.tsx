// The instrument tray in 3D: every instrument lies on a steel tray beside the pedestal during a procedure.
// Click it (or point and pull the trigger in VR) to pick it up; the one in hand lifts. Pick it again to put it back.
import { useMemo, useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { useApp } from '../app/store';
import { TOOLS, TRAY, type ToolId } from '../procedures/defs';
import { fitModel, makeToolModel } from '../procedures/toolModels';
import { shownRaycast, vrLog } from './ui3d';

const COLS = 6, CW = 0.1, CH = 0.082;
const W = COLS * CW + 0.04, H = Math.ceil(TRAY.length / COLS) * CH + 0.05;

/** A small name label lying on the tray in front of each instrument. */
function labelTex(text: string) {
  const c = document.createElement('canvas'); c.width = 320; c.height = 56;
  const g = c.getContext('2d')!; g.fillStyle = 'rgba(255,255,255,0.0)'; g.fillRect(0, 0, 320, 56);
  let size = 30; g.font = `600 ${size}px Inter Variable, system-ui, sans-serif`;
  while (g.measureText(text).width > 300 && size > 16) { size -= 2; g.font = `600 ${size}px Inter Variable, system-ui, sans-serif`; }
  g.fillStyle = '#3a3a40'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 160, 30);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

const SHORT: Partial<Record<ToolId, string>> = { needle: 'Drain needle', needleHolder: 'Needle holder', pacingWire: 'Pacing wire', transseptal: 'Transseptal', leadless: 'Leadless pacer', prosthesis: 'Surgical valve', ring: 'Mitral ring', watchman: 'Watchman', pfa: 'PFA catheter', tavr: 'TAVR valve', ice: 'ICE probe', stent: 'Stent', clip: 'Mitral clip', occluder: 'Occluder' };

function Slot({ id, i }: { id: ToolId; i: number }) {
  const held = useApp((s) => s.proc?.held === id);
  const glow = useApp((s) => !!s.proc && s.proc.tool === id && s.proc.held !== id && (s.cs?.tm === 'learn' || s.proc.showGuide));
  const m = useMemo(() => { const t = makeToolModel(id); const o = fitModel(t.group, 0.082); return { o, animate: t.animate }; }, [id]);
  const tex = useMemo(() => labelTex(SHORT[id] ?? TOOLS[id].name), [id]);
  const lift = useRef(0); const g = useRef<THREE.Group>(null);
  const col = i % COLS, row = Math.floor(i / COLS);
  const x = -W / 2 + 0.02 + CW * (col + 0.5), z = -H / 2 + 0.025 + CH * (row + 0.5);
  useFrame((st, dt) => {
    lift.current = THREE.MathUtils.lerp(lift.current, held ? 1 : 0, 1 - Math.exp(-dt * 8));
    if (!g.current) return;
    g.current.position.y = 0.012 + lift.current * 0.05;
    g.current.rotation.y = lift.current * 0.5;
    if (held) m.animate(st.clock.elapsedTime);
  });
  const down = useRef(new Set<number>());
  const press = (e: ThreeEvent<PointerEvent>) => { e.stopPropagation(); down.current.add(e.pointerId); };
  const release = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation(); if (!down.current.delete(e.pointerId)) return;
    vrLog('tray ' + id);
    const s = useApp.getState();
    if (s.proc?.held === id) s.putBackTool(); else s.pickTool(id);
  };
  return (
    <group position={[x, 0, z]}>
      {/* the slot: an invisible box that takes the pointer, and a soft green ring when this is the instrument to take */}
      <mesh name={'tray3d:' + id} position={[0, 0.02, -0.006]} raycast={shownRaycast} onPointerDown={press} onPointerUp={release} onClick={(e) => e.stopPropagation()}
        onPointerOut={(e) => down.current.delete(e.pointerId)}>
        <boxGeometry args={[CW * 0.92, 0.04, CH * 0.78]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      {glow && <mesh rotation-x={-Math.PI / 2} position={[0, 0.004, -0.006]}><ringGeometry args={[0.03, 0.036, 40]} /><meshBasicMaterial color="#30d158" transparent opacity={0.85} toneMapped={false} /></mesh>}
      <group ref={g}><primitive object={m.o} /></group>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.0035, CH * 0.36]}><planeGeometry args={[CW * 0.95, CW * 0.95 * 56 / 320]} /><meshBasicMaterial map={tex} transparent toneMapped={false} /></mesh>
    </group>
  );
}

export function Tray3D() {
  // in VR only: on the laptop the 2D tray and the tool cards do this job, and the 3D tray would sit under them
  const on = useApp((s) => s.xr && !!s.proc && !s.proc.done && s.space === 'heart' && !s.inside);
  const steel = useMemo(() => new THREE.MeshStandardMaterial({ color: 0xd9dce1, metalness: 0.92, roughness: 0.28 }), []);
  if (!on) return null;
  // beside the pedestal at waist height, angled towards the person (in VR it is within arm's reach)
  return (
    <group position={[0.42, 0.93, -0.38]} rotation={[0.18, -0.55, 0]} name="tray3d">
      <mesh material={steel} position={[0, 0, 0]}><boxGeometry args={[W, 0.006, H]} /></mesh>
      {[[0, 0.012, -H / 2, W, 0.004], [0, 0.012, H / 2, W, 0.004], [-W / 2, 0.012, 0, 0.004, H], [W / 2, 0.012, 0, 0.004, H]].map(([x, y, z, w, d], k) => (
        <mesh key={k} material={steel} position={[x, y, z]}><boxGeometry args={[w, 0.022, d]} /></mesh>
      ))}
      {TRAY.map((id, i) => <Slot key={id} id={id} i={i} />)}
    </group>
  );
}
