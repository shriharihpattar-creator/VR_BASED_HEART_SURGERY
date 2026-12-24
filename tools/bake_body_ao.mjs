// Bakes ambient occlusion for the body's muscle layer (public/models/body/muscles.ao.bin: one byte per vertex,
// 255 = open). The muscles are first thickened exactly as BodyScene does (an athlete's build), so the grooves
// between them come out dark: that is what makes each muscle read as its own shape.
// Usage: node tools/bake_body_ao.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { bulkField } from '../src/body/bulk.js';

const dir = 'public/models/body/';
const idx = JSON.parse(readFileSync(dir + 'body.json', 'utf8'));
const info = idx.layers.muscles;
let raw = readFileSync(dir + 'muscles.bin'); if (raw[0] === 0x1f && raw[1] === 0x8b) raw = gunzipSync(raw);
const buf = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
const [pq, pn, pp, pf] = info.parts, nv = info.nv;
const q = new Uint16Array(buf, pq[0], nv * 3), nrm = new Int8Array(buf, pn[0], nv * 4), part = new Uint16Array(buf, pp[0], nv);
const index = info.idx32 ? new Uint32Array(buf, pf[0], info.nf * 3) : new Uint16Array(buf, pf[0], info.nf * 3);
const sp = info.hi.map((h, i) => (h - info.lo[i]) / 65535);
const base = new Float32Array(nv * 3); for (let i = 0; i < nv * 3; i++) base[i] = info.lo[i % 3] + q[i] * sp[i % 3];
const bulk = bulkField(base, part, info.partsInfo.map((p) => p.n));
const pos = new Float32Array(nv * 3), N = new Float32Array(nv * 3);
for (let i = 0; i < nv; i++) {
  let nx = nrm[i * 4] / 127, ny = nrm[i * 4 + 1] / 127, nz = nrm[i * 4 + 2] / 127; const L = Math.hypot(nx, ny, nz) || 1; nx /= L; ny /= L; nz /= L;
  const b = bulk[i];
  pos[i * 3] = info.lo[0] + q[i * 3] * sp[0] + nx * b; pos[i * 3 + 1] = info.lo[1] + q[i * 3 + 1] * sp[1] + ny * b; pos[i * 3 + 2] = info.lo[2] + q[i * 3 + 2] * sp[2] + nz * b;
  N[i * 3] = nx; N[i * 3 + 1] = ny; N[i * 3 + 2] = nz;
}
const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(new THREE.BufferAttribute(new Uint32Array(index), 1));
const bvh = new MeshBVH(g);
const K = 14, MAXD = 0.022, ray = new THREE.Ray(), o = new THREE.Vector3(), d = new THREE.Vector3(), t = new THREE.Vector3(), b2 = new THREE.Vector3();
// fixed cosine-weighted directions around +z, rotated onto each normal
const dirs = []; for (let k = 0; k < K; k++) { const u = (k + 0.5) / K, a = k * 2.39996; const r = Math.sqrt(u); dirs.push([r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - u)]); }
const ao = new Uint8Array(nv); const t0 = Date.now();
for (let i = 0; i < nv; i++) {
  const n = new THREE.Vector3(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]);
  t.set(Math.abs(n.x) < 0.9 ? 1 : 0, Math.abs(n.x) < 0.9 ? 0 : 1, 0).cross(n).normalize(); b2.crossVectors(n, t);
  o.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]).addScaledVector(n, 0.0015);
  let occ = 0;
  for (const [x, y, z] of dirs) {
    d.set(0, 0, 0).addScaledVector(t, x).addScaledVector(b2, y).addScaledVector(n, z).normalize();
    ray.set(o, d); const hit = bvh.raycastFirst(ray, THREE.DoubleSide);
    if (hit && hit.distance < MAXD) occ += 1 - hit.distance / MAXD;
  }
  ao[i] = Math.round(255 * Math.max(0, 1 - occ / K));
  if (i % 40000 === 0) console.log(i, nv, ((Date.now() - t0) / 1000).toFixed(1) + 's');
}
writeFileSync(dir + 'muscles.ao.bin', gzipSync(Buffer.from(ao), { level: 9 }));
let s = 0; for (const v of ao) s += v; console.log('done', ((Date.now() - t0) / 1000).toFixed(1) + 's', 'mean', (s / nv).toFixed(1));
