// The patient monitor in the theatre: the sweep canvas as a texture on a boom-mounted screen. "Checking the monitor" is
// logged from a mouse hover (desktop), from gaze held on it for 0.8 s (XR) or from the M key, at most once per 10 s.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { MonitorRenderer } from './monitorRenderer';
import { physio, useSuite } from '../app/store';
import { EngineFeed } from './engineFeed';
import { useApp } from '../../app/store';

// across the table from the learner, slightly to the right, at eye level (as on a boom in many theatres)
export const MONITOR_POS = new THREE.Vector3(0.42, 1.42, -1.38);
export const PRIMARY_POS = new THREE.Vector3(-1.05, 1.78, -1.32);
const LOOK_COOLDOWN = 10;

export function lookAtMonitor(via: 'hover' | 'gaze' | 'keyboard' | 'voice') {
  const st = useSuite.getState();
  if (st.stage === 'ENTRY' || st.stage === 'REPORT') return;
  const last = [...st.events].reverse().find((e) => e.type === 'monitor.look');
  if (last && physio.t - last.t < LOOK_COOLDOWN) return;
  st.log({ type: 'monitor.look', payload: { via } });
}

export function Monitor3D() {
  const r = useMemo(() => new MonitorRenderer(physio), []);
  const tex = useMemo(() => { const t = new THREE.CanvasTexture(r.canvas); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }, [r]);
  // an operation at the heart workstation: the monitor shows that heart
  const op = useApp((s) => s.station && !!s.proc);
  const live = useMemo(() => { if (!op) return null; const f = new EngineFeed(physio), rr = new MonitorRenderer(f), t = new THREE.CanvasTexture(rr.canvas); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return { f, rr, t }; }, [op]);
  useEffect(() => () => live?.t.dispose(), [live]);
  const map = live?.t ?? tex;
  const glow = useSuite((s) => s.highlight === 'monitor');
  const bezel = useRef<THREE.MeshStandardMaterial>(null);
  const gaze = useRef(0);
  const { camera, gl } = useThree();
  const tmp = useMemo(() => ({ d: new THREE.Vector3(), f: new THREE.Vector3(), p: new THREE.Vector3() }), []);
  useEffect(() => () => tex.dispose(), [tex]);
  // face the learner's standing position
  const rotY = Math.atan2(0 - MONITOR_POS.x, 0.45 - MONITOR_POS.z);
  const acc = useRef(0);
  useFrame(({ clock }, dt) => {
    physio.advance(); live?.f.advance();
    acc.current += dt;
    if (acc.current >= 1 / 30) { acc.current = 0; if (live) { if (live.rr.draw()) live.t.needsUpdate = true; } else if (r.draw()) tex.needsUpdate = true; } // the sweep updates at 30 Hz
    if (bezel.current) bezel.current.emissiveIntensity = glow ? 0.35 + 0.25 * Math.sin(clock.elapsedTime * 4) : 0;
    if (gl.xr.isPresenting) {
      camera.getWorldPosition(tmp.p); camera.getWorldDirection(tmp.f);
      tmp.d.copy(MONITOR_POS).sub(tmp.p).normalize();
      if (tmp.f.angleTo(tmp.d) < THREE.MathUtils.degToRad(12)) { gaze.current += dt; if (gaze.current > 0.8) { gaze.current = -5; lookAtMonitor('gaze'); } }
      else if (gaze.current > 0) gaze.current = 0; else gaze.current = Math.min(0, gaze.current + dt);
    }
  });
  return (
    <>
      {/* slave display across the table (housing and arm are part of the theatre) */}
      <group position={MONITOR_POS} rotation-y={rotY}>
        <mesh position={[0, 0, -0.03]}><boxGeometry args={[0.62, 0.395, 0.004]} /><meshStandardMaterial ref={bezel} color="#111316" roughness={0.4} emissive="#2f8cff" emissiveIntensity={0} /></mesh>
        <mesh name="patient-monitor" userData={{ screen: true }} onPointerOver={() => lookAtMonitor('hover')}>
          <planeGeometry args={[0.6, 0.375]} />
          <meshBasicMaterial map={map} toneMapped={false} />
        </mesh>
      </group>
      {/* primary monitor on the anaesthesia boom (same picture) */}
      <group position={PRIMARY_POS} rotation-y={Math.PI / 3}>
        <mesh userData={{ screen: true }} position={[0, 0, 0.0235]} onPointerOver={() => lookAtMonitor('hover')}>
          <planeGeometry args={[0.46, 0.29]} />
          <meshBasicMaterial map={map} toneMapped={false} />
        </mesh>
      </group>
    </>
  );
}
