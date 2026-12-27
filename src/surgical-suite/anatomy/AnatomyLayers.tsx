// The thorax inside the simulated patient, as layers to explore (Z-Anatomy / BodyParts3D, the app's body data):
// skin → chest muscles → rib cage (ribs, sternum, costal cartilages, clavicles) → lungs and the pericardium → heart.
// Each level opens a window in the layers above it (an atlas-style cut-away over the sternum), so the learner sees
// where the heart lies in the body. Clicking (or pointing at) a structure names it. Educational model.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { create } from 'zustand';
import { computeBoundsTree, acceleratedRaycast } from 'three-mesh-bvh';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { loadBodyIndex, loadLayer, loadLayerLo, type BodyIndex, type PartInfo } from '../../body/bodyData';
import { PATIENT_MATRIX, HEART_BODY } from './Patient';
import { useSuite } from '../app/store';
import { useApp } from '../../app/store';

const QUEST = typeof navigator !== 'undefined' && /OculusBrowser|Quest/i.test(navigator.userAgent);
(THREE.BufferGeometry.prototype as unknown as { computeBoundsTree: unknown }).computeBoundsTree = computeBoundsTree;

/** Desktop view while the chest is opened with the instruments: from above, the chest and the instrument tray both in view. */
export const CHEST_VIEW = { eye: new THREE.Vector3(-0.6, 2.15, 0.05), target: new THREE.Vector3(-0.48, 1.0, -0.6) };
export const LEVELS = ['Skin', 'Chest muscles', 'Rib cage and sternum', 'Lungs and pericardium', 'Heart'] as const;
interface AnatomyState { level: number; set: (l: number) => void }
/** Exploration level in the examination: 0 = closed chest … 4 = pericardium open, heart exposed. */
export const useAnatomy = create<AnatomyState>((set) => ({ level: 0, set: (l) => set({ level: Math.max(0, Math.min(LEVELS.length - 1, l)) }) }));

/** Window over the sternum (body coordinates) for each layer, widest at the surface. */
const WINDOWS = [
  { ax: 0.11, ay: 0.17 },   // skin (drawn in Patient.tsx with its own window)
  { ax: 0.1, ay: 0.16 },    // muscles
  { ax: 0.085, ay: 0.145 }, // rib cage
  { ax: 0.05, ay: 0.11 },   // lungs (their front edges) and the pericardium
];
const WIN_C = { x: 0.015, y: 1.3 };
export const insideWindow = (b: THREE.Vector3, w: { ax: number; ay: number }, open: number) =>
  open > 0.01 && b.z > 0.0 && ((b.x - WIN_C.x) / (w.ax * open)) ** 2 + ((b.y - WIN_C.y) / (w.ay * open)) ** 2 < 1;

function layerMaterial(color: string, win: { ax: number; ay: number }, opts: THREE.MeshStandardMaterialParameters = {}) {
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.6, side: THREE.DoubleSide, ...opts });
  const u = { uOpen: { value: 0 } };
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uOpen = u.uOpen;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBody;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBody = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBody; uniform float uOpen;')
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        if (uOpen > 0.01 && vBody.z > 0.0) { vec2 d = (vBody.xy - vec2(${WIN_C.x}, ${WIN_C.y})) / (vec2(${win.ax}, ${win.ay}) * uOpen); if (dot(d, d) < 1.0) discard; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        if (uOpen > 0.01 && vBody.z > 0.0) { vec2 e = (vBody.xy - vec2(${WIN_C.x}, ${WIN_C.y})) / (vec2(${win.ax}, ${win.ay}) * uOpen); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5, 0.1, 0.08), (1.0 - smoothstep(1.0, 1.15, dot(e, e))) * 0.7); }
        if (!gl_FrontFacing) diffuseColor.rgb *= 0.55;`);
  };
  mat.customProgramCacheKey = () => `layer-${win.ax}-${win.ay}`;
  return { mat, u };
}

/** The pericardium (unit sphere, scaled around the heart): opening removes its front part. */
function pericardiumMaterial() {
  const mat = new THREE.MeshStandardMaterial({ color: '#eadbc8', roughness: 0.4, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide });
  const u = { uOpen: { value: 0 } };
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uOpen = u.uOpen;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLoc;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLoc = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLoc; uniform float uOpen;')
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vLoc.z > 1.0 - 1.4 * uOpen) discard;');
  };
  return { mat, u };
}

interface LayerMesh { key: string; geo: THREE.BufferGeometry; parts: PartInfo[]; mat: ReturnType<typeof layerMaterial>; depth: number }

/** Keep only the triangles whose part name matches (a thorax subset of a whole-body layer). */
function subset(g: THREE.BufferGeometry, parts: PartInfo[], re: RegExp): THREE.BufferGeometry | null {
  const keep = new Uint8Array(parts.length); parts.forEach((p, i) => { keep[i] = re.test(p.t ?? p.n) ? 1 : 0; });
  const part = g.getAttribute('aPart'), idx = g.getIndex()!; const out: number[] = [];
  for (let i = 0; i < idx.count; i += 3) { const a = idx.getX(i); if (keep[part.getX(a)]) out.push(a, idx.getX(i + 1), idx.getX(i + 2)); }
  if (!out.length) return null;
  const s = new THREE.BufferGeometry();
  for (const [k, a] of Object.entries(g.attributes)) s.setAttribute(k, a);
  s.setIndex(new THREE.BufferAttribute(new Uint32Array(out), 1));
  s.computeBoundingSphere(); s.computeBoundingBox();
  (s as unknown as { computeBoundsTree: () => void }).computeBoundsTree();
  return s;
}

/** What stays in the open chest (body coordinates): once the breastbone is spread, a sternal retractor holds it open
 *  (blades on the two edges, a toothed rack across the lower end, a crank); once the pericardium is opened, stay
 *  sutures hold its edges up. Simplified shapes. */
function SurgicalHardware({ level }: { level: number }) {
  const steel = useMemo(() => new THREE.MeshStandardMaterial({ color: '#c9ced4', metalness: 0.85, roughness: 0.3 }), []);
  const thread = useMemo(() => new THREE.MeshStandardMaterial({ color: '#2f5f3a', roughness: 0.6 }), []);
  const parts = useMemo(() => {
    const cx = WIN_C.x, cy = WIN_C.y, zs = 0.118;                 // skin over the sternum at body z ≈ 0.118
    const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
    const g: THREE.BufferGeometry[] = [];
    const by = cy - 0.03;                                            // blades on the lower half of the incision
    for (const s of [-1, 1]) {
      const bx = cx + s * 0.074;
      g.push(box(0.003, 0.07, 0.03, bx, by, zs - 0.012));              // blade inside the incision, on the sternal edge
      g.push(box(0.01, 0.07, 0.003, bx + s * 0.005, by, zs + 0.004));  // lip hooked over the edge
      g.push(box(0.008, 0.06, 0.006, bx + s * 0.009, by - 0.055, zs + 0.01)); // arm down to the rack
    }
    g.push(box(0.24, 0.009, 0.007, cx + 0.03, by - 0.088, zs + 0.012)); // toothed rack across the lower end
    for (let i = 0; i < 18; i++) g.push(box(0.0025, 0.003, 0.003, cx - 0.07 + i * 0.01, by - 0.083, zs + 0.012));
    g.push(new THREE.CylinderGeometry(0.007, 0.007, 0.025, 12).rotateX(Math.PI / 2).translate(cx + 0.14, by - 0.088, zs + 0.022));   // crank
    g.push(box(0.04, 0.007, 0.007, cx + 0.14, by - 0.1, zs + 0.034));
    const retractor = mergeGeometries(g)!;
    // stay sutures: from the opened pericardium's rim up and out to the wound edge
    const pc = new THREE.Vector3(HEART_BODY.x, HEART_BODY.y + 0.01, HEART_BODY.z), R = [0.068, 0.082, 0.064];
    const stays = mergeGeometries([40, 140, 220, 320].map((a) => {
      const r = 0.92, x = Math.cos(a * Math.PI / 180) * r, y = Math.sin(a * Math.PI / 180) * r;
      const rim = new THREE.Vector3(pc.x + x * R[0], pc.y + y * R[1], pc.z - 0.4 * R[2] + 0.012);
      const out = new THREE.Vector3(cx + Math.sign(x) * 0.09, rim.y + Math.sign(y) * 0.02, zs + 0.004);
      const mid = rim.clone().lerp(out, 0.5).add(new THREE.Vector3(0, 0, 0.03));
      return new THREE.TubeGeometry(new THREE.CatmullRomCurve3([rim, mid, out]), 20, 0.0007, 5);
    }))!;
    return { retractor, stays };
  }, []);
  useEffect(() => () => { parts.retractor.dispose(); parts.stays.dispose(); steel.dispose(); thread.dispose(); }, [parts, steel, thread]);
  return (
    <>
      <mesh name="sternal-retractor" geometry={parts.retractor} material={steel} visible={level >= 3} castShadow raycast={() => null} />
      <mesh name="stay-sutures" geometry={parts.stays} material={thread} visible={level >= 4} raycast={() => null} />
    </>
  );
}

export function AnatomyLayers({ level, interactive }: { level: number; interactive: boolean }) {
  const [layers, setLayers] = useState<LayerMesh[]>([]);
  const log = useSuite((s) => s.log);
  const [label, setLabel] = useState<{ text: string; at: THREE.Vector3 } | null>(null);
  const opens = useRef<number[]>([0, 0, 0, 0, 0]);
  const peri = useMemo(() => pericardiumMaterial(), []);
  const periOpen = useRef(0);
  const periGeo = useMemo(() => new THREE.SphereGeometry(1, 32, 20), []);

  useEffect(() => {
    let alive = true;
    const base = import.meta.env.BASE_URL;
    (async () => {
      const idx: BodyIndex = await loadBodyIndex(base);
      const load = async (name: string) => { const info = idx.layers[name]; const hi = await loadLayer(base, name, info); return { g: QUEST ? (await loadLayerLo(base, name, info, hi)) ?? hi : hi, parts: info.partsInfo }; };
      const out: LayerMesh[] = [];
      const mus = await load('muscles');
      const m = subset(mus.g, mus.parts, /pectoral|intercostal|serratus anterior|transversus thoracis|subclavius/i);
      if (m) out.push({ key: 'muscles', geo: m, parts: mus.parts, depth: 1, mat: layerMaterial('#8e3a30', WINDOWS[1], { roughness: 0.55 }) });
      const sk = await load('skeleton');
      const bone = subset(sk.g, sk.parts, /\brib\b|ribs|sternum|clavicle|xiphoid|manubrium/i);
      const cart = subset(sk.g, sk.parts, /costal cartilage/i);
      if (bone) out.push({ key: 'bone', geo: bone, parts: sk.parts, depth: 2, mat: layerMaterial('#e6dac0', WINDOWS[2], { roughness: 0.7 }) });
      if (cart) out.push({ key: 'cartilage', geo: cart, parts: sk.parts, depth: 2, mat: layerMaterial('#c9d9de', WINDOWS[2], { roughness: 0.45 }) });
      const org = await load('organs');
      const lung = subset(org.g, org.parts, /lung|trachea|bronch|diaphragm/i);
      if (lung) out.push({ key: 'lungs', geo: lung, parts: org.parts, depth: 3, mat: layerMaterial('#d99393', WINDOWS[3], { roughness: 0.5 }) });
      if (alive) setLayers(out);
    })().catch(() => { /* the patient's skin and the heart still work without the inner layers */ });
    return () => { alive = false; };
  }, []);
  useEffect(() => () => { layers.forEach((l) => { l.geo.dispose(); l.mat.mat.dispose(); }); }, [layers]);

  useFrame((_, dt) => {
    // a layer is open (its window cut) once the level is deeper than it
    for (let d = 1; d <= 4; d++) opens.current[d] += ((level > d ? 1 : 0) - opens.current[d]) * Math.min(1, dt * 2.5);
    layers.forEach((l) => { l.mat.u.uOpen.value = opens.current[l.depth]; });
    periOpen.current += ((level >= 4 ? 1 : 0) - periOpen.current) * Math.min(1, dt * 2.5);
    peri.u.uOpen.value = periOpen.current;
  });

  // desktop: while the chest is opened with the instruments, a view of the chest and the instrument tray; once the heart
  // is exposed, a close view over the chest for the examination
  const { camera, controls, gl } = useThree() as unknown as { camera: THREE.Camera; controls: { target: THREE.Vector3 } | null; gl: THREE.WebGLRenderer };
  const exposed = level >= LEVELS.length - 1;
  // not while the heart is on the workstation (the workstation has its own view; this would pull the camera back over
  // the chest whenever the orbit controls change)
  const station = useApp((a) => a.station);
  useEffect(() => {
    if (!interactive || station || gl.xr.isPresenting || !controls) return;
    const fromP = camera.position.clone(), fromT = controls.target.clone();
    // close view: from above the chest, a little towards the learner's side, so the view goes straight into the opening
    const toP = exposed ? new THREE.Vector3(-0.58, 1.74, -0.56) : CHEST_VIEW.eye.clone();
    const toT = exposed ? new THREE.Vector3(-0.61, 1.1, -0.92) : CHEST_VIEW.target.clone();
    const t0 = performance.now(); let raf = 0;
    const tick = () => { const k = Math.min(1, (performance.now() - t0) / 1200); const e = k * k * (3 - 2 * k); camera.position.lerpVectors(fromP, toP, e); controls.target.lerpVectors(fromT, toT, e); if (k < 1) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [interactive, station, camera, controls, gl, exposed]);

  const toBody = useMemo(() => PATIENT_MATRIX.clone().invert(), []);
  const pick = (l: LayerMesh | null) => (e: ThreeEvent<PointerEvent>) => {
    if (!interactive) return;
    const b = e.point.clone().applyMatrix4(toBody);
    // a point in an opened window is not there: let the event pass to what lies behind it
    if (l && insideWindow(b, WINDOWS[l.depth], opens.current[l.depth])) return;
    if (!l) { const lp = e.object.worldToLocal(e.point.clone()); if (lp.z > 1 - 1.4 * periOpen.current) return; }
    e.stopPropagation();
    let name = 'Pericardium';
    if (l && e.face) { const p = l.geo.getAttribute('aPart').getX(e.face.a); const info = l.parts[p]; name = (info?.t ?? info?.n ?? 'Structure').replace(/\s*\((left|right)\)/i, ' ($1)'); }
    log({ type: 'exam.inspect', payload: { part: name } });
    setLabel({ text: name, at: e.point.clone() });
  };

  return (
    <group>
      <group name="anatomy-layers" matrixAutoUpdate={false} matrix={PATIENT_MATRIX}>
        {layers.map((l) => (
          <mesh key={l.key} name={`layer-${l.key}`} geometry={l.geo} material={l.mat.mat} visible={level >= l.depth}
            onPointerDown={pick(l)} ref={(m) => { if (m) m.raycast = acceleratedRaycast; }} />
        ))}
        <SurgicalHardware level={level} />
        {/* the pericardium: a fibrous sac around the heart (approximate educational shape) */}
        <mesh name="layer-pericardium" geometry={periGeo} material={peri.mat} visible={level >= 3}
          position={[HEART_BODY.x, HEART_BODY.y + 0.01, HEART_BODY.z]} scale={[0.068, 0.082, 0.064]} onPointerDown={pick(null)} />
      </group>
      {label && <Label text={label.text} at={label.at} onDone={() => setLabel(null)} />}
    </group>
  );
}

function Label({ text, at, onDone }: { text: string; at: THREE.Vector3; onDone: () => void }) {
  const tex = useMemo(() => {
    const c = document.createElement('canvas'); c.width = 640; c.height = 96; const g = c.getContext('2d')!;
    g.fillStyle = 'rgba(17,17,17,0.86)'; g.beginPath(); g.roundRect(0, 0, 640, 96, 48); g.fill();
    g.fillStyle = '#fff'; g.font = '600 40px Inter Variable, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text.slice(0, 34), 320, 50);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }, [text]);
  useEffect(() => { const id = setTimeout(onDone, 3000); return () => { clearTimeout(id); tex.dispose(); }; }, [tex, onDone]);
  return <sprite position={[at.x, at.y + 0.08, at.z]} scale={[0.3, 0.045, 1]}><spriteMaterial map={tex} depthTest={false} transparent /></sprite>;
}
