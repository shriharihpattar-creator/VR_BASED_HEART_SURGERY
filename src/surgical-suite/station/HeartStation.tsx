// The heart workstation in the operating theatre: once the chest is open, the heart can be taken out and set on a
// sterile stand beside the table. There the app's full heart model runs (the same one the simulator used): every view
// (X-ray, slice with echo views, cutaway, exploded, electrical, blood flow, labels), going inside the four chambers,
// and the operations (open-heart, catheter procedures with live X-ray and echo, rhythm and emergency), complication
// drills and patient cases. Educational model; procedure content is the app's own data, not medically reviewed.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { HeartView } from '../../heart/HeartView';
import { INSIDE_FOG_COLOR } from '../../heart/HeartSim';
import { useApp } from '../../app/store';
import { world } from '../../app/world';
import { session } from '../../procedures/session';
import { imaging } from '../../procedures/Imaging';
import { VRPanel, VRImaging } from '../../vr/VRPanel';
import { scheduler, useSuite } from '../app/store';
import { procKey } from '../../ui/useShortcuts';
import { pbr } from '../../app/pbr';
import { STATION, STATION_VIEW } from './station';
import { StationRoom } from './StationRoom';
import { stopDemo, useDemo } from './demo';

/** Turn the workstation on or off (the heart leaves or returns to the chest). Logged for the report. */
export function setStation(on: boolean) {
  if (useApp.getState().station === on) return;
  if (!on) stopDemo();
  if (!on && useApp.getState().cs) useApp.getState().exitCase();
  useApp.setState({ station: on, inside: null, tour: false });
  // what the team was saying about the chest no longer fits
  if (on) { scheduler.reset(); useSuite.setState({ subtitle: null }); }
  useSuite.getState().log({ type: 'station', payload: { action: on ? 'heart to the workstation' : 'heart back in the chest' } });
}

/** The sterile stand: a steel bowl lined with a green towel, on folded towels. */
function Stand() {
  const steel = useMemo(() => new THREE.MeshStandardMaterial({ color: '#d3d8dc', metalness: 1, ...pbr('brushed'), roughness: 1 }), []);
  const towel = useMemo(() => new THREE.MeshStandardMaterial({ color: '#3f7f6a', ...pbr('cloth'), roughness: 1 }), []);
  useEffect(() => () => { steel.dispose(); towel.dispose(); }, [steel, towel]);
  const y = STATION.p.y - 0.1;
  return (
    <group name="heart-station-stand" position={[STATION.p.x, 0, STATION.p.z]}>
      <mesh castShadow receiveShadow material={steel} position={[0, y, 0]}><cylinderGeometry args={[0.085, 0.055, 0.035, 40, 1, true]} /></mesh>
      <mesh receiveShadow material={towel} position={[0, y + 0.005, 0]}><cylinderGeometry args={[0.079, 0.052, 0.028, 40]} /></mesh>
      {/* folded sterile towels under the bowl, on the drape */}
      <mesh material={towel} position={[0, y - 0.075, 0]} castShadow receiveShadow><cylinderGeometry args={[0.045, 0.062, 0.13, 36]} /></mesh>
    </group>
  );
}

/** The fluoroscopy (X-ray) and echo screen on its boom beside the table: live while a catheter procedure runs. */
export function XrayScreen() {
  const tex = useMemo(() => { const t = new THREE.CanvasTexture(imaging.fluoro); t.colorSpace = THREE.SRGBColorSpace; return t; }, []);
  const idle = useMemo(() => {
    const c = document.createElement('canvas'); c.width = 512; c.height = 384; const g = c.getContext('2d')!;
    g.fillStyle = '#06080a'; g.fillRect(0, 0, 512, 384); g.fillStyle = '#5d6670'; g.font = '600 26px Inter Variable, system-ui, sans-serif'; g.textAlign = 'center';
    g.fillText('X-ray (fluoroscopy)', 256, 176); g.font = '500 18px Inter Variable, system-ui, sans-serif'; g.fillText('Live during catheter procedures', 256, 212);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }, []);
  const mat = useRef<THREE.MeshBasicMaterial>(null);
  const last = useRef(-1);
  useFrame(() => {
    const live = !!session.run && useApp.getState().station && imaging.frames > 0;
    if (mat.current) { const want = live ? tex : idle; if (mat.current.map !== want) { mat.current.map = want; mat.current.needsUpdate = true; } }
    if (live && imaging.frames !== last.current) { last.current = imaging.frames; tex.needsUpdate = true; }
  });
  useEffect(() => () => { tex.dispose(); idle.dispose(); }, [tex, idle]);
  return (
    <group name="xray-screen" position={[1.02, 1.62, -1.28]} rotation-y={-0.95}>
      <mesh position={[0, 0, -0.02]}><boxGeometry args={[0.74, 0.58, 0.035]} /><meshStandardMaterial color="#1d2024" roughness={0.4} /></mesh>
      <mesh userData={{ screen: true }}><planeGeometry args={[0.68, 0.51]} /><meshBasicMaterial ref={mat} map={idle} toneMapped={false} /></mesh>
      <mesh position={[0, 0.62, -0.03]}><cylinderGeometry args={[0.018, 0.018, 0.7, 10]} /><meshStandardMaterial color="#e8eaec" roughness={0.5} /></mesh>
    </group>
  );
}

/** The workstation's 3D part (inside the Suite's canvas). */
export function HeartStation() {
  const on = useApp((s) => s.station);
  const { camera, gl, controls } = useThree() as unknown as { camera: THREE.PerspectiveCamera; gl: THREE.WebGLRenderer; controls: { target: THREE.Vector3; update: () => void; minDistance: number } | null };
  const placed = useRef<unknown>(null);   // the heart model that was put on the stand (a new one is placed again)
  // enter: the app's heart model in its "heart" space (so the views apply), the camera eased over to the stand;
  // leave: the operation stopped, the camera's field of view and the app's screen put back
  // the app's state follows the switch alone (a camera or orbit controls arriving late must not close the workstation)
  useEffect(() => {
    if (!on) return;
    placed.current = null;
    const prevScreen = useApp.getState().screen;
    useApp.setState({ screen: 'sim', space: 'heart', sound: false, pick: null, view: { xray: false, slice: false, cut: false, explode: false, elec: false, flow: true, labels: false } });
    useApp.getState().setMsg('Heart workstation', 'The heart, out of the chest. Drag to turn round it, scroll to zoom (zoom into a wall to go inside). Pick a view, a chamber or an operation on the left.');
    world.transition = 1;
    // the procedure's keys (arrows push or turn the device, Space holds, Enter presses, 1-4 answer; H the coach) come
    // before the Suite's walking keys while an operation runs
    const key = (down: boolean) => (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null; if (t && /input|textarea|select/i.test(t.tagName)) return;
      if (procKey(e, down)) { e.stopImmediatePropagation(); return; }
      if (down && e.key.toLowerCase() === 'h' && useApp.getState().proc) { useApp.getState().setCoach(!useApp.getState().coach); e.stopImmediatePropagation(); }
    };
    const kd = key(true), ku = key(false);
    window.addEventListener('keydown', kd, true); window.addEventListener('keyup', ku, true);
    // the report: operations started and finished on the workstation
    const unsub = useApp.subscribe((a, b) => {
      if (a.proc && a.proc.id !== b.proc?.id) useSuite.getState().log({ type: 'station', payload: { action: `started: ${a.proc.id}` } });
      if (a.cs?.stage === 'done' && b.cs?.stage !== 'done' && a.cs.treatment) useSuite.getState().log({ type: 'station', payload: { action: `finished: ${a.cs.treatment}` } });
    });
    const unsubDemo = useDemo.subscribe((a, b) => { if (a.on && !b.on) useSuite.getState().log({ type: 'station', payload: { action: a.all ? 'watched: the rest of the operation' : 'watched: one step' } }); });
    return () => {
      unsub(); unsubDemo(); window.removeEventListener('keydown', kd, true); window.removeEventListener('keyup', ku, true);
      if (useApp.getState().cs) useApp.getState().exitCase();
      useApp.setState({ inside: null, tour: false, station: false, screen: prevScreen });
    };
  }, [on]);
  // the camera eased over to the stand, and put back on leaving
  useEffect(() => {
    if (!on) return;
    const fov0 = camera.fov, minD = controls?.minDistance ?? 0.2;
    let raf = 0;
    if (!gl.xr.isPresenting && controls) {
      const fromP = camera.position.clone(), fromT = controls.target.clone(), t0 = performance.now();
      controls.minDistance = 0.04;
      const tick = () => { const k = Math.min(1, (performance.now() - t0) / 1200), e = k * k * (3 - 2 * k); camera.position.lerpVectors(fromP, STATION_VIEW.eye, e); controls.target.lerpVectors(fromT, STATION_VIEW.target, e); controls.update(); if (k < 1) raf = requestAnimationFrame(tick); };
      raf = requestAnimationFrame(tick);
    }
    return () => {
      cancelAnimationFrame(raf);
      camera.fov = fov0; camera.updateProjectionMatrix();
      if (controls) { controls.minDistance = minD; if (!gl.xr.isPresenting && !useApp.getState().station) { camera.position.set(-0.58, 1.74, -0.56); controls.target.set(-0.61, 1.1, -0.92); controls.update(); } }
      if (gl.domElement) gl.domElement.style.cursor = '';
    };
  }, [on, camera, gl, controls]);
  // inside a chamber the theatre disappears (only the heart, lit, in the dark red of blood); outside it comes back
  const hidden = useRef(new Set<THREE.Object3D>());
  const bg0 = useRef<THREE.Color | THREE.Texture | null>(null);
  const insideNow = useRef(false);
  useFrame(({ scene }) => {
    if (!on) return;
    world.transition = 1;
    const sim = world.sim;
    if (sim && placed.current !== sim) { sim.HOME.p.copy(STATION.p); sim.HOME.s = STATION.s; sim.setHome(); placed.current = sim;
      // the heart throws its shadow on the towel and the drape (its solid parts; the see-through ones and markers do not)
      sim.heart.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && !(Array.isArray(m.material) ? m.material[0] : m.material).transparent) m.castShadow = true; }); }
    const ins = !!useApp.getState().inside && !!sim;
    if (ins !== insideNow.current) {
      insideNow.current = ins;
      if (ins && sim) {
        bg0.current = scene.background as THREE.Color | null; scene.background = new THREE.Color(INSIDE_FOG_COLOR);
        for (const c of scene.children) {
          if (c === sim.root || c === sim.world || c.getObjectsByProperty('isCamera', true).length) continue;
          c.traverse((o) => { const m = o as THREE.Mesh; if ((m.isMesh || (o as THREE.Sprite).isSprite || (o as THREE.Line).isLine || (o as THREE.Points).isPoints) && o.visible) { o.visible = false; hidden.current.add(o); } });
        }
      } else {
        for (const o of hidden.current) o.visible = true; hidden.current.clear();
        scene.background = bg0.current;
      }
    }
  });
  // oxlint-disable-next-line react/exhaustive-effect-dependencies -- re-run when the workstation closes (restore what was hidden)
  useEffect(() => () => { for (const o of hidden.current) o.visible = true; hidden.current.clear(); }, [on]);
  if (!on) return null;
  return (
    <>
      <HeartView />
      <Stand />
      <StationRoom />
      {gl.xr.isPresenting && <><VRPanel /><VRImaging /></>}
    </>
  );
}
