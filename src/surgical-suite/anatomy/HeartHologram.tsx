// A holographic heart floating above the operating table (the look of the project's reference image): the same heart
// geometry as the examination heart (shared GPU buffers), drawn as a glowing, faceted, see-through hologram that beats
// with the simulated patient, inside orbit rings with circular gauges and drifting particles. Visual only.
import { useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { physio } from '../app/store';
import { examHeart } from '../procedures/Instruments';

const CENTER = new THREE.Vector3(-0.03, 1.36, -0.95);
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
  uniform float uTime, uOpacity; varying vec3 vView; varying float vReg; varying vec3 vObj;
  void main() {
    vec3 n = normalize(cross(dFdx(vView), dFdy(vView)));          // flat facets: the crystal look
    float f = 1.0 - abs(dot(n, normalize(-vView)));
    float rim = pow(f, 2.0);
    int r = int(vReg + 0.5);
    vec3 inner = r < 2 ? vec3(1.0, 0.32, 0.2) : (r < 4 ? vec3(1.0, 0.42, 0.3) : vec3(0.95, 0.45, 0.6));
    float facet = fract(sin(dot(floor(n * 7.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
    float scan = smoothstep(0.92, 1.0, sin(vObj.y * 40.0 - uTime * 2.5));
    vec3 col = inner * (0.16 + 0.3 * facet) + vec3(0.45, 0.8, 1.0) * rim * 0.75 + vec3(0.4, 0.8, 1.0) * scan * 0.15;
    gl_FragColor = vec4(col, clamp(0.08 + 0.42 * rim + 0.08 * facet, 0.0, 1.0) * uOpacity);
  }`;

function additive(color: THREE.Color, opacity: number) {
  return new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false });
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
  const rings = useRef<THREE.Group>(null);
  const dust = useRef<THREE.Points>(null);
  const mat = useMemo(() => new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uCv: { value: 0 }, uCa: { value: 0 }, uC: { value: Array.from({ length: 9 }, () => new THREE.Vector3()) }, uTime: { value: 0 }, uOpacity: { value: 1 } },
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
    if (holo.current) { holo.current.rotation.y = t * 0.25; holo.current.position.y = Math.sin(t * 0.9) * 0.012; }
    if (rings.current) rings.current.children.forEach((c, i) => { c.rotation.z = t * (0.15 + i * 0.07) * (i % 2 ? -1 : 1); });
    if (dust.current) dust.current.rotation.y = -t * 0.05;
  });

  return (
    <group name="heart-hologram" position={CENTER.toArray()} visible={visible}>
      {/* projector on the table: a glowing ring and a faint light column */}
      <mesh position-y={0.957 - CENTER.y + 0.004} rotation-x={-Math.PI / 2} material={ringMat}><ringGeometry args={[0.3, 0.315, 72]} /></mesh>
      <mesh position-y={(0.957 - CENTER.y) / 2 + 0.12} material={additive(CYAN, 0.05)}><cylinderGeometry args={[0.22, 0.31, 0.957 - CENTER.y < 0 ? CENTER.y - 0.957 - 0.24 : 0.3, 48, 1, true]} /></mesh>
      <group ref={holo}>
        {geo && <mesh geometry={geo} material={mat} scale={SCALE} position={(geo.boundingSphere?.center ?? new THREE.Vector3()).clone().multiplyScalar(-SCALE).toArray()} frustumCulled={false} renderOrder={5} />}
      </group>
      {/* orbit rings and a large halo around the heart */}
      <group ref={rings}>
        <mesh rotation={[Math.PI / 2 - 0.25, 0.1, 0]} material={ringMat}><torusGeometry args={[0.36, 0.0018, 6, 96]} /></mesh>
        <mesh rotation={[Math.PI / 2 + 0.35, -0.2, 0]} material={ringMat}><torusGeometry args={[0.42, 0.0015, 6, 96]} /></mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]} position-y={-0.2} material={ringMat}><torusGeometry args={[0.3, 0.002, 6, 96]} /></mesh>
        <mesh material={ringMat}><ringGeometry args={[0.6, 0.603, 128, 1, 0.3, Math.PI * 1.6]} /></mesh>
      </group>
      <points ref={dust} geometry={points} material={dustMat} />
      <Gauge position={[-0.62, 0.3, 0.05]} speed={0.8} />
      <Gauge position={[0.62, 0.3, 0.05]} speed={-0.6} />
      <Gauge position={[-0.55, -0.3, 0.1]} speed={-0.9} />
      <Gauge position={[0.55, -0.3, 0.1]} speed={0.7} />
    </group>
  );
}
