// The session report, built ONLY from the event log and the physiology recording. Nothing is hardcoded:
// every number below is counted or measured from those two inputs. Feedback is formative, never a competence claim.
import type { Recording } from '../physiology/recorder';
import { PROCEDURES } from '../../procedures/defs';
import { REPORT_LABEL, type Numerics, type Scenario, type Stage, type SuiteEvent } from '../types';

export const REPORT_VERSION = 1;

export interface VitalSummary { min: number | null; max: number | null; mean: number | null; last: number | null }
export interface SuiteReport {
  v: typeof REPORT_VERSION;
  id: string;
  label: string;
  createdAt: string;       // ISO date of the session start
  durationS: number;
  scenario: { id: string; version: number; title: string; kind: string; setting: string; patient: string; medicalReviewStatus: string };
  seed: number;
  completion: 'complete' | 'aborted';
  stages: Stage[];
  interactions: { grabs: number; heldS: number; rotationDeg: number; inspected: string[]; monitorChecks: number; drops: number; returnedToTray: number };
  dialogue: { id: string; speaker: string; tier: number; t: number; text: string; speechFailed: boolean }[];
  vitals: Record<'hr' | 'sbp' | 'dbp' | 'map' | 'spo2' | 'etco2' | 'temp', VitalSummary>;
  finalOutcome: string;
  feedback: string[];
  timeline: { t: number; text: string; k: number }[];
  recording: Recording;
  events: SuiteEvent[];
  /** training tasks and assessment (added in schema v1; absent in reports saved before it) */
  tasks?: TaskSummary;
}

export interface TaskSummary {
  procedure: string;
  completed: { name: string; t: number }[];
  missed: string[];
  correct: number;
  incorrect: number;
  demonstrations: number;
  complications: { label: string; t: number; acknowledgedAfterS: number | null }[];
  mistakes: { t: number; text: string }[];
  assessment: { score: number; band: string; note: string };
}

/** The task lists the learner could do in this session (names match the logged steps). */
const CHEST_TASKS: [string, RegExp][] = [
  ['Cut the skin', /cut through the skin/], ['Cut down to the breastbone', /cut down to the breastbone/], ['Spread the breastbone', /spread the breastbone/],
  ['Lift the pericardium', /lifted the pericardium/], ['Open the pericardium', /opened the pericardium/],
];
const HEART_TASKS: [string, RegExp][] = [
  ...CHEST_TASKS, ['Open the left atrium', /opened the left atrium/], ['Identify the mitral valve', /identified the mitral valve/], ['Lift the back flap', /lifted the back flap/],
  ['Stitch 1', /stitch 1 of 3/], ['Stitch 2', /stitch 2 of 3/], ['Stitch 3', /stitch 3 of 3/], ['Seat the ring', /seated the annuloplasty ring/],
  ['Cut the stitch ends', /cut the stitch ends/], ['Saline test', /saline test/],
];
const PAD_TASKS: [string, RegExp][] = [['Incision', /^incision/], ['Hold the edge', /^held the edge/], ['Pad stitch 1', /^stitch 1 of 3$/], ['Pad stitch 2', /^stitch 2 of 3$/], ['Pad stitch 3', /^stitch 3 of 3$/], ['Cut the pad stitches', /^cut the suture ends/]];
const PREP_TASKS: [string, string][] = [['Cap', 'cap'], ['Mask', 'mask'], ['Hand rub', 'rub'], ['Gown', 'gown'], ['Gloves', 'gloves']];

/** Completed and missed tasks, correct and incorrect interactions, and a formative score, from the event log only. */
export function summariseTasks(ev: SuiteEvent[]): TaskSummary {
  const steps = ev.flatMap((e) => (e.type === 'skills.step' ? [{ s: e.payload.step, t: e.t }] : []));
  const heart = steps.some((x) => x.s.startsWith('heart:')), pad = steps.some((x) => !x.s.startsWith('heart:') && !x.s.startsWith('chest:'));
  const chest = steps.some((x) => x.s.startsWith('chest:')) || ev.some((e) => e.type === 'stage' && e.payload.to === 'ANATOMY_EXAM');
  const prepUsed = ev.some((e) => e.type === 'prep.don'), prepSkipped = ev.some((e) => e.type === 'prep.skip');
  const completed: { name: string; t: number }[] = []; const missed: string[] = [];
  const doList = (list: [string, RegExp][], pool: { s: string; t: number }[]) => { for (const [name, re] of list) { const hit = pool.find((x) => re.test(x.s)); if (hit) completed.push({ name, t: hit.t }); else missed.push(name); } };
  if (prepUsed || !prepSkipped) for (const [name, item] of PREP_TASKS) { const hit = ev.find((e) => e.type === 'prep.don' && e.payload.inOrder && e.payload.item === item); if (hit) completed.push({ name, t: hit.t }); else if (prepUsed) missed.push(name); }
  if (heart || ev.some((e) => e.type === 'stage' && e.payload.to === 'SKILLS')) {
    if (heart || !pad) doList(HEART_TASKS, steps.filter((x) => x.s.startsWith('heart:')).map((x) => ({ s: x.s.slice(7), t: x.t })));
    if (pad) doList(PAD_TASKS, steps.filter((x) => !x.s.startsWith('heart:') && !x.s.startsWith('chest:')));
  }
  // the WHO time-out before the first incision
  const tos = ev.filter((e) => e.type === 'timeout');
  if (tos.length) {
    const ok = !tos.some((e) => e.payload.skipped) && tos.filter((e) => !e.payload.skipped).length >= 5;
    if (ok) completed.push({ name: 'WHO time-out', t: tos[tos.length - 1].t }); else missed.push('WHO time-out');
  }
  // the examination: the chest opened with the instruments (steps skipped with the button count as missed)
  if (chest) doList(heart ? CHEST_TASKS.map(([n, re]) => [`${n} (examination)`, re] as [string, RegExp]) : CHEST_TASKS, steps.filter((x) => x.s.startsWith('chest:')).map((x) => ({ s: x.s.slice(7), t: x.t })));
  const wrongPicks = ev.filter((e) => e.type === 'skills.pick' && !e.payload.correct);
  const rightPicks = ev.filter((e) => e.type === 'skills.pick' && e.payload.correct).length;
  const errors = ev.filter((e): e is Extract<SuiteEvent, { type: 'skills.error' }> => e.type === 'skills.error');
  const prepWrong = ev.filter((e): e is Extract<SuiteEvent, { type: 'prep.don' }> => e.type === 'prep.don' && !e.payload.inOrder);
  const demos = ev.filter((e) => e.type === 'skills.demo').length;
  const comp = ev.filter((e): e is Extract<SuiteEvent, { type: 'complication' }> => e.type === 'complication');
  const complications = comp.filter((e) => e.payload.phase === 'start').map((s) => { const a = comp.find((e) => e.payload.phase === 'ack' && e.t >= s.t); return { label: s.payload.label, t: s.t, acknowledgedAfterS: a ? Math.round(a.t - s.t) : null }; });
  const mistakes = [
    ...wrongPicks.map((e) => ({ t: e.t, text: `Picked up the ${e.type === 'skills.pick' ? e.payload.tool : ''}, which the step did not need: check the step and the glowing ring on the tray.` })),
    ...errors.map((e) => ({ t: e.t, text: `${e.payload.step}: ${e.payload.kind}.` })),
    ...prepWrong.map((e) => ({ t: e.t, text: `Took the ${e.payload.item} out of order: cap, mask, hand rub, gown, then gloves.` })),
    ...complications.filter((c) => c.acknowledgedAfterS === null).map((c) => ({ t: c.t, text: `${c.label}: the monitor was not checked in time.` })),
  ].sort((a, b) => a.t - b.t);
  const total = completed.length + missed.length;
  const incorrect = wrongPicks.length + errors.length + prepWrong.length;
  const score = total ? Math.max(0, Math.min(100, Math.round((100 * completed.length) / total - 3 * incorrect - 5 * demos - (complications.some((c) => c.acknowledgedAfterS === null) ? 10 : 0)))) : 0;
  const band = !total ? 'No training tasks were attempted' : score >= 85 ? 'Steps followed well: repeat to build speed and accuracy' : score >= 60 ? 'Developing: repeat the steps you missed or found hard' : 'Early: repeat the session with the guidance on';
  const assessed = [...ev].reverse().find((e) => e.type === 'mode')?.payload.mode === 'assessment';
  const procedure0 = heart ? 'Mitral valve repair practice (educational, not medically reviewed)' : pad ? 'Instrument practice on a synthetic pad' : chest ? 'Opening the chest with the instruments and examining the heart (educational, not medically reviewed)' : 'Anatomy examination of the chest and heart';
  const procedure = assessed ? `${procedure0} — assessment mode (timed, no hints)` : procedure0;
  return { procedure, completed, missed, correct: steps.length + rightPicks + (ev.filter((e) => e.type === 'prep.don' && e.payload.inOrder).length), incorrect, demonstrations: demos, complications, mistakes,
    assessment: { score, band, note: 'A formative training score from this session’s steps and mistakes. It is not a measure of clinical competence.' } };
}

function summary(xs: Numerics[], k: keyof Omit<Numerics, 'rhythm' | 't'>): VitalSummary {
  const v = xs.map((x) => x[k]).filter((x): x is number => typeof x === 'number' && Number.isFinite(x));
  if (!v.length) return { min: null, max: null, mean: null, last: null };
  const r1 = (x: number) => Math.round(x * 10) / 10;
  return { min: r1(Math.min(...v)), max: r1(Math.max(...v)), mean: r1(v.reduce((a, b) => a + b, 0) / v.length), last: r1(v[v.length - 1]) };
}

/** Instrument actions in the surgical-skills task (incision, hold the edge, three stitches, cut). */
export const SKILL_ACTIONS = 6;
/** Steps that open the chest with the instruments (skin, down to the breastbone, spread, lift and open the pericardium). */
export const CHEST_ACTIONS = 5;
/** Actions in the heart operation (the chest opening, then: open the atrium, identify the valve, lift the flap, three stitches, seat the ring, cut, saline test). */
export const HEART_ACTIONS = CHEST_ACTIONS + 9;
const fmt = (s: number) => `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`;

export function buildReport(o: { id: string; createdAt: string; seed: number; scenario: Scenario; events: SuiteEvent[]; recording: Recording; endedAt: number }): SuiteReport {
  const ev = o.events;
  const stages: Stage[] = ['ENTRY'];
  for (const e of ev) if (e.type === 'stage') stages.push(e.payload.to);
  const aborted = ev.some((e) => e.type === 'session.abort');
  const grabs = ev.filter((e) => e.type === 'exam.grab').length;
  const releases = ev.filter((e): e is Extract<SuiteEvent, { type: 'exam.release' }> => e.type === 'exam.release');
  const heldS = Math.round(releases.reduce((a, e) => a + e.payload.heldS, 0) * 10) / 10;
  const rotationDeg = Math.round(ev.reduce((a, e) => a + (e.type === 'exam.rotate' ? Math.abs(e.payload.deg) : 0), 0));
  const inspected = [...new Set(ev.flatMap((e) => (e.type === 'exam.inspect' ? [e.payload.part] : [])))];
  const monitorChecks = ev.filter((e) => e.type === 'monitor.look').length;
  const drops = releases.filter((e) => e.payload.dropped).length;
  const returnedToTray = releases.filter((e) => e.payload.returnedToTray).length;
  const failed = new Set(ev.flatMap((e) => (e.type === 'dialogue.speechError' ? [e.payload.id] : [])));
  const dialogue = ev.flatMap((e) => (e.type === 'dialogue.line' ? [{ id: e.payload.id, speaker: e.payload.speaker, tier: e.payload.tier, t: e.t, text: e.payload.text, speechFailed: failed.has(e.payload.id) }] : []));
  const N = o.recording.numerics;
  const vitals = {
    hr: summary(N, 'hr'), sbp: summary(N, 'sbp'), dbp: summary(N, 'dbp'), map: summary(N, 'map'),
    spo2: summary(N, 'spo2'), etco2: summary(N, 'etco2'), temp: summary(N, 'temp'),
  };
  const last = N[N.length - 1];
  const stable = last && last.hr != null && last.hr >= 50 && last.hr <= 110 && last.spo2 != null && last.spo2 >= 94 && last.map >= 65;
  const finalOutcome = !last ? 'No physiology was recorded.' : stable
    ? `Patient stable at the end (simulated): ${last.rhythm}, HR ${last.hr}, BP ${last.sbp}/${last.dbp}, SpO₂ ${last.spo2}%.`
    : `Patient not within the stable range at the end (simulated): HR ${last.hr ?? '—'}, MAP ${last.map}, SpO₂ ${last.spo2 ?? '—'}%.`;

  const feedback: string[] = [];
  if (aborted) feedback.push('The session was stopped before the end; this is a partial report.');
  if (grabs === 0) feedback.push('The heart was not picked up. Next time, lift it out of the open chest to examine it from every side.');
  else feedback.push(`You held the heart ${grabs} time${grabs > 1 ? 's' : ''} for ${fmt(heldS)} and turned it through ${rotationDeg}° in total.`);
  if (grabs > 0 && rotationDeg < 180) feedback.push('Turn the heart further to see its back (posterior) surface as well as the front.');
  if (inspected.length) feedback.push(`Structures you identified: ${inspected.join(', ')}.`);
  else feedback.push('No structures were identified. Click (or point at) a part of the heart to name it.');
  feedback.push(monitorChecks > 0 ? `You checked the patient monitor ${monitorChecks} time${monitorChecks > 1 ? 's' : ''}.` : 'You did not check the patient monitor. Glance at it regularly, as the anaesthetist asked.');
  if (drops > 0) feedback.push(`The heart was released below table height ${drops} time${drops > 1 ? 's' : ''}; it was returned to the tray.`);

  const donned = ev.flatMap((e) => (e.type === 'prep.don' && e.payload.inOrder ? [e.payload.item] : []));
  const prepOutOfOrder = ev.filter((e) => e.type === 'prep.don' && !e.payload.inOrder).length;
  if (ev.some((e) => e.type === 'prep.skip')) feedback.push('Preparation was skipped (cap, mask, hand rub, gown and gloves were not practised).');
  else if (donned.length) feedback.push(`Preparation: ${donned.map((k) => (k === 'rub' ? 'hand rub' : k)).join(', ')} put on${donned.length === 5 ? ' (complete)' : ` (${donned.length} of 5)`}${prepOutOfOrder ? `; ${prepOutOfOrder} item${prepOutOfOrder > 1 ? 's' : ''} taken out of order` : ''}.`);
  const allSteps = ev.flatMap((e) => (e.type === 'skills.step' ? [e.payload.step] : []));
  const skillSteps = allSteps.filter((x) => !x.startsWith('heart:') && !x.startsWith('chest:')).length;
  const heartSteps = allSteps.filter((x) => x.startsWith('heart:')).length;
  const chestSteps = allSteps.filter((x) => x.startsWith('chest:')).length;
  // the heart workstation: operations started and finished there (their own debrief scores them)
  const stn = ev.flatMap((e) => (e.type === 'station' ? [e.payload.action] : []));
  if (stn.length) {
    const nm = (id: string) => (PROCEDURES as Record<string, { name: string }>)[id]?.name ?? id;
    const started = stn.filter((a) => a.startsWith('started: ')).map((a) => nm(a.slice(9))), finished = stn.filter((a) => a.startsWith('finished: ')).map((a) => nm(a.slice(10)));
    feedback.push(`Heart workstation: the heart was taken out of the chest${started.length ? `; operations started: ${[...new Set(started)].join(', ')}` : ''}${finished.length ? `; finished: ${[...new Set(finished)].join(', ')}` : ''}.`);
  }
  const tos = ev.filter((e) => e.type === 'timeout');
  if (tos.length) feedback.push(tos.some((e) => e.payload.skipped) ? `WHO time-out: skipped after ${tos.filter((e) => !e.payload.skipped).length} of 5 items.` : `WHO time-out: ${tos.length} of 5 items confirmed with the team.`);
  if (stages.includes('ANATOMY_EXAM')) feedback.push(`Opening the chest with the instruments: ${chestSteps} of ${CHEST_ACTIONS} steps done${chestSteps >= CHEST_ACTIONS ? ' (all of them)' : chestSteps ? ' (the rest opened with the skip button)' : ' (opened with the skip button)'}.`);
  const wrongPicks = ev.filter((e) => e.type === 'skills.pick' && !e.payload.correct).length;
  if (stages.includes('SKILLS')) {
    feedback.push(`Surgical skills on the practice pad: ${skillSteps} of ${SKILL_ACTIONS} instrument actions done${skillSteps >= SKILL_ACTIONS ? ' (all of them)' : ''}.`);
    if (heartSteps) feedback.push(`Heart operation (mitral valve repair practice, educational): ${heartSteps} of ${HEART_ACTIONS} steps done.`);
    const errors = ev.flatMap((e) => (e.type === 'skills.error' ? [e.payload.kind] : []));
    const demos = ev.filter((e) => e.type === 'skills.demo').length;
    if (errors.length) feedback.push(`Interactions that did not achieve the step: ${errors.length} (${[...new Set(errors)].join(', ')}).`);
    if (demos) feedback.push(`The surgeon demonstrated ${demos} step${demos > 1 ? 's' : ''} for you.`);
    feedback.push(wrongPicks ? `You picked up an instrument the step did not need ${wrongPicks} time${wrongPicks > 1 ? 's' : ''}. Check the step before reaching for the tray.` : 'You always picked up the instrument the step asked for.');
  }

  const comp = ev.filter((e): e is Extract<SuiteEvent, { type: 'complication' }> => e.type === 'complication');
  const cStart = comp.find((e) => e.payload.phase === 'start'), cAck = comp.find((e) => e.payload.phase === 'ack');
  if (cStart) feedback.push(cAck ? `Simulated complication: ${cStart.payload.label.toLowerCase()} at ${fmt(cStart.t)}. You checked the monitor after ${Math.round(cAck.t - cStart.t)} s.` : `Simulated complication: ${cStart.payload.label.toLowerCase()} at ${fmt(cStart.t)}. The monitor was not checked in time: keep watching it during the operation.`);

  const timeline = ev.flatMap((e, k) => {
    const item = (text: string) => [{ t: e.t, text, k }];
    switch (e.type) {
      case 'stage': return item(`Stage: ${e.payload.to.replace(/_/g, ' ').toLowerCase()}`);
      case 'exam.grab': return item('Picked up the heart');
      case 'exam.release': return item(e.payload.dropped ? 'Released the heart below table height' : 'Put the heart back on the tray');
      case 'exam.inspect': return item(`Identified: ${e.payload.part}`);
      case 'monitor.look': return item('Checked the monitor');
      case 'prep.don': return item(e.payload.inOrder ? `Put on: ${e.payload.item}` : `Took the ${e.payload.item} out of order`);
      case 'prep.skip': return item('Preparation skipped');
      case 'skills.pick': return item(`Picked up the ${e.payload.tool}${e.payload.correct ? '' : ' (not the one the step needed)'}`);
      case 'skills.step': return item(`Done: ${e.payload.step} (${e.payload.tool})`);
      case 'skills.error': return item(`Not achieved (${e.payload.step}): ${e.payload.kind}`);
      case 'skills.demo': return item(`The surgeon demonstrated: ${e.payload.step}`);
      case 'complication': return item(e.payload.phase === 'start' ? `Complication: ${e.payload.label}` : e.payload.phase === 'ack' ? 'Complication acknowledged (monitor checked)' : e.payload.phase === 'missed' ? 'Complication not acknowledged in time' : `Resolved: ${e.payload.label}`);
      case 'session.abort': return item('Session stopped');
      case 'session.pause': return item('Paused');
      case 'session.resume': return item('Resumed');
      default: return [];
    }
  });

  return {
    v: REPORT_VERSION, id: o.id, label: REPORT_LABEL, createdAt: o.createdAt, durationS: Math.round(o.endedAt * 10) / 10,
    scenario: { id: o.scenario.id, version: o.scenario.version, title: o.scenario.title, kind: o.scenario.kind, setting: o.scenario.setting,
      patient: `${o.scenario.patient.label}, ${o.scenario.patient.age} ${o.scenario.patient.sex}`, medicalReviewStatus: o.scenario.medicalReviewStatus },
    seed: o.seed, completion: aborted ? 'aborted' : 'complete', stages,
    interactions: { grabs, heldS, rotationDeg, inspected, monitorChecks, drops, returnedToTray },
    dialogue, vitals, finalOutcome, feedback, timeline, recording: o.recording, events: ev, tasks: summariseTasks(ev),
  };
}

/** Trend rows for CSV export (time, HR, SBP, DBP, MAP, SpO₂, EtCO₂, temperature). */
export function trendRows(r: SuiteReport): unknown[][] {
  return r.recording.numerics.map((n) => [n.t, n.hr, n.sbp, n.dbp, n.map, n.spo2, n.etco2, n.temp, n.rhythm]);
}
