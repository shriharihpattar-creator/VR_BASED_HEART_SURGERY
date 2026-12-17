import { useEffect, useMemo, useRef, useState } from 'react';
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

const TOUR_SECONDS = 9;
const BODY_VIEW = { xray: false, slice: false, elec: false, flow: false, labels: false };

/** Loads the heart, steps the engine every frame and connects UI commands to the 3D scene. */
export function HeartView() {
  const xrOn = useApp((s) => s.xr);
  const [sim, setSim] = useState<HeartSim | null>(null);
  const { camera, gl, scene } = useThree();
  const controls = useThree((s) => s.controls) as unknown as OrbitControlsImpl | null;
  const saved = useRef<{ p: THREE.Vector3; q: THREE.Quaternion; s: number; cam: THREE.Vector3; tgt: THREE.Vector3 } | null>(null);
  const stentProgress = useRef(0);
  const tourT = useRef(0);

  useEffect(() => {
    let alive = true;
    loadHeart(import.meta.env.BASE_URL)
      .then(({ D, buf }) => { if (!alive) return; const s = new HeartSim(D, buf); s.limitPicking(); world.sim = s; setSim(s); })
      .catch((e) => useApp.getState().setMsg('Could not load the heart', String(e)));
    return () => { alive = false; };
  }, []);

  useEffect(() => { gl.localClippingEnabled = true; }, [gl]);

  // Add the world-space helpers (slice cap) beside the heart.
  useEffect(() => {
    if (!sim) return;
    scene.add(sim.world);
    (window as unknown as { __RC?: unknown }).__RC = THREE.Raycaster;
    (window as unknown as { __sim?: unknown }).__sim = { sim, engine, useApp, bus, world, xr: xrStore, vrOrigin, scene,
      project: (x: number, y: number, z: number) => { const v = new THREE.Vector3(x, y, z).project(camera); const r = gl.domElement.getBoundingClientRect(); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]; } };
    return () => { scene.remove(sim.world); };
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
      useApp.getState().setMsg(r.stop.name, r.stop.text);
    });
    const leave = () => fadeThen(() => {
      const sv = saved.current; useApp.setState({ inside: null, tour: false });
      if (sv) { sim.root.position.copy(sv.p); sim.root.quaternion.copy(sv.q); sim.root.scale.setScalar(sv.s); }
      if (!gl.xr.isPresenting && controls && sv) {
        camera.position.copy(sv.cam); controls.target.copy(sv.tgt);
        controls.enableZoom = true; controls.enablePan = true; controls.minDistance = 0.25; controls.update();
      }
      useApp.getState().setMsg('Outside', 'Back outside the heart.');
    });
    return bus.on((c) => {
      const st = useApp.getState();
      switch (c.type) {
        case 'inside': enterStop(c.id); break;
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
          sim.setHome();
          if (!gl.xr.isPresenting && controls) { camera.position.set(0.24, 1.44, 0.3); controls.target.set(0, 1.3, -0.7); controls.update(); }
          break;
        case 'turn': if (!st.inside && st.space === 'heart') sim.root.rotateOnWorldAxis(new THREE.Vector3(0, 1, 0), c.angle); break;
        case 'tilt': if (!st.inside && st.space === 'heart') sim.root.rotateOnWorldAxis(new THREE.Vector3(1, 0, 0), c.angle); break;
        case 'zoom': if (!st.inside && st.space === 'heart') sim.root.scale.setScalar(THREE.MathUtils.clamp(sim.root.scale.x * c.factor, 0.12, 1.4)); break;
        case 'sliceFromCamera': sim.sliceFromCamera(camera); break;
        case 'sliceNudge': {
          const step = 0.012 / 0.36 * sim.root.scale.x;
          sim.SL.off += (c.move ?? 0) * step; sim.SL.yaw += c.yaw ?? 0; sim.SL.pitch += c.pitch ?? 0; break;
        }
        default: break;
      }
    });
  }, [sim, camera, controls, gl]);

  const inputs = useMemo<SimInputs>(() => ({ view: { xray: false, slice: false, elec: false, flow: true, labels: false }, inside: null, cond: 'normal', treated: false, stentProgress: 0 }), []);

  useFrame((state, dtRaw) => {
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
    inputs.view = st.space === 'heart' && world.transition > 0.98 ? st.view : BODY_VIEW; inputs.inside = st.inside; inputs.cond = st.cond; inputs.treated = st.treated; inputs.stentProgress = stentProgress.current;
    if (st.view.slice && !st.inside && !gl.xr.isPresenting) sim.updateSliceDesktop();
    const cam = state.camera as THREE.PerspectiveCamera;
    const pixelScale = gl.xr.isPresenting ? 900 : state.size.height * state.viewport.dpr / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)));
    world.pixelScale = pixelScale;
    sim.update(simDt, out, inputs, camera, pixelScale);
    if (st.tour && st.inside) { tourT.current += dt; if (tourT.current > TOUR_SECONDS) { tourT.current = 0; bus.emit({ type: 'nextStop', dir: 1 }); } }
    else tourT.current = 0;
  });

  return sim ? <primitive object={sim.root} onClick={handlePick} {...(xrOn ? heartGrabHandlers() : {})} /> : null;
}
