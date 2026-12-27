// The theatre team: three MakeHuman/MPFB characters (CC0), dressed in scrubs, surgical caps and fitted masks, rigged
// (53-joint game-engine skeleton). Built in Blender (docs/surgical-suite/ASSET_INVENTORY.md has the pipeline and hashes).
// Procedural layers on top of the rest pose, all per frame and outside React state:
//   relaxed arms (scrubbed staff hold their hands in front, between waist and shoulder), breathing, weight shift,
//   head look-at with clamped, damped rotation (speaker → learner), and while speaking: nods, a hand gesture and the
//   mask moving with the jaw (word boundaries from the voice drive it). Never motionless while speaking.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { useSuite } from '../app/store';
import type { Speaker } from '../types';
import { SPEAKER_NAME } from '../dialogue/lines';
import { teamCue } from './teamCue';
import { pbr } from '../../app/pbr';
import { loaded } from '../../ui/curtain';
import { capAndMask, gown } from './dress';

export interface Member { role: Speaker; file: string; pos: [number, number, number]; yaw: number; scrubbed: boolean }
export const TEAM: Member[] = [
  { role: 'SURGEON', file: 'surgeon.glb', pos: [-0.6, 0, -1.52], yaw: 0, scrubbed: true },               // across the table, at the chest
  { role: 'SCRUB_NURSE', file: 'scrubnurse.glb', pos: [0.72, 0, 0.0], yaw: -1.87, scrubbed: true },        // at the instrument tray, facing it
  { role: 'ANAESTHETIST', file: 'anaesthetist.glb', pos: [-1.2, 0, -0.25], yaw: 1.2, scrubbed: false },    // at the head end
];
const LOOK = {
  hologram: new THREE.Vector3(-0.615, 1.15, -0.92), field: new THREE.Vector3(-0.6, 1.19, -0.92), tray: new THREE.Vector3(0, 1.0, -0.22),
  backTable: new THREE.Vector3(1.4, 0.95, -1.7), monitor: new THREE.Vector3(-1.05, 1.78, -1.32), head: new THREE.Vector3(-0.95, 1.1, -0.9),
};
/** Where each team member looks while not speaking: a slow cycle through the places of their job. */
function idleLook(role: Member['role'], t: number): THREE.Vector3 {
  const phase = Math.floor(t / 5) % 3;
  if (role === 'SURGEON') return phase === 2 ? LOOK.field : LOOK.hologram;
  if (role === 'SCRUB_NURSE') return phase === 0 ? LOOK.backTable : phase === 1 ? LOOK.tray : LOOK.field;
  return phase === 1 ? LOOK.head : LOOK.monitor;
}

export const TEAM_COLLIDERS: [number, number, number, number][] = TEAM.map(({ pos: [x, , z] }) => [x - 0.28, z - 0.28, x + 0.28, z + 0.28]);

const loader = new GLTFLoader();
const tmpV = new THREE.Vector3(), tmpW = new THREE.Vector3(), tmpQ = new THREE.Quaternion(), tmpQ2 = new THREE.Quaternion();

/** Rotate a bone so that its child points along `dir` (world space), blending by `k`. */
function aim(bone: THREE.Bone, child: THREE.Object3D, dir: THREE.Vector3, k = 1) {
  bone.updateWorldMatrix(true, false); child.updateWorldMatrix(true, false);
  const a = bone.getWorldPosition(tmpV), b = child.getWorldPosition(tmpW);
  const cur = b.sub(a).normalize();
  const delta = tmpQ.setFromUnitVectors(cur, dir.clone().normalize());
  const parentQ = bone.parent ? bone.parent.getWorldQuaternion(tmpQ2) : new THREE.Quaternion();
  const worldQ = bone.getWorldQuaternion(new THREE.Quaternion());
  const target = delta.multiply(worldQ);                     // new world rotation
  const local = parentQ.clone().invert().multiply(target);   // back to the parent's space
  bone.quaternion.slerp(local, k);
}

/** Two-bone arm IK: put the hand at `target` (world), the elbow bending towards `pole`, blended by `k`. */
function reach(up: THREE.Bone, lo: THREE.Bone, hand: THREE.Bone, target: THREE.Vector3, pole: THREE.Vector3, k: number) {
  if (k <= 0.001) return;
  up.updateWorldMatrix(true, true);
  const S = up.getWorldPosition(new THREE.Vector3()), E0 = lo.getWorldPosition(new THREE.Vector3()), H0 = hand.getWorldPosition(new THREE.Vector3());
  const a = S.distanceTo(E0), b = E0.distanceTo(H0);
  const toT = target.clone().sub(S); const d = THREE.MathUtils.clamp(toT.length(), Math.abs(a - b) + 0.01, a + b - 0.005);
  const u = toT.normalize();
  const p = pole.clone().sub(u.clone().multiplyScalar(pole.dot(u))).normalize();
  const ca = THREE.MathUtils.clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1), sa = Math.sqrt(1 - ca * ca);
  const E = S.clone().addScaledVector(u, a * ca).addScaledVector(p, a * sa);
  const T = S.clone().addScaledVector(u, d);
  aim(up, lo, E.clone().sub(S), k); up.updateWorldMatrix(false, true);
  aim(lo, hand, T.sub(lo.getWorldPosition(new THREE.Vector3())), k);
}
/** Curl a hand's fingers towards the palm by `k` (0 open … 1 a firm grip); returns the palm centre (world). */
function grip(B: Record<string, THREE.Bone>, s: 'l' | 'r', k: number): THREE.Vector3 | null {
  const hand = B[`hand_${s}`], mid = B[`middle_01_${s}`], ix = B[`index_01_${s}`], pk = B[`pinky_01_${s}`];
  if (!hand || !mid || !ix || !pk) return null;
  hand.updateWorldMatrix(true, true);
  const h = hand.getWorldPosition(new THREE.Vector3()), f = mid.getWorldPosition(new THREE.Vector3()).sub(h).normalize();
  const l = pk.getWorldPosition(new THREE.Vector3()).sub(ix.getWorldPosition(new THREE.Vector3())).normalize();
  if (s === 'l') l.negate();
  const n = new THREE.Vector3().crossVectors(f, l).normalize();                       // the palm's side (checked on the model: the nails are on the other)
  const palm = h.clone().lerp(mid.getWorldPosition(new THREE.Vector3()), 0.6).addScaledVector(n, 0.012);
  if (k > 0.01) for (const fin of ['index', 'middle', 'ring', 'pinky']) [0.9, 1.0, 0.6].forEach((a, i) => {
    const b = B[`${fin}_0${i + 1}_${s}`]; if (!b) return;
    b.updateWorldMatrix(true, false);
    const wq = new THREE.Quaternion().setFromAxisAngle(l, -a * k).multiply(b.getWorldQuaternion(new THREE.Quaternion()));
    b.quaternion.copy(b.parent!.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(wq));
  });
  return palm;
}
/** Turn a hand at the wrist: fingers along `fingers`, palm towards `palm` (world), blended by `k`. */
function orient(B: Record<string, THREE.Bone>, s: 'l' | 'r', fingers: THREE.Vector3, palm: THREE.Vector3, k: number) {
  const hand = B[`hand_${s}`], mid = B[`middle_01_${s}`], ix = B[`index_01_${s}`], pk = B[`pinky_01_${s}`]; if (!hand || !mid || !ix || !pk || k < 0.01) return;
  hand.updateWorldMatrix(true, true);
  const w = (b: THREE.Bone) => b.getWorldPosition(new THREE.Vector3()), M = (f: THREE.Vector3, n: THREE.Vector3) => { const x = f.clone().normalize(), z = n.clone().addScaledVector(x, -n.dot(x)).normalize(); return new THREE.Matrix4().makeBasis(x, new THREE.Vector3().crossVectors(z, x), z); };
  const f = w(mid).sub(w(hand)).normalize(), l = w(pk).sub(w(ix)).normalize(); if (s === 'l') l.negate();
  const now = M(f, new THREE.Vector3().crossVectors(f, l)), want = M(fingers, palm);
  const d = new THREE.Quaternion().setFromRotationMatrix(want.multiply(now.invert()));
  const q = d.multiply(hand.getWorldQuaternion(new THREE.Quaternion()));
  hand.quaternion.slerp(hand.parent!.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(q), k); hand.updateWorldMatrix(false, true);
}
/** Where the scrub nurse holds out an instrument for the learner: above the tray, a quarter of the way towards the
 *  learner's eyes, so it is in view whatever the viewpoint. */
const TRAY_C = new THREE.Vector3(0, 1.0, -0.22);
const handover = (eye: THREE.Vector3) => new THREE.Vector3(TRAY_C.x + (eye.x - TRAY_C.x) * 0.25, 1.17, TRAY_C.z + (eye.z - TRAY_C.z) * 0.25);
/** The syringe pump on the IV pole (theatre.js ivPole at -1.05, 0.25). */
const PUMP = new THREE.Vector3(-0.93, 1.25, 0.31);

interface Lid { pivot: THREE.Object3D }
interface Rig { root: THREE.Group; bones: Record<string, THREE.Bone>; rest: Map<THREE.Bone, THREE.Quaternion>; mask: THREE.Object3D | null; head0: THREE.Quaternion; lids: Lid[] }

/** The source files leave the eyes, eyebrows and eyelashes as plain meshes under the body, so they did not follow the
 *  head when it turned (the eye sockets showed empty). They are attached to the head bone. */
function bindLoose(scene: THREE.Group, bones: Record<string, THREE.Bone>) {
  scene.updateMatrixWorld(true);
  const body = (() => { let b: THREE.SkinnedMesh | null = null; scene.traverse((o) => { const sm = o as THREE.SkinnedMesh; if (sm.isSkinnedMesh && /body/i.test((sm.material as THREE.Material).name) && !b) b = sm; }); return b as THREE.SkinnedMesh | null; })();
  if (!body) return;
  const loose: THREE.Mesh[] = [];
  // the loose parts sit beside the body primitives, under the body's node (a group when the body has several materials)
  const holder = body.parent ?? body;
  holder.traverse((o) => { const me = o as THREE.Mesh; if (me.isMesh && !(me as THREE.SkinnedMesh).isSkinnedMesh && !(o.parent as THREE.Bone)?.isBone) loose.push(me); });
  const face = loose.filter((me) => /eyebrow|eyelash|high-poly/i.test(me.name + (me.material as THREE.Material).name));
  if (bones.head) for (const me of face) bones.head.attach(me);
}

/** One character's scrub top has no skinning; another character wears the same top (same garment, same vertex order)
 *  with skinning weights. Copy those weights, by vertex and by bone name, so the top follows the arms and the body. */
function borrowSkin(dst: THREE.Group, src: THREE.Group) {
  const skinned: THREE.SkinnedMesh[] = []; src.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) skinned.push(o as THREE.SkinnedMesh); });
  let body: THREE.SkinnedMesh | null = null; const loose: THREE.Mesh[] = [];
  dst.traverse((o) => {
    const me = o as THREE.SkinnedMesh; if (!me.isMesh) return;
    if (me.isSkinnedMesh) { if (!body && /body/i.test((me.material as THREE.Material).name)) body = me; }
    else if (/casualsuit/i.test(me.name)) loose.push(me);
  });
  const b = body as THREE.SkinnedMesh | null; if (!b) return;
  for (const me of loose) {
    const n = me.geometry.getAttribute('position').count;
    const from = skinned.find((x) => /casualsuit/i.test(x.name) && x.geometry.getAttribute('position').count === n); if (!from) continue;
    const map = from.skeleton.bones.map((bn) => b.skeleton.bones.findIndex((d) => d.name === bn.name));
    if (map.some((i) => i < 0)) continue;
    const g = me.geometry.clone(); g.applyMatrix4(b.matrix.clone().invert().multiply(me.matrix));
    const si = from.geometry.getAttribute('skinIndex'), sw = from.geometry.getAttribute('skinWeight');
    const idx = new Uint16Array(n * 4), wt = new Float32Array(n * 4);
    for (let k = 0; k < n; k++) for (let c = 0; c < 4; c++) { idx[k * 4 + c] = map[si.getComponent(k, c)]; wt[k * 4 + c] = sw.getComponent(k, c); }
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(idx, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(wt, 4));
    const sk = new THREE.SkinnedMesh(g, me.material); sk.name = me.name; sk.castShadow = true; sk.frustumCulled = false;
    sk.position.copy(b.position); sk.quaternion.copy(b.quaternion); sk.scale.copy(b.scale);
    b.parent!.add(sk); sk.bind(b.skeleton, b.bindMatrix);
    me.removeFromParent(); me.geometry.dispose();
  }
}

/** Eyelids for blinking (the models have no shape keys): a thin skin-coloured shell over the upper-back of each eyeball,
 *  hidden inside the head when open; a blink turns it forward and down over the eye for about 0.15 s. */
function makeLids(scene: THREE.Group): Lid[] {
  let eyes: THREE.Mesh | null = null, skin: THREE.MeshStandardMaterial | null = null;
  scene.traverse((o) => {
    const me = o as THREE.Mesh; if (!me.isMesh) return;
    const mat = me.material as THREE.MeshStandardMaterial;
    if (/high-poly/i.test(me.name + mat.name)) eyes = me;
    if (/body/i.test(mat.name) && !skin) skin = mat;
  });
  if (!eyes) return [];
  const eyeMesh = eyes as THREE.Mesh;
  const tone = new THREE.Color('#c99a82');
  const img = (skin as THREE.MeshStandardMaterial | null)?.map?.image as CanvasImageSource | undefined;
  if (img && typeof document !== 'undefined') {
    try {
      const c = document.createElement('canvas'); c.width = c.height = 16; const x = c.getContext('2d', { willReadFrequently: true });
      if (x) {
        x.drawImage(img, 0, 0, 16, 16); const d = x.getImageData(0, 0, 16, 16).data; let r = 0, gg = 0, b = 0, n = 0;
        for (let k = 0; k < d.length; k += 4) if (d[k + 3] > 200 && d[k] + d[k + 1] + d[k + 2] > 120) { r += d[k]; gg += d[k + 1]; b += d[k + 2]; n++; }
        if (n) tone.setRGB(r / n / 255, gg / n / 255, b / n / 255, THREE.SRGBColorSpace).multiplyScalar(0.92);
      }
    } catch { /* keep the default tone */ }
  }
  const mat = new THREE.MeshStandardMaterial({ color: tone, roughness: 0.6 });
  const p = eyeMesh.geometry.getAttribute('position'); const lids: Lid[] = [];
  for (const side of [-1, 1]) {
    const box = new THREE.Box3(), v = new THREE.Vector3();
    for (let k = 0; k < p.count; k++) { v.fromBufferAttribute(p, k); if (Math.sign(v.x) === side) box.expandByPoint(v); }
    if (box.isEmpty()) continue;
    const c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3());
    const r = Math.min(sz.x, sz.y) / 2;
    const pivot = new THREE.Group(); pivot.position.copy(c); pivot.visible = false; pivot.name = 'eyelid';
    const shell = new THREE.Mesh(new THREE.SphereGeometry(r * 1.07, 18, 8, 0, Math.PI * 2, 0, 1.25), mat);
    pivot.add(shell); eyeMesh.add(pivot); lids.push({ pivot });
  }
  return lids;
}

function setup(scene: THREE.Group, m: Member): Rig {
  const bones: Record<string, THREE.Bone> = {}; let mask: THREE.Object3D | null = null;
  scene.traverse((o) => { if ((o as THREE.Bone).isBone) bones[o.name] = o as THREE.Bone; });
  bindLoose(scene, bones);
  scene.traverse((o) => {
    if (o.name.toLowerCase().includes('mask') && (o as THREE.Mesh).isMesh) mask = o;
    const mesh = o as THREE.SkinnedMesh;
    if (mesh.isMesh) {
      mesh.castShadow = !/eye|lash|brow|lips|ears|nail|high-poly/i.test(mesh.name + (mesh.material as THREE.Material).name); mesh.frustumCulled = false;
      const mats = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as THREE.MeshPhysicalMaterial[];
      for (const mat of mats) {
        const n = mat.name;
        if (/eyebrow|eyelash/i.test(n)) { mat.alphaTest = 0.4; mat.transparent = false; mat.depthWrite = true; continue; }
        mat.transparent = false; mat.depthWrite = true; mat.alphaTest = 0; mat.envMapIntensity = 0.45;
        if (/body|ears|lips|fingernails/i.test(n)) {        // skin: soft, no plastic clearcoat, a little sheen for the translucent look
          mat.roughness = 0.55; mat.clearcoat = 0; if ('sheen' in mat) { mat.sheen = 0.25; mat.sheenRoughness = 0.6; mat.sheenColor = new THREE.Color('#ffb59a'); }
          mat.envMapIntensity = 0.35;
        } else if (/high-poly/i.test(n)) { mat.roughness = 0.3; mat.clearcoat = 0.6; mat.envMapIntensity = 0.25; mat.alphaTest = 0.5; }   // eyes: wet; the cornea shell maps to the texture's transparent corner and is cut away so the iris shows
        else if (/scrubs|cap|mask/i.test(n)) { mat.roughness = 0.9; mat.metalness = 0; mat.clearcoat = 0; if ('sheen' in mat) { mat.sheen = 0.5; mat.sheenRoughness = 0.8; } }
        else if (/shoes/i.test(n)) { mat.roughness = 0.6; mat.clearcoat = 0.2; }
        mat.needsUpdate = true;
      }
    }
  });
  // clothing fitted to this body in the bind pose (before the arms move): cap, mask and, for scrubbed staff, a gown
  scene.updateMatrixWorld(true);
  const fitted = capAndMask(scene, bones, m.role === 'ANAESTHETIST' ? '#7f8fc9' : '#5aa3bd', '#a9cfe6');
  if (fitted.mask) mask = fitted.mask;
  if (m.scrubbed) gown(scene, bones, '#4f8fbd');
  // relaxed pose from the A-pose: upper arms down and slightly forward; scrubbed staff hold their hands in front
  for (const s of ['l', 'r'] as const) {
    const up = bones[`upperarm_${s}`], lo = bones[`lowerarm_${s}`], hand = bones[`hand_${s}`];
    if (!up || !lo || !hand) continue;
    const side = s === 'l' ? 1 : -1;
    scene.updateMatrixWorld(true);
    aim(up, lo, new THREE.Vector3(0.12 * side, -1, m.scrubbed ? 0.28 : 0.08));
    scene.updateMatrixWorld(true);
    aim(lo, hand, m.scrubbed ? new THREE.Vector3(-0.55 * side, 0.25, 1) : new THREE.Vector3(0.02 * side, -1, 0.25));
  }
  if (m.scrubbed) dressSterile(scene);
  const rest = new Map<THREE.Bone, THREE.Quaternion>();
  for (const b of Object.values(bones)) rest.set(b, b.quaternion.clone());
  return { root: scene, bones, rest, mask, head0: bones.head?.quaternion.clone() ?? new THREE.Quaternion(), lids: makeLids(scene) };
}

/** Scrubbed staff wear a sterile gown over the scrubs (long sleeves) and sterile gloves: the skin on the arms and hands
 *  is shaded as gown fabric and glove from the skinning weights of the arm and hand bones, and the scrub top takes the
 *  gown colour. */
function dressSterile(scene: THREE.Group) {
  const GOWN = new THREE.Color('#4f8fbd'), GLOVE = new THREE.Color('#e3cfa6');
  scene.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh; if (!mesh.isMesh || mesh.name === 'gown') return;
    if (/fingernails/i.test((mesh.material as THREE.Material).name)) { mesh.visible = false; return; }   // under the gloves
    const mats = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as THREE.MeshPhysicalMaterial[];
    for (const mat of mats) {
      if (!mesh.isSkinnedMesh && !/scrubs|casualsuit|suit/i.test(mat.name + mesh.name)) continue;
      if (/scrubs|casualsuit|suit/i.test(mat.name + mesh.name)) { mat.color.copy(GOWN); mat.map = null; if (/female_casualsuit/i.test(mat.name + mesh.name)) mat.normalMap = null; mat.needsUpdate = true; continue; }   // plain gown fabric: the street-clothes print goes (one shirt also has the print in its normal map); other normal maps keep the folds
      if (!/body/i.test(mat.name)) continue;
      const bones = mesh.skeleton.bones;
      const hand = bones.map((b) => (/^(hand|thumb|index|middle|ring|pinky)_/.test(b.name) ? 1 : 0));
      const arm = bones.map((b) => (/^(lowerarm|upperarm)_/.test(b.name) ? 1 : 0));
      const n = bones.length;
      mat.onBeforeCompile = (sh) => {
        sh.uniforms.uHandB = { value: hand }; sh.uniforms.uArmB = { value: arm };
        sh.vertexShader = sh.vertexShader
          .replace('#include <common>', `#include <common>\nuniform float uHandB[${n}]; uniform float uArmB[${n}]; varying float vGlove; varying float vSleeve;`)
          .replace('#include <skinbase_vertex>', `#include <skinbase_vertex>
            vGlove = skinWeight.x * uHandB[int(skinIndex.x)] + skinWeight.y * uHandB[int(skinIndex.y)] + skinWeight.z * uHandB[int(skinIndex.z)] + skinWeight.w * uHandB[int(skinIndex.w)];
            vSleeve = skinWeight.x * uArmB[int(skinIndex.x)] + skinWeight.y * uArmB[int(skinIndex.y)] + skinWeight.z * uArmB[int(skinIndex.z)] + skinWeight.w * uArmB[int(skinIndex.w)];`);
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', `#include <common>\nvarying float vGlove; varying float vSleeve;`)
          .replace('#include <color_fragment>', `#include <color_fragment>
            float gl = smoothstep(0.3, 0.42, vGlove), sl = smoothstep(0.35, 0.6, vSleeve) * (1.0 - gl);
            float cuff = smoothstep(0.3, 0.36, vGlove) * (1.0 - smoothstep(0.42, 0.5, vGlove));   // the glove's cuff rolled over the sleeve
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${GLOVE.r.toFixed(3)}, ${GLOVE.g.toFixed(3)}, ${GLOVE.b.toFixed(3)}), gl);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${GOWN.r.toFixed(3)}, ${GOWN.g.toFixed(3)}, ${GOWN.b.toFixed(3)}) * 0.92, sl);
            diffuseColor.rgb *= 1.0 - 0.12 * cuff;`);
      };
      mat.customProgramCacheKey = () => 'sterile-dress';
      mat.needsUpdate = true;
    }
  });
}

function Person({ m, rig, seed }: { m: Member; rig: Rig; seed: number }) {
  const { camera } = useThree();
  const speaking = useRef(0);
  const lastWord = useRef(0);
  const look = useRef(new THREE.Quaternion());
  const blink = useRef({ next: 1.5 + seed * 1.3, t0: -1 });
  const grp = useRef<THREE.Group>(null);
  // the team's jobs: the nurse's hand-over (reach to the tray, then hold the instrument out), the surgeon's assisting
  // hands, the anaesthetist at the syringe pump; k* ease each pose in and out
  const job = useRef({ phase: 'idle' as 'idle' | 'reach' | 'hold', tool: null as string | null, t0: 0, k: 0, shift: new THREE.Vector3(), yaw: 0 });
  useEffect(() => useSuite.subscribe((s, p) => {
    if (s.subtitle?.speaker === m.role && s.speaking !== p.speaking) lastWord.current = performance.now();
  }), [m.role]);
  useFrame((st, dt) => {
    const t = st.clock.elapsedTime + seed * 3.1;
    const sub = useSuite.getState().subtitle;
    const isSpeaking = sub?.speaker === m.role;
    speaking.current = THREE.MathUtils.damp(speaking.current, isSpeaking ? 1 : 0, 4, dt);
    const B = rig.bones;
    for (const [b, q] of rig.rest) b.quaternion.copy(q);   // start from the rest pose each frame
    // breathing and weight shift
    const br = Math.sin(t * 1.6) * 0.012, sway = Math.sin(t * 0.37) * 0.02;
    if (B.spine_03) B.spine_03.rotateX(br);
    if (B.spine_01) B.spine_01.rotateZ(sway * 0.5);
    if (B.pelvis) B.pelvis.rotateZ(-sway * 0.35);
    // speaking: small nods and a hand gesture
    const s = speaking.current;
    const g = (Math.sin(t * 2.2) * 0.5 + 0.5) * s;
    if (g > 0.01 && B.lowerarm_r && B.hand_r) {
      rig.root.updateMatrixWorld(true);
      // lift the right forearm a little and bring it forward (world space, so the rig's bone axes don't matter)
      const up = new THREE.Vector3(0, 0.5, 0.6).applyAxisAngle(new THREE.Vector3(0, 1, 0), m.yaw);
      const cur = B.hand_r.getWorldPosition(new THREE.Vector3()).sub(B.lowerarm_r.getWorldPosition(new THREE.Vector3())).normalize();
      aim(B.lowerarm_r, B.hand_r, cur.add(up.multiplyScalar(0.6 * g)));
    }
    // the team's jobs
    const J = job.current, nowS = performance.now() / 1000;
    const side = new THREE.Vector3(Math.cos(m.yaw), 0, -Math.sin(m.yaw));          // the character's left (local +x) in world
    const down = new THREE.Vector3(0, -1, 0);
    let lookAt: THREE.Vector3 | null = null, goal = new THREE.Vector3(), shiftTo = new THREE.Vector3(), yawTo = 0, active = false;
    const at = teamCue.station;
    if (at && m.role === 'SURGEON') {
      // across the table from the learner, both hands at the heart on its stand
      active = true; lookAt = at; goal = at.clone(); shiftTo.set(0.04 - m.pos[0], 0, 0.15);
      yawTo = Math.atan2(at.x - 0.04, at.z - (m.pos[2] + 0.15)) - m.yaw;
    } else if (at && m.role === 'SCRUB_NURSE') {
      // the next instrument, held out handle first beside the learner
      const T = teamCue.stationTool;
      if (T !== J.tool) { J.tool = T; J.t0 = nowS; J.phase = T ? 'reach' : 'idle'; teamCue.nurseHolding = false; }
      if (J.phase === 'reach' && nowS - J.t0 > 0.7) { J.phase = 'hold'; teamCue.nurseHolding = true; }
      // she stands at the learner's right, clear of the view, facing the heart
      lookAt = at; shiftTo.set(1.08 - m.pos[0], 0, -0.3 - m.pos[2]); yawTo = Math.atan2(at.x - 1.08, at.z + 0.3) - m.yaw;
      if (T) {
        active = true; goal = teamCue.handover.clone(); if (J.phase === 'reach') goal.lerp(new THREE.Vector3(1.0, 1.02, -0.55), 0.8); lookAt = goal;
      }
    } else if (m.role === 'SCRUB_NURSE') {
      const P = teamCue.present;
      if (P && J.tool !== P.tool) { J.tool = P.tool; J.phase = 'reach'; J.t0 = nowS; teamCue.nurseHolding = false; }
      if (!P && J.phase !== 'idle') { J.phase = 'idle'; J.tool = null; teamCue.nurseHolding = false; }
      if (J.phase === 'reach' && nowS - J.t0 > 0.9) { J.phase = 'hold'; teamCue.nurseHolding = true; }
      if (P && J.phase !== 'idle') {
        active = true;
        goal = J.phase === 'reach' ? P.slot.clone().add(new THREE.Vector3(0, 0.03, 0)) : handover(camera.getWorldPosition(new THREE.Vector3()));
        // a small step towards the instrument, and towards the learner while holding it out
        const flat = new THREE.Vector3(goal.x - m.pos[0], 0, goal.z - m.pos[2]);
        shiftTo = flat.clone().setLength(Math.max(0, Math.min(0.28, flat.length() - 0.45)));
        lookAt = J.phase === 'reach' ? goal : camera.getWorldPosition(new THREE.Vector3());
      }
    } else if (m.role === 'SURGEON') {
      const w = teamCue.work;
      if (w && Math.hypot(w.x - m.pos[0], w.z - m.pos[2]) < 0.9) { active = true; goal = w.clone(); lookAt = w; }
    } else if (m.role === 'ANAESTHETIST') {
      const c = useSuite.getState().complication;
      if (c && c.phase === 'acked') {
        active = true; goal = PUMP.clone().add(new THREE.Vector3(0, Math.max(0, Math.sin(nowS * 3)) * -0.01, 0)); lookAt = PUMP;
        const flat = new THREE.Vector3(PUMP.x - m.pos[0], 0, PUMP.z - m.pos[2]);
        shiftTo = flat.clone().setLength(Math.max(0, flat.length() - 0.45));
        yawTo = Math.atan2(flat.x, flat.z) - m.yaw; yawTo = Math.atan2(Math.sin(yawTo), Math.cos(yawTo));
      }
    }
    J.k = THREE.MathUtils.damp(J.k, active ? 1 : 0, 5, dt);
    J.shift.x = THREE.MathUtils.damp(J.shift.x, shiftTo.x, 4, dt); J.shift.z = THREE.MathUtils.damp(J.shift.z, shiftTo.z, 4, dt);
    J.yaw = THREE.MathUtils.damp(J.yaw, yawTo, 3, dt);
    if (grp.current) { grp.current.position.set(m.pos[0] + J.shift.x, m.pos[1], m.pos[2] + J.shift.z); grp.current.rotation.y = m.yaw + J.yaw; grp.current.updateMatrixWorld(true); }
    if (J.k > 0.01 && B.upperarm_r && B.lowerarm_r && B.hand_r) {
      // lean the trunk towards the work, then reach with the arm(s)
      if (B.spine_02) B.spine_02.rotateX(0.22 * J.k * (m.role === 'ANAESTHETIST' ? 0.4 : 1));
      rig.root.updateMatrixWorld(true);
      const sideNow = side.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), J.yaw);
      if (at && m.role === 'SURGEON' && B.upperarm_l && B.lowerarm_l && B.hand_l) {
        // either side of the heart, low on the bowl; closer while it is being worked on
        const to = new THREE.Vector3(grp.current!.position.x - at.x, 0, grp.current!.position.z - at.z).normalize(), help = teamCue.stationHelp;
        for (const h of ['l', 'r'] as const) {
          const sg = h === 'l' ? 1 : -1, p = at.clone().addScaledVector(to, 0.115).addScaledVector(sideNow, sg * (0.148 - 0.042 * help)); p.y += -0.012 + 0.004 * Math.sin(t * 0.9 + sg);   // wrists behind the heart, fingers along its sides
          reach(B[`upperarm_${h}`], B[`lowerarm_${h}`], B[`hand_${h}`], p, sideNow.clone().multiplyScalar(sg).add(down.clone().multiplyScalar(0.7)), J.k);
          orient(B, h, to.clone().multiplyScalar(-0.88).addScaledVector(sideNow, -0.12 * sg).add(new THREE.Vector3(0, 0.42, 0)), sideNow.clone().multiplyScalar(-sg).add(new THREE.Vector3(0, 0.3, 0)), J.k);
        }
      } else if (m.role === 'SURGEON' && B.upperarm_l && B.lowerarm_l && B.hand_l) {
        // both hands either side of the work, a little above it and towards himself: holding the tissue open
        // both hands on the near edge of the wound (his side of the table), either side of the work: holding it open
        const gx = THREE.MathUtils.clamp(goal.x, -0.8, -0.46), gy = Math.max(goal.y, 1.15) + 0.03;
        reach(B.upperarm_l, B.lowerarm_l, B.hand_l, new THREE.Vector3(gx + 0.065, gy, -1.035), sideNow.clone().add(down.clone().multiplyScalar(0.7)), J.k);
        reach(B.upperarm_r, B.lowerarm_r, B.hand_r, new THREE.Vector3(gx - 0.065, gy, -1.035), sideNow.clone().negate().add(down.clone().multiplyScalar(0.7)), J.k);
      } else reach(B.upperarm_r, B.lowerarm_r, B.hand_r, goal, sideNow.clone().negate().add(down.clone().multiplyScalar(0.8)), J.k);
    }
    // hands: the nurse grips the instrument she holds out; the surgeon's hands half-close on the tissue
    // (relaxed hands are never flat: the fingers rest a little bent)
    if (m.role === 'SCRUB_NURSE') {
      if (at && J.phase !== 'idle') {
        // the instrument lies on her open palm, its handle towards the learner
        const f = camera.getWorldPosition(new THREE.Vector3()).sub(B.hand_r!.getWorldPosition(new THREE.Vector3())).setY(0).normalize();
        orient(B, 'r', f, new THREE.Vector3(0, 1, 0), J.k);
      }
      const palm = grip(B, 'r', J.phase === 'hold' ? (at ? 0.32 : J.k * 0.75) : 0.3); if (palm) teamCue.nurseHand.copy(palm); grip(B, 'l', 0.3);
    } else if (m.role === 'SURGEON') { const c = at ? 0.34 : 0.3 + 0.15 * J.k; grip(B, 'l', c); grip(B, 'r', c); }
    else { grip(B, 'l', 0.38); grip(B, 'r', 0.38); }
    // idle task movement: the scrub nurse reaches to the instrument tray now and then; the surgeon leans over the field
    if (m.role === 'SCRUB_NURSE' && J.k < 0.05 && B.upperarm_r && B.lowerarm_r && B.hand_r) {
      const ph = (t % 11) / 11, k = ph < 0.18 ? Math.sin((ph / 0.18) * Math.PI) : 0;
      if (k > 0.01) {
        rig.root.updateMatrixWorld(true);
        const sh = B.upperarm_r.getWorldPosition(new THREE.Vector3());
        const to = LOOK.tray.clone().sub(sh).normalize();
        aim(B.upperarm_r, B.lowerarm_r, to, 0.65 * k); rig.root.updateMatrixWorld(true);
        aim(B.lowerarm_r, B.hand_r, to, 0.8 * k);
      }
    }
    if (m.role === 'SURGEON' && B.spine_02) B.spine_02.rotateX(0.12 + Math.sin(t * 0.21) * 0.04);
    // head look-at: towards the learner (camera), clamped to ±60° yaw and ±25° pitch, damped
    const head = B.head;
    if (head) {
      head.updateWorldMatrix(true, false);
      const hp = head.getWorldPosition(new THREE.Vector3());
      // speaking: towards the learner; otherwise at their own work (the surgeon at the heart above the field, the scrub
      // nurse at the instruments, the anaesthetist between the monitor and the patient's head)
      const target = s > 0.2 ? camera.getWorldPosition(new THREE.Vector3()) : lookAt ? lookAt.clone() : idleLook(m.role, t);
      const toT = target.sub(hp);
      const yawWorld = Math.atan2(toT.x, toT.z) - m.yaw - J.yaw;
      const yaw = THREE.MathUtils.clamp(Math.atan2(Math.sin(yawWorld), Math.cos(yawWorld)), -1.05, 1.05);
      const pitch = THREE.MathUtils.clamp(-Math.atan2(toT.y, Math.hypot(toT.x, toT.z)), -0.45, 0.45) + Math.sin(t * 5.3) * 0.05 * s;
      const Y = new THREE.Vector3(0, 1, 0);
      const right = new THREE.Vector3(1, 0, 0).applyAxisAngle(Y, m.yaw + J.yaw + yaw * 0.7);
      const want = new THREE.Quaternion().setFromAxisAngle(right, pitch * 0.8).multiply(new THREE.Quaternion().setFromAxisAngle(Y, yaw * 0.7));
      look.current.slerp(want, 1 - Math.exp(-dt * 3));
      const parentQ = head.parent!.getWorldQuaternion(new THREE.Quaternion());
      const worldNow = head.getWorldQuaternion(new THREE.Quaternion());
      const worldWant = look.current.clone().multiply(worldNow);
      head.quaternion.copy(parentQ.invert().multiply(worldWant));
    }
    // blinking: every 2–6 s (sometimes twice), about 0.15 s, the lids close and open
    const bl = blink.current, now = st.clock.elapsedTime;
    if (now >= bl.next && bl.t0 < 0) bl.t0 = now;
    let close = 0;
    if (bl.t0 >= 0) {
      const u = (now - bl.t0) / 0.16; close = u < 0.45 ? u / 0.45 : Math.max(0, 1 - (u - 0.45) / 0.55);
      if (u >= 1) { bl.t0 = -1; bl.next = now + (Math.random() < 0.15 ? 0.25 : 2 + Math.random() * 4); }
    }
    for (const l of rig.lids) { l.pivot.visible = close > 0.02; l.pivot.rotation.x = -0.35 + 1.15 * close; }
    // the mask moves with the jaw for a moment after each spoken word
    if (rig.mask) {
      const open = Math.max(0, 1 - (performance.now() - lastWord.current) / 180) * s;
      rig.mask.scale.set(1, 1 + open * 0.06, 1 + open * 0.03);
    }
  });
  return (
    <group ref={grp} position={m.pos} rotation-y={m.yaw} name={`team-${m.role.toLowerCase()}`}>
      <primitive object={rig.root} />
      <NameTag role={m.role} />
    </group>
  );
}

/** A small name tag over the person who is speaking. */
function NameTag({ role }: { role: Speaker }) {
  const tex = useMemo(() => {
    const c = document.createElement('canvas'); c.width = 384; c.height = 80; const g = c.getContext('2d')!;
    g.fillStyle = 'rgba(17,17,17,0.82)'; g.beginPath(); g.roundRect(0, 0, 384, 80, 40); g.fill();
    g.fillStyle = '#fff'; g.font = '600 38px Inter Variable, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(SPEAKER_NAME[role], 192, 42);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }, [role]);
  const ref = useRef<THREE.Sprite>(null);
  useFrame((_, dt) => {
    const on = useSuite.getState().subtitle?.speaker === role;
    const m = ref.current?.material; if (!m) return;
    m.opacity = THREE.MathUtils.damp(m.opacity, on ? 1 : 0, 6, dt); ref.current!.visible = m.opacity > 0.02;
  });
  useEffect(() => () => tex.dispose(), [tex]);
  return <sprite ref={ref} position={[0, 2.0, 0]} scale={[0.34, 0.07, 1]}><spriteMaterial map={tex} transparent opacity={0} depthTest={false} /></sprite>;
}

const gloveHands = new Map<string | number, Promise<THREE.Object3D>>();
/** A copy of the hand that never takes a pointer (a copy does not keep the original's switched-off raycast). */
export const copyHand = (o: THREE.Object3D) => { const c = o.clone(); c.traverse((x) => { x.raycast = () => {}; }); return c; };
/** 'pen': the precision grip on an instrument; a number: a hand simply closed that far (0.4 relaxed, 1.3 a fist). */
type GripPose = 'pen' | number;
/** Turn a finger bone so that it points along `dir`; the last bone of a finger has no child, so its own line is used. */
function point(b: THREE.Bone, child: THREE.Bone | undefined, from: THREE.Vector3, dir: THREE.Vector3) {
  b.updateWorldMatrix(true, false);
  const cur = child ? child.getWorldPosition(new THREE.Vector3()).sub(b.getWorldPosition(new THREE.Vector3())).normalize() : from.clone().normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(cur, dir.clone().normalize()).multiply(b.getWorldQuaternion(new THREE.Quaternion()));
  b.quaternion.copy(b.parent!.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(q)); b.updateWorldMatrix(false, true);
}
/** The surgeon's precision grip: the instrument between the tips of the thumb, index and middle fingers, resting on
 *  the web of the thumb; ring and little finger closed under it. Writes the pinch point and the instrument's direction. */
function penGrip(B: Record<string, THREE.Bone>, root: THREE.Object3D, f: THREE.Vector3, l: THREE.Vector3, n: THREE.Vector3, pinch: THREE.Vector3, x: THREE.Vector3) {
  const pos = (k: string) => B[k].getWorldPosition(new THREE.Vector3());
  const dir = (a: number, side = 0) => f.clone().multiplyScalar(Math.cos(a)).addScaledVector(n, Math.sin(a)).addScaledVector(l, side);
  // each finger's three bones: how far each is bent from the back of the hand (radians), and a small lean that closes the gaps
  const BEND: [string, number, number, number, number][] = [['index', 0.52, 1.22, 1.5, 0.05], ['middle', 0.62, 1.42, 1.78, -0.03], ['ring', 0.8, 1.75, 2.35, -0.1], ['pinky', 0.92, 1.95, 2.6, -0.16]];
  const tips: Record<string, THREE.Vector3> = {};
  for (const [fin, a, b, c, side] of BEND) {
    const j = [1, 2, 3].map((i) => B[`${fin}_0${i}_r`]); if (j.some((o) => !o)) continue;
    const last = pos(`${fin}_03_r`).sub(pos(`${fin}_02_r`)).normalize(), rel = j[1].getWorldQuaternion(new THREE.Quaternion()).invert();
    const lastLocal = last.applyQuaternion(rel);
    point(j[0], j[1], f, dir(a, side)); point(j[1], j[2], f, dir(b, side * 0.6));
    point(j[2], undefined, lastLocal.applyQuaternion(j[1].getWorldQuaternion(new THREE.Quaternion())), dir(c, side * 0.3));
    tips[fin] = pos(`${fin}_03_r`).addScaledVector(dir(c), 0.021);
  }
  root.updateMatrixWorld(true);
  // the instrument touches the pads of the index and middle fingers, on the thumb's side
  pinch.copy(tips.index).lerp(tips.middle, 0.35).addScaledVector(l, -0.004).addScaledVector(f, -0.009);
  const web = pos('index_01_r').addScaledVector(l, -0.02).addScaledVector(n, 0.004);
  x.copy(pinch).sub(web).normalize();
  // the thumb closes against them from the other side
  const t2 = pinch.clone().addScaledVector(f, 0.004).addScaledVector(n, 0.001).addScaledVector(l, -0.006);
  const t1 = pos('thumb_01_r'), a1 = pos('thumb_02_r').distanceTo(t1), a2 = pos('thumb_03_r').distanceTo(pos('thumb_02_r')) + 0.024;
  // two-bone reach for the thumb, its knuckle bowed away from the fingers
  const to = t2.clone().sub(t1), dd = Math.min(to.length(), (a1 + a2) * 0.985), u = to.normalize(), pole = l.clone().negate().addScaledVector(n, 0.5); pole.addScaledVector(u, -pole.dot(u)).normalize();
  const ca = THREE.MathUtils.clamp((a1 * a1 + dd * dd - a2 * a2) / (2 * a1 * dd), -1, 1), E = t1.clone().addScaledVector(u, a1 * ca).addScaledVector(pole, a1 * Math.sqrt(1 - ca * ca));
  const end = t1.clone().addScaledVector(u, dd);
  point(B.thumb_01_r, B.thumb_02_r, f, E.sub(t1)); point(B.thumb_02_r, B.thumb_03_r, f, end.sub(pos('thumb_02_r')));
}
/** The learner's own right hand holding an instrument: the surgeon's gloved hand, closed in a grip, as a still model.
 *  Origin where the fingers hold the instrument; the instrument lies along x, its working end towards +x. userData.f / .n: finger direction and palm side in the model's own frame. */
export function loadGloveHand(pose: GripPose = 'pen'): Promise<THREE.Object3D> {
  const have = gloveHands.get(pose); if (have) return have;
  const made = new Promise<THREE.Object3D>((ok, no) => {
    loader.load(`${import.meta.env.BASE_URL}models/suite/people/${TEAM[0].file}`, (g) => {
      const B: Record<string, THREE.Bone> = {}; let body: THREE.SkinnedMesh | null = null;
      g.scene.updateMatrixWorld(true);
      g.scene.traverse((o) => { if ((o as THREE.Bone).isBone) B[o.name] = o as THREE.Bone; const s = o as THREE.SkinnedMesh; if (s.isSkinnedMesh && !body && /body/i.test((s.material as THREE.Material).name)) body = s; });
      const sk = body as THREE.SkinnedMesh | null; if (!sk || !B.hand_r) { no(new Error('no hand')); return; }
      const w = (n: string) => B[n].getWorldPosition(new THREE.Vector3());
      const f = w('middle_01_r').sub(w('hand_r')).normalize(), l = w('pinky_01_r').sub(w('index_01_r')).normalize(), n = new THREE.Vector3().crossVectors(f, l).normalize(); l.crossVectors(n, f).normalize();
      const palm = new THREE.Vector3(), x = new THREE.Vector3();
      if (pose === 'pen') penGrip(B, g.scene, f, l, n, palm, x);
      else {
        palm.copy(grip(B, 'r', pose)!);
        const o = (k: string) => B[k].getWorldPosition(new THREE.Vector3()), goal = o('index_02_r').lerp(o('middle_02_r'), 0.3);   // the thumb closes against the index finger
        for (const [a, b, k0] of [['thumb_01_r', 'thumb_02_r', 0.55], ['thumb_02_r', 'thumb_03_r', 0.8]] as const) { aim(B[a], B[b], goal.clone().sub(o(a)), k0 * Math.min(1, pose)); g.scene.updateMatrixWorld(true); }
        x.copy(l).negate().multiplyScalar(0.75).addScaledVector(f, 0.66).normalize(); }
      g.scene.updateMatrixWorld(true); sk.skeleton.update();
      const y = n.clone().negate().addScaledVector(x, n.dot(x)).normalize(), z = new THREE.Vector3().crossVectors(x, y);
      const inv = new THREE.Matrix4().makeBasis(x, y, z).setPosition(palm).invert();
      // the hand's skin, and the finger nails (a separate part of the model: without them the fingertips are open)
      const parts: THREE.SkinnedMesh[] = [sk]; g.scene.traverse((o) => { const q = o as THREE.SkinnedMesh; if (q.isSkinnedMesh && q !== sk && /nail/i.test((q.material as THREE.Material).name + q.name)) parts.push(q); });
      const pos: number[] = [], uvs: number[] = [], idx: number[] = [];
      for (const q of parts) {
        const base = pos.length / 3, names = q.skeleton.bones.map((bn) => (/^(hand|thumb|index|middle|ring|pinky)_.*r$/.test(bn.name) ? 1 : 0));
        const P = q.geometry.getAttribute('position'), si = q.geometry.getAttribute('skinIndex'), sw = q.geometry.getAttribute('skinWeight'), uv = q.geometry.getAttribute('uv');
        const keep: boolean[] = [], v = new THREE.Vector3(); q.updateMatrixWorld(true); q.skeleton.update();
        for (let i = 0; i < P.count; i++) {
          let k = 0; for (let c = 0; c < 4; c++) k += sw.getComponent(i, c) * names[si.getComponent(i, c)]; keep.push(k > 0.25);
          v.fromBufferAttribute(P, i); q.applyBoneTransform(i, v); v.applyMatrix4(q.matrixWorld).applyMatrix4(inv); pos.push(v.x, v.y, v.z); uvs.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0);
        }
        const I = q.geometry.index!; for (let i = 0; i < I.count; i += 3) { const a = I.getX(i), b = I.getX(i + 1), c = I.getX(i + 2); if (keep[a] && keep[b] && keep[c]) idx.push(base + a, base + b, base + c); }
      }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); geo.setIndex(idx); geo.computeVertexNormals();
      const out = new THREE.Group(); out.name = 'learner-hand';
      const glove = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ color: '#e3cfa6', ...pbr('latex'), roughness: 1, clearcoat: 0.2, clearcoatRoughness: 0.5 })); glove.castShadow = true; glove.raycast = () => {}; out.add(glove);
      // the gown's sleeve behind the wrist
      const wr = w('hand_r').applyMatrix4(inv), el = w('lowerarm_r').applyMatrix4(inv), dir = el.clone().sub(wr).normalize();
      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.035, 0.64, 24, 16, true), new THREE.MeshStandardMaterial({ color: '#4f8fbd', ...pbr('cloth'), roughness: 1, side: THREE.DoubleSide }));
      const sp = sleeve.geometry.getAttribute('position'); for (let i = 0; i < sp.count; i++) { const y0 = sp.getY(i), a = Math.atan2(sp.getZ(i), sp.getX(i)), k = 1 + 0.05 * Math.sin(y0 * 90 + 2 * Math.sin(a)) * (y0 > -0.28 ? 1 : 0); sp.setX(i, sp.getX(i) * k); sp.setZ(i, sp.getZ(i) * k); } sleeve.geometry.computeVertexNormals();
      sleeve.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir); sleeve.position.copy(wr).addScaledVector(dir, 0.346); sleeve.raycast = () => {}; sleeve.castShadow = true; out.add(sleeve);
      // the glove's long cuff, pulled over the sleeve
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.0435, 0.0315, 0.056, 28, 3, true), new THREE.MeshPhysicalMaterial({ color: '#e3cfa6', ...pbr('latex'), roughness: 1, clearcoat: 0.2, clearcoatRoughness: 0.5, side: THREE.DoubleSide }));
      cuff.quaternion.copy(sleeve.quaternion); cuff.position.copy(wr).addScaledVector(dir, 0.015); cuff.raycast = () => {}; cuff.castShadow = true; out.add(cuff);
      const rot = new THREE.Matrix4().extractRotation(inv); out.userData = { f: f.clone().transformDirection(rot), n: n.clone().transformDirection(rot) };
      ok(out);
    }, undefined, no);
  });
  gloveHands.set(pose, made); return made;
}

export function Team() {
  const [rigs, setRigs] = useState<(Rig | null)[]>(TEAM.map(() => null));
  useEffect(() => {
    let alive = true, n0 = 0; const one = () => { if (alive && ++n0 >= TEAM.length) loaded.team = true; };
    TEAM.forEach((m, i) => {
      loader.load(`${import.meta.env.BASE_URL}models/suite/people/${m.file}`, (g) => {
        if (!alive) return;
        const rig = setup(g.scene, m);
        setRigs((r) => { const n = [...r]; n[i] = rig; return n; }); one();
      }, undefined, () => { one(); /* missing file: that person is simply not shown */ });
    });
    return () => { alive = false; loaded.team = false; };
  }, []);
  // the scrub nurse's top borrows its skinning from the anaesthetist's identical top
  const borrowed = useRef(false);
  useEffect(() => { if (!borrowed.current && rigs[1] && rigs[2]) { borrowed.current = true; borrowSkin(rigs[1].root, rigs[2].root); } }, [rigs]);
  useEffect(() => () => {
    for (const r of rigs) r?.root.traverse((o) => { const me = o as THREE.Mesh; if (me.isMesh) { me.geometry.dispose(); const ms = Array.isArray(me.material) ? me.material : [me.material]; for (const x of ms) { for (const v of Object.values(x)) if ((v as THREE.Texture)?.isTexture) (v as THREE.Texture).dispose(); x.dispose(); } } });
  }, [rigs]);
  return <group name="team">{TEAM.map((m, i) => rigs[i] && <Person key={m.role} m={m} rig={rigs[i]!} seed={i} />)}</group>;
}
