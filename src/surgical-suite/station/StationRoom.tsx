// The room around the heart workstation during an operation: the instrument in the learner's gloved hand, the scrub
// nurse's hand-over, a marker that shows where to work, the heart-lung machine and its blood lines, and what the
// operation needs from the lamp. Everything follows the running procedure (session.run); nothing here decides it.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useApp, type ProcSnap } from '../../app/store';
import { world } from '../../app/world';
import { session } from '../../procedures/session';
import { OPEN_SURGERY, TOOLS, lower, type ToolId } from '../../procedures/defs';
import { BENCH_CANNULA } from '../../procedures/ProcScene';
import { at as routeAt } from '../../procedures/geometry';
import { makeToolModel } from '../../procedures/toolModels';
import { useFirstPerson, handPos } from '../../vr/gloves';
import { pulse } from '../../vr/haptics';
import { teamCue } from '../characters/teamCue';
import { copyHand, loadGloveHand } from '../characters/Team';
import { nav, standAt } from '../environment/Navigation';
import { xrStore } from '../../vr/xrStore';
import { STATION } from './station';
import { useDemo } from './demo';
import { DRAPE_GRID, DRAPE_H } from '../environment/drapeHeight';

const V3 = THREE.Vector3;
const FONT = 'Inter Variable, system-ui, sans-serif';

/** Where the current step wants the learner's instrument (world), if it is a place in the scene. */
function stepPoint(p: ProcSnap | null, out: THREE.Vector3): string | null {
  const sim = world.sim, run = session.run; if (!p || !run || !sim || p.done) return null;
  const aim = useDemo.getState().aim, id = aim ?? p.target ?? p.guidePts[0] ?? null;
  const t = id ? run.geo.targets[id] : null;
  if (t) { out.set(...t.p); sim.heart.localToWorld(out); return id; }
  const c = run.ctx(run.step), r = c && run.geo.routes[c.route];
  if (c && r && r.marks[c.mark] != null) { out.set(...routeAt(r, r.marks[c.mark]).p); sim.heart.localToWorld(out); return 'mark'; }
  return null;
}
/** The words on the marker: what to do at this place. */
function markerText(p: ProcSnap): string {
  if (p.kind === 'points') {
    const n = `${p.ptsLeft} left`;
    return p.act === 'cut' ? `Cut here (${n})` : p.act === 'remove' ? `Cut this out (${n})` : `Stitch here (${n})`;
  }
  if (p.kind === 'target') return p.tool === 'retractor' ? 'Hold open here' : p.tool ? `Place the ${lower(TOOLS[p.tool].name)} here` : 'Touch here';
  if ((p.kind === 'hold' || p.kind === 'press') && p.label && !p.moving) return p.label;
  if (p.kind === 'reach') return 'Push to here';
  if (p.offMm != null && p.tol != null && Math.abs(p.offMm) <= p.tol) return 'In position';
  return 'Bring the tip here';
}

/** The marker: a ring on the spot, a bouncing arrow and a label, always facing the viewer and never hidden. */
function StepMarker() {
  const g = useRef<THREE.Group>(null), arrow = useRef<THREE.Mesh>(null), ring = useRef<THREE.Mesh>(null);
  const { tex, ctx } = useMemo(() => { const c = document.createElement('canvas'); c.width = 640; c.height = 96; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return { tex: t, ctx: c.getContext('2d')! }; }, []);
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ color: '#30d158', transparent: true, opacity: 0.95, depthTest: false, depthWrite: false, toneMapped: false }), []);
  const text = useRef(''); const pos = useMemo(() => new V3(), []);
  useEffect(() => () => { tex.dispose(); mat.dispose(); }, [tex, mat]);
  useFrame(({ camera, clock }) => {
    const G = g.current; if (!G) return;
    const s = useApp.getState(), p = s.proc; const id = p?.showGuide && !s.inside ? stepPoint(p, pos) : null;
    G.visible = !!id; if (!p || !id) return;
    G.position.copy(pos); camera.getWorldQuaternion(G.quaternion);
    const eye = camera.getWorldPosition(new V3()); G.scale.setScalar(THREE.MathUtils.clamp(eye.distanceTo(pos), 0.15, 1.2));
    const t = clock.elapsedTime, k = 0.5 + 0.5 * Math.sin(t * 4);
    ring.current?.scale.setScalar(1 + 0.18 * k); if (arrow.current) arrow.current.position.y = 0.05 + 0.012 * k;
    const w = markerText(p);
    if (w !== text.current) {
      text.current = w; ctx.clearRect(0, 0, 640, 96); ctx.font = `600 40px ${FONT}`; const tw = Math.min(600, ctx.measureText(w).width + 56);
      ctx.fillStyle = 'rgba(17,17,17,0.88)'; ctx.beginPath(); ctx.roundRect(320 - tw / 2, 10, tw, 76, 38); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(w, 320, 50); tex.needsUpdate = true;
    }
  });
  const noRay = () => {};
  return (
    <group ref={g} visible={false} name="step-marker">
      <mesh ref={ring} material={mat} renderOrder={1005} raycast={noRay}><ringGeometry args={[0.016, 0.0195, 48]} /></mesh>
      <mesh ref={arrow} material={mat} position={[0, 0.05, 0]} rotation-z={Math.PI} renderOrder={1006} raycast={noRay}><circleGeometry args={[0.013, 3, Math.PI / 2]} /></mesh>
      <mesh position={[0, 0.096, 0]} renderOrder={1007} raycast={noRay}><planeGeometry args={[0.3, 0.045]} /><meshBasicMaterial map={tex} transparent depthTest={false} depthWrite={false} toneMapped={false} /></mesh>
    </group>
  );
}

/** Where an instrument is held and where it works, along its own x axis. */
function toolSpan(m: THREE.Object3D) { const b = new THREE.Box3().setFromObject(m); return { tip: b.max.x, grip: Math.min(b.max.x - 0.03, b.min.x + 0.03), c: b.getCenter(new V3()) }; }
function useTool(id: ToolId | null, still = false) {
  return useMemo(() => { if (!id) return null; const m = makeToolModel(id); m.group.updateMatrixWorld(true); m.group.traverse((o) => { o.castShadow = true; if (still) o.raycast = () => {}; }); return { ...m, ...toolSpan(m.group) }; }, [id, still]);
}

/** Heart instruments are long (about 20 cm); the tray models are shorter. */
const LONG = 1.35;
/** The instrument in the learner's gloved hand: it follows the pointer over the heart, goes to the marked place when the
 *  pointer is near it, and works (cuts, grips) when an action is accepted. In VR it is in the right controller's hand:
 *  touching the marked place with its tip does the action. */
function HeldTool() {
  const { camera, pointer, gl, scene } = useThree();
  const touch = useRef(0);
  useEffect(() => () => { useFirstPerson.getState().set({ holding: false }); }, []);
  const id = useApp((s) => (s.proc && !s.proc.done && !s.inside ? s.proc.held : null));
  const tool = useTool(id, true);
  const [hand, setHand] = useState<THREE.Object3D | null>(null);
  useEffect(() => { let on = true; loadGloveHand().then((h) => { if (on) setHand(copyHand(h)); }).catch(() => { /* the instrument is shown without the hand */ }); return () => { on = false; }; }, []);
  const g = useRef<THREE.Group>(null), tip = useMemo(() => new V3(), []), act = useRef(-9), fresh = useRef(true);
  const T = useMemo(() => ({ ray: new THREE.Raycaster(), a: new V3(), b: new V3(), m: new THREE.Matrix4(), ndc: new V3() }), []);
  const lastId = useRef<ToolId | null>(null);
  useEffect(() => useApp.subscribe((a, b) => { if (a.proc && b.proc && (a.proc.i > b.proc.i || a.proc.ptsLeft < b.proc.ptsLeft)) act.current = performance.now() / 1000; }), []);
  useFrame(({ clock }, dt) => {
    const G = g.current; if (!G) return;
    const xr = gl.xr.isPresenting, wrist = xr ? scene.getObjectByName('hand-right') : null;
    const holding = xr && !!tool && !!wrist; if (useFirstPerson.getState().holding !== holding) useFirstPerson.getState().set({ holding });
    G.visible = !!tool && (!xr || !!wrist); if (!tool || !G.visible) return;
    const p = useApp.getState().proc, demo = useDemo.getState();
    if (xr && wrist) {
      const q = wrist.getWorldQuaternion(new THREE.Quaternion()), at = wrist.getWorldPosition(new V3());
      const x = new V3(-0.1, 0.12, -1).normalize().applyQuaternion(q), up = new V3(0, 1, 0).applyQuaternion(q), y = up.addScaledVector(x, -up.dot(x)).normalize();
      G.quaternion.setFromRotationMatrix(T.m.makeBasis(x, y, new V3().crossVectors(x, y))); G.position.copy(at).addScaledVector(x, (tool.tip - tool.grip) * LONG);
      const u = performance.now() / 1000 - act.current; tool.animate(u < 0.7 ? clock.elapsedTime * 4 : 0.6);
      // the tip on the marked place for a moment does the action
      const goal = new V3(), id2 = stepPoint(p, goal);
      if (id2 && id2 !== 'mark' && p && p.held === p.tool && !demo.on && G.position.distanceTo(goal) < 0.024) {
        touch.current += dt; if (touch.current > 0.12) { touch.current = -0.35; pulse('right', 0.7, 50); useApp.getState().clickTarget(id2); }
      } else touch.current = Math.min(0, touch.current + dt);
      return;
    }
    const eye = camera.getWorldPosition(T.a.set(0, 0, 0)).clone();
    const goal = new V3(); const id2 = stepPoint(p, goal);
    let snap = false;
    if (id2 && id2 !== 'mark') { T.ndc.copy(goal).project(camera); snap = !!demo.aim || Math.hypot(T.ndc.x - pointer.x, (T.ndc.y - pointer.y) * 0.6) < 0.07; }
    if (!snap) {
      // the pointer's place on the heart: a sphere about its size, or a plane through it beside the heart
      T.ray.setFromCamera(pointer, camera);
      const s = new THREE.Sphere(STATION.p, STATION.s * 0.26), hit = T.ray.ray.intersectSphere(s, new V3());
      if (hit) goal.copy(hit); else { const pl = new THREE.Plane().setFromNormalAndCoplanarPoint(eye.clone().sub(STATION.p).normalize(), STATION.p); if (!T.ray.ray.intersectPlane(pl, goal)) goal.copy(STATION.p); }
    }
    // the instrument comes from the lower right, as from the learner's right hand
    const right = new V3(1, 0, 0).transformDirection(camera.matrixWorld), up = new V3(0, 1, 0).transformDirection(camera.matrixWorld), fwd = new V3(0, 0, -1).transformDirection(camera.matrixWorld);
    const u = performance.now() / 1000 - act.current, work = u < 0.7 ? Math.sin((u / 0.7) * Math.PI) : 0;
    goal.addScaledVector(fwd, -0.006 + 0.01 * work);
    if (lastId.current !== id) { lastId.current = id; fresh.current = true; }
    if (fresh.current) { tip.copy(goal).addScaledVector(right, 0.16).addScaledVector(up, -0.1); fresh.current = false; }
    tip.lerp(goal, 1 - Math.exp(-dt * (demo.on ? 4.5 : 14)));
    const x = fwd.clone().multiplyScalar(0.42).addScaledVector(right, -0.74).addScaledVector(up, 0.52).normalize();   // towards the tip
    const y = up.clone().addScaledVector(x, -up.dot(x)).normalize(), z = new V3().crossVectors(x, y);
    T.m.makeBasis(x, y, z); G.quaternion.setFromRotationMatrix(T.m);
    G.position.copy(tip);
    tool.animate(work > 0.02 ? clock.elapsedTime * 4 : 0.6);
  });
  return (
    <group ref={g} visible={false} name="held-tool">
      {tool && <group position={[-tool.tip * LONG, 0, 0]} scale={LONG}><primitive object={tool.group} />{hand && <primitive object={hand} position={[tool.grip, 0, 0]} scale={0.88 / LONG} />}</group>}
    </group>
  );
}

/** The instrument in the scrub nurse's hand: click it (or point and pull the trigger) to take it. */
function NurseTool() {
  const want = useApp((s) => (s.proc && !s.proc.done && s.proc.tool && s.proc.held !== s.proc.tool && s.proc.showGuide && !s.inside ? s.proc.tool : null));
  const tool = useTool(want); const g = useRef<THREE.Group>(null);
  useEffect(() => { teamCue.stationTool = want; return () => { teamCue.stationTool = null; }; }, [want]);
  useFrame(({ camera, gl }) => {
    const e = camera.getWorldPosition(new V3()), f = new V3(0, 0, -1).transformDirection(camera.matrixWorld).setY(0).normalize(), r = new V3(-f.z, 0, f.x);
    teamCue.handover.copy(e).addScaledVector(f, 0.46).addScaledVector(r, 0.19); teamCue.handover.y = Math.max(1.16, e.y - 0.13);
    const G = g.current; if (!G || !tool) return;
    G.visible = teamCue.nurseHolding; if (!G.visible) return;
    // handle first: the working end stays with the nurse
    const x = teamCue.nurseHand.clone().sub(e).setY(0).normalize(), y = new V3(0, 1, 0), z = new V3().crossVectors(x, y);
    G.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)); G.position.copy(teamCue.nurseHand).addScaledVector(x, -(tool.tip + tool.grip) / 2 - 0.03); G.position.y += 0.012;
    // VR: a hand brought to the instrument takes it
    if (gl.xr.isPresenting && want) for (const h of ['right', 'left'] as const) { const q = handPos[h]; if (q && q.distanceTo(teamCue.nurseHand) < 0.13) { pulse(h, 0.6, 40); useApp.getState().pickTool(want); break; } }
  });
  const take = (e: { stopPropagation: () => void }) => { e.stopPropagation(); if (want) useApp.getState().pickTool(want); };
  return (
    <group ref={g} visible={false} name="nurse-tool" onClick={take} onPointerOver={() => { document.body.style.cursor = 'pointer'; }} onPointerOut={() => { document.body.style.cursor = ''; }}>
      {tool && <><primitive object={tool.group} /><mesh position={[tool.c.x, 0, 0]}><boxGeometry args={[0.2, 0.09, 0.09]} /><meshBasicMaterial transparent opacity={0} depthWrite={false} /></mesh></>}
    </group>
  );
}

/** The heart-lung machine at work (theatre.js heartLungMachine: x 2.05, z 0.75): turning roller pumps, its screen and
 *  the two blood lines to the heart, while an open-heart operation is on bypass. The flow shown is the engine's bypass flow (4.8 L/min). */
/** A point lying on the drape over the patient's legs (the drape's height map; the table is centred on z -0.92). */
const onDrape = (x: number, z: number) => {
  const G = DRAPE_GRID; let y = 0.98;
  // the highest cloth close by, so the line rests on the folds instead of cutting through them
  for (const dx of [-0.05, 0, 0.05]) for (const dz of [-0.03, 0, 0.03]) { const i = Math.round((x + dx - G.x0) / G.d), j = Math.round((z + dz + 0.92 - G.z0) / G.d); if (i >= 0 && j >= 0 && i < G.nx && j < G.nz) y = Math.max(y, DRAPE_H[i * G.nz + j]); }
  return new V3(x, y + 0.02, z);
};
const HLM = { x: 2.05, z: 0.75 };
function HeartLungMachine() {
  const g = useRef<THREE.Group>(null), rot = useRef<(THREE.Group | null)[]>([]), lines = useRef<THREE.Group>(null);
  const { tex, ctx } = useMemo(() => { const c = document.createElement('canvas'); c.width = 384; c.height = 256; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return { tex: t, ctx: c.getContext('2d')! }; }, []);
  const mats = useMemo(() => ['#b3121f', '#4d1024'].map((color) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.18, clearcoat: 1, metalness: 0 })), []);
  const last = useRef({ on: null as boolean | null, key: '', t: 0 });
  useEffect(() => () => { tex.dispose(); mats.forEach((m) => m.dispose()); lines.current?.children.forEach((c) => (c as THREE.Mesh).geometry.dispose()); }, [tex, mats]);
  useFrame(({ clock }, dt) => {
    const run = session.run, on = !!run?.d.open.bypass, sim = world.sim, L = last.current;
    if (g.current) g.current.visible = true;
    if (on) rot.current.forEach((r, i) => { if (r) r.rotation.y += dt * (i < 2 ? 5.5 : 2.2); });
    if (L.on !== on) {
      L.on = on; ctx.fillStyle = '#071014'; ctx.fillRect(0, 0, 384, 256); ctx.textAlign = 'left';
      ctx.fillStyle = on ? '#39e75f' : '#7d8791'; ctx.font = `600 30px ${FONT}`; ctx.fillText(on ? 'ON BYPASS' : 'STANDBY', 24, 50);
      ctx.fillStyle = '#e8eaed'; ctx.font = `600 78px ${FONT}`; ctx.fillText(on ? '4.8' : '0.0', 24, 150); ctx.font = `500 26px ${FONT}`; ctx.fillText('L/min', 160, 150);
      ctx.fillStyle = '#ffb020'; ctx.font = `600 20px ${FONT}`; ctx.fillText('SIMULATED', 24, 220); tex.needsUpdate = true;
    }
    const LG = lines.current; if (!LG) return;
    LG.visible = on; if (!on || !sim || !run || clock.elapsedTime - L.t < 0.5) return; L.t = clock.elapsedTime;
    // a point along the cannula (the same curve as ProcScene draws)
    const mm = run.geo.mm, end = (c: { p: number[]; n: number[] }, f = BENCH_CANNULA) => sim.heart.localToWorld(new V3(c.p[0] + c.n[0] * 90 * mm * f, c.p[1] + c.n[1] * 90 * mm * f + 60 * mm * f * f, c.p[2] + c.n[2] * 90 * mm * f));
    const ends = [end(run.geo.cannula.ao), end(run.geo.cannula.ra)], key = ends.map((e) => e.toArray().map((v) => v.toFixed(2)).join()).join('|');
    if (key === L.key) return; L.key = key;
    const R = 3.2 * mm * sim.heart.getWorldScale(new V3()).x;
    ends.forEach((e, i) => {
      const c = i ? run.geo.cannula.ra : run.geo.cannula.ao, d = e.clone().sub(end(c, 0)).normalize(), out = new V3(d.x, 0, d.z); if (out.length() < 0.15) out.set(-0.8, 0, 0.5); out.normalize();
      const side = STATION.p.clone().addScaledVector(out, 0.17 + i * 0.03).setY(STATION.p.y - 0.03);
      const o = i * 0.05, hang = new THREE.CatmullRomCurve3([e, e.clone().addScaledVector(d, 0.03), side, onDrape(side.x + 0.04, Math.max(-0.64, side.z + 0.05)), onDrape(0.46, -0.56 + o * 0.5), onDrape(0.75, -0.6 + o * 0.5), new V3(1.12, 0.8, -0.5 + o), new V3(1.35, 0.25, -0.1 + o), new V3(1.58, 0.3, 0.3 + o), new V3(1.72 + o, 0.98, HLM.z - 0.2)], false, 'catmullrom', 0.4);
      const me = LG.children[i] as THREE.Mesh; me.geometry.dispose(); me.geometry = new THREE.TubeGeometry(hang, 90, R, 12);
    });
  });
  const noRay = () => {};
  return (
    <group ref={g} name="heart-lung-live">
      {[0, 1, 2, 3, 4].map((i) => (
        <group key={i} ref={(r) => { rot.current[i] = r; }} position={[HLM.x - 0.44 + i * 0.22, 0.985, HLM.z]}>
          <mesh><boxGeometry args={[0.15, 0.014, 0.026]} /><meshStandardMaterial color="#d6dade" metalness={0.8} roughness={0.3} /></mesh>
          {[-1, 1].map((s) => <mesh key={s} position={[s * 0.066, 0, 0]}><cylinderGeometry args={[0.014, 0.014, 0.022, 16]} /><meshStandardMaterial color="#2f6fb5" roughness={0.5} /></mesh>)}
        </group>
      ))}
      <mesh position={[HLM.x + 0.25, 1.352, HLM.z + 0.03]} rotation={[0.15, Math.PI, 0]}><planeGeometry args={[0.38, 0.255]} /><meshBasicMaterial map={tex} toneMapped={false} /></mesh>
      <group ref={lines} visible={false} name="bypass-lines">{mats.map((m, i) => <mesh key={i} material={m} raycast={noRay} castShadow frustumCulled={false}><bufferGeometry /></mesh>)}</group>
    </group>
  );
}

/** Tells the team what is happening at the workstation (they come over and work there). */
function TeamAtStation() {
  useEffect(() => { teamCue.station = STATION.p.clone(); return () => { teamCue.station = null; teamCue.stationHelp = 0; }; }, []);
  useFrame(() => {
    const p = useApp.getState().proc, run = session.run;
    // the surgeon's hands steady the heart while it is being worked on, and rest beside it otherwise
    teamCue.stationHelp = p && !p.done && run && OPEN_SURGERY.has(run.id) && !useApp.getState().inside ? 1 : p ? 0.5 : 0;
  });
  return null;
}

/** In VR: the learner is put at the heart, facing it (again when VR starts here), and the right stick pushes and pulls
 *  the catheter (forward and back; left and right still turn the learner). */
function StationXR() {
  const vr = useApp((s) => s.xr);
  useEffect(() => {
    if (!vr) return; let n = 0;
    const id = window.setInterval(() => { if (nav.xrOrigin?.userData.presenting && ++n >= 3) { standAt(0.52, -0.33, STATION.p); window.clearInterval(id); } }, 150);
    return () => window.clearInterval(id);
  }, [vr]);
  useEffect(() => () => { session.input.stick = 0; if (nav.xrOrigin?.userData.presenting) standAt(-0.5, 0.05, new V3(-0.6, 1.1, -0.92)); }, []);
  useFrame(() => {
    if (!vr) return; let y = 0;
    for (const i of xrStore.getState().inputSourceStates) if (i.type === 'controller' && i.inputSource.handedness === 'right') y = i.inputSource.gamepad?.axes[3] ?? 0;
    session.input.stick = Math.abs(y) > 0.2 ? -y : 0;
  });
  return null;
}

export function StationRoom() {
  return <><TeamAtStation /><StationXR /><StepMarker /><NurseTool /><HeldTool /><HeartLungMachine /></>;
}
