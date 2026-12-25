/// <reference lib="webworker" />
// The physiology worker: the single source of truth for the patient's simulated physiology.
// Samples are produced at a fixed 250 Hz time step, decoupled from the frame rate, and sent every 100 ms as
// transferable typed arrays. Numerics go out at 1 Hz. Pause, resume and a time scale (for replay) are supported.
import { FS, PhysioCore } from './model';
import { isToWorker, type FromWorker } from './protocol';

let core: PhysioCore | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
let paused = false, scale = 1;
let wall0 = 0, produced0 = 0, lastNumericsAt = -1;
const MAX_PER_TICK = FS; // after the tab was asleep, catch up at most one second per tick

const post = (m: FromWorker, transfer: Transferable[] = []) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m, transfer);

function tick() {
  if (!core || paused) return;
  const due = Math.floor(((performance.now() - wall0) / 1000) * FS * scale) + produced0 - core.n;
  if (due <= 0) return;
  const b = core.generate(Math.min(due, MAX_PER_TICK));
  if (due > MAX_PER_TICK) { wall0 = performance.now(); produced0 = core.n; } // skip the gap instead of bursting
  post({ type: 'batch', ...b }, [b.ecg.buffer, b.abp.buffer, b.pleth.buffer, b.co2.buffer, b.cv.buffer, b.ca.buffer]);
  const sec = Math.floor(core.t);
  if (sec !== lastNumericsAt) { lastNumericsAt = sec; post({ type: 'numerics', v: core.numerics() }); }
}

self.onmessage = (ev: MessageEvent) => {
  const m = ev.data;
  if (!isToWorker(m)) return; // unknown messages are ignored
  switch (m.type) {
    case 'start':
      core = new PhysioCore({ seed: m.seed >>> 0, hr: m.hr, cond: m.cond });
      scale = m.timeScale ?? 1; paused = false; wall0 = performance.now(); produced0 = 0; lastNumericsAt = -1;
      if (timer) clearInterval(timer);
      timer = setInterval(tick, 100);
      post({ type: 'ready' });
      break;
    case 'pause': paused = true; break;
    case 'resume': if (core) { paused = false; wall0 = performance.now(); produced0 = core.n; } break;
    case 'setHr': core?.setHeartRate(m.hr); break;
    case 'setCond': core?.setCondition(m.cond); break;
    case 'stop': if (timer) clearInterval(timer); timer = null; core = null; break;
  }
};
