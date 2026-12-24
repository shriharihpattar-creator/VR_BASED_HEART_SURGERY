// Runs one hands-on treatment: checks every action against the current step, moves the devices,
// raises tool-caused complications (and inserts the recovery steps), and keeps a timed log for the debrief.
// Framework-free: the app turns the effects into physiology, sounds and visuals.
import type { ConditionId, TreatmentId } from '../engine/conditions';
import { PROCEDURES, RECOVERY, TOOLS, lower, type Step, type ToolId } from './defs';
import { add, at, dot, mul, sub, VEIN_NAMES, type ProcGeometry, type V3, type Vein } from './geometry';
import { LATE, RECOGNISE_S, RESCUE_S, recogniseStep, rescueSteps, type Surprise } from './surprises';

export type Effect =
  | { type: 'overlay'; key: 'fluid'; value: number }
  | { type: 'overlay'; key: 'coronary' | 'block' | 'paced' | 'bypass' | 'arrest'; value: boolean }
  | { type: 'open'; site: 'ra' | 'ao' | 'la' | null }
  | { type: 'face'; site: 'ra' | 'ao' | 'la' }
  | { type: 'treated' }
  | { type: 'cond'; cond: ConditionId }
  | { type: 'shock' }
  | { type: 'pulse' }
  | { type: 'clot'; value: boolean }
  | { type: 'stroke' }
  | { type: 'say'; title: string; body: string }
  | { type: 'alarm' };

export interface LogItem { t: number; kind: 'ok' | 'wrong' | 'complication' | 'info'; text: string }

export interface DeviceState {
  sheath: 'artery' | 'vein' | null;
  wire: { route: string; tip: number } | null;
  dev: { tool: ToolId; route: string; tip: number } | null;      // the device being moved
  stent: number;          // 0..1 expansion
  tavr: number;           // 0..1 expansion
  clip: { open: number; angle: number; closed: boolean; crossed: boolean };
  occluder: { left: boolean; right: boolean };
  leadless: { fixed: boolean; released: boolean; fixedRa?: boolean; releasedRa?: boolean };
  ice: boolean; pacingWire: boolean; pads: string[]; paddles: string[]; clotGone: boolean;
  needle: number | null;  // tip on the drain route
  drainLeft: boolean;
  /** Open surgery: chest open, incision site held open, marked points done (and which were risky), devices in place. */
  open: { chest: boolean; site: 'ra' | 'ao' | 'la' | null; marks: Record<string, 'ok' | 'risky'>; bleeding: number;
    patch: boolean; valveSeated: boolean; valveTied: boolean; ringSeated: boolean; lifted: boolean; clamp: boolean; bypass: boolean };
  /** Watchman: chosen size (mm), opened in the appendage, released. */
  watchman: { size: number; deployed: boolean; released: boolean };
  /** Ablation: pulses fired at each vein (0-2), veins whose ring has a gap, and the vein the catheter was last fired at. */
  pfa: { fired: Partial<Record<Vein, number>>; gap: Partial<Record<Vein, boolean>> };
  /** Devices left in place after release: route and distance along it. */
  left: Partial<Record<'stent' | 'tavr' | 'occluder' | 'clip' | 'leadless' | 'leadlessRa' | 'watchman', { route: string; s: number }>>;
}

const SPEED_MM = 40, SLOW_MM = 9;

export class ProcedureRun {
  readonly id: TreatmentId;
  readonly name: string;
  steps: Step[];
  i = 0;
  t = 0;
  tool: ToolId | null = null;
  hold = 0; holding = false;
  force = 0;
  fluid: number;
  still = 0;
  done = false; solved = false;
  wrong = 0; complications = 0; hints = 0;
  log: LogItem[] = [];
  flags = new Set<string>();
  d: DeviceState = {
    sheath: null, wire: null, dev: null, stent: 0, tavr: 0,
    clip: { open: 0, angle: 55, closed: false, crossed: false }, occluder: { left: false, right: false },
    leadless: { fixed: false, released: false }, ice: false, pacingWire: false, pads: [], paddles: [], clotGone: false, needle: null, drainLeft: false, left: {},
    watchman: { size: 24, deployed: false, released: false }, pfa: { fired: {}, gap: {} },
    open: { chest: false, site: null, marks: {}, bleeding: 0, patch: false, valveSeated: false, valveTied: false, ringSeated: false, lifted: false, clamp: false, bypass: false },
  };
  private warned = new Set<string>();
  private fx: (e: Effect) => void;
  /** A surprise complication planned for this run, and how it went (times in run seconds). */
  readonly surprise: Surprise | null;
  sx: { fired: boolean; t0: number; recognised: number | null; rescued: number | null; lateRecognise: boolean; lateRescue: boolean } | null = null;

  constructor(id: TreatmentId, readonly geo: ProcGeometry, fx: (e: Effect) => void, opts: { fluid?: number; surprise?: Surprise } = {}) {
    const def = PROCEDURES[id];
    this.id = id; this.name = def.name; this.steps = def.steps.map((s) => ({ ...s }));
    this.fx = fx; this.fluid = opts.fluid ?? 0;
    this.surprise = opts.surprise && opts.surprise.proc === id ? opts.surprise : null;
    this.note('info', `${def.name} started.`);
  }

  /** The surprise starts: the monitor changes, an alarm sounds, and the recognition question and rescue steps come next. */
  private fireSurprise() {
    const sx = this.surprise!; this.sx = { fired: true, t0: this.t, recognised: null, rescued: null, lateRecognise: false, lateRescue: false };
    this.note('complication', 'Alarm: the monitor suddenly changed (a complication that was not caused by a mistake).');
    if (sx.kind === 'vf') this.fx({ type: 'cond', cond: 'vf' });
    if (sx.kind === 'block') this.fx({ type: 'overlay', key: 'block', value: true });
    if (sx.kind === 'tamp') { this.flags.add('tamponade'); this.flags.delete('drained'); this.fluid = Math.max(this.fluid, 0.25); this.fx({ type: 'overlay', key: 'fluid', value: this.fluid }); }
    this.fx({ type: 'alarm' });
    this.steps.splice(this.i, 0, recogniseStep(sx), ...rescueSteps(sx));
    this.hold = 0; this.holding = false;
    this.fx({ type: 'say', title: 'Alarm: the monitor has changed', body: 'Look at the ECG, the blood pressure and the heart rate. What is happening?' });
  }

  get step(): Step | undefined { return this.steps[this.i]; }
  get mm() { return this.geo.mm; }
  private note(kind: LogItem['kind'], text: string) { this.log.push({ t: this.t, kind, text }); }
  private bad(text: string, key?: string) {
    if (key && this.warned.has(key)) return; if (key) this.warned.add(key);
    this.wrong++; this.note('wrong', text); this.fx({ type: 'say', title: 'Not quite', body: text });
  }
  private advanceStep() {
    const s = this.step!; this.note('ok', s.done);
    this.i++; this.hold = 0; this.holding = false; this.still = 0; this.warned.clear();
    if (s.endsSurprise && this.sx && this.sx.rescued == null) {
      this.sx.rescued = this.t; this.note('ok', `Emergency over: the patient was rescued ${Math.round(this.t - this.sx.t0)} s after the alarm.`);
    }
    const sp = this.surprise;
    if (sp && !this.sx && (s.kind === 'press' || s.kind === 'hold') && s.label === sp.after) { this.fireSurprise(); return; }
    const nx = this.step;
    if (!nx) { this.finish(); return; }
    // ablation: after a pulse the splines start 36 degrees away from the gaps between the scars
    if (nx.kind === 'rotate' && this.id === 'pfa') { this.d.clip.angle = 36; this.d.clip.open = 1; }
    this.fx({ type: 'say', title: s.done, body: nx.text });
    if (!nx.tool || nx.tool === this.tool) this.prepare(nx);
  }
  private finish() {
    this.done = true; this.solved = !this.flags.has('unsolved');
    this.note('info', `${this.name} finished.`);
  }
  /** The route (and mark) a step works on, if any. */
  ctx(s: Step | undefined): { route: string; mark: string } | null {
    if (!s) return null;
    if (s.kind === 'reach' || s.kind === 'place') return { route: s.route, mark: s.mark };
    if ((s.kind === 'hold' || s.kind === 'press') && s.needs) return s.needs;
    if (s.kind === 'hold' && s.at) return s.at;
    if (s.kind === 'rotate' && this.d.dev) return { route: this.d.dev.route, mark: this.d.dev.route === 'clip' ? 'aboveMv' : 'ostium' };
    return null;
  }
  /** Bring a newly picked device in: catheters ride over the wire to just short of the target; the first wire starts at the access. */
  private prepare(s: Step) {
    const c = this.ctx(s); if (!c || !s.tool) return;
    if (c.route === 'drain') { if (this.d.needle == null) this.d.needle = 0; return; }
    const cur = this.d.dev;
    if (cur && cur.tool === s.tool && cur.route === c.route) return;
    const r = this.geo.routes[c.route];
    // the left-atrium routes share their path up to the middle of the atrium: moving to another vein keeps the
    // catheter (and its wire) in the atrium instead of starting again from the leg
    if (cur && cur.tool === s.tool && r.marks.la != null && this.geo.routes[cur.route]?.marks.la != null) {
      this.d.dev = { tool: s.tool, route: c.route, tip: Math.min(cur.tip, r.marks.la) };
      if (this.d.wire) this.d.wire = { route: c.route, tip: Math.min(this.d.wire.tip, r.marks.la) };
      return;
    }
    const rail = this.d.wire?.route === c.route ? this.d.wire.tip : 0;
    const start = s.tool === 'guidewire' || rail === 0 ? 0 : Math.max(0, Math.min(rail, r.marks[c.mark]) - 45 * this.mm);
    if (s.tool === 'guidewire') this.d.wire = { route: c.route, tip: start };
    this.d.dev = { tool: s.tool, route: c.route, tip: start };
  }
  private inWindow(n?: { route: string; mark: string; tol: number }) {
    if (!n) return true;
    const dv = this.d.dev, nd = this.d.needle;
    const tip = n.route === 'drain' ? nd : dv && dv.route === n.route ? dv.tip : null;
    if (tip == null) return false;
    return Math.abs(tip - this.geo.routes[n.route].marks[n.mark]) <= n.tol * this.mm;
  }
  private needTool(s: Step): boolean {
    if (!s.tool || this.tool === s.tool) return true;
    this.fx({ type: 'say', title: `Take the ${lower(TOOLS[s.tool].name)} first`, body: s.text });
    return false;
  }

  /* ------------------------------------------------------------------ inputs */
  pickTool(id: ToolId) {
    if (this.done) return;
    const s = this.step; this.tool = id;
    if (!s) return;
    // the probe is a pointer: allowed at any time, it only names what it touches
    if (id === 'probe') { this.note('info', 'Took the probe: touch any part to name it.'); return; }
    if (s.tool && id !== s.tool) {
      this.bad(`${TOOLS[id].name} is not what this step needs. ${TOOLS[id].how}`, 'tool:' + id);
      return;
    }
    this.note('info', `Took the ${lower(TOOLS[id].name)}.`);
    this.prepare(s);
  }

  /** Put the instrument in hand back on the tray (a device already in the patient stays there). */
  putBack() {
    if (!this.tool) return;
    this.note('info', `Put the ${lower(TOOLS[this.tool].name)} back on the tray.`); this.tool = null;
  }

  clickTarget(id: string) {
    const s = this.step; if (!s || this.done) return;
    if (s.kind === 'points') { this.clickPoint(s, id); return; }
    if (s.kind !== 'target') { this.bad(`Nothing to place on the ${lower(this.geo.targets[id]?.label ?? 'heart') ?? 'heart'} now. ${s.text}`, 'tgt-now'); return; }
    if (!this.needTool(s)) return;
    if (id !== s.target) { this.bad(`That is the ${lower(this.geo.targets[id]?.label ?? 'heart')}. ${s.text}`, 'tgt:' + id); return; }
    switch (id) {
      case 'accessArtery': this.d.sheath = 'artery'; break;
      case 'accessVein': this.d.sheath = 'vein'; break;
      case 'iceRa': this.d.ice = true; break;
      case 'laa': this.d.ice = true; break;
      case 'skin': this.d.needle = 0; break;
      case 'padRight': case 'padApex': this.d.pads.push(id); break;
      case 'paddleRv': case 'paddleLv': this.d.paddles.push(id); break;
      case 'rvPacing': this.d.pacingWire = true; this.fx({ type: 'overlay', key: 'paced', value: true }); break;
      case 'sternum': this.d.open.chest = true; break;
      case 'raOpen': case 'aoOpen': case 'laOpen': { const site = id.slice(0, 2) as 'ra' | 'ao' | 'la'; this.d.open.site = site; this.fx({ type: 'open', site }); break; }
      case 'vsdHole': this.d.open.patch = true; break;
      case 'mvLeaflet': this.d.open.lifted = true; break;
    }
    this.advanceStep();
  }

  /** A marked point of a cut line, a stitch or a cusp. */
  private clickPoint(s: Extract<Step, { kind: 'points' }>, id: string) {
    if (!this.needTool(s)) return;
    const risky = s.risky?.[id];
    const slot = risky ? risky.slot : id;
    if (!s.pts.includes(slot)) { this.bad(`That mark is not part of this step. ${s.text}`, 'pt-other'); return; }
    if (this.d.open.marks[slot]) return;
    const doneCount = s.pts.filter((p) => this.d.open.marks[p]).length;
    if (s.order && s.pts[doneCount] !== slot) { this.bad('Cut along the line in order, starting from the first mark.', 'pt-order'); return; }
    this.d.open.marks[slot] = risky ? 'risky' : 'ok';
    if (risky) { this.flags.add(risky.flag); this.riskNotes.push(risky.note); }
    if (s.pts.every((p) => this.d.open.marks[p])) {
      if (s.pts[0].endsWith('Close1')) { this.d.open.site = null; this.fx({ type: 'open', site: null }); }
      this.advanceStep();
    }
  }
  private riskNotes: string[] = [];
  /** Suction drains the sac around the heart (pericardial drain, tamponade) rather than clearing an open field. */
  private suctionIsDrain() { return this.fluid > 0 || (this.d.needle != null && !this.d.open.site); }

  /** A click on the heart away from every mark while cutting: the cut has gone off the line and it bleeds. */
  clickSurface(p?: V3) {
    const s = this.step; if (!s || this.done || s.kind !== 'points' || s.act !== 'cut' || this.tool !== 'scissors') return;
    if (p) {
      // near the dotted line counts as cutting to the next mark; clearly off it is a cut in the wrong place
      const pts = s.pts.map((k) => this.geo.targets[k].p); let dmin = Infinity;
      for (let i = 0; i + 1 < pts.length; i++) {
        const a = pts[i], b = pts[i + 1]; const ab = sub(b, a); const tt = Math.max(0, Math.min(1, dot(sub(p, a), ab) / Math.max(1e-12, dot(ab, ab))));
        const q = add(a, mul(ab, tt)); dmin = Math.min(dmin, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]));
      }
      const mmd = dmin / this.mm;
      if (mmd <= 4) { const next = s.pts.find((k) => !this.d.open.marks[k]); if (next) this.clickPoint(s, next); return; }
      if (mmd <= 9) { this.fx({ type: 'say', title: 'Stay on the line', body: 'Cut exactly along the dotted line, mark by mark.' }); return; }
    }
    if (this.flags.has('bleed:' + this.i)) return;
    this.flags.add('bleed:' + this.i); this.d.open.bleeding = 1;
    this.complication('The scissors cut off the planned line: the wound is bleeding and blood is pooling in the field.', true);
    this.insert(RECOVERY.bleeding);
  }

  /** Push (ds > 0) or pull back (ds < 0) the device, in mm-per-second units scaled by dt. */
  move(dir: number, dt: number, slow = false) {
    const s = this.step; if (!s || this.done) return;
    if (!this.ctx(s)) return;
    if (s.tool && this.tool !== s.tool) { this.needTool(s); return; }
    let ds = dir * (slow ? SLOW_MM : SPEED_MM) * this.mm * dt;
    if (this.d.needle != null && (s.tool === 'needle' || s.tool === 'suction')) { this.moveNeedle(ds); return; }
    const dv = this.d.dev; if (!dv) return;
    const r = this.geo.routes[dv.route];
    // long runs through the vessels go faster; the last few centimetres are at working speed
    const c = this.ctx(s); const goal = c && c.route === dv.route ? r.marks[c.mark] : null;
    if (!slow && goal != null && Math.abs(goal - dv.tip) > 30 * this.mm && Math.sign(goal - dv.tip) === Math.sign(dir)) ds *= 2.5;
    dv.tip = Math.max(0, Math.min(r.length + 6 * this.mm, dv.tip + ds));
    if (dv.tool === 'guidewire' && this.d.wire) this.d.wire.tip = dv.tip;
    if (this.d.wire && this.d.wire.route === dv.route && dv.tip > this.d.wire.tip) this.d.wire.tip = dv.tip;
    this.still = 0;
    // the transseptal needle only tents the septum until it is punctured
    if (r.marks.fossa != null && !this.d.clip.crossed) {
      const stop = r.marks.fossa + 1.5 * this.mm;
      if (dv.tip > stop) { dv.tip = stop; this.force = 0.6; return; }
    }
    // pushing on into a wall builds force; too much tears it
    const wall = r.wall ?? r.length;
    this.force = Math.max(0, (dv.tip - wall) / (4 * this.mm));
    if (this.force >= 1) this.puncture(dv.route);
    if (s.kind === 'reach' && dv.route === s.route && dv.tip >= r.marks[s.mark]) this.advanceStep();
  }

  private moveNeedle(ds: number) {
    const r = this.geo.routes.drain; const wall = r.wall!;
    this.d.needle = Math.max(0, Math.min(wall + 5 * this.mm, (this.d.needle ?? 0) + ds));
    this.force = Math.max(0, (this.d.needle - (wall - 1 * this.mm)) / (3 * this.mm));
    this.still = 0;
    if (this.force >= 1) {
      this.complication('The needle touched the heart muscle. Pull back into the fluid layer (in real life this can tear the wall).', false);
      this.d.needle = wall - 3 * this.mm; this.force = 0;
    }
  }

  private puncture(route: string) {
    const dv = this.d.dev!; const r = this.geo.routes[route];
    dv.tip = (r.wall ?? r.length) - 3 * this.mm; this.force = 0;
    if (this.flags.has('tamponade')) return;
    this.flags.add('tamponade');
    this.complication('Pushed too hard: the catheter went through the heart wall. Blood is leaking into the sac around the heart (tamponade).', true);
    this.insert(RECOVERY.tamponade);
  }

  private complication(text: string, serious: boolean) {
    this.complications++; this.note('complication', text);
    this.fx({ type: 'say', title: serious ? 'Complication' : 'Careful', body: text });
  }
  private insert(steps: Step[]) {
    this.steps.splice(this.i, 0, ...steps.map((s) => ({ ...s })));
    this.hold = 0; this.holding = false;
    const s = this.step!; this.fx({ type: 'say', title: 'Recover', body: s.text });
    if (!s.tool || s.tool === this.tool) this.prepare(s);
  }

  holdStart() {
    const s = this.step; if (!s || this.done) return;
    if (s.kind !== 'hold') { this.bad(`Nothing to hold now. ${s.text}`, 'hold-now'); return; }
    if (!this.needTool(s)) return;
    if (s.needs && !this.inWindow(s.needs)) { this.bad(`Not in position yet. ${s.text}`, 'hold-pos'); return; }
    if (this.id === 'tavr' && s.label.startsWith('Expand')) {
      const dv = this.d.dev; const m = this.geo.routes.aortic.marks.implant;
      if (!dv || dv.tool !== 'tavr' || Math.abs(dv.tip - m) > 10 * this.mm) { this.bad('The new valve is not in the old valve yet. Bring it to the annulus first.', 'tavr-far'); return; }
    }
    this.holding = true;
  }

  holdEnd() {
    const s = this.step; if (!s || s.kind !== 'hold' || !this.holding) { this.holding = false; return; }
    this.holding = false;
    if (this.hold >= s.seconds) { this.completeHold(s); return; }
    if (s.gauge !== 'suction') {
      this.fx({ type: 'say', title: 'Let go too early', body: `Hold ${s.label} until the gauge is full.` });
      this.hold = 0; if (this.id === 'stent') this.d.stent = 0; if (this.id === 'tavr') this.d.tavr = 0;
    }
  }

  private completeHold(s: Extract<Step, { kind: 'hold' }>) {
    if (this.id === 'tavr' && s.label.startsWith('Expand')) {
      const diff = (this.d.dev!.tip - this.geo.routes.aortic.marks.implant) / this.mm; // + = deeper into the ventricle
      this.d.tavr = 1;
      if (this.flags.has('coronary') && diff >= -3.5) { this.fx({ type: 'overlay', key: 'coronary', value: false }); this.flags.add('coronaryFixed'); }
      if (diff < -3.5 && !this.flags.has('coronary')) {
        this.flags.add('coronary');
        this.fx({ type: 'overlay', key: 'coronary', value: true });
        this.note('ok', s.done);
        this.i++; this.complication('The valve was expanded too high: its frame covers the left coronary opening. ST elevation and falling pressure.', true);
        this.insert(RECOVERY.coronary); this.d.tavr = 0.3; return;
      }
      if (diff > 4 && !this.flags.has('block')) {
        this.flags.add('block');
        this.fx({ type: 'overlay', key: 'block', value: true });
        this.note('ok', s.done);
        this.i++; this.complication('The valve sits too low and presses on the conduction path under the valve: complete heart block.', true);
        this.insert(RECOVERY.block); return;
      }
    }
    if (s.gauge === 'suction' && !this.suctionIsDrain()) { this.d.open.bleeding = 0; this.advanceStep(); return; }
    if (s.gauge === 'suction') { this.fluid = 0; this.flags.add('drained'); this.fx({ type: 'overlay', key: 'fluid', value: 0 }); }
    if (this.id === 'stent' && s.label === 'Inflate') this.d.stent = 1;
    this.advanceStep();
  }

  press() {
    const s = this.step; if (!s || this.done) return;
    if (s.kind === 'rotate') {
      if (!this.needTool(s)) return;
      if (Math.abs(this.d.clip.angle) <= s.tol) { this.advanceStep(); return; }
      this.bad(this.id === 'pfa' ? `The splines are ${Math.round(Math.abs(this.d.clip.angle))}° away from the gaps: the second pulse would land on the same spots. Turn more.`
        : `The arms are ${Math.round(Math.abs(this.d.clip.angle))}° off the leak: only one flap would be caught. Turn the clip more.`, 'rot');
      return;
    }
    if (s.kind !== 'press') { this.bad(`Not yet. ${s.text}`, 'press-now'); return; }
    if (!this.needTool(s)) return;
    if (s.needs && !this.inWindow(s.needs)) {
      const msg = s.label === 'Open left disc' ? 'The tip is not in the left ventricle: the disc would open on the wrong side.'
        : s.label === 'Puncture septum' ? 'The needle is not on the fossa ovalis: puncturing here could tear the atrium or the aorta.'
        : s.label === 'Close clip' ? 'The flaps are not between the arms yet.'
        : `Not in position. ${s.text}`;
      this.bad(msg, 'press-pos'); return;
    }
    const L = s.label;
    if (L === 'Open left disc') this.d.occluder.left = true;
    const release = (k: keyof DeviceState['left']) => { const dv = this.d.dev; if (dv) { this.d.left[k] = { route: dv.route, s: dv.tip }; this.d.dev = null; } };
    if (L === 'Open right disc') { this.d.occluder.right = true; release('occluder'); this.fx({ type: 'treated' }); }
    if (L === 'Withdraw balloon') { release('stent'); this.fx({ type: 'treated' }); }
    if (L === 'Remove delivery catheter') { release('tavr'); this.fx({ type: 'treated' }); }
    if (L === 'Puncture septum') { const rr = this.d.dev?.route ?? 'clip'; this.d.clip.crossed = true; this.d.wire = { route: rr, tip: this.geo.routes[rr].marks.fossa + 12 * this.mm }; }
    if (this.id === 'watchman' || this.id === 'pfa') { if (this.leftAtrium(s, L)) return; }
    if (L === 'Close clip') { this.d.clip.closed = true; this.d.clip.open = 0; release('clip'); this.fx({ type: 'treated' }); }
    if (L === 'Twist to fix') { if (this.d.dev?.route === 'pacerRa') this.d.leadless.fixedRa = true; else this.d.leadless.fixed = true; }
    if (L === 'Release (ventricle)') { this.d.leadless.released = true; release('leadless'); }
    if (L === 'Release (atrium)') { this.d.leadless.releasedRa = true; release('leadlessRa'); }
    if (L === 'Pair the pacemakers') { this.fx({ type: 'overlay', key: 'paced', value: true }); this.fx({ type: 'treated' }); }
    if (L === 'Release') { this.d.leadless.released = true; release('leadless'); this.fx({ type: 'overlay', key: 'paced', value: true }); this.fx({ type: 'treated' }); }
    if (L === 'Leave drain in') { this.d.drainLeft = true; this.fx({ type: 'treated' }); }
    if (L === 'Start bypass') { this.d.open.bypass = true; this.fx({ type: 'overlay', key: 'bypass', value: true }); }
    if (L.startsWith('Clamp the aorta')) {
      this.d.open.clamp = true; this.fx({ type: 'overlay', key: 'arrest', value: true });
      // turn the heart so the planned incision faces the surgeon
      const site = ({ vsdPatch: 'ra', avr: 'ao', mvRepair: 'la' } as Record<string, 'ra' | 'ao' | 'la'>)[this.id]; if (site) this.fx({ type: 'face', site });
    }
    if (L === 'Seat the valve') this.d.open.valveSeated = true;
    if (L === 'Tie the stitches') this.d.open.valveTied = true;
    if (L === 'Seat the ring') this.d.open.ringSeated = true;
    if (L === 'Release the clamp') {
      this.d.open.clamp = false; this.fx({ type: 'overlay', key: 'arrest', value: false });
      this.fx({ type: 'treated' });   // the repair is done: the heart now beats with it
      this.note('ok', s.done); this.i++;
      const inserts: Step[] = [];
      if (this.flags.has('airRisk')) {
        this.flags.delete('airRisk');
        this.complication('Air left in the heart was pumped into the aorta and reached the brain: stroke warning.', true); this.fx({ type: 'stroke' });
      }
      if (this.flags.has('blockRisk')) {
        this.flags.delete('blockRisk'); this.fx({ type: 'overlay', key: 'block', value: true });
        this.complication(`${this.riskNotes[0] ?? 'A stitch caught the conduction bundle.'} The heart restarts in complete heart block.`, true);
        inserts.push(...RECOVERY.block);
      }
      if (this.id === 'avr') { this.fx({ type: 'cond', cond: 'vf' }); this.note('info', 'The thick left ventricle restarted in ventricular fibrillation.'); inserts.unshift(...RECOVERY.vfOpen); }
      if (inserts.length) { this.insert(inserts); return; }
      const nx = this.step; if (nx) { this.fx({ type: 'say', title: s.done, body: nx.text }); this.prepare(nx); } else this.finish();
      return;
    }
    if (L === 'Come off bypass') { this.d.open.bypass = false; this.fx({ type: 'overlay', key: 'bypass', value: false }); this.fx({ type: 'treated' }); }
    if (L.startsWith('Shock')) {
      this.fx({ type: 'shock' });
      if (this.id === 'cardioversion' && L === 'Shock' && this.flags.has('vfRisk')) {
        this.flags.delete('vfRisk');
        this.note('ok', 'Shock delivered.'); this.i++;
        this.complication('The unsynchronised shock landed on the T wave: ventricular fibrillation!', true);
        this.fx({ type: 'cond', cond: 'vf' });
        this.insert(RECOVERY.vf); return;
      }
      if (this.id === 'avr') { this.fx({ type: 'treated' }); this.advanceStep(); return; }
      if (this.id === 'cardioversion' && this.flags.has('strokeRisk')) {
        this.complication('The rhythm is back, but the atria squeezed the clot out of the appendage: it travelled to the brain. Stroke.', true);
        this.fx({ type: 'stroke' });
      }
      this.fx({ type: 'treated' });
    }
    this.advanceStep();
  }

  /** Watchman and ablation actions. Returns true when it has already moved on (a complication inserted steps). */
  private leftAtrium(s: Step, L: string): boolean {
    const dv = this.d.dev;
    if (L === 'Deploy plug') {
      this.d.watchman.deployed = true;
      if (this.flags.has('clotRisk')) {
        this.flags.delete('clotRisk');
        this.complication('Opening the plug squeezed the clot out of the appendage: it travelled to the brain. Stroke warning.', true); this.fx({ type: 'stroke' });
      }
    }
    if (L === 'Recapture the plug') this.d.watchman.deployed = false;
    if (L === 'Tug test' && this.flags.has('smallPlug')) {
      this.flags.delete('smallPlug');
      this.note('ok', 'Tug test done.'); this.i++;
      this.complication('The 20 mm plug is smaller than the opening: there is a gap around it and it pulled out of the appendage on the tug test.', true);
      this.insert(RECOVERY.plugOut); return true;
    }
    if (L === 'Release plug') { this.d.watchman.released = true; if (dv) { this.d.left.watchman = { route: dv.route, s: dv.tip }; this.d.dev = null; } }
    if ((L === 'Fire' || L === 'Fire again' || L === 'Touch up') && dv && dv.route.startsWith('pv')) {
      const v = dv.route.slice(2) as Vein; const r = this.geo.routes[dv.route];
      const off = Math.abs(dv.tip - r.marks.ostium) / this.mm;
      if (this.flags.has('clotRisk')) {
        this.flags.delete('clotRisk');
        this.complication('Moving the catheter in the left atrium knocked the appendage clot loose: it travelled to the brain. Stroke warning.', true); this.fx({ type: 'stroke' });
      }
      this.fx({ type: 'pulse' });
      this.d.pfa.fired[v] = L === 'Touch up' ? 2 : Math.min(2, (this.d.pfa.fired[v] ?? 0) + 1);
      // the splines must sit squarely on the opening; fired off-centre, part of the ring is missing
      if (L === 'Touch up') { if (off <= 1.8) this.d.pfa.gap[v] = false; }
      else if (off > 1.8) { this.d.pfa.gap[v] = true; this.note('info', `Fired ${off.toFixed(1)} mm off the opening of the ${VEIN_NAMES[v]} vein: part of the ring is missing.`); }
    }
    if (L === 'Check the rhythm') {
      const gaps = (Object.keys(this.d.pfa.gap) as Vein[]).filter((v) => this.d.pfa.gap[v]);
      if (gaps.length) {
        this.note('ok', 'Rhythm checked.'); this.i++;
        this.complication(`Atrial fibrillation goes on: a gap in the ring around the ${gaps.map((v) => VEIN_NAMES[v]).join(' and ')} vein${gaps.length > 1 ? 's' : ''} still lets stray signals through.`, true);
        const fix: Step[] = gaps.flatMap((v): Step[] => [
          { tool: 'pfa', kind: 'place', route: 'pv' + v, mark: 'ostium', tol: 1.8, text: `Go back to the ${VEIN_NAMES[v]} vein and center the catheter exactly on its opening.`, done: `Centered on the ${VEIN_NAMES[v]} vein.` },
          { tool: 'pfa', kind: 'press', label: 'Touch up', needs: { route: 'pv' + v, mark: 'ostium', tol: 1.8 }, text: 'Fire to close the gap in the ring.', done: 'The ring is complete.' },
        ]);
        fix.push({ tool: 'pfa', kind: 'press', label: 'Check the rhythm', text: 'Check the rhythm again.', done: 'All four veins isolated: the rhythm is regular again.' });
        this.insert(fix); return true;
      }
      this.fx({ type: 'treated' });
    }
    void s; return false;
  }

  choose(optionId: string) {
    const s = this.step; if (!s || s.kind !== 'choice' || this.done) return;
    const o = s.options.find((x) => x.id === optionId); if (!o) return;
    if (o.ok) {
      this.note('info', `${o.label}: ${o.why}`);
      if (s.urgent && this.sx && this.sx.recognised == null) { this.sx.recognised = this.t; this.note('ok', `Recognized ${Math.round(this.t - this.sx.t0)} s after the alarm: ${this.surprise!.name.toLowerCase()}.`); }
      if (o.id === 'thinner') { this.d.clotGone = true; this.fx({ type: 'clot', value: false }); this.note('info', 'Three weeks of blood thinner: the clot has dissolved.'); }
      if (/^p\d+$/.test(o.id)) this.d.watchman.size = parseInt(o.id.slice(1), 10);
      this.advanceStep(); return;
    }
    this.bad(`${o.label}: ${o.why}`, 'opt:' + o.id);
    if (o.flag) { if (/^p\d+$/.test(o.id)) this.d.watchman.size = parseInt(o.id.slice(1), 10); this.flags.add(o.flag); this.advanceStep(); }   // the student goes ahead anyway; the consequence comes later
  }

  rotate(deg: number) {
    const s = this.step; if (!s || s.kind !== 'rotate' || this.done) return;
    if (!this.needTool(s)) return;
    this.d.clip.open = 1; this.d.clip.angle = Math.max(-90, Math.min(90, this.d.clip.angle + deg));
  }

  hint(): string { this.hints++; const s = this.step; this.note('info', 'Hint used.'); return s ? s.text : ''; }

  update(dt: number) {
    if (this.done) return;
    this.t += dt;
    const s = this.step; if (!s) return;
    // a surprise left too long counts as a complication: once for recognising it, once for the rescue
    const sx = this.sx, sp = this.surprise;
    if (sx && sp && sx.rescued == null) {
      const since = this.t - sx.t0;
      if (sx.recognised == null && since > RECOGNISE_S && !sx.lateRecognise) { sx.lateRecognise = true; this.complication(`Recognized too late (over ${RECOGNISE_S} s): ${LATE[sp.kind]}`, true); }
      if (since > RESCUE_S && !sx.lateRescue) { sx.lateRescue = true; this.complication(`The rescue took more than ${RESCUE_S} s: ${LATE[sp.kind]}`, true); }
    }
    if (this.holding && s.kind === 'hold') {
      this.hold += dt;
      if (s.gauge === 'suction' && this.suctionIsDrain()) {
        this.fluid = Math.max(0, this.fluid - dt / s.seconds); this.fx({ type: 'overlay', key: 'fluid', value: this.fluid });
        if (this.fluid <= 0) this.completeHold(s);
      } else if (s.gauge === 'suction') {
        // open surgery: clearing pooled blood or loose calcium from the field
        this.d.open.bleeding = Math.max(0, this.d.open.bleeding - dt / s.seconds);
        if (this.hold >= s.seconds) this.completeHold(s);
      }
      if (this.id === 'stent') this.d.stent = Math.min(1, this.hold / s.seconds);
      if (this.id === 'tavr') this.d.tavr = Math.min(1, this.hold / s.seconds);
      if (s.max && this.hold > s.max && !this.flags.has('over:' + this.i)) {
        this.flags.add('over:' + this.i);
        this.complication(this.id === 'stent' ? 'Over-inflated: the balloon tore the inner lining of the artery (dissection).' : 'Held far too long.', this.id === 'stent');
      }
    }
    // a tamponade caused by the tools keeps filling until it is drained
    if (this.flags.has('tamponade') && this.fluid < 0.8 && !(this.holding && s.kind === 'hold' && s.gauge === 'suction') && !this.flags.has('drained')) {
      this.fluid = Math.min(0.8, this.fluid + dt * 0.08); this.fx({ type: 'overlay', key: 'fluid', value: this.fluid });
    }
    // a 'place' step completes when the tip rests in the window
    if (s.kind === 'place') {
      this.still += dt;
      const tip = s.route === 'drain' ? this.d.needle : this.d.dev && this.d.dev.route === s.route ? this.d.dev.tip : null;
      if (tip != null && this.still > 0.35 && (!s.tool || this.tool === s.tool) && Math.abs(tip - this.geo.routes[s.route].marks[s.mark]) <= s.tol * this.mm) this.advanceStep();
    }
    this.force = Math.max(0, this.force - dt * 0.5);
  }

  /* ------------------------------------------------------------------ outputs */
  /** Where the active device tip is (heart frame) and its distance to the step's mark in mm (signed). */
  tipInfo(): { p: V3; t: V3; offMm: number | null; route: string } | null {
    const s = this.step;
    if (this.d.needle != null && (s?.tool === 'needle' || s?.tool === 'suction' || (s && 'route' in s && s.route === 'drain'))) {
      const r = this.geo.routes.drain; const a = at(r, this.d.needle);
      return { ...a, route: 'drain', offMm: (this.d.needle - r.marks.fluid) / this.mm };
    }
    const dv = this.d.dev; if (!dv) return null;
    const r = this.geo.routes[dv.route]; const a = at(r, dv.tip);
    const c = this.ctx(s);
    const mark = c && c.route === dv.route && r.marks[c.mark] != null ? r.marks[c.mark] : null;
    return { ...a, route: dv.route, offMm: mark == null ? null : (dv.tip - mark) / this.mm };
  }

  gauge(): { label: string; value: number } | null {
    const s = this.step; if (!s || s.kind !== 'hold') return null;
    const v = Math.min(1.2, this.hold / s.seconds);
    if (s.gauge === 'pressure') return { label: `${(v * 12).toFixed(1)} atm`, value: v };
    if (s.gauge === 'charge') return { label: `${Math.round(Math.min(1, v) * 100)} %`, value: v };
    if (!this.suctionIsDrain()) return { label: `${Math.round(Math.min(1, v) * 100)} % clear`, value: Math.min(1, v) };
    return { label: `${Math.round((1 - this.fluid) * 100)} % drained`, value: 1 - this.fluid };
  }
}
