// Surgical skills on a synthetic practice pad, on the Mayo tray in the theatre: a scalpel, forceps, a needle holder and
// scissors at real size. A guided sequence: incise along the dotted line, hold the edge with the forceps, place three
// stitches with the needle holder, cut the ends with the scissors. Educational skills practice, not a procedure on a
// patient, and not clinically validated. Haptics are controller vibration only (no force feedback).
//   desktop  press on an instrument and drag: its tip follows the pointer on the pad; let go to put it back.
//   XR       grip (or hand grab, or trigger ray) on an instrument to hold it; touch the pad with its tip; release to
//            put it back on the tray.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { create } from 'zustand';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { makeToolModel } from '../../procedures/toolModels';
import { TRAY } from '../environment/theatre';
import { handOf, pulse } from '../../vr/haptics';
import { physio, useSuite } from '../app/store';
import type { Hand } from '../types';

export type InstrumentId = 'scalpel' | 'forceps' | 'retractor' | 'needleHolder' | 'ring' | 'scissors';
export const INSTRUMENT_NAME: Record<InstrumentId, string> = { scalpel: 'scalpel', forceps: 'forceps', retractor: 'retractor', needleHolder: 'needle holder', ring: 'annuloplasty ring', scissors: 'scissors' };

interface Step { tool: InstrumentId; act: 'pick' | 'incise' | 'hold' | 'stitch' | 'cut' | 'open' | 'identify' | 'hhold' | 'hstitch' | 'place' | 'hcut' | 'press'; text: string; n?: number; target?: string; label?: string; short?: string }
export type SkillMode = 'pad' | 'heart';
export const STEPS: Step[] = [
  { tool: 'scalpel', act: 'pick', text: 'Pick up the scalpel (glowing ring on the tray).' },
  { tool: 'scalpel', act: 'incise', text: 'Draw the scalpel tip along the dotted line on the pad.' },
  { tool: 'forceps', act: 'pick', text: 'Put the scalpel back. Pick up the forceps.' },
  { tool: 'forceps', act: 'hold', text: 'Touch the edge of the incision with the forceps tips.' },
  { tool: 'needleHolder', act: 'pick', text: 'Pick up the needle holder.' },
  { tool: 'needleHolder', act: 'stitch', n: 0, text: 'Touch the blue marks to place three stitches (1 of 3).' },
  { tool: 'needleHolder', act: 'stitch', n: 1, text: 'Place the next stitch at a blue mark (2 of 3).' },
  { tool: 'needleHolder', act: 'stitch', n: 2, text: 'Place the last stitch (3 of 3).' },
  { tool: 'scissors', act: 'pick', text: 'Pick up the scissors.' },
  { tool: 'scissors', act: 'cut', text: 'Touch the stitches with the scissors tips to cut the ends.' },
];
/** Heart operation: a guided mitral valve repair practice in the patient, following the app's mitral valve repair
 *  procedure data (src/procedures/defs.ts → mvRepair), simplified and NOT medically reviewed. */
export const HEART_STEPS: Step[] = [
  { tool: 'retractor', act: 'pick', short: 'pick the retractor', text: 'Pick up the retractor (glowing ring on the tray).' },
  { tool: 'retractor', act: 'open', short: 'open the chest', text: "The breastbone has been divided. Touch the patient's chest with the retractor to spread it; the pericardium and the left atrium are opened for you." },
  { tool: 'retractor', act: 'identify', target: 'Mitral valve', short: 'identify the mitral valve', text: 'Identify the mitral valve: click (or point at and pull the trigger on) it inside the opened heart.' },
  { tool: 'forceps', act: 'pick', short: 'pick the forceps', text: 'Put the retractor back and pick up the forceps.' },
  { tool: 'forceps', act: 'hhold', short: 'lift the back flap', text: 'Lift the back flap of the mitral valve with the forceps: touch the yellow mark to find the floppy part.' },
  { tool: 'needleHolder', act: 'pick', short: 'pick the needle holder', text: 'Pick up the needle holder.' },
  { tool: 'needleHolder', act: 'hstitch', n: 0, short: 'stitch 1', text: 'Pass the needle around the valve ring: touch a blue entry mark, then its white exit mark (stitch 1 of 3).' },
  { tool: 'needleHolder', act: 'hstitch', n: 1, short: 'stitch 2', text: 'Next stitch: blue entry mark, then its white exit mark (2 of 3).' },
  { tool: 'needleHolder', act: 'hstitch', n: 2, short: 'stitch 3', text: 'Last stitch: blue entry mark, then its white exit mark (3 of 3).' },
  { tool: 'ring', act: 'pick', short: 'pick the ring', text: 'Pick up the annuloplasty ring.' },
  { tool: 'ring', act: 'place', short: 'seat the ring', text: 'Pass the stitches through the ring: bring it down onto the mitral valve to seat it.' },
  { tool: 'scissors', act: 'pick', short: 'pick the scissors', text: 'Pick up the scissors.' },
  { tool: 'scissors', act: 'hcut', short: 'cut the ends', text: 'Touch a stitch with the scissors to cut the ends.' },
  { tool: 'scissors', act: 'press', label: 'Test the valve', short: 'test the valve', text: 'Fill the left ventricle with saline and watch the valve close: press "Test the valve".' },
];
export const stepsFor = (m: SkillMode) => (m === 'heart' ? HEART_STEPS : STEPS);

interface SkillsState { mode: SkillMode; step: number; cut: number; stitches: number; hint: string | null; held: InstrumentId | null; set: (p: Partial<SkillsState>) => void; reset: (mode?: SkillMode) => void }
export const useSkills = create<SkillsState>((set) => ({
  mode: 'pad', step: 0, cut: 0, stitches: 0, hint: null, held: null,
  set: (p) => set(p),
  reset: (mode = 'pad') => { set({ mode, step: 0, cut: 0, stitches: 0, hint: null, held: null }); examHeart.open = 0; },
}));
export const skillsDone = (s: { step: number; mode: SkillMode }) => s.step >= stepsFor(s.mode).length;
/** A step done with a button rather than an instrument (the saline test). */
export function pressStep(hand: Hand = 'mouse') {
  const k = useSkills.getState(); const st = stepsFor(k.mode)[k.step];
  if (!st || st.act !== 'press') return;
  useSuite.getState().log({ type: 'skills.step', payload: { step: 'heart: saline test, the flaps meet and the valve does not leak (simulated)', tool: 'saline test', hand } });
  k.set({ step: k.step + 1, hint: null });
  if (k.step + 1 >= stepsFor(k.mode).length) useSuite.getState().sayLine('heart.done');
}

// layout on the Mayo tray (metres, world space)
const PAD = { x: TRAY.x, y: TRAY.y + 0.03, z: TRAY.z, w: 0.2, h: 0.012, d: 0.12 };
const PAD_TOP = PAD.y + PAD.h / 2;
const LINE = { x0: PAD.x - 0.07, x1: PAD.x + 0.07, z: PAD.z };
const SEGS = 20;
const STITCH_X = [-0.045, 0, 0.045].map((d) => PAD.x + d);
const SLOT: Record<InstrumentId, [number, number, number]> = {
  scalpel: [TRAY.x - 0.24, TRAY.y + 0.01, TRAY.z], forceps: [TRAY.x - 0.19, TRAY.y + 0.01, TRAY.z], retractor: [TRAY.x - 0.14, TRAY.y + 0.01, TRAY.z],
  needleHolder: [TRAY.x + 0.14, TRAY.y + 0.01, TRAY.z], ring: [TRAY.x + 0.19, TRAY.y + 0.01, TRAY.z], scissors: [TRAY.x + 0.24, TRAY.y + 0.01, TRAY.z],
};
const ORDER: InstrumentId[] = ['scalpel', 'forceps', 'retractor', 'needleHolder', 'ring', 'scissors'];
/** Shared with ExamHeart: the heart's root group (heart-local metres) and how far it is opened (0..1). */
export const examHeart = { root: null as THREE.Group | null, open: 0, opening: false, identify: null as ((name: string, hand: Hand) => void) | null, geo: null as THREE.BufferGeometry | null, centers: null as THREE.Vector3[] | null, marks: [false, false, false], ring: false };
// mitral valve (heart_data label, × 0.125 m per unit) and three stitch marks around it, in heart-local metres
const MITRAL = new THREE.Vector3(0.0059, -0.0402, -0.2328).multiplyScalar(0.125);
const DIRS = [90, 210, 330].map((a) => new THREE.Vector3(Math.cos(a * Math.PI / 180), Math.sin(a * Math.PI / 180), 0));
/** Stitch entry (blue, outside the valve ring) and exit (white, inside) marks, and the back-flap mark (heart-local metres). */
const ENTRY = DIRS.map((d) => MITRAL.clone().addScaledVector(d, 0.019));
const EXIT = DIRS.map((d) => MITRAL.clone().addScaledVector(d, 0.007));
const LEAFLET = MITRAL.clone().add(new THREE.Vector3(0, -0.009, 0.002));
const SEW_TOL = 0.0075;
const DEMO_DIR = new THREE.Vector3(0.25, -0.9, -0.35).normalize();
/** The surgeon's demonstration: a see-through instrument showing the move. */
const ghostMat = new THREE.MeshBasicMaterial({ color: '#7fd4ff', transparent: true, opacity: 0.45, depthWrite: false });
// laid flat with the tips pointing away from the learner (-z)
const REST_Q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 2, 0));

function scalpel() {
  const g = new THREE.Group();
  const steel = new THREE.MeshStandardMaterial({ color: 0xc9ced6, metalness: 0.95, roughness: 0.22 });
  const blade = new THREE.MeshStandardMaterial({ color: 0xe8ecf0, metalness: 1, roughness: 0.12 });
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.005, 0.011), steel); handle.position.x = -0.02; g.add(handle);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.0055, 0.009), new THREE.MeshStandardMaterial({ color: 0x8e949c, metalness: 0.8, roughness: 0.5 })); grip.position.x = -0.03; g.add(grip);
  const sh = new THREE.Shape(); sh.moveTo(0, -0.004); sh.lineTo(0.03, -0.003); sh.quadraticCurveTo(0.042, 0.0, 0.034, 0.006); sh.lineTo(0, 0.005); sh.closePath();
  const b = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.0006, bevelEnabled: false }), blade); b.rotation.x = Math.PI / 2; b.position.set(0.035, 0, 0); g.add(b);
  return g;
}

/** Merge an instrument's parts into one mesh per material (fewer draw calls; the Suite does not animate the parts). */
function mergeByMaterial(src: THREE.Group): THREE.Group {
  src.updateMatrixWorld(true);
  const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>();
  src.traverse((o) => {
    const m = o as THREE.Mesh; if (!m.isMesh || Array.isArray(m.material)) return;
    let g = m.geometry.clone().applyMatrix4(m.matrixWorld);
    g = g.index ? g.toNonIndexed() : g;
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    (byMat.get(m.material) ?? byMat.set(m.material, []).get(m.material)!).push(g);
  });
  const out = new THREE.Group();
  for (const [mat, list] of byMat) { const g = mergeGeometries(list); if (g) out.add(new THREE.Mesh(g, mat)); }
  return out;
}

function buildInstrument(id: InstrumentId) {
  const g = mergeByMaterial(id === 'scalpel' ? scalpel() : makeToolModel(id).group);
  g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.userData.instrument = id; } });
  const box = new THREE.Box3().setFromObject(g);
  const tip = new THREE.Vector3(box.max.x, (box.min.y + box.max.y) / 2, (box.min.z + box.max.z) / 2);
  // an invisible, slightly larger box makes small instruments easy to grab (and to hit with the ray)
  const size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
  const hit = new THREE.Mesh(new THREE.BoxGeometry(size.x + 0.012, Math.max(size.y, 0.012) + 0.006, Math.max(size.z, 0.014) + 0.012), new THREE.MeshBasicMaterial({ visible: false }));
  hit.position.copy(c); hit.name = `instrument-${id}`; g.add(hit);
  g.position.set(...SLOT[id]); g.quaternion.copy(REST_Q); g.name = `tool-${id}`;
  return { group: g, tip };
}

type PointerPose = { pointerPosition: THREE.Vector3; pointerQuaternion: THREE.Quaternion };

export function Instruments({ active }: { active: boolean }) {
  const { camera, controls, gl } = useThree() as unknown as { camera: THREE.Camera; controls: { enabled: boolean; target: THREE.Vector3 } | null; gl: THREE.WebGLRenderer };
  const log = useSuite((s) => s.log);
  const sessionId = useSuite((s) => s.sessionId);
  const tools = useMemo(() => Object.fromEntries(ORDER.map((id) => [id, buildInstrument(id)])) as Record<InstrumentId, ReturnType<typeof buildInstrument>>, []);
  // free the instruments' geometry when the Suite closes
  useEffect(() => () => { for (const t of Object.values(tools)) t.group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry.dispose(); }); }, [tools]);
  const cutSegs = useRef(new Array<boolean>(SEGS).fill(false));
  const segs = useRef<THREE.InstancedMesh>(null);
  const setSeg = (k: number, on: boolean) => {
    const m = segs.current; if (!m) return;
    const w = (LINE.x1 - LINE.x0) / SEGS;
    m.setMatrixAt(k, new THREE.Matrix4().makeScale(on ? 1 : 0, on ? 1 : 0, on ? 1 : 0).setPosition(LINE.x0 + (k + 0.5) * w, PAD_TOP + 0.0006, LINE.z));
    m.instanceMatrix.needsUpdate = true;
  };
  const sutures = useRef<THREE.Group[]>([]);
  const ring = useRef<THREE.Mesh>(null);
  const held = useRef<{ id: InstrumentId; hand: Hand; pointer: number; offset: THREE.Matrix4 | null } | null>(null);
  const placed = useRef(new Set<number>());
  const hplaced = useRef(new Set<number>());
  const heartFx = useRef<THREE.Group>(null);
  const hsut = useRef<THREE.Mesh[]>([]);
  const hring = useRef<THREE.Mesh>(null);
  const prevTip = useRef<THREE.Vector3 | null>(null);
  const beat = useRef(false);
  const entry = useRef<{ i: number; t: number } | null>(null);
  const errs = useRef(new Map<number, number>());
  const demo = useRef<{ tool: InstrumentId | null; path: THREE.Vector3[]; t0: number } | null>(null);
  const ghost = useRef<THREE.Group>(null);
  const glow = useRef<THREE.Mesh>(null);
  const leaflet = useRef<THREE.Mesh>(null);
  const clearVisuals = () => {
    cutSegs.current.fill(false); placed.current.clear(); hplaced.current.clear();
    for (let k = 0; k < SEGS; k++) setSeg(k, false); sutures.current.forEach((g) => { g.visible = false; g.userData.cut = false; });
    hsut.current.forEach((m) => { m.visible = false; m.userData.cut = false; }); if (hring.current) hring.current.visible = false;
    entry.current = null; errs.current.clear(); demo.current = null; ghost.current?.clear();
    examHeart.open = 0; examHeart.opening = false; examHeart.marks = [false, false, false]; examHeart.ring = false;
  };

  // a new session starts the task again
  useEffect(() => {
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- clearVisuals only touches refs
    if (!sessionId) return;
    useSkills.getState().reset(); clearVisuals();
  }, [sessionId]); // oxlint-disable-line react/exhaustive-effect-dependencies
  // switching between the pad and the heart starts that task from its first step
  const mode = useSkills((k) => k.mode);
  // oxlint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { clearVisuals(); if (mode === 'heart' && active) useSuite.getState().sayLine('heart.intro'); }, [mode]); // oxlint-disable-line react/exhaustive-effect-dependencies
  // desktop: bring the view down to the tray when the task begins
  useEffect(() => {
    if (!active || gl.xr.isPresenting || !controls) return;
    const fromP = camera.position.clone(), fromT = controls.target.clone();
    // heart operation: a little higher and further back, so the hologram above the table is in view too
    const heart = mode === 'heart';
    // heart operation: the patient's chest and the instrument tray both in view
    // (the camera looks a little to the left of the work so the instruction panel at the bottom left covers none of it)
    const toP = heart ? new THREE.Vector3(-0.3, 1.62, 0.28) : new THREE.Vector3(TRAY.x - 0.16, 1.42, TRAY.z + 0.5);
    const toT = heart ? new THREE.Vector3(-0.42, 1.02, -0.62) : new THREE.Vector3(TRAY.x - 0.2, TRAY.y, TRAY.z - 0.02);
    let raf = 0; const t0 = performance.now();
    // time-based (1.2 s whatever the frame rate)
    const tick = () => { const k = Math.min(1, (performance.now() - t0) / 1200); const e = k * k * (3 - 2 * k); camera.position.lerpVectors(fromP, toP, e); controls.target.lerpVectors(fromT, toT, e); if (k < 1) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [active, camera, controls, gl, mode]);


  const current = () => { const k = useSkills.getState(); return stepsFor(k.mode)[k.step]; };
  useEffect(() => {
    examHeart.identify = (name, hand) => {
      const st = current(); if (!active || !st || st.act !== 'identify') return;
      if (name === st.target) advance('heart: identified the mitral valve', st.tool, hand);
      else { log({ type: 'skills.error', payload: { step: st.short ?? st.act, kind: `chose the ${name.toLowerCase()}` } }); useSkills.getState().set({ hint: `That is the ${name.toLowerCase()}. Look for the ${st.target?.toLowerCase()}.` }); error('wrong structure', hand, false); }
    };
    return () => { examHeart.identify = null; };
  });
  const advance = (step: string, tool: InstrumentId, hand: Hand) => {
    log({ type: 'skills.step', payload: { step, tool: INSTRUMENT_NAME[tool], hand } });
    const s = useSkills.getState(); const next = s.step + 1;
    s.set({ step: next, hint: null });
    pulse(hand === 'left' || hand === 'right' ? hand : 'both', 0.7, 45);
    if (next >= stepsFor(s.mode).length) useSuite.getState().sayLine(s.mode === 'heart' ? 'heart.done' : 'skills.done');
    else if (s.mode === 'heart') cue(next);
  };
  /** The surgeon's spoken cue as a heart-operation step begins. */
  const cue = (i: number) => {
    const st = HEART_STEPS[i]; const say = useSuite.getState().sayLine;
    if (st.act === 'identify') say('heart.identify');
    else if (st.act === 'pick') say('heart.select');
    else if (st.act === 'hstitch' && st.n === 0) say('heart.stitch');
    else if (st.act === 'press') say('heart.test');
  };
  /** An interaction that did not achieve the step: logged; after two in one step the surgeon demonstrates it. */
  const error = (kind: string, hand: Hand, logIt = true) => {
    const k = useSkills.getState(); const st = stepsFor(k.mode)[k.step]; if (!st || k.mode !== 'heart') return;
    if (logIt) log({ type: 'skills.error', payload: { step: st.short ?? st.act, kind } });
    const n = (errs.current.get(k.step) ?? 0) + 1; errs.current.set(k.step, n);
    pulse(hand === 'left' || hand === 'right' ? hand : 'both', 0.2, 80);
    if (n === 2) startDemo();
  };
  const startDemo = () => {
    const k = useSkills.getState(); const st = stepsFor(k.mode)[k.step]; const r = examHeart.root; if (!st) return;
    log({ type: 'skills.demo', payload: { step: st.short ?? st.act } });
    useSuite.getState().sayLine('heart.demo');
    const W = (v: THREE.Vector3) => (heartFx.current ? v.clone().applyMatrix4(heartFx.current.matrix) : v.clone());
    const slot = new THREE.Vector3(...SLOT[st.tool]);
    const n = hplaced.current.size, i = [0, 1, 2].find((j) => !hplaced.current.has(j)) ?? 0;
    const path = st.act === 'pick' ? [slot, slot.clone().add(new THREE.Vector3(0, 0.12, 0)), slot]
      : st.act === 'open' && r ? [slot, r.getWorldPosition(new THREE.Vector3())]
      : st.act === 'hhold' ? [slot, W(LEAFLET)]
      : st.act === 'hstitch' ? [slot, W(ENTRY[i]), W(EXIT[i])]
      : st.act === 'place' ? [slot, W(MITRAL)]
      : st.act === 'hcut' ? [slot, W(ENTRY[n ? 0 : 0])] : [];
    demo.current = { tool: st.act === 'identify' || st.act === 'press' ? null : st.tool, path, t0: performance.now() };
    const g = ghost.current; if (!g) return; g.clear();
    if (demo.current.tool) {
      const c = tools[demo.current.tool].group.clone(true);
      c.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.material = ghostMat; m.raycast = () => {}; } });
      c.position.set(0, 0, 0); c.quaternion.identity(); g.add(c);
    }
  };

  const pick = (id: InstrumentId, hand: Hand) => {
    const st = current();
    const correct = !!st && st.tool === id;
    log({ type: 'skills.pick', payload: { tool: INSTRUMENT_NAME[id], hand, correct } });
    useSkills.getState().set({ held: id, hint: correct || !st ? null : `This step needs the ${INSTRUMENT_NAME[st.tool]}.` });
    pulse(hand === 'left' || hand === 'right' ? hand : 'both', 0.5, 30);
    if (correct && st.act === 'pick') { const s = useSkills.getState(); s.set({ step: s.step + 1 }); if (s.mode === 'heart') cue(s.step + 1); }
    else if (!correct && st) error('wrong instrument', hand, false);
  };
  const drop = () => { held.current = null; prevTip.current = null; useSkills.getState().set({ held: null }); if (controls) controls.enabled = true; };

  const onDown = (id: InstrumentId) => (e: ThreeEvent<PointerEvent>) => {
    if (!active || held.current) return;
    e.stopPropagation();
    (e.target as unknown as Element).setPointerCapture?.(e.pointerId);
    const xr = gl.xr.isPresenting || e.pointerType === 'grab';
    const hand: Hand = xr ? (handOf(e) as Hand) : 'mouse';
    let offset: THREE.Matrix4 | null = null;
    if (xr) {
      const pe = e as unknown as PointerPose; const g = tools[id].group; g.updateMatrixWorld();
      offset = new THREE.Matrix4().compose(pe.pointerPosition, pe.pointerQuaternion, new THREE.Vector3(1, 1, 1)).invert().multiply(g.matrixWorld.clone());
    } else if (controls) controls.enabled = false;
    held.current = { id, hand, pointer: e.pointerId, offset };
    pick(id, hand);
  };
  const onMove = (e: ThreeEvent<PointerEvent>) => {
    const h = held.current; if (!h || e.pointerId !== h.pointer) return;
    e.stopPropagation();
    const g = tools[h.id].group;
    if (h.offset) {
      const pe = e as unknown as PointerPose;
      const m = new THREE.Matrix4().compose(pe.pointerPosition, pe.pointerQuaternion, new THREE.Vector3(1, 1, 1)).multiply(h.offset);
      m.decompose(g.position, g.quaternion, new THREE.Vector3());
      evalTip(performance.now() / 1000);
      return;
    }
    // desktop: the tip follows the pointer on the pad's surface, the instrument tilted towards the learner
    const hit = new THREE.Vector3();
    // pad: the tip slides on the pad; heart: on the plane of the opened heart through the mitral valve
    const r = examHeart.root;
    const plane = useSkills.getState().mode === 'heart' && r && heartFx.current
      ? new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 0, 1).applyQuaternion(r.getWorldQuaternion(new THREE.Quaternion())), MITRAL.clone().applyMatrix4(heartFx.current.matrix))
      : new THREE.Plane(new THREE.Vector3(0, 1, 0), -(PAD_TOP + 0.001));
    if (!e.ray.intersectPlane(plane, hit)) return;
    // keep it near the work: the tray area for the pad, around the floating heart for the heart operation
    const c = r && useSkills.getState().mode === 'heart' ? r.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(TRAY.x, TRAY.y, TRAY.z);
    const lim = r && useSkills.getState().mode === 'heart' ? 0.5 : 0.3;
    hit.x = THREE.MathUtils.clamp(hit.x, c.x - lim, c.x + lim); hit.z = THREE.MathUtils.clamp(hit.z, c.z - lim, c.z + lim);
    const away = new THREE.Vector3(hit.x - camera.position.x, 0, hit.z - camera.position.z).normalize();
    const dir = away.multiplyScalar(Math.cos(0.6)).add(new THREE.Vector3(0, -Math.sin(0.6), 0)).normalize();
    g.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir);
    g.position.copy(hit).sub(tools[h.id].tip.clone().applyQuaternion(g.quaternion));
    g.updateMatrixWorld();
    evalTip(performance.now() / 1000);
  };
  const onUp = (e: ThreeEvent<PointerEvent>) => { const h = held.current; if (!h || e.pointerId !== h.pointer) return; e.stopPropagation(); drop(); };

  // the task: the held instrument's tip against the pad or the heart (each frame, and on every pointer move, so a
  // slow frame rate skips nothing)
  const evalTip = (t: number) => {
    const h = held.current; if (!active || !h) return;
    const st = current();
    const heartMode = useSkills.getState().mode === 'heart';
    const root = examHeart.root;
    tools[h.id].group.localToWorld(tipW.copy(tools[h.id].tip));
    // feel the heartbeat: the controller pulses with each beat while the instrument is at the heart
    if (heartMode && root && (h.hand === 'left' || h.hand === 'right')) {
      const near = tipW.distanceTo(root.getWorldPosition(new THREE.Vector3())) < 0.25;
      const cv = physio.batches ? physio.sample('cv', physio.cursor) : 0;
      if (near && cv > 0.5 && !beat.current) pulse(h.hand, 0.35, 60);
      beat.current = cv > 0.5;
    }
    if (!st || st.tool !== h.id) { prevTip.current = null; return; }
    if (heartMode && root && heartFx.current) {
      const toWorld = (v: THREE.Vector3) => v.clone().applyMatrix4(heartFx.current!.matrix);
      if (st.act === 'open' && tipW.distanceTo(root.getWorldPosition(new THREE.Vector3())) < 0.15) { examHeart.opening = true; advance('heart: opened the chest, the pericardium and the left atrium (retractor)', h.id, h.hand); }
      else if (st.act === 'hhold' && tipW.distanceTo(toWorld(LEAFLET)) < 0.009) advance('heart: lifted the back flap of the mitral valve', h.id, h.hand);
      else if (st.act === 'hstitch') {
        const now = t;
        if (!entry.current) {
          const i = ENTRY.findIndex((m, j) => !hplaced.current.has(j) && tipW.distanceTo(toWorld(m)) < SEW_TOL);
          if (i >= 0) { entry.current = { i, t: now }; pulse(h.hand === 'left' || h.hand === 'right' ? h.hand : 'both', 0.3, 20); useSkills.getState().set({ hint: 'Needle in: now come out at the white mark.' }); }
        } else {
          const { i } = entry.current;
          if (tipW.distanceTo(toWorld(EXIT[i])) < SEW_TOL) {
            entry.current = null; hplaced.current.add(i); hsut.current[i].visible = true; examHeart.marks[i] = true;
            useSkills.getState().set({ stitches: hplaced.current.size });
            advance(`heart: stitch ${hplaced.current.size} of 3 through the valve ring`, h.id, h.hand);
          } else if (now - entry.current.t > 6) { entry.current = null; useSkills.getState().set({ hint: 'The stitch was not finished: go from the blue mark to its white mark.' }); error('stitch not finished', h.hand); }
        }
      } else if (st.act === 'place' && tipW.distanceTo(toWorld(MITRAL)) < 0.03) { if (hring.current) hring.current.visible = true; examHeart.ring = true; advance('heart: seated the annuloplasty ring', h.id, h.hand); useSuite.getState().startComplication('af'); }
      else if (st.act === 'hcut' && ENTRY.some((m) => tipW.distanceTo(toWorld(m)) < 0.02)) { hsut.current.forEach((m) => { m.userData.cut = true; }); advance('heart: cut the stitch ends', h.id, h.hand); }
      return;
    }
    const onPad = Math.abs(tipW.y - PAD_TOP) < 0.025 && Math.abs(tipW.x - PAD.x) < PAD.w / 2 + 0.005 && Math.abs(tipW.z - PAD.z) < PAD.d / 2 + 0.005;
    if (!onPad) { prevTip.current = null; return; }
    const nearLine = Math.abs(tipW.z - LINE.z) < 0.016 && tipW.x > LINE.x0 - 0.01 && tipW.x < LINE.x1 + 0.01;
    if (st.act === 'incise' && nearLine) {
      // mark every segment between the last tip position and this one (a fast stroke skips no part of the line)
      const segOf = (x: number) => Math.round((x - LINE.x0) / (LINE.x1 - LINE.x0) * (SEGS - 1));
      const k1 = segOf(tipW.x), k0 = prevTip.current ? segOf(prevTip.current.x) : k1;
      prevTip.current = tipW.clone();
      let changed = false;
      for (let k = Math.max(0, Math.min(k0, k1)); k <= Math.min(SEGS - 1, Math.max(k0, k1)); k++) if (!cutSegs.current[k]) { cutSegs.current[k] = true; setSeg(k, true); changed = true; }
      if (changed) {
        if (t - lastBuzz > 0.05) { pulse(h.hand === 'left' || h.hand === 'right' ? h.hand : 'both', 0.2, 12); lastBuzz = t; }
        const n = cutSegs.current.filter(Boolean).length; useSkills.getState().set({ cut: n });
        if (n >= Math.ceil(SEGS * 0.85)) { cutSegs.current.fill(true); for (let k = 0; k < SEGS; k++) setSeg(k, true); useSkills.getState().set({ cut: SEGS }); advance('incision along the line', h.id, h.hand); }
      }
    } else if (st.act === 'hold' && nearLine) {
      advance('held the edge of the incision', h.id, h.hand);
    } else if (st.act === 'stitch') {
      const i = STITCH_X.findIndex((x, j) => !placed.current.has(j) && Math.abs(tipW.x - x) < 0.014 && Math.abs(tipW.z - LINE.z) < 0.02);
      if (i >= 0) { placed.current.add(i); sutures.current[i].visible = true; useSkills.getState().set({ stitches: placed.current.size }); advance(`stitch ${placed.current.size} of 3`, h.id, h.hand); }
    } else if (st.act === 'cut') {
      if (STITCH_X.some((x) => Math.abs(tipW.x - x) < 0.02 && Math.abs(tipW.z - LINE.z) < 0.03)) { sutures.current.forEach((g) => { g.userData.cut = true; }); advance('cut the suture ends', h.id, h.hand); }
    }
  };
  // the task: watch the held instrument's tip against the pad
  const tipW = new THREE.Vector3();
  let lastBuzz = 0;
  useFrame((state, dt) => {
    const t = state.clock.elapsedTime;
    const st = current();
    // instruments not in hand ease back to their places on the tray
    for (const id of ORDER) {
      if (held.current?.id === id) continue;
      const g = tools[id].group; const k = 1 - Math.exp(-dt * 10);
      g.position.lerp(new THREE.Vector3(...SLOT[id]), k); g.quaternion.slerp(REST_Q, k);
    }
    // a glowing ring under the instrument the step needs
    if (ring.current) {
      ring.current.visible = active && !!st && st.act === 'pick';
      if (st) ring.current.position.set(SLOT[st.tool][0], TRAY.y + 0.002, SLOT[st.tool][2]);
      (ring.current.material as THREE.MeshBasicMaterial).opacity = 0.45 + 0.35 * Math.sin(t * 5);
    }
    sutures.current.forEach((g) => { if (g.visible) (g.children[1] as THREE.Mesh).visible = !g.userData.cut; });
    const heartMode = useSkills.getState().mode === 'heart';
    const root = examHeart.root;
    if (heartFx.current) { heartFx.current.visible = active && heartMode && !!root; if (root) { root.updateMatrixWorld(); heartFx.current.matrix.copy(root.matrixWorld); } }
    // the surgeon's demonstration: the see-through instrument moves along the path twice; for identification the valve glows
    const d = demo.current, cur = current();
    if (glow.current) { glow.current.visible = active && heartMode && cur?.act === 'identify' && (!!d || (errs.current.get(useSkills.getState().step) ?? 0) >= 2); (glow.current.material as THREE.MeshBasicMaterial).opacity = 0.25 + 0.2 * Math.sin(t * 6); }
    if (leaflet.current) leaflet.current.visible = cur?.act === 'hhold';
    if (d) {
      const k = (performance.now() - d.t0) / 1000;
      if (k > 4.2) { demo.current = null; ghost.current?.clear(); }
      else if (d.tool && ghost.current && d.path.length > 1) {
        const u = ((k % 2.1) / 2.1) * (d.path.length - 1), i = Math.min(d.path.length - 2, Math.floor(u));
        const p = d.path[i].clone().lerp(d.path[i + 1], u - i); const g = ghost.current.children[0];
        if (g) { g.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), DEMO_DIR); g.position.copy(p).sub(tools[d.tool].tip.clone().applyQuaternion(g.quaternion)); }
      }
    }
    if (examHeart.opening) { examHeart.open = Math.min(1, examHeart.open + dt / 1.2); if (examHeart.open >= 1) examHeart.opening = false; }
    hsut.current.forEach((m) => { m.scale.setScalar(m.userData.cut ? 0.7 : 1); });
    evalTip(t);
  });

  const padMat = useMemo(() => new THREE.MeshPhysicalMaterial({ color: '#e7bfa5', roughness: 0.55, sheen: 0.4, sheenColor: new THREE.Color('#ffd9c4'), clearcoat: 0.15 }), []);
  const baseMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#c99a80', roughness: 0.7 }), []);
  const dotMat = useMemo(() => new THREE.MeshBasicMaterial({ color: '#3b4a6b' }), []);
  // the dotted line and the blue stitch marks, each merged into one mesh (fewer draw calls)
  const dotsGeo = useMemo(() => mergeGeometries(Array.from({ length: 15 }, (_, i) => new THREE.CircleGeometry(0.0015, 8).rotateX(-Math.PI / 2).translate(LINE.x0 + (i / 14) * (LINE.x1 - LINE.x0), PAD_TOP + 0.0004, LINE.z)))!, []);
  const padMarksGeo = useMemo(() => mergeGeometries(STITCH_X.flatMap((x) => [-1, 1].map((sd) => new THREE.CircleGeometry(0.0022, 10).rotateX(-Math.PI / 2).translate(x, PAD_TOP + 0.0005, LINE.z + sd * 0.011))))!, []);
  const cutMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#7a2a2a', roughness: 0.6 }), []);
  const markMat = useMemo(() => new THREE.MeshBasicMaterial({ color: '#2f6fd6' }), []);
  const exitMat = useMemo(() => new THREE.MeshBasicMaterial({ color: '#ffffff' }), []);
  const leafletMat = useMemo(() => new THREE.MeshBasicMaterial({ color: '#ffcf33' }), []);
  const glowMat = useMemo(() => new THREE.MeshBasicMaterial({ color: '#ffb547', transparent: true, opacity: 0.35, depthWrite: false }), []);
  // each stitch: in at the blue mark, a small loop above the tissue, out at the white mark, and a short loose end
  const sutureGeos = useMemo(() => ENTRY.map((en, i) => {
    const ex = EXIT[i], mid = en.clone().lerp(ex, 0.5).add(new THREE.Vector3(0, 0, 0.004));
    const tail = en.clone().addScaledVector(DIRS[i], 0.006).add(new THREE.Vector3(0, 0, 0.003));
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3([tail, en, mid, ex]), 24, 0.0006, 6);
  }), []);
  const sutureMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#1d3a8a', roughness: 0.5 }), []);
  const segW = (LINE.x1 - LINE.x0) / SEGS;

  return (
    <group name="instruments">
      {/* synthetic practice pad on the Mayo tray (shown while the skills task is on) */}
      <group visible={active && mode === 'pad'}>
        <mesh position={[PAD.x, PAD.y - 0.002, PAD.z]} material={baseMat} receiveShadow><boxGeometry args={[PAD.w + 0.01, PAD.h - 0.004, PAD.d + 0.01]} /></mesh>
        <mesh name="practice-pad" position={[PAD.x, PAD.y, PAD.z]} material={padMat} receiveShadow><boxGeometry args={[PAD.w, PAD.h, PAD.d]} /></mesh>
        <mesh geometry={dotsGeo} material={dotMat} />
        <mesh geometry={padMarksGeo} material={markMat} />
        <instancedMesh ref={segs} args={[undefined, undefined, SEGS]} material={cutMat} frustumCulled={false}><boxGeometry args={[segW * 1.05, 0.0012, 0.0022]} /></instancedMesh>
        {STITCH_X.map((x, i) => (
          <group key={x}>
            {/* the stitch: a loop across the line, and its two loose ends (cut in the last step) */}
            <group ref={(g) => { if (g) sutures.current[i] = g; }} visible={false} position={[x, PAD_TOP, LINE.z]}>
              <mesh rotation-y={Math.PI / 2} material={sutureMat}><torusGeometry args={[0.011, 0.0007, 6, 24, Math.PI]} /></mesh>
              <group>
                <mesh position={[0.006, 0.0008, -0.011]} rotation-z={Math.PI / 2} material={sutureMat}><cylinderGeometry args={[0.0006, 0.0006, 0.014, 5]} /></mesh>
                <mesh position={[-0.006, 0.0008, 0.011]} rotation-z={Math.PI / 2} material={sutureMat}><cylinderGeometry args={[0.0006, 0.0006, 0.014, 5]} /></mesh>
              </group>
            </group>
          </group>
        ))}
      </group>
      {/* heart operation: stitch marks, stitches and the ring around the mitral valve (follow the heart) */}
      <group ref={heartFx} matrixAutoUpdate={false} visible={false}>
        {ENTRY.map((m, i) => (
          <group key={`st${m.x}`}>
            <mesh material={markMat} position={m.toArray()}><sphereGeometry args={[0.0022, 10, 8]} /></mesh>
            <mesh material={exitMat} position={EXIT[i].toArray()}><sphereGeometry args={[0.0017, 10, 8]} /></mesh>
            <mesh ref={(x) => { if (x) hsut.current[i] = x; }} visible={false} material={sutureMat} geometry={sutureGeos[i]} />
          </group>
        ))}
        <mesh ref={leaflet} material={leafletMat} position={LEAFLET.toArray()}><sphereGeometry args={[0.0026, 12, 8]} /></mesh>
        <mesh ref={glow} material={glowMat} position={MITRAL.toArray()} visible={false}><sphereGeometry args={[0.016, 20, 14]} /></mesh>
        <mesh ref={hring} visible={false} position={MITRAL.toArray()}><torusGeometry args={[0.012, 0.0014, 8, 40]} /><meshStandardMaterial color="#f2f2ee" roughness={0.5} /></mesh>
      </group>
      <group ref={ghost} name="demo-ghost" />
      <mesh ref={ring} rotation-x={-Math.PI / 2} visible={false}><ringGeometry args={[0.03, 0.036, 40]} /><meshBasicMaterial color="#3fa9ff" transparent opacity={0.6} depthWrite={false} /></mesh>
      {/* the instruments (on the tray only during the skills task) */}
      {ORDER.map((id) => (
        <primitive key={id} object={tools[id].group} visible={active}
          onPointerDown={onDown(id)} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} />
      ))}
    </group>
  );
}
