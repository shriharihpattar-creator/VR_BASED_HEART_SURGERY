// Theatre materials: physically based, with small procedural textures generated here (seeded, so they are the same
// every time, and ours, so no licence applies): speckled sheet vinyl, HPL wall panels, ceiling tiles, brushed steel,
// woven drape fabric, perforated canopy diffuser and the LED field of the surgical lights.
// Every material reads the per-vertex bake (AO + ceiling light) through `aBake`.
import * as THREE from 'three';
import { pbr, type Maps } from '../../app/pbr';
import { mulberry32 } from '../physiology/prng';

type Tex = { map?: THREE.Texture; normalMap?: THREE.Texture; roughnessMap?: THREE.Texture };

function canvas(size: number) { const c = document.createElement('canvas'); c.width = c.height = size; return { c, g: c.getContext('2d')! }; }
function tex(c: HTMLCanvasElement, srgb: boolean, repeat = 1) {
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
}
/** A tangent-space normal map from a height function sampled on a size×size grid (wraps). */
function normalFrom(h: Float32Array, size: number, strength: number) {
  const { c, g } = canvas(size); const img = g.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const hx = h[y * size + ((x + 1) % size)] - h[y * size + ((x - 1 + size) % size)];
    const hy = h[((y + 1) % size) * size + x] - h[((y - 1 + size) % size) * size + x];
    let nx = -hx * strength, ny = -hy * strength, nz = 1; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const i = (y * size + x) * 4; img.data[i] = (nx * 0.5 + 0.5) * 255; img.data[i + 1] = (ny * 0.5 + 0.5) * 255; img.data[i + 2] = nz * 255; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0); return c;
}
function vinyl(): Tex {   // speckled homogeneous sheet vinyl, about 1 m per tile of texture
  const S = 256, { c, g } = canvas(S); const r = mulberry32(11);
  g.fillStyle = '#c6cfd3'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 2600; i++) { const v = r(); g.fillStyle = v < 0.5 ? 'rgba(120,135,145,0.35)' : v < 0.8 ? 'rgba(235,240,242,0.5)' : 'rgba(80,110,130,0.35)'; const s = 0.6 + r() * 1.6; g.fillRect(r() * S, r() * S, s, s); }
  return { map: tex(c, true) };
}
function hpl(): Tex {     // HPL wall cladding: near-white with a faint fibre texture
  const S = 128, { c, g } = canvas(S); const r = mulberry32(21);
  g.fillStyle = '#e9eef0'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(200,210,215,${0.15 + r() * 0.2})`; g.fillRect(r() * S, r() * S, 1, 1); }
  return { map: tex(c, true, 1) };
}
function ceilingTiles(): Tex {   // 600 mm clean-room ceiling tiles
  const S = 256, { c, g } = canvas(S);
  g.fillStyle = '#f1f3f4'; g.fillRect(0, 0, S, S);
  g.strokeStyle = '#c9cfd4'; g.lineWidth = 3; g.strokeRect(0, 0, S, S);
  const t = tex(c, true); t.repeat.set(1 / 0.6, 1 / 0.6); return { map: t };
}
function weave(): Tex {          // drape fabric weave
  const S = 64, h = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) h[y * S + x] = 0.5 + 0.25 * Math.sin((x / S) * Math.PI * 16) * Math.sign(Math.sin((y / S) * Math.PI * 16)) + 0.25 * Math.sin((y / S) * Math.PI * 16);
  const n = tex(normalFrom(h, S, 1.0), false); n.repeat.set(40, 40); return { normalMap: n };
}
function perforated(): Tex {
  const S = 128, { c, g } = canvas(S);
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, S, S); g.fillStyle = '#d7dde2';
  for (let y = 4; y < S; y += 8) for (let x = 4; x < S; x += 8) { g.beginPath(); g.arc(x, y, 1.6, 0, Math.PI * 2); g.fill(); }
  const t = tex(c, true); t.repeat.set(3, 3); return { map: t };
}
function ledField(): Tex {
  const S = 256, { c, g } = canvas(S);
  g.fillStyle = '#d8dbe0'; g.fillRect(0, 0, S, S);
  for (let ring = 0; ring < 5; ring++) { const n = 6 + ring * 7, R = 18 + ring * 22; for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; g.fillStyle = '#ffffff'; g.beginPath(); g.arc(S / 2 + Math.cos(a) * R, S / 2 + Math.sin(a) * R, 6, 0, Math.PI * 2); g.fill(); } }
  const t = tex(c, true); t.repeat.set(3.5, 3.5); t.offset.set(0.5, 0.5); return { map: t };
}

/** Bake hook: multiply indirect light by the baked AO and add the baked ceiling light (cool white). */
function withBake<M extends THREE.Material>(m: M, gi: { value: number }): M {
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    prev?.call(m, sh, r);
    sh.uniforms.uBakeGI = gi;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aBake; varying vec2 vBake;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBake = aBake;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vBake; uniform float uBakeGI;')
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
        irradiance = irradiance * vBake.x + vec3(0.94, 0.97, 1.0) * vBake.y * uBakeGI;
        #if defined( USE_ENVMAP ) || defined( USE_LIGHT_PROBES )
        iblIrradiance *= vBake.x;
        #endif
        #if defined( RE_IndirectSpecular )
        radiance *= mix(1.0, vBake.x, 0.85);
        #endif`);
  };
  m.customProgramCacheKey = () => 'bake1';
  return m;
}

export interface TheatreMaterials { byKey: Record<string, THREE.Material>; bakeGI: { value: number }; dispose(): void }

export function theatreMaterials(): TheatreMaterials {
  const bakeGI = { value: 2.0 }; // giRange from the bake manifest
  const t = { floor: vinyl(), wall: hpl(), ceiling: ceilingTiles(), drape: weave(), canopy: perforated(), led: ledField() };
  const phys = (o: THREE.MeshPhysicalMaterialParameters) => withBake(new THREE.MeshPhysicalMaterial(o), bakeGI);
  const std = (o: THREE.MeshStandardMaterialParameters) => withBake(new THREE.MeshStandardMaterial(o), bakeGI);
  const D = THREE.DoubleSide;
  // relief and roughness maps on every surface (roughness 1 × the map); `n`: how strong the relief is
  const S = (k: Parameters<typeof pbr>[0], n = 0.4): Maps & { roughness: number; normalScale: THREE.Vector2 } => ({ ...pbr(k), roughness: 1, normalScale: new THREE.Vector2(n, n) });
  const byKey: Record<string, THREE.Material> = {
    floor: phys({ color: '#ffffff', map: t.floor.map, ...S('vinyl', 0.3), clearcoat: 0.3, clearcoatRoughness: 0.28 }),
    wall: std({ color: '#ffffff', ...t.wall, ...S('wall', 0.3) }),
    ceiling: std({ color: '#ffffff', ...t.ceiling, ...S('cloth', 0.25), side: D }),
    canopy: std({ color: '#ffffff', ...t.canopy, emissive: '#f4f8ff', emissiveIntensity: 1.15, roughness: 0.9, side: D }),
    lampFace: std({ color: '#ffffff', ...t.led, emissive: '#fff6ea', emissiveMap: t.led.map, emissiveIntensity: 3.6, roughness: 0.3 }),
    steel: phys({ color: '#d3d8dc', metalness: 1, ...S('brushed', 0.35), anisotropy: 0.7, side: D }),
    steelDark: phys({ color: '#9aa1a8', metalness: 1, ...S('brushed', 0.45), anisotropy: 0.4, side: D }),
    white: phys({ color: '#f3f4f5', ...S('powderCoat'), clearcoat: 0.25, clearcoatRoughness: 0.35, side: D }),
    offWhite: phys({ color: '#e3e6e9', ...S('plastic'), clearcoat: 0.1, side: D }),
    grey: std({ color: '#a9afb5', ...S('plastic', 0.55), side: D }),
    graphite: std({ color: '#3d434a', ...S('plastic', 0.6), side: D }),
    black: std({ color: '#151719', ...S('plastic', 0.4) }),
    rubber: std({ color: '#222426', ...S('rubber', 0.8) }),
    drape: phys({ color: '#4d7a93', roughness: 1, roughnessMap: pbr('cloth').roughnessMap, sheen: 0.5, sheenRoughness: 0.7, sheenColor: new THREE.Color('#9cc3dc'), ...t.drape, normalScale: new THREE.Vector2(0.18, 0.18), side: D }),
    gelPad: phys({ color: '#2b3036', ...S('rubber', 0.35), clearcoat: 0.3, clearcoatRoughness: 0.5 }),
    screen: phys({ color: '#0a0c0f', ...S('glassFront', 0.1), clearcoat: 1, clearcoatRoughness: 0.05, side: D }),
    red: phys({ color: '#b3261e', ...S('powderCoat'), clearcoat: 0.3, clearcoatRoughness: 0.3 }),
    blueAccent: std({ color: '#2f6fb0', ...S('plastic', 0.5), side: D }),
    tubeRed: phys({ color: '#b2322a', roughness: 0.25, clearcoat: 0.6 }),
    tubeBlue: phys({ color: '#2c5aa0', roughness: 0.25, clearcoat: 0.6 }),
    apron: phys({ color: '#355e7d', roughness: 0.8, sheen: 0.4, sheenColor: new THREE.Color('#8fb3cc') }),
    wood: std({ color: '#9a7b5a', ...S('wood', 0.7) }),
    glass: phys({ color: '#dfeef5', roughness: 0.05, metalness: 0, transparent: true, opacity: 0.18, depthWrite: false, side: D }),
    bag: phys({ color: '#f2f6f8', roughness: 0.2, transparent: true, opacity: 0.45, depthWrite: false, side: D }),
  };
  return {
    byKey, bakeGI,
    dispose() { for (const m of Object.values(byKey)) m.dispose(); for (const x of Object.values(t)) for (const tx of Object.values(x)) (tx as THREE.Texture).dispose(); },
  };
}
