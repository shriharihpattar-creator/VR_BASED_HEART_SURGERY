// Repeated objects drawn with GPU instancing: one draw call per part however many copies there are. The spare sterile
// instruments and gauze on the back table, the counted swabs in the rack, and the heart-lung machine's roller pumps.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { makeToolModel } from '../../procedures/toolModels';
import type { ToolId } from '../../procedures/defs';
import { pbr } from '../../app/pbr';

const at = (x: number, y: number, z: number, ry = 0, rx = 0, s = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, 0)), new THREE.Vector3(s, s, s));

function fill(geo: THREE.BufferGeometry, mat: THREE.Material, places: THREE.Matrix4[], local?: THREE.Matrix4) {
  const m = new THREE.InstancedMesh(geo, mat, places.length), t = new THREE.Matrix4();
  places.forEach((p, i) => m.setMatrixAt(i, local ? t.multiplyMatrices(p, local) : p));
  m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere(); m.castShadow = m.receiveShadow = true; m.raycast = () => {}; return m;
}
/** Every part of an instrument model as one instanced mesh. */
function instrument(id: ToolId, places: THREE.Matrix4[]) {
  const g = makeToolModel(id).group; g.updateMatrixWorld(true); const out: THREE.InstancedMesh[] = [];
  g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) out.push(fill(m.geometry, m.material as THREE.Material, places, m.matrixWorld)); });
  return out;
}

export function InstrumentSets() {
  const group = useMemo(() => {
    const G = new THREE.Group(); G.name = 'instanced-sets';
    // on the back table's right-hand tray (theatre.js backTable: centre 1.73, -1.8; top 0.96), side by side, handles to the front
    const row = (n: number, x0: number, dx: number, z: number) => Array.from({ length: n }, (_, i) => at(x0 + i * dx, 0.965, z, Math.PI / 2 + (i % 2 ? 0.05 : -0.04)));
    G.add(...instrument('scissors', row(5, 1.57, 0.034, -1.8)), ...instrument('needleHolder', row(5, 1.75, 0.034, -1.8)), ...instrument('forceps', Array.from({ length: 6 }, (_, i) => at(1.02 + i * 0.03, 0.985, -1.64, Math.PI / 2))));
    const cotton = new THREE.MeshStandardMaterial({ color: '#f7f8f8', ...pbr('cloth'), roughness: 1 });
    // gauze swabs: four piles of ten on the drape, and the counted ones in the rack's pockets
    const swab = new THREE.BoxGeometry(0.075, 0.0035, 0.075);
    const piles = Array.from({ length: 40 }, (_, i) => at(0.9 + (i % 4) * 0.09, 0.901 + Math.floor(i / 4) * 0.0038, -1.935, ((i * 37) % 11 - 5) * 0.02));
    const rack = Array.from({ length: 5 }, (_, i) => at(1.25 + i * 0.1, 1.23, 0.052, 0, Math.PI / 2, 0.85));
    G.add(fill(swab, cotton, [...piles, ...rack]));
    return G;
  }, []);
  useEffect(() => () => { group.traverse((o) => { const m = o as THREE.InstancedMesh; if (m.isInstancedMesh) { m.geometry.dispose(); m.dispose(); } }); }, [group]);
  return <primitive object={group} />;
}

/** Five roller pumps (an arm and two rollers each) as two instanced meshes; `speed(i)` in radians per second, 0 when off. */
export function RollerPumps({ x, y, z, speed }: { x: number; y: number; z: number; speed: (i: number) => number }) {
  const { arms, rollers, angle } = useMemo(() => {
    const ids = Array.from({ length: 5 }, () => new THREE.Matrix4());
    return {
      arms: fill(new THREE.BoxGeometry(0.15, 0.014, 0.026), new THREE.MeshStandardMaterial({ color: '#d6dade', metalness: 1, ...pbr('brushed'), roughness: 1 }), ids),
      rollers: fill(new THREE.CylinderGeometry(0.014, 0.014, 0.022, 16), new THREE.MeshStandardMaterial({ color: '#2f6fb5', ...pbr('plastic'), roughness: 1 }), [...ids, ...ids]),
      angle: [0, 0.6, 1.2, 1.8, 2.4],
    };
  }, []);
  const first = useRef(true);
  useFrame((_, dt) => {
    let moved = first.current; first.current = false;
    for (let i = 0; i < 5; i++) { const v = speed(i); if (v) { angle[i] += v * dt; moved = true; } }
    if (!moved) return;
    for (let i = 0; i < 5; i++) {
      const px = x + i * 0.22, c = Math.cos(angle[i]) * 0.066, s = Math.sin(angle[i]) * 0.066;
      arms.setMatrixAt(i, at(px, y, z, -angle[i])); rollers.setMatrixAt(i * 2, at(px + c, y, z + s)); rollers.setMatrixAt(i * 2 + 1, at(px - c, y, z - s));
    }
    arms.instanceMatrix.needsUpdate = rollers.instanceMatrix.needsUpdate = true; arms.computeBoundingSphere(); rollers.computeBoundingSphere();
  });
  useEffect(() => () => { for (const m of [arms, rollers]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); m.dispose(); } }, [arms, rollers]);
  return <><primitive object={arms} /><primitive object={rollers} /></>;
}
