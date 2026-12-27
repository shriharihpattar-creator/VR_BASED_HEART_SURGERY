// Glow and colour grading for the theatre on a computer screen: the scene is drawn in high dynamic range, only what is
// brighter than white (lamps, the ceiling field, the monitors' traces) spreads a soft glow, then tone mapping and a light
// grade: a little contrast, cool shadows, warm highlights, a soft vignette. Off in a headset (a WebXR session draws
// straight to the headset), on the Quest, in the Light picture quality and by itself when frames come slowly.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { useApp } from '../../app/store';
import { useCurtain } from '../../ui/curtain';

const QUEST = typeof navigator !== 'undefined' && /OculusBrowser|Quest/i.test(navigator.userAgent);
/** `?fx=on` keeps the effects whatever the speed (screenshots); `?fx=off` leaves them out. */
const WISH = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('fx');
const SLOW_MS = 40;
/** Screens are drawn brighter than white while the glow is on, so their traces glow and tone mapping does not dim them. */
const SCREEN_GAIN = 2.4;

const GRADE = {
  uniforms: { tDiffuse: { value: null }, uAspect: { value: 1.6 } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uAspect; varying vec2 vUv;
    void main() {
      vec4 t = texture2D(tDiffuse, vUv); vec3 c = t.rgb;
      c = mix(c, c * c * (3.0 - 2.0 * c), 0.22);                                    // contrast: a soft S-curve
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, 1.08);                                                    // saturation
      c += vec3(-0.012, 0.002, 0.014) * (1.0 - smoothstep(0.0, 0.5, l));            // cool shadows
      c *= mix(vec3(1.0), vec3(1.015, 1.004, 0.982), smoothstep(0.45, 1.0, l));     // warm highlights
      vec2 q = (vUv - 0.5) * vec2(min(uAspect, 1.8) / 1.6, 1.0);
      c *= 1.0 - 0.16 * smoothstep(0.35, 0.85, length(q));                          // vignette
      c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;   // no banding on plain walls
      gl_FragColor = vec4(c, t.a);
    }`,
};

function Effects({ onSlow }: { onSlow: () => void }) {
  const { gl, scene, camera, size, viewport } = useThree();
  const fx = useMemo(() => {
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4, stencilBuffer: !!gl.getContextAttributes()?.stencil });
    const comp = new EffectComposer(gl, rt), render = new RenderPass(scene, camera), bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.3, 0.5, 1.95), grade = new ShaderPass(GRADE);
    // by the brightest channel, not the luminance: a red or green trace glows like a white one, while cloth and gloves
    // under the lamp (below the threshold) do not
    const hp = bloom.materialHighPassFilter; hp.fragmentShader = hp.fragmentShader.replace(/float v = [^;]+;/, 'float v = max( texel.r, max( texel.g, texel.b ) );'); hp.needsUpdate = true;
    for (const p of [render, bloom, new OutputPass(), grade]) comp.addPass(p);
    return { comp, render, bloom, grade };
  }, [gl, scene, camera]);
  useEffect(() => { fx.comp.setPixelRatio(viewport.dpr); fx.comp.setSize(size.width, size.height); fx.bloom.setSize(size.width / 2, size.height / 2); (fx.grade.uniforms.uAspect as { value: number }).value = size.width / size.height; }, [fx, size, viewport.dpr]);
  const gain = (v: number) => scene.traverse((o) => { if (o.userData.screen) ((o as THREE.Mesh).material as THREE.MeshBasicMaterial).color.setScalar(v); });
  // oxlint-disable-next-line react/exhaustive-effect-dependencies, react-hooks/exhaustive-deps -- gain only walks the scene
  useEffect(() => () => { gain(1); fx.comp.dispose(); fx.bloom.dispose(); fx.grade.dispose(); }, [fx]);
  const n = useRef(0), slow = useRef(0);
  useFrame((_, dt) => {
    if (gl.xr.isPresenting) { gl.render(scene, camera); return; }
    if (n.current++ % 120 === 0) gain(SCREEN_GAIN);
    fx.comp.render(dt);
    // about three seconds of slow frames in view (not behind the loading curtain, where shaders compile): the plain picture from now on
    if (WISH !== 'on' && n.current > 6 && !useCurtain.getState().up && document.visibilityState === 'visible') { slow.current = dt * 1000 > SLOW_MS ? slow.current + Math.min(dt, 1) : Math.max(0, slow.current - 2 * dt); if (slow.current > 3) onSlow(); }
  }, 1);
  return null;
}

let gaveUp = false;   // stays off for this visit once the computer proved too slow
export function PostFX() {
  const xr = useApp((s) => s.xr), light = useApp((s) => s.quality === 'quest'), inside = useApp((s) => !!s.inside);
  const [slow, setSlow] = useState(gaveUp);
  if (xr || QUEST || WISH === 'off' || (WISH !== 'on' && (light || slow)) || inside) return null;
  return <Effects onSlow={() => { gaveUp = true; setSlow(true); }} />;
}
