// The display heart floating above the stand where the operating table was: the same heart geometry and tissue
// material as the examination heart (shared GPU buffers), about 2.7× life size, beating with the simulated patient and
// turning slowly. During the heart operation it faces the learner, opens (clipping plane) and shows the stitches and the
// ring at the mitral valve as they are placed. A live ECG strip floats beside it. Visual only.
import { useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { physio, useSuite } from '../app/store';
import { examHeart, MITRAL_UNITS, HMARK_UNITS } from '../procedures/Instruments';
import { heartMaterial } from './ExamHeart';
import { FIELD, PROJECTOR_TOP } from '../environment/theatre';

export const HOLO_CENTER = new THREE.Vector3(FIELD.x, 1.4, FIELD.z);
const CENTER = HOLO_CENTER;
const SCALE = 0.34;                    // metres per heart unit (≈ 2.7× life size)
const CYAN = new THREE.Color('#7fd4ff');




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

export function HeartHologram({ visible }: { visible: boolean }) {
  const [heart, setHeart] = useState<{ geo: THREE.BufferGeometry; mat: ReturnType<typeof heartMaterial> } | null>(null);
  const holo = useRef<THREE.Group>(null);
  const mesh = useRef<THREE.Mesh>(null);
  const opFx = useRef<THREE.Group>(null);
  const clip = useMemo(() => new THREE.Plane(), []);
  const ringMat = useMemo(() => additive(CYAN, 0.5), []);
  const mats = useMemo(() => ({
    mark: new THREE.MeshStandardMaterial({ color: '#2f6fd6', roughness: 0.4, emissive: '#1d4fb0', emissiveIntensity: 0.6 }),
    suture: new THREE.MeshStandardMaterial({ color: '#1d3a8a', roughness: 0.5 }),
    ring: new THREE.MeshStandardMaterial({ color: '#f2f2ee', roughness: 0.55 }),
  }), []);

  useFrame((state) => {
    if (!heart && examHeart.geo && examHeart.centers) {
      const m = heartMaterial(examHeart.centers); m.mat.clippingPlanes = [clip]; m.mat.clipShadows = true;
      setHeart({ geo: examHeart.geo, mat: m }); return;
    }
    if (!heart) return;
    const t = state.clock.elapsedTime;
    heart.mat.u.uCv.value = physio.batches ? physio.sample('cv', physio.cursor) : 0;
    heart.mat.u.uCa.value = physio.batches ? physio.sample('ca', physio.cursor) : 0;
    // turning slowly; during the heart operation it faces the learner, opened like the heart on the tray
    const op = !!examHeart.root;
    if (holo.current) {
      if (op) { holo.current.rotation.y = THREE.MathUtils.lerp(holo.current.rotation.y % (Math.PI * 2), 0, 0.05); holo.current.rotation.x = THREE.MathUtils.lerp(holo.current.rotation.x, -0.45, 0.05); }
      else { holo.current.rotation.y = t * 0.25; holo.current.rotation.x = THREE.MathUtils.lerp(holo.current.rotation.x, 0, 0.05); }
      holo.current.position.y = Math.sin(t * 0.9) * 0.012;
    }
    const side = op ? THREE.DoubleSide : THREE.FrontSide;
    if (heart.mat.mat.side !== side) { heart.mat.mat.side = side; heart.mat.mat.needsUpdate = true; }
    if (mesh.current) {
      mesh.current.updateMatrixWorld();
      const c = op ? THREE.MathUtils.lerp(0.96, -0.1, examHeart.open) : 100;
      clip.set(new THREE.Vector3(0, 0, -1), c).applyMatrix4(mesh.current.matrixWorld);
    }
    if (opFx.current) {
      opFx.current.visible = op && examHeart.open > 0.5;
      opFx.current.children.forEach((ch, i) => {
        if (i < 3) { const placed = examHeart.marks[i]; (ch.children[0] as THREE.Mesh).visible = !placed; (ch.children[1] as THREE.Mesh).visible = placed; ch.scale.setScalar(placed ? 1 : 1 + 0.25 * Math.sin(t * 6)); }
        else if (i === 3) ch.visible = examHeart.ring;
      });
    }
  });

  return (
    <group name="display-heart" position={CENTER.toArray()} visible={visible}>
      {/* the stand's emitter: a glowing ring the heart floats above */}
      <mesh position-y={PROJECTOR_TOP - CENTER.y + 0.008} rotation-x={-Math.PI / 2} material={ringMat}><ringGeometry args={[0.3, 0.33, 96]} /></mesh>
      <group ref={holo}>
        {heart && (
          <group scale={SCALE} position={(heart.geo.boundingSphere?.center ?? new THREE.Vector3()).clone().multiplyScalar(-SCALE).toArray()}>
            <mesh ref={mesh} name="display-heart-mesh" geometry={heart.geo} material={heart.mat.mat} castShadow frustumCulled={false} />
            {/* the operation inside the heart: stitch marks → stitches, then the ring at the mitral valve */}
            <group ref={opFx} visible={false}>
              {HMARK_UNITS.map((p) => (
                <group key={`m${p[0]}`} position={p}>
                  <mesh material={mats.mark}><sphereGeometry args={[0.014, 12, 10]} /></mesh>
                  <mesh material={mats.suture} rotation-x={Math.PI / 2}><torusGeometry args={[0.03, 0.006, 8, 20]} /></mesh>
                </group>
              ))}
              <mesh position={[...MITRAL_UNITS]} material={mats.ring}><torusGeometry args={[0.096, 0.011, 10, 48]} /></mesh>
            </group>
          </group>
        )}
      </group>
      <EcgStrip />
    </group>
  );
}
