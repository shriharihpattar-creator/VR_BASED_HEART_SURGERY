// Small 3D UI kit for VR: glass panels and buttons drawn on canvas textures (readable at arm's length).
// Buttons use pointer events, so the controller ray, a hand pinch and the mouse all press them.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { handOf, pulse } from './haptics';

const FONT = 'Inter Variable, system-ui, sans-serif';
/** Raycast only when the object and all its parents are shown (pointer events do not check visibility). */
export function shownRaycast(this: THREE.Mesh, r: THREE.Raycaster, out: THREE.Intersection[]) {
  for (let p: THREE.Object3D | null = this; p; p = p.parent) if (!p.visible) return;
  THREE.Mesh.prototype.raycast.call(this, r, out);
}
/** Last few VR UI pointer events (read by the emulator tests). */
export function vrLog(m: string) { const w = window as unknown as { __vrLog?: string[] }; (w.__vrLog ??= []).push(m); if (w.__vrLog.length > 30) w.__vrLog.shift(); }
const PX_PER_M = 3200; // canvas pixels per metre of panel

function makeTex(wm: number, hm: number) {
  const c = document.createElement('canvas'); c.width = Math.round(wm * PX_PER_M); c.height = Math.round(hm * PX_PER_M);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return { c, t };
}

function wrap(g: CanvasRenderingContext2D, text: string, maxW: number) {
  const out: string[] = []; let line = '';
  for (const w of text.split(' ')) { if (g.measureText(line + w).width > maxW && line) { out.push(line.trim()); line = ''; } line += w + ' '; }
  if (line.trim()) out.push(line.trim());
  return out;
}

export function Button3D({ label, active = false, primary = false, w = 0.15, h = 0.046, position, onPress, onHold, name }: {
  label: string; active?: boolean; primary?: boolean; w?: number; h?: number; position: [number, number, number]; onPress?: () => void;
  /** Act while held (true on press, false on release or when the pointer leaves). */
  onHold?: (on: boolean) => void; name?: string;
}) {
  const [hover, setHover] = useState(false);
  const { c, t } = useMemo(() => makeTex(w, h), [w, h]);
  useEffect(() => {
    const g = c.getContext('2d')!; const W = c.width, H = c.height;
    g.clearRect(0, 0, W, H);
    g.fillStyle = primary ? (hover ? '#0077ed' : '#0066cc') : active ? (hover ? '#0077ed' : '#0066cc') : hover ? '#dcdce1' : '#e8e8ed';
    g.beginPath(); g.roundRect(4, 4, W - 8, H - 8, (H - 8) / 2); g.fill();
    g.fillStyle = primary || active ? '#ffffff' : '#1d1d1f';
    let size = Math.round(H * 0.42); g.font = `600 ${size}px ${FONT}`;
    while (g.measureText(label).width > W - H * 0.6 && size > 20) { size -= 2; g.font = `600 ${size}px ${FONT}`; }
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(label, W / 2, H / 2 + 2);
    t.needsUpdate = true;
  }, [c, t, label, active, primary, hover]);
  // press on release over the button (no click time limit, so a slow trigger pull still works)
  const down = useRef(new Set<number>());
  const onDown = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation(); down.current.add(e.pointerId);
    if (onHold) { pulse(handOf(e), 0.3, 20); vrLog('hold ' + label); onHold(true); }
  };
  const onUp = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation(); if (!down.current.delete(e.pointerId)) return;
    if (onHold) { vrLog('release ' + label); onHold(false); return; }
    pulse(handOf(e), 0.35, 25); vrLog('press ' + label); onPress?.();
  };
  return (
    <mesh position={position} name={name ?? 'vr-button:' + label} userData={{ vrButton: label }} renderOrder={1101} raycast={shownRaycast}
      onPointerOver={(e) => { e.stopPropagation(); setHover(true); vrLog('over ' + label + ' ' + e.pointerType); }}
      onPointerOut={(e) => { setHover(false); if (down.current.delete(e.pointerId) && onHold) onHold(false); vrLog('out ' + label + ' ' + e.pointerType); }}
      onPointerDown={onDown} onPointerUp={onUp} onClick={(e) => e.stopPropagation()}>
      <planeGeometry args={[w, h]} />
      <meshBasicMaterial map={t} transparent toneMapped={false} depthWrite={false} depthTest={false} />
    </mesh>
  );
}

/** Rounded glass card with an optional title and wrapped body text. */
export function Panel3D({ w, h, title, body, children, position, eyebrow }: {
  w: number; h: number; title?: string; eyebrow?: string; body?: string; children?: ReactNode; position?: [number, number, number];
}) {
  const { c, t } = useMemo(() => makeTex(w, h), [w, h]);
  useEffect(() => {
    const g = c.getContext('2d')!; const W = c.width, H = c.height;
    g.clearRect(0, 0, W, H);
    g.fillStyle = 'rgba(250,250,252,0.94)'; g.beginPath(); g.roundRect(0, 0, W, H, 0.03 * PX_PER_M); g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.08)'; g.lineWidth = 3; g.stroke();
    let y = 0.035 * PX_PER_M; const x = 0.022 * PX_PER_M;
    if (eyebrow) { g.fillStyle = '#0066cc'; g.font = `600 ${0.012 * PX_PER_M}px ${FONT}`; g.fillText(eyebrow, x, y); y += 0.022 * PX_PER_M; }
    if (title) {
      g.fillStyle = '#1d1d1f'; g.font = `600 ${0.02 * PX_PER_M}px ${FONT}`;
      for (const line of wrap(g, title, W - 2 * x).slice(0, 3)) { g.fillText(line, x, y + 0.004 * PX_PER_M); y += 0.026 * PX_PER_M; }
    }
    if (body) {
      g.fillStyle = '#424245'; g.font = `400 ${0.0135 * PX_PER_M}px ${FONT}`;
      for (const line of wrap(g, body, W - 2 * x).slice(0, 7)) { g.fillText(line, x, y + 0.004 * PX_PER_M); y += 0.019 * PX_PER_M; }
    }
    t.needsUpdate = true;
  }, [c, t, title, body, eyebrow]);
  return (
    <group position={position}>
      <mesh position={[0, 0, -0.002]} userData={{ vrPanel: true }} renderOrder={position ? 1100.5 : 1100} raycast={shownRaycast} onClick={(e) => e.stopPropagation()}
        onPointerOver={(e) => vrLog('panel over ' + e.pointerType + ' ' + (title ?? eyebrow ?? ''))}>
        <planeGeometry args={[w, h]} />
        <meshBasicMaterial map={t} transparent toneMapped={false} depthWrite={false} depthTest={false} />
      </mesh>
      {children}
    </group>
  );
}

/** Lay out buttons in a grid inside a panel: returns positions for n items. */
export function grid(n: number, cols: number, cw: number, ch: number, x0: number, y0: number, gap = 0.01): [number, number, number][] {
  return Array.from({ length: n }, (_, i) => [x0 + (i % cols) * (cw + gap) + cw / 2, y0 - Math.floor(i / cols) * (ch + gap) - ch / 2, 0.001]);
}
