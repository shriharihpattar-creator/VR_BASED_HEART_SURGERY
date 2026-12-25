// A holographic heart floating above the operating table (the look of the project's reference image): the same heart
// geometry as the examination heart (shared GPU buffers), drawn as a glowing, faceted, see-through hologram that beats
// with the simulated patient, inside orbit rings with circular gauges and drifting particles. Visual only.
import { useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { physio, useSuite } from '../app/store';
import { examHeart, MITRAL_UNITS, HMARK_UNITS } from '../procedures/Instruments';
import { FIELD, PROJECTOR_TOP } from '../environment/theatre';

export const HOLO_CENTER = new THREE.Vector3(FIELD.x, 1.47, FIELD.z);
const CENTER = HOLO_CENTER;
const SCALE = 0.34;                    // metres per heart unit (≈ 2.7× life size)
const CYAN = new THREE.Color('#7fd4ff');
const AMBER = new THREE.Color('#ffb547');

const VERT = /* glsl */`
  attribute vec4 aAttr; uniform float uCv, uCa; uniform vec3 uC[9];
  varying vec3 vView; varying float vReg; varying vec3 vObj;
  void main() {
    vec3 t = position; int r = int(aAttr.x + 0.5); vReg = aAttr.x;
    if (r < 9) { float k = r < 2 ? 0.07 * uCv : (r < 4 ? 0.05 * uCa : -0.015 * uCv); t -= (t - uC[r]) * k; }
    vObj = t; vec4 mv = modelViewMatrix * vec4(t, 1.0); vView = mv.xyz; gl_Position = projectionMatrix * mv;
  }`;
const FRAG = /* glsl */`
  uniform float uTime, uOpacity, uClip; varying vec3 vView; varying float vReg; varying vec3 vObj;
  void main() {
    if (vObj.z > uClip) discard;                                   // opened for the heart operation
    float edge = 1.0 - smoothstep(0.0, 0.025, uClip - vObj.z);       // glowing cut edge
    vec3 n = normalize(cross(dFdx(vView), dFdy(vView)));          // flat facets: the crystal look
    float f = 1.0 - abs(dot(n, normalize(-vView)));
    float rim = pow(f, 2.0);
    int r = int(vReg + 0.5);
    vec3 inner = r < 2 ? vec3(1.0, 0.32, 0.2) : (r < 4 ? vec3(1.0, 0.42, 0.3) : vec3(0.95, 0.45, 0.6));
    float facet = fract(sin(dot(floor(n * 7.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
    float scan = smoothstep(0.92, 1.0, sin(vObj.y * 40.0 - uTime * 2.5));
    vec3 col = inner * (0.16 + 0.3 * facet) + vec3(0.45, 0.8, 1.0) * rim * 0.75 + vec3(0.4, 0.8, 1.0) * scan * 0.15 + vec3(1.0, 0.6, 0.3) * edge * 0.8;
    gl_FragColor = vec4(col, clamp(0.08 + 0.42 * rim + 0.08 * facet, 0.0, 1.0) * uOpacity);
  }`;

function additive(color: THREE.Color, opacity: number) {
  return new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false });
}

/** The live ECG (lead II) from the simulated patient, as a glowing strip beside the hologram (last 4 s, redrawn ~30×/s). */
function EcgStrip() {
  const { canvas, tex } = useMemo(() => {
    const c = document.createElement('canvas'); c.width = 512; c.height = 160;
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return { canvas: c, tex: t };
  }, []);
  const frame = useRef(0);
  useFrame(() => {
    if (++frame.current % 2) return;
    const g = canvas.getContext('2d'); if (!g) return;
    g.clearRect(0, 0, 512, 160);
    g.strokeStyle = 'rgba(127,212,255,0.35)'; g.lineWidth = 2; g.strokeRect(2, 2, 508, 156);
    const v = useSuite.getState().vitals;
    g.fillStyle = '#7fd4ff'; g.font = '600 22px Inter Variable, system-ui, sans-serif'; g.fillText('ECG II · live (simulated)', 14, 30);
    g.fillStyle = '#5dff9b'; g.font = '700 30px Inter Variable, system-ui, sans-serif'; g.textAlign = 'right'; g.fillText(v?.hr != null ? `HR ${v.hr}` : 'HR —', 498, 32); g.textAlign = 'left';
    if (!physio.batches) return;
    const FS = 250, cur = physio.cursor, span = FS * 4;
    g.strokeStyle = '#5dff9b'; g.lineWidth = 3; g.shadowColor = '#5dff9b'; g.shadowBlur = 8; g.beginPath();
    for (let k = 0; k <= 250; k++) {
      const a = cur - span + (k / 250) * span; const y = 108 - physio.sample('ecg', a) * 48;
      if (k === 0) g.moveTo(10, y); else g.lineTo(10 + k * (492 / 250), Math.max(40, Math.min(154, y)));
    }
    g.stroke(); g.shadowBlur = 0;
    tex.needsUpdate = true;
  });
  return (
    <mesh position={[0.5, 0.02, 0.14]} rotation-y={-0.35}>
      <planeGeometry args={[0.38, 0.12]} />
      <meshBasicMaterial map={tex} transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} side={THREE.DoubleSide} />
    </mesh>
  );
}

/** A circular gauge: two thin rings and a rotating amber arc (as in the reference's floating dials). */
function Gauge({ position, speed }: { position: [number, number, number]; speed: number }) {
  const arc = useRef<THREE.Mesh>(null);
  const m = useMemo(() => ({ c: additive(CYAN, 0.55), a: additive(AMBER, 0.8) }), []);
  useFrame((_, dt) => { if (arc.current) arc.current.rotation.z += dt * speed; });
  return (
    <group position={position}>
      <mesh material={m.c}><ringGeometry args={[0.085, 0.09, 48]} /></mesh>
      <mesh material={m.c}><ringGeometry args={[0.05, 0.053, 40]} /></mesh>
      <mesh material={m.c}><circleGeometry args={[0.012, 20]} /></mesh>
      <mesh ref={arc} material={m.a}><ringGeometry args={[0.064, 0.072, 40, 1, 0, Math.PI * 1.2]} /></mesh>
    </group>
  );
}

export function HeartHologram({ visible }: { visible: boolean }) {
  const [geo, setGeo] = useState<THREE.BufferGeometry | null>(null);
  const holo = useRef<THREE.Group>(null);
  const opFx = useRef<THREE.Group>(null);
  const rings = useRef<THREE.Group>(null);
  const dust = useRef<THREE.Points>(null);
  const mat = useMemo(() => new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uCv: { value: 0 }, uCa: { value: 0 }, uC: { value: Array.from({ length: 9 }, () => new THREE.Vector3()) }, uTime: { value: 0 }, uOpacity: { value: 1 }, uClip: { value: 10 } },
  }), []);
  const ringMat = useMemo(() => additive(CYAN, 0.45), []);
  const points = useMemo(() => {
    const n = 260, p = new Float32Array(n * 3);
    let s = 12345; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < n; i++) { const r = 0.25 + rnd() * 0.45, a = rnd() * Math.PI * 2, y = (rnd() - 0.5) * 0.8; p.set([Math.cos(a) * r, y, Math.sin(a) * r], i * 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); return g;
  }, []);
  const dustMat = useMemo(() => new THREE.PointsMaterial({ color: CYAN, size: 0.006, transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }), []);

  useFrame((state) => {
    if (!geo && examHeart.geo && examHeart.centers) { mat.uniforms.uC.value = examHeart.centers; setGeo(examHeart.geo); }
    const t = state.clock.elapsedTime;
    mat.uniforms.uTime.value = t;
    mat.uniforms.uCv.value = physio.batches ? physio.sample('cv', physio.cursor) : 0;
    mat.uniforms.uCa.value = physio.batches ? physio.sample('ca', physio.cursor) : 0;
    // turning slowly; during the heart operation it faces the learner, opened like the heart on the tray
    const op = !!examHeart.root;
    mat.uniforms.uClip.value = op ? THREE.MathUtils.lerp(0.96, -0.1, examHeart.open) : 10;
    if (holo.current) {
      if (op) { holo.current.rotation.y = THREE.MathUtils.lerp(holo.current.rotation.y % (Math.PI * 2), 0, 0.05); holo.current.rotation.x = THREE.MathUtils.lerp(holo.current.rotation.x, -0.45, 0.05); }
      else { holo.current.rotation.y = t * 0.25; holo.current.rotation.x = THREE.MathUtils.lerp(holo.current.rotation.x, 0, 0.05); }
      holo.current.position.y = Math.sin(t * 0.9) * 0.012;
    }
    if (opFx.current) {
      opFx.current.visible = op && examHeart.open > 0.5;
      opFx.current.children.forEach((c, i) => {
        if (i < 3) { const placed = examHeart.marks[i]; (c.children[0] as THREE.Mesh).visible = !placed; (c.children[1] as THREE.Mesh).visible = placed; c.scale.setScalar(placed ? 1 : 1 + 0.25 * Math.sin(t * 6)); }
        else if (i === 3) c.visible = examHeart.ring;
        else c.scale.setScalar(1 + 0.15 * Math.sin(t * 4));
      });
    }
    if (rings.current) rings.current.children.forEach((c, i) => { c.rotation.z = t * (0.15 + i * 0.07) * (i % 2 ? -1 : 1); });
    if (dust.current) dust.current.rotation.y = -t * 0.05;
  });

  return (
    <group name="heart-hologram" position={CENTER.toArray()} visible={visible}>
      {/* projector on the table: a glowing ring and a faint light column */}
      <mesh position-y={PROJECTOR_TOP - CENTER.y + 0.008} rotation-x={-Math.PI / 2} material={ringMat}><ringGeometry args={[0.15, 0.162, 72]} /></mesh>
      <mesh position-y={PROJECTOR_TOP - CENTER.y + 0.15} material={additive(CYAN, 0.06)}><cylinderGeometry args={[0.2, 0.16, 0.3, 48, 1, true]} /></mesh>
      <group ref={holo}>
        {geo && (
          <group scale={SCALE} position={(geo.boundingSphere?.center ?? new THREE.Vector3()).clone().multiplyScalar(-SCALE).toArray()}>
            <mesh geometry={geo} material={mat} frustumCulled={false} renderOrder={5} />
            {/* the operation inside the heart, at hologram size: stitch marks → stitches, the ring, the mitral valve glow */}
            <group ref={opFx} visible={false}>
              {HMARK_UNITS.map((p) => (
                <group key={`m${p[0]}`} position={p}>
                  <mesh material={additive(AMBER, 0.9)}><sphereGeometry args={[0.014, 12, 10]} /></mesh>
                  <mesh material={additive(CYAN, 0.95)} rotation-x={Math.PI / 2}><torusGeometry args={[0.03, 0.006, 8, 20]} /></mesh>
                </group>
              ))}
              <mesh position={[...MITRAL_UNITS]} material={additive(new THREE.Color('#f2f2ee'), 0.95)}><torusGeometry args={[0.096, 0.011, 10, 48]} /></mesh>
              <mesh position={[...MITRAL_UNITS]} material={additive(AMBER, 0.35)}><sphereGeometry args={[0.06, 16, 12]} /></mesh>
            </group>
          </group>
        )}
      </group>
      {/* orbit rings and a large halo around the heart */}
      <group ref={rings}>
        <mesh rotation={[Math.PI / 2 - 0.25, 0.1, 0]} material={ringMat}><torusGeometry args={[0.36, 0.0018, 6, 96]} /></mesh>
        <mesh rotation={[Math.PI / 2 + 0.35, -0.2, 0]} material={ringMat}><torusGeometry args={[0.42, 0.0015, 6, 96]} /></mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]} position-y={-0.2} material={ringMat}><torusGeometry args={[0.3, 0.002, 6, 96]} /></mesh>
        <mesh material={ringMat}><ringGeometry args={[0.6, 0.603, 128, 1, 0.3, Math.PI * 1.6]} /></mesh>
      </group>
      <EcgStrip />
      <points ref={dust} geometry={points} material={dustMat} />
      <Gauge position={[-0.62, 0.3, 0.05]} speed={0.8} />
      <Gauge position={[0.62, 0.3, 0.05]} speed={-0.6} />
      <Gauge position={[-0.55, -0.3, 0.1]} speed={-0.9} />
      <Gauge position={[0.55, -0.3, 0.1]} speed={0.7} />
    </group>
  );
}
