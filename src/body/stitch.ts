/** The skin model's face is several separate pieces whose edges don't quite meet (thin cracks above the brows).
 *  Close them: every open edge vertex in the region is moved halfway to the nearest open edge vertex of a
 *  different piece, when that one is close. Holes inside one piece (mouth, nostrils) are left alone. */
export function stitchPieces(pos: Float32Array, index: ArrayLike<number>, inRegion: (x: number, y: number, z: number) => boolean, maxGap = 0.006): number {
  const tris: number[] = [];
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t], b = index[t + 1], c = index[t + 2];
    if (inRegion(pos[a * 3], pos[a * 3 + 1], pos[a * 3 + 2]) || inRegion(pos[b * 3], pos[b * 3 + 1], pos[b * 3 + 2]) || inRegion(pos[c * 3], pos[c * 3 + 1], pos[c * 3 + 2])) tris.push(t);
  }
  // open edges (used by one triangle) and the pieces (connected triangles)
  const edges = new Map<number, number>(), nv = pos.length / 3;
  const key = (a: number, b: number) => (a < b ? a * nv + b : b * nv + a);
  const parent = new Map<number, number>();
  const find = (x: number): number => { let r = x; while (parent.get(r) !== r) r = parent.get(r)!; while (parent.get(x) !== r) { const n = parent.get(x)!; parent.set(x, r); x = n; } return r; };
  for (const t of tris) {
    const v = [index[t], index[t + 1], index[t + 2]];
    for (const x of v) if (!parent.has(x)) parent.set(x, x);
    const r = find(v[0]); for (const x of [v[1], v[2]]) { const s = find(x); if (s !== r) parent.set(s, r); }
    for (let i = 0; i < 3; i++) { const k = key(v[i], v[(i + 1) % 3]); edges.set(k, (edges.get(k) ?? 0) + 1); }
  }
  const open = new Set<number>();
  for (const [k, n] of edges) if (n === 1) { const a = Math.floor(k / nv), b = k - a * nv; open.add(a); open.add(b); }
  const list = [...open].filter((v) => inRegion(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]));
  const piece = list.map((v) => find(v));
  const moves: [number, number, number, number][] = [];
  for (let i = 0; i < list.length; i++) {
    const v = list[i]; let best = maxGap * maxGap, u = -1;
    for (let j = 0; j < list.length; j++) {
      if (piece[j] === piece[i]) continue;
      const w = list[j], dx = pos[w * 3] - pos[v * 3], dy = pos[w * 3 + 1] - pos[v * 3 + 1], dz = pos[w * 3 + 2] - pos[v * 3 + 2], d = dx * dx + dy * dy + dz * dz;
      if (d > 1e-12 && d < best) { best = d; u = w; }
    }
    if (u >= 0) moves.push([v, (pos[v * 3] + pos[u * 3]) / 2, (pos[v * 3 + 1] + pos[u * 3 + 1]) / 2, (pos[v * 3 + 2] + pos[u * 3 + 2]) / 2]);
  }
  for (const [v, x, y, z] of moves) { pos[v * 3] = x; pos[v * 3 + 1] = y; pos[v * 3 + 2] = z; }
  return moves.length;
}
