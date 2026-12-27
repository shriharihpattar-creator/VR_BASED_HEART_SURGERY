import { useEffect, useMemo } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { useApp } from '../app/store';

/** Bright, calm lab: pure white, studio lights and a room reflection map. */
export function Lab() {
  const { gl, scene } = useThree();
  const inside = useApp((s) => s.inside);
  const space = useApp((s) => s.space);

  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env;
    scene.background = new THREE.Color('#ffffff');
    return () => { env.dispose(); pmrem.dispose(); };
  }, [gl, scene]);

  useEffect(() => {
    scene.environmentIntensity = inside ? 0.25 : space === 'body' ? 0.5 : 0.4;
    scene.background = inside ? new THREE.Color('#140608') : new THREE.Color('#ffffff');
  }, [inside, scene, space]);

  const shadowTex = useMemo(() => {
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')!;
    const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    gr.addColorStop(0, 'rgba(70,45,50,0.30)'); gr.addColorStop(0.4, 'rgba(70,45,50,0.14)'); gr.addColorStop(1, 'rgba(60,40,45,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }, []);

  return (
    <group visible={!inside}>
      <hemisphereLight args={['#ffffff', '#cfc4bf', space === 'body' ? 0.5 : 0.35]} />
      <directionalLight position={[-1.2, 3, 2.2]} intensity={2.8} color="#fff2e6" />
      <directionalLight position={[2.4, 1.2, 0.4]} intensity={0.7} color="#ffe9e0" />
      <directionalLight position={[0.5, 2.0, -3]} intensity={1.6} color="#e6eeff" />
      {/* the heart floats over a soft shadow, instead of standing on a tall column */}
      <group visible={space === 'heart'}>
      <mesh position={[0, 0.9, -0.7]} rotation-x={-Math.PI / 2} renderOrder={-1}>
        <circleGeometry args={[0.24, 48]} />
        <meshBasicMaterial map={shadowTex} transparent depthWrite={false} />
      </mesh>
      </group>
    </group>
  );
}

/** Head-mounted lamp so chamber walls are lit when the viewer is inside the heart. */
export function HeadLamp() {
  const { camera, scene } = useThree();
  const inside = useApp((s) => s.inside);
  const lamp = useMemo(() => new THREE.PointLight('#ffe6d8', 0, 0, 1.2), []);
  useEffect(() => { camera.add(lamp); if (!camera.parent) scene.add(camera); return () => { camera.remove(lamp); }; }, [camera, lamp, scene]);
  useEffect(() => { lamp.intensity = inside ? 6 : 0; }, [inside, lamp]);
  return null;
}
