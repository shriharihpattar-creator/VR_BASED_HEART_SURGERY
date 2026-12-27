import { PHONE } from './device';
import { create } from 'zustand';
import { CASES, CONDITIONS, TREATMENT_FOR, TREATMENT_WHY, TREATMENTS, DIAGNOSES, scoreCase, type ConditionId, type DiagnosisId, type TreatmentId } from '../engine/conditions';
import { engine } from '../engine/engine';
import { heartAudio } from '../engine/audio';
import { bus } from './bus';
import type { SliceId } from '../heart/HeartSim';
import { SCENES } from '../data/scenes';
import { DEFAULT_LAYERS, type LayerKey } from '../body/BodyScene';
import { OPEN_SURGERY, PROCEDURES, TOOLS, type ToolId } from '../procedures/defs';
import { ProcedureRun, type Effect, type LogItem } from '../procedures/runtime';
import { SURPRISE_FOR } from '../procedures/surprises';
import { session } from '../procedures/session';
import { AssessmentRecorder } from '../assessment/recorder';
import { ActionLogger, apply } from '../replay/drive';
import type { Action } from '../replay/types';
import { assess } from '../assessment/scoring';
import type { Assessment } from '../assessment/types';
import { saveAttempt, saveQuiz, type AttemptComfort } from './attempts';
import { useComfort } from '../vr/comfort';
import { storyFor, type SeededCase } from '../training/cases';
import { frameStats } from '../vr/frameStats';
import { world } from './world';
import { pickQuestions, questionsForPart, TOPICS, type Question, type QuizTopic } from '../data/quiz';

export type Screen = 'start' | 'sim';
export type Space = 'body' | 'heart';
/** A picked part, as shown in the details card. */
export interface PickInfo { name: string; system: string; text: string | null; groups: string[]; kind: 'layer' | 'vessel' | 'heart'; inner?: boolean; at: [number, number, number] }
export type ViewKey = 'xray' | 'slice' | 'elec' | 'flow' | 'labels' | 'cut' | 'explode';
export type Speed = 0.25 | 1 | 2;
export type TrainMode = 'learn' | 'practice' | 'exam';

export interface CaseState {
  k: DiagnosisId;
  tm: TrainMode;
  /** Practising one procedure directly (no diagnosis step). */
  direct: boolean;
  stage: 'explore' | 'diag' | 'treat' | 'proc' | 'done';
  t0: number; hints: number; wrongD: number; wrongT: number; tDiag: number;
  firstDiag: DiagnosisId | null;
  treatment: TreatmentId | null;
  events: LogItem[];
  score?: number; total?: number; solved?: boolean;
  /** Objective metrics and domain scores for the hands-on part (training feedback, not clinically validated). */
  assessment?: Assessment;
  /** A surprise complication may happen during the procedure. */
  surprise?: boolean;
  /** Seed the case was generated from, when it was (saved with the replay log). */
  seed?: number;
  /** Seeded cases: level 1-3, time limit (s), this patient's story, and why the adaptive picker chose it. */
  level?: number; timeLimit?: number | null; story?: string; reason?: string; timedOut?: boolean;
  /** Fast Motion Sickness rating (0-20) given before the case, if any. */
  fmsPre?: number | null;
  /** Key of the saved attempt (to add the after-case rating). */
  attemptId?: number | null;
  comfort?: AttemptComfort;
}

/** What the UI shows of the running procedure (refreshed about 12 times a second). */
export interface ProcSnap {
  id: TreatmentId; name: string; i: number; n: number; done: boolean;
  kind: string; text: string; tool: ToolId | null; held: ToolId | null;
  label: string | null; question: string | null; options: { id: string; label: string }[];
  holding: boolean; gauge: { label: string; value: number } | null; force: number;
  offMm: number | null; tol: number | null; angle: number | null; moving: boolean;
  target: string | null; targets: string[]; showGuide: boolean; wrong: number; complications: number;
  /** A surprise emergency in progress: seconds since the alarm, whether it has been recognised (then its name). */
  alarm: { secs: number; recognised: boolean; name: string; why: string } | null; urgent: boolean;
  /** Marks of the current cut/stitch step that light up as a guide; risky alternates (shown orange in Learn). */
  guidePts: string[]; riskyPts: string[]; ptsLeft: number; act: 'cut' | 'stitch' | 'remove' | null;
}

export interface QuizState { title: string; topic: string; qs: Question[]; i: number; picked: number | null; correct: number; wrong: string[]; done: boolean }

interface AppState {
  screen: Screen;
  view: Record<ViewKey, boolean>;
  /** Which slice: free (from the camera) or a standard echo view, and how far it has been moved (mm). */
  sliceView: SliceId; sliceMm: number;
  setSliceView: (id: SliceId) => void; setSliceMm: (mm: number) => void;
  /** A guided scene in progress: which one and which step. */
  scene: { id: string; i: number } | null;
  startScene: (id: string) => void; sceneStep: (delta: number) => void; endScene: () => void;
  inside: string | null;
  tour: boolean;
  hr: number; speed: Speed; paused: boolean; sound: boolean;
  cond: ConditionId; treated: boolean; fxStent: number;
  /** Clot in the left atrial appendage dissolved by blood thinner. */
  clotGone: boolean;
  /** A clot reached the brain during the case. */
  stroke: boolean;
  mode: 'explore' | 'case'; cs: CaseState | null;
  proc: ProcSnap | null;
  msg: { t: string; b: string };
  sheet: null | 'help' | 'credits' | 'settings' | 'debrief' | 'newcase' | 'quiz' | 'progress' | 'tools';
  /** The instrument shown in the tool card sheet. */
  toolCard: ToolId | null; openToolCard: (id: ToolId) => void;
  quiz: QuizState | null;
  /** Step of the 3-step guide being shown (null when closed). */
  guide: number | null;
  quality: 'auto' | 'high' | 'quest';
  xr: boolean;
  /** The heart is on the Surgical Suite's heart workstation: operations, X-ray, slices and going inside live there now. */
  station: boolean;
  space: Space;
  layers: Record<LayerKey, boolean>;
  /** Body view: every system at once (see-through muscles and skin, brain shown). */
  seeThrough: boolean;
  pick: PickInfo | null;

  go(screen: Screen): void;
  /** A short message that floats over the landing page (it has no message panel). */
  toast: { t: string; b: string; id: number } | null;
  notify(t: string, b: string): void;
  /** The landing page has scrolled past its opening: the 3D view is hidden, so it stops drawing. */
  landingCovered: boolean;
  /** The dark opening (or the dark end) of the starting page is on screen. */
  landingDark: boolean;
  /** Which part of the opening's story is showing: 0 the heart, 1 see-through, 2 close up. */
  landingAct: number;
  /** The landing page shows a still picture instead of drawing the live heart (slow GPU or network). */
  landingStill: boolean;
  /** Loading the 3D heart: progress 0..1 (null = unknown size), error text, and a counter that retries. */
  heartLoad: { state: 'loading' | 'ready' | 'error'; progress: number | null; error?: string; attempt: number };
  retryHeart(): void;
  /** The Attending Coach panel is open (shortcut H). */
  coach: boolean;
  setCoach(on: boolean): void;
  /** Landing page: the section in the middle of the screen (for the top bar), and the live heart's distance. */
  landingSection: string;
  setSpace(s: Space): void;
  toggleLayer(k: LayerKey): void;
  setPick(p: PickInfo | null): void;
  toggleView(k: ViewKey): void;
  setMsg(t: string, b: string): void;
  setHr(delta: number): void;
  setSpeed(s: Speed): void;
  togglePause(): void;
  restart(): void;
  toggleSound(): void;
  setCond(c: ConditionId): void;
  startCase(tm?: TrainMode, k?: DiagnosisId, seeded?: SeededCase): void;
  practise(id: TreatmentId, opts?: { surprise?: boolean }): void;
  /** Practice and exam cases may include a surprise complication (remembered in this browser). */
  surprises: boolean; setSurprises(on: boolean): void;
  hint(): void;
  openDiagnosis(): void;
  diagnose(id: DiagnosisId): void;
  treat(id: TreatmentId): void;
  exitCase(): void;
  setSheet(s: AppState['sheet']): void;
  setQuality(q: AppState['quality']): void;
  // procedure controls
  pickTool(t: ToolId): void;
  putBackTool(): void;
  clickTarget(id: string): void;
  holdAction(on: boolean): void;
  pressAction(): void;
  chooseOption(id: string): void;
  turn(deg: number): void;
  syncProc(): void;
  // quizzes
  startQuiz(topic: QuizTopic | 'all'): void;
  quizPart(): void;
  answerQuiz(i: number): void;
  nextQuiz(): void;
  closeQuiz(): void;
  setGuide(step: number | null): void;
}

const heartState = () => {
  const s = useApp.getState();
  return { cond: s.cond, treated: s.treated, hr: s.hr, speed: s.speed, paused: s.paused };
};

function savedQuality(): 'auto' | 'high' | 'quest' {
  try { const q = localStorage.getItem('cv.quality'); if (q === 'high' || q === 'quest' || q === 'auto') return q; } catch { /* storage blocked */ }
  return 'auto';
}
const lc = (t: string) => t[0].toLowerCase() + t.slice(1);
const caseSeconds = (cs: CaseState) => (performance.now() - cs.t0) / 1000;
const logCase = (cs: CaseState, kind: LogItem['kind'], text: string) => cs.events.push({ t: caseSeconds(cs), kind, text });

function resetOverlays(c: ConditionId) {
  engine.hemo.ov = { fluid: c === 'tamp' ? 1 : 0, coronary: false, block: false, paced: false, bypass: false, arrest: false };
}

/** Turn procedure effects into physiology, sound and messages. */
function onEffect(e: Effect) {
  const st = useApp.getState(); const cs = st.cs;
  switch (e.type) {
    case 'overlay': (engine.hemo.ov as unknown as Record<string, number | boolean>)[e.key] = e.value; break;
    case 'treated': {
      if (!cs) break;
      // in an exam the student may perform a treatment that does not fit: then the patient does not improve
      if (cs.treatment && TREATMENT_FOR[cs.treatment] !== cs.k) { logCase(cs, 'info', 'The patient did not improve.'); break; }
      useApp.setState({ cond: cs.k, treated: true, fxStent: cs.k === 'mi' ? 0.0001 : 0 });
      engine.reset(heartState());
      break;
    }
    case 'cond': useApp.setState({ cond: e.cond, treated: false }); engine.reset(heartState()); break;
    case 'shock': heartAudio.zap(); bus.emit({ type: 'flash', color: '#ffffff' }); break;
    case 'pulse': heartAudio.zap(); bus.emit({ type: 'flash', color: '#5ac8fa' }); break;   // an ablation pulse
    case 'clot': useApp.setState({ clotGone: !e.value }); break;
    case 'stroke': useApp.setState({ stroke: true }); break;
    case 'face': { const geo = session.geo; if (geo) bus.emit({ type: 'faceHeart', n: geo.targets[e.site + 'Open'].n! }); break; }
    case 'open': {
      // open surgery: a fixed cut shows the work area through the incision; the heart turns so the incision faces you
      const sim = world.sim, geo = session.geo; if (!sim || !geo) break;
      sim.openPlane = e.site ? geo.openPlanes[e.site] : null;
      useApp.setState({ view: { ...st.view, slice: !!e.site, xray: false } });
      if (e.site) bus.emit({ type: 'faceHeart', n: geo.targets[e.site + 'Open'].n! });
      break;
    }
    case 'say': st.setMsg(e.title, e.body); break;
    case 'alarm': heartAudio.alarm(); bus.emit({ type: 'flash', color: '#ff3b30' }); break;
  }
}

function snap(run: ProcedureRun, cs: CaseState | null): ProcSnap {
  const s = run.step; const ti = run.tipInfo();
  const ctx = run.ctx(s);
  const tol = s && (s.kind === 'place' ? s.tol : (s.kind === 'hold' || s.kind === 'press') && s.needs ? s.needs.tol : s.kind === 'hold' && s.at ? 3.5 : null);
  // the zones to show: every target of this procedure (open surgery: only the current step's), plus the marks of the current cut or stitch step
  const pts = s?.kind === 'points' ? [...s.pts.filter((p) => !run.d.open.marks[p]), ...Object.entries(s.risky ?? {}).filter(([, r]) => !run.d.open.marks[r.slot]).map(([k]) => k)] : [];
  const guide = s?.kind === 'points' ? (s.order ? s.pts.filter((p) => !run.d.open.marks[p]).slice(0, 1) : s.pts.filter((p) => !run.d.open.marks[p])) : [];
  const targets = [...new Set([...run.steps.filter((x, k) => x.kind === 'target' && (!OPEN_SURGERY.has(run.id) || k === run.i)).map((x) => (x as { target: string }).target), ...pts])];
  return {
    id: run.id, name: run.name, i: Math.min(run.i, run.steps.length - 1), n: run.steps.length, done: run.done,
    kind: s?.kind ?? 'done', text: s?.text ?? '', tool: s?.tool ?? null, held: run.tool,
    label: s && (s.kind === 'hold' || s.kind === 'press' || s.kind === 'rotate') ? s.label : null,
    question: s?.kind === 'choice' ? s.question : null,
    options: s?.kind === 'choice' ? s.options.map((o) => ({ id: o.id, label: o.label })) : [],
    holding: run.holding, gauge: run.gauge(), force: run.force,
    offMm: ctx && ti && ti.route === ctx.route ? ti.offMm : null, tol: tol ?? null,
    angle: s?.kind === 'rotate' ? run.d.clip.angle : null,
    moving: !!ctx, target: s?.kind === 'target' ? s.target : null, targets, guidePts: guide,
    riskyPts: s?.kind === 'points' ? Object.keys(s.risky ?? {}) : [],
    ptsLeft: s?.kind === 'points' ? s.pts.filter((p) => !run.d.open.marks[p]).length : 0, act: s?.kind === 'points' ? s.act : null,
    showGuide: !cs || cs.tm === 'learn' || (cs.tm === 'practice' && guideFor === run.i),
    wrong: run.wrong, complications: run.complications,
    alarm: run.sx && run.sx.rescued == null && run.surprise ? { secs: Math.max(0, Math.floor(run.t - run.sx.t0)), recognised: run.sx.recognised != null, name: run.surprise.name, why: run.surprise.why } : null,
    urgent: !!s?.urgent,
  };
}
/** Seeded cases with a time limit: the case ends (not solved) when time runs out. */
let caseTimer = 0;
function stopCaseTimer() { if (caseTimer) { clearInterval(caseTimer); caseTimer = 0; } }
function startCaseTimer() {
  stopCaseTimer();
  caseTimer = window.setInterval(() => {
    const cs = useApp.getState().cs;
    if (!cs || cs.stage === 'done' || !cs.timeLimit) { stopCaseTimer(); return; }
    if (caseSeconds(cs) < cs.timeLimit) return;
    stopCaseTimer();
    useApp.setState({ cs: { ...cs, timedOut: true } }); logCase(useApp.getState().cs!, 'complication', `Time limit reached (${Math.round(cs.timeLimit / 60)} min): the case ends.`);
    finishCase();
  }, 1000);
}

/** Apply an input to the running procedure through the action logger (so it can be replayed). */
function drive(x: Exclude<Action, { a: 'frames' }>) {
  const run = session.run; if (!run) return;
  if (session.log) session.log.act(x); else apply(run, x);
}
/** Practice mode: a hint lights up the guide for the current step only. */
let guideFor = -1;

function finishCase() {
  const st = useApp.getState(); const cs = st.cs; const run = session.run; if (!cs) return;
  const total = caseSeconds(cs);
  const solved = !cs.timedOut && !!run?.solved && !!cs.treatment && TREATMENT_FOR[cs.treatment] === cs.k;
  stopCaseTimer();
  const learn = cs.tm === 'learn';
  const score = scoreCase({
    wrongDiagnoses: cs.wrongD, wrongTreatments: cs.wrongT, hints: learn ? 0 : cs.hints + (run?.hints ?? 0),
    secondsToDiagnosis: cs.direct ? 0 : cs.tDiag, wrongActions: run?.wrong ?? 0, complications: run?.complications ?? 0, solved,
  });
  const events = [...cs.events, ...(run?.log ?? []).map((l) => ({ ...l, t: l.t + session.offset }))].sort((a, b) => a.t - b.t);
  const assessment = run && session.rec ? assess(session.rec.finish(run)) : undefined;
  const replayLog = run && session.log ? session.log.log() : undefined;
  session.rec = null;
  useApp.setState({ cs: { ...cs, stage: 'done', score, total, solved, events, assessment }, sheet: 'debrief' });
  st.setMsg(solved ? `Done. Score ${score}/100` : `Case over. Score ${score}/100`, solved ? TREATMENT_WHY[cs.treatment!] : `The patient had ${lc(CONDITIONS[cs.k].name)}. ${TREATMENT_WHY[CASES[cs.k].treat]}`);
  const cf = useComfort.getState(); const fr = frameStats.attemptSummary();
  const comfort: AttemptComfort = { fmsPre: cs.fmsPre ?? null, fmsPost: null, vignette: cf.vignette, seated: cf.seated, snapDeg: cf.snapDeg, vr: st.xr,
    frames: fr ? { p50: fr.p50, p95: fr.p95, fps: fr.fps, targetHz: fr.targetHz, slowShare: fr.slowShare } : null };
  void saveAttempt({
    date: new Date().toISOString(), mode: cs.tm, condition: cs.k, conditionName: CONDITIONS[cs.k].name,
    diagnosis: cs.direct ? '' : (DIAGNOSES.find(([d]) => d === cs.firstDiag)?.[1] ?? ''), diagnosisCorrect: cs.direct || cs.firstDiag === cs.k,
    treatment: TREATMENTS.find(([t]) => t === cs.treatment)?.[1] ?? '', treatmentCorrect: cs.wrongT === 0 && !!cs.treatment && TREATMENT_FOR[cs.treatment] === cs.k,
    wrongDiagnoses: cs.wrongD, wrongTreatments: cs.wrongT, wrongActions: run?.wrong ?? 0, complications: run?.complications ?? 0,
    hints: cs.hints + (run?.hints ?? 0), secondsToDiagnosis: Math.round(cs.tDiag), totalSeconds: Math.round(total), solved, score,
    procedure: run?.id, assessment, replay: replayLog, comfort, seed: cs.seed, level: cs.level, timedOut: !!cs.timedOut,
  }).then((id) => { const c = useApp.getState().cs; if (c && c.stage === 'done') useApp.setState({ cs: { ...c, attemptId: id, comfort } }); });
}

function startProcedure(id: TreatmentId) {
  session.ensureProcedures();
  const st = useApp.getState(); const cs = st.cs; const geo = session.geo; if (!cs || !geo) return;
  session.offset = caseSeconds(cs); guideFor = -1;
  session.run = new ProcedureRun(id, geo, onEffect, { fluid: engine.ov.fluid, surprise: cs.surprise ? SURPRISE_FOR[id] : undefined });
  session.rec = new AssessmentRecorder(session.run);
  frameStats.resetAttempt();
  session.log = new ActionLogger(session.run, { seed: cs.seed ?? null, surprise: cs.surprise ? SURPRISE_FOR[id]?.kind ?? null : null, fluid: engine.ov.fluid, source: 'student' });
  useApp.setState({ cs: { ...cs, stage: 'proc', treatment: id } });
  if (st.inside) bus.emit({ type: 'outside' });
  // catheters are watched through the X-ray view; open-chest and external tools on the closed heart
  useApp.setState({ view: { ...useApp.getState().view, xray: PROCEDURES[id].kind === 'catheter', slice: false, cut: false, explode: false, labels: cs.tm === 'learn' && PROCEDURES[id].kind !== 'catheter' && !OPEN_SURGERY.has(id) } });
  bus.emit({ type: 'homePose' });
  // at the theatre's workstation the chest is already open and the heart is on its stand: that first step is done
  if (st.station && OPEN_SURGERY.has(id)) { drive({ a: 'pick', target: 'retractor' }); drive({ a: 'click', target: 'sternum' }); drive({ a: 'putBack' }); }
  st.syncProc();
  st.setMsg(PROCEDURES[id].name, `${PROCEDURES[id].summary} ${session.run.step!.text}`);
}

/** What each echo view shows (title, one-paragraph explanation). */
export const SLICE_INFO: Record<Exclude<SliceId, 'free'>, [string, string]> = {
  a4c: ['Four-chamber view', 'Cut from the tip of the heart up through both valves between the atria and ventricles: all four chambers at once, the septum down the middle, the mitral and tricuspid valves opening and closing. Echo uses this view from below the left nipple.'],
  plax: ['Long-axis view', 'Cut along the left ventricle through the mitral and aortic valves: blood comes in from the left atrium and leaves through the aortic valve, with the right ventricle in front. Echo uses this view from beside the breastbone.'],
  saxMid: ['Short-axis view', 'Cut across the ventricles halfway down, seen from the tip: the thick round left ventricle with its papillary muscles, and the thin crescent of the right ventricle wrapped around it.'],
  saxAv: ['Short axis at the valves', 'Cut across the top of the heart at the aortic valve, seen from below: the valve\'s three cusps in the middle, with the atria behind it and the right ventricle\'s outflow in front.'],
};

/** Show the current step of the guided scene: space, views, echo slice or a turn towards a part, and the caption. */
function showStep() {
  const st = useApp.getState(); const sc = st.scene; if (!sc) return;
  const step = SCENES.find((x) => x.id === sc.id)!.steps[sc.i];
  const space = step.space ?? 'heart';
  if (st.space !== space) st.setSpace(space);
  if (st.inside) bus.emit({ type: 'outside' });
  useApp.setState({ view: { xray: false, slice: false, cut: false, explode: false, elec: false, flow: true, labels: false, ...step.view } });
  if (step.slice) { useApp.setState({ sliceView: step.slice, sliceMm: 0 }); bus.emit({ type: 'slicePreset', id: step.slice }); }
  else if (space === 'heart') bus.emit({ type: 'facePart', key: step.face ?? 'front', zoom: step.zoom ?? 1 });
  st.setMsg(step.t, step.b);
}

export const useApp = create<AppState>((set, get) => ({
  screen: 'start',
  view: { xray: false, slice: false, elec: false, flow: true, labels: false, cut: false, explode: false }, sliceView: 'free', sliceMm: 0, scene: null,
  inside: null, tour: false,
  hr: 72, speed: 1, paused: false, sound: false,
  cond: 'normal', treated: false, fxStent: 0, clotGone: false, stroke: false,
  mode: 'explore', cs: null, proc: null,
  msg: { t: 'The body', b: 'Drag to turn, scroll to zoom. Click any muscle, bone, organ or vessel for details. Pick what to show along the top, or click the heart to open it.' },
  sheet: null, quality: savedQuality(), xr: false, station: false, quiz: null, guide: null, toolCard: null,
  openToolCard: (id) => { useApp.setState({ toolCard: id }); useApp.getState().setSheet('tools'); },
  space: 'body', layers: { ...DEFAULT_LAYERS }, seeThrough: false, pick: null,

  go: (screen) => set({ screen, ...(screen === 'start' ? {} : { toast: null, landingCovered: false }) }),
  toast: null, landingCovered: false, landingDark: true, landingAct: 0, landingStill: PHONE, landingSection: 'top',
  coach: false, setCoach: (on) => set({ coach: on }),
  heartLoad: { state: 'loading', progress: null, attempt: 0 },
  retryHeart: () => set({ heartLoad: { state: 'loading', progress: null, attempt: get().heartLoad.attempt + 1 } }),
  notify: (t, b) => set({ toast: { t, b, id: performance.now() } }),
  setSpace: (space) => {
    if (space === get().space) return;
    if (space === 'body' && get().inside) bus.emit({ type: 'outside' });
    set({ space, pick: null });
    if (get().proc) return;
    if (space === 'heart') get().setMsg('The heart', 'Drag to turn, scroll to zoom, click any part.');
    else get().setMsg('The body', 'Drag to turn, scroll to zoom. Click any muscle, bone, organ or vessel for details. Pick what to show along the top, or click the heart to open it.');
  },
  toggleLayer: (k) => set({ layers: { ...get().layers, [k]: !get().layers[k] } }),
  setPick: (pick) => set({ pick }),
  startScene: (id) => { set({ scene: { id, i: 0 }, pick: null }); showStep(); },
  sceneStep: (delta) => {
    const sc = get().scene; if (!sc) return;
    const steps = SCENES.find((x) => x.id === sc.id)!.steps;
    const i = Math.max(0, Math.min(steps.length - 1, sc.i + delta)); if (i === sc.i) return;
    set({ scene: { id: sc.id, i } }); showStep();
  },
  endScene: () => { if (!get().scene) return; set({ scene: null, view: { ...get().view, xray: false, slice: false, cut: false, elec: false, labels: false } }); get().setMsg('Guided scenes', 'Pick another scene, or explore on your own.'); },
  setMsg: (t, b) => set({ msg: { t, b } }),
  toggleView: (k) => {
    const on = !get().view[k];
    // the slice and the cutaway are two ways of opening the heart: one at a time
    set({ view: { ...get().view, [k]: on, ...(on && k === 'slice' ? { cut: false } : {}), ...(on && k === 'cut' ? { slice: false } : {}) } });
    if (on && k === 'slice') {
      // in VR the slice starts as the four-chamber view, fixed to the heart; on the laptop it starts square to the camera
      if (get().xr && !get().proc) { get().setSliceView('a4c'); return; }
      set({ sliceView: 'free', sliceMm: 0 }); bus.emit({ type: 'slicePreset', id: 'free' }); bus.emit({ type: 'sliceFromCamera' });
    }
    if (on && k === 'cut') bus.emit({ type: 'cutFromCamera' });
    if (on && k === 'explode') set({ view: { ...get().view, labels: true } });
    if (!on || get().proc) return;
    if (k === 'xray') get().setMsg('X-ray', 'The outer wall turns to glass. Blue chambers carry low-oxygen blood, red chambers carry oxygen-rich blood.');
    if (k === 'slice') get().setMsg('Slice', 'W and S move the cut, A, D, Q and E turn it. Or pick an echo view: four-chamber, long axis or short axis.');
    if (k === 'explode') get().setMsg('Exploded view', 'The four chambers and the great vessels move apart so you can see how they fit together, with the valves left in the middle where they sit. Press U again to put the heart back together.');
    if (k === 'cut') get().setMsg('Cutaway', 'A window cut in the front wall shows the chambers and valves working while the rest of the heart stays whole. Turn the heart: the window stays where it is.');
    if (k === 'elec') get().setMsg('Electrical system', 'Each beat starts at the SA node at the top of the right atrium, spreads over the atria, pauses at the AV node, then races down the septum and through the ventricles.');
    if (k === 'labels') get().setMsg('Labels', 'The main parts are named. Valve labels appear when you can see inside the heart.');
  },
  setHr: (d) => { const hr = Math.min(180, Math.max(40, get().hr + d)); set({ hr }); get().setMsg('Heart rate', `Base rate set to ${hr} bpm. Watch the monitor: at fast rates the heart has less time to fill, so each beat pumps less blood and cardiac output rises only a little.`); },
  setSpeed: (speed) => { set({ speed }); get().setMsg('Speed', speed === 1 ? 'Normal speed.' : speed < 1 ? 'Slow motion: a quarter of normal speed.' : 'Fast: twice normal speed.'); },
  setSliceView: (id) => {
    set({ view: { ...get().view, slice: true, cut: false }, sliceView: id, sliceMm: 0 });
    bus.emit({ type: 'slicePreset', id });
    if (id === 'free') { bus.emit({ type: 'sliceFromCamera' }); return; }
    if (!get().proc) get().setMsg(...SLICE_INFO[id]);
  },
  setSliceMm: (mm) => { set({ sliceMm: mm }); bus.emit({ type: 'sliceSet', mm }); },
  togglePause: () => set({ paused: !get().paused }),
  restart: () => { engine.reset(heartState()); set({ paused: false }); },
  toggleSound: () => { const on = !get().sound; if (on) heartAudio.enable(); else heartAudio.disable(); set({ sound: on }); },
  setCond: (c) => {
    engine.miLevel = 1;
    session.run = null; session.rec = null; session.log = null;
    if (world.sim) world.sim.openPlane = null;
    set({ cond: c, treated: false, fxStent: 0, clotGone: false, stroke: false, proc: null });
    resetOverlays(c);
    engine.reset(heartState());
    if (get().mode === 'explore') get().setMsg(CONDITIONS[c].name, CONDITIONS[c].info);
  },
  startCase: (tm, k0, sc) => {
    set({ scene: null });
    const mode = tm ?? get().cs?.tm ?? 'practice';
    const keys = Object.keys(CASES) as DiagnosisId[];
    let k = sc ? sc.condition : k0 ?? keys[Math.floor(Math.random() * keys.length)];
    const prev = get().cs?.k;
    if (!k0 && !sc && prev) while (k === prev) k = keys[Math.floor(Math.random() * keys.length)];
    if (sc) set({ hr: sc.sinusRate });
    set({ mode: 'case', sheet: null, cs: { k, tm: mode, direct: false, stage: 'explore', t0: performance.now(), hints: 0, wrongD: 0, wrongT: 0, tDiag: 0, firstDiag: null, treatment: null, events: [],
      surprise: mode !== 'learn' && (sc ? sc.surprise : get().surprises),
      ...(sc ? { seed: sc.seed, level: sc.level, timeLimit: mode === 'learn' ? null : sc.timeLimit, story: storyFor(sc), reason: sc.reason } : {}) } });
    startCaseTimer();
    get().setCond(k);
    set({ view: { ...get().view, xray: false, slice: false, cut: false, explode: false, labels: mode === 'learn' } });
    if (get().inside) bus.emit({ type: 'outside' });
    // the case is about the heart: lift it out of the body (Diagnose lives in the heart view)
    if (get().space !== 'heart') get().setSpace('heart');
    const cs = get().cs!; logCase(cs, 'info', `Case started (${mode}).`);
    const how = mode === 'exam' ? 'Exam: no hints, and the condition is revealed only at the end.' : mode === 'learn' ? 'Learn: hints are free and every step is guided.' : 'Practice: hints are on request and each costs points.';
    const lim = cs.timeLimit ? ` Time limit: ${Math.round(cs.timeLimit / 60)} min.` : '';
    get().setMsg('New case', `${cs.story ?? CASES[k].story} Explore the heart, then press Diagnose. ${how}${lim}`);
  },
  surprises: (() => { try { return localStorage.getItem('cv.surprises') !== '0'; } catch { return true; } })(),
  setSurprises: (on) => { set({ surprises: on }); try { localStorage.setItem('cv.surprises', on ? '1' : '0'); } catch { /* storage blocked */ } },
  practise: (id, opts) => {
    const k = TREATMENT_FOR[id];
    set({ scene: null });
    set({ mode: 'case', sheet: null, cs: { k, tm: 'learn', direct: true, stage: 'explore', t0: performance.now(), hints: 0, wrongD: 0, wrongT: 0, tDiag: 0, firstDiag: k, treatment: null, events: [], surprise: !!opts?.surprise && !!SURPRISE_FOR[id] } });
    get().setCond(k);
    if (get().space !== 'heart') get().setSpace('heart');
    logCase(get().cs!, 'info', `Practicing: ${lc(PROCEDURES[id].name)} for ${lc(CONDITIONS[k].name)}.`);
    startProcedure(id);
  },
  hint: () => {
    const cs = get().cs; if (!cs || cs.stage === 'done') return;
    if (cs.tm === 'exam') { get().setMsg('No hints in the exam', 'Use every view, the monitor and the body to decide.'); return; }
    if (cs.stage === 'proc' && session.run) {
      const run = session.run; const txt = run.step?.text ?? ''; guideFor = run.i;
      drive({ a: 'hint', free: cs.tm === 'learn' ? 1 : 0 }); // free in Learn
      set({ cs: { ...cs } }); get().syncProc();
      get().setMsg(`Hint for step ${run.i + 1}`, `${txt} The target is lit up${cs.tm === 'practice' ? ' (this hint costs points)' : ''}.`);
      return;
    }
    const h = CASES[cs.k].hints[Math.min(cs.hints, 1)];
    set({ cs: { ...cs, hints: cs.hints + 1 } }); logCase(cs, 'info', `Hint ${cs.hints + 1} used.`);
    get().setMsg(`Hint ${cs.hints + 1}`, h);
  },
  openDiagnosis: () => { const cs = get().cs; if (!cs || cs.stage !== 'explore') return; set({ cs: { ...cs, stage: 'diag' } }); get().setMsg('Diagnose', 'What is wrong with this heart?'); },
  diagnose: (id) => {
    const cs = get().cs; if (!cs || cs.stage !== 'diag') return;
    const first = cs.firstDiag ?? id;
    const name = DIAGNOSES.find(([d]) => d === id)![1];
    if (cs.tm === 'exam') {
      // recorded silently: the condition is revealed only in the debrief
      const ok = id === cs.k;
      logCase(cs, ok ? 'ok' : 'wrong', `Diagnosis: ${name}.`);
      set({ cs: { ...cs, stage: 'treat', firstDiag: first, wrongD: ok ? 0 : 1, tDiag: caseSeconds(cs) } });
      get().setMsg('Diagnosis recorded', 'Now choose the treatment and perform it.');
      return;
    }
    if (id === cs.k) {
      logCase(cs, 'ok', `Diagnosis: ${name}.`);
      set({ cs: { ...cs, stage: 'treat', firstDiag: first, tDiag: caseSeconds(cs) } });
      get().setMsg('Correct diagnosis', `${CONDITIONS[cs.k].name}. ${CONDITIONS[cs.k].info} Now choose the treatment.`);
    } else {
      const wrongD = cs.wrongD + 1; logCase(cs, 'wrong', `Diagnosis: ${name} (not right).`);
      set({ cs: { ...cs, wrongD, firstDiag: first } });
      get().setMsg('Not quite', `Look again. ${CASES[cs.k].hints[Math.min(wrongD - 1, 1)]}`);
    }
  },
  treat: (id) => {
    const cs = get().cs; if (!cs || cs.stage !== 'treat') return;
    const right = CASES[cs.k].treat === id;
    const name = TREATMENTS.find(([t]) => t === id)![1];
    if (!right && cs.tm !== 'exam') {
      set({ cs: { ...cs, wrongT: cs.wrongT + 1 } }); logCase(cs, 'wrong', `Treatment: ${name} (does not fit).`);
      get().setMsg('Wrong treatment', `${TREATMENT_WHY[id]} That does not fix this problem.`);
      return;
    }
    logCase(cs, right ? 'ok' : 'wrong', `Treatment: ${name}.`);
    if (!right) set({ cs: { ...cs, wrongT: cs.wrongT + 1 } });
    startProcedure(id);
  },
  exitCase: () => { stopCaseTimer(); if (get().cs?.seed != null) set({ hr: 72 }); session.run = null; session.rec = null; session.log = null; set({ mode: 'explore', cs: null, proc: null, sheet: null }); get().setCond('normal'); },
  // a sheet and the welcome guide never stack: opening a sheet puts the guide away (it comes back on a later visit)
  setSheet: (sheet) => set(sheet && get().guide !== null ? { sheet, guide: null } : { sheet }),
  setQuality: (quality) => { set({ quality }); try { localStorage.setItem('cv.quality', quality); } catch { /* storage blocked */ } },

  pickTool: (t) => {
    const run = session.run; if (!run || run.done) return;
    drive({ a: 'pick', target: t });
    if (run.step?.tool === t && !run.wrong) get().setMsg(TOOLS[t].name, `${TOOLS[t].how} ${run.step.text}`);
    else if (run.step?.tool === t) get().setMsg(TOOLS[t].name, run.step.text);
    get().syncProc();
  },
  clickTarget: (id) => { drive({ a: 'click', target: id }); get().syncProc(); },
  putBackTool: () => { drive({ a: 'putBack' }); get().syncProc(); },
  holdAction: (on) => { const run = session.run; if (!run) return; drive({ a: on ? 'holdStart' : 'holdEnd' }); get().syncProc(); },
  pressAction: () => { drive({ a: 'press' }); get().syncProc(); },
  chooseOption: (id) => { drive({ a: 'choose', target: id }); get().syncProc(); },
  turn: (deg) => { drive({ a: 'rotate', v: deg }); get().syncProc(); },
  startQuiz: (topic) => {
    const qs = pickQuestions(topic, 8);
    const title = topic === 'all' ? 'Mixed quiz' : `${TOPICS.find(([t]) => t === topic)![1]} quiz`;
    set({ quiz: { title, topic, qs, i: 0, picked: null, correct: 0, wrong: [], done: false }, sheet: get().xr ? get().sheet : 'quiz' });
    get().setMsg(title, qs[0].q);
  },
  quizPart: () => {
    const p = get().pick; if (!p) return;
    const qs = questionsForPart(p.name, p.system);
    if (!qs.length) { get().setMsg('No questions yet', `There are no quiz questions about the ${p.name.toLowerCase()} yet. Try a topic quiz from Training.`); return; }
    set({ quiz: { title: `Quiz: ${p.name}`, topic: 'part:' + p.name, qs, i: 0, picked: null, correct: 0, wrong: [], done: false }, sheet: get().xr ? get().sheet : 'quiz' });
    get().setMsg(`Quiz: ${p.name}`, qs[0].q);
  },
  answerQuiz: (i) => {
    const qz = get().quiz; if (!qz || qz.done || qz.picked != null) return;
    const q = qz.qs[qz.i]; const ok = i === q.answer;
    set({ quiz: { ...qz, picked: i, correct: qz.correct + (ok ? 1 : 0), wrong: ok ? qz.wrong : [...qz.wrong, q.q] } });
    get().setMsg(ok ? 'Right' : `Not quite: ${q.options[q.answer]}`, q.why);
  },
  nextQuiz: () => {
    const qz = get().quiz; if (!qz || qz.picked == null) return;
    if (qz.i + 1 < qz.qs.length) { set({ quiz: { ...qz, i: qz.i + 1, picked: null } }); get().setMsg(qz.title, qz.qs[qz.i + 1].q); return; }
    set({ quiz: { ...qz, done: true } });
    get().setMsg(`${qz.title}: ${qz.correct} of ${qz.qs.length}`, qz.correct === qz.qs.length ? 'All correct.' : 'Your result is saved in Progress. Try again to see different questions.');
    void saveQuiz({ date: new Date().toISOString(), topic: qz.title, total: qz.qs.length, correct: qz.correct, wrong: qz.wrong });
  },
  closeQuiz: () => {
    set({ quiz: null, sheet: get().sheet === 'quiz' ? null : get().sheet });
    if (!get().proc && get().mode === 'explore') get().setMsg(get().space === 'heart' ? 'The heart' : 'The body', 'Quiz closed. Your finished quizzes are in Progress.');
  },
  setGuide: (guide) => {
    set({ guide });
    if (guide === null) { try { localStorage.setItem('cv.guide.done', '1'); } catch { /* storage may be blocked */ } }
  },
  syncProc: () => {
    const run = session.run; const cs = get().cs;
    if (!run) { if (get().proc) set({ proc: null }); return; }
    set({ proc: snap(run, cs) });
    if (run.done && cs && cs.stage === 'proc') finishCase();
  },
}));

export const getHeartState = heartState;
