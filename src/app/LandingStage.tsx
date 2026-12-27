// The dark stage of the starting page: the live heart on black. Each heartbeat of the simulation (its QRS) lights the
// glow behind the heart and sends a ring outwards; fine red dust drifts past. The background eases between black and
// the white of the rest of the page.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useApp } from './store';
import { world } from './world';
import { engine } from '../engine/engine';

const WHITE = new THREE.Color('#ffffff'), BLACK = new THREE.Color('#000000');
const RINGS = 3, DUST = 140;

function radial(stops: [number, string][]) {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')!;
  const r = g.createRadialGradient(128, 128, 0, 128, 128, 128); for (const [k, col] of stops) r.addColorStop(k, col);
  g.fillStyle = r; g.fillRect(0, 0, 256, 256); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function LandingStage() {
  const g = useRef<THREE.Group>(null), pts = useRef<THREE.Points>(null);
  const reduce = useMemo(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches, []);
  const R = useMemo(() => {
    const add = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false } as const;
    const glowMap = radial([[0, 'rgba(255,60,70,.75)'], [0.35, 'rgba(190,16,36,.32)'], [1, 'rgba(120,0,16,0)']]);
    const ringMap = radial([[0, 'rgba(255,50,64,0)'], [0.8, 'rgba(255,50,64,0)'], [0.92, 'rgba(255,70,84,.8)'], [1, 'rgba(255,50,64,0)']]);
    const pos = new Float32Array(DUST * 3); for (let i = 0; i < DUST; i++) { const a = i * 2.399, r = 0.25 + 1.1 * Math.sqrt(i / DUST); pos.set([Math.cos(a) * r, ((i * 0.618) % 1) * 1.8 - 0.9, Math.sin(a) * r], i * 3); }
    const dust = new THREE.BufferGeometry(); dust.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return { glowMap, ringMap, dust, plane: new THREE.PlaneGeometry(1, 1), glow: new THREE.MeshBasicMaterial({ ...add, map: glowMap }),
      rings: Array.from({ length: RINGS }, () => new THREE.MeshBasicMaterial({ ...add, map: ringMap })), dustMat: new THREE.PointsMaterial({ ...add, color: '#ff5a64', size: 0.009, map: glowMap }) };
  }, []);
  useEffect(() => () => { for (const x of [R.glowMap, R.ringMap, R.dust, R.plane, R.glow, R.dustMat, ...R.rings]) x.dispose(); }, [R]);
  const s = useRef({ dark: 1, beat: 0, born: new Array<number>(RINGS).fill(-9), n: 0, bg: null as THREE.Color | null });

  useFrame(({ clock, scene, camera, gl }, dtRaw) => {
    const st = useApp.getState(), G = g.current, S = s.current, dt = Math.min(dtRaw, 0.1), t = clock.elapsedTime;
    const start = st.screen === 'start' && !gl.xr.isPresenting, want = start && st.landingDark ? 1 : 0;
    S.dark = start ? want : Math.max(0, S.dark - dt * 2.2);   // leaving for the simulator, the dark lifts in half a second
    if ((start || S.dark > 0) && scene.background instanceof THREE.Color && !st.inside) scene.background.copy(WHITE).lerp(BLACK, S.dark);
    if (!G) return; G.visible = S.dark > 0.02 && !!world.sim; if (!G.visible) return;
    if (engine.out.events.includes('qrs') && t - (S.born[(S.n + RINGS - 1) % RINGS] ?? -9) > 0.25) { S.beat = 1; if (!reduce) { S.born[S.n % RINGS] = t; S.n++; } }
    S.beat *= Math.exp(-dt * 4.5);
    // behind the heart, facing the camera
    const p = world.sim!.root.position, back = camera.getWorldDirection(new THREE.Vector3());
    G.position.copy(p).addScaledVector(back, 0.55); G.quaternion.copy(camera.quaternion);
    const glow = G.children[0]; glow.scale.setScalar(1.75 + 0.14 * S.beat); R.glow.opacity = S.dark * (0.3 + 0.3 * S.beat);
    R.rings.forEach((m, i) => { const u = (t - S.born[i]) / 1.9, o = G.children[1 + i]; o.visible = u >= 0 && u < 1; if (!o.visible) return; o.scale.setScalar(0.7 + 3.1 * (1 - (1 - u) ** 2)); m.opacity = S.dark * 0.34 * (1 - u) ** 2; });
    if (pts.current) { pts.current.position.copy(p); pts.current.rotation.y = reduce ? 0 : t * 0.035; pts.current.position.y += 0.06 * Math.sin(t * 0.13); R.dustMat.opacity = 0.5 * S.dark; }
  });
  const noRay = () => {};
  return (
    <>
      <group ref={g} visible={false} name="landing-stage">
        <mesh geometry={R.plane} material={R.glow} raycast={noRay} renderOrder={-3} />
        {R.rings.map((m, i) => <mesh key={m.uuid} geometry={R.plane} material={m} raycast={noRay} renderOrder={-2 - i} />)}
      </group>
      <DustVisible refPts={pts} geo={R.dust} mat={R.dustMat} />
    </>
  );
}
/** The dust is drawn only on the dark stage. */
function DustVisible({ refPts, geo, mat }: { refPts: React.RefObject<THREE.Points | null>; geo: THREE.BufferGeometry; mat: THREE.PointsMaterial }) {
  const on = useApp((s) => s.screen === 'start' && s.landingDark && !s.xr);
  return on ? <points ref={refPts} geometry={geo} material={mat} raycast={() => {}} frustumCulled={false} /> : null;
}
