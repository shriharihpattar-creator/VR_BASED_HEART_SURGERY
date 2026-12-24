// The whole body (Z-Anatomy / BodyParts3D): skin, skeleton, organs, brain, muscles, and every named artery and vein
// with blood flowing through it. Layers can be shown or hidden; any part can be picked.
import * as THREE from 'three';
import { stitchPieces } from './stitch';
import { bulkField } from './bulk.js';
import { fetchMaybeGz } from './bodyData';
import { computeBoundsTree, disposeBoundsTree, acceleratedRaycast } from 'three-mesh-bvh';
import type { BodyIndex, LayerInfo, VesselInfo } from './bodyData';
import { loadLayer, loadLayerLo } from './bodyData';
import type { BeatOutputs } from '../engine/physiology';

(THREE.BufferGeometry.prototype as unknown as { computeBoundsTree: unknown }).computeBoundsTree = computeBoundsTree;
(THREE.BufferGeometry.prototype as unknown as { disposeBoundsTree: unknown }).disposeBoundsTree = disposeBoundsTree;

export type LayerKey = 'skin' | 'muscles' | 'skeleton' | 'organs' | 'brain' | 'arteries' | 'veins' | 'flow' | 'heart';
export const LAYER_LABELS: [LayerKey, string][] = [
  ['skin', 'Skin'], ['muscles', 'Muscles'], ['skeleton', 'Skeleton'], ['organs', 'Organs'], ['brain', 'Brain'],
  ['arteries', 'Arteries'], ['veins', 'Veins'], ['flow', 'Blood flow'], ['heart', 'Heart'],
];
export const DEFAULT_LAYERS: Record<LayerKey, boolean> = { skin: true, muscles: true, skeleton: true, organs: true, brain: true, arteries: true, veins: true, flow: true, heart: true };

export interface PickRef { kind: 'layer' | 'vessel' | 'heart'; layer?: string; id: number; name: string; text: string | null; groups: string[]; system: string; point: THREE.Vector3 }

/** Where the body stands in the room (feet on the floor, facing the viewer). */
export const BODY_POS = new THREE.Vector3(0, 0, -1.05);

const SEL = new THREE.Color(0x0a84ff);

/* ----------------------------------------------------------------- colours */
function organColour(name: string): THREE.Color {
  const n = name.toLowerCase();
  const c = (h: number) => new THREE.Color(h);
  if (n.includes('lung')) return c(0xd99a96);
  if (n.includes('liver')) return c(0x6e2a22);
  if (n.includes('gallbladder')) return c(0x5c7a3a);
  if (n.includes('stomach')) return c(0xd29384);
  if (n.includes('pancreas')) return c(0xe2b878);
  if (n.includes('colon') || n.includes('duodenum') || n.includes('appendix') || n.includes('caecum') || n.includes('rectum')) return c(0xd7a48e);
  if (n.includes('kidney')) return c(0x8b3126);
  if (n.includes('suprarenal')) return c(0xd9a24a);
  if (n.includes('bladder')) return c(0xe0b4a4);
  if (n.includes('thyroid')) return c(0xa8443e);
  if (n.includes('spleen')) return c(0x6b2238);
  if (n.includes('diaphragm')) return c(0xa4473d);
  if (n.includes('trachea')) return c(0xe9dacb);
  return c(0xc88878);
}

/* ------------------------------------------------------------ materials */
type U = Record<string, { value: unknown }>;
function anatomyMaterial(kind: string, shared: U): THREE.MeshStandardMaterial {
  const rough = kind === 'bone' ? 0.62 : kind === 'brain' ? 0.5 : kind === 'muscle' ? 0.34 : 0.42;
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, metalness: 0 });
  const local = { uSel: { value: -1 } };
  m.userData.local = local;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, shared, local);
    const mus = kind === 'muscle';
    sh.vertexShader = 'attribute float aPart; uniform float uSel; varying float vSel; varying vec3 vObjP;' + (mus ? ' attribute float aBulk; attribute vec3 aFib; attribute float aAO; attribute float aEnd; attribute float aAbs; attribute float aCut; varying float vCut; varying float vBulk; varying vec3 vFib; varying float vAO; varying float vEnd; varying float vAbs;' : '') + '\n' + sh.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vSel = abs(aPart - uSel) < 0.5 ? 1.0 : 0.0; vObjP = position;' + (mus ? ' transformed += objectNormal * aBulk * (1.0 - aEnd); vBulk = aBulk; vFib = aFib; vAO = aAO; vEnd = aEnd; vAbs = aAbs; vCut = aCut;' : ''));
    sh.fragmentShader = 'uniform float uFade, uSee, uCapY, uFace, uHeadY, uHeadOnly; varying float vSel; varying vec3 vObjP;' + (mus ? ' varying float vBulk; varying vec3 vFib; varying float vAO; varying float vEnd; varying float vAbs; varying float vCut; uniform float uAtlas; float fibH = 0.5;' : '') + '\n' + sh.fragmentShader
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>' + (mus ? '\n if (uAtlas > 0.5 && vCut > 0.5) discard;' : ''))
      .replace('#include <color_fragment>', `#include <color_fragment>
        ${kind === 'muscle' ? `{ vec3 f = normalize(vFib); vec3 q = vObjP*260.0 - f*dot(vObjP, f)*250.0;
          vec3 i = floor(q), u = fract(q); u = u*u*(3.0-2.0*u);
          #define H(o) fract(sin(dot(i + o, vec3(12.9898, 78.233, 37.719))) * 43758.5453)
          float n = mix(mix(mix(H(vec3(0,0,0)), H(vec3(1,0,0)), u.x), mix(H(vec3(0,1,0)), H(vec3(1,1,0)), u.x), u.y),
                        mix(mix(H(vec3(0,0,1)), H(vec3(1,0,1)), u.x), mix(H(vec3(0,1,1)), H(vec3(1,1,1)), u.x), u.y), u.z);
          float line = 1.0 - smoothstep(0.0, 0.09, abs(n - 0.5));
          float near = 1.0 - smoothstep(0.6, 2.2, length(vViewPosition));
          fibH = (n - 0.6*line) * near;
          if (vAbs > 0.5) { float t = vAbs - 1.0, band = 0.0;
            float xx = vObjP.x / 0.09;
            for (int b = 0; b < 3; b++) band = max(band, 1.0 - smoothstep(0.004, 0.016, abs(t - (0.56 + 0.15 * float(b)) + 0.035 * xx * xx - 0.01 * xx)));
            band *= smoothstep(1.0, 0.75, abs(xx));
            band = max(band, 1.0 - smoothstep(0.003, 0.009, abs(vObjP.x)));     // linea alba down the middle
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.80, 0.74), 0.7 * band); fibH -= 2.2 * band; }
          diffuseColor.rgb *= (0.88 + 0.2*n) * (1.0 - 0.4*line);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.88, 0.84, 0.78) * (0.92 + 0.12*n), smoothstep(0.15, 0.85, vEnd));
          float ndv = abs(dot(normalize(vNormal), normalize(vViewPosition)));
          diffuseColor.rgb *= mix(0.55, 1.0, smoothstep(0.05, 0.7, ndv));
          diffuseColor.rgb *= mix(0.4, 1.0, smoothstep(0.1, 0.75, vAO));
          // see-through view (all systems at once): pale pink, mostly clear, denser towards the outline
          if (uSee > 0.5) { float fr = pow(1.0 - ndv, 2.0); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.80, 0.32, 0.28), 0.45); diffuseColor.a *= 0.05 + 0.5*fr; } }`
        : `{ vec3 q = vObjP * 420.0; float g = fract(sin(dot(floor(q), vec3(12.9898, 78.233, 37.719))) * 43758.5453); diffuseColor.rgb *= 0.93 + 0.1 * g; }`}
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${SEL.r.toFixed(3)}, ${SEL.g.toFixed(3)}, ${SEL.b.toFixed(3)}), vSel * 0.5);
        diffuseColor.a *= uFade;
        ${kind === 'brain' ? '' : 'if (uHeadOnly > 0.5 && abs(vObjP.x) > 0.205 && vObjP.y < 0.829 && vObjP.y > 0.6) discard;   // inside the hands: covered by their muscle layer\n        if (uSee > 0.5 && vObjP.y > uCapY) discard;   // the top of the head is opened to show the brain\n        if (uFace > 0.5 && vObjP.y > uHeadY + ' + (kind === 'bone' ? '-0.016' : '0.004') + ' && vObjP.y < uCapY + (uSee > 0.5 ? 0.0 : 1.0)) discard;   // inside the face: hidden by the skin (and would show through the nostrils and lips)'}`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += vSel * vec3(0.0, 0.10, 0.25);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>' + (mus ? `
        { vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition); float hx = dFdx(fibH), hy = dFdy(fibH);
          vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx); float det = dot(dpx, r1);
          if (abs(det) > 1e-14) normal = normalize(normal - 0.0016 * (1.0 - vEnd) * (hx * r1 + hy * r2) / det); }` : ''))
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>' + (mus ? '\n roughnessFactor = mix(0.5, 0.36, vEnd);' : ''));
  };
  m.customProgramCacheKey = () => 'anat-' + kind;
  return m;
}

const FACE_ALBEDO = `
      float blobF(vec2 d, vec2 r){ vec2 q = d / r; return exp(-dot(q, q)); }
      vec3 faceAlbedo(vec3 p){
        vec3 skin = vec3(0.80, 0.60, 0.52) * (0.94 + 0.08 * fract(sin(dot(floor(p * 2400.0), vec3(12.99, 78.23, 37.72))) * 43758.55));
        float front = smoothstep(0.06, 0.085, p.z), ax = abs(p.x);
        skin = mix(skin, vec3(0.86, 0.42, 0.40), 0.28 * blobF(vec2(ax - 0.045, p.y - 1.553), vec2(0.02, 0.016)) * front);   // cheeks
        // lips: a cupid's bow upper lip and a fuller lower lip either side of the mouth line (y 1.5295)
        float yE = 1.5355 + 0.0011 * exp(-pow((ax - 0.0055) / 0.004, 2.0)) - 0.0045 * smoothstep(0.008, 0.023, ax);
        float yB = 1.5185 + 0.0095 * smoothstep(0.003, 0.021, ax);
        float up = step(1.5295, p.y) * smoothstep(yE + 0.0007, yE - 0.0003, p.y) * smoothstep(0.0225, 0.017, ax);
        float lo = step(p.y, 1.5295) * smoothstep(yB - 0.0007, yB + 0.0003, p.y) * smoothstep(0.0205, 0.014, ax);
        skin = mix(skin, mix(vec3(0.50, 0.21, 0.22), vec3(0.60, 0.27, 0.27), lo), 0.75 * max(up, lo) * front);
        skin = mix(skin, skin * 1.12, smoothstep(0.0007, 0.0, abs(p.y - yE - 0.0006)) * smoothstep(0.02, 0.012, ax) * front);   // the light rim of the upper lip
        skin *= 1.0 - 0.5 * smoothstep(0.0010, 0.0, abs(p.y - 1.5295)) * smoothstep(0.022, 0.015, ax) * front;                // the mouth line
        float brow = smoothstep(0.0045, 0.0015, abs(p.y - (1.6085 + 0.03 * (ax - 0.03) - 2.6 * (ax - 0.03) * (ax - 0.03)))) * smoothstep(0.010, 0.016, ax) * smoothstep(0.056, 0.048, ax);
        skin = mix(skin, vec3(0.30, 0.22, 0.18), 0.6 * brow * smoothstep(0.05, 0.07, p.z));
        // fine lines: forehead, between the brows, the folds from nose to mouth, beside the eyes
        float lines = 0.0;
        for (int i = 0; i < 4; i++) lines = max(lines, smoothstep(0.0016, 0.0, abs(p.y - (1.619 + 0.0085 * float(i)) - 0.4 * p.x * p.x + 0.0015 * sin(p.x * 140.0 + float(i)))) * smoothstep(0.055, 0.035, ax));
        for (int i = 0; i < 3; i++) lines = max(lines, smoothstep(0.0012, 0.0, abs(p.y - 1.5905 - 0.004 * float(i - 1) + (0.4 + 0.25 * float(i - 1)) * (ax - 0.058))) * smoothstep(0.054, 0.058, ax) * smoothstep(0.07, 0.063, ax));   // crow's feet
        skin *= 1.0 - 0.34 * lines * front;
        skin *= 1.0 - 0.28 * blobF(vec2(ax - 0.036, p.y - 1.597), vec2(0.026, 0.017)) * front;          // eye sockets
        return skin;
      }`;

function skinMaterial(shared: U): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { ...shared, uSel: { value: -1 } } as THREE.ShaderMaterial['uniforms'],
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `attribute float aPart; attribute vec3 aSN; uniform float uSel, uHeadOnly; varying vec3 vN, vV, vP, vON; varying float vSel; varying float vDepth; varying float vHand;
      // a sculpted, deeper face: offsets along the surface around the model's own landmarks (metres)
      float g2(vec2 d, vec2 r){ vec2 q = d / r; return exp(-dot(q, q)); }
      float faceDepth(vec3 p){
        if (p.y < 1.47 || p.z < 0.0) return 0.0;
        float ax = sqrt(p.x * p.x + 0.000016), f = smoothstep(0.02, 0.06, p.z);   // a soft |x|: no crease down the middle
        float d = 0.0;
        d += 0.0045 * g2(vec2(ax - 0.030, p.y - 1.6075), vec2(0.026, 0.0065));   // brow ridge
        d -= 0.0068 * g2(vec2(ax - 0.037, p.y - 1.5955), vec2(0.019, 0.0120));   // deep-set eyes
        d += 0.0024 * g2(vec2(ax - 0.037, p.y - 1.5800), vec2(0.013, 0.0045));   // under-eye bags
        d -= 0.0016 * g2(vec2(ax - 0.037, p.y - 1.5745), vec2(0.014, 0.0022));   // the crease under them
        d += 0.0050 * g2(vec2(ax - 0.053, p.y - 1.5740), vec2(0.016, 0.0085));   // sharp cheekbones
        d -= 0.0062 * g2(vec2(ax - 0.047, p.y - 1.5430), vec2(0.018, 0.0150));   // hollow cheeks
        d -= 0.0034 * g2(vec2(ax - 0.066, p.y - 1.6050), vec2(0.010, 0.0160));   // temples
        d += 0.0026 * g2(vec2(ax - 0.058, p.y - 1.5060), vec2(0.014, 0.0100));   // angle of the jaw
        d += 0.0030 * g2(vec2(ax - 0.040, p.y - 1.5050), vec2(0.012, 0.0080));   // jowls
        d += 0.0024 * g2(vec2(p.x, p.y - 1.4985), vec2(0.016, 0.0070));         // chin
        d -= 0.0026 * g2(vec2(ax - 0.022 - 0.35 * (1.551 - p.y), p.y - 1.5350), vec2(0.0035, 0.0170));   // deep folds from nose to mouth
        d -= 0.0014 * g2(vec2(ax - 0.026, p.y - 1.5110), vec2(0.0035, 0.0080));  // lines from the mouth corners
        d -= 0.0008 * g2(vec2(p.x, p.y - 1.5430), vec2(0.004, 0.0045));         // the groove above the lip
        d += 0.0007 * g2(vec2(ax - 0.0045, p.y - 1.5430), vec2(0.0016, 0.0045)); // philtrum ridges
        d += 0.0022 * g2(vec2(p.x, p.y - 1.5800), vec2(0.0045, 0.0200));        // a straight, defined nose bridge
        d -= 0.0016 * g2(vec2(ax - 0.0145, p.y - 1.5505), vec2(0.0028, 0.0060)); // creases around the nostrils
        d -= 0.0010 * g2(vec2(p.x, p.y - 1.5295), vec2(0.0200, 0.0011));        // the line between the lips
        d += 0.0008 * g2(vec2(p.x, p.y - 1.5365), vec2(0.0170, 0.0018));        // upper lip edge
        d += 0.0010 * g2(vec2(p.x, p.y - 1.5225), vec2(0.0150, 0.0045));        // fuller lower lip
        d -= 0.0024 * g2(vec2(ax - 0.044, p.y - 1.4965), vec2(0.020, 0.0030));   // a crisp line under the jaw
        return d * f;
      }
      void main(){
        float fd = faceDepth(position); vDepth = fd;
        vec3 pos = position + normalize(position - vec3(0.0, 1.57, 0.0)) * fd;   // the same direction for touching vertices: seams stay closed
        // the surface turns with the new shape: tilt the normal by the offset's slope
        vec3 g = vec3(faceDepth(position + vec3(0.0005, 0.0, 0.0)), faceDepth(position + vec3(0.0, 0.0005, 0.0)), faceDepth(position + vec3(0.0, 0.0, 0.0005))) - faceDepth(position);
        g /= 0.0005; vec3 nn = normalize(normal - (g - dot(g, normal) * normal));
        // muscle figure: the hands get a layer of muscle over the finger bones (a little fuller than the bare skin)
        vHand = uHeadOnly * step(0.205, abs(position.x)) * smoothstep(0.884, 0.872, position.y) * step(0.6, position.y);
        pos += aSN * 0.0017 * vHand; vON = normal;   // along the welded normal: the model's seams stay closed
        vec4 mv = modelViewMatrix * vec4(pos, 1.0); vN = normalize(normalMatrix * nn); vV = -mv.xyz; vP = position;
        vSel = abs(aPart - uSel) < 0.5 ? 1.0 : 0.0; gl_Position = projectionMatrix * mv; }`,
    // the body: a see-through shell. The head: real, opaque skin (a face, not a skull), with soft studio light,
    // a light blush, lips and brows placed from the model's own landmarks (nose tip y 1.559 m, mouth 1.525 m).
    fragmentShader: `uniform float uFade, uSee, uCapY, uHeadOnly, uHeadY; varying vec3 vN, vV, vP, vON; varying float vSel; varying float vDepth; varying float vHand;
      float blob(vec2 d, vec2 r){ vec2 q = d / r; return exp(-dot(q, q)); }${FACE_ALBEDO}
      void main(){ if (uSee > 0.5 && vP.y > uCapY) discard;
        if (vP.z > 0.05 && length(vec2((abs(vP.x) - 0.0322) / 0.0125, (vP.y - 1.5900) / 0.0078)) < 1.0) discard;   // the model's eye openings: the eyes replace them
        float head = uHeadOnly > 0.5 ? smoothstep(uHeadY, uHeadY + 0.008, vP.y) : smoothstep(1.465, 1.50, vP.y);
        if (!gl_FrontFacing && head < 0.5) discard;   // inside faces only for the head (nostrils, lips)
        if (uHeadOnly > 0.5 && head < 0.02 && vHand < 0.02) discard;     // muscle figure: skin on the head (and muscle over the hands) only
        vec3 n = normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0), v = normalize(vV); float ndv = abs(dot(n, v));
        float fr = pow(1.0 - ndv, 2.4);
        float lit = 0.55 + 0.45 * max(dot(n, normalize(vec3(-0.3, 0.8, 0.6))), 0.0);
        vec3 shell = vec3(0.95, 0.78, 0.68) * lit + fr * 0.25;
        // face
        vec3 L = normalize(vec3(-0.35, 0.55, 0.75)), H = normalize(L + v);
        float w = clamp((dot(n, L) + 0.4) / 1.4, 0.0, 1.0);
        vec3 skin = faceAlbedo(vP); float front = smoothstep(0.06, 0.085, vP.z), ax = abs(vP.x);
        skin *= 1.0 - 0.18 * smoothstep(0.0, -0.7, n.y);                                                  // under the nose, chin and jaw
        { float er = length(vec2((vP.z + 0.012) / 0.032, (vP.y - 1.586) / 0.036)), ear = smoothstep(0.073, 0.078, ax) * (1.0 - smoothstep(0.95, 1.1, er));
          skin = mix(skin, skin * vec3(1.05, 0.86, 0.84), ear);                                                   // ears are pinker
          skin *= 1.0 - 0.32 * ear * (1.0 - smoothstep(0.2, 0.65, er));                                         // the bowl in shadow
          skin *= 1.0 + 0.12 * ear * smoothstep(0.7, 0.92, er); }                                                // the rim catches light
        skin *= clamp(1.0 + 32.0 * vDepth, 0.72, 1.14);   // hollows darker, ridges catch the light
        vec3 face = skin * (0.12 + 1.02 * w) + vec3(0.30, 0.06, 0.04) * (1.0 - w) * w * 0.9;   // warm light scattered at the shadow edge
        face += vec3(0.20) * pow(max(dot(n, H), 0.0), 34.0) + vec3(0.14, 0.11, 0.10) * fr;      // sheen on the ridges, rim
        // the inside of the skin, seen through the model's openings: dark in the mouth, skin-toned under the nose and
        // around the eyes so the openings read as closed
        if (!gl_FrontFacing) face = vP.y > 1.565 ? skin * (0.10 + 0.8 * w) : (ax < 0.012 && vP.y > 1.536 && vP.y < 1.549) ? skin * vec3(0.66, 0.58, 0.56) * (0.2 + 0.5 * w)   // under the nose: in shadow
          : (ax < 0.025 && vP.y > 1.524 && vP.y < 1.540) ? skin * (0.35 + 0.45 * w)                                           // the lips' inner edge
          : skin * vec3(0.30, 0.13, 0.12) * (0.4 + 0.6 * w) * (vP.y < 1.515 ? 0.55 : 1.0);
        if (vHand > 0.01) {   // the hands: red muscle with soft fibres, the grooves between the fingers shaded
          vec3 on = normalize(vON);
          vec3 fl = vec3(0.56, 0.14, 0.12) * (0.95 + 0.06 * fract(sin(dot(floor(vP * 1800.0), vec3(12.99, 78.23, 37.72))) * 43758.55));
          float finger = smoothstep(0.778, 0.766, vP.y);
          fl *= 1.0 - 0.25 * smoothstep(0.45, 0.0, abs(on.x)) * (1.0 - smoothstep(0.6, 0.9, abs(on.z))) * finger;   // the grooves between the fingers
          vec3 hf = fl * (0.20 + 0.95 * w) + vec3(0.22, 0.18, 0.17) * pow(max(dot(n, H), 0.0), 40.0) + vec3(0.10, 0.04, 0.03) * fr;   // wet sheen
          face = mix(face, hf, vHand); head = max(head, vHand);
        }
        vec3 col = mix(shell, face, head);
        col = mix(col, vec3(0.04, 0.52, 1.0), vSel * 0.55);
        float a = mix((0.10 + 0.6 * fr + vSel * 0.25) * (uSee > 0.5 ? 0.3 : 1.0), 1.0, head) * uFade;
        gl_FragColor = vec4(col, a);
        #include <colorspace_fragment>
      }`,
  });
}

/** An eye for the face, in place of the model's rough eye openings: an eyeball with the lids painted round it
 *  (upper lid with lashes and a crease, lower lid with a pink rim, the pink inner corner), soft at its edge so it
 *  blends into the skin. Drawn in the eye's own units: q = (x * 1.25, y) on a unit sphere scaled 1.25 x 1 x 0.85. */
function eyeball(side: number, shared: U): THREE.Mesh {
  const R = 0.0135;
  const m = new THREE.Mesh(new THREE.SphereGeometry(R, 48, 32, 0, Math.PI * 2, 0, Math.PI * 0.62), new THREE.ShaderMaterial({
    uniforms: { uFade: shared.uFade, uSide: { value: side } } as THREE.ShaderMaterial['uniforms'],
    transparent: true, depthWrite: true,
    vertexShader: `varying vec3 vL, vN, vV; void main(){ vL = normalize(position); vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = -mv.xyz; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float uFade, uSide; varying vec3 vL, vN, vV;
      void main(){ if (uFade < 0.5) discard;
        vec2 q = vec2(vL.x * 1.25, vL.y); float lat = q.x * uSide;            // lat > 0 towards the ear
        float k = clamp(1.0 - pow(q.x / 0.86, 2.0), 0.0, 1.0);
        float yU = 0.25 * pow(k, 0.55) + 0.05 * lat, yL = -0.32 * pow(k, 0.75) + 0.03 * lat;   // lid margins, the outer corner a little higher
        vec3 n = normalize(vN), v = normalize(vV), L = normalize(vec3(-0.35, 0.55, 0.75));
        float w = clamp((dot(n, L) + 0.4) / 1.4, 0.0, 1.0);
        // the eyeball
        vec3 col = mix(vec3(0.80, 0.75, 0.71), vec3(0.72, 0.50, 0.47), smoothstep(0.35, 0.8, abs(q.x)) * 0.7);   // white, pinker into the corners
        float r = length(q - vec2(0.0, -0.01)), a = atan(q.y, q.x);
        float fib = 0.72 + 0.28 * sin(a * 43.0) * sin(a * 17.0 + 1.7) * smoothstep(0.12, 0.3, r);
        vec3 ic = mix(vec3(0.10, 0.05, 0.02), vec3(0.40, 0.24, 0.08), smoothstep(0.14, 0.36, r)) * fib;   // brown iris
        ic = mix(ic, vec3(0.03, 0.02, 0.015), smoothstep(0.33, 0.41, r));                                     // dark ring at its edge
        col = mix(col, ic, smoothstep(0.415, 0.40, r));
        col = mix(col, vec3(0.01), smoothstep(0.15, 0.135, r));                                               // pupil
        col *= 0.55 + 0.5 * w;
        col *= mix(0.45, 1.0, smoothstep(0.0, 0.16, yU - q.y));                                               // the upper lid's shadow
        col += vec3(1.0) * smoothstep(0.05, 0.02, length(q - vec2(-0.12, 0.13)));                             // catch-light
        // the lids: skin, darker in the socket, with a crease above the upper lid
        vec3 skin = vec3(0.80, 0.60, 0.52) * 0.64;
        skin *= 1.0 - 0.30 * smoothstep(0.10, 0.0, abs(q.y - yU - 0.17 * k - 0.02)) * k;                     // upper lid crease
        skin = mix(skin, skin * vec3(1.06, 0.88, 0.86), smoothstep(0.2, 0.0, q.y - yU) * step(yU, q.y));      // the lid itself, a touch pinker
        skin *= 1.0 - 0.12 * smoothstep(0.0, -0.25, q.y - yL) * step(q.y, yL);                                // under the lower lid
        vec3 lid = skin * (0.12 + 1.02 * w) + vec3(0.30, 0.06, 0.04) * (1.0 - w) * w * 0.9;
        float lash = smoothstep(0.065, 0.02, q.y - yU) * step(yU - 0.005, q.y) * (0.75 + 0.25 * sin(q.x * 140.0)) * smoothstep(0.92, 0.6, abs(q.x));
        lid = mix(lid, vec3(0.035, 0.025, 0.02), lash);                                                        // upper lashes
        float rim = smoothstep(0.05, 0.0, yL - q.y) * step(q.y, yL);
        lid = mix(lid, vec3(0.62, 0.34, 0.32) * (0.5 + 0.5 * w), rim * 0.8);                                   // the lower lid's wet pink rim
        lid = mix(lid, vec3(0.20, 0.13, 0.11), smoothstep(0.085, 0.05, yL - q.y) * step(0.05, yL - q.y) * 0.45 * smoothstep(0.85, 0.5, abs(q.x)));   // lower lashes
        float open = step(yL, q.y) * step(q.y, yU) * step(abs(q.x), 0.86);
        col = mix(lid, col, open);
        col = mix(col, vec3(0.70, 0.40, 0.38) * (0.55 + 0.5 * w), smoothstep(0.09, 0.04, length(q - vec2(-0.80 * uSide, -0.02))) * open);   // pink inner corner
        col += vec3(0.18) * pow(max(dot(n, normalize(L + v)), 0.0), 40.0) * (1.0 - open);                    // sheen on the lids
        gl_FragColor = vec4(col, 1.0 - smoothstep(0.80, 0.97, length(vL.xy)));
        #include <colorspace_fragment>
      }`,
  }));
  m.geometry.rotateX(Math.PI / 2);   // the cap of the sphere faces forward (+z)
  m.scale.set(1.25, 1.0, 0.85);
  m.position.set(side * 0.0322, 1.5900, 0.0705);
  m.raycast = () => {}; m.renderOrder = 11;
  return m;
}

/** The skin model has an opening between the nose and the lips: close it with skin shaded like the face
 *  (same colour function, so the upper lip and its cupid's bow carry on across it). */
function lipPatch(shared: U): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16));
  m.scale.set(0.0082, 0.0088, 0.0046); m.position.set(0, 1.5410, 0.0958); m.updateMatrix();
  m.material = new THREE.ShaderMaterial({
    uniforms: { uFade: shared.uFade, uM: { value: m.matrix.clone() } } as THREE.ShaderMaterial['uniforms'],
    vertexShader: `uniform mat4 uM; varying vec3 vN, vV, vP; void main(){ vP = (uM * vec4(position, 1.0)).xyz; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = -mv.xyz; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float uFade; varying vec3 vN, vV, vP;${FACE_ALBEDO}
      void main(){ if (uFade < 0.5) discard;
        vec3 n = normalize(vN), v = normalize(vV), L = normalize(vec3(-0.35, 0.55, 0.75));
        float w = clamp((dot(n, L) + 0.4) / 1.4, 0.0, 1.0);
        vec3 skin = faceAlbedo(vP) * 0.86 * mix(1.0, 0.88, smoothstep(1.540, 1.548, vP.y));   // in the nose's shadow at the top
        vec3 col = skin * 1.12 * (0.78 + 0.22 * w) + vec3(0.06, 0.0, 0.0);   // nearly flat: it sits in a hollow, lit softly
        col *= mix(0.80, 1.0, smoothstep(1.5355, 1.5385, vP.y));   // where it meets the upper lip, the lip's own shade
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  m.raycast = () => {}; m.renderOrder = 11;
  return m;
}

/* --------------------------------------------------------------- vessels */
const KIND_COLOUR: Record<VesselInfo['k'], THREE.Color> = {
  art: new THREE.Color(0xd0242a), pven: new THREE.Color(0xd0242a), ven: new THREE.Color(0x2f5fd6), part: new THREE.Color(0x2f5fd6),
  air: new THREE.Color(0xe8d9c8), gut: new THREE.Color(0xd9a48e),
};
const RBC_RED = new THREE.Color(1.0, 0.1, 0.08), RBC_BLUE = new THREE.Color(0.16, 0.28, 1.0);
const PWV = 1.6; // visual pulse-wave speed (m/s), slowed so the wave can be seen

function idleRun(f: () => void) {
  const idle = (window as unknown as { requestIdleCallback?: (f: () => void) => void }).requestIdleCallback ?? ((g: () => void) => setTimeout(g, 50));
  idle(f);
}

export class VesselSystem {
  readonly group = new THREE.Group();
  readonly meshes: Record<'art' | 'ven' | 'other', THREE.Mesh> = {} as never;
  readonly points: THREE.Points;
  readonly info: VesselInfo[];
  private U = { uWave: { value: -1 }, uFade: { value: 1 }, uSelV: { value: -1 }, uScale: { value: 900 }, uFaceCut: { value: 0 }, uCapY: { value: 99 }, uHeadY: { value: 1.47 } };
  /** Hide the vessels inside the head while the face's skin is shown (they would show through its openings). */
  setFaceCut(on: boolean, capY: number, headY = 1.47) { this.U.uFaceCut.value = on ? 1 : 0; this.U.uCapY.value = capY; this.U.uHeadY.value = headY; }
  private sp: { off: number; n: number; v: number; k: VesselInfo['k']; len: number; rm: number }[] = [];
  private cum: Float32Array;
  private data: Float32Array;
  private pSp!: Int32Array; private pSeg!: Int32Array; private pS!: Float32Array; private pAng!: Float32Array; private pRad!: Float32Array; private pK!: Float32Array;
  private pos!: Float32Array; private size!: Float32Array; private col!: Float32Array;
  private tSys = 0;

  constructor(idx: BodyIndex, data: Float32Array, opts: { particles: number; skip: Set<string> }) {
    this.info = idx.vessels.info; this.data = data;
    this.cum = new Float32Array(idx.vessels.count);
    for (const [v, off, n] of idx.vessels.splines) {
      const vi = this.info[v]; if (opts.skip.has(vi.n)) continue;
      let L = 0; let rs = 0; this.cum[off] = 0;
      for (let i = 1; i < n; i++) { const a = (off + i - 1) * 5, b = (off + i) * 5; L += Math.hypot(data[b] - data[a], data[b + 1] - data[a + 1], data[b + 2] - data[a + 2]); this.cum[off + i] = L; }
      for (let i = 0; i < n; i++) rs += data[(off + i) * 5 + 3];
      if (L > 1e-4) this.sp.push({ off, n, v, k: vi.k, len: L, rm: rs / n });
    }
    const groups: Record<'art' | 'ven' | 'other', number[]> = { art: [], ven: [], other: [] };
    this.groups = groups;
    this.sp.forEach((s, i) => (s.k === 'art' || s.k === 'pven' ? groups.art : s.k === 'ven' || s.k === 'part' ? groups.ven : groups.other).push(i));
    for (const g of ['art', 'ven', 'other'] as const) {
      const mesh = new THREE.Mesh(this.tubes(groups[g]), this.shellMaterial(g));
      mesh.renderOrder = g === 'other' ? 5 : 6; mesh.name = 'vessels-' + g; mesh.userData.vesselGroup = g;
      this.meshes[g] = mesh; this.group.add(mesh);
    }
    this.points = this.particles(opts.particles);
    this.group.add(this.points);
  }

  private groups!: Record<'art' | 'ven' | 'other', number[]>;
  private geos: Partial<Record<'art' | 'ven' | 'other', { hi: THREE.BufferGeometry; lo?: THREE.BufferGeometry }>> = {};
  /** Thinner tube meshes (fewer sides) for low detail. */
  setLow(on: boolean) {
    for (const g of ['art', 'ven', 'other'] as const) {
      const m = this.meshes[g]; const e = (this.geos[g] ??= { hi: m.geometry });
      if (on && !e.lo) {
        e.lo = this.tubes(this.groups[g], true);
        (e.lo as unknown as { computeBoundsTree: () => void }).computeBoundsTree();
      }
      m.geometry = on ? e.lo! : e.hi;
    }
  }

  private tubes(list: number[], low = false): THREE.BufferGeometry {
    const segOf = low ? (r: number) => (r < 0.002 ? 3 : r < 0.006 ? 4 : 6) : (r: number) => (r < 0.0008 ? 4 : r < 0.002 ? 6 : r < 0.006 ? 10 : 18);
    let nv = 0, ni = 0;
    for (const i of list) { const s = this.sp[i]; const seg = segOf(s.rm); nv += s.n * seg; ni += (s.n - 1) * seg * 6; }
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), aD = new Float32Array(nv), aV = new Float32Array(nv), aP = new Float32Array(nv), col = new Float32Array(nv * 3);
    const index = new Uint32Array(ni);
    const D = this.data; let vo = 0, io = 0;
    const t = new THREE.Vector3(), nrm = new THREE.Vector3(), b = new THREE.Vector3(), tmp = new THREE.Vector3();
    for (const i of list) {
      const s = this.sp[i]; const seg = segOf(s.rm); const base = vo; const c = KIND_COLOUR[s.k];
      nrm.set(0, 0, 0);
      for (let j = 0; j < s.n; j++) {
        const o = (s.off + j) * 5; const jn = Math.min(s.n - 1, j + 1), jp = Math.max(0, j - 1);
        t.set(D[(s.off + jn) * 5] - D[(s.off + jp) * 5], D[(s.off + jn) * 5 + 1] - D[(s.off + jp) * 5 + 1], D[(s.off + jn) * 5 + 2] - D[(s.off + jp) * 5 + 2]).normalize();
        if (j === 0) { tmp.set(Math.abs(t.y) < 0.9 ? 0 : 1, Math.abs(t.y) < 0.9 ? 1 : 0, 0); nrm.crossVectors(t, tmp).normalize(); }
        else { nrm.addScaledVector(t, -nrm.dot(t)); if (nrm.lengthSq() < 1e-10) nrm.crossVectors(t, tmp.set(0, 1, 0)); nrm.normalize(); }
        b.crossVectors(t, nrm);
        const r = D[o + 3];
        for (let k = 0; k < seg; k++) {
          const a = (k / seg) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
          const dx = nrm.x * ca + b.x * sa, dy = nrm.y * ca + b.y * sa, dz = nrm.z * ca + b.z * sa;
          pos[vo * 3] = D[o] + dx * r; pos[vo * 3 + 1] = D[o + 1] + dy * r; pos[vo * 3 + 2] = D[o + 2] + dz * r;
          nor[vo * 3] = dx; nor[vo * 3 + 1] = dy; nor[vo * 3 + 2] = dz;
          aD[vo] = D[o + 4]; aV[vo] = s.v; aP[vo] = s.k === 'art' || s.k === 'part' ? 1 : 0;
          col[vo * 3] = c.r; col[vo * 3 + 1] = c.g; col[vo * 3 + 2] = c.b; vo++;
        }
      }
      for (let j = 0; j < s.n - 1; j++) for (let k = 0; k < seg; k++) {
        const a = base + j * seg + k, bb = base + j * seg + (k + 1) % seg, c2 = a + seg, d2 = bb + seg;
        index[io++] = a; index[io++] = c2; index[io++] = bb; index[io++] = bb; index[io++] = c2; index[io++] = d2;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('aD', new THREE.BufferAttribute(aD, 1)); g.setAttribute('aV', new THREE.BufferAttribute(aV, 1)); g.setAttribute('aP', new THREE.BufferAttribute(aP, 1));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(new THREE.BufferAttribute(index, 1)); g.computeBoundingSphere();
    return g;
  }

  private shellMaterial(g: string): THREE.ShaderMaterial {
    const solid = g === 'other';
    return new THREE.ShaderMaterial({
      uniforms: this.U as unknown as THREE.ShaderMaterial['uniforms'], transparent: true, depthWrite: solid,
      vertexShader: `attribute float aD, aV, aP; attribute vec3 color; varying vec3 vN, vV, vC, vPos; varying float vD, vSel, vP, vY;
        uniform float uSelV;
        void main(){ vY = position.y; vPos = position; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = -mv.xyz; vC = color;
          vD = aD; vP = aP; vSel = abs(aV - uSelV) < 0.5 ? 1.0 : 0.0; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform float uWave, uFade, uFaceCut, uCapY, uHeadY; varying vec3 vN, vV, vC, vPos; varying float vD, vSel, vP, vY;
        void main(){ if (uFaceCut > 0.5 && vY > uHeadY && vY < uCapY) discard;
          if (uFaceCut > 0.5 && uHeadY > 1.48 && abs(vPos.x) > 0.205 && vY < 0.829 && vY > 0.6) discard;   // inside the hands
          vec3 n = normalize(vN), v = normalize(vV); float ndv = abs(dot(n, v)); float fr = pow(1.0 - ndv, 2.0);
          float lit = 0.5 + 0.5 * max(dot(n, normalize(vec3(-0.3, 0.8, 0.6))), 0.0);
          float spec = pow(max(dot(reflect(-normalize(vec3(-0.3, 0.8, 0.6)), n), v), 0.0), 24.0);
          float w = vD - uWave; float pulse = vP * exp(-w * w / 0.0025) * step(0.0, uWave);
          vec3 col = vC * lit * (1.0 + 0.9 * pulse) + spec * 0.35 + vec3(1.0, 0.55, 0.45) * pulse * 0.35;
          col = mix(col, vec3(0.04, 0.52, 1.0), vSel * 0.6);
          float a = ${solid ? '0.92' : '(0.38 + 0.55 * fr + 0.35 * pulse + 0.3 * vSel)'} * uFade;
          gl_FragColor = vec4(col, a);
          #include <colorspace_fragment>
        }`,
    });
  }

  private particles(N: number): THREE.Points {
    const flowing = this.sp.map((s, i) => ({ s, i })).filter(({ s }) => s.k !== 'air' && s.k !== 'gut' && s.rm > 0.00045);
    const w = flowing.map(({ s }) => s.len * Math.pow(Math.min(Math.max(s.rm * 1000, 0.5), 6), 0.8));
    const W = w.reduce((a, b) => a + b, 0);
    const counts = w.map((x) => Math.round((x / W) * N));
    const total = counts.reduce((a, b) => a + b, 0);
    this.pSp = new Int32Array(total); this.pSeg = new Int32Array(total); this.pS = new Float32Array(total);
    this.pAng = new Float32Array(total); this.pRad = new Float32Array(total); this.pK = new Float32Array(total);
    this.pos = new Float32Array(total * 3); this.size = new Float32Array(total); this.col = new Float32Array(total * 3);
    let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let k = 0;
    flowing.forEach(({ s, i }, fi) => {
      for (let c = 0; c < counts[fi]; c++, k++) {
        this.pSp[k] = i; this.pS[k] = rnd() * s.len; this.pAng[k] = rnd() * Math.PI * 2; this.pRad[k] = Math.sqrt(rnd()) * 0.62; this.pK[k] = 0.75 + 0.5 * rnd();
        const red = s.k === 'art' || s.k === 'pven'; const cc = red ? RBC_RED : RBC_BLUE;
        this.col[k * 3] = cc.r; this.col[k * 3 + 1] = cc.g; this.col[k * 3 + 2] = cc.b;
        this.size[k] = Math.min(Math.max(s.rm * 0.5, 0.0005), 0.0028);
      }
    });
    // shuffle so that any first part of the list is an even sample of every vessel (used for lower detail)
    for (let a = total - 1; a > 0; a--) {
      const b = Math.floor(rnd() * (a + 1));
      for (const arr of [this.pSp, this.pSeg, this.pS, this.pAng, this.pRad, this.pK, this.size] as (Int32Array | Float32Array)[]) { const t = arr[a]; arr[a] = arr[b]; arr[b] = t; }
      for (let c = 0; c < 3; c++) { const t = this.col[a * 3 + c]; this.col[a * 3 + c] = this.col[b * 3 + c]; this.col[b * 3 + c] = t; }
    }
    this.active = total;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(this.col, 3)); g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
    const m = new THREE.ShaderMaterial({
      uniforms: this.U as unknown as THREE.ShaderMaterial['uniforms'],
      vertexShader: `attribute vec3 color; attribute float aSize; uniform float uScale; varying vec3 vC;
        void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vC = color;
          gl_PointSize = clamp(aSize * uScale / max(-mv.z, 0.01), 1.6, 40.0); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform float uFade; varying vec3 vC;
        void main(){ vec2 c = gl_PointCoord * 2.0 - 1.0; float r = dot(c, c); if (r > 1.0 || uFade < 0.5) discard;
          float dip = 1.0 - 0.4 * exp(-r * 5.0); gl_FragColor = vec4(vC * (0.55 + 0.5 * smoothstep(0.1, 1.0, r)) * dip, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    const p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = 4;
    return p;
  }

  /** Number of particles moved and drawn (lower on the Quest or when frames run slow). */
  active = 0;
  setActive(n: number) { this.active = Math.max(0, Math.min(this.pS.length, Math.round(n))); this.points.geometry.setDrawRange(0, this.active); }
  get total() { return this.pS.length; }

  setSelected(v: number) { this.U.uSelV.value = v; }
  setFade(f: number) { this.U.uFade.value = f; }

  update(dt: number, o: BeatOutputs, pixelScale: number) {
    const T = o.T > 0 ? o.T : 0.83; const hrK = 0.83 / T;
    this.tSys = o.tEj;
    this.U.uWave.value = this.tSys * PWV;
    this.U.uScale.value = pixelScale;
    if (!this.points.visible || dt <= 0) return;
    const D = this.data, cum = this.cum;
    const tx = new THREE.Vector3(), ux = new THREE.Vector3(), wx = new THREE.Vector3(), ref = new THREE.Vector3();
    for (let k = 0; k < this.active; k++) {
      const s = this.sp[this.pSp[k]];
      const rmm = s.rm * 1000; let v: number;
      if (s.k === 'art' || s.k === 'part') {
        const dAt = D[(s.off + Math.min(this.pSeg[k], s.n - 1)) * 5 + 4];
        let delta = (this.tSys - dAt / PWV) % T; if (delta < 0) delta += T; if (delta > T / 2) delta -= T;
        v = (0.045 + 0.03 * Math.sqrt(rmm)) * (0.3 + 1.6 * Math.exp(-(delta * delta) / 0.012)) * hrK;
      } else {
        v = -(0.03 + 0.018 * Math.sqrt(rmm)) * hrK;
      }
      let sv = this.pS[k] + v * this.pK[k] * dt;
      if (sv > s.len) { sv = Math.random() * 0.01; this.pSeg[k] = 0; }
      if (sv < 0) { sv = s.len - Math.random() * 0.01; this.pSeg[k] = s.n - 2; }
      this.pS[k] = sv;
      let i = this.pSeg[k];
      while (i < s.n - 2 && cum[s.off + i + 1] < sv) i++;
      while (i > 0 && cum[s.off + i] > sv) i--;
      this.pSeg[k] = i;
      const a = (s.off + i) * 5, b = a + 5; const c0 = cum[s.off + i], c1 = cum[s.off + i + 1];
      const f = c1 > c0 ? Math.min(1, Math.max(0, (sv - c0) / (c1 - c0))) : 0;
      tx.set(D[b] - D[a], D[b + 1] - D[a + 1], D[b + 2] - D[a + 2]).normalize();
      ref.set(Math.abs(tx.z) < 0.9 ? 0 : 1, 0, Math.abs(tx.z) < 0.9 ? 1 : 0);
      ux.crossVectors(tx, ref).normalize(); wx.crossVectors(tx, ux);
      const r = (D[a + 3] * (1 - f) + D[b + 3] * f) * this.pRad[k];
      const ca = Math.cos(this.pAng[k]) * r, sa = Math.sin(this.pAng[k]) * r;
      this.pos[k * 3] = D[a] + (D[b] - D[a]) * f + ux.x * ca + wx.x * sa;
      this.pos[k * 3 + 1] = D[a + 1] + (D[b + 1] - D[a + 1]) * f + ux.y * ca + wx.y * sa;
      this.pos[k * 3 + 2] = D[a + 2] + (D[b + 2] - D[a + 2]) * f + ux.z * ca + wx.z * sa;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
  }

  vesselOf(hit: THREE.Intersection): number {
    const g = (hit.object as THREE.Mesh).geometry; const a = g.getAttribute('aV'); return hit.face ? Math.round(a.getX(hit.face.a)) : -1;
  }
}

/* --------------------------------------------------------------- the body */
export class BodyScene {
  readonly root = new THREE.Group();
  readonly idx: BodyIndex;
  readonly layers: Partial<Record<string, THREE.Mesh>> = {};
  vessels: VesselSystem | null = null;
  private shared = { uFade: { value: 1 }, uSee: { value: 0 }, uCapY: { value: 99 }, uFace: { value: 0 }, uHeadOnly: { value: 0 }, uHeadY: { value: 1.47 }, uAtlas: { value: 0 } };
  private see = false;
  private loading = new Map<string, Promise<void>>();
  private base: string;
  private sel: PickRef | null = null;

  constructor(idx: BodyIndex, base: string) {
    this.idx = idx; this.base = base;
    this.root.position.copy(BODY_POS);
    this.root.name = 'body';
  }

  private geos: Record<string, { hi: THREE.BufferGeometry; lo?: THREE.BufferGeometry | null; loading?: boolean }> = {};
  private low = false;
  /** Draw the simplified layers (Quest, Light setting, or slow frames). Loads each low-detail index once. */
  setDetail(low: boolean) {
    this.low = low;
    this.vessels?.setLow(low);
    for (const [name, m] of Object.entries(this.layers)) if (m) this.applyDetail(name, m);
  }
  private applyDetail(name: string, mesh: THREE.Mesh) {
    const e = this.geos[name]; if (!e) return;
    if (!this.low) { if (mesh.geometry !== e.hi) mesh.geometry = e.hi; return; }
    if (e.lo) { if (mesh.geometry !== e.lo) mesh.geometry = e.lo; return; }
    if (e.loading || e.lo === null) return;
    e.loading = true;
    loadLayerLo(this.base, name, this.idx.layers[name], e.hi).then((g) => {
      e.lo = g; e.loading = false;
      if (g) { g.setAttribute('color', e.hi.getAttribute('color')); this.applyDetail(name, mesh); idleRun(() => (g as unknown as { computeBoundsTree: () => void }).computeBoundsTree()); }
    }).catch(() => { e.lo = null; e.loading = false; });
  }

  /** Load a layer once (muscles are only fetched when first shown). */
  ensureLayer(name: string): Promise<void> {
    if (this.layers[name] || !this.idx.layers[name]) return Promise.resolve();
    let p = this.loading.get(name);
    if (!p) {
      const info = this.idx.layers[name];
      // muscles come with baked ambient occlusion (tools/bake_body_ao.mjs): dark grooves between the muscles
      const ao = name === 'muscles' ? fetchMaybeGz(`${this.base}models/body/muscles.ao.bin`).catch(() => null) : Promise.resolve(null);
      p = Promise.all([loadLayer(this.base, name, info), ao]).then(([g, a]) => {
        if (a && a.byteLength === info.nv) g.setAttribute('aAO', new THREE.BufferAttribute(new Uint8Array(a), 1, true));
        this.addLayer(name, info, g);
      });
      this.loading.set(name, p);
    }
    return p;
  }

  private addLayer(name: string, info: LayerInfo, g: THREE.BufferGeometry) {
    const part = g.getAttribute('aPart');
    if (info.kind === 'skin') {   // one normal for vertices at the same spot (the model's pieces are split there), so pushing out opens no cracks
      const P = g.getAttribute('position'), N = g.getAttribute('normal'), sum = new Map<string, number[]>(), keys: string[] = [];
      for (let v = 0; v < info.nv; v++) { const k = Math.round(P.getX(v) * 2e4) + ',' + Math.round(P.getY(v) * 2e4) + ',' + Math.round(P.getZ(v) * 2e4); keys.push(k);
        const a = sum.get(k); if (a) { a[0] += N.getX(v); a[1] += N.getY(v); a[2] += N.getZ(v); } else sum.set(k, [N.getX(v), N.getY(v), N.getZ(v)]); }
      const sn = new Float32Array(info.nv * 3);
      for (let v = 0; v < info.nv; v++) { const a = sum.get(keys[v])!, l = Math.hypot(a[0], a[1], a[2]) || 1; sn[v * 3] = a[0] / l; sn[v * 3 + 1] = a[1] / l; sn[v * 3 + 2] = a[2] / l; }
      g.setAttribute('aSN', new THREE.BufferAttribute(sn, 3));
    }
    if (info.kind === 'skin') {   // close the thin cracks between the face's pieces along the brows
      stitchPieces(g.getAttribute('position').array as Float32Array, g.getIndex()!.array, (x, y, z) => y > 1.598 && y < 1.632 && z > 0.04, 0.009);
      g.getAttribute('position').needsUpdate = true;
    }
    const col = new Float32Array(info.nv * 3);
    const pc = info.partsInfo.map((p, i) => {
      if (info.kind === 'organ') return organColour(p.n);
      if (info.kind === 'bone') return new THREE.Color(/tooth|teeth/i.test(p.n) ? 0xf4efe4 : /cartilage/i.test(p.n) ? 0xc99a8e : 0xe6dac2).offsetHSL(0, 0, ((i * 37) % 7 - 3) * 0.004);
      if (info.kind === 'brain') return new THREE.Color(0xe0b3a8).offsetHSL(0, 0, ((i * 13) % 5 - 2) * 0.01);
      if (info.kind === 'muscle') return new THREE.Color(/tendon|aponeuros|retinacul|fascia|ligament|linea alba|iliotibial|galea|epicranial/i.test(p.n) ? 0xf2ebe2 : 0xc85c58).offsetHSL(((i * 17) % 5 - 2) * 0.006, ((i * 11) % 3 - 1) * 0.03, ((i * 29) % 7 - 3) * 0.022);
      return new THREE.Color(0xf0c8b4);
    });
    for (let v = 0; v < info.nv; v++) { const c = pc[part.getX(v)] ?? pc[0]; col[v * 3] = c.r; col[v * 3 + 1] = c.g; col[v * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    if (info.kind === 'muscle') {
      // an athlete's build: each muscle pushed out along its surface by how much training thickens it (metres)
      // (most in the middle of each muscle's belly, least at its edges, so the muscles stay separate shapes)
      g.setAttribute('aBulk', new THREE.BufferAttribute(bulkField(g.getAttribute('position').array, part.array, info.partsInfo.map((p) => p.n)), 1));
      // fibre direction = each muscle's long axis (principal axis of its vertices), for the striations
      const P = g.getAttribute('position'), np = info.partsInfo.length, M = new Float64Array(np * 10);
      for (let v = 0; v < info.nv; v++) { const k = part.getX(v) * 10, x = P.getX(v), y = P.getY(v), z = P.getZ(v);
        M[k]++; M[k + 1] += x; M[k + 2] += y; M[k + 3] += z; M[k + 4] += x * x; M[k + 5] += x * y; M[k + 6] += x * z; M[k + 7] += y * y; M[k + 8] += y * z; M[k + 9] += z * z; }
      const axes = new Float32Array(np * 3), mean = new Float32Array(np * 3), elong = new Float32Array(np);
      for (let i = 0; i < np; i++) { const k = i * 10, n = Math.max(1, M[k]), mx = M[k + 1] / n, my = M[k + 2] / n, mz = M[k + 3] / n;
        const c = [M[k + 4] / n - mx * mx, M[k + 5] / n - mx * my, M[k + 6] / n - mx * mz, M[k + 7] / n - my * my, M[k + 8] / n - my * mz, M[k + 9] / n - mz * mz];
        let a = [0.2, 1, 0.1];
        for (let it = 0; it < 12; it++) { const b = [c[0] * a[0] + c[1] * a[1] + c[2] * a[2], c[1] * a[0] + c[3] * a[1] + c[4] * a[2], c[2] * a[0] + c[4] * a[1] + c[5] * a[2]]; const L = Math.hypot(...b) || 1; a = b.map((t) => t / L); }
        const l1 = a[0] * (c[0] * a[0] + c[1] * a[1] + c[2] * a[2]) + a[1] * (c[1] * a[0] + c[3] * a[1] + c[4] * a[2]) + a[2] * (c[2] * a[0] + c[4] * a[1] + c[5] * a[2]);
        elong[i] = Math.sqrt(Math.max(l1, 0) / Math.max(1e-12, (c[0] + c[3] + c[5] - l1) / 2));
        axes.set(a, i * 3); mean.set([mx, my, mz], i * 3); }
      // where along its long axis each vertex sits: the last stretch of a long muscle is its tendon (cream)
      const lo = new Float32Array(np).fill(1e9), hi = new Float32Array(np).fill(-1e9), proj = new Float32Array(info.nv);
      for (let v = 0; v < info.nv; v++) { const i = part.getX(v);
        const t = (P.getX(v) - mean[i * 3]) * axes[i * 3] + (P.getY(v) - mean[i * 3 + 1]) * axes[i * 3 + 1] + (P.getZ(v) - mean[i * 3 + 2]) * axes[i * 3 + 2];
        proj[v] = t; if (t < lo[i]) lo[i] = t; if (t > hi[i]) hi[i] = t; }
      const ends = new Float32Array(info.nv);
      for (let v = 0; v < info.nv; v++) { const i = part.getX(v); if (elong[i] < 2.6 || hi[i] - lo[i] < 0.09) continue;
        const u = (proj[v] - lo[i]) / Math.max(1e-6, hi[i] - lo[i]), e = Math.min(u, 1 - u);
        ends[v] = 1 - Math.min(1, Math.max(0, (e - 0.05) / 0.07)); }
      g.setAttribute('aEnd', new THREE.BufferAttribute(ends, 1));
      // the six-pack: height along the rectus abdominis (1 + 0..1 from the pubis up), 0 elsewhere
      const rect = info.partsInfo.map((p) => /rectus abdominis/i.test(p.n));
      let y0 = 1e9, y1 = -1e9, xm = 0, zs = 0, zn = 0;
      for (let v = 0; v < info.nv; v++) if (rect[part.getX(v)]) { const y = P.getY(v); if (y < y0) y0 = y; if (y > y1) y1 = y; xm = Math.max(xm, Math.abs(P.getX(v))); zs += P.getZ(v); zn++; }
      const zMid = zn ? zs / zn : 0;
      // whatever lies on top of the rectus (its sheath, the oblique aponeurosis) carries the bands too
      const abs = new Float32Array(info.nv);
      for (let v = 0; v < info.nv; v++) { const x = Math.abs(P.getX(v)), y = P.getY(v);
        if (zn && y >= y0 && y <= y1 && x <= xm && P.getZ(v) > zMid - 0.004) abs[v] = 1 + (y - y0) / Math.max(1e-6, y1 - y0); }
      g.setAttribute('aAbs', new THREE.BufferAttribute(abs, 1));
      const yUmb = y0 + 0.42 * (y1 - y0), ribs = info.partsInfo.map((p) => /intercostal muscles|serratus anterior|transversus thoracis/i.test(p.n)),
        wall = info.partsInfo.map((p) => /abdominal oblique|transversus abdominis/i.test(p.n)), front = info.partsInfo.map((p) => /rectus abdominis|pyramidalis|abdominal oblique|transversus abdominis/i.test(p.n));
      const neck = info.partsInfo.map((p) => /platysma|sternohyoid|sternothyroid|omohyoid|thyrohyoid/i.test(p.n));
      const cut = new Float32Array(info.nv);
      for (let v = 0; v < info.nv; v++) { const i = part.getX(v), x = Math.abs(P.getX(v)), y = P.getY(v), z = P.getZ(v);
        if (neck[i]) cut[v] = 1;                                                                        // front of the neck: windpipe and vessels show
        else if (ribs[i] && z > zMid - 0.07) cut[v] = 1;                                               // ribs between the chest and the abs
        else if (wall[i] && y > yUmb && z > zMid - 0.06) cut[v] = 1;                                   // the flank over the lower ribs
        else if (front[i] && y < yUmb + 0.01 && y > y0 + 0.04 && x < xm * 1.15 && z > zMid - 0.05) cut[v] = 1; }   // the lower abdomen, onto the intestines
      g.setAttribute('aCut', new THREE.BufferAttribute(cut, 1));
      const fa = new Float32Array(info.nv * 3); for (let v = 0; v < info.nv; v++) { const i = part.getX(v); fa[v * 3] = axes[i * 3]; fa[v * 3 + 1] = axes[i * 3 + 1]; fa[v * 3 + 2] = axes[i * 3 + 2]; }
      g.setAttribute('aFib', new THREE.BufferAttribute(fa, 3));
    }
    const mat = info.kind === 'skin' ? skinMaterial(this.shared) : anatomyMaterial(info.kind, this.shared);
    const mesh = new THREE.Mesh(g, mat); mesh.name = 'layer-' + name; mesh.userData.layer = name;
    mesh.renderOrder = info.kind === 'skin' ? 10 : 1;
    mesh.raycast = function (r, i) { for (let p: THREE.Object3D | null = this; p; p = p.parent) if (!p.visible) return; acceleratedRaycast.call(this, r, i); };
    this.layers[name] = mesh; this.root.add(mesh);
    if (info.kind === 'skin') {
      for (const side of [-1, 1]) mesh.add(eyeball(side, this.shared));
      mesh.add(lipPatch(this.shared));
    }
    if (this.see || this.shared.uFade.value < 0.999) this.setFade(this.shared.uFade.value);
    this.geos[name] = { hi: g };
    idleRun(() => (g as unknown as { computeBoundsTree: () => void }).computeBoundsTree());
    if (this.low) this.applyDetail(name, mesh);
  }

  setVessels(data: Float32Array, particles: number, skip: Set<string>) {
    this.vessels = new VesselSystem(this.idx, data, { particles, skip });
    for (const m of Object.values(this.vessels.meshes)) {
      m.raycast = function (r, i) { for (let p: THREE.Object3D | null = this; p; p = p.parent) if (!p.visible) return; acceleratedRaycast.call(this, r, i); };
      (m.geometry as unknown as { computeBoundsTree: () => void }).computeBoundsTree();
    }
    this.vessels.points.raycast = () => {};
    this.root.add(this.vessels.group);
  }

  private lastL: Record<LayerKey, boolean> | null = null;
  applyLayers(L: Record<LayerKey, boolean>) {
    this.lastL = L;
    for (const k of ['skin', 'muscles', 'skeleton', 'organs', 'brain'] as const) {
      if (L[k]) void this.ensureLayer(k);
      const m = this.layers[k]; if (m) m.visible = L[k];
    }
    this.shared.uFace.value = L.skin ? 1 : 0;
    this.shared.uHeadOnly.value = L.skin && L.muscles && !this.see ? 1 : 0;   // the muscle figure gets a real face
    this.shared.uHeadY.value = this.shared.uHeadOnly.value > 0.5 ? 1.497 : 1.47;
    this.shared.uAtlas.value = L.muscles && L.organs && !this.see ? 1 : 0;   // atlas cut-away (ribs and intestines show)   // there, the neck keeps its muscles
    this.vessels?.setFaceCut(L.skin, this.see ? this.shared.uCapY.value : 99, this.shared.uHeadY.value);
    if (this.vessels) {
      this.vessels.meshes.art.visible = L.arteries; this.vessels.meshes.ven.visible = L.veins;
      this.vessels.meshes.other.visible = L.organs;
      this.vessels.points.visible = L.flow && (L.arteries || L.veins);
    }
  }

  /** All systems at once: see-through muscles and skin, and the top of the head opened to show the brain. */
  setSeeThrough(on: boolean) {
    this.see = on; this.shared.uSee.value = on ? 1 : 0;
    const b = this.idx.layers.brain; if (b) this.shared.uCapY.value = b.lo[1] + 0.62 * (b.hi[1] - b.lo[1]);
    if (this.lastL) this.applyLayers(this.lastL);   // the face settings depend on both
    this.setFade(this.shared.uFade.value);
  }

  /** 1 = fully shown, 0 = gone (used while the heart lifts out of the chest). */
  setFade(f: number) {
    this.shared.uFade.value = f;
    for (const m of Object.values(this.layers)) {
      if (!m) continue; const mat = m.material as THREE.Material; const L = m.userData.layer;
      const clearMuscle = this.see && L === 'muscles';
      const wantT = L === 'skin' || clearMuscle || f < 0.999;
      if (mat.transparent !== wantT) { mat.transparent = wantT; mat.needsUpdate = true; }
      mat.depthWrite = (L === 'skin' || !clearMuscle) && f > 0.5;   // the skin writes depth: the face is solid
      m.renderOrder = L === 'skin' ? 10 : clearMuscle ? 9 : 1;
    }
    this.vessels?.setFade(f);
    this.root.visible = f > 0.001;
  }

  /** Resolve a raycast hit (on any body mesh) into a named part. */
  resolve(hit: THREE.Intersection): PickRef | null {
    const o = hit.object as THREE.Mesh; const point = hit.point.clone();
    if (o.userData.layer && hit.face) {
      const L = o.userData.layer as string; const id = Math.round(o.geometry.getAttribute('aPart').getX(hit.face.a));
      const p = this.idx.layers[L].partsInfo[id]; if (!p) return null;
      const sys = { skin: 'Skin', skeleton: 'Skeleton', organs: 'Organ', brain: 'Brain', muscles: 'Muscle' }[L] ?? L;
      return { kind: 'layer', layer: L, id, name: p.n, text: p.t, groups: p.g, system: sys, point };
    }
    if (o.userData.vesselGroup && this.vessels) {
      const id = this.vessels.vesselOf(hit); const v = this.vessels.info[id]; if (!v) return null;
      const sys = { art: 'Artery', part: 'Pulmonary artery', ven: 'Vein', pven: 'Pulmonary vein', air: 'Airway', gut: 'Digestive tract' }[v.k];
      return { kind: 'vessel', id, name: v.n, text: v.t, groups: v.g, system: sys, point };
    }
    return null;
  }

  /** Pick order: whatever is hit first, but the see-through skin only when nothing inside it is hit. */
  pickFrom(hits: THREE.Intersection[]): PickRef | null {
    let skin: THREE.Intersection | null = null;
    for (const h of hits) {
      const o = h.object; if (!o.visible) continue;
      if (o.userData.layer === 'skin') { skin ??= h; continue; }
      if (o.userData.layer || o.userData.vesselGroup) return this.resolve(h);
    }
    return skin ? this.resolve(skin) : null;
  }

  select(ref: PickRef | null) {
    this.sel = ref;
    for (const [k, m] of Object.entries(this.layers)) {
      if (!m) continue; const id = ref && ref.kind === 'layer' && ref.layer === k ? ref.id : -1;
      const mat = m.material as THREE.Material & { uniforms?: Record<string, { value: number }> };
      if (mat.uniforms?.uSel) mat.uniforms.uSel.value = id;
      const loc = (mat.userData.local as { uSel: { value: number } } | undefined); if (loc) loc.uSel.value = id;
    }
    this.vessels?.setSelected(ref && ref.kind === 'vessel' ? ref.id : -1);
  }
  get selected() { return this.sel; }

  update(dt: number, o: BeatOutputs, pixelScale: number) { this.vessels?.update(dt, o, pixelScale); }

  /** Centre of the body in world space (for framing). */
  centre(out = new THREE.Vector3()) { return out.copy(BODY_POS).add(new THREE.Vector3(0, 0.92, 0)); }
  heartWorld(out = new THREE.Vector3()) { const c = this.idx.heart.c; return out.set(c[0], c[1], c[2]).add(BODY_POS); }
}
