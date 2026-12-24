// Every treatment can be completed end to end on the real heart geometry, and each tool-caused
// complication appears when the tool is misused and can be recovered from.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { buildGeometry, type ProcGeometry } from '../src/procedures/geometry';
import { PROCEDURES } from '../src/procedures/defs';
import { ProcedureRun, type Effect } from '../src/procedures/runtime';
import { SURPRISES, SURPRISE_FOR } from '../src/procedures/surprises';
import { CASES, TREATMENTS, type TreatmentId } from '../src/engine/conditions';

function loadGeo(): ProcGeometry {
  const D = JSON.parse(readFileSync('public/models/heart_data.json', 'utf8'));
  let raw = readFileSync('public/models/heart_mesh.bin');
  if (raw[0] === 0x1f && raw[1] === 0x8b) raw = gunzipSync(raw);
  const buf = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
  const info = D.mesh.normal; const [pv, pn, pa] = info.parts;
  return buildGeometry(D, { pos: new Float32Array(buf, pv[0], info.nv * 3), nrm: new Int8Array(buf, pn[0], info.nv * 3), attr: new Uint8Array(buf, pa[0], info.nv * 4) });
}
const geo = loadGeo();
const dt = 1 / 60;

/** A careful student: right tool, steers to each mark, holds for the right time, picks the right answers. */
function solve(run: ProcedureRun, maxSteps = 40000) {
  let n = 0;
  while (!run.done && n++ < maxSteps) {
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
}
const newRun = (id: TreatmentId, fx: Effect[] = [], fluid = 0) => new ProcedureRun(id, geo, (e) => fx.push(e), { fluid });

describe('procedure geometry', () => {
  it('builds every route with its marks in order', () => {
    for (const [k, r] of Object.entries(geo.routes)) {
      expect(r.length, k).toBeGreaterThan(10 * geo.mm);
      for (const [m, v] of Object.entries(r.marks)) { expect(v, `${k}.${m}`).toBeGreaterThanOrEqual(0); expect(v, `${k}.${m}`).toBeLessThanOrEqual(r.length + 1e-6); }
    }
    const c = geo.routes.coronary.marks; expect(c.ostium).toBeLessThan(c.plaque); expect(c.plaque).toBeLessThan(c.beyond);
    const v = geo.routes.vsd.marks; expect(v.rvFace).toBeLessThan(v.hole); expect(v.hole).toBeLessThan(v.lvFace);
    const m = geo.routes.clip.marks; expect(m.fossa).toBeLessThan(m.aboveMv); expect(m.aboveMv).toBeLessThan(m.leaflets);
    const d = geo.routes.drain; expect(d.marks.fluid).toBeLessThan(d.wall!);
  });
});

describe('every treatment', () => {
  for (const [id] of TREATMENTS) {
    it(`${PROCEDURES[id].name} can be completed end to end without errors`, () => {
      const fx: Effect[] = [];
      const run = newRun(id, fx, id === 'drain' ? 1 : 0);
      solve(run);
      expect(run.done).toBe(true); expect(run.solved).toBe(true);
      expect(run.wrong).toBe(0); expect(run.complications).toBe(0);
      // the Watchman plug protects against stroke but does not change the rhythm
      if (id === 'watchman') expect(run.d.left.watchman).toBeTruthy(); else expect(fx.some((e) => e.type === 'treated')).toBe(true);
      expect(run.log.filter((l) => l.kind === 'ok').length).toBe(run.steps.length);
      expect(run.steps.length).toBeGreaterThanOrEqual(PROCEDURES[id].steps.length);
    });
  }
  it('each case names a treatment that exists', () => { for (const c of Object.values(CASES)) expect(PROCEDURES[c.treat]).toBeTruthy(); });
});

describe('feedback and complications', () => {
  it('rejects the wrong tool and the wrong target with a reason', () => {
    const fx: Effect[] = []; const run = newRun('stent', fx);
    run.pickTool('scissors'); expect(run.wrong).toBe(1);
    run.pickTool('sheath'); run.clickTarget('accessVein'); expect(run.wrong).toBe(2); expect(run.i).toBe(0);
    run.clickTarget('accessArtery'); expect(run.i).toBe(1);
    expect(fx.filter((e) => e.type === 'say').length).toBeGreaterThan(1);
  });
  it('pushing a catheter too hard punctures the wall: tamponade, then drain it and finish', () => {
    const fx: Effect[] = []; const run = newRun('pacemaker', fx);
    run.pickTool('sheath'); run.clickTarget('accessVein'); run.pickTool('leadless');
    for (let k = 0; k < 600 && run.complications === 0; k++) { run.move(1, dt); run.update(dt); }
    expect(run.complications).toBe(1); expect(run.flags.has('tamponade')).toBe(true);
    expect(run.step!.tool).toBe('needle');
    for (let k = 0; k < 240; k++) run.update(dt);
    expect(run.fluid).toBeGreaterThan(0.2);
    expect(fx.some((e) => e.type === 'overlay' && e.key === 'fluid' && e.value > 0.2)).toBe(true);
    solve(run);
    expect(run.done).toBe(true); expect(run.fluid).toBe(0); expect(run.d.leadless.released).toBe(true);
  });
  it('a TAVR valve expanded too high blocks a coronary and must be repositioned', () => {
    const fx: Effect[] = []; const run = newRun('tavr', fx);
    run.pickTool('sheath'); run.clickTarget('accessArtery'); run.pickTool('guidewire');
    while (run.i === 1) { run.move(1, dt); run.update(dt); }
    run.pickTool('tavr');
    const m = geo.routes.aortic.marks.implant; run.d.dev!.tip = m - 7 * geo.mm;
    run.holdStart(); for (let k = 0; k < 130; k++) run.update(dt); run.holdEnd();
    expect(run.flags.has('coronary')).toBe(true); expect(run.complications).toBe(1);
    expect(fx.some((e) => e.type === 'overlay' && e.key === 'coronary' && e.value === true)).toBe(true);
    solve(run);
    expect(run.done).toBe(true);
    expect(fx.some((e) => e.type === 'overlay' && e.key === 'coronary' && e.value === false)).toBe(true);
  });
  it('a TAVR valve set too low causes heart block, treated with temporary pacing', () => {
    const fx: Effect[] = []; const run = newRun('tavr', fx);
    run.pickTool('sheath'); run.clickTarget('accessArtery'); run.pickTool('guidewire');
    while (run.i === 1) { run.move(1, dt); run.update(dt); }
    run.pickTool('tavr'); run.d.dev!.tip = geo.routes.aortic.marks.implant + 7 * geo.mm;
    run.holdStart(); for (let k = 0; k < 130; k++) run.update(dt); run.holdEnd();
    expect(run.flags.has('block')).toBe(true);
    expect(run.step!.tool).toBe('pacingWire');
    solve(run);
    expect(run.done).toBe(true); expect(run.d.pacingWire).toBe(true);
    expect(fx.some((e) => e.type === 'overlay' && e.key === 'paced' && e.value === true)).toBe(true);
  });
  it('an unsynchronised cardioversion starts VF, which must be defibrillated', () => {
    const fx: Effect[] = []; const run = newRun('cardioversion', fx);
    run.pickTool('ice'); run.clickTarget('laa'); run.choose('thinner');
    run.pickTool('pads'); run.clickTarget('padRight'); run.clickTarget('padApex');
    run.choose('nosync'); expect(run.flags.has('vfRisk')).toBe(true);
    solve(run);
    expect(fx.some((e) => e.type === 'cond' && e.cond === 'vf')).toBe(true);
    expect(run.complications).toBe(1); expect(run.done).toBe(true);
  });
  it('shocking with a clot in the appendage causes a stroke', () => {
    const fx: Effect[] = []; const run = newRun('cardioversion', fx);
    run.pickTool('ice'); run.clickTarget('laa'); run.choose('watchman'); expect(run.wrong).toBe(1); expect(run.i).toBe(1);
    run.choose('shock');
    solve(run);
    expect(fx.some((e) => e.type === 'stroke')).toBe(true); expect(run.complications).toBe(1);
  });
  it('the septal occluder disc cannot be opened on the wrong side', () => {
    const run = newRun('occluder');
    run.pickTool('sheath'); run.clickTarget('accessVein'); run.pickTool('ice'); run.clickTarget('iceRa');
    run.pickTool('guidewire'); while (run.i === 2) { run.move(1, dt); run.update(dt); }
    run.pickTool('occluder'); run.d.dev!.tip = geo.routes.vsd.marks.hole - 8 * geo.mm;
    const i = run.i; run.press(); expect(run.i).toBe(i); expect(run.wrong).toBe(1);
  });
  it('over-inflating the stent tears the artery', () => {
    const run = newRun('stent');
    solveUntil(run, (r) => r.step?.kind === 'hold');
    run.holdStart(); for (let k = 0; k < 4 * 60; k++) run.update(dt); run.holdEnd();
    expect(run.complications).toBe(1);
  });
  it('the transseptal needle tents the septum until it is punctured', () => {
    const run = newRun('clip');
    run.pickTool('sheath'); run.clickTarget('accessVein'); run.pickTool('ice'); run.clickTarget('iceRa'); run.pickTool('transseptal');
    for (let k = 0; k < 600; k++) { run.move(1, dt); }
    expect(run.d.dev!.tip).toBeLessThanOrEqual(geo.routes.clip.marks.fossa + 1.6 * geo.mm);
    expect(run.complications).toBe(0);
  });
});

function solveUntil(run: ProcedureRun, stop: (r: ProcedureRun) => boolean) {
  let n = 0;
  while (!run.done && !stop(run) && n++ < 20000) {
    const s = run.step!;
    if (s.tool && run.tool !== s.tool) run.pickTool(s.tool);
    if (s.kind === 'target') { run.clickTarget(s.target); continue; }
    if (s.kind === 'reach') { run.move(1, dt); run.update(dt); continue; }
    if (s.kind === 'press') { run.press(); continue; }
    if (s.kind === 'choice') { run.choose(s.options.find((o) => o.ok)!.id); continue; }
    if (s.kind === 'points') { const next = s.pts.find((p) => !run.d.open.marks[p]); if (next) run.clickTarget(next); continue; }
    const ti = run.ctx(s) ? run.tipInfo() : null;
    if (ti && ti.offMm != null && Math.abs(ti.offMm) > 0.8) { run.move(-Math.sign(ti.offMm), dt, Math.abs(ti.offMm) < 4); run.update(dt); continue; }
    run.update(dt);
  }
}

describe('open-heart surgery', () => {
  const OPEN: TreatmentId[] = ['vsdPatch', 'avr', 'mvRepair'];
  it('every open operation stops the heart on bypass and restarts it', () => {
    for (const id of OPEN) {
      const fx: Effect[] = []; const run = newRun(id, fx);
      solve(run);
      expect(run.done, id).toBe(true);
      expect(fx.some((e) => e.type === 'overlay' && e.key === 'arrest' && e.value === true), id).toBe(true);
      expect(fx.some((e) => e.type === 'overlay' && e.key === 'arrest' && e.value === false), id).toBe(true);
      expect(fx.some((e) => e.type === 'overlay' && e.key === 'bypass' && e.value === false), id).toBe(true);
      expect(fx.some((e) => e.type === 'open' && e.site !== null), id).toBe(true);
      expect(run.d.open.site, id).toBe(null);
    }
  });
  it('a stitch through the edge of the VSD causes heart block when the heart restarts, treated with pacing', () => {
    const fx: Effect[] = []; const run = newRun('vsdPatch', fx);
    solveUntil(run, (r) => r.step?.kind === 'points' && (r.step as { pts: string[] }).pts[0] === 'ps1');
    run.pickTool('needleHolder');
    for (const p of ['ps1', 'ps2', 'ps3', 'ps4', 'ps5rim', 'ps6']) run.clickTarget(p);
    expect(run.d.open.marks.ps5).toBe('risky'); expect(run.complications).toBe(0);
    solve(run);
    expect(fx.some((e) => e.type === 'overlay' && e.key === 'block' && e.value === true)).toBe(true);
    expect(run.d.pacingWire).toBe(true); expect(run.complications).toBe(1); expect(run.done).toBe(true);
  });
  it('cutting off the line makes the field bleed until it is cleared with suction', () => {
    const run = newRun('mvRepair');
    solveUntil(run, (r) => r.step?.kind === 'points');
    run.pickTool('scissors'); run.clickTarget('laCut1'); run.clickSurface();
    expect(run.complications).toBe(1); expect(run.d.open.bleeding).toBe(1); expect(run.step!.tool).toBe('suction');
    solve(run);
    expect(run.done).toBe(true); expect(run.d.open.bleeding).toBe(0);
  });
  it('the cut line must be followed in order', () => {
    const run = newRun('avr');
    solveUntil(run, (r) => r.step?.kind === 'points');
    run.pickTool('scissors'); run.clickTarget('aoCut3'); expect(run.wrong).toBe(1); expect(run.d.open.marks.aoCut3).toBeUndefined();
  });
  it('releasing the clamp without de-airing causes a stroke warning', () => {
    const fx: Effect[] = []; const run = newRun('vsdPatch', fx);
    solveUntil(run, (r) => r.step?.kind === 'choice');
    run.choose('release'); solve(run);
    expect(fx.some((e) => e.type === 'stroke')).toBe(true); expect(run.complications).toBe(1);
  });
  it('after valve replacement the heart restarts in VF and is shocked with internal paddles', () => {
    const fx: Effect[] = []; const run = newRun('avr', fx); solve(run);
    expect(fx.some((e) => e.type === 'cond' && e.cond === 'vf')).toBe(true);
    expect(fx.filter((e) => e.type === 'shock').length).toBe(1); expect(run.d.paddles.length).toBe(2);
  });
});

describe('route sizes are anatomical', () => {
  it('drain needle crosses about 7 cm of tissue to the fluid', () => {
    const d = geo.routes.drain; expect(d.marks.fluid / geo.mm).toBeGreaterThan(50); expect(d.marks.fluid / geo.mm).toBeLessThan(90);
    for (const p of d.pts) for (const v of p) expect(Math.abs(v)).toBeLessThan(5);
  });
});

describe('left atrial appendage plug and pulsed field ablation', () => {
  it('finds the appendage opening and the four pulmonary vein openings around the left atrium', () => {
    const la = [-0.0539, 0.124, -0.2544];
    const d = (p: number[]) => Math.hypot(p[0] - la[0], p[1] - la[1], p[2] - la[2]) / geo.mm;
    for (const v of ['LS', 'LI', 'RI', 'RS'] as const) {
      const o = geo.veins[v]; expect(d(o.p), v).toBeGreaterThan(15); expect(d(o.p), v).toBeLessThan(45);
      const r = geo.routes['pv' + v]; expect(r.marks.fossa).toBeLessThan(r.marks.la); expect(r.marks.la).toBeLessThan(r.marks.ostium);
    }
    expect(geo.veins.RS.p[0]).toBeLessThan(geo.veins.LS.p[0]);   // right veins on the patient's right
    expect(geo.veins.RS.p[1]).toBeGreaterThan(geo.veins.RI.p[1]); // upper above lower
    expect(d(geo.laaOst.p)).toBeLessThan(60);
  });
  it('an undersized plug pulls out on the tug test and is replaced with the right size', () => {
    const run = newRun('watchman');
    solveUntil(run, (r) => r.step?.kind === 'choice' && (r.step as { question: string }).question.includes('Which plug'));
    run.choose('p35'); expect(run.wrong).toBe(1); expect(run.step!.kind).toBe('choice');   // too big: try again
    run.choose('p20'); expect(run.d.watchman.size).toBe(20);
    solveUntil(run, (r) => (r.step as { label?: string })?.label === 'Tug test');
    run.pickTool('watchman'); run.press();
    expect(run.complications).toBe(1); expect((run.step as { label?: string }).label).toBe('Recapture the plug');
    solve(run);
    expect(run.done).toBe(true); expect(run.d.watchman.size).toBe(24); expect(run.d.watchman.released).toBe(true);
  });
  it('plugging over the clot squeezes it out: stroke warning', () => {
    const fx: Effect[] = []; const run = newRun('watchman', fx);
    solveUntil(run, (r) => r.step?.kind === 'choice');
    run.choose('goAhead');
    solve(run);
    expect(fx.some((e) => e.type === 'stroke')).toBe(true); expect(run.complications).toBe(1); expect(run.done).toBe(true);
  });
  it('ablation: the catheter moves from vein to vein inside the atrium, and the turn between pulses is needed', () => {
    const run = newRun('pfa');
    solveUntil(run, (r) => r.step?.kind === 'rotate');
    run.press(); expect(run.wrong).toBe(1);                                  // not turned yet
    run.rotate(-36); run.press(); expect(run.step!.kind).toBe('press');      // turned: fire again
    solveUntil(run, (r) => r.step?.kind === 'place' && (r.step as { route: string }).route === 'pvLI');
    const before = run.d.dev!.tip; run.update(dt);
    expect(run.d.dev!.route).toBe('pvLI'); expect(run.d.dev!.tip).toBeLessThanOrEqual(geo.routes.pvLI.marks.la + 1e-9); expect(before).toBeGreaterThan(0);
  });
  it('ablation fired off-centre leaves a gap: the fibrillation goes on until the gap is touched up', () => {
    const fx: Effect[] = []; const run = newRun('pfa', fx);
    solveUntil(run, (r) => (r.step as { label?: string })?.label === 'Fire');
    // nudge the catheter 3 mm off the opening (still inside the 4 mm firing window) and fire
    run.d.dev!.tip -= 3 * geo.mm; run.press();
    expect(run.d.pfa.gap.LS).toBe(true);
    solve(run);
    expect(run.complications).toBe(1); expect(run.d.pfa.gap.LS).toBe(false);
    expect(fx.filter((e) => e.type === 'treated').length).toBe(1); expect(run.done).toBe(true);
  });
});

describe('two-chamber pacing, the probe and putting tools back', () => {
  it('two capsules: one in the right ventricle, one in the right atrial appendage; pacing starts once they are paired', () => {
    const fx: Effect[] = []; const run = newRun('pacemaker2', fx);
    solveUntil(run, (r) => (r.step as { label?: string })?.label === 'Pair the pacemakers');
    expect(run.d.left.leadless?.route).toBe('pacer'); expect(run.d.left.leadlessRa?.route).toBe('pacerRa');
    expect(fx.some((e) => e.type === 'overlay' && e.key === 'paced')).toBe(false);
    solve(run);
    expect(fx.some((e) => e.type === 'overlay' && e.key === 'paced' && e.value)).toBe(true); expect(run.done).toBe(true); expect(run.wrong).toBe(0);
  });
  it('the probe can be picked at any time without a wrong move, and a tool can be put back', () => {
    const run = newRun('stent');
    run.pickTool('probe'); expect(run.wrong).toBe(0); expect(run.tool).toBe('probe');
    run.pickTool('sheath'); expect(run.tool).toBe('sheath');
    run.putBack(); expect(run.tool).toBe(null); expect(run.wrong).toBe(0);
  });
});

describe('surprise complications', () => {
  for (const sp of SURPRISES) {
    it(`${PROCEDURES[sp.proc].name}: ${sp.name.toLowerCase()} is recognised and rescued`, () => {
      const fx: Effect[] = [];
      const run = new ProcedureRun(sp.proc, geo, (e) => fx.push(e), { surprise: sp });
      solve(run);
      expect(run.done).toBe(true);
      expect(run.sx?.fired).toBe(true);
      expect(run.sx?.recognised).not.toBeNull();
      expect(run.sx?.rescued).not.toBeNull();
      expect(run.wrong).toBe(0); expect(run.complications).toBe(0);
      expect(fx.some((e) => e.type === 'alarm')).toBe(true);
      if (sp.kind === 'vf') expect(fx.some((e) => e.type === 'cond' && e.cond === 'vf')).toBe(true);
      if (sp.kind === 'block') expect(fx.some((e) => e.type === 'overlay' && e.key === 'paced' && e.value)).toBe(true);
      if (sp.kind === 'tamp') expect(run.flags.has('drained')).toBe(true);
    });
  }
  it('a wrong answer counts as a wrong action, and waiting too long counts as a complication', () => {
    const sp = SURPRISE_FOR.stent!;
    const run = new ProcedureRun('stent', geo, () => {}, { surprise: sp });
    let n = 0;
    while (!(run.step?.kind === 'choice' && run.step.urgent) && n++ < 40000) {
      const s = run.step!;
      if (s.tool && run.tool !== s.tool) run.pickTool(s.tool);
      if (s.kind === 'target') { run.clickTarget(s.target); continue; }
      if (s.kind === 'reach') { run.move(1, dt); run.update(dt); continue; }
      const ti = run.ctx(s) ? run.tipInfo() : null;
      if (ti && ti.offMm != null && Math.abs(ti.offMm) > 0.8) { run.move(-Math.sign(ti.offMm), dt, Math.abs(ti.offMm) < 4); run.update(dt); continue; }
      if (s.kind === 'place') { run.update(dt); continue; }
      if (s.kind === 'press') { run.press(); continue; }
      if (s.kind === 'hold') { if (!run.holding) run.holdStart(); for (let k = 0; k < 110 && run.step === s; k++) run.update(dt); if (run.step === s) run.holdEnd(); }
    }
    expect(run.step?.kind).toBe('choice');
    run.choose('sx-block');
    expect(run.wrong).toBe(1);
    for (let k = 0; k < 25 / dt; k++) run.update(dt);
    expect(run.complications).toBe(1);
    run.choose('sx-vf');
    expect(run.sx?.recognised).not.toBeNull();
    solve(run);
    expect(run.done).toBe(true);
  });
  it('without a planned surprise nothing happens', () => {
    const run = newRun('tavr'); solve(run);
    expect(run.sx).toBeNull(); expect(run.complications).toBe(0);
  });
});
