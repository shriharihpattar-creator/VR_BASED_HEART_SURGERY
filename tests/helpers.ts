// Shared test helpers: the real heart geometry and a careful scripted student.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { buildGeometry, type ProcGeometry } from '../src/procedures/geometry';
import type { ProcedureRun } from '../src/procedures/runtime';

export function loadGeo(): ProcGeometry {
  const D = JSON.parse(readFileSync('public/models/heart_data.json', 'utf8'));
  let raw = readFileSync('public/models/heart_mesh.bin');
  if (raw[0] === 0x1f && raw[1] === 0x8b) raw = gunzipSync(raw);
  const buf = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
  const info = D.mesh.normal; const [pv, pn, pa] = info.parts;
  return buildGeometry(D, { pos: new Float32Array(buf, pv[0], info.nv * 3), nrm: new Int8Array(buf, pn[0], info.nv * 3), attr: new Uint8Array(buf, pa[0], info.nv * 4) });
}
export const geo = loadGeo();
export const dt = 1 / 60;

/** A careful student: right tool, steers to each mark, holds for the right time, picks the right answers. */
export function solve(run: ProcedureRun, maxSteps = 40000, tick?: (r: ProcedureRun) => void) {
  let n = 0;
  while (!run.done && n++ < maxSteps) {
    tick?.(run);
    const s = run.step!;
    if (s.tool && run.tool !== s.tool) run.pickTool(s.tool);
    if (s.kind === 'target') { run.clickTarget(s.target); continue; }
    if (s.kind === 'choice') { run.choose(s.options.find((o) => o.ok)!.id); continue; }
    if (s.kind === 'points') { const next = s.pts.find((p) => !run.d.open.marks[p]); if (next) run.clickTarget(next); continue; }
    if (s.kind === 'rotate') { const a = run.d.clip.angle; if (Math.abs(a) > s.tol * 0.5) run.rotate(-Math.sign(a) * Math.min(4, Math.abs(a))); else run.press(); continue; }
    if (s.kind === 'reach') { run.move(1, dt); run.update(dt); continue; }
    const ti = run.ctx(s) ? run.tipInfo() : null;
    if (ti && ti.offMm != null && Math.abs(ti.offMm) > 0.8) { run.move(-Math.sign(ti.offMm), dt, Math.abs(ti.offMm) < 4); run.update(dt); continue; }
    if (s.kind === 'place') { run.update(dt); continue; }
    if (s.kind === 'press') { run.press(); continue; }
    if (s.kind !== 'hold') continue;
    if (!run.holding) run.holdStart();
    for (let k = 0; k < Math.ceil((s.seconds + 0.05) / dt) && run.step === s; k++) run.update(dt);
    if (run.step === s) run.holdEnd();
  }
  tick?.(run);
}
