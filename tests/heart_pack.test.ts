// The packed heart (heart_mesh.mo.bin) decodes back to the same mesh the tests and tools use (tools/data/heart_mesh.bin).
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { unpackHeart } from '../src/heart/HeartSim';

describe('packed heart mesh', () => {
  it('decodes to the reference layout', async () => {
    await MeshoptDecoder.ready;
    const D = JSON.parse(readFileSync('public/models/heart_data.json', 'utf8'));
    const p = readFileSync('public/models/heart_mesh.mo.bin');
    const got = await unpackHeart(D, p.buffer.slice(p.byteOffset, p.byteOffset + p.byteLength));
    const r = gunzipSync(readFileSync('tools/data/heart_mesh.bin')); const ref = r.buffer.slice(r.byteOffset, r.byteOffset + r.byteLength);
    expect(got.byteLength).toBe(ref.byteLength);
    const N = D.mesh.normal, V = D.mesh.vsd, [pv, pn, pa, pf, pao] = N.parts;
    const a = new Float32Array(got, pv[0], N.nv * 3), b = new Float32Array(ref, pv[0], N.nv * 3);
    let worst = 0; for (let i = 0; i < a.length; i++) worst = Math.max(worst, Math.abs(a[i] - b[i]));
    expect(worst).toBeLessThan(2e-5);   // 16-bit steps: well under 0.01 mm at 8 mm per unit
    const same = (off: number, len: number) => expect(Buffer.compare(Buffer.from(got, off, len), Buffer.from(ref, off, len))).toBe(0);
    same(pn[0], pn[1]); same(pa[0], pa[1]); same(pao[0], pao[1]);
    // the index codec may start a triangle at another corner (same winding): compare triangles that way
    const tris = (buf: ArrayBuffer, off: number, nf: number) => { const f = new Uint32Array(buf, off, nf * 3), o: string[] = [];
      for (let t = 0; t < nf; t++) { const v = [f[t * 3], f[t * 3 + 1], f[t * 3 + 2]], m = v.indexOf(Math.min(...v)); o.push(`${v[m]},${v[(m + 1) % 3]},${v[(m + 2) % 3]}`); } return o; };
    expect(tris(got, pf[0], N.nf)).toEqual(tris(ref, pf[0], N.nf));
    expect(tris(got, V.parts[3][0], V.nf)).toEqual(tris(ref, V.parts[3][0], V.nf));
  });
});
