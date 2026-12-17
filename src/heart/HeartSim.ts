// The heart scene: mesh with real chambers, beating shader, valves, coronary vessels,
// conduction system, blood particles, labels, X-ray shell and stencil-capped slicing.
// Ported from the single-file prototype; driven every frame by the engine outputs.
import * as THREE from 'three';
import type { BeatOutputs } from '../engine/physiology';
import { flowSpeed, clamp } from '../engine/physiology';
import type { ConditionId } from '../engine/conditions';
import type { HeartData, MeshInfo } from './types';

const V3 = (a: number[]) => new THREE.Vector3(a[0], a[1], a[2]);

export interface SimView { xray: boolean; slice: boolean; elec: boolean; flow: boolean; labels: boolean }
export interface SimInputs { view: SimView; inside: string | null; cond: ConditionId; treated: boolean; stentProgress: number }

/* ------------------------------------------------------------------ shaders */
const GLSL_COMMON = /* glsl */`
uniform float uCv, uCa, uQv, uQa, uTime, uTc, uL, uMI, uAmp, uElec, uAfib, uVfib, uXray;
uniform vec3 uB, uD, uRA, uLA, uSA, uApexSept;
float hash3(vec3 p){ p = fract(p*0.3183099+.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float vnoise(vec3 x){ vec3 i=floor(x); vec3 f=fract(x); f=f*f*(3.-2.*f);
  return mix(mix(mix(hash3(i),hash3(i+vec3(1,0,0)),f.x), mix(hash3(i+vec3(0,1,0)),hash3(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash3(i+vec3(0,0,1)),hash3(i+vec3(1,0,1)),f.x), mix(hash3(i+vec3(0,1,1)),hash3(i+vec3(1,1,1)),f.x),f.y),f.z); }
`;
const GLSL_DEFORM = /* glsl */`
vec3 deform(vec3 p, float lad){
  vec3 q = p - uB; float a = dot(q, uD); vec3 r = q - a*uD;
  float wv = smoothstep(-0.02, 0.10, a);
  float cv = uCv * uAmp * (1.0 - 0.85*lad*uMI);
  vec3 disp = -cv*wv*(0.12*r) + cv*wv*0.06*(1.0 - clamp(a/uL,0.,1.))*uD;
  float wa = 1.0 - smoothstep(-0.07, 0.02, a);
  vec3 ra = p - uRA, la = p - uLA;
  float mra = 1.0 - smoothstep(0.13, 0.28, length(ra)); float mla = 1.0 - smoothstep(0.15, 0.30, length(la));
  disp -= uCa*uAmp*wa*(0.10*ra*mra + 0.10*la*mla);
  float qa = uQa*wa*max(mra,mla), qv = uQv*wv;
  if (qa + qv > 0.0) {
    vec3 nz = vec3(sin(p.y*37.+uTime*31.)+sin(p.z*23.-uTime*27.), sin(p.z*41.+uTime*29.)+sin(p.x*19.+uTime*33.), sin(p.x*29.-uTime*35.)+sin(p.y*27.+uTime*25.));
    disp += nz*(qa+qv)*0.0045*uAmp;
  }
  return p + disp;
}
`;

type Uniform<T> = { value: T };
type Uniforms = Record<string, Uniform<unknown>>;

export class HeartSim {
  /** Positioned in the world (outside pose or around the viewer when inside). */
  readonly root = new THREE.Group();
  /** World-space helpers (slice cap). Add to the scene beside root. */
  readonly world = new THREE.Group();
  readonly heart = new THREE.Group();
  readonly C0 = new THREE.Vector3(0.0, 0.06, -0.08);
  readonly HOME = { p: new THREE.Vector3(0, 1.3, -0.7), q: new THREE.Quaternion(), s: 0.36 };
  readonly D: HeartData;

  readonly U: Uniforms;
  private passInner = { uPass: { value: 0 } };
  private matHeart!: THREE.MeshStandardMaterial;
  private matShell!: THREE.ShaderMaterial;
  private matStB!: THREE.MeshBasicMaterial;
  private matStF!: THREE.MeshBasicMaterial;
  private capMat!: THREE.MeshStandardMaterial;
  private cap!: THREE.Mesh;
  readonly slicePlane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0);
  private geoN!: THREE.BufferGeometry;
  private geoV!: THREE.BufferGeometry;
  private meshes: THREE.Mesh[] = [];
  private meshShell!: THREE.Mesh;
  private meshStB!: THREE.Mesh;
  private meshStF!: THREE.Mesh;
  private corGroup = new THREE.Group();
  private matArt!: THREE.MeshStandardMaterial;
  private matVein!: THREE.MeshStandardMaterial;
  private matIsch!: THREE.MeshStandardMaterial;
  private plaque!: THREE.Mesh;
  private stent!: THREE.Mesh;
  private ringGroup = new THREE.Group();
  private valves: Record<string, ValveRec> = {};
  private chordae!: THREE.LineSegments;
  private matLeaf!: THREE.MeshStandardMaterial;
  private matLeafCalc!: THREE.MeshStandardMaterial;
  private matLeafNew!: THREE.MeshStandardMaterial;
  private vsdPatch!: THREE.Mesh;
  private clot!: THREE.Mesh;
  private elecGroup = new THREE.Group();
  private flow!: FlowSystem;
  private labelGroup = new THREE.Group();
  private labels: { s: THREE.Sprite; valve: boolean; aspect: number }[] = [];
  private stateKey = '';

  // desktop slice parameters
  readonly SL = { n: new THREE.Vector3(0, 0, -1), off: 0, yaw: 0, pitch: 0 };

  constructor(D: HeartData, buf: ArrayBuffer) {
    this.D = D;
    const ax = D.axis;
    this.U = {
      uCv: { value: 0 }, uCa: { value: 0 }, uQv: { value: 0 }, uQa: { value: 0 }, uTime: { value: 0 }, uTc: { value: 0 },
      uB: { value: V3(ax.B) }, uD: { value: V3(ax.d) }, uL: { value: ax.L }, uRA: { value: V3(D.atria.RA) }, uLA: { value: V3(D.atria.LA) },
      uMI: { value: 0 }, uAmp: { value: 1 }, uElec: { value: 0 }, uAfib: { value: 0 }, uVfib: { value: 0 }, uXray: { value: 0 },
      uSA: { value: V3(D.nodes.SA) },
      uApexSept: { value: V3(ax.B).add(V3(ax.d).multiplyScalar(0.7 * ax.L)).add(V3(ax.er).multiplyScalar(0.115)) },
    };
    this.root.add(this.heart);
    this.heart.position.copy(this.C0).negate();
    this.setHome();
    this.buildMesh(buf);
    this.buildCoronary();
    this.buildValves();
    this.buildExtras();
    this.buildConduction();
    this.flow = new FlowSystem(D);
    this.heart.add(this.flow.points);
    this.buildLabels();
  }

  setHome() { this.root.position.copy(this.HOME.p); this.root.quaternion.copy(this.HOME.q); this.root.scale.setScalar(this.HOME.s); }

  /* -------------------------------------------------------------- materials */
  private patch<M extends THREE.Material>(mat: M, kind: 'heart' | 'plain', extra: Uniforms = {}): M {
    const U = this.U;
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U, extra);
      const heart = kind === 'heart';
      sh.vertexShader = GLSL_COMMON + GLSL_DEFORM + (heart ? 'attribute vec4 aAttr; varying vec4 vAttr; varying vec3 vObj;\n' : '') + sh.vertexShader
        .replace('#include <begin_vertex>', heart ? 'vec3 transformed = deform(position, aAttr.w/255.); vAttr = aAttr; vObj = position;' : 'vec3 transformed = deform(position, 0.0);');
      if (!heart || !sh.fragmentShader.includes('<color_fragment>')) return;
      sh.fragmentShader = GLSL_COMMON + 'varying vec4 vAttr; varying vec3 vObj; uniform float uPass;\n' + sh.fragmentShader
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
          if (uPass > 0.5 && vAttr.y < 127.5) discard;`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          float reg = vAttr.x; float innerS = smoothstep(0.25, 0.75, vAttr.y/255.); float inner = step(0.5, innerS); float fat = vAttr.z/255.; float lad = vAttr.w/255.;
          bool isV = reg > 3.5;
          bool right = reg < 0.5 || abs(reg-2.)<0.5 || abs(reg-5.)<0.5 || abs(reg-6.)<0.5 || abs(reg-7.)<0.5;
          float n1 = vnoise(vObj*26.0), n2 = vnoise(vObj*85.0);
          vec3 cin = right ? vec3(0.30,0.040,0.05) : vec3(0.46,0.05,0.045);
          if (isV) cin = reg < 5.5 ? vec3(0.58,0.36,0.33) : vec3(0.38,0.14,0.18);
          cin *= 0.72 + 0.55*n1;
          vec3 cout = vec3(0.40,0.032,0.028)*(0.70+0.55*n1) + vec3(0.03,0.0,0.0)*n2;
          if (isV) cout = reg < 5.5 ? vec3(0.66,0.43,0.38)*(0.88+0.24*n1) : vec3(0.32,0.09,0.13)*(0.85+0.3*n1);
          cout = mix(cout, vec3(0.90,0.74,0.42)*(0.85+0.3*n2), smoothstep(0.42,0.85, fat + 0.35*(n1-0.5)));
          vec3 col = mix(cout, cin, innerS);
          col = mix(col, vec3(0.66,0.56,0.52)*(0.85+0.3*n1), pow(max(lad,1e-3),0.6)*step(0.002,lad)*uMI*0.9);
          if (uXray > 0.5 && inner > 0.5) col = right ? vec3(0.10,0.22,0.85) : vec3(0.85,0.09,0.07);
          col *= mix(1.0, 0.45, uElec);
          diffuseColor.rgb = col;`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          roughnessFactor = mix(mix(0.30, 0.5, fat), 0.34, innerS);`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          { vec3 q = vObj*vec3(70.,55.,63.); float s1 = sin(q.y*0.8+q.z*0.3);
            vec3 g = vec3(cos(q.x)*s1, sin(q.x)*cos(q.y*0.8+q.z*0.3)*0.8, 0.3*sin(q.x)*cos(q.y*0.8+q.z*0.3));
            normal = normalize(normal + (mat3(viewMatrix) * g) * (inner > 0.5 ? 0.20 : 0.06)); }`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          { float a = dot(vObj-uB, uD); float isVent = smoothstep(-0.03, 0.05, a);
            float actA = length(vObj-uSA)/5.5; float actV = 0.185 + 0.07*clamp(length(vObj-uApexSept)/0.75, 0., 1.);
            float w = uTc - mix(actA, actV, isVent);
            float glow = exp(-w*w/0.00025) + 0.35*step(0.,w)*exp(-w/0.06);
            float chaos = pow(max(0., sin(vnoise(vObj*7.+uTime*3.)*25. + uTime*18.)), 6.);
            glow = mix(glow, chaos, clamp(uAfib*(1.-isVent) + uVfib*isVent, 0., 1.));
            glow *= 1.0 - step(3.5, vAttr.x);
            totalEmissiveRadiance += uElec * glow * vec3(1.0,0.82,0.25) * 1.8;
            if (uXray > 0.5 && inner > 0.5) totalEmissiveRadiance += diffuseColor.rgb*0.35; }`);
    };
    mat.customProgramCacheKey = () => 'heart-' + kind + (mat.stencilWrite ? 's' : '');
    return mat;
  }

  /* ------------------------------------------------------------------ mesh */
  private buildMesh(buf: ArrayBuffer) {
    const mk = (info: MeshInfo) => {
      const [pv, pn, pa, pf] = info.parts; const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(buf, pv[0], info.nv * 3), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(buf, pn[0], info.nv * 3), 3, true));
      g.setAttribute('aAttr', new THREE.BufferAttribute(new Uint8Array(buf, pa[0], info.nv * 4), 4, false));
      g.setIndex(new THREE.BufferAttribute(info.idx32 ? new Uint32Array(buf, pf[0], info.nf * 3) : new Uint16Array(buf, pf[0], info.nf * 3), 1));
      g.computeBoundingSphere(); g.boundingSphere!.radius *= 1.1; return g;
    };
    this.geoN = mk(this.D.mesh.normal); this.geoV = mk(this.D.mesh.vsd);
    this.matHeart = this.patch(new THREE.MeshStandardMaterial({ roughness: 0.3, metalness: 0 }), 'heart', this.passInner);
    this.matShell = new THREE.ShaderMaterial({
      uniforms: this.U as THREE.ShaderMaterial['uniforms'], transparent: true, depthWrite: false, clipping: true,
      vertexShader: GLSL_COMMON + GLSL_DEFORM + `attribute vec4 aAttr; varying vec4 vAttr; varying vec3 vN, vV;
        #include <clipping_planes_pars_vertex>
        void main(){ vec3 transformed = deform(position, aAttr.w/255.); vAttr = aAttr;
          vec4 mvPosition = modelViewMatrix*vec4(transformed,1.); vN = normalize(normalMatrix*normal); vV = -mvPosition.xyz;
          gl_Position = projectionMatrix*mvPosition;
          #include <clipping_planes_vertex>
        }`,
      fragmentShader: `varying vec4 vAttr; varying vec3 vN, vV;
        #include <clipping_planes_pars_fragment>
        void main(){
          #include <clipping_planes_fragment>
          if (vAttr.y > 127.5) discard;
          float fr = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2);
          vec3 col = vAttr.x > 3.5 ? vec3(0.95,0.80,0.76) : vec3(0.92,0.36,0.33);
          gl_FragColor = vec4(col*(0.45+0.8*fr), 0.06 + 0.55*fr);
        }`,
    });
    const stencil = (side: THREE.Side, op: THREE.StencilOp) => this.patch(new THREE.MeshBasicMaterial({
      side, colorWrite: false, depthWrite: false, depthTest: false, stencilWrite: true,
      stencilFunc: THREE.AlwaysStencilFunc, stencilFail: op, stencilZFail: op, stencilZPass: op }), 'plain');
    this.matStB = stencil(THREE.BackSide, THREE.IncrementWrapStencilOp);
    this.matStF = stencil(THREE.FrontSide, THREE.DecrementWrapStencilOp);
    this.capMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, emissive: 0x2a0503, stencilWrite: true, stencilRef: 0,
      stencilFunc: THREE.NotEqualStencilFunc, stencilFail: THREE.ReplaceStencilOp, stencilZFail: THREE.ReplaceStencilOp, stencilZPass: THREE.ReplaceStencilOp });
    this.capMat.map = fibreTexture();
    this.cap = new THREE.Mesh(new THREE.PlaneGeometry(3, 3), this.capMat); this.cap.renderOrder = 2; this.cap.visible = false;
    this.world.add(this.cap);
    const main = new THREE.Mesh(this.geoN, this.matHeart); main.renderOrder = 3; main.name = 'heart-muscle';
    this.meshShell = new THREE.Mesh(this.geoN, this.matShell); this.meshShell.renderOrder = 8; this.meshShell.visible = false;
    this.meshStB = new THREE.Mesh(this.geoN, this.matStB); this.meshStB.renderOrder = 1; this.meshStB.visible = false;
    this.meshStF = new THREE.Mesh(this.geoN, this.matStF); this.meshStF.renderOrder = 1; this.meshStF.visible = false;
    this.meshes = [main, this.meshShell, this.meshStB, this.meshStF];
    this.heart.add(...this.meshes);
  }

  /* --------------------------------------------------------------- vessels */
  private tube(pts: number[][], r: number, mat: THREE.Material, seg?: number) {
    const curve = new THREE.CatmullRomCurve3(pts.map(V3));
    return new THREE.Mesh(new THREE.TubeGeometry(curve, seg || pts.length * 3, r, 8, false), mat);
  }
  private buildCoronary() {
    this.heart.add(this.corGroup);
    this.matArt = this.patch(new THREE.MeshStandardMaterial({ color: 0x9a1410, roughness: 0.28 }), 'plain');
    this.matVein = this.patch(new THREE.MeshStandardMaterial({ color: 0x3a2450, roughness: 0.32 }), 'plain');
    this.matIsch = this.patch(new THREE.MeshStandardMaterial({ color: 0x9a1410, roughness: 0.3 }), 'plain');
    let cut = 0;
    for (const [k, c] of Object.entries(this.D.coronary)) {
      if (k === 'LAD') {
        cut = Math.floor(c.p.length / 4);
        this.corGroup.add(this.tube(c.p.slice(0, cut + 1), c.r, this.matArt), this.tube(c.p.slice(cut), c.r * 0.92, this.matIsch));
      } else this.corGroup.add(this.tube(c.p, c.r, c.t === 'a' ? this.matArt : this.matVein));
    }
    const pp = V3(this.D.plaque);
    this.plaque = new THREE.Mesh(new THREE.SphereGeometry(0.03, 20, 14), this.patch(new THREE.MeshStandardMaterial({ color: 0xf2d060, emissive: 0x3a2a00, roughness: 0.6 }), 'plain'));
    this.plaque.position.copy(pp); this.plaque.scale.set(1, 0.75, 1); this.plaque.visible = false; this.corGroup.add(this.plaque);
    const lad = this.D.coronary.LAD.p; const dir = V3(lad[cut + 1]).sub(V3(lad[cut - 1])).normalize();
    this.stent = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.07, 14, 6, true),
      this.patch(new THREE.MeshStandardMaterial({ color: 0xd8dde6, metalness: 0.9, roughness: 0.25, wireframe: true }), 'plain'));
    this.stent.position.copy(pp); this.stent.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir); this.stent.visible = false;
    this.corGroup.add(this.stent);
  }

  /* ---------------------------------------------------------------- valves */
  private buildValves() {
    this.heart.add(this.ringGroup);
    this.matLeaf = this.patch(new THREE.MeshStandardMaterial({ color: 0xe6b8aa, roughness: 0.5, side: THREE.DoubleSide, transparent: true, opacity: 0.88 }), 'plain');
    this.matLeafCalc = this.patch(new THREE.MeshStandardMaterial({ color: 0xe8dca8, roughness: 0.7, side: THREE.DoubleSide }), 'plain');
    this.matLeafNew = this.patch(new THREE.MeshStandardMaterial({ color: 0xbfd6ee, roughness: 0.35, metalness: 0.2, side: THREE.DoubleSide }), 'plain');
    const ringMat = this.patch(new THREE.MeshStandardMaterial({ color: 0xf2e2c8, roughness: 0.5 }), 'plain');
    for (const [name, v] of Object.entries(this.D.valves)) {
      const g = new THREE.BufferGeometry(); const k = v.k;
      const pos = new Float32Array(k * NU * NV * 3); const idx: number[] = [];
      for (let l = 0; l < k; l++) for (let i = 0; i < NU - 1; i++) for (let j = 0; j < NV - 1; j++) {
        const o = l * NU * NV, a = o + i * NV + j, b = a + NV; idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx);
      const mesh = new THREE.Mesh(g, this.matLeaf); mesh.frustumCulled = false; this.heart.add(mesh);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(v.r * 0.98, 0.0045, 6, 40), ringMat);
      ring.position.copy(V3(v.c)); ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), V3(v.n)); this.ringGroup.add(ring);
      this.valves[name] = { v, g, mesh, c: V3(v.c), n: V3(v.n), a: V3(v.a), b: V3(v.b), edge: [] };
    }
    const segs = 2 * (2 * 5 + 3 * 4); const cg = new THREE.BufferGeometry();
    cg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(segs * 2 * 3), 3));
    this.chordae = new THREE.LineSegments(cg, this.patch(new THREE.LineBasicMaterial({ color: 0xe8d6c8, transparent: true, opacity: 0.55 }), 'plain'));
    this.chordae.frustumCulled = false; this.heart.add(this.chordae);
  }
  private updateValve(V: ValveRec, open: number) {
    const { v, c, n, a, b } = V; const k = v.k, R = v.r; const pos = V.g.attributes.position.array as Float32Array; const sl = v.kind === 'sl';
    V.edge.length = 0;
    for (let l = 0; l < k; l++) {
      const t0 = (l / k) * Math.PI * 2 + 0.04, t1 = ((l + 1) / k) * Math.PI * 2 - 0.04;
      for (let i = 0; i < NU; i++) {
        const th = t0 + (t1 - t0) * (i / (NU - 1)); const mid = Math.sin(Math.PI * i / (NU - 1));
        _r.copy(a).multiplyScalar(Math.cos(th) * R).addScaledVector(b, Math.sin(th) * R);
        for (let j = 0; j < NV; j++) {
          const t = j / (NV - 1); const belly = Math.sin(Math.PI * t) * mid;
          const cl = sl ? -0.030 * belly + 0.012 * t : -0.016 * belly + 0.018 * t;
          const closed = _p.copy(_r).multiplyScalar(1 - t).addScaledVector(n, cl);
          const len = sl ? 0.065 : 0.105, shrink = sl ? 0.12 : 0.28;
          const opened = _q.copy(_r).multiplyScalar(1 - shrink * t).addScaledVector(n, len * t - (sl ? 0 : 0.01 * belly));
          closed.lerp(opened, open);
          const o = ((l * NU + i) * NV + j) * 3; pos[o] = c.x + closed.x; pos[o + 1] = c.y + closed.y; pos[o + 2] = c.z + closed.z;
          if (j === NV - 1 && i % 3 === 1) V.edge.push(new THREE.Vector3(pos[o], pos[o + 1], pos[o + 2]));
        }
      }
    }
    V.g.attributes.position.needsUpdate = true; V.g.computeVertexNormals();
  }
  private updateChordae() {
    const arr = this.chordae.geometry.attributes.position.array as Float32Array; let o = 0;
    const put = (p: THREE.Vector3, q: THREE.Vector3) => { arr[o++] = p.x; arr[o++] = p.y; arr[o++] = p.z; arr[o++] = q.x; arr[o++] = q.y; arr[o++] = q.z; };
    const mt = this.D.pap.mitral.map(V3), tt = this.D.pap.tricuspid.map(V3);
    this.valves.mitral.edge.forEach((e, i) => { put(mt[i % 2], e); put(mt[(i + 1) % 2], e); });
    this.valves.tricuspid.edge.forEach((e, i) => { put(tt[i % 3], e); put(tt[(i + 1) % 3], e); });
    while (o < arr.length) arr[o++] = 0;
    this.chordae.geometry.attributes.position.needsUpdate = true;
  }

  /* ---------------------------------------------------------------- extras */
  private buildExtras() {
    this.vsdPatch = new THREE.Mesh(new THREE.CircleGeometry(0.05, 28), this.patch(new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.8, side: THREE.DoubleSide }), 'plain'));
    const n = V3(this.D.vsd.n); this.vsdPatch.position.copy(V3(this.D.vsd.c)).addScaledVector(n, 0.055);
    this.vsdPatch.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n); this.vsdPatch.visible = false; this.heart.add(this.vsdPatch);
    this.clot = new THREE.Mesh(new THREE.IcosahedronGeometry(0.026, 3), this.patch(new THREE.MeshStandardMaterial({ color: 0x3a0606, roughness: 0.9 }), 'plain'));
    this.clot.position.copy(V3(this.D.clot)); this.clot.scale.set(1.2, 0.8, 1); this.clot.visible = false; this.heart.add(this.clot);
  }

  /* ------------------------------------------------------------ conduction */
  private buildConduction() {
    this.heart.add(this.elecGroup); this.elecGroup.visible = false;
    const T: Record<string, [number, number]> = { internodal: [0, 0.09], bachmann: [0, 0.07], his: [0.12, 0.17], lbb: [0.17, 0.24], lbb2: [0.19, 0.25], rbb: [0.17, 0.24] };
    for (const [k, pts] of Object.entries(this.D.conduction)) {
      const m = new THREE.ShaderMaterial({
        uniforms: { uTc: this.U.uTc, uTime: this.U.uTime, uAfib: this.U.uAfib, uVfib: this.U.uVfib, uT0: { value: T[k][0] }, uT1: { value: T[k][1] } },
        transparent: true, depthTest: false, depthWrite: false,
        vertexShader: 'varying float vU; void main(){ vU = uv.x; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader: `uniform float uTc, uT0, uT1, uAfib, uVfib, uTime; varying float vU;
          void main(){ float act = mix(uT0, uT1, vU); float w = uTc - act; float g = exp(-w*w/0.0006);
            float ch = 0.5+0.5*sin(uTime*40.0 + vU*30.0); g = mix(g, ch, max(uAfib*step(uT0,0.09), uVfib*step(0.1,uT0)));
            gl_FragColor = vec4(mix(vec3(0.95,0.75,0.2), vec3(1.0,1.0,0.8), g), 0.35 + 0.65*g); }`,
      });
      const t = this.tube(pts, 0.007, m, pts.length * 2); t.renderOrder = 20; this.elecGroup.add(t);
    }
    for (const p of [this.D.nodes.SA, this.D.nodes.AV]) {
      const s = new THREE.Mesh(new THREE.SphereGeometry(0.02, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffd23a, depthTest: false, transparent: true }));
      s.position.copy(V3(p)); s.renderOrder = 21; this.elecGroup.add(s);
    }
  }

  /* ---------------------------------------------------------------- labels */
  private buildLabels() {
    this.heart.add(this.labelGroup); this.labelGroup.visible = false;
    for (const [name, p] of Object.entries(this.D.labels)) {
      const a = V3(p); const valve = /valve/.test(name);
      const out = valve ? new THREE.Vector3() : a.clone().sub(this.C0).setY(0).normalize().multiplyScalar(0.16).add(new THREE.Vector3(0, 0.05, 0));
      const { sprite, aspect } = makeLabel(name); sprite.position.copy(a).add(out); this.labelGroup.add(sprite);
      if (!valve) {
        const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, sprite.position.clone()]),
          new THREE.LineBasicMaterial({ color: 0x1d1d1f, transparent: true, opacity: 0.55, depthTest: false }));
        l.renderOrder = 899; this.labelGroup.add(l);
      }
      this.labels.push({ s: sprite, valve, aspect });
    }
  }

  /* ----------------------------------------------------------------- state */
  private clipMats(): THREE.Material[] {
    return [this.matHeart, this.matShell, this.matStB, this.matStF, this.matArt, this.matVein, this.matIsch, this.matLeaf, this.matLeafCalc,
      this.matLeafNew, this.flow.material, this.chordae.material as THREE.Material, this.plaque.material as THREE.Material,
      this.stent.material as THREE.Material, this.vsdPatch.material as THREE.Material, this.clot.material as THREE.Material];
  }

  /** Apply view/condition changes (cheap to call every frame; only acts on change). */
  apply(st: SimInputs) {
    const key = JSON.stringify([st.view, st.inside, st.cond, st.treated]);
    if (key === this.stateKey) return;
    this.stateKey = key;
    const v = st.view, sl = v.slice && !st.inside, seeIn = v.xray || sl || !!st.inside;
    this.U.uXray.value = v.xray ? 1 : 0; this.passInner.uPass.value = v.xray ? 1 : 0; this.meshShell.visible = v.xray;
    this.U.uElec.value = v.elec ? 1 : 0; this.elecGroup.visible = v.elec;
    for (const m of this.clipMats()) { m.clippingPlanes = sl ? [this.slicePlane] : null; m.needsUpdate = true; }
    this.meshStB.visible = this.meshStF.visible = this.cap.visible = sl;
    this.flow.points.visible = v.flow && seeIn;
    this.labelGroup.visible = v.labels;
    for (const k of ['tricuspid', 'mitral', 'aortic', 'pulmonary']) this.valves[k].mesh.visible = seeIn;
    this.chordae.visible = seeIn; this.ringGroup.visible = seeIn;
    const c = st.cond, fixed = st.treated;
    this.plaque.visible = c === 'mi'; this.stent.visible = c === 'mi' && fixed;
    this.matIsch.color.set(c === 'mi' && !fixed ? 0x4a1a1a : 0x9a1410);
    this.valves.aortic.mesh.material = c === 'as' ? (fixed ? this.matLeafNew : this.matLeafCalc) : this.matLeaf;
    const g = c === 'vsd' ? this.geoV : this.geoN; for (const m of this.meshes) m.geometry = g;
    this.vsdPatch.visible = c === 'vsd' && fixed;
    this.clot.visible = c === 'af' && !fixed;
  }

  /** Per-frame update. dt is simulation time (0 while paused, scaled by speed). */
  update(dt: number, o: BeatOutputs, st: SimInputs, camera: THREE.Camera, pixelScale: number) {
    this.apply(st);
    const U = this.U;
    U.uTime.value = (U.uTime.value as number) + dt;
    U.uTc.value = o.tc; U.uCv.value = o.cv; U.uCa.value = o.ca; U.uQv.value = o.qv; U.uQa.value = o.qa;
    U.uAfib.value = o.afib; U.uVfib.value = o.vfib;
    U.uAmp.value = st.inside ? 0.45 : 1;
    U.uMI.value = st.cond === 'mi' ? (st.treated ? Math.max(0, 1 - st.stentProgress) : 1) : 0;
    if (st.cond === 'mi' && st.treated) this.plaque.scale.y = 0.75 * (1 - Math.min(1, st.stentProgress * 2)) + 0.25;
    else this.plaque.scale.y = 0.75;
    this.updateValve(this.valves.tricuspid, o.tricuspidOpen); this.updateValve(this.valves.mitral, o.mitralOpen);
    this.updateValve(this.valves.aortic, o.aorticOpen);
    this.updateValve(this.valves.pulmonary, o.pulmonaryOpen);
    this.updateChordae();
    if (this.flow.points.visible) this.flow.update(dt, o, st);
    this.flow.material.uniforms.uSize.value = (st.inside ? 0.003 : 0.013) * this.root.scale.x;
    this.flow.material.uniforms.uNear.value = st.inside ? 1.0 : 0;
    this.flow.material.uniforms.uScale.value = pixelScale;
    if (st.view.labels) for (const L of this.labels) {
      const h = (st.inside ? 0.09 : 0.022) / this.root.scale.x; L.s.scale.set(h * L.aspect, h, 1);
      L.s.visible = !L.valve || st.view.xray || st.view.slice || !!st.inside;
    }
    if (st.view.slice && !st.inside) this.placeCap();
    void camera;
  }

  /* ----------------------------------------------------------------- slice */
  sliceFromCamera(camera: THREE.Camera) {
    camera.getWorldDirection(this.SL.n); this.SL.n.y = 0; this.SL.n.normalize(); this.SL.off = 0; this.SL.yaw = 0; this.SL.pitch = 0;
  }
  updateSliceDesktop() {
    const c = new THREE.Vector3(); this.root.getWorldPosition(c);
    const n = this.SL.n.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), this.SL.yaw);
    const side = new THREE.Vector3().crossVectors(n, new THREE.Vector3(0, 1, 0)).normalize(); n.applyAxisAngle(side, this.SL.pitch).normalize();
    this.slicePlane.setFromNormalAndCoplanarPoint(n, c.addScaledVector(n, this.SL.off));
  }
  private placeCap() {
    const p = this.slicePlane.coplanarPoint(new THREE.Vector3()); this.cap.position.copy(p);
    this.cap.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), this.slicePlane.normal.clone().negate());
    this.cap.scale.setScalar(this.root.scale.x / 0.36);
  }

  /* ---------------------------------------------------------------- inside */
  /** Scale the heart around the viewer so the chamber stop sits at the head position. */
  placeInside(stopId: string, headPos: THREE.Vector3, headDir: THREE.Vector3, scale = 15) {
    const st = this.D.stops.find((s) => s.id === stopId); if (!st) return null;
    const p = V3(st.p), look = V3(st.look).sub(p);
    const yaw = Math.atan2(headDir.x, headDir.z) - Math.atan2(look.x, look.z);
    this.root.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw); this.root.scale.setScalar(scale);
    const off = p.clone().sub(this.C0).multiplyScalar(scale).applyQuaternion(this.root.quaternion);
    this.root.position.copy(headPos).sub(off);
    return { lookWorld: look.normalize().applyQuaternion(this.root.quaternion), stop: st };
  }
}

/* -------------------------------------------------------------- helpers */
const NU = 12, NV = 7;
const _p = new THREE.Vector3(), _r = new THREE.Vector3(), _q = new THREE.Vector3();
interface ValveRec { v: HeartData['valves'][string]; g: THREE.BufferGeometry; mesh: THREE.Mesh; c: THREE.Vector3; n: THREE.Vector3; a: THREE.Vector3; b: THREE.Vector3; edge: THREE.Vector3[] }

function fibreTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')!;
  g.fillStyle = '#b03028'; g.fillRect(0, 0, 256, 256);
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 900; i++) {
    g.strokeStyle = `rgba(${90 + rnd() * 60},${10 + rnd() * 20},${10 + rnd() * 15},0.35)`;
    g.lineWidth = 0.6 + rnd() * 1.6; const y = rnd() * 256; g.beginPath(); g.moveTo(0, y);
    g.bezierCurveTo(80, y + rnd() * 20 - 10, 170, y + rnd() * 20 - 10, 256, y); g.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(5, 5);
  return t;
}

function makeLabel(text: string) {
  const c = document.createElement('canvas'); const g = c.getContext('2d')!; const fs = 44;
  g.font = `600 ${fs}px Inter, system-ui, sans-serif`;
  const w = Math.ceil(g.measureText(text).width) + 44; c.width = w; c.height = 72;
  g.font = `600 ${fs}px Inter, system-ui, sans-serif`;
  g.fillStyle = 'rgba(255,255,255,0.94)'; g.beginPath(); g.roundRect(0, 0, w, 72, 36); g.fill();
  g.strokeStyle = 'rgba(210,210,215,1)'; g.lineWidth = 2; g.stroke();
  g.fillStyle = '#1d1d1f'; g.textBaseline = 'middle'; g.fillText(text, 22, 38);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true })); sprite.renderOrder = 900;
  return { sprite, aspect: w / 72 };
}

/* --------------------------------------------------------- blood particles */
const BLUE = new THREE.Color(0.18, 0.3, 1.0), RED = new THREE.Color(1.0, 0.12, 0.1), PURP = new THREE.Color(0.75, 0.15, 0.75);
const _t = new THREE.Vector3(), _u = new THREE.Vector3(), _w = new THREE.Vector3();

class FlowSystem {
  points: THREE.Points;
  material: THREE.ShaderMaterial;
  private paths: { side: string; pts: THREE.Vector3[]; cls: number[]; cum: number[]; len: number; firstOut: number }[];
  private part: { p: number; s: number; ang: number; rad: number; seg: number }[] = [];
  private pos: Float32Array; private col: Float32Array;
  constructor(D: HeartData) {
    this.paths = D.paths.map((p) => {
      const pts = p.pts.map((q) => new THREE.Vector3(q[0], q[1], q[2])); const cls = p.pts.map((q) => q[3]);
      const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + pts[i].distanceTo(pts[i - 1]));
      return { side: p.side, pts, cls, cum, len: cum[cum.length - 1], firstOut: cum[Math.max(0, cls.indexOf(3))] };
    });
    const per: Record<string, number> = { R: 230, L: 230, S: 260 };
    let n = 0; for (const p of this.paths) n += per[p.side];
    this.pos = new Float32Array(n * 3); this.col = new Float32Array(n * 3);
    let seed = 3; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    this.paths.forEach((p, pi) => { for (let i = 0; i < per[p.side]; i++) this.part.push({ p: pi, s: rnd() * p.len, ang: rnd() * Math.PI * 2, rad: Math.sqrt(rnd()), seg: 0 }); });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    this.material = new THREE.ShaderMaterial({
      uniforms: { uSize: { value: 0.012 }, uScale: { value: 800 }, uNear: { value: 0 } }, clipping: true,
      vertexShader: `attribute vec3 color; varying vec3 vC; uniform float uSize, uScale, uNear;
        #include <clipping_planes_pars_vertex>
        void main(){ vC = color; vec4 mvPosition = modelViewMatrix*vec4(position,1.);
          gl_PointSize = clamp(uSize*uScale/max(-mvPosition.z, 0.01), 1.0, 90.0) * smoothstep(uNear*0.4, uNear, -mvPosition.z);
          gl_Position = projectionMatrix*mvPosition;
          #include <clipping_planes_vertex>
        }`,
      fragmentShader: `varying vec3 vC;
        #include <clipping_planes_pars_fragment>
        void main(){
          #include <clipping_planes_fragment>
          vec2 c = gl_PointCoord*2.-1.; float r = dot(c,c); if (r > 1.0) discard;
          float dip = 1.0 - 0.45*exp(-r*5.0); gl_FragColor = vec4(vC*(0.45+0.6*smoothstep(0.1,1.0,r))*dip, 1.0); }`,
    });
    this.points = new THREE.Points(geo, this.material); this.points.frustumCulled = false;
  }
  update(dt: number, o: BeatOutputs, st: SimInputs) {
    const ph = o.ph, hrK = o.T > 0 ? 0.83 / o.T : 1;
    const c = st.treated ? 'normal' : st.cond;
    const vf = c === 'vf', as = c === 'as', vsd = c === 'vsd';
    const simDt = dt; let k = 0;
    for (const P of this.part) {
      const path = this.paths[P.p];
      if (path.side === 'S' && !vsd) { this.pos[k * 3 + 1] = -99; k++; continue; }
      let i = P.seg; while (i < path.cum.length - 2 && path.cum[i + 1] < P.s) i++; while (i > 0 && path.cum[i] > P.s) i--; P.seg = i;
      const cls = path.cls[i + 1];
      let sp = flowSpeed(cls, ph, c) * hrK;
      if (vf) sp = 0.04 + 0.05 * Math.random();
      const afterAV = path.side === 'L' && cls === 3 && P.s - path.firstOut < 0.12;
      if (as && afterAV) sp *= 2.4;
      P.s += sp * simDt * 0.55;
      if (P.s >= path.len) { P.s = 0; P.seg = 0; }
      const a = path.pts[i], b = path.pts[i + 1];
      const t = clamp((P.s - path.cum[i]) / Math.max(1e-6, path.cum[i + 1] - path.cum[i]), 0, 1);
      _t.subVectors(b, a).normalize(); _u.set(0.3, 1, 0.2).cross(_t).normalize(); _w.crossVectors(_t, _u);
      let rad = 0.034 * P.rad; if (as && afterAV) rad *= 0.3; if (vf) rad *= 1.2;
      const cs = Math.cos(P.ang) * rad, sn = Math.sin(P.ang) * rad;
      this.pos[k * 3] = a.x + (b.x - a.x) * t + _u.x * cs + _w.x * sn;
      this.pos[k * 3 + 1] = a.y + (b.y - a.y) * t + _u.y * cs + _w.y * sn;
      this.pos[k * 3 + 2] = a.z + (b.z - a.z) * t + _u.z * cs + _w.z * sn;
      let col = path.side === 'R' ? BLUE : RED;
      if (path.side === 'S') col = P.s > path.cum[4] ? PURP : RED;
      this.col[k * 3] = col.r; this.col[k * 3 + 1] = col.g; this.col[k * 3 + 2] = col.b;
      k++;
    }
    this.points.geometry.attributes.position.needsUpdate = true; this.points.geometry.attributes.color.needsUpdate = true;
  }
}

/** Fetch and decode the heart data and mesh (gzip handled whether or not the server already decoded it). */
export async function loadHeart(base: string): Promise<{ D: HeartData; buf: ArrayBuffer }> {
  const [D, raw] = await Promise.all([
    fetch(base + 'models/heart_data.json').then((r) => { if (!r.ok) throw new Error('heart data ' + r.status); return r.json(); }),
    fetch(base + 'models/heart_mesh.bin').then((r) => { if (!r.ok) throw new Error('heart mesh ' + r.status); return r.arrayBuffer(); }),
  ]);
  const head = new Uint8Array(raw, 0, 2);
  let buf = raw;
  if (head[0] === 0x1f && head[1] === 0x8b) {
    buf = await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  }
  return { D, buf };
}
