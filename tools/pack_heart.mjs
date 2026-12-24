// Packs the heart mesh for the web. Input: tools/data/heart_mesh.bin (tools/build_real_heart.py's output, moved there: float
// positions, two 32-bit triangle lists). It
//  1. reorders vertices and triangles for the GPU cache (meshoptimizer), and writes that as tools/data/heart_mesh.bin
//     (same byte layout as before; the tests read it),
//  2. writes public/models/heart_mesh.mo.bin: meshoptimizer vertex and index codecs + gzip, positions as 16-bit steps
//     of the bounding box (about 0.02 mm). The VSD variant is stored as the few triangles it removes.
//     The page (loadHeart) decodes it back into the same byte layout, so heart_data.json's offsets still apply.
//  3. rebuilds public/models/heart_mesh.lo.bin (a quarter of the triangles) for the new vertex order.
// Usage: node tools/pack_heart.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { MeshoptEncoder as E, MeshoptSimplifier } from 'meshoptimizer';

await E.ready; await MeshoptSimplifier.ready;
const DJ = 'public/models/heart_data.json';
let Dtext = readFileSync(DJ, 'utf8'); const D = JSON.parse(Dtext);
let raw = readFileSync('tools/data/heart_mesh.bin'); if (raw[0] === 0x1f && raw[1] === 0x8b) raw = gunzipSync(raw);
const src = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
const N = D.mesh.normal, V = D.mesh.vsd, nv = N.nv;
const [pv, pn, pa, pfN, pao] = N.parts, pfV = V.parts[3];
for (let k = 0; k < 3; k++) if (V.parts[k][0] !== N.parts[k][0]) throw new Error('vsd must share the vertices');
const fnOld = new Uint32Array(src, pfN[0], N.nf * 3), fvOld = new Uint32Array(src, pfV[0], V.nf * 3);
const key = (a, i) => { const t = [a[i], a[i + 1], a[i + 2]], m = t.indexOf(Math.min(...t)); return t[m] + ',' + t[(m + 1) % 3] + ',' + t[(m + 2) % 3]; };

// 1. reorder
const fn = new Uint32Array(fnOld); const [remap0] = E.reorderMesh(fn, true, false);
const remap = new Uint32Array(remap0); let next = 0; for (const r of remap) if (r !== 0xffffffff) next = Math.max(next, r + 1);
for (let i = 0; i < nv; i++) if (remap[i] === 0xffffffff) remap[i] = next++;   // vertices only the VSD variant uses
const fvR = fvOld.map((v) => remap[v]); const vsdKeys = new Set(); for (let i = 0; i < fvR.length; i += 3) vsdKeys.add(key(fvR, i));
const removed = []; for (let t = 0; t < N.nf; t++) if (!vsdKeys.has(key(fn, t * 3))) removed.push(t);
if (N.nf - removed.length !== V.nf) throw new Error('the VSD variant adds triangles: store them too');
const fv = new Uint32Array(V.nf * 3); { const rs = new Set(removed); let o = 0; for (let t = 0; t < N.nf; t++) if (!rs.has(t)) { fv.set(fn.subarray(t * 3, t * 3 + 3), o); o += 3; } }
const out = new ArrayBuffer(src.byteLength); new Uint8Array(out).set(new Uint8Array(src));
const perm = (bytesPer, off) => { const s = new Uint8Array(src, off, nv * bytesPer), d = new Uint8Array(out, off, nv * bytesPer); for (let i = 0; i < nv; i++) d.set(s.subarray(i * bytesPer, (i + 1) * bytesPer), remap[i] * bytesPer); };
perm(12, pv[0]); perm(3, pn[0]); perm(4, pa[0]); perm(1, pao[0]);
new Uint32Array(out, pfN[0], fn.length).set(fn); new Uint32Array(out, pfV[0], fv.length).set(fv);
writeFileSync('tools/data/heart_mesh.bin', gzipSync(Buffer.from(out), { level: 9 }));

// 2. pack
const pos = new Float32Array(out, pv[0], nv * 3), nrm = new Uint8Array(out, pn[0], nv * 3), att = new Uint8Array(out, pa[0], nv * 4), ao = new Uint8Array(out, pao[0], nv);
const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
for (let i = 0; i < nv; i++) for (let k = 0; k < 3; k++) { const v = pos[i * 3 + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
const P = new Uint16Array(nv * 4), A = new Uint8Array(nv * 8);
for (let i = 0; i < nv; i++) {
  for (let k = 0; k < 3; k++) P[i * 4 + k] = Math.round(((pos[i * 3 + k] - lo[k]) / (hi[k] - lo[k])) * 65535);
  A.set(nrm.subarray(i * 3, i * 3 + 3), i * 8); A[i * 8 + 3] = ao[i]; A.set(att.subarray(i * 4, i * 4 + 4), i * 8 + 4);
}
const u8 = (a) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
const blocks = [
  ['P', E.encodeVertexBufferLevel(u8(P), nv, 8, 3, 1), nv, 8],
  ['A', E.encodeVertexBufferLevel(A, nv, 8, 3, 1), nv, 8],
  ['F', E.encodeIndexBuffer(u8(fn), fn.length, 4), fn.length, 4],
  ['R', u8(new Uint32Array(removed)), removed.length, 4],
];
let off = 0; const meta = { v: 1, nv, lo, hi, size: out.byteLength, blocks: blocks.map(([name, b, count, size]) => { const m = { name, off, len: b.length, count, size }; off += b.length; return m; }) };
const head = Buffer.from(JSON.stringify(meta)); const pad = (4 - ((8 + head.length) % 4)) % 4;
const file = Buffer.concat([Buffer.from('CVMO'), Buffer.from(new Uint32Array([head.length + pad]).buffer), head, Buffer.alloc(pad, 32), ...blocks.map((b) => Buffer.from(b[1]))]);
const gz = gzipSync(file, { level: 9 });
writeFileSync('public/models/heart_mesh.mo.bin', gz);
console.log('raw', out.byteLength, '-> meshopt', file.length, '-> gz', gz.length, blocks.map((b) => b[0] + ':' + b[1].length).join(' '));

// 3. low detail
const [loIdx, err] = MeshoptSimplifier.simplify(fn, pos, 3, Math.floor((fn.length * 0.25) / 3) * 3, 0.01, ['LockBorder']);
writeFileSync('public/models/heart_mesh.lo.bin', gzipSync(Buffer.from(new Uint32Array(loIdx).buffer), { level: 9 }));
Dtext = Dtext.replace(/"loNf":\d+/, `"loNf":${loIdx.length / 3}`); writeFileSync(DJ, Dtext);
console.log(`low detail: ${N.nf} -> ${loIdx.length / 3} triangles (error ${err.toFixed(4)})`);
