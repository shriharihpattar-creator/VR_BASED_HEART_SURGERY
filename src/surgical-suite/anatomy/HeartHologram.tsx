// Around the floating heart above the stand: the stand's glowing emitter ring and a live ECG strip beside the heart.
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { physio, useSuite } from '../app/store';
import { FIELD, PROJECTOR_TOP } from '../environment/theatre';

export const HOLO_CENTER = new THREE.Vector3(FIELD.x, 1.4, FIELD.z);
const CENTER = HOLO_CENTER;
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
  const ringMat = useMemo(() => additive(CYAN, 0.5), []);
  return (
    <group name="heart-stand-fx" position={CENTER.toArray()} visible={visible}>
      {/* the stand's emitter: a glowing ring the heart floats above */}
      <mesh position-y={PROJECTOR_TOP - CENTER.y + 0.008} rotation-x={-Math.PI / 2} material={ringMat}><ringGeometry args={[0.3, 0.33, 96]} /></mesh>
      <EcgStrip />
    </group>
  );
}
