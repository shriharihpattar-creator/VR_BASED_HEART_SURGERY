// Low-detail index buffers for the body layers (used on the Quest, with the Light setting, or when frames run slow).
// Each layer keeps its vertices; only the triangle list is simplified (meshoptimizer), so part picking still works.
// Usage: node tools/make_lods.mjs   (after tools/build_body.py; rewrites public/models/body/body.json)
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { MeshoptSimplifier } from 'meshoptimizer';

const dir = 'public/models/body/';
const idx = JSON.parse(readFileSync(dir + 'body.json', 'utf8'));
const RATIO = { skin: 0.5, skeleton: 0.14, muscles: 0.18, organs: 0.25, brain: 0.25 };
await MeshoptSimplifier.ready;
for (const [name, info] of Object.entries(idx.layers)) {
  let raw = readFileSync(dir + name + '.bin'); if (raw[0] === 0x1f && raw[1] === 0x8b) raw = gunzipSync(raw);
  const buf = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
  const [pq, , , pf] = info.parts;
  const q = new Uint16Array(buf, pq[0], info.nv * 3);
  const pos = new Float32Array(info.nv * 3); const sp = info.hi.map((h, i) => (h - info.lo[i]) / 65535);
  for (let i = 0; i < info.nv; i++) for (let k = 0; k < 3; k++) pos[i * 3 + k] = info.lo[k] + q[i * 3 + k] * sp[k];
  const index = new Uint32Array(info.idx32 ? new Uint32Array(buf, pf[0], info.nf * 3) : new Uint16Array(buf, pf[0], info.nf * 3));
  const target = Math.floor((index.length * (RATIO[name] ?? 0.3)) / 3) * 3;
  const [lo, err] = MeshoptSimplifier.simplify(index, pos, 3, target, 0.01, ['LockBorder']);
  const out = info.nv > 65535 ? new Uint32Array(lo) : new Uint16Array(lo);
  writeFileSync(dir + name + '.lo.bin', gzipSync(Buffer.from(out.buffer, out.byteOffset, out.byteLength), { level: 9 }));
  info.loNf = lo.length / 3;
  console.log(`${name}: ${info.nf} -> ${info.loNf} triangles (error ${err.toFixed(4)})`);
}
writeFileSync(dir + 'body.json', JSON.stringify(idx));

// the heart muscle seen small inside the body: about a quarter of its triangles
{
  const D = JSON.parse(readFileSync('public/models/heart_data.json', 'utf8'));
  let raw = readFileSync('public/models/heart_mesh.bin'); if (raw[0] === 0x1f && raw[1] === 0x8b) raw = gunzipSync(raw);
  const buf = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
  const info = D.mesh.normal; const [pv, , , pf] = info.parts;
  const pos = new Float32Array(buf, pv[0], info.nv * 3);
  const index = new Uint32Array(info.idx32 ? new Uint32Array(buf, pf[0], info.nf * 3) : new Uint16Array(buf, pf[0], info.nf * 3));
  const [lo, err] = MeshoptSimplifier.simplify(index, pos, 3, Math.floor(index.length * 0.25 / 3) * 3, 0.01, ['LockBorder']);
  const out = info.nv > 65535 ? new Uint32Array(lo) : new Uint16Array(lo);
  writeFileSync('public/models/heart_mesh.lo.bin', gzipSync(Buffer.from(out.buffer, out.byteOffset, out.byteLength), { level: 9 }));
  console.log(`heart: ${info.nf} -> ${lo.length / 3} triangles (error ${err.toFixed(4)}); set D.mesh.normal.loNf`);
  info.loNf = lo.length / 3;
  writeFileSync('public/models/heart_data.json', JSON.stringify(D));
}
