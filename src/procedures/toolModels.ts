// Instrument models built from simple shapes, at real size (metres), for the 3D tray and the tool cards.
// Each model can animate itself "in action" (jaws closing, a balloon inflating, a plug opening...).
import * as THREE from 'three';
import type { ToolId } from './defs';
import { pbr } from '../app/pbr';

export interface ToolModel { group: THREE.Group; animate: (t: number) => void }

const M = {
  steel: new THREE.MeshStandardMaterial({ color: 0xd2d7dd, metalness: 1, ...pbr('polished'), roughness: 1 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x6b7078, metalness: 1, ...pbr('brushed'), roughness: 1 }),
  gold: new THREE.MeshStandardMaterial({ color: 0xd8b36a, metalness: 1, ...pbr('polished'), roughness: 1 }),
  blue: new THREE.MeshStandardMaterial({ color: 0x2f6fb5, ...pbr('plastic'), roughness: 1 }),
  white: new THREE.MeshStandardMaterial({ color: 0xf2f2ee, ...pbr('plastic'), roughness: 1 }),
  clear: new THREE.MeshPhysicalMaterial({ color: 0xe6f2f7, roughness: 0.1, transmission: 0.6, transparent: true, opacity: 0.6, thickness: 0.002 }),
  balloon: new THREE.MeshPhysicalMaterial({ color: 0x9ad0ff, roughness: 0.15, transparent: true, opacity: 0.7 }),
  fabric: new THREE.MeshStandardMaterial({ color: 0xece6da, ...pbr('cloth'), roughness: 1, side: THREE.DoubleSide }),
  tissue: new THREE.MeshStandardMaterial({ color: 0xe8dcc8, roughness: 0.7, side: THREE.DoubleSide }),
  pad: new THREE.MeshStandardMaterial({ color: 0xf5f5f5, roughness: 0.8 }),
  gel: new THREE.MeshStandardMaterial({ color: 0x8fb6d9, roughness: 0.3 }),
  red: new THREE.MeshStandardMaterial({ color: 0xc0392b, roughness: 0.5 }),
  suture: new THREE.MeshStandardMaterial({ color: 0x1d3a8a, roughness: 0.5 }),
};

const box = (x: number, y: number, z: number, m: THREE.Material, p: [number, number, number] = [0, 0, 0]) => { const o = new THREE.Mesh(new THREE.BoxGeometry(x, y, z), m); o.position.set(...p); return o; };
const cyl = (r: number, h: number, m: THREE.Material, p: [number, number, number] = [0, 0, 0], r2 = r) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r2, h, 20), m); o.position.set(...p); return o; };
const tube = (pts: [number, number, number][], r: number, m: THREE.Material, seg = 64) =>
  new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), seg, r, 8), m);
const ring = (R: number, r: number, m: THREE.Material, arc = Math.PI * 2) => new THREE.Mesh(new THREE.TorusGeometry(R, r, 10, 40, arc), m);
/** A coiled catheter lying flat (the way catheters come packed), ending at +x. */
const coil = (m: THREE.Material, r = 0.0016) => {
  const pts: [number, number, number][] = [];
  for (let k = 0; k <= 80; k++) { const a = (k / 80) * Math.PI * 3.2, R = 0.045 - k * 0.00022; pts.push([Math.cos(a) * R - 0.02, 0, Math.sin(a) * R]); }
  pts.push([0.06, 0, 0.0]);
  return tube(pts, r, m, 200);
};
const pivotGroup = (...o: THREE.Object3D[]) => { const g = new THREE.Group(); g.add(...o); return g; };

/** Two arms joined at a pivot (scissors, needle holder) or at the back (forceps); open() sets the opening 0..1. */
function hinged(kind: 'scissors' | 'needleHolder' | 'forceps'): ToolModel {
  const g = new THREE.Group();
  const arm = (side: number) => {
    const a = new THREE.Group();
    if (kind === 'forceps') {
      a.add(box(0.12, 0.0016, 0.006, M.steel, [0.06, 0, 0]));
      a.add(box(0.03, 0.0018, 0.0025, M.dark, [0.125, 0, 0]));   // serrated tip
    } else {
      a.add(box(0.085, 0.0035, 0.004, M.steel, [-0.0425, 0, 0]));                              // shank
      const h = ring(0.009, 0.0016, kind === 'needleHolder' ? M.gold : M.steel); h.position.set(-0.092, 0, side * 0.006); h.rotation.x = Math.PI / 2; a.add(h);
      a.add(kind === 'scissors' ? box(0.055, 0.0012, 0.005, M.steel, [0.0275, 0, 0]) : box(0.022, 0.003, 0.004, M.dark, [0.011, 0, 0]));
    }
    a.rotation.y = side * 0.001; return a;
  };
  const a = arm(1), b = arm(-1); g.add(a, b);
  if (kind === 'needleHolder') { const n = ring(0.006, 0.0005, M.steel, Math.PI); n.position.set(0.024, 0, 0); n.rotation.z = Math.PI / 2; a.add(n); }
  const open = (k: number) => {
    const ang = kind === 'forceps' ? 0.08 * k : 0.22 * k;
    a.rotation.y = ang; b.rotation.y = -ang;
  };
  open(0.6);
  return { group: g, animate: (t) => open(0.5 + 0.5 * Math.sin(t * 2.2)) };
}

let packed = true;
/** A catheter (coiled as packed, or a short straight end for close-ups) with a device at its tip, made by `tip`, which can animate. */
function catheter(m: THREE.Material, tip?: (g: THREE.Group) => ((t: number) => void) | void): ToolModel {
  const g = new THREE.Group(); g.add(packed ? coil(m) : tube([[0.035, 0, 0], [0.06, 0, 0]], 0.0016, m === M.white ? M.dark : m, 8));
  const end = new THREE.Group(); end.position.set(0.06, 0, 0); g.add(end);
  const anim = tip?.(end);
  return { group: g, animate: (t) => { if (anim) anim(t); } };
}

/** `closeUp`: catheters show just their working end instead of the whole coil. */
export function makeToolModel(id: ToolId, closeUp = false): ToolModel {
  packed = !closeUp;
  try { return build(id); } finally { packed = true; }
}

function build(id: ToolId): ToolModel {
  switch (id) {
    case 'forceps': case 'scissors': case 'needleHolder': return hinged(id);
    case 'probe': { const g = pivotGroup(cyl(0.0015, 0.16, M.steel, [0, 0, 0]), new THREE.Mesh(new THREE.SphereGeometry(0.003, 16, 10), M.steel)); g.children[0].rotation.z = Math.PI / 2; g.children[1].position.set(0.08, 0, 0); const h = cyl(0.004, 0.05, M.dark); h.rotation.z = Math.PI / 2; h.position.set(-0.07, 0, 0); g.add(h); return { group: g, animate: () => {} }; }
    case 'retractor': {
      // atrial retractor: a handle and a bent, slightly curved blade
      const g = new THREE.Group(); const hnd = cyl(0.004, 0.12, M.steel); hnd.rotation.z = Math.PI / 2; g.add(hnd);
      const blade = box(0.004, 0.04, 0.022, M.steel, [0.062, -0.02, 0]); g.add(blade);
      return { group: g, animate: (t) => { g.rotation.z = 0.15 * Math.sin(t * 1.5); } };
    }
    case 'suction': {
      // Yankauer suction: a curved clear tube with a bulbous tip
      const g = new THREE.Group(); g.add(tube([[-0.1, 0, 0], [-0.02, 0.004, 0], [0.04, 0, 0], [0.07, -0.012, 0]], 0.0045, M.clear));
      const tipM = new THREE.Mesh(new THREE.SphereGeometry(0.005, 14, 10), M.clear); tipM.position.set(0.072, -0.013, 0); g.add(tipM);
      return { group: g, animate: () => {} };
    }
    case 'paddles': {
      const g = new THREE.Group();
      for (const s of [-1, 1]) {
        const h = cyl(0.007, 0.15, M.dark); h.rotation.z = Math.PI / 2; h.position.set(-0.03, 0, s * 0.022); g.add(h);
        const sp = cyl(0.022, 0.003, M.steel); sp.position.set(0.065, 0, s * 0.022); g.add(sp);
      }
      return { group: g, animate: (t) => { const k = 0.022 + 0.01 * Math.max(0, Math.sin(t * 2)); g.children.forEach((c, i) => { c.position.z = (i < 2 ? -1 : 1) * k; }); } };
    }
    case 'patch': { const p = new THREE.Mesh(new THREE.CircleGeometry(0.012, 32), M.tissue); p.rotation.x = -Math.PI / 2; p.scale.set(1.3, 1, 1); return { group: pivotGroup(p), animate: () => {} }; }
    case 'prosthesis': {
      // surgical valve: a sewing ring, three posts and three leaflets
      const g = new THREE.Group(); const sr = ring(0.012, 0.0028, M.fabric); sr.rotation.x = Math.PI / 2; g.add(sr);
      const leaf: THREE.Mesh[] = [];
      for (let k = 0; k < 3; k++) {
        const a = (k * Math.PI * 2) / 3; g.add(cyl(0.0012, 0.012, M.white, [Math.cos(a) * 0.011, 0.006, Math.sin(a) * 0.011]));
        const l = new THREE.Mesh(new THREE.CircleGeometry(0.0085, 16, 0, Math.PI), M.tissue); l.position.set(Math.cos(a + Math.PI / 3) * 0.004, 0.004, Math.sin(a + Math.PI / 3) * 0.004); l.rotation.set(-1.1, -(a + Math.PI / 3) + Math.PI / 2, 0); g.add(l); leaf.push(l);
      }
      return { group: g, animate: (t) => { const o = 0.5 + 0.5 * Math.sin(t * 2.5); leaf.forEach((l) => { l.rotation.x = -1.1 - 0.4 * o; }); } };
    }
    case 'ring': { const r = ring(0.014, 0.0018, M.fabric, Math.PI * 1.75); r.rotation.x = Math.PI / 2; r.scale.set(1.2, 1, 1); return { group: pivotGroup(r), animate: () => {} }; }
    case 'needle': {
      const g = new THREE.Group(); const n = cyl(0.0008, 0.09, M.steel); n.rotation.z = Math.PI / 2; n.position.x = 0.045; g.add(n);
      const syr = cyl(0.007, 0.06, M.clear); syr.rotation.z = Math.PI / 2; syr.position.x = -0.03; g.add(syr);
      const plunger = cyl(0.006, 0.05, M.white); plunger.rotation.z = Math.PI / 2; plunger.position.x = -0.05; g.add(plunger);
      return { group: g, animate: (t) => { plunger.position.x = -0.05 - 0.015 * (0.5 + 0.5 * Math.sin(t * 1.5)); } };
    }
    case 'sheath': {
      const g = new THREE.Group(); const s = cyl(0.0025, 0.11, M.blue); s.rotation.z = Math.PI / 2; s.position.x = 0.04; g.add(s);
      const hub = cyl(0.007, 0.02, M.white); hub.rotation.z = Math.PI / 2; hub.position.x = -0.025; g.add(hub);
      g.add(tube([[-0.025, 0, 0.006], [-0.03, 0, 0.03], [-0.05, 0, 0.05]], 0.0013, M.clear));
      return { group: g, animate: () => {} };
    }
    case 'guidewire': {
      const pts: [number, number, number][] = [];
      for (let k = 0; k <= 120; k++) { const a = (k / 120) * Math.PI * 6; pts.push([Math.cos(a) * 0.05, k * 0.00002, Math.sin(a) * 0.05]); }
      pts.push([0.08, 0, -0.01], [0.09, 0, 0.0]);
      return { group: pivotGroup(tube(pts, 0.0005, M.steel, 400)), animate: () => {} };
    }
    case 'pacingWire': return catheter(M.white, (e) => { e.add(cyl(0.0015, 0.004, M.steel, [0.002, 0, 0])); });
    case 'transseptal': {
      const g = new THREE.Group(); g.add(tube([[-0.12, 0, 0], [0.04, 0, 0], [0.07, 0, 0.012], [0.085, 0, 0.03]], 0.0009, M.steel, 120));
      const hub = cyl(0.004, 0.025, M.dark); hub.rotation.z = Math.PI / 2; hub.position.x = -0.13; g.add(hub);
      return { group: g, animate: () => {} };
    }
    case 'ice': return catheter(M.dark, (e) => { const tr = cyl(0.0022, 0.012, M.gold); tr.rotation.z = Math.PI / 2; tr.position.x = 0.006; e.add(tr); });
    case 'stent': return catheter(M.blue, (e) => {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.022, 20, 1, true), M.balloon); b.rotation.z = Math.PI / 2; b.position.x = 0.012; e.add(b);
      const s = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.018, 12, 6, true), new THREE.MeshStandardMaterial({ color: 0xc9ced6, metalness: 0.9, roughness: 0.3, wireframe: true })); s.rotation.z = Math.PI / 2; s.position.x = 0.012; e.add(s);
      return (t: number) => { const r = 0.0018 + 0.0017 * (0.5 + 0.5 * Math.sin(t * 1.8)); b.scale.set(r, 1, r); s.scale.set(r * 0.98, 1, r * 0.98); };
    });
    case 'tavr': return catheter(M.white, (e) => {
      const f = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.022, 18, 5, true), new THREE.MeshStandardMaterial({ color: 0xd0d4da, metalness: 0.9, roughness: 0.3, wireframe: true })); f.rotation.z = Math.PI / 2; f.position.x = 0.013; e.add(f);
      return (t: number) => { const r = 0.004 + 0.008 * (0.5 + 0.5 * Math.sin(t * 1.3)); f.scale.set(r, 1, r); };
    });
    case 'clip': return catheter(M.white, (e) => {
      const body = cyl(0.002, 0.01, M.steel); body.rotation.z = Math.PI / 2; body.position.x = 0.005; e.add(body);
      const arms = [box(0.009, 0.0012, 0.003, M.steel, [0.0045, 0, 0]), box(0.009, 0.0012, 0.003, M.steel, [0.0045, 0, 0])];
      const pivots = arms.map((a, i) => { const p = new THREE.Group(); p.position.x = 0.01; p.add(a); p.rotation.z = i ? 0.6 : -0.6; e.add(p); return p; });
      return (t: number) => { const k = 0.6 * (0.5 + 0.5 * Math.sin(t * 1.6)); pivots[0].rotation.z = -k - 0.6; pivots[1].rotation.z = k + 0.6; };
    });
    case 'occluder': return catheter(M.white, (e) => {
      const d1 = cyl(0.011, 0.0015, M.fabric), d2 = cyl(0.009, 0.0015, M.fabric); [d1, d2].forEach((d, i) => { d.rotation.z = Math.PI / 2; d.position.x = 0.004 + i * 0.006; e.add(d); });
      return (t: number) => { const k = 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(t * 1.4)); d1.scale.set(k, 1, k); d2.scale.set(k, 1, k); };
    });
    case 'watchman': return catheter(M.white, (e) => {
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.012, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), new THREE.MeshStandardMaterial({ color: 0x8d939c, metalness: 0.8, roughness: 0.35, wireframe: true }));
      const face = cyl(0.012, 0.0008, M.fabric); const g = pivotGroup(dome, face); g.rotation.z = -Math.PI / 2; g.position.x = 0.002; e.add(g);
      return (t: number) => { const k = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 1.3)); g.scale.setScalar(k); };
    });
    case 'pfa': return catheter(M.blue, (e) => {
      const fl = new THREE.Group(); fl.rotation.z = -Math.PI / 2; fl.position.x = 0.011; e.add(fl);
      for (let k = 0; k < 5; k++) {
        const a = (k * 2 * Math.PI) / 5, c = (r: number, y: number, da = 0): [number, number, number] => [r * Math.cos(a + da), y, r * Math.sin(a + da)];
        fl.add(tube([c(0, -0.011), c(0.007, -0.007), c(0.0147, -0.0015), c(0.0127, 0.001, 0.32), c(0.0054, 0.0025, 0.62), c(0, 0.003)], 0.00055, M.blue, 40));
      }
      return (t: number) => { fl.rotation.y = 0.4 * Math.sin(t * 0.9); };
    });
    case 'leadless': {
      const g = new THREE.Group(); const c = cyl(0.0035, 0.026, M.steel); c.rotation.z = Math.PI / 2; g.add(c);
      for (let k = 0; k < 4; k++) { const a = (k * Math.PI) / 2; const t = tube([[0.013, 0, 0], [0.016, Math.cos(a) * 0.003, Math.sin(a) * 0.003], [0.014, Math.cos(a) * 0.006, Math.sin(a) * 0.006]], 0.0004, M.white, 12); g.add(t); }
      return { group: g, animate: () => {} };
    }
    case 'pads': {
      const g = new THREE.Group();
      for (const s of [-1, 1]) { const p = box(0.1, 0.002, 0.08, M.pad, [s * 0.06, 0, 0]); g.add(p); g.add(box(0.07, 0.0022, 0.05, M.gel, [s * 0.06, 0.0005, 0])); g.add(tube([[s * 0.06, 0, 0.04], [s * 0.04, 0, 0.07], [0, 0, 0.09]], 0.0015, M.red)); }
      return { group: g, animate: () => {} };
    }
  }
}

/** Frame a model for a close-up: centre it and scale it to fit a unit box. */
export function fitModel(g: THREE.Object3D, size = 1) {
  const b = new THREE.Box3().setFromObject(g); const c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3());
  const k = size / Math.max(s.x, s.y, s.z, 1e-6);
  const wrap = new THREE.Group(); g.position.sub(c); wrap.add(g); wrap.scale.setScalar(k); return wrap;
}
