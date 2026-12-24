// Two live imaging views for the procedures, drawn into small canvases (shown in the page and on a VR panel):
// an X-ray (fluoroscopy-style) silhouette seen from the front, and an ICE ultrasound slice from the probe
// in the right atrium with a colour jet for leaks. Rendered a few times a second from the 3D scene.
import * as THREE from 'three';
import { OPEN_SURGERY } from './defs';
import type { HeartSim } from '../heart/HeartSim';
import { LAYER_DEV, LAYER_JET, LAYER_TISSUE, type ProcScene } from './ProcScene';
import { add, mul, nrm, sub, type V3 } from './geometry';
import type { ProcedureRun } from './runtime';
import { world } from '../app/world';

const S = 224;
function canvas() { const c = document.createElement('canvas'); c.width = S; c.height = S; return c; }
/** The two image canvases, read by the page cards and the VR panel. */
export const imaging = { fluoro: canvas(), ice: canvas(), iceOn: false, frames: 0,
  /** Read the image back without stalling the frame (WebGL2 pixel buffer + fence). false = the old synchronous read. */
  async: true,
  /** Main-thread time spent in update() (ms, summed) and the number of images, for docs/PERF.md measurements. */
  cpuMs: 0, renders: 0 };

export class Imager {
  private rt = new THREE.WebGLRenderTarget(S, S, { depthBuffer: true });
  private buf = new Uint8Array(S * S * 4);
  private img = new ImageData(S, S);
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.0005, 20);
  private tissueX = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.075, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
  private deviceX = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.82, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
  // cut tissue: looking through the cut plane, the inside of the muscle shows back faces (bright), blood shows the far wall's front faces (dark)
  private tissueU = new THREE.ShaderMaterial({ side: THREE.DoubleSide, clipping: true,
    vertexShader: `#include <clipping_planes_pars_vertex>
      void main(){ vec4 mvPosition = modelViewMatrix*vec4(position,1.); gl_Position = projectionMatrix*mvPosition;
        #include <clipping_planes_vertex>
      }`,
    fragmentShader: `#include <clipping_planes_pars_fragment>
      void main(){
        #include <clipping_planes_fragment>
        gl_FragColor = gl_FrontFacing ? vec4(0.02,0.02,0.02,1.) : vec4(0.78,0.78,0.76,1.); }` });
  private deviceU = new THREE.MeshBasicMaterial({ color: 0xd8d8d8, transparent: true, opacity: 0.9, depthTest: false, side: THREE.DoubleSide });
  private noise: HTMLCanvasElement;
  private acc = 0; private turn = 0; private pending = false;

  constructor() {
    this.noise = document.createElement('canvas'); this.noise.width = S; this.noise.height = S;
    const g = this.noise.getContext('2d')!; const d = g.createImageData(S, S);
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < d.data.length; i += 4) { const v = rnd() * 255; d.data[i] = v; d.data[i + 1] = v; d.data[i + 2] = v; d.data[i + 3] = 255; }
    g.putImageData(d, 0, 0);
  }

  /** Call every frame; renders one of the two views at about 8 images per second each. */
  update(gl: THREE.WebGLRenderer, scene: THREE.Scene, sim: HeartSim, ps: ProcScene, run: ProcedureRun | null, dt: number) {
    if (!run || OPEN_SURGERY.has(run.id)) return;
    this.acc += dt; const every = world.detail === 'low' ? 1 / 6 : gl.xr.isPresenting ? 1 / 10 : 1 / 16;
    if (this.acc < every || this.pending) return; this.acc = 0;
    const t0 = performance.now();
    const ice = ps.iceView(run); imaging.iceOn = !!ice;
    this.turn = ice ? 1 - this.turn : 0;
    const save = { xr: gl.xr.enabled, rt: gl.getRenderTarget(), bg: scene.background, ov: scene.overrideMaterial, planes: gl.clippingPlanes, clear: gl.getClearColor(new THREE.Color()), alpha: gl.getClearAlpha(), auto: gl.autoClear };
    gl.xr.enabled = false; scene.background = null; gl.autoClear = false;
    sim.heart.updateMatrixWorld(true);
    try {
      gl.setRenderTarget(this.rt);
      if (this.turn === 0) this.fluoro(gl, scene, sim, run); else this.ultrasound(gl, scene, sim, ice!);
      if (imaging.async) {
        // the GPU copies into a pixel buffer; the image is finished when it is ready (no pipeline stall).
        // No new image is rendered until then, so the target is never overwritten mid-read.
        const turn = this.turn; this.pending = true;
        gl.readRenderTargetPixelsAsync(this.rt, 0, 0, S, S, this.buf)
          .then(() => { const t = performance.now(); this.finish(turn); imaging.cpuMs += performance.now() - t; })
          .catch(() => { imaging.async = false; })
          .finally(() => { this.pending = false; });
      } else gl.readRenderTargetPixels(this.rt, 0, 0, S, S, this.buf);
    } finally {
      scene.overrideMaterial = save.ov; scene.background = save.bg; gl.clippingPlanes = save.planes;
      gl.setRenderTarget(save.rt); gl.setClearColor(save.clear, save.alpha); gl.autoClear = save.auto; gl.xr.enabled = save.xr;
    }
    if (!this.pending) this.finish(this.turn);
    imaging.cpuMs += performance.now() - t0; imaging.renders++;
  }

  /** Copy the read pixels (flipped) into the 2D canvas and finish the look there. */
  private finish(turn: number) {
    const d = this.img.data;
    for (let y = 0; y < S; y++) d.set(this.buf.subarray((S - 1 - y) * S * 4, (S - y) * S * 4), y * S * 4);
    if (turn === 0) this.finishFluoro(); else this.finishIce();
    imaging.frames++;
  }

  private worldOf(sim: HeartSim, p: V3) { return new THREE.Vector3(...p).applyMatrix4(sim.heart.matrixWorld); }
  private dirOf(sim: HeartSim, v: V3) { return new THREE.Vector3(...v).transformDirection(sim.heart.matrixWorld); }
  private scale(sim: HeartSim) { return new THREE.Vector3().setFromMatrixScale(sim.heart.matrixWorld).x; }

  private fluoro(gl: THREE.WebGLRenderer, scene: THREE.Scene, sim: HeartSim, run: ProcedureRun) {
    const s = this.scale(sim), C = sim.C0;
    const c: V3 = [C.x + 0.02, C.y + 0.12, C.z];
    const cam = this.cam; const half = 0.95 * s;
    cam.left = -half; cam.right = half; cam.top = half; cam.bottom = -half; cam.near = 0.001; cam.far = 6 * s + 2;
    cam.position.copy(this.worldOf(sim, add(c, [0, 0, 3])));        // from the front (anterior-posterior view)
    cam.up.copy(this.dirOf(sim, [0, 1, 0])); cam.lookAt(this.worldOf(sim, c)); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    gl.setClearColor(0xd6d6d2, 1); gl.clear(true, true, true);
    cam.layers.set(LAYER_TISSUE); scene.overrideMaterial = this.tissueX; gl.render(scene, cam);
    cam.layers.set(LAYER_DEV); scene.overrideMaterial = this.deviceX; gl.render(scene, cam);
    void run;
  }

  private ultrasound(gl: THREE.WebGLRenderer, scene: THREE.Scene, sim: HeartSim, v: { tip: V3; focus: V3 }) {
    const s = this.scale(sim), mm = sim.D.unit_mm ?? 0.008;
    const dir = nrm(sub(v.focus, v.tip)), ax = sim.D.axis.d as V3;
    let n = nrm([dir[1] * ax[2] - dir[2] * ax[1], dir[2] * ax[0] - dir[0] * ax[2], dir[0] * ax[1] - dir[1] * ax[0]]);
    if (!isFinite(n[0])) n = [0, 0, 1];
    const mid = add(v.tip, mul(dir, 30 * mm));
    const cam = this.cam; const half = 32 * mm * s;
    cam.left = -half; cam.right = half; cam.top = half; cam.bottom = -half; cam.near = 0.0005; cam.far = 4 * s + 1;
    cam.position.copy(this.worldOf(sim, add(mid, n)));
    cam.up.copy(this.dirOf(sim, mul(dir, -1))); cam.lookAt(this.worldOf(sim, mid)); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    // cut away everything on the camera side of the imaging plane
    const k = n[0] * v.tip[0] + n[1] * v.tip[1] + n[2] * v.tip[2];
    const M = sim.heart.matrixWorld; const NM = new THREE.Matrix3().getNormalMatrix(M);
    const p2 = new THREE.Plane(new THREE.Vector3(...n).negate(), k).applyMatrix4(M, NM);
    gl.setClearColor(0x000000, 1); gl.clear(true, true, true);
    gl.clippingPlanes = [p2];
    cam.layers.set(LAYER_TISSUE); scene.overrideMaterial = this.tissueU; gl.render(scene, cam);
    gl.clippingPlanes = [];
    cam.layers.set(LAYER_DEV); scene.overrideMaterial = this.deviceU; gl.render(scene, cam);
    scene.overrideMaterial = null; cam.layers.set(LAYER_JET); gl.render(scene, cam);
  }

  private finishFluoro() {
    const g = imaging.fluoro.getContext('2d')!;
    g.putImageData(this.img, 0, 0);
    g.globalAlpha = 0.09; g.globalCompositeOperation = 'overlay'; g.drawImage(this.noise, (Math.random() * 40) | 0, (Math.random() * 40) | 0, S, S, 0, 0, S, S);
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    const v = g.createRadialGradient(S / 2, S / 2, S * 0.3, S / 2, S / 2, S * 0.52);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(0.85, 'rgba(0,0,0,0.35)'); v.addColorStop(1, 'rgba(0,0,0,1)');
    g.fillStyle = v; g.fillRect(0, 0, S, S);
    g.fillStyle = 'rgba(255,255,255,0.85)'; g.font = '600 11px Inter, system-ui, sans-serif'; g.fillText('X-RAY  AP', 8, 16);
  }

  private finishIce() {
    const g = imaging.ice.getContext('2d')!;
    g.putImageData(this.img, 0, 0);
    // speckle on tissue only
    g.globalCompositeOperation = 'multiply'; g.globalAlpha = 0.55;
    g.drawImage(this.noise, (Math.random() * 60) | 0, (Math.random() * 60) | 0, S - 60, S - 60, 0, 0, S, S);
    g.globalAlpha = 1; g.globalCompositeOperation = 'destination-in';
    // keep only the 90° fan from the probe (apex at the top)
    g.beginPath(); g.moveTo(S / 2, 4); g.arc(S / 2, 4, S * 0.94, Math.PI / 4, Math.PI * 3 / 4); g.closePath(); g.fill();
    g.globalCompositeOperation = 'destination-over'; g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
    g.globalCompositeOperation = 'source-over';
    g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 1;
    for (let i = 1; i <= 5; i++) { const r = (S * 0.94 * i) / 6; g.beginPath(); g.moveTo(S / 2 + r * Math.cos(Math.PI / 4) + 2, 4 + r * Math.sin(Math.PI / 4)); g.lineTo(S / 2 + r * Math.cos(Math.PI / 4) + 7, 4 + r * Math.sin(Math.PI / 4)); g.stroke(); }
    g.fillStyle = 'rgba(255,255,255,0.85)'; g.font = '600 11px Inter, system-ui, sans-serif'; g.fillText('ICE', 8, 16);
    g.fillStyle = '#34c759'; g.fillText('●', S - 18, 16);
  }

  dispose() { this.rt.dispose(); }
}
