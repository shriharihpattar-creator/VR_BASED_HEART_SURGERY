// Bakes the Surgical Suite's static lighting per vertex: ambient occlusion + light from the ceiling area lights
// (laminar canopy, troffers, scrub-room and corridor panels) with ray-traced shadows, plus a small uniform bounce term.
// Output per variant: public/models/suite/bake-<variant>.bin (gzip; 2 bytes per vertex: AO, light/2) and a .json
// manifest with the vertex count of every material, which the app checks before using the bake.
// Usage: node tools/bake_suite.mjs   (deterministic: same geometry → same bytes)
import { mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { AREA_LIGHTS, EMISSIVE, MATERIALS, TRANSPARENT, VARIANTS, buildSuite, mergeSuite, vertexCounts } from '../src/surgical-suite/environment/theatre.js';

const AO_RAYS = 24, AO_MAX = 0.9, LIGHT_SAMPLES = 6, BOUNCE = 0.16, GI_RANGE = 2;
const OUT = 'public/models/suite/';
mkdirSync(OUT, { recursive: true });

// deterministic low-discrepancy samples (Hammersley) for the hemisphere and the light rectangles
const radInv = (i) => { let b = i; b = ((b << 16) | (b >>> 16)) >>> 0; b = (((b & 0x55555555) << 1) | ((b & 0xaaaaaaaa) >>> 1)) >>> 0; b = (((b & 0x33333333) << 2) | ((b & 0xcccccccc) >>> 2)) >>> 0; b = (((b & 0x0f0f0f0f) << 4) | ((b & 0xf0f0f0f0) >>> 4)) >>> 0; b = (((b & 0x00ff00ff) << 8) | ((b & 0xff00ff00) >>> 8)) >>> 0; return b / 4294967296; };
const HEMI = Array.from({ length: AO_RAYS }, (_, i) => { const u = (i + 0.5) / AO_RAYS, v = radInv(i + 1); const r = Math.sqrt(u), phi = 2 * Math.PI * v; return [r * Math.cos(phi), Math.sqrt(1 - u), r * Math.sin(phi)]; });
const RECT = Array.from({ length: LIGHT_SAMPLES }, (_, i) => [(i + 0.5) / LIGHT_SAMPLES - 0.5, radInv(i + 1) - 0.5]);

for (const variant of VARIANTS) {
  const t0 = Date.now();
  const merged = mergeSuite(buildSuite(variant).parts);
  const keys = MATERIALS.filter((k) => merged[k]);
  const occ = mergeGeometries(keys.filter((k) => !TRANSPARENT.has(k) && !EMISSIVE.has(k)).map((k) => { const g = merged[k].clone(); for (const a of Object.keys(g.attributes)) if (a !== 'position') g.deleteAttribute(a); return g; }), false);
  const bvh = new MeshBVH(occ);
  const ray = new THREE.Ray(), n = new THREE.Vector3(), p = new THREE.Vector3(), t = new THREE.Vector3(), bt = new THREE.Vector3(), d = new THREE.Vector3();
  const counts = vertexCounts(merged);
  const total = keys.reduce((a, k) => a + counts[k], 0);
  const out = new Uint8Array(total * 2);
  let o = 0, hits = 0, rays = 0;
  for (const k of keys) {
    const P = merged[k].getAttribute('position'), N = merged[k].getAttribute('normal');
    for (let i = 0; i < P.count; i++, o++) {
      p.fromBufferAttribute(P, i); n.fromBufferAttribute(N, i).normalize();
      const origin = p.clone().addScaledVector(n, 0.004);
      // tangent frame for the hemisphere
      t.set(Math.abs(n.x) < 0.9 ? 1 : 0, Math.abs(n.x) < 0.9 ? 0 : 1, 0).cross(n).normalize(); bt.crossVectors(n, t);
      let occl = 0;
      for (const [hx, hy, hz] of HEMI) {
        d.set(0, 0, 0).addScaledVector(t, hx).addScaledVector(n, hy).addScaledVector(bt, hz).normalize();
        ray.set(origin, d); rays++;
        const h = bvh.raycastFirst(ray, THREE.DoubleSide, 0, AO_MAX);
        if (h) { hits++; occl += 1 - h.distance / AO_MAX; }
      }
      const ao = 1 - occl / AO_RAYS;
      let E = 0;
      for (const L of AREA_LIGHTS) {
        const area = L.s[0] * L.s[1];
        for (const [sx, sz] of RECT) {
          d.set(L.c[0] + sx * L.s[0] - origin.x, L.c[1] - 0.01 - origin.y, L.c[2] + sz * L.s[1] - origin.z);
          const dist = d.length(); d.multiplyScalar(1 / dist);
          const cv = n.dot(d), cl = d.y; // light faces down: cos at the light = dir.y
          if (cv <= 0 || cl <= 0) continue;
          ray.set(origin, d); rays++;
          if (bvh.raycastFirst(ray, THREE.DoubleSide, 0, dist - 0.02)) continue;
          E += (L.L * area / LIGHT_SAMPLES) * cv * cl / (dist * dist) / Math.PI * 3.2;
        }
      }
      const gi = E + BOUNCE * ao;
      out[o * 2] = Math.round(Math.max(0, Math.min(1, ao)) * 255);
      out[o * 2 + 1] = Math.round(Math.max(0, Math.min(1, gi / GI_RANGE)) * 255);
    }
  }
  const gz = gzipSync(Buffer.from(out), { level: 9 });
  writeFileSync(`${OUT}bake-${variant}.bin`, gz);
  const manifest = { v: 1, variant, keys, counts: keys.map((k) => counts[k]), giRange: GI_RANGE, sha256: createHash('sha256').update(gz).digest('hex') };
  writeFileSync(`${OUT}bake-${variant}.json`, JSON.stringify(manifest));
  console.log(`${variant}: ${total} vertices, ${rays} rays (${(hits / rays * 100).toFixed(0)}% AO hits), ${(gz.length / 1024).toFixed(0)} KiB, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}
