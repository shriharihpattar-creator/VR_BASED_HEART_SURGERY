// "Do it for me": carries out the current step of the operation with the app's own actions (take the instrument, touch
// the marked places, push the catheter, hold, press, answer), slowly enough to follow, so a learner can watch a step and
// then do the next one. It uses exactly the inputs a person has, so the run, its log and the replay stay valid; the step
// counts as a hint (it costs points in Practice) and it is not available in Exam.
import { create } from 'zustand';
import { useApp } from '../../app/store';
import { session } from '../../procedures/session';

interface DemoState { on: boolean; all: boolean; aim: string | null }
/** `aim`: the marked place the instrument is moving to (the scene moves the instrument there). */
export const useDemo = create<DemoState>(() => ({ on: false, all: false, aim: null }));

let token = 0;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export const demoAllowed = () => { const cs = useApp.getState().cs; return !!cs && cs.stage === 'proc' && cs.tm !== 'exam' && !!session.run && !session.run.done; };

export function stopDemo() {
  token++; session.input.dir = 0; session.input.turn = 0; session.input.slow = false;
  if (session.run?.holding) useApp.getState().holdAction(false);
  useDemo.setState({ on: false, all: false, aim: null });
}

/** Wait until `ok`, or give up after `ms`; false when stopped, given up or the run is gone. */
async function until(my: number, ok: () => boolean, ms = 20000): Promise<boolean> {
  const t0 = performance.now();
  while (performance.now() - t0 < ms) { if (my !== token || !session.run) return false; if (ok()) return true; await sleep(40); }
  return false;
}

/** Push or pull the device until its tip is on the step's mark (or the step has moved on). */
async function drive(my: number, i0: number): Promise<boolean> {
  const run = session.run!;
  const ok = await until(my, () => {
    if (run.i !== i0 || run.done) return true;
    const s = run.step, info = run.tipInfo(), tol = s?.kind === 'place' ? s.tol : 2;
    if (!info || info.offMm == null) return false;
    if (s?.kind !== 'reach' && Math.abs(info.offMm) < tol * 0.4) { session.input.dir = 0; return true; }
    session.input.dir = s?.kind === 'reach' || info.offMm < 0 ? 1 : -1; session.input.slow = s?.kind !== 'reach' && Math.abs(info.offMm) < 9;
    return false;
  }, 120000);
  session.input.dir = 0; session.input.slow = false;
  return ok;
}

async function one(my: number): Promise<boolean> {
  const app = useApp.getState, run = session.run; if (!run || run.done) return false;
  const s = run.step, i0 = run.i, n0 = run.steps.length; if (!s) return false;
  const moved = () => run.i !== i0 || run.done || run.steps.length !== n0;
  if (s.tool && run.tool !== s.tool) { app().pickTool(s.tool); await sleep(1100); if (my !== token) return false; }
  if (s.kind === 'target') {
    useDemo.setState({ aim: s.target }); await sleep(1300); if (my !== token) return false;
    app().clickTarget(s.target);
  } else if (s.kind === 'points') {
    for (const p of s.pts) {
      if (run.d.open.marks[p] || moved()) continue;
      useDemo.setState({ aim: p }); await sleep(950); if (my !== token) return false;
      app().clickTarget(p); await sleep(300);
    }
  } else if (s.kind === 'reach' || s.kind === 'place') { if (!(await drive(my, i0))) return false; }
  else if (s.kind === 'hold') {
    if (run.ctx(s) && !(await drive(my, i0))) return false;
    await sleep(500); if (my !== token) return false;
    app().holdAction(true);
    await until(my, () => moved() || (run.gauge()?.value ?? 0) >= 1.02, 120000);
    if (!moved()) app().holdAction(false);
  } else if (s.kind === 'rotate') {
    await until(my, () => { const a = run.d.clip.angle; if (Math.abs(a) <= s.tol * 0.4) return true; session.input.turn = a > 0 ? -1 : 1; return false; }, 60000);
    session.input.turn = 0; await sleep(400); if (my !== token) return false; app().pressAction();
  } else if (s.kind === 'press') {
    if (run.ctx(s) && !(await drive(my, i0))) return false;
    await sleep(1200); if (my !== token) return false; app().pressAction();
  } else if (s.kind === 'choice') { await sleep(2200); if (my !== token) return false; const o = s.options.find((x) => x.ok); if (o) app().chooseOption(o.id); }
  await sleep(500); useDemo.setState({ aim: null });
  return until(my, moved, 6000);
}

/** Show the current step (or, with `all`, every remaining step). */
export async function runDemo(all = false) {
  if (!demoAllowed()) return;
  stopDemo(); const my = ++token; useDemo.setState({ on: true, all, aim: null });
  try {
    for (let go = true; go;) {
      useApp.getState().hint();                      // shown steps count as hints
      go = (await one(my)) && all;
      if (go) { await sleep(1400); go = my === token && demoAllowed(); }
    }
  } finally { if (my === token) stopDemo(); }
}
