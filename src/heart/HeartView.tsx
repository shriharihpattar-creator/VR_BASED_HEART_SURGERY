import { HEART_CAM, HEART_TGT } from '../app/Director';
import { useEffect, useMemo, useRef, useState } from 'react';
import { listAttempts, saveAttempt, toCSV } from '../app/attempts';
import { replay } from '../replay/replay';
import { frameStats } from '../vr/frameStats';
import { loaded } from '../ui/curtain';
import { scriptedReference } from '../replay/reference';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { HeartSim, loadHeart, type SimInputs } from './HeartSim';
import { engine } from '../engine/engine';
import { heartAudio } from '../engine/audio';
import { effective } from '../engine/physiology';
import { useApp, getHeartState } from '../app/store';
import { bus } from '../app/bus';
import { fadeThen } from '../ui/fade';
import { world } from '../app/world';
import { handlePick } from '../body/BodyView';
import { heartGrabHandlers, vrOrigin } from '../vr/VRRig';
import { xrStore } from '../vr/xrStore';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import type { ThreeEvent } from '@react-three/fiber';
import { buildGeometry } from '../procedures/geometry';
import { session } from '../procedures/session';
import { ProcScene } from '../procedures/ProcScene';
import { Imager, imaging } from '../procedures/Imaging';
import { insideFog, INSIDE_FOG_COLOR } from './HeartSim';
import { vrLog as vrLogT } from '../vr/ui3d';
import { PROCEDURES, TOOLS } from '../procedures/defs';

/** Closest the orbit camera may come to its target in heart view (close enough to reach the wall and go inside). */
export const HEART_MIN_DIST = 0.06;
const V = (a: number[]) => new THREE.Vector3(a[0], a[1], a[2]);

/** A target zone along the pointer ray (targets win over the heart wall in front of them). */
function targetHit(e: ThreeEvent<MouseEvent | PointerEvent>): string | null {
  const shown = (o: THREE.Object3D) => { for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return false; return true; };
  const direct = ProcScene.targetOf(e.object); if (direct && shown(e.object)) return direct;
  for (const h of e.intersections ?? []) {
    const id = ProcScene.targetOf(h.object); if (!id) continue;
    let shown = true; for (let p: THREE.Object3D | null = h.object; p; p = p.parent) if (!p.visible) { shown = false; break; }
    if (shown) return id;
  }
  return null;
}

const TOUR_SECONDS = 9;
const BODY_VIEW = { xray: false, slice: false, elec: false, flow: false, labels: false };

/** Loads the heart, steps the engine every frame and connects UI commands to the 3D scene. */
/** The heart's base direction (apex to base) and its front, in heart coordinates. */
const V3base = (sim: HeartSim) => new THREE.Vector3(...(sim.D.axis.d as [number, number, number])).normalize().negate();
const V3ant = (sim: HeartSim) => new THREE.Vector3(...(sim.D.valves.pulmonary.c as [number, number, number])).sub(new THREE.Vector3(...(sim.D.atria.LA as [number, number, number]))).normalize();

export function HeartView() {
  const xrOn = useApp((s) => s.xr);
  const [sim, setSim] = useState<HeartSim | null>(null);
  const { camera, gl, scene } = useThree();
  const controls = useThree((s) => s.controls) as unknown as OrbitControlsImpl | null;
  const saved = useRef<{ p: THREE.Vector3; q: THREE.Quaternion; s: number; cam: THREE.Vector3; tgt: THREE.Vector3 } | null>(null);
  const stentProgress = useRef(0);
  const tourT = useRef(0);
  const procRef = useRef<ProcScene | null>(null);
  const imagerRef = useRef<Imager | null>(null);
  const syncAcc = useRef(0);
  const downOn = useRef(new Map<number, { id: string; x: number; y: number }>());
  /** A turn of the heart in progress (echo views), eased over half a second. */
  const poseTo = useRef<THREE.Quaternion | null>(null);
  /** Arrival in or departure from a chamber: the view settles from a wider angle (desktop, not with reduced motion). */
  const settle = useRef<{ from: number; t: number } | null>(null);
  const reduceMotion = useMemo(() => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches, []);
  const scaleTo = useRef<number | null>(null);
  const xrCam = () => (gl.xr.isPresenting ? gl.xr.getCamera() : camera);

  const attempt = useApp((s) => s.heartLoad.attempt);
  useEffect(() => {
    let alive = true; let idle = 0;
    performance.mark('cv:heart-fetch-start');
    const prog = (p: number | null) => { const h = useApp.getState().heartLoad; if (h.state === 'loading' && (p == null || h.progress == null || p - h.progress > 0.02 || p === 1)) useApp.setState({ heartLoad: { ...h, progress: p } }); };
    loadHeart(import.meta.env.BASE_URL, prog)
      .then(({ D, buf }) => {
        if (!alive) return;
        performance.mark('cv:heart-fetched');
        const s = new HeartSim(D, buf); s.limitPicking(); world.sim = s;
        performance.mark('cv:heart-built');
        // the procedures (routes, instruments, X-ray/ICE imaging) are not needed for the first picture of the heart:
        // build them when the page is idle, or at once if a procedure starts first
        const buildProcedures = () => {
          if (session.geo || !alive) return;
          const info = D.mesh.normal; const [pv, pn, pa] = info.parts;
          session.geo = buildGeometry(D, { pos: new Float32Array(buf, pv[0], info.nv * 3), nrm: new Int8Array(buf, pn[0], info.nv * 3), attr: new Uint8Array(buf, pa[0], info.nv * 4) });
          procRef.current = new ProcScene(s, session.geo); imagerRef.current = new Imager();
          performance.mark('cv:procedures-ready');
        };
        session.ensureProcedures = buildProcedures;
        const ric = (window as unknown as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
        idle = ric ? ric(buildProcedures, { timeout: 2500 }) : window.setTimeout(buildProcedures, 1200);
        useApp.setState({ heartLoad: { ...useApp.getState().heartLoad, state: 'ready', progress: 1 } });
        setSim(s);
      })
      .catch((e) => { if (alive) useApp.setState({ heartLoad: { ...useApp.getState().heartLoad, state: 'error', error: String(e) } }); });
    return () => { alive = false; const cic = (window as unknown as { cancelIdleCallback?: (h: number) => void }).cancelIdleCallback; if (cic) cic(idle); else window.clearTimeout(idle); };
  }, [attempt]);

  useEffect(() => { gl.localClippingEnabled = true; }, [gl]);

  // Add the world-space helpers (slice cap) beside the heart.
  useEffect(() => { if (sim) loaded.heart = true; return () => { loaded.heart = false; }; }, [sim]);
  useEffect(() => {
    if (!sim) return;
    scene.add(sim.world);
    (window as unknown as { __RC?: unknown }).__RC = THREE.Raycaster;
    (window as unknown as { __sim?: unknown }).__sim = { sim, engine, useApp, bus, world, xr: xrStore, vrOrigin, scene, session, get proc() { session.ensureProcedures(); return procRef.current; }, gl, attempts: { listAttempts, saveAttempt, toCSV }, replay: { replay, scriptedReference }, imaging, frameStats,
      defs: { tools: Object.fromEntries(Object.entries(TOOLS).map(([k, v]) => [k, v.name])), procNames: Object.fromEntries(Object.entries(PROCEDURES).map(([k, v]) => [k, v.name])) },
      project: (x: number, y: number, z: number) => { const v = new THREE.Vector3(x, y, z).project(camera); const r = gl.domElement.getBoundingClientRect(); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]; } };
    // compile every view's shaders while the page is idle, so switching views later never stalls
    const t = window.setTimeout(() => {
      const body = world.body?.root; const bw = body?.visible ?? false; if (body) body.visible = true;
      void sim.prewarm(gl, scene, camera, body ? [body] : []).finally(() => { if (body && world.body?.root === body) body.visible = bw; });
      if (body) body.visible = bw;
    }, 1500);
    return () => { window.clearTimeout(t); scene.remove(sim.world); };
  }, [sim, scene, camera, gl]);

  // UI commands
  useEffect(() => {
    if (!sim) return;
    const w = (window as unknown as { __sim?: Record<string, unknown> }).__sim; if (w) { w.controls = controls; w.camera = camera; }
    const headPose = () => {
      const p = new THREE.Vector3(), d = new THREE.Vector3();
      if (gl.xr.isPresenting) { const xc = gl.xr.getCamera(); xc.getWorldPosition(p); xc.getWorldDirection(d); }
      else { p.set(0, 1.6, 0); d.set(0, 0, -1); }
      return { p, d };
    };
    const enterStop = (id: string) => fadeThen(() => {
      if (!useApp.getState().inside) saved.current = { p: sim.root.position.clone(), q: sim.root.quaternion.clone(), s: sim.root.scale.x,
        cam: camera.position.clone(), tgt: controls ? controls.target.clone() : new THREE.Vector3() };
      const h = headPose();
      const r = sim.placeInside(id, h.p, h.d); if (!r) return;
      if (!gl.xr.isPresenting && controls) {
        camera.position.copy(h.p); controls.target.copy(h.p).addScaledVector(r.lookWorld, 0.01);
        controls.enableZoom = false; controls.enablePan = false; controls.minDistance = 0; controls.update();
      }
      useApp.setState({ inside: id });
      if (!gl.xr.isPresenting && !reduceMotion) settle.current = { from: 60, t: 0 };
      useApp.getState().setMsg(r.stop.name, r.stop.text);
    });
    const leave = () => fadeThen(() => {
      const sv = saved.current; useApp.setState({ inside: null, tour: false });
      if (sv) { sim.root.position.copy(sv.p); sim.root.quaternion.copy(sv.q); sim.root.scale.setScalar(sv.s); }
      if (!gl.xr.isPresenting && controls && sv) {
        camera.position.copy(sv.cam); controls.target.copy(sv.tgt);
        controls.enableZoom = true; controls.enablePan = true; controls.minDistance = HEART_MIN_DIST; controls.update();
      }
      if (!gl.xr.isPresenting && !reduceMotion) settle.current = { from: 53, t: 0 };
      useApp.getState().setMsg('Outside', 'Back outside the heart.');
    });
    // Mouse wheel: zooming in onto the heart wall takes you inside the chamber behind it; inside, the wheel moves you
    // forward and back through the chamber, and zooming back out past where you came in takes you outside again.
    const rc = new THREE.Raycaster(); const ndc = new THREE.Vector2(); const v = new THREE.Vector3();
    let fwd = 0, back = 0, lastWheel = 0, busy = false;
    const onWheel = (e: WheelEvent) => {
      const st = useApp.getState();
      if (e.altKey || world.viewLocked || gl.xr.isPresenting || busy || !controls || st.screen !== 'sim') return;
      const r = gl.domElement.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      // in the body: zooming in close onto the heart lifts it out (then keep zooming to go inside)
      if (st.space === 'body') {
        if (e.deltaY >= 0 || world.transition > 0.02) return;
        rc.setFromCamera(ndc, camera);
        const hit = rc.intersectObject(sim.mainMesh, false)[0];
        if (!hit || hit.distance > 0.3) return;
        e.preventDefault(); busy = true; st.setSpace('heart'); setTimeout(() => { busy = false; }, 2200);
        return;
      }
      if (world.transition < 0.98) return;
      const now = performance.now(); if (now - lastWheel > 3000) back = 0; lastWheel = now;
      if (!st.inside) {
        // going inside is on the Surgical Suite's heart workstation (in the simulator the wheel only zooms)
        if (e.deltaY >= 0 || !st.station) return;
        rc.setFromCamera(ndc, camera);
        const hit = rc.intersectObject(sim.mainMesh, false)[0];
        if (!hit || hit.distance > 0.3 * sim.root.scale.x) return;
        // the chamber just behind the wall under the cursor
        const behind = hit.point.clone().addScaledVector(rc.ray.direction, 0.12 * sim.root.scale.x);
        const local = sim.heart.worldToLocal(behind);
        let best = sim.D.stops[0], bd = Infinity;
        for (const s0 of sim.D.stops) { const d = local.distanceTo(V(s0.p)); if (d < bd) { bd = d; best = s0; } }
        e.preventDefault(); busy = true; fwd = 0; back = 0;
        enterStop(best.id); setTimeout(() => { busy = false; }, 900);
        return;
      }
      e.preventDefault();
      const dir = camera.getWorldDirection(v).clone();
      const step = THREE.MathUtils.clamp(-e.deltaY * 0.0025, -0.25, 0.25);
      if (step > 0) {
        rc.set(camera.position, dir); const h = rc.intersectObject(sim.mainMesh, false)[0];
        if (h && h.distance < 0.7 + step) { useApp.getState().setMsg('Chamber wall ahead', 'You are at the wall. Turn to look around, or zoom out to go back.'); return; }
        camera.position.addScaledVector(dir, step); controls.target.addScaledVector(dir, step); fwd += step; back = 0; controls.update();
      } else if (fwd > 0.001) {
        const m = Math.min(fwd, -step); camera.position.addScaledVector(dir, -m); controls.target.addScaledVector(dir, -m); fwd -= m; controls.update();
      } else {
        back += -step;
        if (back > 0.45) { busy = true; back = 0; leave(); setTimeout(() => { busy = false; }, 900); }
      }
    };
    gl.domElement.addEventListener('wheel', onWheel, { passive: false });
    const unsub = bus.on((c) => {
      const st = useApp.getState();
      switch (c.type) {
        case 'inside': fwd = 0; enterStop(c.id); break;
        case 'outside': if (st.inside) leave(); break;
        case 'nextStop': {
          const ids = sim.D.stops.map((s) => s.id); let i = ids.indexOf(st.inside ?? ids[0]);
          i = (i + c.dir + ids.length) % ids.length;
          if (st.tour && i === 0 && c.dir > 0) { leave(); break; }
          if (st.tour && ids[i] === 'LA') st.setMsg('Through the lungs', 'The blood passes through the lungs, drops off carbon dioxide and picks up oxygen. It comes back red.');
          enterStop(ids[i]); break;
        }
        case 'resetView':
          if (st.inside) { leave(); break; }
          if (st.space === 'body') break;
          poseTo.current = null; scaleTo.current = null; sim.setHome();
          if (!gl.xr.isPresenting && controls) { camera.position.copy(HEART_CAM); controls.target.copy(HEART_TGT); controls.update(); }
          break;
        case 'homePose': poseTo.current = null; scaleTo.current = null; sim.root.quaternion.copy(sim.HOME.q); break;
        case 'turn': if (!st.inside && st.space === 'heart') sim.root.rotateOnWorldAxis(new THREE.Vector3(0, 1, 0), c.angle); break;
        case 'faceHeart': {
          // turn the heart about the vertical so a surface normal (heart coordinates) faces the viewer
          if (st.inside || st.space !== 'heart') break;
          const eye = new THREE.Vector3(); if (gl.xr.isPresenting) gl.xr.getCamera().getWorldPosition(eye); else eye.copy(camera.position);
          const rp = new THREE.Vector3(); sim.root.getWorldPosition(rp);
          const want = eye.sub(rp).setY(0).normalize();
          const have = new THREE.Vector3(...c.n).transformDirection(sim.heart.matrixWorld).setY(0).normalize();
          if (want.lengthSq() < 1e-6 || have.lengthSq() < 1e-6) break;
          const ang = Math.atan2(have.x * want.z - have.z * want.x, have.x * want.x + have.z * want.z);
          sim.root.rotateOnWorldAxis(new THREE.Vector3(0, 1, 0), -ang);
          break;
        }
        case 'tilt': if (!st.inside && st.space === 'heart') sim.root.rotateOnWorldAxis(new THREE.Vector3(1, 0, 0), c.angle); break;
        case 'zoom': scaleTo.current = null; if (!st.inside && st.space === 'heart') sim.root.scale.setScalar(THREE.MathUtils.clamp(sim.root.scale.x * c.factor, 0.12, 1.4)); break;
        case 'sliceFromCamera': sim.sliceFromCamera(camera); break;
        case 'sliceNudge': {
          if (sim.slicePreset) sim.SL.offL += (c.move ?? 0) * 1.5 * sim.mmU;      // an echo view only moves in and out
          else { const step = 0.012 / 0.36 * sim.root.scale.x; sim.SL.off += (c.move ?? 0) * step; sim.SL.yaw += c.yaw ?? 0; sim.SL.pitch += c.pitch ?? 0; }
          useApp.setState({ sliceMm: Math.round(sim.sliceMm()) }); break;
        }
        case 'sliceSet': sim.setSliceMm(c.mm); break;
        case 'cutFromCamera': sim.cutFromCamera(xrCam()); break;
        case 'facePart': {
          // guided scenes and search: turn the heart so the part faces you, base up, and zoom a little
          if (st.inside || st.space !== 'heart') break;
          const L = sim.locate(c.key); if (!L) break;
          const cam = xrCam(); sim.heart.updateMatrixWorld();
          const dw = L.dir.clone().transformDirection(sim.heart.matrixWorld);
          let up = V3base(sim); if (Math.abs(up.dot(L.dir)) > 0.9) up = V3ant(sim);
          const uw = up.transformDirection(sim.heart.matrixWorld);
          const f = new THREE.Vector3(); cam.getWorldDirection(f);
          const cu = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
          const basis = (a: THREE.Vector3, b: THREE.Vector3) => { const z = a.clone().normalize(), y = b.clone().addScaledVector(z, -b.dot(z)).normalize(), x = new THREE.Vector3().crossVectors(y, z); return new THREE.Matrix4().makeBasis(x, y, z); };
          const R = basis(f.clone().negate(), cu).multiply(basis(dw, uw).transpose());
          poseTo.current = new THREE.Quaternion().setFromRotationMatrix(R).multiply(sim.root.quaternion);
          if (!gl.xr.isPresenting) scaleTo.current = sim.HOME.s * c.zoom;
          break;
        }
        case 'slicePreset': {
          if (c.id === 'free') { sim.slicePreset = null; sim.SL.offL = 0; break; }
          const P = sim.echoPlane(c.id); sim.slicePreset = P; sim.SL.offL = 0;
          // turn the heart so we look straight at the cut face, with the base (or the front) at the top
          if (st.inside || st.space !== 'heart') break;
          const cam = xrCam(); sim.heart.updateMatrixWorld();
          const nw = P.n.clone().transformDirection(sim.heart.matrixWorld), uw = P.up.clone().transformDirection(sim.heart.matrixWorld);
          const f = new THREE.Vector3(); cam.getWorldDirection(f);
          const cu = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
          const basis = (a: THREE.Vector3, b: THREE.Vector3) => { const z = a.clone().normalize(), y = b.clone().addScaledVector(z, -b.dot(z)).normalize(), x = new THREE.Vector3().crossVectors(y, z); return new THREE.Matrix4().makeBasis(x, y, z); };
          const R = basis(f, cu).multiply(basis(nw, uw).transpose());
          poseTo.current = new THREE.Quaternion().setFromRotationMatrix(R).multiply(sim.root.quaternion);
          break;
        }
        default: break;
      }
    });
    return () => { unsub(); gl.domElement.removeEventListener('wheel', onWheel); };
  }, [sim, camera, controls, gl]);

  const inputs = useMemo<SimInputs>(() => ({ view: { xray: false, slice: false, elec: false, flow: true, labels: false }, inside: null, cond: 'normal', treated: false, stentProgress: 0, fluid: 0, clotGone: false, device: null }), []);

  const firstFrame = useRef(false);
  useFrame((state, dtRaw) => {
    if (sim && !firstFrame.current) { firstFrame.current = true; performance.mark('cv:heart-first-frame'); }
    // inside a chamber the far walls fade into the dark red of blood
    const sim0 = world.sim; const ins = !!useApp.getState().inside && !!sim0;
    if (ins) { if (!(state.scene.fog instanceof THREE.FogExp2)) state.scene.fog = new THREE.FogExp2(INSIDE_FOG_COLOR, 1); (state.scene.fog as THREE.FogExp2).density = insideFog(sim0!.root.scale.x); }
    else if (state.scene.fog) state.scene.fog = null;
    const sc = settle.current, pc = state.camera as THREE.PerspectiveCamera;
    if (sc && pc.isPerspectiveCamera) {
      sc.t = Math.min(1, sc.t + Math.min(dtRaw, 0.1) / 0.9); const e = 1 - Math.pow(1 - sc.t, 3);
      pc.fov = sc.from + (45 - sc.from) * e; pc.updateProjectionMatrix();
      if (sc.t >= 1) settle.current = null;
    }
    const dt = Math.min(dtRaw, 0.05);
    const st = useApp.getState();
    const hs = getHeartState();
    const out = engine.step(dt, hs);
    heartAudio.play(out.events, effective(hs), out.T);
    if (!sim) return;
    const simDt = hs.paused ? 0 : dt * hs.speed;
    if (st.cond === 'mi' && st.treated) { stentProgress.current = Math.min(1, stentProgress.current + dt / 4); engine.miLevel = 1 - stentProgress.current; }
    else stentProgress.current = 0;
    world.beat = out; world.simDt = simDt;
    // the landing page lifts the heart out without leaving the body view, and shows views on it too
    inputs.view = (st.space === 'heart' || st.screen === 'start') && world.transition > 0.98 ? st.view : BODY_VIEW; inputs.inside = st.inside; inputs.cond = st.cond; inputs.treated = st.treated; inputs.stentProgress = stentProgress.current;
    inputs.fluid = engine.ov.fluid; inputs.clotGone = st.clotGone; inputs.device = st.cs?.treatment ?? null;
    if (scaleTo.current != null) {
      const s1 = THREE.MathUtils.lerp(sim.root.scale.x, scaleTo.current, 1 - Math.exp(-dtRaw * 6));
      sim.root.scale.setScalar(s1); if (Math.abs(s1 - scaleTo.current) < 1e-4) scaleTo.current = null;
    }
    if (poseTo.current) {
      sim.root.quaternion.slerp(poseTo.current, 1 - Math.exp(-dtRaw * 7));
      if (sim.root.quaternion.angleTo(poseTo.current) < 0.002) { sim.root.quaternion.copy(poseTo.current); poseTo.current = null; }
    }
    if (sim.openPlane) sim.updateSliceOpen();
    else if (st.view.slice && !st.inside && (sim.slicePreset || !gl.xr.isPresenting)) sim.updateSliceDesktop();
    if (st.view.cut && !st.inside) sim.updateCut();
    const cam = state.camera as THREE.PerspectiveCamera;
    const pixelScale = gl.xr.isPresenting ? 900 : state.size.height * state.viewport.dpr / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)));
    world.pixelScale = pixelScale;
    sim.update(simDt, out, inputs, camera, pixelScale);
    // the hands-on procedure: held controls move the device, the run checks the step, the scene shows the tools
    const run = session.run;
    if (run) {
      const inp = session.input; const stick = Math.abs(inp.stick) > 0.18 ? inp.stick : 0; const dir = inp.dir || stick;
      const md = dir ? dt * (inp.dir ? 1 : Math.min(1, Math.abs(stick) * 1.2)) : 0, slow = inp.slow || (!inp.dir && Math.abs(stick) < 0.6);
      if (session.log) session.log.frame(dt, dir, slow, md, inp.turn ? inp.turn * 50 * dt : 0);
      else { if (dir) run.move(Math.sign(dir), md, slow); if (inp.turn) run.rotate(inp.turn * 50 * dt); run.update(dt); }
      session.rec?.sample(run);
      syncAcc.current += dt;
      if (syncAcc.current > 0.08 || run.done) { syncAcc.current = 0; st.syncProc(); }
    }
    if (procRef.current) procRef.current.bench = st.station;
    procRef.current?.update(run, useApp.getState().proc, state.clock.elapsedTime);
    // the simplified heart muscle while it is small inside the body (Quest, Light mode, slow frames)
    // (the see-through X-ray shell always uses it in low detail: it is a soft glow, not a surface)
    sim.setLowDetail(world.detail === 'low' && world.transition < 0.3 && !st.inside, world.detail === 'low');
    if (run && procRef.current && imagerRef.current) imagerRef.current.update(gl, scene, sim, procRef.current, run, dt);
    if (st.tour && st.inside) { tourT.current += dt; if (tourT.current > TOUR_SECONDS) { tourT.current = 0; bus.emit({ type: 'nextStop', dir: 1 }); } }
    else tourT.current = 0;
  });

  // target zones act on press and release over the same zone (no click time limit, so a slow trigger pull works)
  const onDown = (e: ThreeEvent<PointerEvent>) => {
    // with the probe in hand the zones are ignored: a touch names the part underneath
    const id = session.run && session.run.tool !== 'probe' && e.pointerType !== 'grab' ? targetHit(e) : null;
    if (id) { e.stopPropagation(); downOn.current.set(e.pointerId, { id, x: e.nativeEvent?.clientX ?? 0, y: e.nativeEvent?.clientY ?? 0 }); vrLogT('target down ' + id); return; }
    grab?.onPointerDown(e);
  };
  const onUp = (e: ThreeEvent<PointerEvent>) => {
    const d = downOn.current.get(e.pointerId); downOn.current.delete(e.pointerId);
    if (d) {
      const id = targetHit(e); const moved = Math.hypot((e.nativeEvent?.clientX ?? 0) - d.x, (e.nativeEvent?.clientY ?? 0) - d.y) > 6;
      e.stopPropagation(); vrLogT('target up ' + id);
      if (id === d.id && !moved) useApp.getState().clickTarget(id);
      return;
    }
    grab?.onPointerUp(e);
  };
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    const run = session.run;
    if (run && run.tool !== 'probe' && targetHit(e)) { e.stopPropagation(); return; }
    // cutting with the scissors: a click on the heart itself is a cut there
    const st0 = run?.step;
    if (run && st0?.kind === 'points' && st0.act === 'cut' && run.tool === 'scissors' && sim && e.point) {
      if ((e.delta ?? 0) > 4) return;
      e.stopPropagation(); const lp = sim.heart.worldToLocal(e.point.clone());
      if (session.log) session.log.act({ a: 'surface', v: [lp.x, lp.y, lp.z] }); else run.clickSurface([lp.x, lp.y, lp.z]);
      useApp.getState().syncProc(); return;
    }
    handlePick(e);
  };
  const onMove = (e: ThreeEvent<PointerEvent>) => { if (procRef.current) procRef.current.hover = session.run ? targetHit(e) : null; };
  const grab = xrOn ? heartGrabHandlers() : null;
  return sim ? <primitive object={sim.root} onClick={onClick} onPointerDown={onDown} onPointerUp={onUp}
    onPointerMove={(e: ThreeEvent<PointerEvent>) => { onMove(e); grab?.onPointerMove(e); }}
    onPointerOut={() => { if (procRef.current) procRef.current.hover = null; }} /> : null;
}
