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
  /** Open surgery: the cut plane that shows the work area through each incision (keeps the side the normal points to). */
  openPlanes: Record<'ra' | 'ao' | 'la', { p: V3; n: V3 }>;
  /** Open surgery: where the heart-lung machine tubes go in (arterial into the aorta, venous into the right atrium). */
  cannula: { ao: { p: V3; n: V3 }; ra: { p: V3; n: V3 } };
  /** Openings of the four pulmonary veins (n points from the vein into the left atrium), for ablation rings. */
  veins: Record<Vein, { p: V3; n: V3; name: string }>;
  /** Opening of the left atrial appendage (n points into the left atrium), where a Watchman plug sits. */
  laaOst: { p: V3; n: V3 };
}

export type Vein = 'LS' | 'LI' | 'RI' | 'RS';
export const VEIN_NAMES: Record<Vein, string> = { LS: 'left upper', LI: 'left lower', RI: 'right lower', RS: 'right upper' };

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

/** Nearest outer-surface vertex of the given regions to a point. */
function nearestSurface(m: MeshSample, regions: number[], q: V3): { p: V3; n: V3 } {
  let bd = Infinity, bi = 0; const nv = m.pos.length / 3;
  for (let i = 0; i < nv; i++) {
    if (!regions.includes(m.attr[i * 4]) || m.attr[i * 4 + 1] > 127) continue;
    const dx = m.pos[i * 3] - q[0], dy = m.pos[i * 3 + 1] - q[1], dz = m.pos[i * 3 + 2] - q[2]; const d = dx * dx + dy * dy + dz * dz;
    if (d < bd) { bd = d; bi = i; }
  }
  return { p: [m.pos[bi * 3], m.pos[bi * 3 + 1], m.pos[bi * 3 + 2]], n: nrm([m.nrm[bi * 3] / 127, m.nrm[bi * 3 + 1] / 127, m.nrm[bi * 3 + 2] / 127]) };
}
/** n points along a straight line laid over the surface (an incision), each snapped to the surface and lifted 0.8 mm. */
function lineOnSurface(m: MeshSample, regions: number[], centre: V3, dir: V3, len: number, n: number, mm: number): { p: V3; n: V3 }[] {
  return Array.from({ length: n }, (_, k) => {
    const q = add(centre, mul(dir, -len / 2 + (len * k) / (n - 1)));
    const s = nearestSurface(m, regions, q); return { p: add(s.p, mul(s.n, 0.8 * mm)), n: s.n };
  });
}
/** A ring of points around a centre in the plane across a normal, starting from a reference direction. */
function ringPts(c: V3, n: V3, ref: V3, r: number, count: number, start = 0): V3[] {
  const u = nrm(sub(ref, mul(n, dot(ref, n)))); const v: V3 = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
  return Array.from({ length: count }, (_, k) => { const a = start + (k * 2 * Math.PI) / count; return add(c, add(mul(u, Math.cos(a) * r), mul(v, Math.sin(a) * r))); });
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
  // two-chamber pacing: a second capsule in the right atrial appendage (front, top of the right atrium)
  {
    const ant = nrm(sub(D.valves.pulmonary.c as V3, D.atria.LA as V3)), up = mul(nrm(D.axis.d as V3), -1);
    const dir = nrm(add(add(ant, mul(up, 0.3)), [0.4, 0, 0]));   // forward, a little up, and towards the aorta
    const raa = surfacePoint(mesh, [2], (p) => dot(sub(p, ra), dir), false);
    const n = nrm(sub(ra, raa.p));
    const end = add(raa.p, mul(n, 1.5 * mm));
    const r = makeRoute([...ivc, ra, lerp3(ra, end, 0.55), add(end, mul(n, 8 * mm)), end], mm);
    r.marks.appendage = r.length; r.wall = r.length;
    routes.pacerRa = r;
  }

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

  // ---- left-atrium devices: across the septum like the clip, then to the appendage or into a pulmonary vein.
  // Every one of these routes shares the same path up to the middle of the left atrium, so a catheter can move between them.
  const nv = mesh.pos.length / 3; const V = (i: number): V3 => [mesh.pos[i * 3], mesh.pos[i * 3 + 1], mesh.pos[i * 3 + 2]];
  const leftRoute = (key: string, end: { p: V3; n: V3 }, beyondMm: number) => {
    const r = makeRoute([...ivc, ra, lerp3(ra, fossa, 0.6), fossa, lerp3(fossa, la, 0.6), la, lerp3(la, end.p, 0.5), add(end.p, mul(end.n, 8 * mm)), end.p, add(end.p, mul(end.n, -beyondMm * mm))], mm);
    r.marks.fossa = along(r, fossa); r.marks.la = along(r, la); r.marks.ostium = along(r, end.p);
    r.wall = r.marks.ostium + (beyondMm - 2) * mm;
    routes[key] = r;
  };
  // left atrial appendage: Z-Anatomy models it as a flap on the outside, so its opening is the point of the
  // atrium's inner wall closest to the appendage (where the appendage clot sits)
  const clotP = D.clot as V3; let laaI = 0, laaD = Infinity;
  for (let i = 0; i < nv; i++) { if (mesh.attr[i * 4] !== 3 || mesh.attr[i * 4 + 1] <= 127) continue; const dd = dist(V(i), clotP); if (dd < laaD) { laaD = dd; laaI = i; } }
  const laaN = nrm(sub(la, V(laaI))); const laaOst = { p: add(V(laaI), mul(laaN, 1.5 * mm)), n: laaN };
  leftRoute('laa', laaOst, 14);
  // pulmonary veins: the vein meshes are grouped by the nearest left-heart flow path start (one per vein); each opening is
  // the end of its vein nearest the atrium, and the vein's direction runs from its far end towards that opening
  const starts = D.paths.filter((p) => p.side === 'L').map((p) => p.pts[0].slice(0, 3) as V3);
  const groups: number[][] = starts.map(() => []);
  for (let i = 0; i < nv; i++) { if (mesh.attr[i * 4] !== 8) continue; let bk = 0, bd = Infinity; starts.forEach((s, k) => { const dd = dist(V(i), s); if (dd < bd) { bd = dd; bk = k; } }); groups[bk].push(i); }
  const mean = (ids: number[]): V3 => { let s: V3 = [0, 0, 0]; for (const i of ids) s = add(s, V(i)); return mul(s, 1 / Math.max(1, ids.length)); };
  const pvOst = groups.map((ids) => {
    const byLa = ids.map((i) => [dist(V(i), la), i] as const).sort((a, b) => a[0] - b[0]);
    const k = Math.max(8, Math.floor(ids.length * 0.15));
    const c = mean(byLa.slice(0, k).map((x) => x[1])), far = mean(byLa.slice(-k).map((x) => x[1]));
    return { p: c, n: nrm(sub(c, far)) };
  });
  const midX = pvOst.reduce((a, o) => a + o.p[0], 0) / pvOst.length;
  const veins = {} as ProcGeometry['veins'];
  for (const side of ['R', 'L'] as const) {
    const these = pvOst.filter((o) => (side === 'R' ? o.p[0] < midX : o.p[0] >= midX)).sort((a, b) => b.p[1] - a.p[1]);
    these.forEach((o, j) => { const v = (side + (j === 0 ? 'S' : 'I')) as Vein; veins[v] = { ...o, name: VEIN_NAMES[v] }; leftRoute('pv' + v, o, 10); });
  }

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

  // ---------- open-heart surgery ----------
  const oCtr = mul(add(add(AV.c as V3, MV.c as V3), TV.c as V3), 1 / 3);
  targets.sternum = t(add(oCtr, [0, 0.06, 0.6]), 'Breastbone (sternotomy)', 18, [0, 0, 1]);
  const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const oAxis = nrm(D.axis.d as V3);
  const incision = (key: string, label: string, regions: number[], centre: { p: V3; n: V3 }, dir: V3, lenMm: number) => {
    const line = lineOnSurface(mesh, regions, centre.p, nrm(sub(dir, mul(centre.n, dot(dir, centre.n)))), lenMm * mm, 4, mm);
    line.forEach((q, i) => { targets[`${key}Cut${i + 1}`] = t(q.p, `${label}: cut mark ${i + 1}`, 3.5, q.n); });
    for (let i = 0; i < 3; i++) { const mid = mul(add(line[i].p, line[i + 1].p), 0.5); const s0 = nearestSurface(mesh, regions, mid); targets[`${key}Close${i + 1}`] = t(add(s0.p, mul(s0.n, 0.8 * mm)), `${label}: closing stitch ${i + 1}`, 3.5, s0.n); }
    const mid = mul(add(line[1].p, line[2].p), 0.5);
    targets[`${key}Open`] = t(add(mid, mul(centre.n, 3 * mm)), `${label} (hold open)`, 8, centre.n);
    return { p: mid, n: centre.n };
  };
  // right atrium: an incision parallel to the groove between atrium and ventricle
  const raC = surfacePoint(mesh, [2], (p) => -p[0] * 0.6 + p[2] * 1.0);
  const raInc = incision('ra', 'Right atrium', [2], raC, cross(oAxis, raC.n), 30);
  // aorta: across the front of the ascending aorta, about 18 mm above the valve
  const aoN = nrm(AV.n as V3);
  const aoC = nearestSurface(mesh, [4], add(add(AV.c as V3, mul(aoN, 18 * mm)), [0, 0, 0.12]));
  const aoInc = incision('ao', 'Aorta', [4], aoC, cross(aoN, aoC.n), 22);
  // left atrium: up and down along the groove on its right side (Sondergaard's groove), behind the right atrium
  const laC = surfacePoint(mesh, [3], (p) => -p[0] * 1.0 - p[2] * 0.3 + p[1] * 0.2);
  const laInc = incision('la', 'Left atrium', [3], laC, [0, 1, 0], 28);

  // VSD patch: stitches around the patch on the right-ventricle side; the lower edge carries the conduction bundle
  const oVsd = D.vsd; const oVn = nrm(oVsd.n as V3), oVp = oVsd.p as V3, oVr = oVsd.r;
  targets.vsdHole = t(oVp, 'The hole (patch goes on its right-ventricle side)', 7, oVn);
  const oDown: V3 = [0, -1, 0];
  const oRing6 = ringPts(oVp, oVn, oDown, oVr * 1.45, 6, Math.PI / 6 + Math.PI);   // ps5, ps6 end up at the bottom
  oRing6.forEach((q, i) => { targets[`ps${i + 1}`] = t(q, `Patch stitch ${i + 1}`, 3.2, oVn); });
  for (const k of [5, 6]) {
    const q = oRing6[k - 1]; const out = nrm(sub(q, oVp));
    targets[`ps${k}`] = t(add(oVp, mul(out, oVr * 1.85)), `Patch stitch ${k} (right-ventricle side, away from the edge)`, 3.2, oVn);
    targets[`ps${k}rim`] = t(add(oVp, mul(out, oVr * 1.1)), `Patch stitch ${k} (on the edge of the hole)`, 3.2, oVn);
  }
  // aortic valve: three cusps, six ring stitches; the one towards the septum lies near the conduction bundle
  const oAvc = AV.c as V3, oAvr = AV.r;
  ringPts(oAvc, aoN, AV.a as V3, oAvr * 0.45, 3).forEach((q, i) => { targets[`cusp${i + 1}`] = t(q, `Calcified cusp ${i + 1}`, 5, aoN); });
  const oToSeptum = sub(TV.c as V3, oAvc);
  ringPts(oAvc, aoN, oToSeptum, oAvr * 0.98, 6, -Math.PI).forEach((q, i) => { targets[`an${i + 1}`] = t(add(q, mul(aoN, 1.5 * mm)), `Valve-ring stitch ${i + 1}`, 3.2, aoN); });
  const oSept = ringPts(oAvc, aoN, oToSeptum, oAvr * 0.98, 1)[0];
  targets.an4 = t(add(oSept, mul(aoN, 2 * mm)), 'Valve-ring stitch 4 (small bite at the ring)', 3.2, aoN);
  targets.an4rim = t(add(ringPts(oAvc, aoN, oToSeptum, oAvr * 1.12, 1)[0], mul(aoN, -5 * mm)), 'Valve-ring stitch 4 (deep, below the ring)', 3.2, aoN);
  // mitral valve: oBack flap, edge-to-edge stitches, ring stitches
  const oMvc = MV.c as V3, oMvn = nrm(MV.n as V3), oMvr = MV.r;
  const oBack = mul(sub(AV.c as V3, oMvc), -1);
  targets.mvLeaflet = t(ringPts(oMvc, oMvn, oBack, oMvr * 0.5, 1)[0], 'Back (posterior) flap of the mitral valve', 6, oMvn);
  const oSide = ringPts(oMvc, oMvn, oBack, oMvr * 0.13, 4);
  targets.mvEdge1 = t(oSide[1], 'Edge-to-edge stitch 1', 3.2, oMvn); targets.mvEdge2 = t(oSide[3], 'Edge-to-edge stitch 2', 3.2, oMvn);
  ringPts(oMvc, oMvn, oBack, oMvr * 1.02, 4, Math.PI / 4).forEach((q, i) => { targets[`ring${i + 1}`] = t(add(q, mul(oMvn, -1.5 * mm)), `Ring stitch ${i + 1}`, 3.2, oMvn); });

  const plane = (work: V3, inc: V3) => { const n = nrm(sub(work, inc)); return { p: sub(work, mul(n, 10 * mm)), n }; };
  const openPlanes = { ra: plane(oVsd.c as V3, raInc.p), ao: plane(oAvc, aoInc.p), la: plane(oMvc, laInc.p) };
  const aoCan = nearestSurface(mesh, [4], add(add(oAvc, mul(aoN, 45 * mm)), [0, 0, 0.1]));
  const raCan = surfacePoint(mesh, [2], (p) => p[1] * 1.0 - p[0] * 0.4 + p[2] * 0.2);
  return { mm, routes, targets, openPlanes, cannula: { ao: aoCan, ra: raCan }, veins, laaOst };
}
