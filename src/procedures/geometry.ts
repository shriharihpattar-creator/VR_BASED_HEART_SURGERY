// Routes (catheter paths) and targets for the hands-on treatments, measured on the real heart data.
// Pure TypeScript (no three.js) so it runs in the browser and in unit tests. Heart-frame units: 1 mm = D.unit_mm.
import type { HeartData } from '../heart/types';

export type V3 = [number, number, number];
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const nrm = (a: V3): V3 => mul(a, 1 / (len(a) || 1));
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const lerp3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const dist = (a: V3, b: V3) => len(sub(a, b));

export interface Route {
  pts: V3[];            // resampled about every 0.5 mm
  cum: number[];        // distance along the route
  length: number;
  marks: Record<string, number>; // named distances along the route
  wall?: number;        // distance where the tip meets a wall (pushing further builds force)
  rigid?: boolean;      // a straight needle rather than a flexible catheter
}
export interface Target { p: V3; r: number; label: string; n?: V3 }

export interface MeshSample { pos: Float32Array; attr: Uint8Array; nrm: Int8Array } // heart muscle mesh (heart frame)

export interface ProcGeometry {
  mm: number;
  routes: Record<string, Route>;
  targets: Record<string, Target>;
}

function catmull(ctrl: V3[], n = 10): V3[] {
  const P = [sub(mul(ctrl[0], 2), ctrl[1]), ...ctrl, sub(mul(ctrl[ctrl.length - 1], 2), ctrl[ctrl.length - 2])];
  const out: V3[] = [];
  for (let i = 1; i < P.length - 2; i++) {
    const [p0, p1, p2, p3] = [P[i - 1], P[i], P[i + 1], P[i + 2]];
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      out.push([0, 1, 2].map((j) => 0.5 * (2 * p1[j] + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3)) as V3);
    }
  }
  out.push(ctrl[ctrl.length - 1]);
  return out;
}

function resample(pts: V3[], step: number): V3[] {
  const out: V3[] = [pts[0]]; let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], L = dist(a, b); let s = step - carry;
    while (s <= L) { out.push(lerp3(a, b, s / L)); s += step; }
    carry = L - (s - step);
  }
  if (dist(out[out.length - 1], pts[pts.length - 1]) > step * 0.2) out.push(pts[pts.length - 1]);
  return out;
}

function makeRoute(pts: V3[], mm: number, smooth = true): Route {
  const r = resample(smooth ? catmull(pts, 6) : pts, 0.5 * mm);
  const cum = [0]; for (let i = 1; i < r.length; i++) cum.push(cum[i - 1] + dist(r[i - 1], r[i]));
  return { pts: r, cum, length: cum[cum.length - 1], marks: { end: cum[cum.length - 1] } };
}
/** Distance along the route of the point closest to p. */
export function along(route: Route, p: V3): number {
  let best = 0, bd = Infinity;
  for (let i = 0; i < route.pts.length; i++) { const d = dist(route.pts[i], p); if (d < bd) { bd = d; best = route.cum[i]; } }
  return best;
}
/** Position and direction at distance s along the route. */
export function at(route: Route, s: number): { p: V3; t: V3 } {
  const c = route.cum; const L = route.length; const x = Math.max(0, Math.min(L, s));
  let lo = 0, hi = c.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m] <= x) lo = m; else hi = m; }
  const f = c[hi] > c[lo] ? (x - c[lo]) / (c[hi] - c[lo]) : 0;
  const p = lerp3(route.pts[lo], route.pts[hi], f);
  let t = nrm(sub(route.pts[hi], route.pts[lo]));
  if (s > L) return { p: add(p, mul(t, s - L)), t };   // past the end the tip keeps going straight (into the wall)
  if (!isFinite(t[0])) t = [0, 1, 0];
  return { p, t };
}

/** Pick a muscle-mesh point: region filter + scoring direction (outer surface only). */
function surfacePoint(m: MeshSample, regions: number[], score: (p: V3) => number, outer = true): { p: V3; n: V3 } {
  let best = -Infinity, bi = 0;
  const nv = m.pos.length / 3;
  for (let i = 0; i < nv; i++) {
    const reg = m.attr[i * 4], inner = m.attr[i * 4 + 1] > 127;
    if (!regions.includes(reg) || inner === outer) continue;
    const p: V3 = [m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]];
    const s = score(p); if (s > best) { best = s; bi = i; }
  }
  return { p: [m.pos[bi * 3], m.pos[bi * 3 + 1], m.pos[bi * 3 + 2]], n: nrm([m.nrm[bi * 3] / 127, m.nrm[bi * 3 + 1] / 127, m.nrm[bi * 3 + 2] / 127]) };
}

export function buildGeometry(D: HeartData, mesh: MeshSample): ProcGeometry {
  const mm = D.unit_mm ?? 0.008;
  const v = D.valves; const AV = v.aortic, MV = v.mitral, TV = v.tricuspid;
  const pts = (p: number[][]) => p.map((q) => [q[0], q[1], q[2]] as V3);
  const routes: Record<string, Route> = {};
  const targets: Record<string, Target> = {};

  // ---- arterial access: up the descending aorta, over the arch, down to the aortic root
  const L0 = D.paths.find((p) => p.side === 'L')!.pts;
  const aorta = pts(L0.filter((q) => q[3] === 3)).reverse();           // distal aorta -> aortic valve
  // coronary route: aorta down to the left coronary opening, then the left main and the LAD
  const lca = pts(D.coronary['Left coronary artery#0']?.p ?? []);
  const lad = pts(D.coronary.LAD.p);
  const ost = lca.length ? lca[0] : lad[0];
  let cut = 0, bd = Infinity; aorta.forEach((p, i) => { const d = dist(p, ost); if (d < bd) { bd = d; cut = i; } });
  const coronary = makeRoute([...aorta.slice(0, cut + 1), ...lca, ...lad.slice(1)], mm);
  const plaqueIdx = Math.floor(lad.length / 4);
  coronary.marks.ostium = along(coronary, ost);
  coronary.marks.plaque = along(coronary, lad[plaqueIdx]);
  coronary.marks.beyond = coronary.marks.plaque + 12 * mm;
  coronary.wall = coronary.length;
  routes.coronary = coronary;

  // aortic valve route (TAVR): down the aorta, through the valve into the left ventricle
  const avc = AV.c as V3, avn = AV.n as V3;
  const aortic = makeRoute([...aorta.filter((p) => dot(sub(p, avc), avn) > 6 * mm), add(avc, mul(avn, 4 * mm)), avc, add(avc, mul(avn, -14 * mm)), add(avc, mul(avn, -30 * mm))], mm);
  aortic.marks.valve = along(aortic, avc);
  aortic.marks.implant = aortic.marks.valve + 4 * mm;               // a new valve sits a few mm below the annulus
  aortic.marks.lv = aortic.marks.valve + 12 * mm;
  aortic.wall = aortic.length;
  routes.aortic = aortic;

  // ---- venous access: up the inferior vena cava into the right atrium
  const R2 = D.paths.filter((p) => p.side === 'R')[2]?.pts ?? D.paths[0].pts;
  const ivc = pts(R2.filter((q) => q[3] === 0)).slice(0, -4);         // vein part only
  const ra = D.atria.RA as V3, la = D.atria.LA as V3;
  const tvc = TV.c as V3, tvn = TV.n as V3;
  const vsdc = D.vsd.c as V3, vsdn = D.vsd.n as V3, vsdp = (D.vsd.p ?? add(vsdc, mul(vsdn, 7 * mm))) as V3;

  // pacemaker: through the tricuspid valve onto the right-ventricular septum
  const sept = add(vsdp, mul(D.axis.d as V3, 10 * mm));
  const pacer = makeRoute([...ivc, ra, add(tvc, mul(tvn, -6 * mm)), add(tvc, mul(tvn, 10 * mm)), lerp3(add(tvc, mul(tvn, 10 * mm)), sept, 0.6), sept], mm);
  pacer.marks.tv = along(pacer, tvc);
  pacer.marks.septum = pacer.length;
  pacer.wall = pacer.length;
  routes.pacer = pacer;

  // septal occluder: into the right ventricle, through the hole into the left ventricle
  const lvSide = add(vsdc, mul(vsdn, -12 * mm));
  const vsd = makeRoute([...ivc, ra, add(tvc, mul(tvn, -6 * mm)), add(tvc, mul(tvn, 10 * mm)), add(vsdp, mul(vsdn, 10 * mm)), vsdp, vsdc, lvSide, add(vsdc, mul(vsdn, -22 * mm))], mm);
  vsd.marks.rvFace = along(vsd, vsdp);
  vsd.marks.hole = along(vsd, vsdc);
  vsd.marks.lvFace = vsd.marks.hole + 6 * mm;                          // left disc resting on the septum
  vsd.marks.lvOpen = vsd.marks.hole + 14 * mm;                         // where the left disc is opened
  vsd.wall = vsd.length;
  routes.vsd = vsd;

  // mitral clip: right atrium, across the septum (fossa ovalis) into the left atrium, down to the mitral valve
  const fossa = lerp3(ra, la, 0.48);
  const mvc = MV.c as V3, mvn = MV.n as V3;
  const clip = makeRoute([...ivc, ra, lerp3(ra, fossa, 0.6), fossa, lerp3(fossa, la, 0.6), la, add(mvc, mul(mvn, -16 * mm)), add(mvc, mul(mvn, -6 * mm)), add(mvc, mul(mvn, 8 * mm)), add(mvc, mul(mvn, 18 * mm))], mm);
  clip.marks.fossa = along(clip, fossa);
  clip.marks.aboveMv = along(clip, add(mvc, mul(mvn, -6 * mm)));
  clip.marks.leaflets = along(clip, add(mvc, mul(mvn, 8 * mm)));
  clip.wall = clip.length;
  routes.clip = clip;

  // ---- pericardial drain: a straight needle from below the breastbone to the fluid in front of the right ventricle
  const rvLow = surfacePoint(mesh, [0], (p) => -p[1] * 1.0 + p[2] * 0.7);
  const fluidPt = add(rvLow.p, mul(rvLow.n, 6 * mm));
  const skin = add(fluidPt, mul(nrm([0.1, -1, 0.9]), 70 * mm));
  const drain = makeRoute([skin, fluidPt, add(rvLow.p, mul(rvLow.n, -10 * mm))], mm, false);
  drain.rigid = true;
  drain.marks.fluid = along(drain, fluidPt);
  drain.wall = along(drain, rvLow.p);
  routes.drain = drain;

  // ---- targets
  const t = (p: V3, label: string, r = 9, n?: V3) => ({ p, r: r * mm, label, n });
  targets.accessArtery = t(aorta[0], 'Arterial access (from the femoral artery)', 10);
  targets.accessVein = t(ivc[0], 'Venous access (from the femoral vein)', 10);
  targets.iceRa = t(ra, 'Right atrium (ICE probe)', 12);
  targets.laa = t(D.clot as V3, 'Left atrial appendage', 10);
  targets.skin = t(skin, 'Below the breastbone (subxiphoid)', 12);
  targets.rvPacing = t(sept, 'Right-ventricular septum (pacing wire)', 10);
  const rvFree = surfacePoint(mesh, [0], (p) => p[2] * 1.0 - Math.abs(p[1]) * 0.3);
  const lvLat = surfacePoint(mesh, [1], (p) => p[0] * 1.0 - p[2] * 0.4);
  targets.paddleRv = t(rvFree.p, 'Front of the right ventricle', 14, rvFree.n);
  targets.paddleLv = t(lvLat.p, 'Side and back of the left ventricle', 14, lvLat.n);
  const base = surfacePoint(mesh, [2], (p) => -p[0] * 1.0 + p[1] * 0.6 + p[2] * 0.4);
  targets.padRight = t(add(base.p, mul(base.n, 25 * mm)), 'Below the right collarbone (pad)', 16, base.n);
  targets.padApex = t(add(D.axis.A as V3, mul(nrm(sub(D.axis.A as V3, D.axis.B as V3)), 25 * mm)), 'Over the apex, left side (pad)', 16);
  targets.fossa = t(fossa, 'Fossa ovalis (thin part of the atrial septum)', 6);
  return { mm, routes, targets };
}
