// The instruments in 3D on the beating heart: wires and catheters along their routes, the devices at the tip,
// pads, paddles and the drain needle, clickable target zones and the depth marker for the current step.
// Everything is built in heart coordinates and bends with the beating heart (same vertex shader).
import * as THREE from 'three';
import { varTube, type HeartSim } from '../heart/HeartSim';
import { add, at, mul, sub, nrm, type ProcGeometry, type Route, type V3 } from './geometry';
import type { ProcedureRun } from './runtime';
import type { ProcSnap } from '../app/store';

export const LAYER_TISSUE = 3, LAYER_DEV = 4, LAYER_JET = 5;
/** Coronary arteries again, drawn dark on the X-ray while contrast dye is injected (HeartSim enables it). */
export const LAYER_CONTRAST = 6;
/** How much of each cannula shows on the workstation (0-1 of its length). */
export const BENCH_CANNULA = 0.25;
const UP = new THREE.Vector3(0, 1, 0), _m = new THREE.Matrix4(), _n3 = new THREE.Matrix3(), _v = new THREE.Vector3();
const noRay = () => {};

/** A mesh whose geometry is re-written in heart coordinates when it moves (so the heart's deform shader bends it too). */
class Part {
  readonly mesh: THREE.Mesh; readonly ghost: THREE.Mesh;
  private base: Float32Array; private baseN: Float32Array; private key = '';
  constructor(g: THREE.BufferGeometry, mat: THREE.Material, ghostMat: THREE.Material, readonly local = new THREE.Matrix4()) {
    this.base = (g.attributes.position.array as Float32Array).slice(); this.baseN = (g.attributes.normal.array as Float32Array).slice();
    this.mesh = new THREE.Mesh(g, mat); this.ghost = new THREE.Mesh(g, ghostMat);
    for (const m of [this.mesh, this.ghost]) { m.frustumCulled = false; m.raycast = noRay; m.layers.enable(LAYER_DEV); }
    this.ghost.renderOrder = 960;
  }
  set visible(v: boolean) { this.mesh.visible = v; this.ghost.visible = v; }
  place(M: THREE.Matrix4) {
    _m.multiplyMatrices(M, this.local);
    const k = _m.elements.map((x) => x.toFixed(5)).join(); if (k === this.key) return; this.key = k;
    _n3.getNormalMatrix(_m);
    const p = this.mesh.geometry.attributes.position, n = this.mesh.geometry.attributes.normal;
    const P = p.array as Float32Array, N = n.array as Float32Array, B = this.base, BN = this.baseN;
    for (let i = 0; i < B.length; i += 3) {
      _v.set(B[i], B[i + 1], B[i + 2]).applyMatrix4(_m); P[i] = _v.x; P[i + 1] = _v.y; P[i + 2] = _v.z;
      _v.set(BN[i], BN[i + 1], BN[i + 2]).applyMatrix3(_n3).normalize(); N[i] = _v.x; N[i + 1] = _v.y; N[i + 2] = _v.z;
    }
    p.needsUpdate = true; n.needsUpdate = true;
  }
}

/** A tube along a whole route, shown from s0 to s1 with a draw range (no rebuilds while moving). */
class RouteTube {
  readonly mesh: THREE.Mesh; readonly ghost: THREE.Mesh;
  constructor(readonly route: Route, r: number, mat: THREE.Material, ghostMat: THREE.Material, private seg = 8) {
    const g = varTube(route.pts, route.pts.map(() => r), seg);
    this.mesh = new THREE.Mesh(g, mat); this.ghost = new THREE.Mesh(g, ghostMat);
    for (const m of [this.mesh, this.ghost]) { m.frustumCulled = false; m.raycast = noRay; m.layers.enable(LAYER_DEV); }
    this.ghost.renderOrder = 955;
  }
  private idx(s: number) { const c = this.route.cum; let lo = 0, hi = c.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m] <= s) lo = m; else hi = m; } return lo; }
  show(s0: number, s1: number) {
    const i0 = this.idx(Math.max(0, s0)), i1 = this.idx(Math.min(this.route.length, s1));
    const on = i1 > i0; this.mesh.visible = on; this.ghost.visible = on;
    if (on) this.mesh.geometry.setDrawRange(i0 * this.seg * 6, (i1 - i0) * this.seg * 6);
  }
  hide() { this.mesh.visible = false; this.ghost.visible = false; }
}

type Mats = Record<'wire' | 'cath' | 'ice' | 'steel' | 'white' | 'balloon' | 'fabric' | 'mesh' | 'capsule' | 'pad' | 'drain' | 'leaf' | 'suture' | 'cut' | 'blood' | 'arterial' | 'venous' | 'scar' | 'electrode', THREE.Material>;

export class ProcScene {
  readonly group = new THREE.Group();
  private mm: number;
  private mats: Mats; private ghosts = new Map<THREE.Material, THREE.Material>();
  private tubes = new Map<string, RouteTube>();
  private dev: Record<string, Part[]> = {};
  private targets = new Map<string, THREE.Mesh>();
  private ring: THREE.Mesh; private fan: THREE.Mesh;
  /** Open surgery kit. */
  private os!: { sternal: Part[]; clamp: Part[]; patch: Part[]; prosthesis: Part[]; ring: Part[]; blood: Part[]; blades: Part[]; marks: Map<string, Part>;
    cuts: Map<string, { mesh: THREE.Mesh; n: number }>; cannula: THREE.Mesh[]; stitchGeo: THREE.BufferGeometry };
  /** Hovered target id (set by the pointer handlers in the view). */
  hover: string | null = null;
  /** The heart on the theatre's workstation: no chest retractor round it, and softer zones (the theatre draws its own marker). */
  bench = false;
  private pr: number; private avR: number; private vsdR: number;

  constructor(private sim: HeartSim, private geo: ProcGeometry) {
    this.mm = geo.mm; const mm = this.mm;
    const P = (m: THREE.Material) => sim.patch(m, 'plain');
    const std = (color: number, metal: number, rough: number, extra: THREE.MeshStandardMaterialParameters = {}) => P(new THREE.MeshStandardMaterial({ color, metalness: metal, roughness: rough, ...extra }));
    this.mats = {
      wire: std(0xa9b1bb, 0.85, 0.28), cath: P(new THREE.MeshPhysicalMaterial({ color: 0x2c68d8, roughness: 0.32, clearcoat: 0.6 })),
      ice: std(0x3b3d42, 0.2, 0.45), steel: std(0xc9ced6, 0.95, 0.22), white: std(0xf1f1f4, 0.0, 0.6),
      balloon: P(new THREE.MeshPhysicalMaterial({ color: 0xd9e6f7, roughness: 0.15, transparent: true, opacity: 0.7, clearcoat: 1 })),
      fabric: std(0x8ea4c6, 0.3, 0.7, { transparent: true, opacity: 0.88, side: THREE.DoubleSide }), mesh: std(0xd7dbe2, 0.95, 0.25, { wireframe: true }),
      capsule: std(0x9aa0a8, 0.9, 0.3), pad: std(0xf4f4f6, 0, 0.8), drain: P(new THREE.MeshPhysicalMaterial({ color: 0xf0e4c2, roughness: 0.3, transparent: true, opacity: 0.75 })),
      leaf: std(0xf3e8de, 0, 0.5, { side: THREE.DoubleSide, transparent: true, opacity: 0.9 }),
      suture: std(0x1d3a8a, 0.1, 0.4), cut: std(0x3b0508, 0.0, 0.5),
      blood: P(new THREE.MeshPhysicalMaterial({ color: 0x7a0a0a, roughness: 0.1, clearcoat: 1, transparent: true, opacity: 0.85 })),
      // bypass tubing is clear plastic full of blood: bright red going in, dark red coming out
      arterial: std(0xa3121f, 0, 0.55), venous: std(0x4a0f22, 0, 0.55),
      // ablation scar: pale, slightly glowing so the rings read against the dark atrial wall
      scar: std(0xf1dcc0, 0, 0.8, { emissive: new THREE.Color(0x5a3a20), emissiveIntensity: 0.6 }), electrode: std(0xd8dde4, 0.9, 0.25),
    };
    const D = sim.D;
    const lad = D.coronary.LAD; const cut = Math.floor(lad.p.length / 4);
    this.pr = (lad.rr ?? lad.p.map(() => lad.r))[cut];
    this.avR = D.valves.aortic.r; this.vsdR = D.vsd.r;
    sim.heart.add(this.group); this.group.visible = false;

    // devices (local frame: +Y along the route, origin at the tip)
    const cyl = (r: number, h: number, seg = 16, open = false, y = 0) => { const g = new THREE.CylinderGeometry(r, r, h, seg, 1, open); g.translate(0, y, 0); return g; };
    this.dev.stent = [this.part(cyl(1, 1, 18), 'balloon'), this.part(new THREE.CylinderGeometry(1, 1, 1, 12, 6, true), 'mesh')];
    this.dev.tavr = [this.part(new THREE.CylinderGeometry(1, 1, 1, 14, 3, true), 'mesh'), this.part(new THREE.ConeGeometry(0.92, 0.55, 3, 1, true), 'leaf'), this.part(cyl(1.01, 0.32, 24, true, -0.3), 'fabric')];
    const arm = () => { const g = new THREE.BoxGeometry(1.3 * mm, 9 * mm, 3.6 * mm); g.translate(0, 4.5 * mm, 0); return g; };
    this.dev.clip = [this.part(cyl(2.1 * mm, 9 * mm, 14, false, -5 * mm), 'steel'), this.part(arm(), 'steel'), this.part(arm(), 'steel')];
    this.dev.occluder = [this.part(cyl(1.7 * mm, 14 * mm, 12, false, -7 * mm), 'mesh'), this.part(cyl(1, 1.2 * mm, 32), 'fabric'), this.part(cyl(1, 1.2 * mm, 32), 'fabric'),
      this.part(cyl(1, 1.3 * mm, 24, true), 'mesh'), this.part(cyl(1, 1.3 * mm, 24, true), 'mesh')];
    const cap = new THREE.CapsuleGeometry(3.3 * mm, 19 * mm, 6, 16); cap.translate(0, -13 * mm, 0);
    const tine = () => { const g = new THREE.BoxGeometry(0.5 * mm, 4 * mm, 0.9 * mm); g.translate(0, 1.6 * mm, 0); return g; };
    this.dev.leadless = [this.part(cap, 'capsule'), ...[0, 1, 2, 3].map(() => this.part(tine(), 'steel'))];
    this.dev.leadlessRa = [this.part(cap, 'capsule'), ...[0, 1, 2, 3].map(() => this.part(tine(), 'steel'))];   // the atrial capsule of two-chamber pacing
    const cone = new THREE.ConeGeometry(0.7 * mm, 3 * mm, 10); cone.translate(0, 1.5 * mm, 0);
    this.dev.transseptal = [this.part(cone, 'steel')];
    // Watchman: folded inside its sheath until deployed, then a parachute-shaped frame with a fabric face towards the atrium
    const dome = new THREE.SphereGeometry(1, 28, 12, 0, Math.PI * 2, 0, Math.PI * 0.55); dome.translate(0, -Math.cos(Math.PI * 0.55), 0);
    const face = new THREE.CylinderGeometry(1, 1, 1, 32); face.translate(0, 0.5, 0);
    this.dev.watchman = [this.part(cyl(3.4 * mm, 14 * mm, 16, false, 7 * mm), 'mesh'), this.part(dome, 'mesh'), this.part(face, 'fabric')];
    // pulsed field ablation catheter: five splines opened as a flower, four electrodes on each
    const FR = 15.5 * mm, pfaParts: Part[] = [];
    for (let k = 0; k < 5; k++) {
      const a = (k * 2 * Math.PI) / 5, c = (r: number, y: number, da = 0) => new THREE.Vector3(r * Math.cos(a + da), y, r * Math.sin(a + da));
      const curve = new THREE.CatmullRomCurve3([c(0, -11 * mm), c(FR * 0.45, -7 * mm), c(FR * 0.95, -1.5 * mm), c(FR * 0.82, 1 * mm, 0.32), c(FR * 0.35, 2.5 * mm, 0.62), c(0, 3 * mm)]);
      pfaParts.push(this.part(new THREE.TubeGeometry(curve, 40, 0.55 * mm, 6), 'cath'));
      for (const f of [0.38, 0.48, 0.58, 0.68]) { const e = new THREE.SphereGeometry(0.85 * mm, 8, 6); const q = curve.getPoint(f); e.translate(q.x, q.y, q.z); pfaParts.push(this.part(e, 'electrode')); }
    }
    this.dev.pfa = pfaParts;
    // scar left by the pulses, around each pulmonary vein: five spots after one pulse, a whole ring after two
    const arc = (from: number, len: number) => { const g = new THREE.TorusGeometry(9 * mm, 1.3 * mm, 8, 48, len); g.rotateZ(from); return g; };
    for (const v of ['LS', 'LI', 'RI', 'RS']) {
      this.dev['scar' + v] = [this.part(arc(0, Math.PI * 2), 'scar'), this.part(arc(0.5, Math.PI * 2 - 1.05), 'scar'),
        ...[0, 1, 2, 3, 4].map((k) => this.part(arc((k * 2 * Math.PI) / 5 - 0.32, 0.64), 'scar'))];
    }
    this.dev.iceTip = [this.part(cyl(1.6 * mm, 7 * mm, 14, false, -3.5 * mm), 'ice')];
    const pad = new THREE.BoxGeometry(46 * mm, 62 * mm, 2.4 * mm);
    this.dev.pads = [this.part(pad, 'pad'), this.part(pad.clone(), 'pad')];
    const spoon = () => [this.part(cyl(17 * mm, 2.6 * mm, 28), 'steel'), this.part(cyl(3 * mm, 75 * mm, 12, false, 38 * mm), 'steel')];
    this.dev.paddles = [...spoon(), ...spoon()];
    this.dev.syringe = [this.part(cyl(6 * mm, 42 * mm, 18, false, -21 * mm), 'white')];
    this.dev.sheathHub = [this.part(cyl(4 * mm, 11 * mm, 16, false, -5 * mm), 'white')];
    for (const parts of Object.values(this.dev)) for (const p of parts) { this.group.add(p.mesh, p.ghost); p.visible = false; }

    this.buildOpenKit();

    // depth marker for the current step and the ICE imaging fan
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.12, 8, 40), new THREE.MeshBasicMaterial({ color: 0x30d158, transparent: true, opacity: 0.9, depthTest: false, depthWrite: false }));
    this.ring.renderOrder = 990; this.ring.raycast = noRay; this.ring.visible = false; this.group.add(this.ring);
    this.fan = new THREE.Mesh(new THREE.CircleGeometry(60 * mm, 32, -Math.PI / 4, Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x5ac8fa, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }));
    this.fan.renderOrder = 970; this.fan.raycast = noRay; this.fan.visible = false; this.group.add(this.fan);

    // clickable target zones
    for (const [id, t] of Object.entries(geo.targets)) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(t.r, 24, 16), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.22, depthTest: false, depthWrite: false }));
      m.position.set(...t.p); m.renderOrder = 1000; m.visible = false; m.name = 'target:' + id; m.userData.target = id;
      // targets sit inside or behind the heart: they win the VR ray over the wall in front of them
      // (pointer-events order); with the mouse the view looks for a target anywhere along the ray
      m.raycast = function (this: THREE.Mesh, r: THREE.Raycaster, out: THREE.Intersection[]) {
        for (let o: THREE.Object3D | null = this; o; o = o.parent) if (!o.visible) return;
        THREE.Mesh.prototype.raycast.call(this, r, out);
      };
      (m as unknown as { pointerEventsOrder: number }).pointerEventsOrder = 5;
      this.targets.set(id, m); this.group.add(m);
    }
  }

  private ghost(m: THREE.Material) {
    let g = this.ghosts.get(m);
    if (!g) {
      const src = m as THREE.MeshStandardMaterial;
      g = this.sim.patch(new THREE.MeshBasicMaterial({ color: src.color, transparent: true, opacity: 0.38, depthTest: false, depthWrite: false, wireframe: src.wireframe }), 'plain');
      this.ghosts.set(m, g);
    }
    return g;
  }
  private part(g: THREE.BufferGeometry, mat: keyof Mats) { if (g.index) g = g.toNonIndexed(); return new Part(g, this.mats[mat], this.ghost(this.mats[mat])); }
  private tube(key: string, route: string, r: number, mat: keyof Mats) {
    let t = this.tubes.get(key);
    if (!t) { t = new RouteTube(this.geo.routes[route], r, this.mats[mat], this.ghost(this.mats[mat])); this.tubes.set(key, t); this.group.add(t.mesh, t.ghost); }
    return t;
  }

  /** Frame at distance s along a route: Y along the route, rolled by `roll` radians. */
  private frame(route: string, s: number, roll = 0): THREE.Matrix4 {
    const a = at(this.geo.routes[route], s);
    const y = new THREE.Vector3(...a.t), x = new THREE.Vector3().crossVectors(Math.abs(y.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : UP, y).normalize();
    const z = new THREE.Vector3().crossVectors(x, y);
    return new THREE.Matrix4().makeBasis(x, y, z).setPosition(...a.p).multiply(new THREE.Matrix4().makeRotationY(roll));
  }
  private at(p: V3, n: V3): THREE.Matrix4 {
    const z = new THREE.Vector3(...n).normalize(); const x = new THREE.Vector3().crossVectors(Math.abs(z.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : UP, z).normalize();
    return new THREE.Matrix4().makeBasis(x, new THREE.Vector3().crossVectors(z, x), z).setPosition(...p);
  }
  private show(name: string, ...on: boolean[]) { this.dev[name].forEach((p, i) => { p.visible = on[i] ?? on[0] ?? false; }); }
  private place(name: string, M: THREE.Matrix4, locals?: (THREE.Matrix4 | null)[]) {
    this.dev[name].forEach((p, i) => { const L = locals?.[i]; if (L) p.local.copy(L); p.place(M); });
  }

  private buildOpenKit() {
    const mm = this.mm, D = this.sim.D, T = this.geo.targets;
    const box = (x: number, y: number, z: number, ox = 0, oy = 0, oz = 0) => { const g = new THREE.BoxGeometry(x, y, z); g.translate(ox, oy, oz); return g; };
    const steel = 'steel' as const;
    // the sternal retractor frames the heart: two blades either side, the rack along the bottom
    const sternal = [this.part(box(4 * mm, 110 * mm, 9 * mm, -66 * mm, 0, 0), steel), this.part(box(4 * mm, 110 * mm, 9 * mm, 66 * mm, 0, 0), steel), this.part(box(140 * mm, 5 * mm, 4 * mm, 0, -58 * mm, 0), steel)];
    const clamp = [this.part(box(2.5 * mm, 40 * mm, 3 * mm, 0, 0, 2 * mm), steel), this.part(box(2.5 * mm, 40 * mm, 3 * mm, 0, 0, -2 * mm), steel), this.part(box(4 * mm, 26 * mm, 4 * mm, 0, 33 * mm, 0), steel)];
    const disc = new THREE.CylinderGeometry(1, 1, 1, 36);
    const patch = [this.part(disc, 'pad')];
    const torus = (r: number, t: number) => new THREE.TorusGeometry(r, t, 10, 48);
    const prosthesis = [this.part(torus(1, 0.12), 'white'), this.part(new THREE.ConeGeometry(0.9, 0.6, 3, 1, true), 'leaf')];
    const ring = [this.part(torus(1, 0.07), 'white')];
    const blood = [this.part(new THREE.SphereGeometry(1, 20, 14), 'blood')];
    const blades = [this.part(box(4 * mm, 3 * mm, 16 * mm, 0, 0, 8 * mm), steel), this.part(box(4 * mm, 3 * mm, 16 * mm, 0, 0, 8 * mm), steel)];
    for (const p of [...sternal, ...clamp, ...patch, ...prosthesis, ...ring, ...blood, ...blades]) { this.group.add(p.mesh, p.ghost); p.visible = false; }
    // heart-lung machine tubes: red blood back into the aorta, blue blood drained from the right atrium
    const tubeOut = (c: { p: V3; n: V3 }, mat: keyof Mats) => {
      const up: V3 = [0, 1, 0]; const pts: V3[] = [];
      for (let k = 0; k <= 12; k++) { const f = k / 12; pts.push([c.p[0] + c.n[0] * 90 * mm * f + up[0] * 60 * mm * f * f, c.p[1] + c.n[1] * 90 * mm * f + up[1] * 60 * mm * f * f, c.p[2] + c.n[2] * 90 * mm * f + up[2] * 60 * mm * f * f]); }
      const m = new THREE.Mesh(varTube(pts, pts.map(() => 3.2 * mm), 12), this.mats[mat]); m.raycast = noRay; m.frustumCulled = false; m.visible = false; this.group.add(m); return m;
    };
    const cannula = [tubeOut(this.geo.cannula.ao, 'arterial'), tubeOut(this.geo.cannula.ra, 'venous')];
    this.os = { sternal, clamp, patch, prosthesis, ring, blood, blades, marks: new Map(), cuts: new Map(), cannula, stitchGeo: torus(1.8 * mm, 0.55 * mm) };
    void D; void T;
  }

  private updateOpen(run: ProcedureRun) {
    const o = run.d.open, os = this.os, T = this.geo.targets, D = this.sim.D, mm = this.mm, live = !run.done;
    const all = [...os.sternal, ...os.clamp, ...os.patch, ...os.prosthesis, ...os.ring, ...os.blood, ...os.blades];
    for (const p of all) p.visible = false;
    os.cannula[0].visible = os.cannula[1].visible = o.bypass;
    // on the workstation only the first part: the theatre's own blood lines carry on from there (BENCH_CANNULA)
    for (const c of os.cannula) c.geometry.setDrawRange(0, this.bench ? BENCH_CANNULA * 12 * 12 * 6 : Infinity);
    if (!['vsdPatch', 'avr', 'mvRepair'].includes(run.id)) { for (const m of os.marks.values()) m.visible = false; for (const c of os.cuts.values()) c.mesh.visible = false; this.sim.valveHide.clear(); return; }
    if (o.chest && live && !o.site && !o.clamp && !this.bench) { const t = T.sternum; const M = this.at(add(t.p, [0, -0.06, -0.2]), t.n ?? [0, 0, 1]); for (const p of os.sternal) { p.place(M); p.visible = true; } }
    if (o.clamp) {
      const n = nrm(D.valves.aortic.n as V3); const c = add(D.valves.aortic.c as V3, mul(n, 32 * mm));
      const M = this.at(c, [0, 0, 1]).multiply(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...n))));
      for (const p of os.clamp) { p.place(M); p.visible = true; }
    }
    // cut lines and their retractor blades
    for (const site of ['ra', 'ao', 'la']) {
      const keys = [1, 2, 3, 4].map((i) => `${site}Cut${i}`).filter((k) => o.marks[k]);
      let c = os.cuts.get(site);
      if (keys.length >= 2 && (!c || c.n !== keys.length)) {
        if (c) { this.group.remove(c.mesh); c.mesh.geometry.dispose(); }
        const pts = keys.map((k) => add(T[k].p, mul(nrm(T[k].n ?? [0, 0, 1]), 0.6 * mm)));
        const dense: V3[] = []; for (let i = 0; i + 1 < pts.length; i++) for (let f = 0; f < 6; f++) dense.push(add(pts[i], mul(sub(pts[i + 1], pts[i]), f / 6))); dense.push(pts[pts.length - 1]);
        const mesh = new THREE.Mesh(varTube(dense, dense.map(() => 1.3 * mm), 8), this.mats.cut); mesh.raycast = noRay; mesh.frustumCulled = false; this.group.add(mesh);
        c = { mesh, n: keys.length }; os.cuts.set(site, c);
      }
      if (c) c.mesh.visible = keys.length >= 2 && !o.marks[`${site}Close3`];
      if (o.site === site && live) {
        const a = T[`${site}Cut1`], b = T[`${site}Cut4`];
        [a, b].forEach((t, i) => { const p = os.blades[i]; p.place(this.at(t.p, t.n ?? [0, 0, 1])); p.visible = true; });
      }
    }
    // stitches (and removed cusps)
    for (const [k, mark] of Object.entries(o.marks)) {
      if (k.includes('Cut') || k.startsWith('cusp')) continue;
      let p = os.marks.get(k);
      if (!p) {
        p = this.part(os.stitchGeo.clone(), 'suture');
        this.group.add(p.mesh, p.ghost); os.marks.set(k, p);
        const t = T[mark === 'risky' ? Object.keys(T).find((x) => x === k + 'rim') ?? k : k];
        p.place(this.at(t.p, t.n ?? [0, 0, 1]));
      }
      p.visible = true;
    }
    for (const [k, p] of os.marks) if (!o.marks[k]) p.visible = false;
    // the old aortic cusps are gone once all three are cut out
    if (run.id === 'avr' && ['cusp1', 'cusp2', 'cusp3'].every((k) => o.marks[k]) && !run.done) this.sim.valveHide.add('aortic'); else this.sim.valveHide.delete('aortic');
    if (o.patch && live) {
      const v = D.vsd; const M = this.at(v.p as V3, v.n as V3).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)).multiply(new THREE.Matrix4().makeScale(v.r * 1.7, 0.8 * mm, v.r * 1.7));
      os.patch[0].place(M); os.patch[0].visible = true;
    }
    if (o.valveSeated) {
      const a = D.valves.aortic; const n = nrm(a.n as V3);
      const M = this.at(a.c as V3, n).multiply(new THREE.Matrix4().makeScale(a.r * 1.02, a.r * 1.02, a.r * 1.02));
      os.prosthesis[0].place(M); os.prosthesis[0].visible = true;
      if (live) { os.prosthesis[1].place(this.at(a.c as V3, n).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)).multiply(new THREE.Matrix4().makeScale(a.r * 0.95, a.r * 0.7, a.r * 0.95))); os.prosthesis[1].visible = true; }
    }
    if (o.ringSeated) {
      const m = D.valves.mitral; const M = this.at(m.c as V3, nrm(m.n as V3)).multiply(new THREE.Matrix4().makeScale(m.r * 1.0, m.r * 0.85, m.r));
      os.ring[0].place(M); os.ring[0].visible = true;
    }
    if (o.bleeding > 0.02 && live) {
      // blood pooling over the incision: a shallow glossy pool that shrinks as the suction clears it
      const site = ({ vsdPatch: 'ra', avr: 'ao', mvRepair: 'la' } as Record<string, string>)[run.id];
      const t = T[`${site}Open`]; const s0 = 16 * mm * (0.35 + 0.65 * o.bleeding);
      os.blood[0].place(this.at(t.p, t.n ?? [0, 0, 1]).multiply(new THREE.Matrix4().makeScale(s0, s0 * 0.8, 2.2 * mm))); os.blood[0].visible = true;
    }
  }

  /** ICE probe tip (in the right atrium) and what it is aimed at, in heart coordinates. */
  iceView(run: ProcedureRun | null): { tip: V3; focus: V3 } | null {
    if (!run?.d.ice) return null;
    const pacer = this.geo.routes.pacer, ra = this.sim.D.atria.RA as V3;
    let s = 0, bd = Infinity; pacer.pts.forEach((p, i) => { const d = Math.hypot(p[0] - ra[0], p[1] - ra[1], p[2] - ra[2]); if (d < bd) { bd = d; s = pacer.cum[i]; } });
    const tip = at(pacer, s - 4 * this.mm).p;
    const D = this.sim.D; const T = this.geo.targets;
    let focus: V3 = D.valves.tricuspid.c as V3;
    if (run.id === 'occluder') focus = D.vsd.c as V3;
    if (run.id === 'clip') focus = run.d.clip.crossed ? (D.valves.mitral.c as V3) : T.fossa.p;
    if (run.id === 'cardioversion') focus = T.laa.p;
    if (run.id === 'watchman') focus = run.d.clip.crossed ? this.geo.laaOst.p : T.laa.p;
    if (run.id === 'pfa') { const r = run.d.dev?.route; focus = r && r.startsWith('pv') && run.d.clip.crossed ? this.geo.veins[r.slice(2) as 'LS'].p : T.laa.p; }
    return { tip, focus };
  }

  update(run: ProcedureRun | null, snap: ProcSnap | null, time: number) {
    this.group.visible = !!run;
    if (!run) { this.sim.valveHide.clear(); return; }
    this.updateOpen(run);
    const d = run.d, mm = this.mm, routes = this.geo.routes, live = !run.done;
    for (const t of this.tubes.values()) t.hide();
    for (const k of Object.keys(this.dev)) this.show(k, false);

    // sheath at the entry, guidewire, catheter shaft to the device
    if (d.sheath) {
      const r = d.sheath === 'artery' ? (run.id === 'tavr' ? 'aortic' : 'coronary') : (({ occluder: 'vsd', clip: 'clip', watchman: 'laa', pfa: d.dev?.route.startsWith('pv') ? d.dev.route : 'pvLS' } as Record<string, string>)[run.id] ?? 'pacer');
      this.tube('sheath:' + r, r, 1.9 * mm, 'white').show(0, 22 * mm);
      this.place('sheathHub', this.frame(r, 0)); this.show('sheathHub', true);
    }
    if (d.wire && live) this.tube('wire:' + d.wire.route, d.wire.route, 0.45 * mm, 'wire').show(0, d.wire.tip);
    const dv = d.dev;
    if (dv && live && dv.tool !== 'guidewire') {
      const shaftEnd = dv.tip - (({ stent: 8, tavr: 11, clip: 10, occluder: 14, leadless: 23, transseptal: 0, watchman: 0, pfa: 11 } as Record<string, number>)[dv.tool] ?? 0) * mm;
      this.tube('cath:' + dv.route, dv.route, 1.15 * mm, 'cath').show(0, shaftEnd);
    }

    // devices: in the hand or left in place
    const S = (k: 'stent' | 'tavr' | 'occluder' | 'clip' | 'leadless') => d.left[k] ?? (dv && dv.tool === k ? { route: dv.route, s: dv.tip } : null);
    const st = S('stent');
    if (st) {
      const e = d.stent, r = this.pr * (0.42 + 0.66 * e), L = 14 * mm;
      this.place('stent', this.frame(st.route, st.s), [new THREE.Matrix4().makeScale(r * 0.96, L, r * 0.96), new THREE.Matrix4().makeScale(r * 1.02, L * 1.02, r * 1.02)]);
      this.show('stent', !d.left.stent, true);
    }
    const tv = S('tavr');
    if (tv) {
      const e = d.tavr, r = 3.4 * mm + (this.avR * 0.9 - 3.4 * mm) * e, L = 21 * mm;
      const sc = new THREE.Matrix4().makeScale(r, L, r);
      this.place('tavr', this.frame(tv.route, tv.s, 0.3), [sc, sc.clone().multiply(new THREE.Matrix4().makeRotationX(Math.PI)), sc]);
      this.show('tavr', true, e > 0.6, true);
    }
    const cl = S('clip');
    if (cl) {
      const a = (d.clip.closed ? 0 : d.clip.open) * 0.95;
      this.place('clip', this.frame(cl.route, cl.s, THREE.MathUtils.degToRad(d.clip.angle)), [null, new THREE.Matrix4().makeRotationZ(a), new THREE.Matrix4().makeRotationZ(-a)]);
      this.show('clip', true);
    }
    const oc = S('occluder');
    if (oc) {
      const R = this.vsdR * 1.65, M = this.frame(oc.route, oc.s), sc = new THREE.Matrix4().makeScale(R, 1, R);
      const back = new THREE.Matrix4().makeTranslation(0, -9 * mm, 0).multiply(sc);
      this.place('occluder', M, [null, sc, back, sc, back]);
      const L = d.occluder.left, Rr = d.occluder.right;
      this.dev.occluder[0].visible = !L; this.dev.occluder[1].visible = L; this.dev.occluder[3].visible = L;
      this.dev.occluder[2].visible = Rr; this.dev.occluder[4].visible = Rr;
    }
    // two-chamber pacing: the capsule on its way to (or fixed in) the right atrial appendage
    const onRa = dv && dv.tool === 'leadless' && dv.route === 'pacerRa';
    const la2 = d.left.leadlessRa ?? (onRa ? { route: dv!.route, s: dv!.tip } : null);
    if (la2) {
      const sp = d.leadless.fixedRa ? 0.9 : 0.25;
      this.place('leadlessRa', this.frame(la2.route, la2.s), [null, ...[0, 1, 2, 3].map((i) => new THREE.Matrix4().makeRotationY(i * Math.PI / 2).multiply(new THREE.Matrix4().makeRotationX(sp)))]);
      this.show('leadlessRa', true);
    }
    const ll = onRa ? d.left.leadless ?? null : S('leadless');
    if (ll) {
      const sp = d.leadless.fixed ? 0.9 : 0.25;
      this.place('leadless', this.frame(ll.route, ll.s), [null, ...[0, 1, 2, 3].map((i) => new THREE.Matrix4().makeRotationY(i * Math.PI / 2).multiply(new THREE.Matrix4().makeRotationX(sp)))]);
      this.show('leadless', true);
    }
    if (dv && dv.tool === 'transseptal' && live) { this.place('transseptal', this.frame(dv.route, dv.tip)); this.show('transseptal', true); }
    const wm = d.left.watchman ?? (dv && dv.tool === 'watchman' ? { route: dv.route, s: dv.tip } : null);
    if (wm) {
      const R = (d.watchman.size / 2) * mm * 0.92, open = d.watchman.deployed;
      this.place('watchman', this.frame(wm.route, wm.s), [null, new THREE.Matrix4().makeScale(R, R * 1.05, R), new THREE.Matrix4().makeScale(R, 0.9 * mm, R)]);
      this.show('watchman', !open, open, open);
    }
    if (dv && dv.tool === 'pfa' && live) {
      // the splines turn with the catheter: a fifth of a turn between the two pulses
      const fired = d.pfa.fired[dv.route.slice(2) as 'LS'] ?? 0;
      const roll = THREE.MathUtils.degToRad(run.step?.kind === 'rotate' ? 36 - d.clip.angle : fired === 1 ? 36 : 0);
      this.place('pfa', this.frame(dv.route, dv.tip, roll)); this.show('pfa', true);
    }
    for (const v of ['LS', 'LI', 'RI', 'RS'] as const) {
      const n = d.pfa.fired[v] ?? 0; const key = 'scar' + v;
      if (!n) continue;
      const o = this.geo.veins[v]; this.place(key, this.at(add(o.p, mul(o.n, 1.2 * mm)), o.n));
      const gap = !!d.pfa.gap[v];
      this.dev[key].forEach((p, i) => { p.visible = n >= 2 ? (gap ? i === 1 : i === 0) : i >= 2; });
    }

    // ICE probe in the right atrium and its imaging fan
    const ice = this.iceView(run);
    if (ice && live) {
      const pacer = routes.pacer;
      let s = 0, bd = Infinity; pacer.pts.forEach((p, i) => { const q = Math.hypot(p[0] - ice.tip[0], p[1] - ice.tip[1], p[2] - ice.tip[2]); if (q < bd) { bd = q; s = pacer.cum[i]; } });
      this.tube('ice', 'pacer', 1.35 * mm, 'ice').show(0, s - 3 * mm);
      const dir = nrm(sub(ice.focus, ice.tip));
      this.place('iceTip', this.at(ice.tip, dir).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)));
      this.show('iceTip', true);
      // fan in the plane that holds the probe direction and the heart's long axis
      const y = new THREE.Vector3(...dir), ax = new THREE.Vector3(...(this.sim.D.axis.d as V3));
      const nrmv = new THREE.Vector3().crossVectors(y, ax).normalize(); const x = new THREE.Vector3().crossVectors(y, nrmv);
      this.fan.matrixAutoUpdate = false;
      this.fan.matrix.makeBasis(x, y, nrmv).setPosition(...ice.tip).multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 2));
      this.fan.visible = true;
    } else this.fan.visible = false;

    // pacing wire, pads, paddles, drain needle
    if (d.pacingWire) this.tube('pacing', 'pacer', 0.55 * mm, 'wire').show(0, routes.pacer.length);
    const T = this.geo.targets, C0 = this.sim.C0;
    const outward = (id: string): V3 => T[id].n ?? nrm(sub(T[id].p, [C0.x, C0.y, C0.z]));
    if (d.pads.length) {
      d.pads.forEach((id, i) => { const p = this.dev.pads[i]; p.place(this.at(T[id].p, outward(id))); p.visible = true; });
    }
    if (d.paddles.length) {
      d.paddles.forEach((id, i) => {
        const n = outward(id); const p = T[id].p; const M = this.at([p[0] + n[0] * 2 * mm, p[1] + n[1] * 2 * mm, p[2] + n[2] * 2 * mm], n).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2));
        this.dev.paddles[i * 2].place(M); this.dev.paddles[i * 2 + 1].place(M); this.dev.paddles[i * 2].visible = true; this.dev.paddles[i * 2 + 1].visible = true;
      });
    }
    if (d.needle != null) {
      if (d.drainLeft) this.tube('drainTube', 'drain', 1.1 * mm, 'drain').show(0, d.needle);
      else if (live) {
        this.tube('needle', 'drain', 0.6 * mm, 'steel').show(0, d.needle);
        this.place('syringe', this.frame('drain', 0)); this.show('syringe', true);
      }
    }

    // depth marker for the step being done
    const s = run.step; const ctx = run.ctx(s);
    const showRing = !!snap?.showGuide && !!ctx && live && s?.kind !== 'reach';
    this.ring.visible = showRing;
    if (showRing && ctx) {
      const r = routes[ctx.route]; const m = r.marks[ctx.mark];
      const a = at(r, m); const tol = snap?.tol ?? 3;
      this.ring.position.set(...a.p); this.ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...a.t));
      const sz = ctx.route === 'coronary' ? this.pr * 2.2 : ctx.route === 'drain' ? 5 * mm : 8 * mm;
      this.ring.scale.setScalar(sz);
      const ok = snap?.offMm != null && Math.abs(snap.offMm) <= tol;
      (this.ring.material as THREE.MeshBasicMaterial).color.set(ok ? 0x30d158 : 0xffd60a);
    }

    // target zones: all of this procedure's targets; the guided one glows
    const pulse = 0.5 + 0.5 * Math.sin(time * 5);
    for (const [id, m] of this.targets) {
      const used = !!snap && snap.targets.includes(id) && live;
      m.visible = used;
      if (!used) continue;
      const mat = m.material as THREE.MeshBasicMaterial;
      const cur = (snap!.target === id || snap!.guidePts.includes(id)) && snap!.showGuide;
      const risky = snap!.riskyPts.includes(id) && snap!.showGuide;
      const small = id !== snap!.target && (snap!.guidePts.length > 0 || snap!.riskyPts.length > 0);
      mat.color.set(cur ? 0x30d158 : risky ? 0xff9f0a : this.hover === id ? 0x64d2ff : 0xffffff);
      mat.opacity = this.bench && !small ? (cur ? 0.1 + 0.08 * pulse : 0.06) : cur ? 0.45 + 0.3 * pulse : risky ? 0.55 : this.hover === id ? 0.6 : small ? 0.5 : 0.18;
    }
  }

  /** Target id of a hit object, if it is a target zone. */
  static targetOf(o: THREE.Object3D | null | undefined): string | null { return (o?.userData?.target as string) ?? null; }
}
