// Surface maps for physically based materials: relief (normal) and roughness, drawn here from seeded noise, so they are
// ours (no licence), the same every time and need no download. Used by the theatre, the instruments and the cloth.
import * as THREE from 'three';

const rnd = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/** Tiling value noise in 0..1: `cells` per tile, `oct` octaves; `sx` stretches it along x (brushed metal). */
function field(S: number, seed: number, cells: number, oct: number, sx = 1): Float32Array {
  const out = new Float32Array(S * S); let amp = 1, sum = 0;
  for (let o = 0; o < oct; o++) {
    const cy = Math.min(S, cells << o), cx = Math.max(1, Math.round(cy / sx)), r = rnd(seed + o * 977), g = Float32Array.from({ length: cx * cy }, r);
    for (let y = 0; y < S; y++) {
      const v = (y / S) * cy, y0 = Math.floor(v), fy = v - y0, ty = fy * fy * (3 - 2 * fy), a = (y0 % cy) * cx, b = ((y0 + 1) % cy) * cx;
      for (let x = 0; x < S; x++) {
        const u = (x / S) * cx, x0 = Math.floor(u), fx = u - x0, tx = fx * fx * (3 - 2 * fx), i = x0 % cx, j = (x0 + 1) % cx;
        const p = g[a + i] + (g[a + j] - g[a + i]) * tx, q = g[b + i] + (g[b + j] - g[b + i]) * tx;
        out[y * S + x] += (p + (q - p) * ty) * amp;
      }
    }
    sum += amp; amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= sum;
  return out;
}

export interface Surface { cells: number; oct?: number; stretch?: number; relief: number; rough: [number, number]; smudge?: number; repeat?: number; size?: number; seed?: number }
export type Maps = { normalMap?: THREE.Texture; roughnessMap?: THREE.Texture };

/** Normal and roughness maps of one surface. `relief`: height of the grain; `rough`: the roughness range (use with
 *  material.roughness = 1); `smudge`: how much wiping marks and wear change the shine (0-1). */
export function surface(o: Surface): Maps {
  if (typeof document === 'undefined') return {};
  const S = o.size ?? 256, h = field(S, o.seed ?? 7, o.cells, o.oct ?? 3, o.stretch), wear = field(S, (o.seed ?? 7) + 501, 3, 4), k = o.smudge ?? 0.3;
  const make = (px: (i: number, x: number, y: number) => [number, number, number]) => {
    const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d')!, im = g.createImageData(S, S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = y * S + x, p = px(i, x, y); im.data[i * 4] = p[0] * 255; im.data[i * 4 + 1] = p[1] * 255; im.data[i * 4 + 2] = p[2] * 255; im.data[i * 4 + 3] = 255; }
    g.putImageData(im, 0, 0);
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.setScalar(o.repeat ?? 1); t.anisotropy = 8; return t;
  };
  const f = (o.relief * S) / 256;
  return {
    normalMap: make((_, x, y) => {
      const nx = (h[y * S + ((x + S - 1) % S)] - h[y * S + ((x + 1) % S)]) * f, ny = (h[((y + S - 1) % S) * S + x] - h[((y + 1) % S) * S + x]) * f, l = Math.hypot(nx, ny, 1);
      return [nx / l / 2 + 0.5, ny / l / 2 + 0.5, 1 / l / 2 + 0.5];
    }),
    roughnessMap: make((i) => { const v = h[i] * (1 - k) + Math.min(1, Math.max(0, (wear[i] - 0.3) * 2.5)) * k, r = o.rough[0] + (o.rough[1] - o.rough[0]) * v; return [1, r, 1]; }),
  };
}

/** The everyday surfaces of a theatre. `repeat` is tiles per metre where the UVs are in metres. */
export const SURFACES = {
  powderCoat: { cells: 64, oct: 2, relief: 1.1, rough: [0.34, 0.58], smudge: 0.45, repeat: 3, seed: 11 },     // painted metal: fine orange peel
  plastic: { cells: 96, oct: 1, relief: 0.9, rough: [0.4, 0.62], smudge: 0.4, repeat: 5, seed: 23 },          // moulded housing: spark-eroded grain
  rubber: { cells: 64, oct: 2, relief: 2.4, rough: [0.78, 1], smudge: 0.25, repeat: 8, seed: 37 },
  brushed: { cells: 128, oct: 2, stretch: 24, relief: 0.8, rough: [0.2, 0.46], smudge: 0.35, repeat: 3, seed: 41 },
  polished: { cells: 48, oct: 2, stretch: 6, relief: 0.35, rough: [0.12, 0.34], smudge: 0.6, repeat: 1, seed: 53 },   // instruments: polished, handled
  glassFront: { cells: 4, oct: 4, relief: 0.05, rough: [0.05, 0.22], smudge: 0.8, repeat: 1.5, seed: 67 },    // screens: finger marks
  vinyl: { cells: 40, oct: 3, relief: 1.2, rough: [0.3, 0.6], smudge: 0.6, repeat: 1, size: 512, seed: 71 },
  wall: { cells: 90, oct: 2, relief: 0.8, rough: [0.5, 0.72], smudge: 0.4, repeat: 1, size: 512, seed: 83 },
  wood: { cells: 64, oct: 3, stretch: 14, relief: 1.6, rough: [0.45, 0.75], smudge: 0.3, repeat: 1.5, seed: 97 },
  cloth: { cells: 80, oct: 2, relief: 1.8, rough: [0.82, 1], smudge: 0.3, repeat: 6, seed: 103 },
  latex: { cells: 40, oct: 3, relief: 1.0, rough: [0.34, 0.6], smudge: 0.4, repeat: 3, seed: 109 },
} satisfies Record<string, Surface>;
const made = new Map<string, Maps>();
/** One shared pair of maps per kind of surface. */
export const pbr = (k: keyof typeof SURFACES): Maps => { let m = made.get(k); if (!m) { m = surface(SURFACES[k] as Surface); made.set(k, m); } return m; };
