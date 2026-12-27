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
import { pbr } from '../../app/pbr';
import { makeToolModel } from '../../procedures/toolModels';
import { TRAY } from '../environment/theatre';
import { handOf, pulse } from '../../vr/haptics';
import { physio, useSuite } from '../app/store';
import type { Hand } from '../types';
import { useAnatomy, CHEST_VIEW } from '../anatomy/AnatomyLayers';
import { HEART_BODY } from '../anatomy/Patient';
import { MIDLINE_SKIN } from '../environment/drapeHeight.js';
import { teamCue } from '../characters/teamCue';
import { buzz } from '../audio/sfx';

export type InstrumentId = 'scalpel' | 'forceps' | 'retractor' | 'needleHolder' | 'ring' | 'scissors' | 'diathermy';
export const INSTRUMENT_NAME: Record<InstrumentId, string> = { scalpel: 'scalpel', forceps: 'forceps', retractor: 'retractor', needleHolder: 'needle holder', ring: 'annuloplasty ring', scissors: 'scissors', diathermy: 'diathermy pen' };

type ChestCut = 'skin' | 'deep' | 'peri';
interface Step {
  tool: InstrumentId; act: 'pick' | 'incise' | 'hold' | 'stitch' | 'cut' | 'open' | 'identify' | 'hhold' | 'hstitch' | 'place' | 'hcut' | 'press' | 'lcut' | 'spread' | 'phold';
  text: string; n?: number; target?: string; label?: string; short?: string;
  /** chest opening: the anatomy level the step works on, whether finishing it opens that layer, and which cut line */
  layer?: number; opens?: boolean; cut?: ChestCut;
}
export type SkillMode = 'pad' | 'heart' | 'chest';
export const STEPS: Step[] = [
  { tool: 'scalpel', act: 'pick', text: 'Take the scalpel: the scrub nurse holds it out for you (handle first).' },
  { tool: 'scalpel', act: 'incise', text: 'Draw the scalpel tip along the dotted line on the pad.' },
  { tool: 'forceps', act: 'pick', text: 'Put the scalpel down. Take the forceps from the scrub nurse.' },
  { tool: 'forceps', act: 'hold', text: 'Touch the edge of the incision with the forceps tips.' },
  { tool: 'needleHolder', act: 'pick', text: 'Take the needle holder from the scrub nurse.' },
  { tool: 'needleHolder', act: 'stitch', n: 0, text: 'Touch the blue marks to place three stitches (1 of 3).' },
  { tool: 'needleHolder', act: 'stitch', n: 1, text: 'Place the next stitch at a blue mark (2 of 3).' },
  { tool: 'needleHolder', act: 'stitch', n: 2, text: 'Place the last stitch (3 of 3).' },
  { tool: 'scissors', act: 'pick', text: 'Take the scissors from the scrub nurse.' },
  { tool: 'scissors', act: 'cut', text: 'Touch the stitches with the scissors tips to cut the ends.' },
];
/** Opening the chest layer by layer with the instruments on the tray (the examination, and the start of the heart
 *  operation). Simplified for training and NOT medically reviewed: there is no electric cautery pen and no sternal saw in
 *  this simulator, and the steps say so where an instrument stands in for one. */
export const CHEST_STEPS: Step[] = [
  { tool: 'scalpel', act: 'pick', layer: 0, short: 'pick the scalpel', text: 'Take the scalpel: the scrub nurse holds it out for you (handle first).' },
  { tool: 'scalpel', act: 'lcut', cut: 'skin', layer: 0, opens: true, short: 'cut the skin', text: 'Cut the skin: draw the scalpel tip along the dotted line over the breastbone, from top to bottom.' },
  { tool: 'diathermy', act: 'pick', layer: 1, short: 'pick the diathermy pen', text: 'Put the scalpel down. Take the diathermy pen (electric cutting pen) from the scrub nurse.' },
  { tool: 'diathermy', act: 'lcut', cut: 'deep', layer: 1, opens: true, short: 'cut down to the breastbone', text: 'With the diathermy pen, go along the same line again, deeper, through the tissue down to the breastbone.' },
  { tool: 'retractor', act: 'pick', layer: 2, short: 'pick the retractor', text: 'Put the diathermy pen down and take the retractor from the scrub nurse.' },
  { tool: 'retractor', act: 'spread', layer: 2, opens: true, short: 'spread the breastbone', text: 'Place the retractor on the breastbone at the glowing mark to spread the chest open. (In real surgery the breastbone is first divided with a sternal saw; this simulator has no saw, so this step stands for dividing and spreading it.)' },
  { tool: 'forceps', act: 'pick', layer: 3, short: 'pick the forceps', text: 'Put the retractor down and take the forceps from the scrub nurse.' },
  { tool: 'forceps', act: 'phold', layer: 3, short: 'lift the pericardium', text: 'Lift the pericardium (the sac around the heart) with the forceps: touch the yellow mark.' },
  { tool: 'scissors', act: 'pick', layer: 3, short: 'pick the scissors', text: 'Take the scissors from the scrub nurse.' },
  { tool: 'scissors', act: 'lcut', cut: 'peri', layer: 3, opens: true, short: 'open the pericardium', text: 'Open the pericardium: draw the scissors along its dotted line.' },
];
/** Heart operation: a guided mitral valve repair practice in the patient, following the app's mitral valve repair
 *  procedure data (src/procedures/defs.ts → mvRepair), simplified and NOT medically reviewed. */
export const HEART_STEPS: Step[] = [
  ...CHEST_STEPS,
  { tool: 'retractor', act: 'pick', short: 'pick the retractor', text: 'The heart is exposed. Take the retractor from the scrub nurse again.' },
  { tool: 'retractor', act: 'open', short: 'open the left atrium', text: 'Touch the heart with the retractor to hold the left atrium open (in this simulation the atrium is cut open for you).' },
  { tool: 'retractor', act: 'identify', target: 'Mitral valve', short: 'identify the mitral valve', text: 'Identify the mitral valve: click (or point at and pull the trigger on) it inside the opened heart.' },
  { tool: 'forceps', act: 'pick', short: 'pick the forceps', text: 'Put the retractor down and take the forceps from the scrub nurse.' },
  { tool: 'forceps', act: 'hhold', short: 'lift the back flap', text: 'Lift the back flap of the mitral valve with the forceps: touch the yellow mark to find the floppy part.' },
  { tool: 'needleHolder', act: 'pick', short: 'pick the needle holder', text: 'Take the needle holder from the scrub nurse.' },
  { tool: 'needleHolder', act: 'hstitch', n: 0, short: 'stitch 1', text: 'Pass the needle around the valve ring: touch a blue entry mark, then its white exit mark (stitch 1 of 3).' },
  { tool: 'needleHolder', act: 'hstitch', n: 1, short: 'stitch 2', text: 'Next stitch: blue entry mark, then its white exit mark (2 of 3).' },
  { tool: 'needleHolder', act: 'hstitch', n: 2, short: 'stitch 3', text: 'Last stitch: blue entry mark, then its white exit mark (3 of 3).' },
  { tool: 'ring', act: 'pick', short: 'pick the ring', text: 'Take the annuloplasty ring from the scrub nurse.' },
  { tool: 'ring', act: 'place', short: 'seat the ring', text: 'Pass the stitches through the ring: bring it down onto the mitral valve to seat it.' },
  { tool: 'scissors', act: 'pick', short: 'pick the scissors', text: 'Take the scissors from the scrub nurse.' },
  { tool: 'scissors', act: 'hcut', short: 'cut the ends', text: 'Touch a stitch with the scissors to cut the ends.' },
  { tool: 'scissors', act: 'press', label: 'Test the valve', short: 'test the valve', text: 'Fill the left ventricle with saline and watch the valve close: press "Test the valve".' },
];
export const stepsFor = (m: SkillMode) => (m === 'heart' ? HEART_STEPS : m === 'chest' ? CHEST_STEPS : STEPS);

// ---- the chest: where each cut and mark is (world metres; the patient lies head towards -x, see anatomy/Patient.tsx) ----
/** Skin height on the sternum midline (generated from the body's skin by tools/drape_height.mjs). */
export function skinY(x: number) {
  const { x0, d, y } = MIDLINE_SKIN; const f = (x - x0) / d;
  const i = Math.max(0, Math.min(y.length - 2, Math.floor(f))), u = Math.max(0, Math.min(1, f - i));
  return y[i] * (1 - u) + y[i + 1] * u;
}
// the pericardium as drawn in AnatomyLayers: an ellipsoid at HEART_BODY + 1 cm (body y), radii 0.068 / 0.082 / 0.064
const PERI_C = { y: HEART_BODY.y + 0.01, ry: 0.082, rz: 0.064 };
const periY = (x: number) => { const t = (0.67 - x - PERI_C.y) / PERI_C.ry; return 1.085 + HEART_BODY.z + PERI_C.rz * Math.sqrt(Math.max(0, 1 - t * t)); };
/** The three cut lines: the midline incision (skin, then down to the breastbone) and the line on the pericardium. */
export const CUTS: Record<ChestCut, { x0: number; x1: number; z: number; y: (x: number) => number }> = {
  skin: { x0: -0.76, x1: -0.5, z: -0.915, y: (x) => skinY(x) + 0.001 },
  deep: { x0: -0.76, x1: -0.5, z: -0.915, y: (x) => skinY(x) - 0.01 },
  peri: { x0: 0.67 - (PERI_C.y + 0.05), x1: 0.67 - (PERI_C.y - 0.05), z: -0.9 - HEART_BODY.x, y: (x) => periY(x) + 0.001 },
};
export const cutPoint = (c: ChestCut, u: number) => { const k = CUTS[c]; const x = k.x0 + (k.x1 - k.x0) * u; return new THREE.Vector3(x, k.y(x), k.z); };
/** Where the retractor spreads the breastbone, and where the forceps lift the pericardium. */
export const SPREAD_AT = new THREE.Vector3(-0.63, skinY(-0.63) - 0.012, -0.915);
export const PERI_MARK = cutPoint('peri', 0.5);


interface SkillsState { mode: SkillMode; step: number; cut: number; stitches: number; hint: string | null; held: InstrumentId | null; set: (p: Partial<SkillsState>) => void; reset: (mode?: SkillMode) => void }
export const useSkills = create<SkillsState>((set) => ({
  mode: 'pad', step: 0, cut: 0, stitches: 0, hint: null, held: null,
  set: (p) => set(p),
  reset: (mode = 'pad') => { set({ mode, step: 0, cut: 0, stitches: 0, hint: null, held: null }); examHeart.open = 0; },
}));
export const skillsDone = (s: { step: number; mode: SkillMode }) => s.step >= stepsFor(s.mode).length;
/** An instrument the learner asked the scrub nurse for by voice (she hands it over until it is taken). */
export const voiceRequest = { tool: null as InstrumentId | null };
/** The WHO time-out is under way (the first incision waits for it). */
const timeoutPending = () => { const t = useSuite.getState().timeout; return !!t && !t.done; };
const assessment = () => useSuite.getState().mode === 'assessment';
/** The first chest step for an anatomy level (all chest steps done once the heart is exposed). */
export const chestStepFor = (level: number) => (level >= 4 ? CHEST_STEPS.length : Math.max(0, CHEST_STEPS.findIndex((x) => x.layer === level)));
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
  diathermy: [TRAY.x + 0.0, TRAY.y + 0.014, TRAY.z + 0.165],   // across the front of the tray, its cable to the generator
};
const ORDER: InstrumentId[] = ['scalpel', 'forceps', 'retractor', 'needleHolder', 'ring', 'scissors', 'diathermy'];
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
// the diathermy pen lies across the front of the tray, tip to the left
const REST_DIA = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI, 0));
const restQ = (id: InstrumentId) => (id === 'diathermy' ? REST_DIA : REST_Q);

function scalpel() {
  const g = new THREE.Group();
  const steel = new THREE.MeshStandardMaterial({ color: 0xd2d7dd, metalness: 1, ...pbr('polished'), roughness: 1 });
  const blade = new THREE.MeshStandardMaterial({ color: 0xe8ecf0, metalness: 1, ...pbr('polished'), roughness: 0.6 });
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.005, 0.011), steel); handle.position.x = -0.02; g.add(handle);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.0055, 0.009), new THREE.MeshStandardMaterial({ color: 0x8e949c, metalness: 1, ...pbr('brushed'), roughness: 0.5 })); grip.position.x = -0.03; g.add(grip);
  const sh = new THREE.Shape(); sh.moveTo(0, -0.004); sh.lineTo(0.03, -0.003); sh.quadraticCurveTo(0.042, 0.0, 0.034, 0.006); sh.lineTo(0, 0.005); sh.closePath();
  const b = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.0006, bevelEnabled: false }), blade); b.rotation.x = Math.PI / 2; b.position.set(0.035, 0, 0); g.add(b);
  return g;
}

/** Diathermy (electrosurgical) pen: white pencil body, yellow CUT and blue COAG buttons, steel blade electrode at +x. */
function diathermyPen() {
  const g = new THREE.Group();
  const body = new THREE.MeshStandardMaterial({ color: 0xf1f3f5, ...pbr('plastic'), roughness: 1 });
  const steel = new THREE.MeshStandardMaterial({ color: 0xd2d7dd, metalness: 1, ...pbr('polished'), roughness: 1 });
  const pen = new THREE.Mesh(new THREE.CylinderGeometry(0.0058, 0.0066, 0.13, 16).rotateZ(-Math.PI / 2), body); pen.position.x = -0.03; g.add(pen);
  const nose = new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.0058, 0.02, 14).rotateZ(-Math.PI / 2), body); nose.position.x = 0.045; g.add(nose);
  const tipM = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.0008, 0.0024), steel); tipM.position.x = 0.068; g.add(tipM);
  const cut = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.003, 0.005), new THREE.MeshStandardMaterial({ color: 0xf2c230, roughness: 0.4 })); cut.position.set(0.008, 0.0062, 0); g.add(cut);
  const coag = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.003, 0.005), new THREE.MeshStandardMaterial({ color: 0x2f6fd6, roughness: 0.4 })); coag.position.set(-0.008, 0.0062, 0); g.add(coag);
  const strain = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.0045, 0.02, 10).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x8a9098, roughness: 0.6 })); strain.position.x = -0.104; g.add(strain);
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
  const g = mergeByMaterial(id === 'scalpel' ? scalpel() : id === 'diathermy' ? diathermyPen() : makeToolModel(id).group);
  g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.userData.instrument = id; } });
  const box = new THREE.Box3().setFromObject(g);
  const tip = new THREE.Vector3(box.max.x, (box.min.y + box.max.y) / 2, (box.min.z + box.max.z) / 2);
  // an invisible, slightly larger box makes small instruments easy to grab (and to hit with the ray)
  const size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
  const hit = new THREE.Mesh(new THREE.BoxGeometry(size.x + 0.012, Math.max(size.y, 0.012) + 0.006, Math.max(size.z, 0.014) + 0.012), new THREE.MeshBasicMaterial({ visible: false }));
  hit.position.copy(c); hit.name = `instrument-${id}`; g.add(hit);
  g.position.set(...SLOT[id]); g.quaternion.copy(restQ(id)); g.name = `tool-${id}`;
  // where the scrub nurse holds it when she hands it over: near the working end, so the handle faces the learner
  const hold = new THREE.Vector3(box.max.x - size.x * 0.3, c.y, c.z);
  return { group: g, tip, hold };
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
  // chest opening: progress along the current cut line, its drawn cut and marker dots, and the mark for the retractor/forceps
  const chest = useRef({ step: -1, segs: new Array<boolean>(SEGS).fill(false), lastOff: 0, layout: '', last: null as THREE.Vector3 | null, offStroke: false });
  const chestSegs = useRef<THREE.InstancedMesh>(null);
  const chestDots = useRef<THREE.InstancedMesh>(null);
  const chestMark = useRef<THREE.Mesh>(null);
  // the diathermy pen: when it last touched the cut line (it buzzes and smokes while it cuts), its cable, the
  // generator's display and the smoke puffs
  const dia = useRef({ last: -1, on: false, smokeAt: 0, cablePos: new THREE.Vector3(1e9, 0, 0) });
  const cable = useRef<THREE.Mesh>(null);
  const esu = useMemo(() => { const c = document.createElement('canvas'); c.width = 256; c.height = 80; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return { c, t }; }, []);
  const smoke = useRef<THREE.Group>(null);
  const smokeTex = useMemo(() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!; const gr = g.createRadialGradient(32, 32, 2, 32, 32, 30); gr.addColorStop(0, 'rgba(235,235,235,0.9)'); gr.addColorStop(1, 'rgba(235,235,235,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); return t; }, []);
  useEffect(() => () => { esu.t.dispose(); smokeTex.dispose(); buzz(false); }, [esu, smokeTex]);
  const clearVisuals = () => {
    cutSegs.current.fill(false); placed.current.clear(); hplaced.current.clear();
    for (let k = 0; k < SEGS; k++) setSeg(k, false); sutures.current.forEach((g) => { g.visible = false; g.userData.cut = false; });
    hsut.current.forEach((m) => { m.visible = false; m.userData.cut = false; }); if (hring.current) hring.current.visible = false;
    entry.current = null; errs.current.clear(); demo.current = null; ghost.current?.clear();
    examHeart.open = 0; examHeart.opening = false; examHeart.marks = [false, false, false]; examHeart.ring = false;
    chest.current.step = -1; chest.current.layout = '';
  };

  // a new session starts the task again
  useEffect(() => {
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- clearVisuals only touches refs
    if (!sessionId) return;
    useSkills.getState().reset(); clearVisuals();
  }, [sessionId]); // oxlint-disable-line react/exhaustive-effect-dependencies
  // switching between the pad and the heart starts that task from its first step
  const mode = useSkills((k) => k.mode);
  const chestPhase = useAnatomy((a) => a.level < 4) && mode === 'heart';
  // oxlint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { clearVisuals(); if (mode !== 'pad') useAnatomy.getState().set(0); if (mode === 'heart' && active) { useSuite.getState().sayLine('heart.intro'); useSuite.getState().startTimeout(); } }, [mode]); // oxlint-disable-line react/exhaustive-effect-dependencies
  // the anatomy level and the chest steps stay in step: a layer opened or closed another way (the examination's buttons)
  // moves the task to that layer's first step
  useEffect(() => useAnatomy.subscribe((a, b) => {
    if (a.level === b.level) return;
    const k = useSkills.getState(); if (k.mode === 'pad') return;
    const cur = stepsFor(k.mode)[k.step];
    if (k.step >= CHEST_STEPS.length && a.level >= 4) return;
    if (cur && cur.layer === a.level) return;
    k.set({ step: chestStepFor(a.level), hint: null, cut: 0 });
  }), []);
  // desktop: bring the view down to the tray when the task begins
  useEffect(() => {
    if (!active || gl.xr.isPresenting || !controls || mode === 'chest') return;
    const fromP = camera.position.clone(), fromT = controls.target.clone();
    // heart operation: a little higher and further back, so the hologram above the table is in view too
    const heart = mode === 'heart';
    // heart operation: the patient's chest and the instrument tray both in view
    // (the camera looks a little to the left of the work so the instruction panel at the bottom left covers none of it)
    // (while the chest is being opened: the view from above the chest and the tray)
    const toP = chestPhase ? CHEST_VIEW.eye.clone() : heart ? new THREE.Vector3(-0.3, 1.62, 0.28) : new THREE.Vector3(TRAY.x - 0.16, 1.42, TRAY.z + 0.5);
    const toT = chestPhase ? CHEST_VIEW.target.clone() : heart ? new THREE.Vector3(-0.42, 1.02, -0.62) : new THREE.Vector3(TRAY.x - 0.2, TRAY.y, TRAY.z - 0.02);
    let raf = 0; const t0 = performance.now();
    // time-based (1.2 s whatever the frame rate)
    const tick = () => { const k = Math.min(1, (performance.now() - t0) / 1200); const e = k * k * (3 - 2 * k); camera.position.lerpVectors(fromP, toP, e); controls.target.lerpVectors(fromT, toT, e); if (k < 1) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [active, camera, controls, gl, mode, chestPhase]);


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
    if (next >= stepsFor(s.mode).length) useSuite.getState().sayLine(s.mode === 'heart' ? 'heart.done' : s.mode === 'chest' ? 'chest.done' : 'skills.done');
    else if (s.mode !== 'pad') cue(next);
  };
  /** A chest step finished: logged (in the heart operation as part of it), and the layer opens if the step opens one. */
  const chestDone = (st: Step, what: string, hand: Hand) => {
    const m = useSkills.getState().mode;
    advance(`${m === 'heart' ? 'heart' : 'chest'}: ${what}`, st.tool, hand);
    if (st.opens) useAnatomy.getState().set((st.layer ?? 0) + 1);
  };
  /** The surgeon's spoken cue as a heart-operation step begins. */
  const cue = (i: number) => {
    const st = stepsFor(useSkills.getState().mode)[i]; const say = useSuite.getState().sayLine; if (!st) return;
    if (st.act === 'lcut') say(st.cut === 'skin' ? 'chest.skin' : st.cut === 'deep' ? 'chest.deep' : 'chest.peri');
    else if (st.act === 'spread') say('chest.spread');
    else if (st.act === 'identify') say('heart.identify');
    else if (st.act === 'pick') say(`give.${st.tool}`);
    else if (st.act === 'hstitch' && st.n === 0) say('heart.stitch');
    else if (st.act === 'press') say('heart.test');
  };
  /** An interaction that did not achieve the step: logged; after two in one step the surgeon demonstrates it. */
  const error = (kind: string, hand: Hand, logIt = true) => {
    const k = useSkills.getState(); const st = stepsFor(k.mode)[k.step]; if (!st || k.mode === 'pad') return;
    if (logIt) log({ type: 'skills.error', payload: { step: st.short ?? st.act, kind } });
    const n = (errs.current.get(k.step) ?? 0) + 1; errs.current.set(k.step, n);
    pulse(hand === 'left' || hand === 'right' ? hand : 'both', 0.2, 80);
    if (n === 2) startDemo();
  };
  const startDemo = () => {
    const k = useSkills.getState(); const st = stepsFor(k.mode)[k.step]; const r = examHeart.root; if (!st || assessment()) return;
    log({ type: 'skills.demo', payload: { step: st.short ?? st.act } });
    useSuite.getState().sayLine('heart.demo');
    const W = (v: THREE.Vector3) => (heartFx.current ? v.clone().applyMatrix4(heartFx.current.matrix) : v.clone());
    const slot = new THREE.Vector3(...SLOT[st.tool]);
    const n = hplaced.current.size, i = [0, 1, 2].find((j) => !hplaced.current.has(j)) ?? 0;
    const path = st.act === 'pick' ? [slot, slot.clone().add(new THREE.Vector3(0, 0.12, 0)), slot]
      : st.act === 'lcut' && st.cut ? [slot, cutPoint(st.cut, 0), cutPoint(st.cut, 1)]
      : st.act === 'spread' ? [slot, SPREAD_AT.clone()]
      : st.act === 'phold' ? [slot, PERI_MARK.clone()]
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
    if (st && st.act === 'pick' && useSkills.getState().mode !== 'pad' && timeoutPending()) {
      log({ type: 'skills.pick', payload: { tool: INSTRUMENT_NAME[id], hand, correct: false } });
      useSkills.getState().set({ held: id, hint: 'Finish the time-out with the team first.' }); return;
    }
    if (voiceRequest.tool === id) voiceRequest.tool = null;
    const correct = !st || st.tool === id;
    log({ type: 'skills.pick', payload: { tool: INSTRUMENT_NAME[id], hand, correct } });
    useSkills.getState().set({ held: id, hint: correct || !st ? null : `This step needs the ${INSTRUMENT_NAME[st.tool]}.` });
    pulse(hand === 'left' || hand === 'right' ? hand : 'both', 0.5, 30);
    if (st && correct && st.act === 'pick') { const s = useSkills.getState(); s.set({ step: s.step + 1 }); if (s.mode !== 'pad') cue(s.step + 1); }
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
    const r = examHeart.root;
    // chest opening: the tip rides on the layer being worked on (the skin, the breastbone or the pericardium)
    const cst = current();
    if (cst && cst.layer !== undefined && useSkills.getState().mode !== 'pad') {
      const surf = (x: number) => (cst.act === 'lcut' && cst.cut ? CUTS[cst.cut].y(x) : cst.act === 'phold' ? PERI_MARK.y : cst.act === 'spread' ? SPREAD_AT.y : skinY(x) + 0.03);
      // where the pointer ray meets that surface (bisection between two heights: robust at any viewing angle)
      const a = new THREE.Vector3(), b = new THREE.Vector3();
      if (!e.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.45), a) || !e.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.95), b)) return;
      const f = (u: number) => { hit.lerpVectors(a, b, u); return hit.y - surf(THREE.MathUtils.clamp(hit.x, -0.82, -0.42)); };
      let lo = 0, hi = 1;
      if (f(lo) > 0 && f(hi) < 0) { for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (f(mid) > 0) lo = mid; else hi = mid; } f(hi); }
      else { const y0 = surf(-0.63); if (!e.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -y0), hit)) return; }
      const y = surf(THREE.MathUtils.clamp(hit.x, -0.82, -0.42));
      hit.set(THREE.MathUtils.clamp(hit.x, -1.1, 0.35), y, THREE.MathUtils.clamp(hit.z, -1.3, 0.2));
      const away = new THREE.Vector3(hit.x - camera.position.x, 0, hit.z - camera.position.z).normalize();
      const dir = away.multiplyScalar(Math.cos(0.8)).add(new THREE.Vector3(0, -Math.sin(0.8), 0)).normalize();
      g.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir);
      g.position.copy(hit).sub(tools[h.id].tip.clone().applyQuaternion(g.quaternion));
      g.updateMatrixWorld(); evalTip(performance.now() / 1000);
      return;
    }
    // pad: the tip slides on the pad; heart: on the plane of the opened heart through the mitral valve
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
    if (st.act === 'lcut' || st.act === 'spread' || st.act === 'phold') { chestTip(st, h); return; }
    if (heartMode && root && heartFx.current) {
      const toWorld = (v: THREE.Vector3) => v.clone().applyMatrix4(heartFx.current!.matrix);
      if (st.act === 'open' && tipW.distanceTo(root.getWorldPosition(new THREE.Vector3())) < 0.15) { examHeart.opening = true; advance('heart: opened the left atrium (retractor; the atrium is cut open for you)', h.id, h.hand); }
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
  /** Chest opening: the tip along a cut line (every segment between two tip positions counts, so a fast stroke skips
   *  nothing; 85 % of the line opens the layer), or at the retractor's or the forceps' mark. Touching the layer away
   *  from the line is a mistake (at most one every 1.5 s). */
  const chestTip = (st: Step, h: { id: InstrumentId; hand: Hand }) => {
    const k = useSkills.getState(), c = chest.current, t = performance.now() / 1000;   // one clock for pointer moves and frames
    const hand: 'left' | 'right' | 'both' = h.hand === 'left' || h.hand === 'right' ? h.hand : 'both';
    if (c.step !== k.step) { c.step = k.step; c.segs.fill(false); prevTip.current = null; c.layout = ''; c.last = null; }
    if (st.act === 'spread') { if (tipW.distanceTo(SPREAD_AT) < 0.03) chestDone(st, 'spread the breastbone with the retractor (the sternal saw step is not simulated)', h.hand); return; }
    if (st.act === 'phold') { if (tipW.distanceTo(PERI_MARK) < 0.012) chestDone(st, 'lifted the pericardium (forceps)', h.hand); return; }
    if (!st.cut) return;
    const L = CUTS[st.cut];
    const xIn = THREE.MathUtils.clamp(tipW.x, Math.min(L.x0, L.x1), Math.max(L.x0, L.x1));
    const dy = tipW.y - L.y(xIn), lat = Math.abs(tipW.z - L.z), along = Math.abs(tipW.x - xIn) < 0.01;
    const last = c.last; c.last = tipW.clone();
    if (dy > 0.02 || dy < -0.03 || !along) { prevTip.current = null; c.offStroke = false; return; }
    if (lat > 0.014) {
      prevTip.current = null;
      // a stroke beside the line (moving along it, on the tissue, up to 5 cm away) is one mistake however long it lasts;
      // reaching towards the line is not
      const dx = last ? Math.abs(tipW.x - last.x) : 0, dz = last ? Math.abs(tipW.z - last.z) : 1;
      if (lat < 0.05 && dx > 0.008 && dx > 2 * dz && !c.offStroke && t - c.lastOff > 1.5) { c.offStroke = true; c.lastOff = t; k.set({ hint: 'Stay on the dotted line.' }); error('cut away from the line', h.hand); }
      return;
    }
    c.offStroke = false;
    if (h.id === 'diathermy') dia.current.last = t;
    const segOf = (x: number) => Math.round(((x - L.x0) / (L.x1 - L.x0)) * (SEGS - 1));
    const k1 = segOf(xIn), k0 = prevTip.current ? segOf(THREE.MathUtils.clamp(prevTip.current.x, Math.min(L.x0, L.x1), Math.max(L.x0, L.x1))) : k1;
    prevTip.current = tipW.clone();
    let changed = false;
    for (let i = Math.max(0, Math.min(k0, k1)); i <= Math.min(SEGS - 1, Math.max(k0, k1)); i++) if (!c.segs[i]) { c.segs[i] = true; changed = true; }
    if (!changed) return;
    pulse(hand, h.id === 'diathermy' ? 0.4 : 0.2, h.id === 'diathermy' ? 30 : 12);
    const n = c.segs.filter(Boolean).length; k.set({ cut: n, hint: null }); layoutChest(true);
    if (n >= Math.ceil(SEGS * 0.85)) {
      k.set({ cut: SEGS });
      chestDone(st, st.cut === 'skin' ? 'cut through the skin along the breastbone (scalpel)' : st.cut === 'deep' ? 'cut down to the breastbone (diathermy pen)' : 'opened the pericardium (scissors)', h.hand);
    }
  };
  /** Place the chest visuals for the current step: the marker dots and the cut so far along its line, or the mark. */
  const layoutChest = (force = false) => {
    const k = useSkills.getState(); const st = active && k.mode !== 'pad' ? stepsFor(k.mode)[k.step] : undefined; const c = chest.current;
    const key = `${k.mode}:${k.step}:${active}`;
    if (!force && c.layout === key) return;
    c.layout = key;
    if (c.step !== k.step) { c.step = k.step; c.segs.fill(false); }
    const showLine = !!st && st.act === 'lcut' && !!st.cut;
    const m4 = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0);
    const dots = chestDots.current, cuts = chestSegs.current;
    if (dots) {
      for (let i = 0; i < 15; i++) dots.setMatrixAt(i, showLine ? m4.makeTranslation(cutPoint(st!.cut!, i / 14)) : zero);
      dots.instanceMatrix.needsUpdate = true; dots.visible = showLine;
    }
    if (cuts) {
      for (let i = 0; i < SEGS; i++) {
        if (!showLine || !c.segs[i]) { cuts.setMatrixAt(i, zero); continue; }
        const a = cutPoint(st!.cut!, i / SEGS), b = cutPoint(st!.cut!, (i + 1) / SEGS);
        const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), b.clone().sub(a).normalize());
        cuts.setMatrixAt(i, m4.compose(a.clone().lerp(b, 0.5), q, new THREE.Vector3(a.distanceTo(b) * 1.05, 1, 1)));
      }
      cuts.instanceMatrix.needsUpdate = true; cuts.visible = showLine;
    }
    if (chestMark.current) {
      const at = st?.act === 'spread' ? SPREAD_AT : st?.act === 'phold' ? PERI_MARK : null;
      chestMark.current.visible = !!at; if (at) chestMark.current.position.copy(at);
      (chestMark.current.material as THREE.MeshBasicMaterial).color.set(st?.act === 'phold' ? '#ffcf33' : '#ffb547');
    }
  };
  /** Where the learner is working in this step (the surgeon assists there), or null. */
  const workPoint = (st: Step | undefined): THREE.Vector3 | null => {
    if (!st) return null;
    if (st.act === 'lcut' && st.cut) return cutPoint(st.cut, Math.min(1, chest.current.segs.filter(Boolean).length / SEGS + 0.15));
    if (st.act === 'spread') return SPREAD_AT;
    if (st.act === 'phold' || (st.act === 'pick' && st.layer === 3)) return PERI_MARK;
    if (st.act === 'pick' && st.layer !== undefined) return null;
    const r = examHeart.root;
    if (useSkills.getState().mode === 'heart' && r && st.layer === undefined && st.act !== 'press') return r.getWorldPosition(new THREE.Vector3());
    return null;
  };
  // the task: watch the held instrument's tip against the pad
  const tipW = new THREE.Vector3();
  let lastBuzz = 0;
  useFrame((state, dt) => {
    const t = state.clock.elapsedTime;
    const st = current();
    // the team: the instrument this step needs (the scrub nurse hands it over), and where the learner works (the
    // surgeon's hands assist there)
    const req = voiceRequest.tool && held.current?.id !== voiceRequest.tool ? voiceRequest.tool : null;
    const pres = !active || (useSkills.getState().mode !== 'pad' && timeoutPending()) ? null : req ?? (st && st.act === 'pick' && held.current?.id !== st.tool ? st.tool : null);
    if (!pres) teamCue.present = null;
    else if (teamCue.present?.tool !== pres) teamCue.present = { tool: pres, slot: new THREE.Vector3(...SLOT[pres]) };
    teamCue.work = active ? workPoint(st) : null;
    // instruments not in hand ease back to their places on the tray, except the one in the scrub nurse's hand
    for (const id of ORDER) {
      if (held.current?.id === id) continue;
      const g = tools[id].group; const k = 1 - Math.exp(-dt * 10);
      if (pres === id && teamCue.nurseHolding) {
        // handle towards the learner, working end towards the nurse, the hold point in her hand
        const to = new THREE.Vector3(teamCue.nurseHand.x - camera.position.x, 0, teamCue.nurseHand.z - camera.position.z).normalize();
        const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), to.add(new THREE.Vector3(0, -0.25, 0)).normalize());
        const p = teamCue.nurseHand.clone().sub(tools[id].hold.clone().applyQuaternion(q));
        g.position.lerp(p, k); g.quaternion.slerp(q, k);
        continue;
      }
      g.position.lerp(new THREE.Vector3(...SLOT[id]), k); g.quaternion.slerp(restQ(id), k);
    }
    // a glowing ring under the instrument the step needs
    if (ring.current) {
      ring.current.visible = active && !!st && st.act === 'pick' && !teamCue.nurseHolding && !assessment();   // the tray slot glows until the nurse has it
      if (st) ring.current.position.set(SLOT[st.tool][0], TRAY.y + 0.002, SLOT[st.tool][2]);
      (ring.current.material as THREE.MeshBasicMaterial).opacity = 0.45 + 0.35 * Math.sin(t * 5);
    }
    sutures.current.forEach((g) => { if (g.visible) (g.children[1] as THREE.Mesh).visible = !g.userData.cut; });
    layoutChest();
    // diathermy: buzz, smoke and the generator's display while the pen touches the line; its cable follows it
    const D = dia.current, nowS = performance.now() / 1000, on = active && held.current?.id === 'diathermy' && nowS - D.last < 0.2;
    if (on !== D.on) {
      D.on = on; buzz(on);
      const g = esu.c.getContext('2d')!; g.fillStyle = '#0c1014'; g.fillRect(0, 0, 256, 80);
      g.font = '700 34px Inter Variable, system-ui, sans-serif'; g.textBaseline = 'middle';
      g.fillStyle = on ? '#ffd23f' : '#5d6670'; g.fillText('CUT', 14, 40); g.fillStyle = '#3d6fb0'; g.fillText('COAG', 120, 40);
      if (on) { g.fillStyle = '#ffd23f'; g.fillRect(14, 62, 80, 6); }
      esu.t.needsUpdate = true;
    }
    if (on && nowS - D.smokeAt > 0.09 && smoke.current) {
      D.smokeAt = nowS; const sp = smoke.current.children.find((x) => !x.visible) as THREE.Sprite | undefined;
      if (sp) { tools.diathermy.group.localToWorld(sp.position.copy(tools.diathermy.tip)); sp.userData.t0 = nowS; sp.visible = true; }
    }
    smoke.current?.children.forEach((x) => {
      if (!x.visible) return; const a = (nowS - (x.userData.t0 as number)) / 1.3;
      if (a >= 1) { x.visible = false; return; }
      x.position.y += dt * 0.05; x.position.x += dt * 0.01; x.scale.setScalar(0.012 + a * 0.05);
      ((x as THREE.Sprite).material as THREE.SpriteMaterial).opacity = 0.55 * (1 - a);
    });
    if (cable.current) {
      const pg = tools.diathermy.group; const end = pg.localToWorld(new THREE.Vector3(-0.112, 0, 0));
      if (end.distanceTo(D.cablePos) > 0.003) {
        D.cablePos.copy(end); const anchor = new THREE.Vector3(0.27, 0.972, -0.045);
        const mid = end.clone().lerp(anchor, 0.5); mid.y = Math.min(end.y, anchor.y) - 0.08 - end.distanceTo(anchor) * 0.12;
        cable.current.geometry.dispose(); cable.current.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([end, end.clone().lerp(mid, 0.5), mid, anchor]), 28, 0.0022, 5);
      }
    }
    if (chestMark.current?.visible) chestMark.current.scale.setScalar(1 + 0.25 * Math.sin(t * 6));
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
      {/* the diathermy pen's cable (to its clip on the tray, then to the generator), the generator's display, smoke */}
      <mesh ref={cable} raycast={() => null}><meshStandardMaterial color="#8a9098" roughness={0.6} /></mesh>
      <mesh position={[1.99, 1.01, -0.146]} raycast={() => null}><planeGeometry args={[0.2, 0.0625]} /><meshBasicMaterial map={esu.t} toneMapped={false} /></mesh>
      <group ref={smoke}>{Array.from({ length: 14 }, (_, i) => <sprite key={i} visible={false} raycast={() => null}><spriteMaterial map={smokeTex} transparent depthWrite={false} opacity={0} /></sprite>)}</group>
      {/* chest opening: skin-marker dots along the line to cut, the cut so far, and the mark for the retractor or forceps */}
      <instancedMesh ref={chestDots} args={[undefined, undefined, 15]} visible={false} frustumCulled={false} raycast={() => null}><sphereGeometry args={[0.0024, 8, 6]} /><meshBasicMaterial color="#5b2a86" /></instancedMesh>
      <instancedMesh ref={chestSegs} args={[undefined, undefined, SEGS]} visible={false} frustumCulled={false} raycast={() => null}><boxGeometry args={[1, 0.003, 0.0045]} /><meshStandardMaterial color="#6e1d1d" roughness={0.5} /></instancedMesh>
      <mesh ref={chestMark} visible={false} raycast={() => null}><sphereGeometry args={[0.006, 16, 12]} /><meshBasicMaterial color="#ffb547" transparent opacity={0.8} depthTest={false} /></mesh>
      <mesh ref={ring} rotation-x={-Math.PI / 2} visible={false}><ringGeometry args={[0.03, 0.036, 40]} /><meshBasicMaterial color="#3fa9ff" transparent opacity={0.6} depthWrite={false} /></mesh>
      {/* the instruments (on the tray only during the skills task) */}
      {ORDER.map((id) => (
        <primitive key={id} object={tools[id].group} visible={active}
          onPointerDown={onDown(id)} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} />
      ))}
    </group>
  );
}
