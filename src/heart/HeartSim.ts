// The heart scene: mesh with real chambers, beating shader, valves, coronary vessels,
// conduction system, blood particles, labels, X-ray shell and stencil-capped slicing.
// Ported from the single-file prototype; driven every frame by the engine outputs.
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { acceleratedRaycast } from 'three-mesh-bvh';
import { fetchMaybeGz } from '../body/bodyData';
import type { BeatOutputs } from '../engine/physiology';
import { flowSpeed, clamp } from '../engine/physiology';
import { engine } from '../engine/engine';
import { world } from '../app/world';
import type { ConditionId } from '../engine/conditions';
import type { CoronaryInfo, HeartData, MeshInfo } from './types';

const V3 = (a: number[]) => new THREE.Vector3(a[0], a[1], a[2]);

/** Which labels win when two would overlap on screen. */
/** Inside a chamber: blood-filled depth. FogExp2 density for the current heart scale (about half-hidden at 0.33 heart units). */
export const insideFog = (scale: number) => 1.9 / Math.max(1e-3, scale);
export const INSIDE_FOG_COLOR = 0x2a0507;

/** Inside a chamber: only the parts you can see from there. */
const INSIDE_LABELS: Record<string, Set<string>> = {
  RA: new Set(['Superior vena cava', 'Inferior vena cava', 'Tricuspid valve', 'Septum']),
  RV: new Set(['Tricuspid valve', 'Pulmonary valve', 'Septum', 'Apex']),
  PA: new Set(['Pulmonary valve', 'Pulmonary artery']),
  LA: new Set(['Pulmonary veins', 'Mitral valve']),
  LV: new Set(['Mitral valve', 'Aortic valve', 'Septum', 'Apex']),
  AO: new Set(['Aortic valve', 'Aorta']),
};
const LABEL_PRIORITY = [/^left ventricle/i, /^right ventricle/i, /^left atrium/i, /^right atrium/i, /^aorta/i, /^pulmonary (artery|trunk)/i,
  /vena cava/i, /valve/i, /apex/i, /septum/i];

export interface SimView { xray: boolean; slice: boolean; elec: boolean; flow: boolean; labels: boolean; cut?: boolean; explode?: boolean }

/** Slice views: free (from the camera) or the standard echo views. */
export type SliceId = 'free' | 'a4c' | 'plax' | 'saxMid' | 'saxAv';
export interface SimInputs {
  view: SimView; inside: string | null; cond: ConditionId; treated: boolean; stentProgress: number;
  /** Pericardial fluid 0..1 (tamponade). */
  fluid: number;
  /** Appendage clot dissolved by blood thinner. */
  clotGone: boolean;
  /** Treatment device used (an occluder replaces the surgical patch). */
  device: string | null;
}

/* ------------------------------------------------------------------ shaders */
const GLSL_COMMON = /* glsl */`
uniform float uCv, uCa, uQv, uQa, uTime, uTc, uL, uMI, uAmp, uElec, uAfib, uVfib, uXray;
uniform vec3 uB, uD, uRA, uLA, uSA, uApexSept;
uniform float uS, uDetail;
uniform float uExplode; uniform vec3 uExOff[9];
vec3 explode(float reg){ int i = int(reg + 0.5); return i < 9 ? uExplode * uExOff[i] : vec3(0.); }
float hash3(vec3 p){ p = fract(p*0.3183099+.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float vnoise(vec3 x){ vec3 i=floor(x); vec3 f=fract(x); f=f*f*(3.-2.*f);
  return mix(mix(mix(hash3(i),hash3(i+vec3(1,0,0)),f.x), mix(hash3(i+vec3(0,1,0)),hash3(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash3(i+vec3(0,0,1)),hash3(i+vec3(1,0,1)),f.x), mix(hash3(i+vec3(0,1,1)),hash3(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ return 0.55*vnoise(p) + 0.30*vnoise(p*2.03+7.1) + 0.15*vnoise(p*4.1+3.3); }
`;
const GLSL_FRAG = /* glsl */`
// Bump from a height field using screen-space derivatives of the view position (scale-aware, cheap).
vec3 surfBump(vec3 pos, vec3 n, float h, float k){
  vec3 dpdx = dFdx(pos), dpdy = dFdy(pos); float dhdx = dFdx(h), dhdy = dFdy(h);
  vec3 r1 = cross(dpdy, n), r2 = cross(n, dpdx); float det = dot(dpdx, r1);
  if (abs(det) < 1e-12) return n;
  vec3 g = (dhdx*r1 + dhdy*r2) / det;
  return normalize(n - k * uS * g);
}
// Worley (cellular) distance: 0 at a cell's centre, about 0.9 between cells (fat lobules)
float cell(vec3 p){ vec3 i = floor(p), f = fract(p); float d = 1.0;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 g = vec3(float(x), float(y), float(z)); vec3 c = i + g;
    vec3 r = g + vec3(hash3(c), hash3(c + 19.1), hash3(c + 47.3)) - f; d = min(d, dot(r, r)); }
  return sqrt(d); }
// winding lines where a smooth noise crosses 0.5: small vessels on the surface
float veinLine(vec3 p, float w){ float d = abs(fbm(p) - 0.5); return 1.0 - smoothstep(0.0, max(w, 1.5*fwidth(d)), d); }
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
  readonly C0: THREE.Vector3;
  readonly HOME = { p: new THREE.Vector3(0, 1.16, -0.7), q: new THREE.Quaternion(), s: 0.3 };
  readonly D: HeartData;

  readonly U: Uniforms;
  private passInner = { uPass: { value: 0 } };
  private matHeart!: THREE.MeshPhysicalMaterial;
  private matShell!: THREE.ShaderMaterial;
  readonly slicePlane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0);
  private geoN!: THREE.BufferGeometry;
  private geoV!: THREE.BufferGeometry;
  private meshes: THREE.Mesh[] = [];
  private meshShell!: THREE.Mesh;
  /** The main heart muscle mesh (for picking). */
  mainMesh!: THREE.Mesh;
  private corGroup = new THREE.Group();
  private matArt!: THREE.MeshPhysicalMaterial;
  private matVein!: THREE.MeshPhysicalMaterial;
  private matIsch!: THREE.MeshPhysicalMaterial;
  readonly pickables: THREE.Object3D[] = [];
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
  private fluidShell!: THREE.Mesh;
  private matFluid!: THREE.ShaderMaterial;
  /** Back-flow jets: shown in the 3D view (index 0) and in the ICE colour image (index 1, layer 5 only). */
  private jets: Record<'mr' | 'vsd', THREE.Mesh[]> = { mr: [], vsd: [] };
  private elecGroup = new THREE.Group();
  private flow!: FlowSystem;
  private labelGroup = new THREE.Group();
  private clipKey = '';
  private elecTarget = 0;
  private labels: { s: THREE.Sprite; valve: boolean; aspect: number; base: THREE.Vector3; line?: THREE.Line; anchor: THREE.Vector3; reg: number }[] = [];
  /** How far the exploded view is open (0..1), eased towards the view setting. */
  explodeT = 0;
  private stateKey = '';

  // desktop slice parameters
  readonly SL = { n: new THREE.Vector3(0, 0, -1), off: 0, yaw: 0, pitch: 0, offL: 0 };
  /** An echo-view slice, fixed to the heart (heart coordinates; the kept half is on the +n side, so look along n). */
  slicePreset: { p: THREE.Vector3; n: THREE.Vector3; up: THREE.Vector3 } | null = null;
  /** Cutaway: a window in the wall facing the viewer (heart coordinates), cut away where all five planes agree. */
  cutLocal: { p: THREE.Vector3; n: THREE.Vector3 }[] | null = null;
  readonly cutPlanes = [0, 1, 2, 3, 4].map(() => new THREE.Plane());

  constructor(D: HeartData, buf: ArrayBuffer) {
    this.D = D;
    this.C0 = D.c0 ? V3(D.c0) : new THREE.Vector3(0.0, 0.06, -0.08);
    const ax = D.axis;
    this.U = {
      uCv: { value: 0 }, uCa: { value: 0 }, uQv: { value: 0 }, uQa: { value: 0 }, uTime: { value: 0 }, uTc: { value: 0 },
      uB: { value: V3(ax.B) }, uD: { value: V3(ax.d) }, uL: { value: ax.L }, uRA: { value: V3(D.atria.RA) }, uLA: { value: V3(D.atria.LA) },
      uMI: { value: 0 }, uAmp: { value: 1 }, uElec: { value: 0 }, uAfib: { value: 0 }, uVfib: { value: 0 }, uXray: { value: 0 },
      uSA: { value: V3(D.nodes.SA) }, uS: { value: 1 }, uDetail: { value: 1 },
      uExplode: { value: 0 }, uExOff: { value: Array.from({ length: 9 }, () => new THREE.Vector3()) },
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
    this.buildJets();
    // imaging layers: 3 = tissue for the X-ray and ICE insets
    this.mainMesh.layers.enable(3); this.corGroup.traverse((o) => { o.layers.enable(3); o.layers.enable(6); });   // 6: contrast dye on the X-ray
    for (const v of Object.values(this.valves)) v.mesh.layers.enable(3);
  }

  setHome() { this.root.position.copy(this.HOME.p); this.root.quaternion.copy(this.HOME.q); this.root.scale.setScalar(this.HOME.s); }

  /* -------------------------------------------------------------- materials */
  patch<M extends THREE.Material>(mat: M, kind: 'heart' | 'plain', extra: Uniforms = {}): M {
    const U = this.U;
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U, extra);
      const heart = kind === 'heart';
      sh.vertexShader = GLSL_COMMON + GLSL_DEFORM + (heart ? 'attribute vec4 aAttr; attribute float aAO; varying vec4 vAttr; varying vec3 vObj; varying float vAO;\n' : '') + sh.vertexShader
        .replace('#include <begin_vertex>', heart ? 'vec3 transformed = deform(position, aAttr.w/255.) + explode(aAttr.x); vAttr = aAttr; vObj = position; vAO = aAO;' : 'vec3 transformed = deform(position, 0.0);');
      if (!heart || !sh.fragmentShader.includes('<color_fragment>')) return;
      sh.fragmentShader = GLSL_COMMON + GLSL_FRAG + 'varying vec4 vAttr; varying vec3 vObj; varying float vAO; uniform float uPass;\n' + sh.fragmentShader
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
          if (uPass > 0.5 && vAttr.y < 127.5) discard;`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          float reg = vAttr.x; float innerS = smoothstep(0.25, 0.75, vAttr.y/255.); float inner = step(0.5, innerS); float fat = vAttr.z/255.; float lad = vAttr.w/255.;
          bool isV = reg > 3.5;
          bool right = reg < 0.5 || abs(reg-2.)<0.5 || abs(reg-5.)<0.5 || abs(reg-6.)<0.5 || abs(reg-7.)<0.5;
          float n1 = fbm(vObj*14.0), n2 = vnoise(vObj*60.0), n3 = uDetail > 0.5 ? vnoise(vObj*190.0) : 0.5;
          bool hiD = uDetail > 0.5 && gl_FrontFacing && innerS < 0.5;
          // raw muscle (as on a freshly explanted heart): very dark maroon, almost black-red in the deep parts, mottled,
          // with fine striations along the oblique epicardial fibres and small vessels raised on the surface
          vec3 fdir = normalize(uD*0.55 + normalize(cross(uD, vec3(0.0, 0.0, 1.0)))*0.83);
          float fib = hiD ? vnoise(vObj*230.0 - fdir*dot(vObj, fdir)*214.0) : 0.5;
          float lump = 0.6*vnoise(vObj*28.0 + 7.0) + 0.4*vnoise(vObj*52.0 + 1.0);
          vec3 myo = mix(vec3(0.014,0.0013,0.002), vec3(0.11,0.009,0.01), smoothstep(0.25, 0.85, n1 + 0.35*(vnoise(vObj*2.6 + 8.0) - 0.5)));
          myo = mix(myo, vec3(0.045,0.003,0.008), 0.35*smoothstep(0.55, 0.9, vnoise(vObj*5.0 + 3.1)));
          myo *= (0.85 + 0.25*n2) * (0.92 + 0.16*fib);
          float vb = hiD ? veinLine(vObj*6.0, 0.03) * smoothstep(0.5, 0.7, vnoise(vObj*3.0 + 11.0)) : 0.0;
          float vs = hiD ? veinLine(vObj*27.0 + 5.0, 0.03) * smoothstep(0.35, 0.7, vnoise(vObj*9.0 + 2.0)) : 0.0;
          myo = mix(myo, vec3(0.11,0.008,0.008), max(0.5*vb, 0.25*vs));     // vessels: slightly redder ridges
          // epicardial fat and connective tissue: pale pink-cream, thin, glistening, with soft lumps
          float lob = hiD && fat > 0.02 ? cell(vObj*40.0) : 0.5;
          float bulge = 1.0 - smoothstep(0.0, 0.8, lob);
          float fm = smoothstep(0.3, 0.8, fat + 1.1*(n1-0.5) + 0.35*(vnoise(vObj*20.0) - 0.5) + 0.25*(0.5-lob));
          vec3 fatC = mix(vec3(0.12,0.03,0.025), vec3(0.36,0.15,0.12), 0.3 + 0.45*bulge + 0.25*n2);
          vec3 cout = mix(myo, fatC, fm*0.75);
          // blood: bright red smears, mostly on the paler tissue and around the base, and a thin film running down
          // the surface in slow rivulets (object space down; the pattern slides)
          float smear = smoothstep(0.42, 0.72, fbm(vObj*9.0 + 13.0) + 0.25*(vnoise(vObj*34.0) - 0.5)) * (0.35 + 0.65*fm);
          cout = mix(cout, vec3(0.32,0.008,0.007)*(0.7 + 0.6*n2), 0.85*smear);
          float bf = 0.0;
          if (hiD) {
            vec3 q = vObj*vec3(15.0, 2.6, 15.0) + vec3(0.0, uTime*0.22, 0.0);
            bf = smoothstep(0.6, 0.72, 0.7*vnoise(q) + 0.3*vnoise(q*2.3 + 5.0)) * smoothstep(0.3, 0.6, vnoise(vObj*4.0 + 21.0));
            cout = mix(cout, vec3(0.13,0.004,0.005)*(0.8 + 0.4*n2), 0.8*bf);
          }
          // endocardium with trabeculae (ridges running along the long axis of the ventricles)
          vec3 tq = vObj - uB; float al = dot(tq, uD); vec3 tp = tq - al*uD;
          float trv = vnoise(vec3(al*9.0, tp.x*70.0 + 3.0*n1, tp.z*70.0 + tp.y*55.0));
          float pect = smoothstep(0.38, 0.8, vnoise(vec3(al*6.0, tp.x*55.0 + tp.z*40.0 + 2.0*n1, tp.y*55.0)));
          float trab = reg < 1.5 ? smoothstep(0.32, 0.78, trv) : (reg < 3.5 ? mix(0.55 + 0.45*n2, pect, 0.75) : 0.55 + 0.45*n2);
          // endocardium as in a freshly opened heart: dark wet red-purple, deep crevices between the muscle ridges,
          // a pale glistening sheen where the lining is thicker, small dark clots caught in the crevices
          vec3 cin = mix(vec3(0.045,0.004,0.008), vec3(0.16,0.014,0.018), smoothstep(0.2, 0.85, n1)) * mix(0.3, 1.1, trab);
          cin = mix(cin, vec3(0.24,0.10,0.095)*(0.8 + 0.4*n2), 0.3*smoothstep(0.55, 0.85, vnoise(vObj*11.0 + 5.0)) * (reg < 1.5 ? 0.45 : 1.0));
          cin = mix(cin, vec3(0.06,0.0015,0.003), 0.55*smoothstep(0.72, 0.9, vnoise(vObj*30.0 + 2.0))*(1.0 - trab));
          if (isV) {
            // aorta and pulmonary trunk: pale pinkish-cream adventitia with patches of fat, matte
            // aorta and pulmonary trunk: pink-ivory wet adventitia, small vessels on it, fat patches at the base
            if (reg < 5.5) {
              // aorta and pulmonary trunk: fleshy pink-red wall, mottled, smeared with blood, small vessels on it
              cout = mix(vec3(0.22,0.022,0.018), vec3(0.50,0.11,0.075), smoothstep(0.3, 0.8, n1))*(0.88+0.2*n2);
              cout = mix(cout, vec3(0.32,0.008,0.007)*(0.7+0.6*n2), 0.85*smoothstep(0.44, 0.72, fbm(vObj*8.0 + 2.0) + 0.25*(vnoise(vObj*34.0) - 0.5)));
              if (uDetail > 0.5 && gl_FrontFacing) cout = mix(cout, vec3(0.12,0.008,0.008), 0.5*veinLine(vObj*30.0 + 9.0, 0.025));
              cin = cout; }   // these walls are flagged 'inner' in the mesh data; outside and inside get the same wall colour
            else if (reg < 7.5) { cout = mix(vec3(0.14,0.016,0.02), vec3(0.32,0.008,0.007), 0.6*smoothstep(0.45, 0.75, fbm(vObj*8.0 + 6.0)))*(0.8+0.4*n1); cin = cout; }
            else { cout = vec3(0.19,0.025,0.03)*(0.85+0.3*n1); cin = vec3(0.26,0.04,0.045); }
          }
          vec3 col = mix(cout, cin, innerS);
          col = mix(col, vec3(0.30,0.17,0.15)*(0.85+0.3*n1), pow(max(lad,1e-3),0.6)*step(0.002,lad)*uMI*0.9);
          if (uXray > 0.5 && inner > 0.5) col = right ? vec3(0.10,0.22,0.85) : vec3(0.85,0.09,0.07);
          if (!gl_FrontFacing) col = isV ? vec3(0.30,0.07,0.06)*(0.85+0.3*n2) : mix(vec3(0.07,0.006,0.007), vec3(0.20,0.02,0.018), vnoise(vObj*vec3(40.,170.,40.)))*(0.8 + 0.4*n2) * (0.9 + 0.2*vnoise(vObj*260.0));
          col *= mix(1.0, 0.45, uElec);
          float aoF = gl_FrontFacing ? vAO : 1.0;
          col *= mix(0.55, 1.0, aoF);
          diffuseColor.rgb = col;`)
        .replace('#include <aomap_fragment>', `
          { float ambientOcclusion = mix(0.15, 1.0, aoF);
            reflectedLight.indirectDiffuse *= ambientOcclusion;
            reflectedLight.indirectSpecular *= mix(0.3, 1.0, aoF) * 0.45; }`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          clearcoatSpecularIndirect *= 0.35;`)
        .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
          material.clearcoat *= isV ? 0.35 : (gl_FrontFacing ? mix(0.45, 1.0, aoF) : 0.45);
          material.clearcoatRoughness = mix(0.035 + 0.04*n2, 0.025, max(bf, smear));`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          roughnessFactor = isV ? 0.5 : mix(mix(mix(0.42, 0.34, fm), 0.2, bf), 0.24, innerS);
          if (!gl_FrontFacing) roughnessFactor = 0.42;`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          if (gl_FrontFacing) {
            float h = (1.6*lump + 0.55*n2 + 0.22*n3 + 0.2*fib + 1.1*vb + 0.3*vs + fm*(0.9*bulge + 0.3*vnoise(vObj*110.0))) * (1.0 - 0.5*bf) + 0.5*bf;
            if (inner > 0.5 && reg < 1.5) h += 2.2*trab;
            if (inner > 0.5 && reg > 1.5 && reg < 3.5) h += 1.5*trab;
            if (isV) h = 1.1*lump + 0.2*n3 + 0.4*n2;
            normal = surfBump(-vViewPosition, normal, h, inner > 0.5 ? 0.003 : 0.0032);
          }`)
        .replace('#include <clearcoat_normal_fragment_maps>', `#include <clearcoat_normal_fragment_maps>
          if (gl_FrontFacing) clearcoatNormal = surfBump(-vViewPosition, clearcoatNormal, 0.7*n1 + 1.0*lump + 0.5*n2 + 0.45*vnoise(vObj*95.0) + 0.25*n3 + 0.8*vb + fm*0.6*bulge + (inner > 0.5 ? 1.6*trab : 0.0), 0.0034);`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          // light scattered inside the muscle: a soft red glow, strongest towards the silhouette (cheap subsurface look)
          if (gl_FrontFacing && (innerS < 0.5 || (isV && reg < 7.5))) {
            float ndv = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
            vec3 scat = isV ? vec3(0.9,0.2,0.15) : mix(vec3(0.95,0.1,0.07), vec3(0.95,0.4,0.3), fm);
            totalEmissiveRadiance += diffuseColor.rgb * scat * (0.025 + 0.12*pow(1.0 - ndv, 2.5)) * (1.0 - uElec*0.7) * (1.0 - uXray);
          }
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
    mat.customProgramCacheKey = () => 'heart2-' + kind;
    return mat;
  }

  /** Blood moving through a coronary vessel: glow (GLSL, may use vLen, uTime, uTc) is added as light from inside. */
  private flowing<M extends THREE.Material>(mat: M, glow: string): M {
    const prev = mat.onBeforeCompile.bind(mat);
    mat.onBeforeCompile = (sh, r) => {
      prev(sh, r);
      sh.vertexShader = 'attribute float aLen; varying float vLen;\n' + sh.vertexShader.replace('#include <project_vertex>', 'vLen = aLen;\n#include <project_vertex>');
      sh.fragmentShader = 'varying float vLen; uniform float uTime, uTc, uElec, uXray;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>\n totalEmissiveRadiance += (${glow}) * (1.0 - uElec) * (1.0 - uXray);`);
    };
    mat.customProgramCacheKey = () => 'flow-' + glow;
    return mat;
  }

  /** Valve leaflet look: thin and translucent in the belly, thicker and whiter at the ring and the free edge (with the
   *  small nodule in the middle of the edge), fine fibrous streaks; calcified leaflets get chalky yellow lumps. */
  private leaflet<M extends THREE.Material>(mat: M, calc: boolean): M {
    const prev = mat.onBeforeCompile.bind(mat);
    mat.onBeforeCompile = (sh, r) => {
      prev(sh, r);
      sh.vertexShader = 'attribute vec2 aLeaf; varying vec2 vLeaf;\n' + sh.vertexShader.replace('#include <project_vertex>', 'vLeaf = aLeaf;\n#include <project_vertex>');
      sh.fragmentShader = `varying vec2 vLeaf;
        float lh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float ln(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(lh(i), lh(i+vec2(1,0)), f.x), mix(lh(i+vec2(0,1)), lh(i+vec2(1,1)), f.x), f.y); }
        ` + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        float lt = vLeaf.y, ls = fract(vLeaf.x);
        float ledge = smoothstep(0.78, 1.0, lt), lbase = 1.0 - smoothstep(0.0, 0.2, lt);
        float lnod = ledge * exp(-pow((ls - 0.5) / 0.08, 2.0));
        float lfib = ln(vec2(vLeaf.x*38.0, lt*3.0)) * 0.6 + 0.4*ln(vec2(vLeaf.x*90.0, lt*7.0));
        float lwr = ln(vec2(vLeaf.x*14.0 + lt*5.0, lt*9.0));
        { vec3 thin = vec3(0.52,0.30,0.25), thick = vec3(0.74,0.58,0.50), root = vec3(0.32,0.09,0.08);
          vec3 c = mix(thin, thick, max(ledge*0.8, lnod)); c = mix(c, root, lbase*0.85); c *= 0.75 + 0.5*lfib;
          c = mix(c, vec3(0.30,0.03,0.03), 0.22*smoothstep(0.5, 0.8, ln(vLeaf*vec2(6.0, 3.0) + 3.0)));   // blood stain
          ${calc ? "float lump = smoothstep(0.55, 0.8, ln(vLeaf*vec2(9.0, 4.0)) * (0.4 + 0.6*lbase)); c = mix(c*vec3(1.0,0.95,0.8), vec3(0.85,0.78,0.50), lump);" : ''}
          diffuseColor.rgb *= c;
          diffuseColor.a *= mix(0.82, 1.0, max(max(ledge, lbase), lnod)); }`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { float hh = 0.6*lfib + lwr + 1.5*lnod; vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition); float hx = dFdx(hh), hy = dFdy(hh);
          vec3 r1 = cross(dy, normal), r2 = cross(normal, dx); float det = dot(dx, r1);
          if (abs(det) > 1e-12) normal = normalize(normal - 0.0007*(hx*r1 + hy*r2)/det); }`);
    };
    mat.customProgramCacheKey = () => 'leaflet-' + calc;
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
      const pao = info.parts[4];
      g.setAttribute('aAO', new THREE.BufferAttribute(pao ? new Uint8Array(buf, pao[0], info.nv) : new Uint8Array(info.nv).fill(255), 1, true));
      g.computeBoundingSphere(); g.boundingSphere!.radius *= 1.1; return g;
    };
    this.geoN = mk(this.D.mesh.normal); this.geoV = mk(this.D.mesh.vsd);
    // exploded view: each region moves away from the centre of the heart along the line to its own centre
    {
      const P = this.geoN.getAttribute('position'), A = this.geoN.getAttribute('aAttr'), sum = Array.from({ length: 9 }, () => new THREE.Vector3()), n = new Array(9).fill(0);
      for (let i = 0; i < P.count; i++) { const r = A.getX(i); if (r < 9) { sum[r].x += P.getX(i); sum[r].y += P.getY(i); sum[r].z += P.getZ(i); n[r]++; } }
      const dist = [0.13, 0.13, 0.19, 0.19, 0.24, 0.24, 0.26, 0.26, 0.28];   // ventricles, atria, great vessels (heart units)
      (this.U.uExOff.value as THREE.Vector3[]).forEach((v, r) => { if (n[r]) v.copy(sum[r].multiplyScalar(1 / n[r]).sub(this.C0).normalize().multiplyScalar(dist[r])); });
    }
    this.matHeart = this.patch(new THREE.MeshPhysicalMaterial({ roughness: 0.3, metalness: 0, clearcoat: 0.55, clearcoatRoughness: 0.22 }), 'heart', this.passInner);
    this.matShell = new THREE.ShaderMaterial({
      uniforms: this.U as THREE.ShaderMaterial['uniforms'], transparent: true, depthWrite: false, clipping: true,
      vertexShader: GLSL_COMMON + GLSL_DEFORM + `attribute vec4 aAttr; varying vec4 vAttr; varying vec3 vN, vV;
        #include <clipping_planes_pars_vertex>
        void main(){ vec3 transformed = deform(position, aAttr.w/255.) + explode(aAttr.x); vAttr = aAttr;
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
    const main = new THREE.Mesh(this.geoN, this.matHeart); main.renderOrder = 3; main.name = 'heart-muscle';
    this.mainMesh = main; this.pickables.push(main);
    // fast ray picking (controller rays test the heart every frame in VR)
    (this.geoN as unknown as { computeBoundsTree?: () => void }).computeBoundsTree?.();
    main.raycast = acceleratedRaycast;
    this.meshShell = new THREE.Mesh(this.geoN, this.matShell); this.meshShell.renderOrder = 8; this.meshShell.visible = false;
    this.meshes = [main, this.meshShell];
    this.heart.add(...this.meshes);
  }

  /* ------------------------------------------------------------ low detail */
  private geoLo: THREE.BufferGeometry | null | undefined;
  private loadingLo = false;
  /** Draw the simplified heart muscle (used while it is small inside the body on the Quest or in Light mode). */
  setLowDetail(on: boolean, shell = on) {
    const main = this.mainMesh; if (!main) return;
    if (this.meshShell) { const want = shell && this.geoLo ? this.geoLo : this.geoN; if (this.meshShell.geometry !== want) this.meshShell.geometry = want; }
    if (!on && !shell) { if (main.geometry !== this.geoN) main.geometry = this.geoN; return; }
    if (this.geoLo) { const want = on ? this.geoLo : this.geoN; if (main.geometry !== want) main.geometry = want; return; }
    const info = this.D.mesh.normal; if (!info.loNf || this.loadingLo || this.geoLo === null) return;
    this.loadingLo = true;
    fetchMaybeGz(`${import.meta.env.BASE_URL}models/heart_mesh.lo.bin`).then((buf) => {
      const g = new THREE.BufferGeometry();
      for (const [k, a] of Object.entries(this.geoN.attributes)) g.setAttribute(k, a);
      g.setIndex(new THREE.BufferAttribute(info.nv > 65535 ? new Uint32Array(buf, 0, info.loNf! * 3) : new Uint16Array(buf, 0, info.loNf! * 3), 1));
      g.boundingSphere = this.geoN.boundingSphere;
      (g as unknown as { computeBoundsTree?: () => void }).computeBoundsTree?.();
      this.geoLo = g; this.loadingLo = false;
    }).catch(() => { this.geoLo = null; this.loadingLo = false; });
  }

  /* --------------------------------------------------------------- vessels */
  private tube(pts: number[][], r: number, mat: THREE.Material, seg?: number) {
    const curve = new THREE.CatmullRomCurve3(pts.map(V3));
    return new THREE.Mesh(new THREE.TubeGeometry(curve, seg || pts.length * 3, r, 8, false), mat);
  }
  private buildCoronary() {
    this.heart.add(this.corGroup);
    const phys = (color: number, rough: number, flow: string) => this.flowing(this.patch(new THREE.MeshPhysicalMaterial({ color, roughness: rough, clearcoat: 0.3, clearcoatRoughness: 0.2 }), 'plain'), flow);
    // arteries: bright red pulses after each beat; veins: a slower dark stream
    this.matArt = phys(0xa3191d, 0.45, 'vec3(0.32,0.02,0.015) * smoothstep(0.55, 1.0, sin(vLen*55.0 - uTime*9.0)) * (0.35 + 0.65*exp(-max(uTc - 0.17, 0.0)*3.5))');
    this.matVein = phys(0x5a1428, 0.45, 'vec3(0.16,0.02,0.05) * smoothstep(0.4, 1.0, sin(vLen*40.0 + uTime*4.0))');
    this.matIsch = phys(0xa3191d, 0.45, 'vec3(0.0)');
    const lad = this.D.coronary.LAD; const cut = Math.floor(lad.p.length / 4);
    const rr = (c: CoronaryInfo) => c.rr ?? c.p.map(() => c.r);
    for (const [k, c] of Object.entries(this.D.coronary)) {
      const name = k === 'LAD' ? 'Anterior interventricular artery' : (c.n ?? k.split('#')[0]);
      const add = (p: number[][], r: number[], mat: THREE.Material) => {
        const m = new THREE.Mesh(varTube(p, r, 8), mat); m.name = name; m.userData.pick = { kind: 'heart', name }; this.corGroup.add(m); this.pickables.push(m);
      };
      if (k === 'LAD') { add(c.p.slice(0, cut + 1), rr(c).slice(0, cut + 1), this.matArt); add(c.p.slice(cut), rr(c).slice(cut), this.matIsch); }
      else add(c.p, rr(c), c.t === 'a' ? this.matArt : this.matVein);
    }
    const pr = rr(lad)[cut]; const pp = V3(this.D.plaque);
    this.plaque = new THREE.Mesh(new THREE.SphereGeometry(pr * 1.9, 20, 14), this.patch(new THREE.MeshStandardMaterial({ color: 0xf2d060, emissive: 0x3a2a00, roughness: 0.6 }), 'plain'));
    this.plaque.position.copy(pp); this.plaque.scale.set(1, 0.75, 1); this.plaque.visible = false; this.corGroup.add(this.plaque);
    const dir = V3(lad.p[cut + 1]).sub(V3(lad.p[cut - 1])).normalize();
    this.stent = new THREE.Mesh(new THREE.CylinderGeometry(pr * 1.3, pr * 1.3, pr * 7, 14, 6, true),
      this.patch(new THREE.MeshStandardMaterial({ color: 0xd8dde6, metalness: 0.9, roughness: 0.25, wireframe: true }), 'plain'));
    this.stent.position.copy(pp); this.stent.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir); this.stent.visible = false;
    this.corGroup.add(this.stent);
  }

  /* ---------------------------------------------------------------- valves */
  private buildValves() {
    this.heart.add(this.ringGroup);
    this.matLeaf = this.leaflet(this.patch(new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.42, clearcoat: 0.8, clearcoatRoughness: 0.08, sheen: 0.4, sheenColor: new THREE.Color(0xffe8dc), side: THREE.DoubleSide, transparent: true, opacity: 0.9, depthWrite: false }), 'plain'), false);
    this.matLeafCalc = this.leaflet(this.patch(new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.6, clearcoat: 0.4, clearcoatRoughness: 0.2, side: THREE.DoubleSide }), 'plain'), true);
    this.matLeafNew = this.patch(new THREE.MeshStandardMaterial({ color: 0xbfd6ee, roughness: 0.35, metalness: 0.2, side: THREE.DoubleSide }), 'plain');
    const ringMat = this.patch(new THREE.MeshPhysicalMaterial({ color: 0xa8705f, roughness: 0.45, clearcoat: 0.6, clearcoatRoughness: 0.1 }), 'plain');
    for (const [name, v] of Object.entries(this.D.valves)) {
      const g = new THREE.BufferGeometry(); const k = v.k;
      const pos = new Float32Array(k * NU * NV * 3); const idx: number[] = [];
      for (let l = 0; l < k; l++) for (let i = 0; i < NU - 1; i++) for (let j = 0; j < NV - 1; j++) {
        const o = l * NU * NV, a = o + i * NV + j, b = a + NV; idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx);
      { const uv = new Float32Array(k * NU * NV * 2);   // x: across the leaflet, y: from the ring (0) to the free edge (1)
        for (let l = 0; l < k; l++) for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) { const o = ((l * NU + i) * NV + j) * 2; uv[o] = i / (NU - 1) + l; uv[o + 1] = j / (NV - 1); }
        g.setAttribute('aLeaf', new THREE.BufferAttribute(uv, 2)); }
      const mesh = new THREE.Mesh(g, this.matLeaf); mesh.frustumCulled = false; this.heart.add(mesh);
      const vname = name[0].toUpperCase() + name.slice(1) + ' valve';
      mesh.name = vname; mesh.userData.pick = { kind: 'heart', name: vname }; this.pickables.push(mesh);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(v.r * 0.98, 0.0028 * v.r / 0.065, 6, 40), ringMat);
      ring.position.copy(V3(v.c)); ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), V3(v.n)); this.ringGroup.add(ring);
      this.valves[name] = { v, g, mesh, c: V3(v.c), n: V3(v.n), a: V3(v.a), b: V3(v.b), edge: [] };
    }
    const segs = 2 * (2 * 5 + 3 * 4); const cg = new THREE.BufferGeometry();
    cg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(segs * 2 * 3), 3));
    this.chordae = new THREE.LineSegments(cg, this.patch(new THREE.LineBasicMaterial({ color: 0xf4ece4, transparent: true, opacity: 0.85 }), 'plain'));
    this.chordae.frustumCulled = false; this.heart.add(this.chordae);
  }
  private updateValve(V: ValveRec, open: number) {
    const { v, c, n, a, b } = V; const k = v.k; const pos = V.g.attributes.position.array as Float32Array; const sl = v.kind === 'sl';
    const S = v.r / 0.065; const rr = v.rr;
    V.edge.length = 0;
    for (let l = 0; l < k; l++) {
      const t0 = (l / k) * Math.PI * 2 + 0.04, t1 = ((l + 1) / k) * Math.PI * 2 - 0.04;
      for (let i = 0; i < NU; i++) {
        const th = t0 + (t1 - t0) * (i / (NU - 1)); const mid = Math.sin(Math.PI * i / (NU - 1));
        let R = v.r;
        if (rr) { const u = (((Math.atan2(Math.sin(th), Math.cos(th)) + Math.PI) / (2 * Math.PI)) * rr.length) % rr.length; const i0 = Math.floor(u), f = u - i0; R = rr[i0] * (1 - f) + rr[(i0 + 1) % rr.length] * f; }
        _r.copy(a).multiplyScalar(Math.cos(th) * R).addScaledVector(b, Math.sin(th) * R);
        for (let j = 0; j < NV; j++) {
          const t = j / (NV - 1); const belly = Math.sin(Math.PI * t) * mid;
          const cl = (sl ? -0.030 * belly + 0.012 * t : -0.016 * belly + 0.018 * t) * S;
          const closed = _p.copy(_r).multiplyScalar(1 - t).addScaledVector(n, cl);
          const len = (sl ? 0.065 : 0.105) * S, shrink = sl ? 0.12 : 0.28;
          const opened = _q.copy(_r).multiplyScalar(1 - shrink * t).addScaledVector(n, len * t - (sl ? 0 : 0.01 * belly * S));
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
    this.vsdPatch = new THREE.Mesh(new THREE.CircleGeometry(this.D.vsd.r * 1.7, 28), this.patch(new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.8, side: THREE.DoubleSide }), 'plain'));
    const n = V3(this.D.vsd.n);
    if (this.D.vsd.p) this.vsdPatch.position.copy(V3(this.D.vsd.p)); else this.vsdPatch.position.copy(V3(this.D.vsd.c)).addScaledVector(n, 0.055);
    this.vsdPatch.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n); this.vsdPatch.visible = false; this.heart.add(this.vsdPatch);
    this.clot = new THREE.Mesh(new THREE.IcosahedronGeometry(this.D.unit_mm ? this.D.unit_mm * 5 : 0.026, 3), this.patch(new THREE.MeshStandardMaterial({ color: 0x3a0606, roughness: 0.9 }), 'plain'));
    this.clot.position.copy(V3(this.D.clot)); this.clot.scale.set(1.2, 0.8, 1); this.clot.visible = false; this.heart.add(this.clot);
  }

  /* ----------------------------------------------------- jets and effusion */
  private buildJets() {
    const mk = (c: number[], dir: THREE.Vector3, r: number, len: number) => {
      const out: THREE.Mesh[] = [];
      for (const ice of [false, true]) {
        const g = new THREE.ConeGeometry(r, len, 20, 1, true); g.translate(0, -len / 2, 0); g.rotateX(Math.PI); // apex at the origin, opening along +Y
        const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: ice ? 0xff8a00 : 0xff9f0a, transparent: true, opacity: ice ? 0.85 : 0.42, depthWrite: false, side: THREE.DoubleSide, blending: ice ? THREE.NormalBlending : THREE.AdditiveBlending }));
        m.position.copy(V3(c)); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
        m.renderOrder = 30; m.visible = false; m.raycast = () => {};
        if (ice) m.layers.set(5);
        this.heart.add(m); out.push(m);
      }
      return out;
    };
    const mv = this.D.valves.mitral;
    this.jets.mr = mk(mv.c, V3(mv.n).negate(), mv.r * 0.55, mv.r * 2.2);
    this.jets.vsd = mk(this.D.vsd.c, V3(this.D.vsd.n), this.D.vsd.r * 1.1, this.D.vsd.r * 5);
    this.matFluid = new THREE.ShaderMaterial({
      uniforms: { ...(this.U as THREE.ShaderMaterial['uniforms']), uPush: { value: 0 } }, transparent: true, depthWrite: false, clipping: true,
      vertexShader: GLSL_COMMON + GLSL_DEFORM + `attribute vec4 aAttr; uniform float uPush; varying vec4 vAttr; varying vec3 vN, vV;
        #include <clipping_planes_pars_vertex>
        void main(){ vec3 transformed = deform(position, aAttr.w/255.) + normal*uPush + explode(aAttr.x); vAttr = aAttr;
          vec4 mvPosition = modelViewMatrix*vec4(transformed,1.); vN = normalize(normalMatrix*normal); vV = -mvPosition.xyz;
          gl_Position = projectionMatrix*mvPosition;
          #include <clipping_planes_vertex>
        }`,
      fragmentShader: `varying vec4 vAttr; varying vec3 vN, vV;
        #include <clipping_planes_pars_fragment>
        void main(){
          #include <clipping_planes_fragment>
          if (vAttr.y > 127.5 || vAttr.x > 3.5) discard;
          float fr = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.6);
          gl_FragColor = vec4(vec3(0.93,0.82,0.52)*(0.7+0.4*fr), 0.18 + 0.45*fr);
        }`,
    });
    this.fluidShell = new THREE.Mesh(this.geoN, this.matFluid); this.fluidShell.renderOrder = 9; this.fluidShell.visible = false;
    this.fluidShell.raycast = () => {}; this.heart.add(this.fluidShell);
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
      let line: THREE.Line | undefined;
      if (!valve) {
        line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, sprite.position.clone()]),
          new THREE.LineBasicMaterial({ color: 0x1d1d1f, transparent: true, opacity: 0.55, depthTest: false }));
        line.renderOrder = 899; this.labelGroup.add(line);
      }
      const reg = REGION_NAMES.findIndex((r) => r === name || (r === 'Pulmonary trunk' && name === 'Pulmonary artery'));
      this.labels.push({ s: sprite, valve, aspect, base: sprite.position.clone(), line, anchor: a.clone(), reg });
    }
  }

  /* ----------------------------------------------------------------- state */
  private clipMats(): THREE.Material[] {
    return [this.matHeart, this.matShell, this.matArt, this.matVein, this.matIsch, this.matLeaf, this.matLeafCalc,
      this.matLeafNew, this.flow.material, this.chordae.material as THREE.Material, this.plaque.material as THREE.Material,
      this.stent.material as THREE.Material, this.vsdPatch.material as THREE.Material, this.clot.material as THREE.Material];
  }

  /** Apply view/condition changes (cheap to call every frame; only acts on change). */
  apply(st: SimInputs) {
    const key = JSON.stringify([st.view, st.inside, st.cond, st.treated, st.clotGone, st.device]);
    if (key === this.stateKey) return;
    this.stateKey = key;
    const v = st.view, sl = v.slice && !st.inside, cut = !!v.cut && !sl && !st.inside, seeIn = v.xray || sl || cut || !!st.inside || (!!v.explode && !st.inside);
    this.U.uXray.value = v.xray ? 1 : 0; this.passInner.uPass.value = v.xray ? 1 : 0; this.meshShell.visible = v.xray;
    const exV = !!v.explode && !st.inside;
    this.elecTarget = v.elec ? 1 : 0; this.elecGroup.visible = v.elec && !exV;
    const planes = sl ? [this.slicePlane] : cut ? this.cutPlanes : null;
    // touch the materials only when the clipping really changes: needsUpdate makes the renderer rebuild their shaders,
    // which stalls a frame (badly on Windows), so switching X-ray, labels or the exploded view must not do it
    const clipKey = sl ? 'slice' : cut ? 'cut' : 'none';
    if (clipKey !== this.clipKey) {
      this.clipKey = clipKey;
      for (const m of this.clipMats()) { m.clippingPlanes = planes; m.clipIntersection = cut; m.needsUpdate = true; }
      this.matFluid.clippingPlanes = planes; this.matFluid.clipIntersection = cut; this.matFluid.needsUpdate = true;
      // the cut face: back faces seen through the cut are shaded as cut muscle in the heart shader
      this.matHeart.side = sl || cut ? THREE.DoubleSide : THREE.FrontSide;
    }
    this.flow.points.visible = v.flow && seeIn;
    this.labelGroup.visible = v.labels;
    for (const k of ['tricuspid', 'mitral', 'aortic', 'pulmonary']) this.valves[k].mesh.visible = seeIn;
    this.chordae.visible = seeIn && !exV; this.ringGroup.visible = seeIn && !exV; this.corGroup.visible = !exV;
    const c = st.cond, fixed = st.treated;
    this.plaque.visible = c === 'mi'; this.stent.visible = c === 'mi' && fixed;
    this.matIsch.color.set(c === 'mi' && !fixed ? 0x4a1a1a : 0x9a1410);
    this.valves.aortic.mesh.material = c === 'as' ? (fixed ? this.matLeafNew : this.matLeafCalc) : this.matLeaf;
    const g = c === 'vsd' ? this.geoV : this.geoN; for (const m of this.meshes) m.geometry = g;
    this.vsdPatch.visible = c === 'vsd' && fixed && st.device !== 'occluder';
    this.clot.visible = c === 'af' && !fixed && !st.clotGone;
  }

  /**
   * Compile every shader the views can need (X-ray shell, blood particles, electrical wave, labels, valves,
   * the slice and cutaway variants) ahead of time, in the background, so the first switch to a view does not freeze.
   */
  prewarm(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, extra: THREE.Object3D[] = []) {
    const optional: THREE.Object3D[] = [this.meshShell, this.elecGroup, this.labelGroup, this.flow.points, this.chordae, this.ringGroup, this.corGroup,
      this.plaque, this.stent, this.vsdPatch, this.clot, ...Object.values(this.valves).map((v) => v.mesh), ...extra];
    const was = optional.map((o) => o.visible); const rootWas = this.root.visible;
    optional.forEach((o) => { o.visible = true; }); this.root.visible = true;
    const jobs: Promise<unknown>[] = [];
    const compile = () => { try { jobs.push(renderer.compileAsync(scene, camera)); } catch { /* older renderers: skip */ } };
    compile();
    // the same materials with one slice plane and with the cutaway's planes are separate shaders too
    const mats = this.clipMats().concat(this.matFluid);
    const saved = mats.map((m) => [m.clippingPlanes, m.clipIntersection] as const); const side = this.matHeart.side;
    for (const [planes, inter] of [[[this.slicePlane], false], [this.cutPlanes, true]] as const) {
      mats.forEach((m) => { m.clippingPlanes = planes as THREE.Plane[]; m.clipIntersection = inter; m.needsUpdate = true; });
      this.matHeart.side = THREE.DoubleSide; compile();
    }
    mats.forEach((m, i) => { m.clippingPlanes = saved[i][0]; m.clipIntersection = saved[i][1]; m.needsUpdate = true; });
    this.matHeart.side = side;
    optional.forEach((o, i) => { o.visible = was[i]; }); this.root.visible = rootWas;
    return Promise.allSettled(jobs);
  }

  /** Per-frame update. dt is simulation time (0 while paused, scaled by speed). */
  update(dt: number, o: BeatOutputs, st: SimInputs, camera: THREE.Camera, pixelScale: number) {
    this.apply(st);
    const U = this.U;
    const el = U.uElec.value as number; if (el !== this.elecTarget) { const n = el + (this.elecTarget - el) * (1 - Math.exp(-Math.max(dt, 1 / 60) * 6)); U.uElec.value = Math.abs(n - this.elecTarget) < 0.01 ? this.elecTarget : n; }
    U.uTime.value = (U.uTime.value as number) + dt;
    U.uDetail.value = world.detail === 'low' ? 0 : 1;   // surface detail (veins, fibres, fat lobules, blood film) off on the Quest / Light mode
    U.uTc.value = o.tc; U.uCv.value = o.cv; U.uCa.value = o.ca; U.uQv.value = o.qv; U.uQa.value = o.qa;
    U.uAfib.value = o.afib; U.uVfib.value = o.vfib;
    U.uAmp.value = st.inside ? 0.45 : 1;
    // exploded view: ease open or shut; the parts that would float loose (coronaries, wiring, blood) hide while it is open
    const ex = st.view.explode && !st.inside ? 1 : 0;
    if (Math.abs(this.explodeT - ex) > 1e-3) {
      this.explodeT += (ex - this.explodeT) * (1 - Math.exp(-dt * 5)); if (Math.abs(this.explodeT - ex) < 2e-3) this.explodeT = ex;
      U.uExplode.value = this.explodeT;
      const open = this.explodeT > 0.02, offs = U.uExOff.value as THREE.Vector3[];
      if (!open) this.stateKey = '';   // re-apply the normal views once it has closed
      for (const L of this.labels) {
        const d = L.reg >= 0 ? offs[L.reg].clone().multiplyScalar(this.explodeT) : new THREE.Vector3();
        L.s.position.copy(L.base).add(d);
        if (L.line) { const a = L.line.geometry.getAttribute('position') as THREE.BufferAttribute; a.setXYZ(0, L.anchor.x + d.x, L.anchor.y + d.y, L.anchor.z + d.z); a.setXYZ(1, L.s.position.x, L.s.position.y, L.s.position.z); a.needsUpdate = true; }
      }
    }
    U.uS.value = this.root.scale.x;
    U.uMI.value = st.cond === 'mi' ? (st.treated ? Math.max(0, 1 - st.stentProgress) : 1) : 0;
    if (st.cond === 'mi' && st.treated) this.plaque.scale.y = 0.75 * (1 - Math.min(1, st.stentProgress * 2)) + 0.25;
    else this.plaque.scale.y = 0.75;
    this.updateValve(this.valves.tricuspid, o.tricuspidOpen); this.updateValve(this.valves.mitral, o.mitralOpen);
    this.updateValve(this.valves.aortic, o.aorticOpen);
    for (const k of this.valveHide) if (this.valves[k]) this.valves[k].mesh.visible = false;
    this.updateValve(this.valves.pulmonary, o.pulmonaryOpen);
    this.updateChordae();
    // tamponade fluid around the heart, and the back-flow jets while the ventricles squeeze
    this.fluidShell.visible = st.fluid > 0.02;
    (this.matFluid.uniforms.uPush as Uniform<number>).value = (0.012 + 0.07 * st.fluid);
    const seeIn = st.view.xray || (st.view.slice && !st.inside) || !!st.inside;
    const squeeze = Math.max(0, o.cv) * (1 - o.mitralOpen * 0.6);
    const jetOn = { mr: st.cond === 'mr' && !st.treated, vsd: st.cond === 'vsd' && !st.treated };
    for (const k of ['mr', 'vsd'] as const) {
      const [main, ice] = this.jets[k]; const on = jetOn[k] && squeeze > 0.12;
      main.visible = on && seeIn; ice.visible = on;
      const sy = 0.35 + 0.65 * Math.min(1, squeeze); main.scale.set(1, sy, 1); ice.scale.set(1, sy, 1);
    }
    // on bypass with the heart stopped, the heart is drained: no particles moving through it
    this.flow.points.visible = st.view.flow && seeIn && !engine.ov.arrest && this.explodeT < 0.02;
    if (this.flow.points.visible) this.flow.update(dt, o, st);
    this.flow.material.uniforms.uSize.value = (st.inside ? 0.003 : 0.013) * this.root.scale.x;
    this.flow.material.uniforms.uNear.value = st.inside ? 1.0 : 0;
    this.flow.material.uniforms.uMax.value = st.inside ? 24 : 90;
    this.flow.material.uniforms.uTime.value += dt;
    this.flow.material.uniforms.uReal.value = st.inside ? 1 : 0;
    this.flow.material.uniforms.uFogD.value = st.inside ? insideFog(this.root.scale.x) : 0;
    this.flow.material.uniforms.uScale.value = pixelScale;
    if (st.view.labels) {
      const inside = st.inside ? INSIDE_LABELS[st.inside] ?? null : null;
      if (st.inside) camera.getWorldPosition(this.lblQ);
      for (let i = 0; i < this.labels.length; i++) {
        const L = this.labels[i];
        if (st.inside) {
          // at the part, sized for about 22 px at any distance (inside, the chamber is many times larger)
          L.s.position.copy(L.anchor);
          L.s.visible = !!inside && inside.has(this.labelNames[i]);
          if (L.s.visible) { const d = L.s.getWorldPosition(this.lblP).distanceTo(this.lblQ); const h = (0.02 * d) / this.root.scale.x; L.s.scale.set(h * L.aspect, h, 1); }
        } else {
          L.s.position.copy(L.base);
          const h = 0.022 / this.root.scale.x; L.s.scale.set(h * L.aspect, h, 1);
          L.s.visible = !L.valve || st.view.xray || st.view.slice;
        }
      }
      this.declutterLabels(camera, !!st.inside);
    }
  }

  /**
   * Labels must not sit on top of each other: in screen space, a label that overlaps one placed before it (in the
   * priority order below) is hidden with its leader line. Clicking a part still names it. No allocation per frame.
   */
  private declutterLabels(camera: THREE.Camera, inside = false) {
    const cam = camera as THREE.PerspectiveCamera; const asp = cam.aspect || 1;
    const placed = this.lblRects; let n = 0;
    for (const L of this.labelOrder()) {
      if (L.line) L.line.visible = L.s.visible && !inside; // leader lines only outside (inside they cross the walls)
      if (!L.s.visible) continue;
      L.s.getWorldPosition(this.lblP); this.lblP.project(cam);
      if (this.lblP.z > 1) continue;
      L.s.getWorldScale(this.lblS); cam.getWorldDirection(this.lblU);
      // half height in NDC from the label's world height at its distance
      const d = L.s.getWorldPosition(this.lblQ).distanceTo(cam.getWorldPosition(this.lblU));
      const hh = (this.lblS.y / (2 * d * Math.tan(THREE.MathUtils.degToRad(cam.fov || 45) / 2))) * 1.15;
      const hw = (hh * L.aspect) / asp;
      let hit = false;
      for (let k = 0; k < n; k++) { const r = placed[k]; if (Math.abs(r[0] - this.lblP.x) < r[2] + hw && Math.abs(r[1] - this.lblP.y) < r[3] + hh) { hit = true; break; } }
      if (hit) { L.s.visible = false; if (L.line) L.line.visible = false; continue; }
      if (n === placed.length) placed.push([0, 0, 0, 0]);
      const r = placed[n++]; r[0] = this.lblP.x; r[1] = this.lblP.y; r[2] = hw; r[3] = hh;
    }
  }
  private lblRects: [number, number, number, number][] = [];
  private get labelNames(): string[] { return (this._lblNames ??= Object.keys(this.D.labels)); }
  private _lblNames: string[] | null = null;
  private lblP = new THREE.Vector3(); private lblQ = new THREE.Vector3(); private lblS = new THREE.Vector3(); private lblU = new THREE.Vector3();
  private lblSorted: typeof this.labels | null = null;
  /** Chambers and great vessels first, then everything else (stable order, computed once). */
  private labelOrder() {
    if (!this.lblSorted) {
      const rank = (name: string) => { const i = LABEL_PRIORITY.findIndex((r) => r.test(name)); return i < 0 ? LABEL_PRIORITY.length : i; };
      const named = this.labels.map((L, i) => ({ L, r: rank(Object.keys(this.D.labels)[i] ?? '') }));
      this.lblSorted = named.sort((a, b) => a.r - b.r).map((x) => x.L);
    }
    return this.lblSorted;
  }

  /* ----------------------------------------------------------------- slice */
  sliceFromCamera(camera: THREE.Camera) {
    camera.getWorldDirection(this.SL.n); this.SL.n.y = 0; this.SL.n.normalize(); this.SL.off = 0; this.SL.yaw = 0; this.SL.pitch = 0;
  }
  /** Valves hidden during surgery (the old aortic cusps once cut out). */
  readonly valveHide = new Set<string>();
  /** Open surgery: a fixed cut (heart coordinates) that shows the work area through the incision. */
  openPlane: { p: number[]; n: number[] } | null = null;
  updateSliceOpen() {
    if (!this.openPlane) return;
    this.heart.updateMatrixWorld();
    const p = V3(this.openPlane.p).applyMatrix4(this.heart.matrixWorld);
    const n = V3(this.openPlane.n).transformDirection(this.heart.matrixWorld);
    this.slicePlane.setFromNormalAndCoplanarPoint(n, p);
  }
  /** The standard echo cuts, from the heart's own landmarks: apex, valve centres and long axis. */
  /** Where a named part is, in heart coordinates (labels, conduction nodes, coronary vessels, or front/back/top/apex),
   *  and the direction to look at it from. */
  locate(key: string): { p: THREE.Vector3; dir: THREE.Vector3 } | null {
    const D = this.D, k = key.toLowerCase(), C = this.C0.clone();
    const ant = V3(D.valves.pulmonary.c).sub(V3(D.atria.LA)).normalize(), base = V3(D.axis.d).normalize().negate();
    if (k === 'front') return { p: C, dir: ant };
    if (k === 'back') return { p: C, dir: ant.clone().negate() };
    if (k === 'top') return { p: C, dir: base };
    if (k === 'apex') return { p: V3(D.axis.A), dir: base.clone().negate() };
    const at = (p: THREE.Vector3) => ({ p, dir: p.clone().sub(C).normalize() });
    for (const [name, p] of Object.entries(D.labels ?? {})) if (name.toLowerCase() === k) return at(V3(p as number[]));
    if (k === 'sa node' || k === 'sinoatrial node') return at(V3(D.nodes.SA));
    if (k === 'av node' || k === 'atrioventricular node') return at(V3(D.nodes.AV));
    const pts: THREE.Vector3[] = [];
    for (const [name, seg] of Object.entries(D.coronary ?? {})) if (name.toLowerCase().startsWith(k)) for (const q of (seg as { p: number[][] }).p) pts.push(V3(q));
    if (pts.length) return at(pts[Math.floor(pts.length / 2)]);
    return null;
  }
  /** Heart units per millimetre. */
  get mmU() { return this.D.unit_mm ?? 0.008; }
  echoPlane(id: Exclude<SliceId, 'free'>) {
    const D = this.D, A = V3(D.axis.A), d = V3(D.axis.d).normalize();
    const MV = V3(D.valves.mitral.c), TV = V3(D.valves.tricuspid.c), AV = V3(D.valves.aortic.c), PV = V3(D.valves.pulmonary.c), LA = V3(D.atria.LA);
    const ant = PV.clone().sub(LA).normalize();                 // front of the heart (the pulmonary valve sits in front of the left atrium)
    const base = d.clone().negate();                             // from the apex towards the base
    const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a)).normalize();
    if (id === 'a4c') {                                          // apex + both atrioventricular valves; look from the front
      const n = tri(A, MV, TV); if (n.dot(ant) > 0) n.negate();
      return { p: A.clone().add(MV).add(TV).multiplyScalar(1 / 3), n, up: base };
    }
    if (id === 'plax') {                                         // apex + mitral + aortic valve; look from the patient's left
      const n = tri(A, MV, AV); if (n.x > 0) n.negate();
      return { p: A.clone().add(MV).add(AV).multiplyScalar(1 / 3), n, up: base };
    }
    if (id === 'saxMid') {                                       // across the ventricles halfway down; look up from the apex
      return { p: MV.clone().lerp(A, 0.45), n: base.clone(), up: ant };
    }
    const n = V3(D.valves.aortic.n).normalize();                 // across the aortic valve; look up from the ventricles
    return { p: AV.clone().addScaledVector(n, -4 * this.mmU), n, up: ant };
  }
  /** Where the slice sits, in mm from its starting place (for the readout). */
  sliceMm(): number {
    if (this.slicePreset) return this.SL.offL / this.mmU;
    const s = new THREE.Vector3(); this.heart.getWorldScale(s);
    return this.SL.off / (s.x * this.mmU);
  }
  setSliceMm(mm: number) {
    if (this.slicePreset) { this.SL.offL = mm * this.mmU; return; }
    const s = new THREE.Vector3(); this.heart.getWorldScale(s); this.SL.off = mm * s.x * this.mmU;
  }
  /** Cutaway window: a 64 x 64 mm opening in the wall facing the camera, as deep as the middle of the heart. */
  cutFromCamera(camera: THREE.Camera) {
    this.heart.updateMatrixWorld();
    const inv = new THREE.Matrix4().copy(this.heart.matrixWorld).invert();
    const fwd = new THREE.Vector3(); camera.getWorldDirection(fwd); fwd.transformDirection(inv).normalize();
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion).transformDirection(inv);
    up.addScaledVector(fwd, -up.dot(fwd)).normalize();
    const right = new THREE.Vector3().crossVectors(fwd, up).normalize();
    const c = this.C0.clone(), h = 32 * this.mmU;
    // clipped where every plane is negative: in front of the middle, and inside the four sides of the window
    this.cutLocal = [
      { p: c.clone(), n: fwd.clone() },
      { p: c.clone().addScaledVector(right, h), n: right.clone() }, { p: c.clone().addScaledVector(right, -h), n: right.clone().negate() },
      { p: c.clone().addScaledVector(up, h), n: up.clone() }, { p: c.clone().addScaledVector(up, -h), n: up.clone().negate() },
    ];
  }
  updateCut() {
    if (!this.cutLocal) return;
    this.heart.updateMatrixWorld();
    this.cutLocal.forEach((c, i) => this.cutPlanes[i].setFromNormalAndCoplanarPoint(c.n.clone().transformDirection(this.heart.matrixWorld), c.p.clone().applyMatrix4(this.heart.matrixWorld)));
  }
  updateSliceDesktop() {
    if (this.slicePreset) {
      this.heart.updateMatrixWorld();
      const P = this.slicePreset, p = P.p.clone().addScaledVector(P.n, this.SL.offL).applyMatrix4(this.heart.matrixWorld);
      this.slicePlane.setFromNormalAndCoplanarPoint(P.n.clone().transformDirection(this.heart.matrixWorld), p);
      return;
    }
    const c = new THREE.Vector3(); this.root.getWorldPosition(c);
    const n = this.SL.n.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), this.SL.yaw);
    const side = new THREE.Vector3().crossVectors(n, new THREE.Vector3(0, 1, 0)).normalize(); n.applyAxisAngle(side, this.SL.pitch).normalize();
    this.slicePlane.setFromNormalAndCoplanarPoint(n, c.addScaledVector(n, this.SL.off));
  }
  /** Only the named parts take part in picking: particles, lines, labels and the X-ray shell are skipped
   *  (Points and Lines would otherwise be "hit" from up to a metre away by controller rays). */
  limitPicking() {
    const noop = () => {};
    this.root.traverse((o) => { if (!this.pickables.includes(o)) o.raycast = noop; });
    for (const o of this.pickables) {
      const base = o.raycast;
      o.raycast = function (this: THREE.Object3D, r: THREE.Raycaster, out: THREE.Intersection[]) {
        for (let p: THREE.Object3D | null = this; p; p = p.parent) if (!p.visible) return;
        base.call(this, r, out);
      };
    }
  }

  /** Is this object one of the heart's pickable parts (and currently shown)? */
  owns(o: THREE.Object3D): boolean {
    if (!this.pickables.includes(o)) return false;
    for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return false;
    return true;
  }
  /** Name of the heart part for a raycast hit, or null (respects the slice plane). */
  resolveHit(h: THREE.Intersection): { name: string; point: THREE.Vector3; inner: boolean } | null {
    if (!this.owns(h.object)) return null;
    const plane = this.matHeart.clippingPlanes?.[0];
    if (plane && plane.distanceToPoint(h.point) < 0) return null;
    if (h.object === this.mainMesh && h.face) {
      const at = this.mainMesh.geometry.getAttribute('aAttr');
      const reg = at.getX(h.face.a), inner = at.getY(h.face.a) > 127;
      return { name: REGION_NAMES[reg] ?? 'Heart', point: h.point.clone(), inner };
    }
    const nm = (h.object.userData.pick?.name as string) ?? h.object.name;
    return nm ? { name: nm, point: h.point.clone(), inner: false } : null;
  }

  /** Root pose that puts the heart where it sits inside the body (body group in metres). */
  bodyPose(body: THREE.Object3D) {
    const f = this.D.frame; if (!f) return null;
    const p = V3(f.c).add(this.C0.clone().divideScalar(f.K)); body.updateWorldMatrix(true, false);
    const q = new THREE.Quaternion(); body.getWorldQuaternion(q); const sc = new THREE.Vector3(); body.getWorldScale(sc);
    return { p: p.applyMatrix4(body.matrixWorld), q, s: sc.x / f.K };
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
/** Tube along a polyline with a radius per point (parallel-transport frames). */
export function varTube(pts: number[][], radii: number[], seg = 8): THREE.BufferGeometry {
  const n = pts.length; const P = pts.map(V3);
  const T: THREE.Vector3[] = P.map((p, i) => P[Math.min(n - 1, i + 1)].clone().sub(P[Math.max(0, i - 1)]).normalize());
  const N: THREE.Vector3[] = []; const B: THREE.Vector3[] = [];
  const up = Math.abs(T[0].y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  N[0] = new THREE.Vector3().crossVectors(T[0], up).normalize();
  for (let i = 1; i < n; i++) { const v = N[i - 1].clone().addScaledVector(T[i], -N[i - 1].dot(T[i])); N[i] = v.lengthSq() > 1e-12 ? v.normalize() : N[i - 1].clone(); }
  for (let i = 0; i < n; i++) B[i] = new THREE.Vector3().crossVectors(T[i], N[i]);
  const pos = new Float32Array((n * seg + 2) * 3), nor = new Float32Array((n * seg + 2) * 3); const idx: number[] = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < seg; j++) {
    const a = (j / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); const o = (i * seg + j) * 3;
    const dx = N[i].x * c + B[i].x * s, dy = N[i].y * c + B[i].y * s, dz = N[i].z * c + B[i].z * s; const r = radii[i];
    pos[o] = P[i].x + dx * r; pos[o + 1] = P[i].y + dy * r; pos[o + 2] = P[i].z + dz * r; nor[o] = dx; nor[o + 1] = dy; nor[o + 2] = dz;
  }
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < seg; j++) {
    const a = i * seg + j, b = i * seg + (j + 1) % seg, c = a + seg, d = b + seg; idx.push(a, c, b, b, c, d);
  }
  const e0 = n * seg, e1 = n * seg + 1;  // end caps
  pos.set([P[0].x, P[0].y, P[0].z], e0 * 3); nor.set([-T[0].x, -T[0].y, -T[0].z], e0 * 3);
  pos.set([P[n - 1].x, P[n - 1].y, P[n - 1].z], e1 * 3); nor.set([T[n - 1].x, T[n - 1].y, T[n - 1].z], e1 * 3);
  for (let j = 0; j < seg; j++) { idx.push(e0, j, (j + 1) % seg); idx.push(e1, (n - 1) * seg + (j + 1) % seg, (n - 1) * seg + j); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setIndex(idx);
  // distance along the vessel (heart units), for the blood pulsing through it
  const len = new Float32Array(n * seg + 2); let acc = 0;
  for (let i = 0; i < n; i++) { if (i) acc += P[i].distanceTo(P[i - 1]); len.fill(acc, i * seg, (i + 1) * seg); }
  len[e0] = 0; len[e1] = acc; g.setAttribute('aLen', new THREE.BufferAttribute(len, 1));
  g.computeBoundingSphere(); return g;
}

const REGION_NAMES = ['Right ventricle', 'Left ventricle', 'Right atrium', 'Left atrium', 'Aorta', 'Pulmonary trunk', 'Superior vena cava', 'Inferior vena cava', 'Pulmonary veins'];

const NU = 12, NV = 7;
const _p = new THREE.Vector3(), _r = new THREE.Vector3(), _q = new THREE.Vector3();
interface ValveRec { v: HeartData['valves'][string]; g: THREE.BufferGeometry; mesh: THREE.Mesh; c: THREE.Vector3; n: THREE.Vector3; a: THREE.Vector3; b: THREE.Vector3; edge: THREE.Vector3[] }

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
  sprite.raycast = () => {}; // labels are not pickable (XR rays carry no camera, which sprite raycasting needs)
  return { sprite, aspect: w / 72 };
}

/* --------------------------------------------------------- blood particles */
const BLUE = new THREE.Color(0.18, 0.3, 1.0), RED = new THREE.Color(1.0, 0.12, 0.1), PURP = new THREE.Color(0.75, 0.15, 0.75);
const _t = new THREE.Vector3(), _u = new THREE.Vector3(), _w = new THREE.Vector3();

class FlowSystem {
  points: THREE.Points;
  material: THREE.ShaderMaterial;
  private paths: { side: string; pts: THREE.Vector3[]; cls: number[]; rad: number[]; cum: number[]; len: number; firstOut: number; mixAt: number }[];
  private part: { p: number; s: number; ang: number; rad: number; seg: number }[] = [];
  private pos: Float32Array; private col: Float32Array;
  constructor(D: HeartData) {
    this.paths = D.paths.map((p) => {
      const pts = p.pts.map((q) => new THREE.Vector3(q[0], q[1], q[2])); const cls = p.pts.map((q) => q[3]);
      const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + pts[i].distanceTo(pts[i - 1]));
      const rad = p.pts.map((q) => q[4] ?? 0.034);
      return { side: p.side, pts, cls, rad, cum, len: cum[cum.length - 1], firstOut: cum[Math.max(0, cls.indexOf(3))], mixAt: p.mixAt ?? 4 };
    });
    const per: Record<string, number> = { R: 330, L: 330, S: 370 }; // denser, closer to how full of cells blood is
    let n = 0; for (const p of this.paths) n += per[p.side];
    this.pos = new Float32Array(n * 3); this.col = new Float32Array(n * 3);
    let seed = 3; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    this.paths.forEach((p, pi) => { for (let i = 0; i < per[p.side]; i++) this.part.push({ p: pi, s: rnd() * p.len, ang: rnd() * Math.PI * 2, rad: Math.sqrt(rnd()), seg: 0 }); });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    const sd = new Float32Array(n); for (let i = 0; i < n; i++) sd[i] = rnd();
    geo.setAttribute('aSeed', new THREE.BufferAttribute(sd, 1));
    // Red blood cells: biconcave discs (thin, pale centre; thick, dark rim) that tumble as they flow. Inside a chamber
    // (uReal = 1) they take their real colours (oxygen-rich bright red, oxygen-poor dark red; blood is never blue)
    // and fade into the blood-filled depth of the chamber. Outside, the teaching colours stay (red left, blue right).
    // Cells are drawn far larger than real (about 7.5 micrometres) so they can be seen.
    this.material = new THREE.ShaderMaterial({
      uniforms: { uSize: { value: 0.012 }, uScale: { value: 800 }, uNear: { value: 0 }, uMax: { value: 90 }, uTime: { value: 0 }, uReal: { value: 0 },
        uFog: { value: new THREE.Color(0x2a0507) }, uFogD: { value: 0 } }, clipping: true,
      vertexShader: `attribute vec3 color; attribute float aSeed; varying vec3 vC; varying float vS, vD; uniform float uSize, uScale, uNear, uMax;
        #include <clipping_planes_pars_vertex>
        void main(){ vC = color; vS = aSeed; vec4 mvPosition = modelViewMatrix*vec4(position,1.); vD = -mvPosition.z;
          gl_PointSize = clamp(uSize*uScale*(0.85 + 0.3*aSeed)/max(-mvPosition.z, 0.01), 1.0, uMax) * smoothstep(uNear*0.4, uNear, -mvPosition.z);
          gl_Position = projectionMatrix*mvPosition;
          #include <clipping_planes_vertex>
        }`,
      fragmentShader: `varying vec3 vC; varying float vS, vD; uniform float uTime, uReal, uFogD; uniform vec3 uFog;
        #include <clipping_planes_pars_fragment>
        void main(){
          #include <clipping_planes_fragment>
          // tumble: each cell turns in the image plane and tilts, so the round disc foreshortens to an ellipse
          float a = vS*6.2832 + uTime*(0.6 + vS*1.2);
          float tilt = mix(1.0, 0.32 + 0.68*abs(cos(vS*12.0 + uTime*(0.5 + vS))), uReal);
          vec2 c = gl_PointCoord*2.-1.; c = mat2(cos(a), -sin(a), sin(a), cos(a))*c; c.y /= tilt;
          float r = length(c); if (r > 1.0) discard;
          vec3 oxy = vec3(0.70, 0.05, 0.06), deoxy = vec3(0.36, 0.03, 0.07);
          vec3 base = mix(vC, mix(oxy, deoxy, step(vC.r, vC.b)), uReal);
          // biconcave profile: pale thin centre, thick rim, darker edge; a soft wet highlight
          float body = mix(0.62, 1.0, smoothstep(0.15, 0.75, r)) * (1.0 - 0.35*smoothstep(0.82, 1.0, r));
          float spec = pow(max(0.0, 1.0 - length(c - vec2(-0.32, 0.38))*1.7), 3.0) * (0.18 + 0.25*uReal);
          vec3 col = base*body*(0.75 + 0.45*uReal*(1.0 - tilt*0.3)) + spec;
          col = mix(col, uFog, uReal*(1.0 - exp(-pow(uFogD*vD, 2.0))));
          gl_FragColor = vec4(col * (1.0 - 0.45*smoothstep(0.9, 1.0, r)), 1.0); }`, // opaque: the canvas is see-through where alpha < 1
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
      let rad = (path.rad[i] * (1 - t) + path.rad[i + 1] * t) * 0.85 * P.rad; if (as && afterAV) rad *= 0.3; if (vf) rad *= 1.2;
      const cs = Math.cos(P.ang) * rad, sn = Math.sin(P.ang) * rad;
      this.pos[k * 3] = a.x + (b.x - a.x) * t + _u.x * cs + _w.x * sn;
      this.pos[k * 3 + 1] = a.y + (b.y - a.y) * t + _u.y * cs + _w.y * sn;
      this.pos[k * 3 + 2] = a.z + (b.z - a.z) * t + _u.z * cs + _w.z * sn;
      let col = path.side === 'R' ? BLUE : RED;
      if (path.side === 'S') col = P.s > path.cum[path.mixAt] ? PURP : RED;
      this.col[k * 3] = col.r; this.col[k * 3 + 1] = col.g; this.col[k * 3 + 2] = col.b;
      k++;
    }
    this.points.geometry.attributes.position.needsUpdate = true; this.points.geometry.attributes.color.needsUpdate = true;
  }
}

/** Fetch and decode the heart data and mesh (gzip handled whether or not the server already decoded it).
 *  The two files are preloaded from index.html, so these requests normally pick up downloads already in flight. */
export async function loadHeart(base: string, onProgress?: (p: number | null) => void): Promise<{ D: HeartData; buf: ArrayBuffer }> {
  // one arrayBuffer() call, not a chunked read: with the preload the bytes are usually already here, and reading
  // chunk by chunk waits for a free main-thread turn per chunk while the page is busy drawing (seconds on slow GPUs)
  const get = (name: string) => fetch(base + 'models/' + name, { priority: 'high' } as RequestInit).then((r) => { if (!r.ok) throw new Error(name + ' ' + r.status); return r; });
  onProgress?.(null);
  const [D, packed] = await Promise.all([
    get('heart_data.json').then((r) => r.json() as Promise<HeartData>),
    get('heart_mesh.mo.bin').then((r) => r.arrayBuffer()),
    MeshoptDecoder.ready,
  ]);
  performance.mark('cv:heart-downloaded');
  return { D, buf: await unpackHeart(D, packed) };
}

/** heart_mesh.mo.bin (tools/pack_heart.mjs: meshoptimizer codecs + gzip) back into the byte layout heart_data.json describes. */
export async function unpackHeart(D: HeartData, packed: ArrayBuffer): Promise<ArrayBuffer> {
  let raw = packed; const h = new Uint8Array(raw, 0, 2);
  if (h[0] === 0x1f && h[1] === 0x8b) raw = await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  if (new TextDecoder().decode(new Uint8Array(raw, 0, 4)) !== 'CVMO') throw new Error('heart mesh: unknown format');
  const hl = new Uint32Array(raw, 4, 1)[0];
  const meta = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 8, hl))) as { nv: number; lo: number[]; hi: number[]; size: number; blocks: { name: string; off: number; len: number; count: number; size: number }[] };
  const body = 8 + hl, blk = (n: string) => { const b = meta.blocks.find((x) => x.name === n)!; return { b, src: new Uint8Array(raw, body + b.off, b.len) }; };
  const N = D.mesh.normal, V = D.mesh.vsd, nv = meta.nv, out = new ArrayBuffer(meta.size);
  const [pv, pn, pa, pfN, pao] = N.parts;
  { const { b, src } = blk('P'); const q = new Uint16Array(nv * 4); MeshoptDecoder.decodeVertexBuffer(new Uint8Array(q.buffer), b.count, b.size, src);
    const pos = new Float32Array(out, pv[0], nv * 3), sp = meta.hi.map((x, k) => (x - meta.lo[k]) / 65535);
    for (let i = 0; i < nv; i++) for (let k = 0; k < 3; k++) pos[i * 3 + k] = meta.lo[k] + q[i * 4 + k] * sp[k]; }
  { const { b, src } = blk('A'); const a = new Uint8Array(nv * 8); MeshoptDecoder.decodeVertexBuffer(a, b.count, b.size, src);
    const n = new Uint8Array(out, pn[0], nv * 3), at = new Uint8Array(out, pa[0], nv * 4), ao = new Uint8Array(out, pao[0], nv);
    for (let i = 0; i < nv; i++) { n[i * 3] = a[i * 8]; n[i * 3 + 1] = a[i * 8 + 1]; n[i * 3 + 2] = a[i * 8 + 2]; ao[i] = a[i * 8 + 3]; at.set(a.subarray(i * 8 + 4, i * 8 + 8), i * 4); } }
  const fn = new Uint32Array(out, pfN[0], N.nf * 3);
  { const { b, src } = blk('F'); MeshoptDecoder.decodeIndexBuffer(new Uint8Array(fn.buffer, fn.byteOffset, fn.byteLength), b.count, b.size, src); }
  { const { b, src } = blk('R'); const rm = new Set(new Uint32Array(src.slice().buffer, 0, b.count)); const fv = new Uint32Array(out, V.parts[3][0], V.nf * 3);
    let o = 0; for (let t = 0; t < N.nf; t++) if (!rm.has(t)) { fv[o++] = fn[t * 3]; fv[o++] = fn[t * 3 + 1]; fv[o++] = fn[t * 3 + 2]; } }
  return out;
}
