// Theatre clothing fitted to each person at load time, from their own body: a long-sleeved surgical gown (scrubbed
// staff), a gathered bouffant cap and a pleated mask with ear loops. The shapes are measured on the character's vertices
// in the bind pose, so they fit every head and body, and they are skinned to (or carried by) the same skeleton.
import * as THREE from 'three';

type Bones = Record<string, THREE.Bone>;
const V = THREE.Vector3;
const smooth = (a: number, b: number, x: number) => { const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const at = (o: THREE.Object3D) => o.getWorldPosition(new V());

/** World-space vertices (bind pose) of the meshes whose name or material matches. */
function verts(scene: THREE.Object3D, re: RegExp): THREE.Vector3[] {
  const out: THREE.Vector3[] = [];
  scene.traverse((o) => {
    const me = o as THREE.Mesh; if (!me.isMesh || !re.test(me.name + ' ' + (me.material as THREE.Material).name)) return;
    const p = me.geometry.getAttribute('position');
    for (let i = 0; i < p.count; i++) out.push(new V().fromBufferAttribute(p, i).applyMatrix4(me.matrixWorld));
  });
  return out;
}

/** A grid surface (rows × cols points) as a geometry; `closed` joins the last column to the first. */
function grid(rows: THREE.Vector3[][], closed: boolean, shade: (r: number, c: number) => number): THREE.BufferGeometry {
  const R = rows.length, C = rows[0].length, W = closed ? C + 1 : C;
  const pos: number[] = [], col: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let r = 0; r < R; r++) for (let c = 0; c < W; c++) {
    const p = rows[r][c % C], s = shade(r, c % C);
    pos.push(p.x, p.y, p.z); col.push(s, s, s); uv.push(c / (W - 1), r / (R - 1));
  }
  for (let r = 0; r + 1 < R; r++) for (let c = 0; c + 1 < W; c++) { const a = r * W + c, b = a + 1, d = a + W, e = d + 1; idx.push(a, b, d, b, e, d); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  if (closed) {      // same normal on both sides of the seam
    const n = g.getAttribute('normal') as THREE.BufferAttribute;
    for (let r = 0; r < R; r++) { const a = r * W, b = a + W - 1, v = new V().fromBufferAttribute(n, a).add(new V().fromBufferAttribute(n, b)).normalize(); n.setXYZ(a, v.x, v.y, v.z); n.setXYZ(b, v.x, v.y, v.z); }
  }
  return g;
}

let weave: THREE.Texture | null = null;
/** Fine non-woven fabric relief (drawn, not an image file), shared by all the cloth. */
function fabric(): THREE.Texture {
  if (weave) return weave;
  const N = 128, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d')!; const d = g.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const s = Math.sin((x * 12.9898 + y * 78.233) * 43758.5453), v = 150 + 40 * (s - Math.floor(s)) + 30 * Math.sin(x * Math.PI / 4) * Math.sin(y * Math.PI / 4), i = (y * N + x) * 4;
    d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255;
  }
  g.putImageData(d, 0, 0); weave = new THREE.CanvasTexture(c); weave.wrapS = weave.wrapT = THREE.RepeatWrapping; weave.repeat.set(14, 14); return weave;
}
export const cloth = (color: string, side: THREE.Side = THREE.DoubleSide) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.88, metalness: 0, side, vertexColors: true, bumpMap: typeof document === 'undefined' ? null : fabric(), bumpScale: 0.25, envMapIntensity: 0.45 });

/** Fill empty angular bins from their neighbours and smooth around the ring. */
function ringSmooth(a: number[], passes = 2): number[] {
  const n = a.length; let v = [...a];
  for (let k = 0; k < n && v.some((x) => !(x > 0)); k++) v = v.map((x, i) => (x > 0 ? x : Math.max(v[(i + 1) % n], v[(i + n - 1) % n])));
  for (let k = 0; k < passes; k++) v = v.map((x, i) => Math.max(x, (v[(i + n - 1) % n] + 2 * x + v[(i + 1) % n]) / 4));
  return v;
}

/* ------------------------------------------------------------------------------------------------ gown */
const SEG = 40;
export function gown(scene: THREE.Group, B: Bones, color: string): THREE.SkinnedMesh | null {
  let body: THREE.SkinnedMesh | null = null;
  scene.traverse((o) => { const s = o as THREE.SkinnedMesh; if (s.isSkinnedMesh && !body && /body/i.test((s.material as THREE.Material).name)) body = s; });
  const sk = body as THREE.SkinnedMesh | null;
  const need = ['spine_01', 'spine_02', 'spine_03', 'pelvis', 'calf_l', 'thigh_l', 'upperarm_l', 'lowerarm_l', 'hand_l', 'upperarm_r', 'lowerarm_r', 'hand_r', 'neck_01'];
  if (!sk || need.some((n) => !B[n])) return null;
  const bi = (n: string) => sk.skeleton.bones.findIndex((b) => b === B[n]);
  const suit = verts(scene, /casualsuit|scrubs/i), skin = verts(scene, /body/i);
  const pos: number[] = [], col: number[] = [], uv: number[] = [], nor: number[] = [], idx: number[] = [], si: number[] = [], sw: number[] = [];
  const add = (g: THREE.BufferGeometry, weigh: (p: THREE.Vector3) => [string, number][]) => {
    const base = pos.length / 3, p = g.getAttribute('position'), v = new V();
    pos.push(...(p.array as Float32Array)); col.push(...(g.getAttribute('color').array as Float32Array)); uv.push(...(g.getAttribute('uv').array as Float32Array)); nor.push(...(g.getAttribute('normal').array as Float32Array));
    for (const i of (g.index!.array as Uint16Array)) idx.push(base + i);
    for (let i = 0; i < p.count; i++) {
      const w = weigh(v.fromBufferAttribute(p, i)).filter(([, k]) => k > 0).slice(0, 4), sum = w.reduce((s, [, k]) => s + k, 0) || 1;
      for (let k = 0; k < 4; k++) { si.push(w[k] ? Math.max(0, bi(w[k][0])) : 0); sw.push(w[k] ? w[k][1] / sum : 0); }
    }
    g.dispose();
  };

  // body: from the chest to mid-calf. Each height takes the widest of the scrubs there and, below the waist, hangs
  // straight from the widest point above (cloth hangs, it does not follow the legs)
  const yP = at(B.pelvis).y, y1 = at(B.spine_01).y, y2 = at(B.spine_02).y, y3 = at(B.spine_03).y, yKnee = at(B.calf_l).y, sh = at(B.upperarm_l), shX = Math.abs(sh.x);
  const top = sh.y - 0.075, bottom = yKnee * 0.62, waist = (y1 + y2) / 2, zc = at(B.spine_02).z + 0.015;
  const torso = suit.filter((p) => Math.abs(p.x) < shX + 0.03);
  const ROWS = 34; const rows: THREE.Vector3[][] = [], fold: number[][] = [];
  let hang: number[] | null = null;
  for (let r = 0; r <= ROWS; r++) {
    const y = top + (bottom - top) * (r / ROWS);
    const bin = new Array<number>(SEG).fill(0);
    for (const p of torso) {
      if (Math.abs(p.y - y) > 0.028) continue;
      if (y > waist && Math.abs(p.x) > shX - 0.005) continue;                 // the arm holes belong to the sleeves
      const a = Math.atan2(p.x, p.z - zc), k = Math.round(((a / (Math.PI * 2) + 1) % 1) * SEG) % SEG, d = Math.hypot(p.x, p.z - zc);
      if (d > bin[k]) bin[k] = d;
    }
    let ring = ringSmooth(bin, 3);
    if (y < waist) { ring = hang ? ring.map((d, i) => Math.max(Math.min(d, hang![i] + 0.02), hang![i] - 0.0015)) : ring; hang = ring; }
    const low = smooth(waist, bottom, y) , f: number[] = [];
    const pts = ring.map((d, i) => {
      const a = (i / SEG) * Math.PI * 2;
      // folds: gathered at the tie, growing deeper towards the hem
      const w = Math.sin(a * 9 + 1.3 * Math.sin(a * 2)) * 0.55 + Math.sin(a * 17 + 2) * 0.25;
      const amp = y < waist ? 0.004 + 0.016 * low : 0.0035 * smooth(top, waist, y);
      const cinch = -0.006 * Math.exp(-(((y - waist) / 0.03) ** 2));
      f.push(w);
      const R = d + 0.013 + 0.03 * low + w * amp + cinch;
      return new V(Math.sin(a) * R, y, zc + Math.cos(a) * R);
    });
    rows.push(pts); fold.push(f);
  }
  add(grid(rows, true, (r, c) => { const y = rows[r][c].y; const tie = Math.abs(y - waist) < 0.012; return tie ? 0.72 : 0.94 + 0.12 * fold[r][c] * smooth(waist + 0.1, bottom, y); }), (p) => {
    if (p.y > y3) return [['spine_03', 1]];
    if (p.y > y2) { const k = (p.y - y2) / (y3 - y2); return [['spine_03', k], ['spine_02', 1 - k]]; }
    if (p.y > y1) { const k = (p.y - y1) / (y2 - y1); return [['spine_02', k], ['spine_01', 1 - k]]; }
    const k = smooth(yP, y1, p.y); return [['spine_01', k], ['pelvis', 1 - k]];
  });

  // sleeves: a tube round each arm, wide at the shoulder, with soft creases and a knitted cuff at the wrist
  for (const s of ['l', 'r']) {
    const S = at(B[`upperarm_${s}`]), E = at(B[`lowerarm_${s}`]), H = at(B[`hand_${s}`]);
    const L1 = S.distanceTo(E), L2 = E.distanceTo(H), L = L1 + L2, u1 = E.clone().sub(S).normalize(), u2 = H.clone().sub(E).normalize();
    const near = [...suit, ...skin].filter((p) => Math.sign(p.x) === Math.sign(S.x) && Math.abs(p.x) > shX - 0.03);
    const N = 26, C = 20, R2: THREE.Vector3[][] = [], crease: number[][] = [];
    const x0 = new V(0, 0, 1);
    // the arm's own thickness at a distance along it (scrubs sleeve included)
    const thick = (d: number) => {
      const c = d < L1 ? S.clone().addScaledVector(u1, d) : E.clone().addScaledVector(u2, d - L1), u = d < L1 ? u1 : u2;
      let m = 0; for (const p of near) { const q = p.clone().sub(c), al = q.dot(u); if (Math.abs(al) < 0.02) { const rr = q.addScaledVector(u, -al).length(); if (rr < 0.075 && rr > m) m = rr; } }
      return m;
    };
    const mid = thick(L1 * 0.72), wristR = Math.min(0.034, thick(L - 0.05) || 0.034);
    for (let r = 0; r <= N; r++) {
      const t = 0.1 + 0.93 * (r / N), d = t * L, k = smooth(L1 - 0.05, L1 + 0.05, d);
      const c = d < L1 ? S.clone().addScaledVector(u1, d) : E.clone().addScaledVector(u2, d - L1);
      const u = u1.clone().lerp(u2, k).normalize(), a1 = x0.clone().addScaledVector(u, -x0.dot(u)).normalize(), a2 = new V().crossVectors(u, a1);
      const m = d > L - 0.06 ? wristR : Math.min(thick(d), mid + 0.012);
      const cuff = smooth(L - 0.055, L - 0.035, d), row: THREE.Vector3[] = [], cr: number[] = [];
      for (let j = 0; j < C; j++) {
        const a = (j / C) * Math.PI * 2;
        const w = Math.sin(t * 46 + 1.7 * Math.sin(a + t * 9)) * 0.6 + Math.sin(a * 3 + t * 21) * 0.4, bend = Math.exp(-(((d - L1) / 0.09) ** 2));
        const rad = (r === 0 ? 0.8 : 1) * Math.max(m, 0.03) + (0.012 + 0.006 * (1 - t)) * (1 - cuff) + 0.003 * cuff + w * (0.0025 + 0.003 * bend) * (1 - cuff);
        cr.push(cuff > 0.5 ? (Math.floor(j * 2) % 2 ? -0.6 : 0.6) : w * (0.6 + bend));
        row.push(c.clone().addScaledVector(a1, Math.cos(a) * rad).addScaledVector(a2, Math.sin(a) * rad));
      }
      R2.push(row); crease.push(cr);
    }
    const g = grid(R2, true, (r, c) => (r / N > 0.93 ? 1.18 : 0.95 + 0.07 * crease[r][c]));
    add(g, (p) => {
      const d = p.clone().sub(S).dot(u1), k = smooth(L1 - 0.055, L1 + 0.055, p.distanceTo(S) < L1 ? d : L1 + p.clone().sub(E).dot(u2)), sh0 = 1 - smooth(0.0, 0.08, d);
      return [[`upperarm_${s}`, (1 - k) * (1 - sh0 * 0.4)], [`lowerarm_${s}`, k], [`clavicle_${s}`, sh0 * 0.4]];
    });
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4)); g.setIndex(idx);
  g.applyMatrix4(sk.matrixWorld.clone().invert());
  const me = new THREE.SkinnedMesh(g, cloth(color)); me.name = 'gown'; me.castShadow = true; me.receiveShadow = true; me.frustumCulled = false;
  me.position.copy(sk.position); me.quaternion.copy(sk.quaternion); me.scale.copy(sk.scale);
  sk.parent!.add(me); me.bind(sk.skeleton, sk.bindMatrix);
  return me;
}

/* ------------------------------------------------------------------------------------- cap and mask */
/** The head measured in the bind pose: distance of the skin from the head's vertical axis, by angle and height. */
function headOf(scene: THREE.Group) {
  const eyes = new THREE.Box3().setFromPoints(verts(scene, /high-poly/i)), brows = new THREE.Box3().setFromPoints(verts(scene, /eyebrow/i)), ears = new THREE.Box3().setFromPoints(verts(scene, /\.?ears/i)), lips = new THREE.Box3().setFromPoints(verts(scene, /lips/i));
  if (eyes.isEmpty() || brows.isEmpty() || ears.isEmpty() || lips.isEmpty()) return null;
  const eyeY = (eyes.min.y + eyes.max.y) / 2;
  const skin = verts(scene, /body|lips/i).filter((p) => p.y > lips.min.y - 0.09 && Math.abs(p.x) < 0.13);
  const topY = Math.max(...skin.map((p) => p.y)), z0 = (ears.min.z + ears.max.z) / 2 + 0.02;
  return { eyeY, eyes, brows, ears, lips, skin, topY, z0 };
}

export function capAndMask(scene: THREE.Group, B: Bones, capColor: string, maskColor: string): { mask: THREE.Object3D | null } {
  const h = headOf(scene); if (!h || !B.head) return { mask: null };
  scene.traverse((o) => { if ((o as THREE.Mesh).isMesh && /cap$|mask|loop/i.test(o.name) || /SurgicalMask|^Cap_|SurgicalCap/.test(((o as THREE.Mesh).material as THREE.Material | undefined)?.name ?? '')) o.visible = false; });

  // bouffant cap: directions from a centre inside the skull; elastic hem above the brows, over the tops of the ears and
  // round the nape; gathered folds that fade towards the crown
  const c0 = new V(0, h.eyeY + 0.02, h.z0 - 0.005), C = 72, R = 16;
  const hemY = (a: number) => {                                   // a: 0 front, ±π back
    const f = Math.cos(a), front = h.brows.max.y + 0.022, side = h.ears.max.y - 0.012, back = h.eyeY - 0.035;
    return f > 0 ? THREE.MathUtils.lerp(side, front, smooth(0.05, 0.8, f)) : THREE.MathUtils.lerp(side, back, smooth(0.0, 0.8, -f));
  };
  const A = 24, E = 10, reach: number[][] = Array.from({ length: E }, () => new Array<number>(A).fill(0));
  const lo = -0.7, hi = Math.PI / 2;
  for (const p of [...h.skin, ...verts(scene, /\.?ears/i)]) {
    const q = p.clone().sub(c0), d = q.length(), el = Math.asin(q.y / d), a = Math.atan2(q.x, q.z);
    const e = Math.round(((el - lo) / (hi - lo)) * (E - 1)); if (e < 0) continue;
    const k = Math.round((a / (Math.PI * 2) + 1) * A) % A; if (d > reach[e][k]) reach[e][k] = d;
  }
  const rs = reach.map((r) => ringSmooth(r.some((x) => x > 0) ? r : new Array<number>(A).fill(0.1), 2));
  const skull = (a: number, el: number) => {
    const e = THREE.MathUtils.clamp(((el - lo) / (hi - lo)) * (E - 1), 0, E - 1.001), k = ((a / (Math.PI * 2) + 1) % 1) * A;
    const e0 = Math.floor(e), k0 = Math.floor(k) % A, k1 = (k0 + 1) % A, fe = e - e0, fk = k - Math.floor(k);
    return THREE.MathUtils.lerp(THREE.MathUtils.lerp(rs[e0][k0], rs[e0][k1], fk), THREE.MathUtils.lerp(rs[e0 + 1][k0], rs[e0 + 1][k1], fk), fe);
  };
  const rows: THREE.Vector3[][] = [], tone: number[][] = [];
  for (let r = 0; r <= R; r++) {
    const v = r / R, row: THREE.Vector3[] = [], tn: number[] = [];
    for (let j = 0; j < C; j++) {
      const a = (j / C) * Math.PI * 2 - Math.PI;
      const el0 = Math.atan2(hemY(a) - c0.y, 0.1), el = el0 + (Math.PI / 2 - el0) * Math.max(0, (v - 0.06) / 0.94);
      const gather = Math.sin(j * Math.PI * 0.5 + 0.8 * Math.sin(a * 5)) * Math.exp(-v * 5) + 0.45 * Math.sin(a * 11 + 6 * v) * Math.sin(Math.PI * v);
      const puff = 0.0095 * Math.sin(Math.PI * Math.min(1, v * 1.15 + 0.02)) * (1 + 0.5 * Math.max(0, -Math.cos(a)));
      const d = skull(a, el) + 0.0045 + puff + 0.0016 * gather * (v > 0.05 ? 1 : 0.35);
      row.push(new V(c0.x + Math.sin(a) * Math.cos(el) * d, c0.y + Math.sin(el) * d - (v === 0 ? 0.006 : 0), c0.z + Math.cos(a) * Math.cos(el) * d));
      tn.push(v < 0.07 ? 0.82 : 0.95 + 0.1 * gather);
    }
    rows.push(row); tone.push(tn);
  }
  const cap = new THREE.Mesh(grid(rows, true, (r, c) => tone[r][c]), cloth(capColor)); cap.name = 'fitted-cap'; cap.castShadow = true;
  scene.add(cap); cap.updateMatrixWorld(true); B.head.attach(cap);

  // mask: from the bridge of the nose to under the chin, out to in front of the ears; three pleats, bound edges
  const yT = h.eyeY - 0.013, yB = h.lips.min.y - 0.034, MC = 28, MR = 20, zA = h.z0 - 0.02, aMax = 1.2;
  const rad: number[][] = [];
  for (let r = 0; r <= MR; r++) {
    const y = THREE.MathUtils.lerp(yT, yB, r / MR), b = new Array<number>(MC + 1).fill(0);
    for (const p of h.skin) {
      if (Math.abs(p.y - y) > 0.011) continue; const a = Math.atan2(p.x, p.z - zA); if (Math.abs(a) > aMax + 0.1) continue;
      const k = Math.round(((a + aMax) / (2 * aMax)) * MC); for (const q of [k - 1, k, k + 1]) if (q >= 0 && q <= MC) b[q] = Math.max(b[q], Math.hypot(p.x, p.z - zA));
    }
    rad.push(b);
  }
  // stretched cloth: never closer than the skin, bridging the hollows between the nose, the cheeks and the chin
  let m = rad; const floor = rad;
  for (let k = 0; k < 40; k++) m = m.map((row, r) => row.map((x, c) => { const n = [m[Math.max(0, r - 1)][c], m[Math.min(MR, r + 1)][c], row[Math.max(0, c - 1)], row[Math.min(MC, c + 1)]]; return Math.max(floor[r][c], (n[0] + n[1] + n[2] + n[3]) / 4); }));
  const mr: THREE.Vector3[][] = m.map((row, r) => row.map((x, c) => {
    const v = r / MR, e = Math.abs(c / MC - 0.5) * 2, pl = ((v * 4) % 1), pleat = v > 0.12 && v < 0.88 ? 0.0032 * (1 - pl) * (1 - e ** 4) : 0;
    const a = -aMax + (c / MC) * 2 * aMax, y = THREE.MathUtils.lerp(yT - 0.012 * e * e, yB + 0.018 * e * e, v), d = x + 0.0035 + pleat;
    return new V(Math.sin(a) * d, y, zA + Math.cos(a) * d);
  }));
  const holder = new THREE.Group(); holder.name = 'fitted-mask'; holder.position.set(0, (yT + yB) / 2, zA + 0.06); scene.add(holder); holder.updateMatrixWorld(true);
  const mg = grid(mr, false, (r, c) => { const v = r / MR; const edge = r < 2 || r > MR - 2 || c < 1 || c > MC - 1; return edge ? 1.05 : 0.86 + 0.16 * (1 - ((v * 4) % 1)); });
  mg.translate(-holder.position.x, -holder.position.y, -holder.position.z);
  const mmat = cloth(maskColor); mmat.bumpScale = 0.15;
  const mask = new THREE.Mesh(mg, mmat); mask.castShadow = true; holder.add(mask);
  const cord = new THREE.MeshStandardMaterial({ color: '#f3f5f7', roughness: 0.8 });
  for (const s of [0, MC]) {
    const sg = s ? 1 : -1, t = mr[2][s], b = mr[MR - 2][s], ex = sg * (Math.max(Math.abs(h.ears.min.x), h.ears.max.x) - 0.006), ez = h.ears.min.z + 0.004;
    const pts = [t, new V(sg * 0.082, h.ears.max.y - 0.004, h.ears.max.z), new V(ex, h.ears.max.y - 0.004, ez + 0.012), new V(ex, (h.ears.min.y + h.ears.max.y) / 2, ez), new V(sg * 0.08, h.ears.min.y - 0.002, ez + 0.02), b].map((p) => p.clone().sub(holder.position));
    holder.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 28, 0.0013, 6), cord));
  }
  B.head.attach(holder);
  return { mask: holder };
}
