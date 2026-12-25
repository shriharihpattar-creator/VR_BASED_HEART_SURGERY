// Anatomy Examination Mode: the app's own Z-Anatomy heart (same files and decoder as the simulator) on a sterile
// examination tray, at real size (~12.5 cm long). It beats with the simulated patient: contraction comes from the
// physiology worker's ventricular/atrial contraction channels at the monitor's playback position, so a rhythm change
// on the monitor changes the heart. Interaction:
//   desktop  drag to lift and turn it (release puts it back on the tray); click (no drag) names the structure under
//            the pointer; Q/E and R/F turn it; N turns it to show the next structure;
//   XR       grip (or hand grab) to pick it up, both hands to scale it (0.5–3×); release returns it to the tray
//            (logged as dropped if released below table height); trigger ray on it names the structure.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { loadHeart } from '../../heart/HeartSim';
import type { HeartData } from '../../heart/types';
import { physio, useSuite } from '../app/store';
import { HEART_WORLD, PATIENT_Q } from './Patient';
import { handOf, pulse } from '../../vr/haptics';
import type { Hand } from '../types';
import { examHeart } from '../procedures/Instruments';
import { touchables } from '../../vr/gloves';

const OP_PLANE = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0.12);

const UNIT_M = 0.125;                   // heart_data unit_mm 0.008 → 1 unit = 125 mm
/** Life size, in its anatomical place in the patient's chest (REST is set once the mesh is loaded). */
export const HEART_K = 1;
const REST = HEART_WORLD.clone();
const LIFT = new THREE.Vector3(0, 0.22, 0.14);       // lifted out of the chest towards the learner for examination
const QUEST = typeof navigator !== 'undefined' && /OculusBrowser|Quest/i.test(navigator.userAgent);

/** Region colours (aAttr.x): 0–1 ventricles, 2–3 atria, 4–8 great vessels. */
const REGION_COLORS = ['#8a2a22', '#8a2a22', '#9b3a2f', '#9b3a2f', '#a8463c', '#7d3a4a', '#a8463c', '#7d3a4a', '#a8463c'];

export function heartMaterial(centers: THREE.Vector3[]) {
  const mat = new THREE.MeshPhysicalMaterial({ roughness: 0.38, clearcoat: 0.85, clearcoatRoughness: 0.16, sheen: 0.3, sheenColor: new THREE.Color('#ffb8a8') });
  const u = { uCv: { value: 0 }, uCa: { value: 0 }, uC: { value: centers }, uReg: { value: REGION_COLORS.map((c) => new THREE.Color(c)) }, uHi: { value: 0 } };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 aAttr; attribute float aAO; uniform float uCv, uCa; uniform vec3 uC[9]; varying float vReg; varying float vAO; varying float vFres;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        int r = int(aAttr.x + 0.5); vReg = aAttr.x; vAO = aAO;
        if (r < 9) { float k = r < 2 ? 0.07 * uCv : (r < 4 ? 0.05 * uCa : -0.015 * uCv); transformed -= (transformed - uC[r]) * k; }`)
      .replace('#include <fog_vertex>', `#include <fog_vertex>
        vFres = 1.0 - abs(dot(normalize(-mvPosition.xyz), normalize(transformedNormal)));`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec3 uReg[9]; uniform float uHi; varying float vReg; varying float vAO; varying float vFres;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        int rr = int(vReg + 0.5); vec3 rc = rr < 9 ? uReg[rr] : vec3(0.6, 0.25, 0.2);
        diffuseColor.rgb = rc * mix(0.5, 1.0, vAO);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += vec3(0.18, 0.55, 1.0) * uHi * pow(vFres, 2.0);`);
  };
  return { mat, u };
}

export function ExamHeart({ active, op = false }: { active: boolean; op?: boolean }) {
  const [data, setData] = useState<{ geo: THREE.BufferGeometry; D: HeartData; centers: THREE.Vector3[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const root = useRef<THREE.Group>(null);
  const { camera, controls, gl } = useThree() as unknown as { camera: THREE.Camera; controls: { enabled: boolean } | null; gl: THREE.WebGLRenderer };
  const highlight = useSuite((s) => s.highlight === 'heart' || s.highlight === 'tray');
  const log = useSuite((s) => s.log);
  const [label, setLabel] = useState<{ text: string; at: THREE.Vector3 } | null>(null);

  // load and build the geometry once (the low-detail index buffer on the Quest)
  useEffect(() => {
    let alive = true;
    loadHeart(import.meta.env.BASE_URL).then(async ({ D, buf }) => {
      const info = D.mesh.normal; const [pv, pn, pa, pf] = info.parts; const pao = info.parts[4];
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(buf, pv[0], info.nv * 3), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(buf, pn[0], info.nv * 3), 3, true));
      g.setAttribute('aAttr', new THREE.BufferAttribute(new Uint8Array(buf, pa[0], info.nv * 4), 4, false));
      g.setAttribute('aAO', new THREE.BufferAttribute(pao ? new Uint8Array(buf, pao[0], info.nv) : new Uint8Array(info.nv).fill(255), 1, true));
      let index: THREE.BufferAttribute = new THREE.BufferAttribute(info.idx32 ? new Uint32Array(buf, pf[0], info.nf * 3) : new Uint16Array(buf, pf[0], info.nf * 3), 1);
      if (QUEST && info.loNf) {
        try {
          const r = await fetch(`${import.meta.env.BASE_URL}models/heart_mesh.lo.bin`); let lo = await r.arrayBuffer();
          const h = new Uint8Array(lo, 0, 2); if (h[0] === 0x1f && h[1] === 0x8b) lo = await new Response(new Blob([lo]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
          index = new THREE.BufferAttribute(info.nv > 65535 ? new Uint32Array(lo, 0, info.loNf * 3) : new Uint16Array(lo, 0, info.loNf * 3), 1);
        } catch { /* keep the full mesh */ }
      }
      g.setIndex(index); g.computeBoundingSphere();
      // per-region centres (heart units) for the contraction
      const P = g.getAttribute('position'), A = g.getAttribute('aAttr');
      const sum = Array.from({ length: 9 }, () => new THREE.Vector3()), n = new Array(9).fill(0);
      for (let i = 0; i < P.count; i++) { const r = A.getX(i); if (r < 9) { sum[r].x += P.getX(i); sum[r].y += P.getY(i); sum[r].z += P.getZ(i); n[r]++; } }
      const centers = sum.map((v, i) => (n[i] ? v.multiplyScalar(1 / n[i]) : v));
      // place the mesh's centre on the heart's anatomical position in the body
      const c = g.boundingSphere!.center.clone().multiplyScalar(UNIT_M * HEART_K).applyQuaternion(PATIENT_Q);
      REST.copy(HEART_WORLD).sub(c);
      if (alive) { setData({ geo: g, D, centers }); examHeart.geo = g; examHeart.centers = centers; } else g.dispose();
    }).catch((e: unknown) => { if (alive) setError(String(e)); });
    return () => { alive = false; };
  }, []);

  const mat = useMemo(() => (data ? heartMaterial(data.centers) : null), [data]);
  // heart operation: a clipping plane opens the heart (front half removed) so the inside is visible
  const clip = useMemo(() => new THREE.Plane(), []);
  useEffect(() => {
    if (!mat) return;
    gl.localClippingEnabled = true;
    mat.mat.clippingPlanes = op ? [clip] : null; mat.mat.side = op ? THREE.DoubleSide : THREE.FrontSide; mat.mat.needsUpdate = true;
    examHeart.root = op ? root.current : null;
    if (root.current) { root.current.quaternion.copy(PATIENT_Q); target.current.copy(REST); }
  }, [op, mat, gl, clip]);
  const beatOn = useRef(false);
  const returning = useRef(false);
  const tmpV = useMemo(() => new THREE.Vector3(), []);
  useEffect(() => () => { mat?.mat.dispose(); data?.geo.dispose(); }, [mat, data]);

  // interaction state (refs: nothing here goes through React state per frame)
  const held = useRef<{ hand: Hand; since: number; start: THREE.Vector2; dragging: boolean; rot: number } | null>(null);
  const grabs = useRef(new Map<number, { pos: THREE.Vector3; quat: THREE.Quaternion; hand: Hand }>());
  const one = useRef<THREE.Matrix4 | null>(null);
  const two = useRef<{ d0: number; s0: number } | null>(null);
  const lastQ = useRef(new THREE.Quaternion());
  const target = useRef(REST.clone());
  const xrRot = useRef(0);

  const nearestPart = (worldPoint: THREE.Vector3): string | null => {
    if (!data || !root.current) return null;
    const local = root.current.worldToLocal(worldPoint.clone()).multiplyScalar(1 / UNIT_M);
    let best: string | null = null, bd = Infinity;
    for (const [name, p] of Object.entries(data.D.labels)) { const d = local.distanceTo(new THREE.Vector3(p[0], p[1], p[2])); if (d < bd) { bd = d; best = name; } }
    return best;
  };
  const inspect = (part: string, at: THREE.Vector3) => { log({ type: 'exam.inspect', payload: { part } }); setLabel({ text: part, at: at.clone() }); };

  const release = (hand: Hand) => {
    const h = held.current; if (!h) return;
    const g = root.current!;
    const dropped = g.position.y < 0.7;
    if (h.rot > 0.5) log({ type: 'exam.rotate', payload: { deg: Math.round(h.rot), hand } });
    log({ type: 'exam.release', payload: { hand, heldS: Math.round((physio.t - h.since) * 10) / 10, returnedToTray: true, dropped } });
    held.current = null; target.current.copy(REST); g.scale.setScalar(HEART_K); returning.current = true;
    if (controls) controls.enabled = true;
  };

  // desktop: drag = lift and turn, click = name the part
  // heart operation: pointing at a structure inside the opened heart identifies it (nearest named structure to the
  // pointer ray among those behind the cut, where the heart is open)
  const identifyAt = (e: ThreeEvent<PointerEvent>) => {
    const g = root.current; if (!data || !g || !examHeart.identify) return;
    g.updateMatrixWorld(); const inv = g.matrixWorld.clone().invert();
    const ray = e.ray.clone().applyMatrix4(inv);
    const cut = THREE.MathUtils.lerp(0.12, -0.0125, examHeart.open);
    let best: string | null = null, bd = 0.02;
    for (const [name, p] of Object.entries(data.D.labels)) {
      const v = new THREE.Vector3(p[0], p[1], p[2]).multiplyScalar(UNIT_M); if (v.z > cut) continue;
      const dd = ray.distanceToPoint(v); if (dd < bd) { bd = dd; best = name; }
    }
    if (!best) return;
    e.stopPropagation();
    examHeart.identify(best, e.pointerType === 'mouse' ? 'mouse' : (handOf(e) as Hand));
  };

  const onDown = (e: ThreeEvent<PointerEvent>) => {
    if (op && !active) { identifyAt(e); return; }
    if (!active) return;
    if (e.pointerType === 'grab') return xrDown(e);
    if (gl.xr.isPresenting) { e.stopPropagation(); const p = nearestPart(e.point); if (p) inspect(p, e.point); return; } // XR ray: name it
    e.stopPropagation();
    (e.target as unknown as Element).setPointerCapture?.(e.pointerId);
    held.current = { hand: 'mouse', since: physio.t, start: new THREE.Vector2(e.nativeEvent.clientX, e.nativeEvent.clientY), dragging: false, rot: 0 };
    if (controls) controls.enabled = false;
  };
  const onMove = (e: ThreeEvent<PointerEvent>) => {
    if (e.pointerType === 'grab') return xrMove(e);
    const h = held.current; if (!h || h.hand !== 'mouse') return;
    const mx = e.nativeEvent.movementX, my = e.nativeEvent.movementY;
    if (!h.dragging && Math.hypot(e.nativeEvent.clientX - h.start.x, e.nativeEvent.clientY - h.start.y) > 4) {
      h.dragging = true; returning.current = false; h.since = physio.t; target.current.copy(REST).add(LIFT); log({ type: 'exam.grab', payload: { hand: 'mouse' } });
    }
    if (!h.dragging || !root.current) return;
    const up = new THREE.Vector3(0, 1, 0), right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
    root.current.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(up, mx * 0.01)).premultiply(new THREE.Quaternion().setFromAxisAngle(right, my * 0.01));
    h.rot += (Math.abs(mx) + Math.abs(my)) * 0.01 * (180 / Math.PI);
  };
  const onUp = (e: ThreeEvent<PointerEvent>) => {
    if (e.pointerType === 'grab') return xrUp(e);
    const h = held.current; if (!h || h.hand !== 'mouse') return;
    if (!h.dragging) { held.current = null; if (controls) controls.enabled = true; const p = nearestPart(e.point); if (p) inspect(p, e.point); return; }
    release('mouse');
  };

  // XR grab (pmndrs pointer model: pointerType 'grab' = grip button or hand grab)
  const xrDown = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation(); (e.target as unknown as Element).setPointerCapture?.(e.pointerId);
    const pe = e as unknown as { pointerPosition: THREE.Vector3; pointerQuaternion: THREE.Quaternion };
    const hand = handOf(e) as Hand;
    grabs.current.set(e.pointerId, { pos: pe.pointerPosition.clone(), quat: pe.pointerQuaternion.clone(), hand }); returning.current = false;
    const g = root.current!; g.updateMatrixWorld();
    if (grabs.current.size === 1) {
      one.current = new THREE.Matrix4().compose(pe.pointerPosition, pe.pointerQuaternion, new THREE.Vector3(1, 1, 1)).invert().multiply(g.matrixWorld.clone()); two.current = null;
      held.current = { hand, since: physio.t, start: new THREE.Vector2(), dragging: true, rot: 0 }; lastQ.current.copy(g.quaternion); xrRot.current = 0;
      log({ type: 'exam.grab', payload: { hand } });
    } else { const [a, b] = [...grabs.current.values()]; two.current = { d0: a.pos.distanceTo(b.pos), s0: g.scale.x }; one.current = null; }
    pulse(hand === 'left' || hand === 'right' ? hand : 'both', 0.5, 35);
  };
  const xrMove = (e: ThreeEvent<PointerEvent>) => {
    const gr = grabs.current.get(e.pointerId); if (!gr || !root.current) return; e.stopPropagation();
    const pe = e as unknown as { pointerPosition: THREE.Vector3; pointerQuaternion: THREE.Quaternion };
    gr.pos.copy(pe.pointerPosition); gr.quat.copy(pe.pointerQuaternion);
    const g = root.current;
    if (grabs.current.size === 1 && one.current) { const m = new THREE.Matrix4().compose(gr.pos, gr.quat, new THREE.Vector3(1, 1, 1)).multiply(one.current); const s = new THREE.Vector3(); m.decompose(g.position, g.quaternion, s); target.current.copy(g.position); }
    else if (two.current) { const [a, b] = [...grabs.current.values()]; g.scale.setScalar(THREE.MathUtils.clamp(two.current.s0 * a.pos.distanceTo(b.pos) / Math.max(1e-3, two.current.d0), HEART_K * 0.5, HEART_K * 2)); }
    if (held.current) { held.current.rot += THREE.MathUtils.radToDeg(lastQ.current.angleTo(g.quaternion)); lastQ.current.copy(g.quaternion); }
  };
  const xrUp = (e: ThreeEvent<PointerEvent>) => {
    const gr = grabs.current.get(e.pointerId); if (!gr) return; e.stopPropagation();
    grabs.current.delete(e.pointerId);
    if (grabs.current.size === 0) { release(gr.hand); one.current = null; two.current = null; }
    else { const [rest] = [...grabs.current.values()]; const g = root.current!; g.updateMatrixWorld(); one.current = new THREE.Matrix4().compose(rest.pos, rest.quat, new THREE.Vector3(1, 1, 1)).invert().multiply(g.matrixWorld.clone()); two.current = null; }
  };

  // keyboard: Q/E and R/F turn it, N shows the next structure (keyboard-only path)
  const partIdx = useRef(0);
  useEffect(() => {
    if (!active) return;
    const onKey = (ev: KeyboardEvent) => {
      const t = ev.target as HTMLElement | null; if (t && /input|textarea|select/i.test(t.tagName)) return;
      const g = root.current; if (!g || !data) return;
      const k = ev.key.toLowerCase(); const step = Math.PI / 12;
      const axis = k === 'q' || k === 'e' ? new THREE.Vector3(0, 1, 0) : k === 'r' || k === 'f' ? new THREE.Vector3(1, 0, 0) : null;
      if (axis) { g.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(axis, k === 'q' || k === 'r' ? -step : step)); log({ type: 'exam.rotate', payload: { deg: 15, hand: 'keyboard' } }); return; }
      if (k === 'n') {
        const names = Object.keys(data.D.labels); const name = names[partIdx.current++ % names.length]; const p = data.D.labels[name];
        // turn the heart so this structure faces the learner
        const local = new THREE.Vector3(p[0], p[1], p[2]).normalize();
        const toCam = new THREE.Vector3().subVectors(camera.position, g.position).normalize();
        g.quaternion.setFromUnitVectors(local, toCam);
        g.updateMatrixWorld();
        inspect(name, new THREE.Vector3(p[0], p[1], p[2]).multiplyScalar(UNIT_M).applyMatrix4(g.matrixWorld));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }); // re-bound each render: reads the latest data/active

  useFrame((_, dt) => {
    const g = root.current; if (!g || !mat) return;
    const cur = physio.cursor;
    mat.u.uCv.value = physio.batches ? physio.sample('cv', cur) : 0;
    mat.u.uCa.value = physio.batches ? physio.sample('ca', cur) : 0;
    mat.u.uHi.value = highlight && active && !held.current ? 0.6 + 0.4 * Math.sin(performance.now() / 160) : 0;
    const bob = 0;   // in the chest: no floating
    if (grabs.current.size === 0) g.position.lerp(tmpV.copy(target.current).setY(target.current.y + bob), 1 - Math.exp(-dt * 10)); // ease back into the chest / lifted pose
    // after release it turns back to its anatomical orientation in the chest
    if (returning.current && grabs.current.size === 0 && !held.current) { g.quaternion.slerp(PATIENT_Q, 1 - Math.exp(-dt * 6)); if (g.quaternion.angleTo(PATIENT_Q) < 0.01) returning.current = false; }
    // the hands can touch the heart (a haptic tap on contact)
    const tc = touchables.find((x) => x.name === 'heart') ?? (touchables.push({ name: 'heart', pos: new THREE.Vector3(), r: 0.075 }), touchables[touchables.length - 1]);
    g.getWorldPosition(tc.pos);
    if (op) { g.updateMatrixWorld(); const c = THREE.MathUtils.lerp(0.12, -0.0125, examHeart.open); clip.copy(OP_PLANE).set(OP_PLANE.normal, c).applyMatrix4(g.matrixWorld); }
    // feel the heartbeat in the hand that holds the heart (controller vibration on each simulated beat)
    const hh = held.current?.hand; const cvNow = mat.u.uCv.value;
    if (grabs.current.size > 0 && (hh === 'left' || hh === 'right') && cvNow > 0.5 && !beatOn.current) pulse(hh, 0.35, 60);
    beatOn.current = cvNow > 0.5;
  });

  if (error) return null;
  return (
    <group>
      <group ref={root} position={REST.toArray()} quaternion={PATIENT_Q} scale={HEART_K}>
        {data && mat && (
          <mesh name="exam-heart" geometry={data.geo} material={mat.mat} scale={UNIT_M}
            onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} />
        )}
      </group>
      {label && <PartLabel text={label.text} at={label.at} onDone={() => setLabel(null)} />}
    </group>
  );
}

/** A small floating name tag near the identified structure (fades after 3 s). */
function PartLabel({ text, at, onDone }: { text: string; at: THREE.Vector3; onDone: () => void }) {
  const tex = useMemo(() => {
    const c = document.createElement('canvas'); c.width = 512; c.height = 96; const g = c.getContext('2d')!;
    g.fillStyle = 'rgba(17,17,17,0.86)'; g.beginPath(); g.roundRect(0, 0, 512, 96, 48); g.fill();
    g.fillStyle = '#fff'; g.font = '600 44px Inter Variable, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 256, 50);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }, [text]);
  useEffect(() => { const id = setTimeout(onDone, 3000); return () => { clearTimeout(id); tex.dispose(); }; }, [tex, onDone]);
  return <sprite position={[at.x, at.y + 0.12, at.z]} scale={[0.16, 0.03, 1]}><spriteMaterial map={tex} depthTest={false} transparent /></sprite>;
}

