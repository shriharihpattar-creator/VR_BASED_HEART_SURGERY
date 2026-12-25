import { useEffect, useMemo } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { useApp } from '../app/store';

/** Bright, calm lab: soft grey floor, silver pedestal, studio lights and a room reflection map. */
export function Lab() {
  const { gl, scene } = useThree();
  const inside = useApp((s) => s.inside);
  const space = useApp((s) => s.space);
  const landing = useApp((s) => s.screen === 'start');

  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env;
    scene.background = new THREE.Color('#f5f5f7');
    return () => { env.dispose(); pmrem.dispose(); };
  }, [gl, scene]);

  // the body view sits in a dark studio (as anatomy figures are usually shown), the heart in the bright lab
  const studio = useMemo(() => {
    const c = document.createElement('canvas'); c.width = 64; c.height = 64; const g = c.getContext('2d')!;
    const gr = g.createRadialGradient(32, 26, 2, 32, 32, 46); gr.addColorStop(0, '#f3f5f8'); gr.addColorStop(0.55, '#e4e8ee'); gr.addColorStop(1, '#ccd3dc');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }, []);
  // the landing page: black and deep red with two great red discs, the heart in the dark middle between them
  const landingBg = useMemo(() => {
    const W = 1600, H = 900, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')!;
    g.fillStyle = '#0b0204'; g.fillRect(0, 0, W, H);
    const disc = (x: number, y: number, r: number, stops: [number, string][]) => {
      const gr = g.createRadialGradient(x - r * 0.25, y - r * 0.3, r * 0.05, x, y, r); for (const [o, col] of stops) gr.addColorStop(o, col);
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    };
    disc(W * 0.1, H * 1.12, H * 0.78, [[0, '#ff2a3a'], [0.55, '#c8101f'], [1, '#5a050c']]);       // lower left, bright
    disc(W * 0.92, H * -0.08, H * 0.7, [[0, '#9d0b18'], [0.6, '#5e0610'], [1, '#1a0205']]);      // upper right, deep
    disc(W * 0.5, H * 0.46, H * 0.55, [[0, 'rgba(70,6,14,0.55)'], [1, 'rgba(11,2,4,0)']]);        // a low glow behind the heart
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }, []);
  useEffect(() => {
    scene.environmentIntensity = inside ? 0.25 : space === 'body' ? 0.5 : 0.4;
    scene.background = inside ? new THREE.Color('#140608') : landing && space === 'body' ? landingBg : space === 'body' ? studio : new THREE.Color('#f5f5f7');
  }, [inside, scene, space, studio, landing, landingBg]);

  const floorTex = useMemo(() => {
    const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d')!;
    const gr = g.createRadialGradient(256, 256, 10, 256, 256, 256);
    gr.addColorStop(0, '#e8e8ed'); gr.addColorStop(0.7, '#efeff3'); gr.addColorStop(1, 'rgba(245,245,247,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 512, 512);
    g.strokeStyle = 'rgba(110,110,115,0.12)'; g.lineWidth = 2;
    for (let r = 48; r < 256; r += 48) { g.beginPath(); g.arc(256, 256, r, 0, 7); g.stroke(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }, []);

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
      <mesh rotation-x={-Math.PI / 2} visible={space !== 'body'}>
        <circleGeometry args={[3.2, 64]} />
        <meshBasicMaterial map={floorTex} transparent />
      </mesh>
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
