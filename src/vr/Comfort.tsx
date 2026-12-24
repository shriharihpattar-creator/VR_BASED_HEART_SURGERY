// Comfort and performance in the render loop: the vignette (a head-locked ring in VR, a CSS ring on screen),
// the frame-time log, and the optional performance overlay. Nothing here allocates per frame, and the VR ring
// is hidden (no draw call) whenever the vignette is not showing.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useApp } from '../app/store';
import { world } from '../app/world';
import { comfortPulse, easeVignette, useComfort, vignetteTarget } from './comfort';
import { frameStats } from './frameStats';

/** Shared with the DOM overlay without React re-renders. */
export const comfortLive = { level: 0, calls: 0, tris: 0 };
if (typeof window !== 'undefined') (window as unknown as { __comfort?: unknown }).__comfort = comfortLive;

const VERT = `varying vec3 vP; void main() { vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
// opaque outside, clear in the middle: the clear radius shrinks as the level rises
const FRAG = `uniform float uLevel; varying vec3 vP;
void main() { float a = acos(clamp(-vP.z, -1.0, 1.0)); float inner = mix(1.2, 0.35, uLevel); float edge = smoothstep(inner, inner + 0.35, a);
  gl_FragColor = vec4(0.0, 0.0, 0.0, edge * min(1.0, uLevel * 1.4)); }`;

export function ComfortRig() {
  const { camera, gl } = useThree();
  const mesh = useMemo(() => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.25, 32, 16), new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, uniforms: { uLevel: { value: 0 } }, side: THREE.BackSide, transparent: true, depthTest: false, depthWrite: false,
    }));
    m.renderOrder = 9999; m.frustumCulled = false; m.raycast = () => {}; m.visible = false; return m;
  }, []);
  // chamber entry and exit are guided moves too
  useEffect(() => useApp.subscribe((s, p) => { if (s.inside !== p.inside) comfortPulse(performance.now() / 1000); }), []);
  useEffect(() => () => { mesh.geometry.dispose(); (mesh.material as THREE.Material).dispose(); }, [mesh]);
  const last = useRef(0);
  useFrame((_, dt) => {
    // frame time from the render loop (XR frame loop in the headset)
    const now = performance.now();
    if (last.current) frameStats.push(now - last.current);
    last.current = now;
    const xs = gl.xr.isPresenting ? gl.xr.getSession() as (XRSession & { frameRate?: number }) | null : null;
    frameStats.xrFrameRate = xs && typeof xs.frameRate === 'number' ? xs.frameRate : null;
    comfortLive.calls = gl.info.render.calls; comfortLive.tris = gl.info.render.triangles;
    // vignette: during guided moves only (camera tweens, body-heart transitions, chamber entry), never for head motion
    const mode = useComfort.getState().vignette;
    const level = easeVignette(comfortLive.level, vignetteTarget(mode, world.directing, now / 1000), Math.min(dt, 0.5));
    comfortLive.level = level < 0.004 ? 0 : level;
    const vr = gl.xr.isPresenting;
    mesh.visible = vr && comfortLive.level > 0;
    if (mesh.visible) {
      (mesh.material as THREE.ShaderMaterial).uniforms.uLevel.value = comfortLive.level;
      camera.getWorldPosition(mesh.position); camera.getWorldQuaternion(mesh.quaternion);
    }
  });
  return <primitive object={mesh} />;
}

/** On-screen vignette and performance overlay (outside the canvas). Updated from the frame loop's numbers. */
export function ComfortDOM() {
  const vig = useRef<HTMLDivElement>(null); const perf = useRef<HTMLPreElement>(null);
  const showPerf = useComfort((s) => s.perfOverlay);
  useEffect(() => {
    let raf = 0, shown = -1, t = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      // on screen the ring is lighter and only inside the simulator (the landing page keeps its look)
      const l = useApp.getState().screen === 'sim' ? Math.round(comfortLive.level * 0.6 * 50) / 50 : 0;
      if (vig.current && l !== shown) { shown = l; vig.current.style.opacity = String(l); vig.current.dataset.level = String(l); }
      if (perf.current && now - t > 250) {
        t = now; const s = frameStats.summary();
        perf.current.textContent = s
          ? `${s.fps} fps · p50 ${s.p50} ms · p95 ${s.p95} ms\nXR rate ${s.targetHz ?? 'unknown'}${s.slowShare != null ? ` · slow ${Math.round(s.slowShare * 100)}%` : ''}\n${comfortLive.calls} calls · ${Math.round(comfortLive.tris / 1000)}k tris · vignette ${l}`
          : 'measuring…';
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [showPerf]);
  return (
    <>
      <div ref={vig} aria-hidden data-testid="comfort-vignette" className="pointer-events-none fixed inset-0 z-[30]" style={{ opacity: 0, background: 'radial-gradient(ellipse at center, transparent 45%, rgba(0,0,0,.85) 100%)' }} />
      {showPerf && <pre ref={perf} data-testid="perf-overlay" className="pointer-events-none fixed bottom-3 left-3 z-[60] rounded-md bg-black/75 px-2 py-1 font-mono text-[11px] leading-tight text-white">measuring…</pre>}
    </>
  );
}
