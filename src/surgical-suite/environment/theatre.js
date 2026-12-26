// The Surgical Suite's static scene, as pure geometry (no DOM, no WebGL): shared by the app and by the lighting bake
// (tools/bake_suite.mjs). Built in real-world metres. Everything is generic and unbranded.
//
// Layout (y up, metres):
//   corridor  x −6.0…−3.5, z 4.4…6.0     → opening in the scrub room's west wall
//   scrub room x −3.5…0.5, z 3.5…6.5, ceiling 2.7: scrub sink with sensor taps, mirror, cap/mask dispensers, hand-rub
//   theatre   x −3.5…3.5, z −3.5…3.5, ceiling 3.0: sliding door (x −2.4…−0.8) in the z = 3.5 wall
//             table along x at z = −0.9 (head end −x), anaesthesia workstation and boom at the head end,
//             learner's place at z ≈ +0.45 on the patient's right.
// Variants: 'cardiac' (heart-lung machine + perfusionist station) and 'hybrid' (C-arm, imaging boom display, lead aprons).
import * as THREE from 'three';
import { DRAPE_GRID, DRAPE_H } from './drapeHeight.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const VARIANTS = ['cardiac', 'hybrid'];

/** Material keys, in a fixed order (the bake file depends on it). Transparent ones are drawn last. */
export const MATERIALS = [
  'floor', 'wall', 'ceiling', 'canopy', 'lampFace', 'steel', 'steelDark', 'white', 'offWhite', 'grey', 'graphite', 'black',
  'rubber', 'drape', 'gelPad', 'screen', 'red', 'blueAccent', 'tubeRed', 'tubeBlue', 'apron', 'wood', 'glass', 'bag',
];
export const TRANSPARENT = new Set(['glass', 'bag']);
export const EMISSIVE = new Set(['canopy', 'lampFace']);

export const ROOM = { w: 7, d: 7, h: 3 };
export const TRAY = { x: 0, y: 0.985, z: -0.22 };
export const DOOR = { x0: -2.4, x1: -0.8, z: 3.5, h: 2.1 };
/** The preparation trolley (beside the learner's place at the table): centre of its top. */
export const PREP = { x: 0.35, y: 0.9, z: 0.62 };
export const SPAWN = { scrub: [-2.7, 0, 5.4], theatre: [-0.5, 0, 0.15] };

/** Area lights used by the bake (centre, size, downward-facing, relative radiance). */
export const AREA_LIGHTS = [
  { c: [0, 2.93, -0.9], s: [2.6, 2.6], L: 1.0 },          // laminar-airflow canopy over the table
  { c: [-2.3, 2.98, 2.2], s: [1.2, 0.6], L: 0.7 }, { c: [2.3, 2.98, 2.2], s: [1.2, 0.6], L: 0.7 },
  { c: [-2.3, 2.98, -2.6], s: [1.2, 0.6], L: 0.7 }, { c: [2.3, 2.98, -2.6], s: [1.2, 0.6], L: 0.7 },
  { c: [-1.5, 2.68, 4.4], s: [1.2, 0.6], L: 1.1 }, { c: [-1.5, 2.68, 5.7], s: [1.2, 0.6], L: 1.1 }, { c: [-0.2, 2.68, 5.0], s: [0.6, 1.2], L: 0.9 },
  { c: [-4.8, 2.68, 5.2], s: [1.0, 0.5], L: 0.6 },
];

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpE = new THREE.Euler(), ONE = V(1, 1, 1);

/** World-space UVs in metres, projected along each vertex's dominant normal axis. */
function worldUV(g) {
  const p = g.getAttribute('position'), n = g.getAttribute('normal');
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u, v;
    if (ay >= ax && ay >= az) { u = p.getX(i); v = p.getZ(i); } else if (ax >= az) { u = p.getZ(i); v = p.getY(i); } else { u = p.getX(i); v = p.getY(i); }
    uv[i * 2] = u; uv[i * 2 + 1] = v;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

class Builder {
  constructor() { this.parts = Object.fromEntries(MATERIALS.map((k) => [k, []])); this.colliders = []; }
  add(key, g, pos = [0, 0, 0], rot = [0, 0, 0], scale) {
    if (!this.parts[key]) throw new Error(`unknown material ${key}`);
    if (!g.index) { const n = g.getAttribute('position').count; const ix = n > 65535 ? new Uint32Array(n) : new Uint16Array(n); for (let i = 0; i < n; i++) ix[i] = i; g.setIndex(new THREE.BufferAttribute(ix, 1)); }
    tmpQ.setFromEuler(tmpE.set(rot[0], rot[1], rot[2], 'YXZ'));
    tmpM.compose(V(...pos), tmpQ, scale ? V(...scale) : ONE);
    g.applyMatrix4(tmpM);
    for (const a of Object.keys(g.attributes)) if (a !== 'position' && a !== 'normal' && a !== 'uv') g.deleteAttribute(a);
    worldUV(g);
    this.parts[key].push(g);
    return g;
  }
  box(key, s, p, r, seg) { return this.add(key, new THREE.BoxGeometry(s[0], s[1], s[2], ...(seg ?? [1, 1, 1])), p, r); }
  rbox(key, s, rad, p, r) { return this.add(key, new RoundedBoxGeometry(s[0], s[1], s[2], 2, Math.min(rad, Math.min(...s) / 2 - 1e-4)), p, r); }
  cyl(key, rt, rb, h, p, r, n = 20, open = false) { return this.add(key, new THREE.CylinderGeometry(rt, rb, h, n, 1, open), p, r); }
  sphere(key, rad, p, n = 16) { return this.add(key, new THREE.SphereGeometry(rad, n, Math.max(6, n / 2)), p); }
  torus(key, R, r, p, rot, arc = Math.PI * 2, n = 48) { return this.add(key, new THREE.TorusGeometry(R, r, 10, n, arc), p, rot); }
  lathe(key, pts, p, r, n = 32) { return this.add(key, new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), n), p, r); }
  plane(key, w, h, p, r, sw = 1, sh = 1) { return this.add(key, new THREE.PlaneGeometry(w, h, sw, sh), p, r); }
  tube(key, pts, rad, closed = false, n = 64) { return this.add(key, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((q) => V(...q)), closed), n, rad, 8, closed)); }
  /** A rod between two points. */
  rod(key, a, b, rad, n = 10) {
    const A = V(...a), B = V(...b), d = B.clone().sub(A), len = d.length();
    const g = new THREE.CylinderGeometry(rad, rad, len, n);
    const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize());
    g.applyQuaternion(q); g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
    return this.add(key, g);
  }
  collide(x0, z0, x1, z1) { this.colliders.push([Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1)]); }
}

// ───────────────────────────── shell ─────────────────────────────
/** A wall as a subdivided plane (cells of about 0.35 m, so the baked light has detail). It faces the left of its
 *  direction seen from above: normal = (−dz, dx). */
function wall(b, key, x0, z0, x1, z1, y0, y1) {
  const len = Math.hypot(x1 - x0, z1 - z0), h = y1 - y0;
  const ang = Math.atan2(x1 - x0, z1 - z0) - Math.PI / 2;
  b.plane(key, len, h, [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], [0, ang, 0], Math.max(1, Math.round(len / 0.35)), Math.max(1, Math.round(h / 0.35)));
}
function floorRect(b, key, x0, z0, x1, z1, y = 0, down = false) {
  const w = x1 - x0, d = z1 - z0;
  b.plane(key, w, d, [(x0 + x1) / 2, y, (z0 + z1) / 2], [down ? Math.PI / 2 : -Math.PI / 2, 0, 0], Math.max(1, Math.round(w / 0.25)), Math.max(1, Math.round(d / 0.25)));
}
function shell(b) {
  const { w, d, h } = ROOM, hw = w / 2, hd = d / 2;
  // theatre
  floorRect(b, 'floor', -hw, -hd, hw, hd);
  floorRect(b, 'ceiling', -hw, -hd, hw, hd, h, true);
  wall(b, 'wall', -hw, -hd, hw, -hd, 0, h);           // back wall (−z), faces +z
  wall(b, 'wall', -hw, hd, -hw, -hd, 0, h);            // west (−x)
  wall(b, 'wall', hw, -hd, hw, hd, 0, h);              // east (+x)
  // front wall (+z) with the door opening
  wall(b, 'wall', hw, hd, DOOR.x1, hd, 0, h);
  wall(b, 'wall', DOOR.x0, hd, -hw, hd, 0, h);
  wall(b, 'wall', DOOR.x1, hd, DOOR.x0, hd, DOOR.h, h);
  // wall panel joints (HPL panels 1.2 m wide) and a stainless bumper rail at trolley height
  for (let x = -hw + 1.2; x < hw - 0.1; x += 1.2) b.box('grey', [0.008, h - 0.2, 0.006], [x, h / 2, -hd + 0.004]);
  for (const z of [-hd + 0.03]) b.box('steel', [w - 0.2, 0.06, 0.03], [0, 0.95, z]);
  b.box('steel', [0.03, 0.06, d - 0.4], [-hw + 0.03, 0.95, 0]);
  b.box('steel', [0.03, 0.06, d - 0.4], [hw - 0.03, 0.95, 0]);
  // scrub room
  floorRect(b, 'floor', -3.5, 3.5, 0.5, 6.5);
  floorRect(b, 'ceiling', -3.5, 3.5, 0.5, 6.5, 2.7, true);
  wall(b, 'wall', -3.5, 3.5, DOOR.x0, 3.5, 0, 2.7);       // door wall, scrub side (faces +z)
  wall(b, 'wall', DOOR.x1, 3.5, 0.5, 3.5, 0, 2.7);
  wall(b, 'wall', DOOR.x0, 3.5, DOOR.x1, 3.5, DOOR.h, 2.7);
  wall(b, 'wall', 0.5, 6.5, -3.5, 6.5, 0, 2.7);            // sink wall (faces −z)
  wall(b, 'wall', 0.5, 3.5, 0.5, 6.5, 0, 2.7);             // east wall (faces −x)
  wall(b, 'wall', -3.5, 6.5, -3.5, 5.9, 0, 2.7);           // west wall around the corridor opening (faces +x)
  wall(b, 'wall', -3.5, 4.5, -3.5, 3.5, 0, 2.7);
  wall(b, 'wall', -3.5, 5.9, -3.5, 4.5, 2.2, 2.7);
  // corridor
  floorRect(b, 'floor', -6.0, 4.5, -3.5, 5.9);
  floorRect(b, 'ceiling', -6.0, 4.5, -3.5, 5.9, 2.7, true);
  wall(b, 'wall', -6.0, 4.5, -3.5, 4.5, 0, 2.7);           // faces +z
  wall(b, 'wall', -3.5, 5.9, -6.0, 5.9, 0, 2.7);           // faces −z
  wall(b, 'wall', -6.0, 5.9, -6.0, 4.5, 0, 2.7);           // faces +x
  // door frame (stainless) and the track box of the hermetic sliding door
  b.box('steel', [0.05, DOOR.h, 0.16], [DOOR.x0 - 0.025, DOOR.h / 2, 3.5]);
  b.box('steel', [0.05, DOOR.h, 0.16], [DOOR.x1 + 0.025, DOOR.h / 2, 3.5]);
  b.box('steel', [DOOR.x1 - DOOR.x0 + 0.1, 0.05, 0.16], [(DOOR.x0 + DOOR.x1) / 2, DOOR.h + 0.025, 3.5]);
  b.rbox('offWhite', [3.4, 0.16, 0.14], 0.02, [-1.6, DOOR.h + 0.16, 3.58]);
  // colliders: room bounds are handled by the walker; these are the walls' thickness lines
}

// ───────────────────────────── theatre equipment ─────────────────────────────
/** The patient lies supine on the table, head towards -x. FIELD is the chest field over the heart (world). */
export const FIELD = { x: -0.615, y: 1.115, z: -0.922 };
function table(b) {
  const z = -0.9;
  b.rbox('graphite', [0.7, 0.08, 1.0], 0.03, [0, 0.04, z]);                       // floor base
  b.rbox('offWhite', [0.32, 0.62, 0.42], 0.04, [0, 0.39, z]);                       // column shroud
  b.rbox('steelDark', [0.26, 0.12, 0.34], 0.02, [0, 0.76, z]);                       // tilt head
  const segs = [[-0.86, 0.36], [-0.45, 0.5], [0.08, 0.5], [0.62, 0.62]];             // head, back, seat, legs sections (x centre, length)
  for (const [x, l] of segs) {
    b.rbox('steelDark', [l - 0.02, 0.05, 0.5], 0.01, [x, 0.855, z]);
    b.rbox('gelPad', [l - 0.03, 0.07, 0.5], 0.03, [x, 0.915, z]);
  }
  for (const s of [-1, 1]) b.box('steel', [1.95, 0.03, 0.012], [-0.03, 0.85, z + s * 0.265]);  // side rails
  // drape over the patient area
  b.plane('drape', 2.06, 0.62, [0, 0.957, z], [-Math.PI / 2, 0, 0], 8, 3);
  for (const s of [-1, 1]) b.plane('drape', 2.06, 0.34, [0, 0.79, z + s * 0.31], [0, s > 0 ? 0 : Math.PI, 0], 8, 2);
  // anaesthesia screen (drape bar) at the patient's neck: it separates the head from the sterile field
  const sx = -0.88;
  b.rod('steel', [sx, 0.95, z - 0.3], [sx, 1.5, z - 0.3], 0.012);
  b.rod('steel', [sx, 0.95, z + 0.3], [sx, 1.5, z + 0.3], 0.012);
  b.rod('steel', [sx, 1.5, z - 0.3], [sx, 1.5, z + 0.3], 0.012);
  b.plane('drape', 0.62, 0.46, [sx + 0.01, 1.27, z], [0, Math.PI / 2, 0], 2, 2);
  // sterile drapes over the patient (cloth sheets shaped over the body): lower body and legs, both arms, and the
  // shoulders at the screen; the chest field stays uncovered
  // padded arm boards beside the chest: the arms rest on them under the drape
  for (const s of [-1, 1]) { b.rbox('gelPad', [0.86, 0.04, 0.13], 0.015, [-0.43, 0.93, z + s * 0.325]); b.rbox('steelDark', [0.86, 0.02, 0.11], 0.006, [-0.43, 0.9, z + s * 0.325]); }
  drapeSheets(b, z);
  b.rbox('drape', [0.16, 0.2, 0.66], 0.06, [-0.95, 1.05, z]);                         // shoulders and neck, at the screen
  b.collide(-1.15, z - 0.35, 1.0, z + 0.35);
}

/** A cloth sheet as a height field over the table: y(x, dz) in world metres (dz across the table from its centre). */
function heightSheet(b, key, x0, x1, z0, z1, zc, nx, nz, yf) {
  const g = new THREE.BufferGeometry(); const pos = []; const idx = [];
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) {
    const x = x0 + (x1 - x0) * i / nx, dz = z0 + (z1 - z0) * j / nz;
    pos.push(x, yf(x, dz, i, j), zc + dz);
  }
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const a = i * (nz + 1) + j, c = a + nz + 1;
    idx.push(a, a + 1, c, a + 1, c + 1, c);
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  // the sheet is seen from above: make sure the normals point up
  const n = g.getAttribute('normal'); let up = 0; for (let k = 0; k < n.count; k++) up += n.getY(k);
  if (up < 0) { for (let k = 0; k < idx.length; k += 3) { const t = idx[k]; idx[k] = idx[k + 2]; idx[k + 2] = t; } g.setIndex(idx); g.computeVertexNormals(); }
  return b.add(key, g);
}
const smooth = (e0, e1, v) => { const t = Math.min(1, Math.max(0, (v - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

/** The patient's skin height at (x, dz) in world metres (bilinear on the generated map), or -1 off the body. */
function bodyHeight(x, dz) {
  const { x0, z0, d, nx, nz } = DRAPE_GRID;
  const fx = (x - x0) / d, fz = (dz - z0) / d, i = Math.floor(fx), j = Math.floor(fz);
  // bilinear on the (already smoothed) map; off the body where any corner is off it
  const g = (ii, jj) => (ii < 0 || jj < 0 || ii >= nx || jj >= nz ? -1 : DRAPE_H[ii * nz + jj]);
  const a = g(i, j), b = g(i + 1, j), c = g(i, j + 1), d2 = g(i + 1, j + 1);
  if (a < 0 || b < 0 || c < 0 || d2 < 0) return Math.max(a, b, c, d2) > 0 ? Math.max(a, b, c, d2) : -1;
  const u = fx - i, v = fz - j;
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d2 * u) * v;
}
/** Drapes over the supine patient (head towards -x): lower body and legs, and the two arms on their arm boards. The
 *  sheet follows the real skin (generated height map), lifted a little, smoothed like cloth, and hangs over the edges. */
function drapeSheets(b, z) {
  const T = 0.957;
  const armZone = (x) => x > -0.88 && x < 0.04;
  // the top the cloth rests on: the mattress, the arm boards, or the skin, whichever is higher
  const top = (x, dz) => {
    const body = bodyHeight(x, dz), ad = Math.abs(dz);
    const support = ad <= 0.26 ? T : (armZone(x) && ad <= 0.39 ? 0.952 : -1);
    return Math.max(support, body > 0 ? body + 0.018 : -1);
  };
  // the cloth: from every point it rests on it falls away at a fixed slope (a cone), so the hang over any edge is one
  // continuous fold instead of following the jagged outline of the body; then two passes of smoothing
  const field = (x0, x1, z0, z1, nx, nz) => {
    const W = nx + 1, H = nz + 1, dx = (x1 - x0) / nx, dd = (z1 - z0) / nz;
    const tp = new Float32Array(W * H), sk = new Float32Array(W * H);
    for (let i = 0; i < W; i++) for (let j = 0; j < H; j++) {
      const x = x0 + dx * i, dz = z0 + dd * j; tp[i * H + j] = top(x, dz); sk[i * H + j] = bodyHeight(x, dz);
    }
    const R = Math.ceil(0.11 / Math.min(dx, dd)); let y = new Float32Array(W * H);
    for (let i = 0; i < W; i++) for (let j = 0; j < H; j++) {
      let best = Math.max(0.62, tp[i * H + j]);
      for (let a = Math.max(0, i - R); a <= Math.min(W - 1, i + R); a++) for (let c = Math.max(0, j - R); c <= Math.min(H - 1, j + R); c++) {
        const t = tp[a * H + c]; if (t <= 0) continue;
        const v = t - 3.5 * Math.hypot((a - i) * dx, (c - j) * dd); if (v > best) best = v;
      }
      y[i * H + j] = best;
    }
    for (let pass = 0; pass < 2; pass++) {
      const o = new Float32Array(W * H);
      for (let i = 0; i < W; i++) for (let j = 0; j < H; j++) {
        let s2 = 0, n = 0; for (let a = i - 1; a <= i + 1; a++) for (let c = j - 1; c <= j + 1; c++) if (a >= 0 && c >= 0 && a < W && c < H) { s2 += y[a * H + c]; n++; }
        const b2 = sk[i * H + j]; o[i * H + j] = Math.max(s2 / n, b2 > 0 ? b2 + 0.012 : -1);
      }
      y = o;
    }
    return (x, dz, i, j) => y[i * H + j] - 0.32 * smooth(0.95, 1.05, x) + 0.003 * Math.sin(x * 29 + dz * 7) + 0.002 * Math.sin(x * 11 - dz * 17);
  };
  heightSheet(b, 'drape', -0.4, 1.05, -0.46, 0.46, z, 96, 46, field(-0.4, 1.05, -0.46, 0.46, 96, 46));
  for (const side of [-1, 1]) {
    const z0 = side < 0 ? -0.46 : 0.13, z1 = side < 0 ? -0.13 : 0.46;
    heightSheet(b, 'drape', -0.88, -0.38, z0, z1, z, 34, 22, field(-0.88, -0.38, z0, z1, 34, 22));
  }
}

function mayoStand(b) {
  const { x, y, z } = TRAY;
  b.rod('steel', [x + 0.32, 0.03, z], [x + 0.32, y - 0.02, z], 0.016);
  b.rod('steel', [x + 0.32, y - 0.02, z], [x + 0.06, y - 0.02, z], 0.012);
  b.box('steel', [0.5, 0.025, 0.36], [x + 0.32, 0.03, z]);
  for (const [dx, dz] of [[0.22, 0.15], [0.22, -0.15], [-0.22, 0.15], [-0.22, -0.15]]) b.sphere('rubber', 0.025, [x + 0.32 + dx, 0.025, z + dz], 8);
  b.rbox('steel', [0.52, 0.02, 0.38], 0.006, [x, y - 0.012, z]);
  b.plane('drape', 0.5, 0.36, [x, y - 0.0005, z], [-Math.PI / 2, 0, 0], 2, 2);
  b.cyl('steel', 0.07, 0.08, 0.024, [x, y + 0.012, z], [0, 0, 0], 32);              // the heart's examination ring
  b.collide(x - 0.26, z - 0.2, x + 0.6, z + 0.2);
}

/** Twin LED surgical light heads on spring arms from a central ceiling axis. */
function surgicalLights(b) {
  const axis = [0, 3.0, -0.9];
  b.cyl('white', 0.16, 0.16, 0.06, [axis[0], 2.97, axis[2]]);
  b.cyl('white', 0.05, 0.05, 0.42, [axis[0], 2.75, axis[2]]);
  const heads = [[-0.85, 2.02, -0.62, 0.25], [-0.25, 2.1, -1.2, -0.3]];               // over the chest field
  heads.forEach(([x, y, z, tilt], i) => {
    const elbow = [axis[0] + (x - axis[0]) * 0.55 + (i ? 0.1 : -0.1), 2.48, axis[2] + (z - axis[2]) * 0.55];
    b.rod('white', [axis[0], 2.56 - i * 0.06, axis[2]], elbow, 0.03);
    b.sphere('grey', 0.045, elbow, 12);
    b.rod('white', elbow, [x, y + 0.22, z], 0.026);
    b.rod('grey', [x, y + 0.22, z], [x, y + 0.06, z], 0.02);
    // dome: a shallow shell with a rim and a sterile handle
    b.lathe('white', [[0.0, 0.12], [0.18, 0.11], [0.3, 0.06], [0.33, 0.0], [0.31, -0.01]], [x, y, z], [tilt, 0, 0], 40);
    b.torus('grey', 0.32, 0.012, [x, y - 0.005, z], [Math.PI / 2 + tilt, 0, 0], Math.PI * 2, 40);
    b.cyl('lampFace', 0.28, 0.28, 0.01, [x, y - 0.012, z], [tilt, 0, 0], 40);
    b.cyl('blueAccent', 0.022, 0.022, 0.12, [x, y - 0.08, z], [tilt, 0, 0], 12);
  });
}

function canopy(b) {
  const [cx, cy, cz] = AREA_LIGHTS[0].c;
  b.box('offWhite', [2.8, 0.08, 2.8], [cx, 2.96, cz]);
  b.plane('canopy', 2.6, 2.6, [cx, cy, cz], [Math.PI / 2, 0, 0], 4, 4);
  for (const s of [-1, 1]) { b.box('steel', [2.8, 0.02, 0.03], [cx, 2.92, cz + s * 1.39]); b.box('steel', [0.03, 0.02, 2.8], [cx + s * 1.39, 2.92, cz]); }
  for (const L of AREA_LIGHTS.slice(1, 5)) b.plane('canopy', L.s[0], L.s[1], L.c, [Math.PI / 2, 0, 0]);
  for (const L of AREA_LIGHTS.slice(5)) b.plane('canopy', L.s[0], L.s[1], L.c, [Math.PI / 2, 0, 0]);
}

/** Anaesthesia workstation: trolley body, work surface, drawers, vaporisers, ventilator bellows, cylinders, castors. */
function anaesthesia(b) {
  const x = -1.75, z = -0.95, ry = Math.PI / 2;   // faces +x (towards the patient's head)
  const P = (dx, y, dz) => [x + dz, y, z - dx]; // local → world (rotated 90°)
  b.rbox('offWhite', [0.62, 0.8, 0.7], 0.04, P(0, 0.52, 0), [0, ry, 0]);
  b.rbox('white', [0.72, 0.04, 0.76], 0.015, P(0, 0.94, 0.02), [0, ry, 0]);          // work surface
  for (let i = 0; i < 3; i++) { b.box('grey', [0.56, 0.004, 0.005], P(0, 0.33 + i * 0.18, 0.352), [0, ry, 0]); b.rbox('steel', [0.14, 0.02, 0.02], 0.008, P(0, 0.4 + i * 0.18, 0.362), [0, ry, 0]); }
  b.rbox('offWhite', [0.62, 0.62, 0.4], 0.04, P(0, 1.27, -0.12), [0, ry, 0]);        // upper module
  b.rbox('screen', [0.42, 0.3, 0.03], 0.01, P(0, 1.62, 0.0), [-0.2, ry, 0]);          // ventilator screen
  b.rbox('graphite', [0.46, 0.34, 0.03], 0.012, P(0, 1.62, -0.015), [-0.2, ry, 0]);
  for (const dx of [-0.17, 0.17]) { b.rbox(dx < 0 ? 'blueAccent' : 'red', [0.09, 0.2, 0.1], 0.015, P(dx, 1.08, 0.13), [0, ry, 0]); b.cyl('steel', 0.025, 0.025, 0.03, P(dx, 1.2, 0.13)); }
  b.cyl('glass', 0.075, 0.075, 0.24, P(-0.2, 1.1, 0.27), [0, 0, 0], 24);              // bellows housing
  b.cyl('white', 0.06, 0.06, 0.16, P(-0.2, 1.06, 0.27), [0, 0, 0], 16);                // bellows
  b.rbox('graphite', [0.5, 0.06, 0.12], 0.02, P(0.05, 0.98, 0.3), [0, ry, 0]);          // flowmeter block
  for (const dx of [-0.2, 0.2]) b.cyl(dx < 0 ? 'white' : 'blueAccent', 0.055, 0.055, 0.6, P(dx, 0.45, -0.43));  // gas cylinders behind
  for (const [dx, dz] of [[-0.25, -0.3], [0.25, -0.3], [-0.25, 0.3], [0.25, 0.3]]) b.cyl('rubber', 0.045, 0.045, 0.035, P(dx, 0.05, dz), [0, 0, Math.PI / 2], 12);
  // breathing circuit hoses towards the head of the table
  b.tube('blueAccent', [P(0.1, 1.0, 0.3), [x + 0.55, 1.15, z + 0.05], [x + 0.95, 1.08, z + 0.02]], 0.014);
  b.tube('blueAccent', [P(0.18, 1.0, 0.3), [x + 0.55, 1.1, z - 0.08], [x + 0.95, 1.05, z - 0.02]], 0.014);
  // breathing system: CO2 absorber canister, APL valve, reservoir bag on its arm, vaporiser dials, oxygen flush
  b.cyl('glass', 0.07, 0.07, 0.2, P(0.25, 0.68, 0.33), [0, 0, 0], 24);
  b.cyl('blueAccent', 0.062, 0.062, 0.16, P(0.25, 0.68, 0.33), [0, 0, 0], 20);
  b.cyl('graphite', 0.075, 0.075, 0.03, P(0.25, 0.8, 0.33), [0, 0, 0], 24);
  b.cyl('graphite', 0.02, 0.02, 0.05, P(0.3, 0.86, 0.36), [0, 0, 0], 12);
  b.rod('steel', P(0.3, 0.86, 0.38), P(0.3, 0.86, 0.5), 0.008);
  b.lathe('black', [[0, 0], [0.02, 0.01], [0.075, 0.07], [0.085, 0.15], [0.06, 0.22], [0.015, 0.25], [0, 0.25]], P(0.3, 0.61, 0.5), [0, 0, 0], 24);
  for (const dx of [-0.17, 0.17]) b.cyl('white', 0.03, 0.03, 0.02, P(dx, 1.19, 0.19), [Math.PI / 2, 0, ry], 20);
  b.cyl('graphite', 0.035, 0.035, 0.012, P(0.05, 1.05, 0.36), [Math.PI / 2, 0, 0], 16);
  b.collide(x - 0.4, z - 0.4, x + 0.45, z + 0.4);
}

/** Ceiling pendant boom at the head end: column, shelves and gas outlets (the primary patient monitor hangs off it). */
function anaesthesiaBoom(b) {
  const x = -1.35, z = -1.75;
  b.cyl('white', 0.14, 0.14, 0.06, [x - 0.6, 2.97, z]);
  b.rbox('white', [0.9, 0.12, 0.14], 0.03, [x - 0.3, 2.8, z]);
  b.rbox('offWhite', [0.32, 1.05, 0.3], 0.05, [x, 2.1, z]);                         // column
  for (const y of [1.65, 1.35]) b.rbox('steel', [0.5, 0.02, 0.36], 0.008, [x, y, z + 0.04]);   // shelves
  const gas = ['white', 'blueAccent', 'black', 'grey', 'white', 'blueAccent'];
  gas.forEach((k, i) => b.cyl(k, 0.018, 0.018, 0.035, [x - 0.12 + (i % 3) * 0.12, 2.25 - Math.floor(i / 3) * 0.12, z + 0.16], [Math.PI / 2, 0, 0], 12));
  b.rod('steel', [x + 0.1, 1.95, z + 0.12], [x + 0.25, 1.78, z + 0.45], 0.015);          // monitor arm
}

function backTable(b) {
  const x = 1.45, z = -1.7;
  b.rbox('steel', [1.2, 0.03, 0.6], 0.008, [x, 0.88, z]);
  b.rbox('steel', [1.1, 0.02, 0.5], 0.008, [x, 0.3, z]);
  for (const [dx, dz] of [[-0.56, -0.26], [0.56, -0.26], [-0.56, 0.26], [0.56, 0.26]]) { b.rod('steel', [x + dx, 0.06, z + dz], [x + dx, 0.87, z + dz], 0.013); b.sphere('rubber', 0.03, [x + dx, 0.03, z + dz], 8); }
  b.plane('drape', 1.24, 0.64, [x, 0.897, z], [-Math.PI / 2, 0, 0], 4, 2);
  b.plane('drape', 1.24, 0.35, [x, 0.73, z + 0.32], [0, 0, 0], 4, 1);
  // closed instrument trays and a basin set
  b.rbox('steel', [0.48, 0.08, 0.3], 0.01, [x - 0.3, 0.94, z]);
  b.rbox('steel', [0.4, 0.06, 0.26], 0.01, [x + 0.28, 0.93, z - 0.1]);
  b.lathe('steel', [[0, 0], [0.12, 0.0], [0.15, 0.06], [0.155, 0.065]], [x + 0.35, 0.9, z + 0.15], [0, 0, 0], 28);
  b.lathe('steel', [[0, 0], [0.07, 0.0], [0.09, 0.04], [0.095, 0.043]], [x + 0.05, 0.9, z + 0.18], [0, 0, 0], 24);
  b.collide(x - 0.65, z - 0.35, x + 0.65, z + 0.35);
}

function kickBucket(b) {
  const x = 1.2, z = 0.5;
  b.torus('steel', 0.2, 0.012, [x, 0.06, z], [Math.PI / 2, 0, 0], Math.PI * 2, 32);
  for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2; b.sphere('rubber', 0.02, [x + Math.cos(a) * 0.2, 0.02, z + Math.sin(a) * 0.2], 8); }
  b.lathe('steel', [[0, 0.07], [0.15, 0.07], [0.18, 0.34], [0.185, 0.35]], [x, 0, z], [0, 0, 0], 28);
}

function esuCart(b) {
  const x = 2.05, z = -0.35;
  b.rbox('offWhite', [0.45, 0.85, 0.5], 0.03, [x, 0.5, z]);
  b.rbox('white', [0.42, 0.14, 0.4], 0.02, [x, 1.0, z]);                             // generator
  b.rbox('screen', [0.22, 0.07, 0.005], 0.004, [x - 0.06, 1.01, z + 0.2]);
  for (const dx of [0.08, 0.13, 0.18]) b.cyl('graphite', 0.012, 0.012, 0.02, [x - 0.2 + dx + 0.1, 0.97, z + 0.205], [Math.PI / 2, 0, 0], 10);
  b.cyl('red', 0.01, 0.01, 0.01, [x + 0.14, 1.03, z + 0.205], [Math.PI / 2, 0, 0], 8);
  for (const [dx, dz] of [[-0.18, -0.2], [0.18, -0.2], [-0.18, 0.2], [0.18, 0.2]]) b.cyl('rubber', 0.04, 0.04, 0.03, [x + dx, 0.04, z + dz], [0, 0, Math.PI / 2], 12);
  b.collide(x - 0.25, z - 0.27, x + 0.25, z + 0.27);
}

function ivPole(b, x, z) {
  b.rod('steel', [x, 0.08, z], [x, 2.05, z], 0.012);
  for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; b.rod('steel', [x, 0.08, z], [x + Math.cos(a) * 0.3, 0.05, z + Math.sin(a) * 0.3], 0.012); b.sphere('rubber', 0.025, [x + Math.cos(a) * 0.3, 0.025, z + Math.sin(a) * 0.3], 8); }
  for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + 0.4; b.rod('steel', [x, 2.0, z], [x + Math.cos(a) * 0.1, 2.06, z + Math.sin(a) * 0.1], 0.005); }
  b.rbox('bag', [0.12, 0.2, 0.04], 0.02, [x + 0.08, 1.85, z]);
  b.rbox('bag', [0.1, 0.17, 0.035], 0.02, [x - 0.07, 1.87, z + 0.05]);
  for (const y of [1.25, 1.05]) { b.rbox('offWhite', [0.2, 0.16, 0.12], 0.02, [x + 0.12, y, z]); b.rbox('screen', [0.1, 0.05, 0.004], 0.004, [x + 0.12, y + 0.03, z - 0.062]); }   // syringe pumps, screens towards the anaesthetist
  b.tube('bag', [[x + 0.08, 1.75, z], [x + 0.2, 1.4, z + 0.05], [x + 0.12, 1.15, z + 0.06]], 0.004, false, 24);
  b.collide(x - 0.3, z - 0.3, x + 0.3, z + 0.3);
}

function defibCart(b) {
  const x = 2.85, z = 2.1;
  b.rbox('red', [0.6, 0.95, 0.5], 0.03, [x, 0.55, z], [0, -Math.PI / 2, 0]);
  for (let i = 0; i < 4; i++) { b.box('graphite', [0.004, 0.003, 0.56], [x - 0.252, 0.3 + i * 0.2, z]); b.rbox('steel', [0.02, 0.02, 0.2], 0.008, [x - 0.26, 0.38 + i * 0.2, z]); }
  b.rbox('grey', [0.42, 0.22, 0.32], 0.03, [x, 1.15, z], [0, -Math.PI / 2, 0]);     // defibrillator unit
  b.rbox('screen', [0.005, 0.11, 0.16], 0.004, [x - 0.165, 1.2, z]);
  for (const dz of [-0.1, 0.1]) b.rbox('graphite', [0.05, 0.06, 0.12], 0.015, [x - 0.08, 1.3, z + dz]);     // paddles
  for (const [dx, dz] of [[-0.22, -0.25], [0.22, -0.25], [-0.22, 0.25], [0.22, 0.25]]) b.cyl('rubber', 0.05, 0.05, 0.035, [x + dx, 0.05, z + dz], [Math.PI / 2, 0, 0], 12);
  b.collide(x - 0.3, z - 0.32, x + 0.3, z + 0.32);
}

function cabinets(b) {
  for (let i = 0; i < 3; i++) {
    const z = 0.6 + i * 0.95, x = -3.25;
    b.rbox('offWhite', [0.45, 2.0, 0.92], 0.015, [x, 1.0, z]);
    b.plane('glass', 0.86, 1.1, [x + 0.226, 1.4, z], [0, Math.PI / 2, 0]);
    b.box('steel', [0.02, 0.18, 0.02], [x + 0.24, 1.3, z + 0.38]);
    for (const y of [1.0, 1.35, 1.7]) b.box('steel', [0.4, 0.015, 0.86], [x, y, z]);
    for (let k = 0; k < 4; k++) b.rbox(k % 2 ? 'white' : 'blueAccent', [0.25, 0.14, 0.16], 0.01, [x, 1.09 + (k % 3) * 0.35, z - 0.3 + k * 0.18]);
  }
  b.collide(-3.5, 0.1, -3.0, 3.1);
}

function monitorsAndBoomScreens(b) {
  // the screens themselves are live (drawn by the app); here are their housings and arms
  b.rbox('graphite', [0.66, 0.43, 0.05], 0.015, [0.42, 1.42, -1.41], [0, Math.atan2(-0.42, 0.45 + 1.38), 0]);   // slave display, across the table
  b.rod('white', [0.42, 1.66, -1.45], [0.42, 2.98, -1.45], 0.025);
  b.rbox('graphite', [0.5, 0.33, 0.045], 0.012, [-1.05, 1.78, -1.32], [0, Math.PI / 3, 0]);   // primary monitor on the boom arm
}

/** Heart-lung machine (cardiac variant): base with five roller pumps, mast with reservoir and oxygenator, screen, lines. */
function heartLungMachine(b) {
  const x = 2.05, z = 0.75, ry = Math.PI;                 // faces −z (towards the table)
  b.rbox('offWhite', [1.1, 0.7, 0.6], 0.04, [x, 0.45, z], [0, ry, 0]);
  b.rbox('graphite', [1.12, 0.06, 0.62], 0.02, [x, 0.82, z], [0, ry, 0]);
  for (let i = 0; i < 5; i++) {
    const px = x - 0.44 + i * 0.22;
    b.cyl('grey', 0.085, 0.085, 0.09, [px, 0.9, z], [0, 0, 0], 28);
    b.cyl('glass', 0.09, 0.09, 0.03, [px, 0.96, z], [0, 0, 0], 28);
    b.rbox('screen', [0.12, 0.04, 0.005], 0.004, [px, 0.72, z - 0.302]);
  }
  b.rod('steel', [x - 0.45, 0.85, z + 0.2], [x - 0.45, 2.0, z + 0.2], 0.02);       // mast
  b.rod('steel', [x - 0.45, 1.6, z + 0.2], [x - 0.15, 1.6, z + 0.2], 0.015);
  b.cyl('bag', 0.08, 0.06, 0.28, [x - 0.15, 1.5, z + 0.2], [0, 0, 0], 20);            // venous reservoir
  b.cyl('white', 0.06, 0.06, 0.2, [x - 0.15, 1.17, z + 0.2], [0, 0, 0], 20);          // oxygenator
  b.rbox('screen', [0.4, 0.28, 0.03], 0.01, [x + 0.25, 1.35, z + 0.05], [-0.15, ry, 0]);
  b.rbox('graphite', [0.44, 0.32, 0.03], 0.012, [x + 0.25, 1.35, z + 0.065], [-0.15, ry, 0]);
  b.rod('steel', [x + 0.25, 0.85, z + 0.1], [x + 0.25, 1.2, z + 0.1], 0.015);
  b.tube('tubeRed', [[x - 0.15, 1.08, z + 0.2], [x - 0.3, 0.98, z + 0.05], [x - 0.1, 0.9, z - 0.12], [x + 0.1, 0.95, z + 0.05], [x - 0.05, 1.02, z + 0.2]], 0.008);
  b.tube('tubeBlue', [[x - 0.15, 1.62, z + 0.2], [x - 0.35, 1.3, z + 0.1], [x - 0.25, 1.0, z - 0.1], [x, 0.95, z - 0.05], [x + 0.2, 1.0, z + 0.15]], 0.009);
  for (const [dx, dz] of [[-0.45, -0.25], [0.45, -0.25], [-0.45, 0.25], [0.45, 0.25]]) b.cyl('rubber', 0.05, 0.05, 0.035, [x + dx, 0.05, z + dz], [0, 0, Math.PI / 2], 12);
  // perfusionist stool
  b.cyl('graphite', 0.2, 0.2, 0.06, [x + 0.2, 0.6, z + 0.75], [0, 0, 0], 24);
  b.rod('steel', [x + 0.2, 0.1, z + 0.75], [x + 0.2, 0.57, z + 0.75], 0.02);
  for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; b.rod('graphite', [x + 0.2, 0.1, z + 0.75], [x + 0.2 + Math.cos(a) * 0.25, 0.05, z + 0.75 + Math.sin(a) * 0.25], 0.015); }
  b.collide(x - 0.6, z - 0.35, x + 0.6, z + 0.35);
}

/** Hybrid variant: floor-mounted robotic C-arm (parked), large ceiling-mounted imaging display, lead apron rack. */
function hybridSuite(b) {
  const bx = 2.35, bz = -1.0;
  b.rbox('offWhite', [0.8, 0.22, 0.8], 0.06, [bx, 0.11, bz]);
  b.rbox('offWhite', [0.5, 0.9, 0.5], 0.08, [bx, 0.65, bz]);
  b.rbox('offWhite', [0.36, 0.36, 1.0], 0.08, [bx - 0.25, 1.25, bz], [0, 0, -0.3]);
  // the C: a 220° arc, detector box on top, tube housing below
  const cx = 1.35, cy = 1.15;
  b.torus('offWhite', 0.78, 0.07, [cx, cy, bz], [0, Math.PI / 2, 0], Math.PI * 1.22, 56);
  b.rbox('white', [0.5, 0.14, 0.5], 0.04, [cx, cy + 0.72, bz]);
  b.rbox('graphite', [0.42, 0.02, 0.42], 0.01, [cx, cy + 0.645, bz]);
  b.rbox('white', [0.3, 0.26, 0.3], 0.05, [cx, cy - 0.74, bz]);
  b.collide(bx - 0.45, bz - 0.45, bx + 0.45, bz + 0.45);
  // imaging boom display
  b.cyl('white', 0.15, 0.15, 0.06, [1.0, 2.97, -2.3]);
  b.rod('white', [1.0, 2.95, -2.3], [1.0, 2.4, -2.3], 0.04);
  b.rbox('graphite', [1.5, 0.88, 0.07], 0.02, [1.0, 2.0, -2.27]);
  // lead aprons on a wall rack by the door
  b.box('steel', [0.9, 0.03, 0.05], [-3.0, 1.75, 3.35]);
  for (let i = 0; i < 4; i++) b.rbox('apron', [0.14, 0.95, 0.42], 0.05, [-3.32 + i * 0.22, 1.25, 3.2], [0, Math.PI / 2, 0.04 * (i - 1.5)]);
}

/** Forced-air warming unit at the foot of the table, its hose under the drape. */
function warmer(b) {
  const x = 1.25, z = -1.25;
  b.rod('steel', [x, 0.06, z], [x, 0.95, z], 0.014);
  for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + 0.3; b.rod('steel', [x, 0.06, z], [x + Math.cos(a) * 0.22, 0.04, z + Math.sin(a) * 0.22], 0.01); b.sphere('rubber', 0.022, [x + Math.cos(a) * 0.22, 0.022, z + Math.sin(a) * 0.22], 8); }
  b.rbox('offWhite', [0.3, 0.26, 0.24], 0.03, [x, 0.92, z]);
  b.rbox('screen', [0.1, 0.05, 0.004], 0.004, [x - 0.06, 0.98, z + 0.122]);
  b.tube('white', [[x - 0.05, 0.86, z + 0.1], [x - 0.3, 0.72, z + 0.25], [x - 0.5, 0.86, z + 0.35], [0.98, 0.95, -0.95]], 0.03, false, 40);
  b.collide(x - 0.25, z - 0.25, x + 0.25, z + 0.25);
}

/** Swab counting rack (pockets for used swabs) behind the scrub nurse. */
function swabRack(b) {
  const x = 1.45, z = 0.05;
  b.rod('steel', [x - 0.25, 0.05, z], [x - 0.25, 1.4, z], 0.012); b.rod('steel', [x + 0.25, 0.05, z], [x + 0.25, 1.4, z], 0.012);
  b.rod('steel', [x - 0.25, 1.4, z], [x + 0.25, 1.4, z], 0.012);
  for (const dx of [-0.25, 0.25]) b.rod('steel', [x + dx, 0.05, z - 0.18], [x + dx, 0.05, z + 0.18], 0.012);
  for (let r = 0; r < 2; r++) for (let c = 0; c < 5; c++) b.rbox('bag', [0.085, 0.16, 0.02], 0.008, [x - 0.2 + c * 0.1, 1.25 - r * 0.2, z]);
  b.collide(x - 0.3, z - 0.22, x + 0.3, z + 0.22);
}

/** Wall items: the field-camera display and the count board (both drawn live by the app), the theatre control panel by
 *  the door, medical gas outlets. */
function wallItems(b) {
  b.rbox('graphite', [1.26, 0.76, 0.05], 0.015, [0.95, 1.85, -3.47]);                        // field-camera display frame
  b.rbox('offWhite', [1.0, 0.72, 0.03], 0.01, [-2.4, 1.6, -3.48]);                            // count board
  b.rbox('graphite', [0.5, 0.34, 0.03], 0.01, [0.4, 1.45, 3.47]);                             // control panel by the door
  for (let i = 0; i < 6; i++) b.rbox(i % 3 === 1 ? 'screen' : 'grey', [0.12, 0.08, 0.004], 0.006, [0.24 + (i % 3) * 0.16, 1.52 - Math.floor(i / 3) * 0.13, 3.453]);
  for (const [i, k] of ['white', 'blueAccent', 'black', 'grey'].entries()) b.cyl(k, 0.02, 0.02, 0.03, [3.47, 1.45, -1.2 + i * 0.12], [0, 0, Math.PI / 2], 12);
}

// ───────────────────────────── scrub area ─────────────────────────────
function scrubArea(b) {
  const x = 0.5, cz = 5.0, ry = -Math.PI / 2;      // sink along the east wall, facing −x
  const P = (dx, y, dz) => [x - dz, y, cz + dx];   // local (dx along the wall, dz out from it) → world
  b.rbox('steel', [1.9, 0.08, 0.6], 0.02, P(0, 0.95, 0.31), [0, ry, 0]);
  for (const dx of [-0.45, 0.45]) b.lathe('steel', [[0, 0.62], [0.12, 0.62], [0.26, 0.72], [0.28, 0.91]], P(dx, 0, 0.32), [0, 0, 0], 28);
  b.rbox('steel', [1.9, 0.6, 0.06], 0.01, P(0, 0.62, 0.6), [0, ry, 0]);
  b.rbox('steel', [1.9, 0.5, 0.02], 0.005, P(0, 1.24, 0.015), [0, ry, 0]);
  for (const dx of [-0.45, 0.45]) {
    b.rod('steel', P(dx, 0.99, 0.08), P(dx, 1.3, 0.08), 0.014);
    b.tube('steel', [P(dx, 1.3, 0.08), P(dx, 1.38, 0.16), P(dx, 1.3, 0.26)], 0.013, false, 16);
    b.rbox('black', [0.04, 0.03, 0.02], 0.008, P(dx, 1.08, 0.03), [0, ry, 0]);
  }
  b.plane('screen', 1.6, 0.6, P(0, 1.82, 0.012), [0, ry, 0]);   // mirror (dark glass)
  b.box('steel', [0.01, 0.64, 1.64], P(0, 1.82, 0.006));
  b.rbox('white', [0.11, 0.22, 0.12], 0.02, P(1.2, 1.3, 0.07), [0, ry, 0]);      // alcohol hand-rub
  b.rbox('graphite', [0.06, 0.03, 0.04], 0.008, P(1.2, 1.17, 0.1), [0, ry, 0]);
  for (const [zz, k] of [[4.0, 'blueAccent'], [4.25, 'white']]) { b.rbox('offWhite', [0.12, 0.26, 0.2], 0.01, [-3.43, 1.45, zz]); b.rbox(k, [0.005, 0.08, 0.14], 0.002, [-3.369, 1.55, zz]); }
  b.lathe('grey', [[0, 0], [0.18, 0], [0.2, 0.55], [0.21, 0.56]], [-0.2, 0, 6.2], [0, 0, 0], 24);
  b.collide(x - 0.7, cz - 1.0, x, cz + 1.0);
}

/** Suction unit at the head end, cables from the patient to the monitor and the IV line from the pole. */
function linesAndSuction(b) {
  // suction: canister on a small stand with a regulator, tubing up onto the sterile field
  const sx = -1.12, sz = -1.6;
  b.rod('steel', [sx, 0.05, sz], [sx, 1.05, sz], 0.014);
  b.cyl('graphite', 0.2, 0.22, 0.04, [sx, 0.03, sz], [0, 0, 0], 24);
  b.cyl('glass', 0.075, 0.075, 0.22, [sx + 0.1, 0.92, sz], [0, 0, 0], 24);
  b.cyl('red', 0.078, 0.078, 0.03, [sx + 0.1, 1.045, sz], [0, 0, 0], 24);
  b.rbox('offWhite', [0.1, 0.12, 0.07], 0.015, [sx, 1.12, sz]);
  b.cyl('screen', 0.03, 0.03, 0.01, [sx, 1.13, sz + 0.04], [Math.PI / 2, 0, 0], 20);
  b.tube('bag', [[sx + 0.1, 1.06, sz], [sx + 0.3, 1.25, sz + 0.25], [-0.55, 1.24, -1.12], [-0.45, 1.21, -1.0]], 0.006, false, 48);
  // the diathermy pen's cable: clipped at the corner of the instrument tray, along the floor to the generator
  b.tube('graphite', [[0.27, 0.972, -0.045], [0.33, 0.6, -0.02], [0.75, 0.03, -0.45], [1.6, 0.02, -0.5], [1.86, 0.5, -0.2], [1.98, 0.97, -0.13]], 0.0028, false, 64);
  b.rbox('graphite', [0.03, 0.02, 0.02], 0.005, [0.27, 0.972, -0.045]);
  // Yankauer suction tip resting on the drape beside the field
  b.tube('glass', [[-0.45, 1.21, -1.0], [-0.4, 1.205, -1.045], [-0.34, 1.2, -1.07], [-0.31, 1.19, -1.065]], 0.0055, false, 24);
  // ECG leads and the pulse-oximeter cable: from under the drape at the shoulders to the monitor boom
  for (const [dz, k] of [[-0.12, 'graphite'], [0.0, 'white'], [0.12, 'red']]) b.tube(k, [[-0.93, 1.1, -0.9 + dz], [-1.0, 1.35, -1.05 + dz * 0.3], [-1.05, 1.55, -1.25]], 0.004, false, 32);
  b.tube('grey', [[-0.6, 1.08, -0.62], [-0.9, 1.0, -0.5], [-1.3, 0.98, -0.8]], 0.004, false, 32);
  // IV line from the bag on the pole to the arm under the drape
  b.tube('bag', [[-0.97, 1.75, 0.25], [-0.85, 1.3, 0.05], [-0.7, 1.12, -0.55], [-0.62, 1.07, -0.64]], 0.003, false, 48);
}

/** An open instrument set on the back table (laid out, not interactive). */
function backTableSet(b) {
  const x = 1.45, z = -1.7, y = 0.905;
  b.rbox('steel', [0.5, 0.012, 0.34], 0.004, [x - 0.3, y - 0.004, z + 0.05]);
  for (let i = 0; i < 9; i++) {
    const xi = x - 0.5 + i * 0.05, len = 0.13 + (i % 3) * 0.03;
    b.box('steel', [0.008, 0.006, len], [xi, y + 0.006, z + 0.05]);
    if (i % 2 === 0) { b.torus('steel', 0.011, 0.002, [xi - 0.008, y + 0.006, z + 0.05 + len / 2 + 0.01], [Math.PI / 2, 0, 0], Math.PI * 2, 16); b.torus('steel', 0.011, 0.002, [xi + 0.008, y + 0.006, z + 0.05 + len / 2 + 0.01], [Math.PI / 2, 0, 0], Math.PI * 2, 16); }
  }
  for (let i = 0; i < 4; i++) b.cyl('white', 0.03, 0.03, 0.02, [x + 0.1 + i * 0.07, y + 0.01, z - 0.18], [0, 0, 0], 16);   // gauze rolls
}

/** The preparation trolley: cap, mask, hand rub, gown and gloves are laid on it (the items are interactive, not baked). */
function prepTrolley(b) {
  const { x, y, z } = PREP;
  b.rbox('steel', [0.74, 0.025, 0.44], 0.008, [x, y - 0.012, z]);
  b.rbox('steel', [0.68, 0.02, 0.38], 0.008, [x, 0.32, z]);
  for (const [dx, dz] of [[-0.34, -0.19], [0.34, -0.19], [-0.34, 0.19], [0.34, 0.19]]) { b.rod('steel', [x + dx, 0.07, z + dz], [x + dx, y - 0.02, z + dz], 0.012); b.sphere('rubber', 0.03, [x + dx, 0.035, z + dz], 10); }
  b.plane('white', 0.72, 0.42, [x, y + 0.002, z], [-Math.PI / 2, 0, 0], 2, 2);
  b.collide(x - 0.4, z - 0.25, x + 0.4, z + 0.25);
}

/** Build the static scene for a variant. Returns geometries grouped by material key, plus walk colliders. */
export function buildSuite(variant = 'cardiac') {
  if (!VARIANTS.includes(variant)) throw new Error(`unknown variant ${variant}`);
  const b = new Builder();
  shell(b); canopy(b); table(b); mayoStand(b); surgicalLights(b); anaesthesia(b); anaesthesiaBoom(b);
  backTable(b); kickBucket(b); esuCart(b); ivPole(b, -1.05, 0.25); defibCart(b); cabinets(b); monitorsAndBoomScreens(b); scrubArea(b); linesAndSuction(b); backTableSet(b); prepTrolley(b);
  warmer(b); swabRack(b); wallItems(b);
  if (variant === 'cardiac') heartLungMachine(b); else hybridSuite(b);
  return { parts: b.parts, colliders: b.colliders };
}

/** Merge each material's geometries into one (one draw call per material). Order of MATERIALS is preserved. */
export function mergeSuite(parts) {
  const out = {};
  for (const k of MATERIALS) {
    const list = parts[k]; if (!list || !list.length) continue;
    out[k] = mergeGeometries(list.map((g) => (g.index ? g : g)), false);
    if (!out[k]) throw new Error(`merge failed for ${k}`);
  }
  return out;
}

/** Vertex counts per merged material: the bake file must match these exactly. */
export function vertexCounts(merged) {
  return Object.fromEntries(Object.entries(merged).map(([k, g]) => [k, g.getAttribute('position').count]));
}
