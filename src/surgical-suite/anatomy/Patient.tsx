// The patient on the operating table: the app's Z-Anatomy body (skin layer; the same data as the main simulator's
// body view), laid supine with the head towards the anaesthesia screen. Body coordinates (y up, +z anterior, +x the
// patient's left) map to the world by PATIENT_MATRIX. When the chest is open, a window over the sternum lets you see
// into the chest (the inside of the body wall is shaded as tissue), and the heart sits at its anatomical place.
// Educational model, not clinically validated.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { loadBodyIndex, loadLayer, loadLayerLo, type BodyIndex } from '../../body/bodyData';

const QUEST = typeof navigator !== 'undefined' && /OculusBrowser|Quest/i.test(navigator.userAgent);

/** Body → world: head towards -x, anterior up (+y), back on the table pad (y 0.95), centred on the table (z -0.9). */
export const PATIENT_MATRIX = new THREE.Matrix4()
  .makeBasis(new THREE.Vector3(0, 0, -1), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0))
  .setPosition(0.67, 1.085, -0.9);
export const PATIENT_Q = new THREE.Quaternion().setFromRotationMatrix(PATIENT_MATRIX);
export const bodyToWorld = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyMatrix4(PATIENT_MATRIX);
/** The heart's centre in the body (body.json → heart.c), and in the world. */
export const HEART_BODY = new THREE.Vector3(0.02187, 1.28544, 0.03004);
export const HEART_WORLD = bodyToWorld(HEART_BODY.x, HEART_BODY.y, HEART_BODY.z);
/** The chest window over the sternum (body coordinates): centre and half-widths. */
const WINDOW = { x: 0.015, y: 1.3, ax: 0.08, ay: 0.14 };

function skinMaterial() {
  // standard (not physical) material: the skin covers a large area of the screen, and fill rate matters on the Quest
  const mat = new THREE.MeshStandardMaterial({ color: '#d9a58a', roughness: 0.6, side: THREE.DoubleSide });
  const u = { uOpen: { value: 0 } };
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uOpen = u.uOpen;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBody;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBody = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vBody; uniform float uOpen; float gPrep = 0.0;`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        if (uOpen > 0.01 && vBody.z > 0.0) { vec2 d = (vBody.xy - vec2(${WINDOW.x}, ${WINDOW.y})) / (vec2(${WINDOW.ax}, ${WINDOW.ay}) * uOpen); if (dot(d, d) < 1.0) discard; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        // the surgical field painted with antiseptic (povidone-iodine): chest and upper abdomen, brushed, uneven edge
        if (vBody.z > -0.02) {
          float n = 0.5 + 0.25 * sin(vBody.x * 173.0 + 2.0 * sin(vBody.y * 61.0)) + 0.25 * sin(vBody.y * 211.0 + 1.7 * sin(vBody.x * 97.0));
          float edge = 0.012 * sin(vBody.y * 90.0) + 0.008 * sin(vBody.x * 140.0 + 1.3);
          vec2 q = (vBody.xy - vec2(0.015, 1.27)) / vec2(0.19 + edge, 0.25 + edge);
          float prep = (1.0 - smoothstep(0.85, 1.0, dot(q, q))) * (0.8 + 0.2 * n);
          gPrep = prep;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.13, 0.02), prep * 0.88);
        }
        // the cut edge of the skin around the opening: raw tissue
        if (uOpen > 0.01 && vBody.z > 0.0) {
          vec2 dw = (vBody.xy - vec2(${WINDOW.x}, ${WINDOW.y})) / (vec2(${WINDOW.ax}, ${WINDOW.ay}) * uOpen);
          float r = dot(dw, dw); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.55, 0.12, 0.1), (1.0 - smoothstep(1.0, 1.22, r)) * 0.85);
        }
        if (!gl_FrontFacing) diffuseColor.rgb = vec3(0.42, 0.1, 0.09);   // inside of the chest wall`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.32, gPrep);   // the antiseptic is wet and shiny');
  };
  return { mat, u };
}

export function Patient({ chestOpen }: { chestOpen: boolean }) {
  const [geo, setGeo] = useState<THREE.BufferGeometry | null>(null);
  const { mat, u } = useMemo(() => skinMaterial(), []);
  const open = useRef(0);
  useEffect(() => {
    let alive = true;
    const base = import.meta.env.BASE_URL;
    loadBodyIndex(base).then(async (idx: BodyIndex) => {
      const info = idx.layers.skin;
      const hi = await loadLayer(base, 'skin', info);
      const g = QUEST ? (await loadLayerLo(base, 'skin', info, hi)) ?? hi : hi;
      if (!g.getAttribute('normal')) g.computeVertexNormals();
      if (alive) setGeo(g);
    }).catch(() => { /* the theatre still works without the patient */ });
    return () => { alive = false; };
  }, []);
  useEffect(() => () => { mat.dispose(); geo?.dispose(); }, [mat, geo]);
  useFrame((_, dt) => { open.current += ((chestOpen ? 1 : 0) - open.current) * Math.min(1, dt * 2); u.uOpen.value = open.current; });
  return (
    <group name="patient" matrixAutoUpdate={false} matrix={PATIENT_MATRIX}>
      {geo && <mesh name="patient-skin" geometry={geo} material={mat} receiveShadow pointerEvents="none" />}
    </group>
  );
}
