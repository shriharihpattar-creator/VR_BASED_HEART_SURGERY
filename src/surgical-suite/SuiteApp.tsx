// CARDIOVERSE Surgical Suite (Phase 1 vertical slice): the theatre shell, the patient monitor driven by the physiology
// worker, the examination heart, the team's voice with subtitles, and a report built from what was recorded.
// Lazy-loaded; while it is open the main simulator canvas is unmounted (one WebGL context on the Quest).
import { LIGHT } from '../app/device';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { XR, IfInSessionMode } from '@react-three/xr';
import * as THREE from 'three';
import { ArrowLeft, Glasses, Lock, Mic, MicOff, Move, Pause, Play, Square, Volume2, VolumeX, HeartPulse } from 'lucide-react';
import { parseCommand, recognitionAvailable, startListening } from './audio/listen';
import { voiceSettings } from './audio/voice';
import { create } from 'zustand';
import { useView } from './station/station';

/** Audio controls: mute (subtitles only) and the voice volume. */
const useAudioCtl = create<{ muted: boolean; volume: number; set: (p: { muted?: boolean; volume?: number }) => void }>((set) => ({
  muted: false, volume: 1,
  set: (p) => { if (p.muted !== undefined) voiceSettings.muted = p.muted; if (p.volume !== undefined) voiceSettings.volume = p.volume; if (p.muted) { try { window.speechSynthesis?.cancel(); } catch { /* ignore */ } } set(p); },
}));
import { xrStore } from '../vr/xrStore';
import { useVRSupport } from '../vr/useVRSupport';
import { SceneBoundary, ContextGuard } from '../ui/Recover';
import { Panel3D, Button3D } from '../vr/ui3d';
import { Theatre } from './environment/Theatre';
import { PostFX } from './environment/PostFX';
import { Team, TEAM_COLLIDERS } from './characters/Team';
import { DesktopNav, XRNav, nav, walkIn, stepTo } from './environment/Navigation';
import { rowFor } from './procedures/realismMatrix';
import type { Variant } from './environment/theatre';
import { Monitor3D, lookAtMonitor } from './monitoring/Monitor3D';
import { ExamHeart } from './anatomy/ExamHeart';
import { TIMEOUT_ITEMS } from './dialogue/timeout';
import { HeartStation, XrayScreen, setStation } from './station/HeartStation';
import { loaded } from '../ui/curtain';
import { teamCue } from './characters/teamCue';
import { stationRequest, sceneReady } from './station/stationRequest';
import { useApp } from '../app/store';
import { bus } from '../app/bus';
import { HeartWorkbench, InfoCard } from '../ui/SimScreen';
import { PartCard } from '../ui/PartCard';
import { CoachPanel } from '../coach/CoachPanel';
import { ProcRail, ToolTray, ImagingCards, StrokeBanner, NewCaseSheet, Debrief } from '../ui/ProcUI';
import { Instruments, useSkills, stepsFor, skillsDone, INSTRUMENT_NAME, examHeart, pressStep, CHEST_STEPS, cutPoint, SPREAD_AT, PERI_MARK, voiceRequest } from './procedures/Instruments';
import { Patient } from './anatomy/Patient';
import { AnatomyLayers, useAnatomy, LEVELS } from './anatomy/AnatomyLayers';
import { PrepStation } from './procedures/PrepStation';
import { PREP_NAME } from './app/store';
import { PREP_ORDER } from './types';
import { useFirstPerson, GownBody } from '../vr/gloves';
import { ReportView } from './reporting/ReportView';
import { physio, useSuite } from './app/store';
import { SCENARIOS } from './scenarios';
import { LABEL, type Stage } from './types';

const params = () => (typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams());
/** Environment from the realism matrix; ?variant=hybrid|cardiac overrides it (for previews and the benchmark). */
function variantFor(kind: ReturnType<typeof rowFor>['kind']): Variant {
  const v = params().get('variant'); return v === 'hybrid' || v === 'cardiac' ? v : rowFor(kind).environment;
}
/** Khronos PBR Neutral by default (keeps tissue and steel close to their true colour); ?tm=agx to compare. */
function toneMapping() { return params().get('tm') === 'agx' ? THREE.AgXToneMapping : THREE.NeutralToneMapping; }

const STAGE_NAME: Partial<Record<Stage, string>> = {
  ENTRY: 'Cardiac theatre', TEAM_BRIEFING: 'Team briefing', PREP_CAP_MASK: 'Preparation: cap and mask', SCRUB: 'Preparation: hand rub', GOWN_GLOVE: 'Preparation: gown and gloves', SCENARIO_SELECT: 'Choose a scenario', ANATOMY_EXAM: 'Anatomy examination', SKILLS: 'Surgical instruments',
  COMPLETE: 'Complete', ABORTED: 'Stopped', REPORT: 'Report',
};

/** Test hook: window.__suite.project(x, y, z) → CSS pixel position of a world point (used by the E2E tests). */
function ProbeHook() {
  const { camera, gl, scene } = useThree();
  const get = useThree((t) => t.get), set = useThree((t) => t.set);
  useEffect(() => {
    const w = window as unknown as { __suite?: Record<string, unknown> };
    w.__suite = w.__suite ?? {};
    // scene cost of the last frame and what is loaded (dev HUD, benchmark and E2E tests read this)
    w.__suite.stats = () => ({ calls: gl.info.render.calls, triangles: gl.info.render.triangles, geometries: gl.info.memory.geometries, textures: gl.info.memory.textures,
      team: (scene.getObjectByName('team')?.children.length ?? 0), eye: camera.getWorldPosition(new THREE.Vector3()).toArray().map((x) => Math.round(x * 100) / 100) });
    w.__suite.scene = scene;
    // test hook: the canvas's own state (an E2E test swaps the orbit controls the way a late mount or leaving VR does)
    w.__suite.three = { camera: () => get().camera, controls: () => get().controls, setControls: (c: unknown) => set({ controls: c as never }) };
    w.__suite.chestPoint = (name: string, u = 0.5) => (name === 'spread' ? SPREAD_AT : name === 'phold' ? PERI_MARK : cutPoint(name as 'skin', u)).toArray();
    // test hook: render one frame from another viewpoint and return it as a JPEG data URL (does not move the learner)
    w.__suite.snap = (eye: number[], target: number[], fov = 30) => {
      const c = new THREE.PerspectiveCamera(fov, gl.domElement.width / gl.domElement.height, 0.01, 50);
      c.position.fromArray(eye); c.lookAt(new THREE.Vector3().fromArray(target)); scene.updateMatrixWorld(true);
      gl.render(scene, c); return gl.domElement.toDataURL('image/jpeg', 0.9);
    };
    w.__suite.objectPos = (name: string) => { const o = scene.getObjectByName(name); return o ? o.getWorldPosition(new THREE.Vector3()).toArray() : null; };
    w.__suite.project = (x: number, y: number, z: number) => { const v = new THREE.Vector3(x, y, z).project(camera); const r = gl.domElement.getBoundingClientRect(); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]; };
  }, [camera, gl, scene, get, set]);
  return null;
}

/** Straight to the heart workstation from anywhere before it (the preparation and the time-out are logged as skipped). */
function goOperate() {
  const S = () => useSuite.getState();
  if (S().stage === 'ENTRY') { walkIn(); S().enter(); }
  window.setTimeout(() => {
    if (['TEAM_BRIEFING', 'PREP_CAP_MASK', 'SCRUB', 'GOWN_GLOVE'].includes(S().stage)) S().skipPrep();
    if (S().stage === 'SCENARIO_SELECT') { S().chooseScenario(SCENARIOS[0]); S().go('ANATOMY_EXAM'); }
    window.setTimeout(() => { if (S().stage !== 'ANATOMY_EXAM' && S().stage !== 'SKILLS') return; S().skipTimeout(); useAnatomy.getState().set(LEVELS.length - 1); useFirstPerson.getState().set({ gloves: true, gown: true }); setStation(true); }, 700);
  }, S().stage === 'ENTRY' ? 100 : 400);
}
const canOperate = (st: Stage) => !['REPORT', 'COMPLETE', 'ABORTED'].includes(st);

/** In VR: the current stage, its main action and the latest subtitle on panels beside the tray. */
function XRStagePanel() {
  const s = useSuite();
  useSkills((k) => k.step + k.mode);
  useAnatomy((a) => a.level);
  const muted = useAudioCtl((a) => a.muted);
  const action = stageAction(s.stage);
  const alt = stageAlt(s.stage);
  return (
    <group position={s.stage === 'ENTRY' ? [-2.45, 1.38, 4.5] : [0.35, 1.45, -0.5]} rotation-y={s.stage === 'ENTRY' ? -0.27 : -1.05}>
      <Panel3D w={0.5} h={0.3} eyebrow="Educational simulation" title={STAGE_NAME[s.stage] ?? s.stage} body={stageText(s.stage)}>
        {action && <Button3D label={action.label} primary w={alt ? 0.22 : 0.24} position={[alt ? -0.12 : 0, -0.11, 0.004]} onPress={action.run} name="xr-stage-action" />}
        {alt && <Button3D label={alt.label} w={0.22} position={[0.12, -0.11, 0.004]} onPress={alt.run} name="xr-stage-alt" />}
        {canOperate(s.stage) && <Button3D label="Go to the operation" primary w={0.24} position={[-0.12, -0.19, 0.004]} onPress={goOperate} name="xr-operate" />}
        <Button3D label={muted ? 'Voices on' : 'Mute voices'} w={0.16} position={[0.13, -0.19, 0.004]} onPress={() => useAudioCtl.getState().set({ muted: !useAudioCtl.getState().muted })} name="xr-mute" />
      </Panel3D>
      {s.subtitle && <group position={[0.62, 0.55, -0.35]} rotation-y={-0.6}><Panel3D w={0.7} h={0.12} eyebrow={s.subtitle.name} body={s.subtitle.text} /></group>}
    </group>
  );
}

function stageText(st: Stage): string {
  switch (st) {
    case 'ENTRY': return 'You are in the scrub area outside the cardiac theatre. Walk in to join a supervised training simulation; the team speaks, and subtitles are always on.';
    case 'TEAM_BRIEFING': return 'Listen to the team. The anaesthetist will ask you to check the monitor. Then get ready at the preparation trolley.';
    case 'PREP_CAP_MASK': return 'At the preparation trolley (behind you, on your right): take the cap, then the mask.';
    case 'SCRUB': return 'Clean your hands: take the alcohol hand rub.';
    case 'GOWN_GLOVE': return 'Put on the sterile gown, then the sterile gloves.';
    case 'SCENARIO_SELECT': return 'Today: a simulated patient on the operating table, with the monitor connected. Examine the heart in the open chest, practise with the instruments, or do the guided heart operation (educational, not medically reviewed).';
    case 'ANATOMY_EXAM': { if (timeoutActive(st)) return 'Before the first incision the team does the WHO time-out. Listen to each team member, then confirm the item.'; const l = useAnatomy.getState().level; const k = useSkills.getState(); const cs = CHEST_STEPS[k.step]; return l < LEVELS.length - 1 ? `Open the chest with the instruments, layer by layer (now: ${LEVELS[l].toLowerCase()}). ${cs ? `Step ${k.step + 1} of ${CHEST_STEPS.length}: ${cs.text}` : ''}` : 'The heart, inside its opened pericardium. Lift it out to examine it, turn it and name its chambers and vessels; let go and it returns. It beats with the patient on the monitor.'; }
    case 'SKILLS': { const k = useSkills.getState(); const S = stepsFor(k.mode); if (k.mode === 'chest') return 'Choose the practice pad or the heart operation.'; if (timeoutActive(st)) return 'Before the first incision the team does the WHO time-out. Listen to each team member, then confirm the item.'; return skillsDone(k) ? (k.mode === 'heart' ? 'Heart operation done. Finish to see your report, or go back to the practice pad.' : 'All steps done on the practice pad. Next: the heart operation, or Finish.') : `${k.mode === 'heart' ? 'Heart operation' : 'Practice pad'}, step ${k.step + 1} of ${S.length}: ${S[k.step].text}`; }
    default: return '';
  }
}

/** The WHO time-out is under way on this stage (the examination, or the heart operation). */
function timeoutActive(st: Stage) {
  const to = useSuite.getState().timeout;
  return !!to && !to.done && (st === 'ANATOMY_EXAM' || (st === 'SKILLS' && useSkills.getState().mode === 'heart'));
}

/** The second choice on a stage: the instruments task (from the scenario choice, or after the examination). */
function stageAlt(st: Stage): { label: string; run: () => void } | null {
  if (timeoutActive(st)) return { label: 'Skip the time-out', run: () => useSuite.getState().skipTimeout() };
  if (st === 'TEAM_BRIEFING') return { label: 'Skip preparation', run: () => useSuite.getState().skipPrep() };
  if (st === 'SCENARIO_SELECT') return { label: 'Surgical instruments', run: () => { useSuite.getState().chooseScenario(SCENARIOS[0]); useSuite.getState().go('SKILLS'); } };
  if (st === 'ANATOMY_EXAM') return useAnatomy.getState().level > 0 && useAnatomy.getState().level < LEVELS.length - 1
    ? { label: 'Close a layer', run: () => useAnatomy.getState().set(useAnatomy.getState().level - 1) }
    : { label: 'Next: instruments', run: () => useSuite.getState().go('SKILLS') };
  if (st === 'SKILLS') return useSkills.getState().mode === 'pad'
    ? { label: 'Heart operation', run: () => useSkills.getState().reset('heart') }
    : { label: 'Practice pad', run: () => useSkills.getState().reset('pad') };
  return null;
}

function stageAction(st: Stage): { label: string; run: () => void } | null {
  const s = useSuite.getState();
  if (timeoutActive(st)) return { label: 'Confirm', run: () => useSuite.getState().confirmTimeout() };
  switch (st) {
    case 'ENTRY': return { label: 'Enter the theatre', run: () => { walkIn(); useSuite.getState().enter(); } };
    case 'TEAM_BRIEFING': return { label: 'Get ready', run: () => useSuite.getState().go('PREP_CAP_MASK') };
    case 'SCENARIO_SELECT': return { label: 'Start the examination', run: () => { s.chooseScenario(SCENARIOS[0]); useSuite.getState().go('ANATOMY_EXAM'); } };
    case 'ANATOMY_EXAM': return useAnatomy.getState().level < LEVELS.length - 1
      ? { label: 'Skip: open the next layer without the instruments', run: () => useAnatomy.getState().set(useAnatomy.getState().level + 1) }
      : { label: 'Finish the examination', run: () => useSuite.getState().finish() };
    case 'SKILLS': { const k = useSkills.getState(); const cur = stepsFor(k.mode)[k.step]; return cur?.act === 'press' ? { label: cur.label ?? 'Continue', run: () => pressStep('mouse') } : { label: 'Finish', run: () => useSuite.getState().finish() }; }
    default: return null;
  }
}

/** Escalating hints in the examination: highlight the heart after 20 s without picking it up, then a spoken hint. */
/** The simulated complication's timeline (twice a second). */
function useComplicationClock() {
  useEffect(() => { const id = setInterval(() => useSuite.getState().tickComplication(), 500); return () => clearInterval(id); }, []);
}

/** Assessment mode: the time since the task began (simulation clock). */
function AssessmentClock() {
  const s = useSuite();
  const t0 = [...s.events].reverse().find((e) => e.type === 'stage' && (e.payload.to === 'ANATOMY_EXAM' || e.payload.to === 'SKILLS'))?.t ?? 0;
  const d = Math.max(0, Math.floor(physio.t - t0));
  return <p className="mt-2 text-[13px] font-semibold text-[#111]" aria-live="off">Assessment mode · {String(Math.floor(d / 60)).padStart(2, '0')}:{String(d % 60).padStart(2, '0')}</p>;
}

function useHints() {
  const stage = useSuite((s) => s.stage);
  useEffect(() => {
    if (stage !== 'ANATOMY_EXAM' || useSuite.getState().mode === 'assessment') return;   // (and not while the heart is on the workstation: see below)
    let t0 = physio.t; let step = 0;
    const id = setInterval(() => {
      const s = useSuite.getState(); if (s.heldOnce || s.paused || useApp.getState().station) return;
      if (useAnatomy.getState().level < LEVELS.length - 1) { t0 = physio.t; return; }   // hints start once the heart is exposed
      const dt = physio.t - t0;
      if (step === 0 && dt > 20) { step = 1; useSuite.setState({ highlight: 'heart' }); }
      if (step === 1 && dt > 35) { step = 2; s.sayLine('exam.hint.grab'); }
    }, 1000);
    return () => clearInterval(id);
  }, [stage]);
}

/** On-screen joystick (desktop and touch): push to walk, push sideways to turn. */
function Joystick() {
  const [k, setK] = useState({ x: 0, y: 0 });
  const base = useRef<HTMLDivElement>(null);
  const set = (x: number, y: number) => { nav.joy.x = x; nav.joy.y = y; setK({ x, y }); };
  const move = (e: React.PointerEvent) => {
    const r = base.current!.getBoundingClientRect(); const R = r.width / 2;
    let dx = (e.clientX - r.left - R) / R, dy = (e.clientY - r.top - R) / R; const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; }
    set(dx, -dy);
  };
  return (
    <div ref={base} className="pointer-events-auto fixed bottom-6 right-6 z-30 h-28 w-28 touch-none select-none rounded-full border border-[#e6e8eb] bg-white/80 shadow-[0_10px_30px_-18px_rgba(16,18,22,0.5)]"
      role="application" aria-label="Walk: drag the knob (or use W A S D and the arrow keys)"
      onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture(e.pointerId); move(e); }} onPointerMove={(e) => { if (e.buttons) move(e); }}
      onPointerUp={() => set(0, 0)} onPointerCancel={() => set(0, 0)}>
      <div className="pointer-events-none absolute left-1/2 top-1/2 h-11 w-11 rounded-full bg-[#111] shadow" style={{ transform: `translate(calc(-50% + ${k.x * 36}px), calc(-50% + ${-k.y * 36}px))` }} />
      <span className="pointer-events-none absolute inset-x-0 -top-5 text-center text-[11px] font-semibold text-[#5d626b]">Walk</span>
    </div>
  );
}

/** One button for the view during an operation: steady (the default), or free to move with the joystick and the mouse. */
function ViewButton() {
  const free = useView((v) => v.free);
  return (
    <>
      <button className={`pill pointer-events-auto fixed right-6 z-30 border shadow-[0_10px_30px_-18px_rgba(16,18,22,0.5)] ${free ? 'bottom-[172px] border-[#111] bg-[#111] text-white max-md:!bottom-auto max-md:!right-4 max-md:!top-16' : 'bottom-4 border-[#e6e8eb] !bg-white/95 max-md:!bottom-auto max-md:!right-4 max-md:!top-16'}`} aria-pressed={free}
        onClick={() => useView.setState({ free: !free })} title={free ? 'Go back to the heart and hold the view still' : 'Look around: joystick, drag and scroll'}>
        {free ? <><Lock size={15} aria-hidden /> Keep view steady</> : <><Move size={15} aria-hidden /> Move view</>}
      </button>
      {free && <Joystick />}
    </>
  );
}

/** Voice requests: ask the scrub nurse for an instrument, confirm time-out items, check the monitor (where the browser
 *  offers speech recognition). */
function VoiceButton() {
  const [on, setOn] = useState(false); const [err, setErr] = useState<string | null>(null);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);
  if (!recognitionAvailable()) return null;
  const handle = (text: string) => {
    const c = parseCommand(text); const st = useSuite.getState();
    if (!c) { st.log({ type: 'voice', payload: { heard: text.slice(0, 80), action: 'not understood' } }); return; }
    if (c.kind === 'tool') {
      if (st.timeout && !st.timeout.done && useSkills.getState().mode !== 'pad') { st.log({ type: 'voice', payload: { heard: text.slice(0, 80), action: 'waits for the time-out' } }); return; }
      voiceRequest.tool = c.tool; st.sayLine(`give.${c.tool}`);
      st.log({ type: 'voice', payload: { heard: text.slice(0, 80), action: `asked for the ${INSTRUMENT_NAME[c.tool]}` } });
    } else if (c.kind === 'confirm') { if (st.timeout && !st.timeout.done) { st.confirmTimeout(); st.log({ type: 'voice', payload: { heard: text.slice(0, 80), action: 'confirmed a time-out item' } }); } }
    else { lookAtMonitor('voice'); st.log({ type: 'voice', payload: { heard: text.slice(0, 80), action: 'checked the monitor' } }); }
  };
  const toggle = () => {
    if (on) { stop.current?.(); stop.current = null; setOn(false); return; }
    setErr(null); stop.current = startListening(handle, (v, e) => { setOn(v); if (e) setErr(e === 'not-allowed' ? 'Microphone blocked' : 'Voice unavailable'); });
  };
  return (
    <button className={`pointer-events-auto flex h-11 items-center gap-2 rounded-full border px-3 text-[13px] font-semibold ${on ? 'border-[#ce1126] bg-[#fff1f2] text-[#ce1126]' : 'border-[#e6e8eb] bg-white/95 text-[#111]'}`}
      onClick={toggle} aria-pressed={on} title="Say an instrument's name to ask the scrub nurse for it; 'confirmed' in the time-out; 'monitor' to check the monitor">
      {on ? <Mic size={16} aria-hidden /> : <MicOff size={16} aria-hidden />}<span className="max-md:sr-only">{err ?? (on ? 'Listening' : 'Voice')}</span>
    </button>
  );
}

function AudioControls() {
  const a = useAudioCtl();
  return (
    <div className="pointer-events-auto flex items-center gap-1 rounded-full border border-[#e6e8eb] bg-white/95 px-2 py-1" role="group" aria-label="Audio">
      <button className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-[#f2f3f5]" onClick={() => a.set({ muted: !a.muted })} aria-label={a.muted ? 'Turn the voices on' : 'Mute the voices (subtitles stay)'} aria-pressed={a.muted}>
        {a.muted ? <VolumeX size={16} aria-hidden /> : <Volume2 size={16} aria-hidden />}
      </button>
      <input type="range" min={0} max={1} step={0.1} value={a.volume} onChange={(e) => a.set({ volume: Number(e.target.value) })} aria-label="Voice volume" className="w-20 max-md:hidden" disabled={a.muted} />
    </div>
  );
}

/** Where the learner is in the whole visit. */
const JOURNEY: [string, Stage[]][] = [['Meet the team', ['ENTRY', 'TEAM_BRIEFING']], ['Get ready', ['PREP_CAP_MASK', 'SCRUB', 'GOWN_GLOVE', 'SCENARIO_SELECT']], ['Operate', ['ANATOMY_EXAM', 'SKILLS']], ['Results', ['COMPLETE', 'SIGN_OUT', 'REPORT']]];
function Journey({ stage, station }: { stage: Stage; station: boolean }) {
  const at = station ? 2 : JOURNEY.findIndex(([, l]) => l.includes(stage)); if (at < 0) return null;
  return (
    <ol className="pointer-events-auto hidden items-center gap-3 rounded-full border border-[#e6e8eb] bg-white/95 px-4 py-2 text-[12px] min-[1360px]:flex" aria-label="Your progress">
      {JOURNEY.map(([n], i) => (
        <li key={n} aria-current={i === at ? 'step' : undefined} className={`flex items-center gap-1.5 transition-colors duration-300 ${i === at ? 'font-semibold text-[#111]' : i < at ? 'text-[#1f7a45]' : 'text-[#6b7079]'}`}>
          <span className={`h-1.5 rounded-full transition-all duration-500 ${i === at ? 'w-4 bg-[#ce1126]' : i < at ? 'w-1.5 bg-[#1f7a45]' : 'w-1.5 bg-[#cfd3d9]'}`} />{n}
        </li>
      ))}
    </ol>
  );
}

function Overlay({ onExit }: { onExit: () => void }) {
  const s = useSuite();
  const vr = useVRSupport();
  const action = stageAction(s.stage);
  const lvl = useAnatomy((a) => a.level);
  const alt = stageAlt(s.stage);
  const k = useSkills();
  const sc = SCENARIOS[0];
  const exam = s.stage === 'ANATOMY_EXAM';
  const held = s.events.filter((e) => e.type === 'exam.grab').length;
  const named = new Set(s.events.flatMap((e) => (e.type === 'exam.inspect' ? [e.payload.part] : []))).size;
  const canStop = !['ENTRY', 'REPORT', 'COMPLETE', 'ABORTED'].includes(s.stage);
  const station = useApp((a) => a.station);
  const inProc = useApp((a) => !!a.proc && a.cs?.stage === 'proc');
  const pick = useApp((a) => a.pick);
  const inside = useApp((a) => a.inside);
  // the heart workstation can open once the heart is exposed (and the time-out, if started, is done)
  const stationReady = lvl >= LEVELS.length - 1 && (!s.timeout || s.timeout.done) && (exam || (s.stage === 'SKILLS' && k.mode === 'heart' && skillsDone(k)));
  return (
    <>
      <header className="pointer-events-none fixed inset-x-0 top-0 z-30 flex h-14 items-center gap-3 px-4">
        <button className="pill pointer-events-auto !bg-white/95 border border-[#e6e8eb]" onClick={onExit} aria-label="Leave the Surgical Suite"><ArrowLeft size={16} aria-hidden /> Simulator</button>
        <div className="pointer-events-auto hidden rounded-full border border-[#e6e8eb] bg-white/95 px-4 py-2 text-[13px] sm:block">
          <b>Surgical Suite</b><span key={s.stage + String(station)} className="ui-in ml-2 inline-block text-[#6b7079]">{station ? 'Heart workstation' : STAGE_NAME[s.stage] ?? s.stage}</span>
        </div>
        {!inProc && <Journey stage={s.stage} station={station} />}
        <div className="flex-1" />
        {canStop && !(station && inProc) && (s.paused
          ? <button className="pill pointer-events-auto !bg-white/95 border border-[#e6e8eb]" onClick={s.resume}><Play size={16} aria-hidden /> Resume</button>
          : <button className="pill pointer-events-auto !bg-white/95 border border-[#e6e8eb]" onClick={s.pause}><Pause size={16} aria-hidden /> Pause</button>)}
        {canStop && !(station && inProc) && <button className="pill pointer-events-auto !bg-white/95 border border-[#e6e8eb]" onClick={s.abort}><Square size={14} aria-hidden /> Stop</button>}
        <VoiceButton />
        <AudioControls />
        <button className="pointer-events-auto flex h-11 items-center gap-2 rounded-full bg-[#111] px-4 text-[13px] font-semibold text-white disabled:opacity-60" onClick={vr.enter} disabled={vr.state === 'checking' || vr.state === 'unsupported'} title={vr.reason}>
          <Glasses size={18} aria-hidden /><span className="max-md:sr-only">{vr.state === 'presenting' ? 'Exit VR' : 'Enter VR'}</span>
        </button>
      </header>

      {station && s.stage !== 'REPORT' && (
        <div className="pointer-events-none fixed inset-0 z-20" aria-label="Heart workstation">
          {inProc ? <div className="pointer-events-none absolute inset-0 md:[&>aside]:!top-16"><ProcRail /></div> : <HeartWorkbench onBack={() => setStation(false)} />}
          <ToolTray />
          {inProc && !inside && <ViewButton />}
          <ImagingCards />
          <StrokeBanner />
          <NewCaseSheet />
          <Debrief />
          <CoachPanel />
          <div className="pointer-events-none absolute right-4 top-16 z-20 flex w-[320px] flex-col gap-4 max-md:hidden">{pick ? <PartCard /> : !inProc && <InfoCard />}</div>
        </div>
      )}
      {!station && s.stage !== 'REPORT' && (
        <section className="ui-in-left fixed bottom-4 left-4 z-30 w-[min(340px,calc(100vw-32px))] rounded-[20px] border border-[#e6e8eb] bg-white/[0.96] p-4 shadow-[0_18px_40px_-20px_rgba(16,18,22,0.35)]" aria-label="Current stage">
          <p className="text-[12px] font-semibold text-[#ce1126]">{LABEL}</p>
          <div key={s.stage} className="ui-in">
          <h1 className="mt-1 text-[20px] font-semibold tracking-[-0.01em] text-[#111]">{STAGE_NAME[s.stage] ?? s.stage}</h1>
          <p className="mt-1.5 text-[14px] leading-relaxed text-[#3d4148]">{stageText(s.stage)}</p>
          </div>
          {s.stage === 'SCENARIO_SELECT' && (
            <div className="mt-3 flex gap-1" role="radiogroup" aria-label="Mode">
              {(['guided', 'assessment'] as const).map((m) => (
                <button key={m} role="radio" aria-checked={s.mode === m} onClick={() => s.setMode(m)}
                  className={`rounded-full px-3 py-1 text-[12px] font-semibold ${s.mode === m ? 'bg-[#111] text-white' : 'border border-[#e6e8eb] bg-white text-[#3d4148]'}`}>
                  {m === 'guided' ? 'Guided (hints)' : 'Assessment (timed, no hints)'}
                </button>
              ))}
            </div>
          )}
          {(s.stage === 'ANATOMY_EXAM' || s.stage === 'SKILLS') && s.mode === 'assessment' && <AssessmentClock />}
          {timeoutActive(s.stage) && s.timeout && (
            <div className="mt-3 rounded-[16px] border border-[#e6e8eb] bg-[#f7f8f9] p-3 text-[13px]" aria-label="Time out">
              <p className="font-semibold">WHO Surgical Safety Checklist: time out</p>
              <ol className="mt-1 space-y-0.5">{TIMEOUT_ITEMS.map((it, i) => <li key={it.line} className={i < s.timeout!.item ? 'text-[#1f7a45]' : i === s.timeout!.item ? 'font-semibold text-[#111]' : 'text-[#6b7079]'}>{i < s.timeout!.item ? '✓' : i === s.timeout!.item ? '▸' : '○'} {it.item}</li>)}</ol>
            </div>
          )}
          {s.stage === 'SCENARIO_SELECT' && (
            <div className="mt-3 rounded-[16px] border border-[#e6e8eb] bg-[#f7f8f9] p-3 text-[13px]">
              <p className="font-semibold">{sc.title}</p><p className="mt-1 text-[#5d626b]">{sc.summary}</p>
              <p className="mt-1 text-[#5d626b]">Patient: {sc.patient.label}, {sc.patient.age} {sc.patient.sex}. {sc.patient.note}</p>
              <p className="mt-1 text-[12px] text-[#6b7079]">Medical review: {sc.medicalReviewStatus}. Model source: {sc.sources.map((x) => x.publisher).join('; ')}.</p>
            </div>
          )}
          {exam && !timeoutActive(s.stage) && (
            <>
              <ol className="mt-2 flex flex-wrap gap-1 text-[11px]" aria-label="Layers">{LEVELS.map((n, i) => <li key={n} className={`rounded-full px-2 py-0.5 ${i === useAnatomy.getState().level ? 'bg-[#111] text-white' : i < useAnatomy.getState().level ? 'bg-[#e6e8eb] text-[#5d626b] line-through' : 'bg-[#f2f3f5] text-[#5d626b]'}`}>{n}</li>)}</ol>
              <ul className="mt-2 space-y-0.5 text-[13px] text-[#5d626b]">
                {lvl < LEVELS.length - 1 && <li><b className="text-[#111]">Drag</b> an instrument from the tray (VR: <b className="text-[#111]">grip</b>) and work with its tip.{k.cut > 0 && k.cut < 20 ? ` Cut ${Math.round(k.cut / 20 * 100)}%.` : ''}</li>}
                <li><b className="text-[#111]">Drag</b> the heart to lift and turn it; let go to put it back.</li>
                <li><b className="text-[#111]">Click</b> a part to name it. Keys: <kbd>Q</kbd>/<kbd>E</kbd>, <kbd>R</kbd>/<kbd>F</kbd> turn · <kbd>N</kbd> next structure · <kbd>M</kbd> check the monitor.</li>
              </ul>
              <p className="mt-2 text-[13px]" aria-live="polite">Picked up {held}× · {named} structure{named === 1 ? '' : 's'} named</p>
              {k.hint && s.mode !== 'assessment' && <p className="mt-1 text-[13px] text-[#b3261e]" role="alert">{k.hint}</p>}
            </>
          )}
          {['PREP_CAP_MASK', 'SCRUB', 'GOWN_GLOVE'].includes(s.stage) && (
            <ol className="mt-2 space-y-0.5 text-[13px]" aria-label="Preparation checklist">
              {PREP_ORDER.map((it) => <li key={it} className={s.prep[it] ? 'text-[#1f7a45]' : 'text-[#5d626b]'}>{s.prep[it] ? '✓' : '○'} {PREP_NAME[it]}</li>)}
            </ol>
          )}
          {s.stage === 'SKILLS' && (
            <>
              <p className="mt-1.5 text-[12px] text-[#5d626b]"><b className="text-[#111]">Drag</b> an instrument (VR: <b className="text-[#111]">grip</b>); touch the target with its tip.</p>
              <ol className="mt-2 grid grid-cols-5 gap-1" aria-label="Steps">
                {stepsFor(k.mode).map((st, i) => <li key={st.text} title={st.text} className={`h-1.5 rounded-full ${i < k.step ? 'bg-[#111]' : i === k.step ? 'bg-[#ce1126]' : 'bg-[#e6e8eb]'}`} />)}
              </ol>
              <p className="mt-2 text-[13px]" aria-live="polite">{k.mode === 'pad' ? `Incision ${Math.round(k.cut / 20 * 100)}% · ` : lvl < LEVELS.length - 1 ? `Chest: ${LEVELS[lvl].toLowerCase()}${k.cut > 0 && k.cut < 20 ? `, cut ${Math.round(k.cut / 20 * 100)}%` : ''} · ` : 'Chest open · '}stitches {k.stitches} of 3{k.held ? ` · holding the ${INSTRUMENT_NAME[k.held]}` : ''}</p>
              {k.hint && s.mode !== 'assessment' && <p className="mt-1 text-[13px] text-[#b3261e]" role="alert">{k.hint}</p>}
            </>
          )}
          {s.lastBlocked && <p className="mt-2 text-[13px] text-[#b3261e]" role="alert">{s.lastBlocked}</p>}
          {action && <button className="pill pill-primary mt-4 w-full justify-center" onClick={action.run} disabled={s.paused}>{action.label}</button>}
          {alt && <button className="pill mt-2 w-full justify-center border border-[#e6e8eb] !bg-white" onClick={alt.run} disabled={s.paused}>{alt.label}</button>}
          {!stationReady && !exam && s.stage !== 'SKILLS' && canOperate(s.stage) && <button className="pill mt-2 w-full justify-center border border-[#e6e8eb] !bg-white" onClick={goOperate} disabled={s.paused}><HeartPulse size={16} aria-hidden /> Go straight to the operation</button>}
          {s.stage === 'ENTRY' && vr.state === 'supported' && <button className="pill mt-2 w-full justify-center !bg-[#ce1126] !text-white" onClick={vr.enter}><Glasses size={16} aria-hidden /> Enter in VR</button>}
          {stationReady && <button className="pill mt-2 w-full justify-center border border-[#111] !bg-white font-semibold" onClick={() => setStation(true)} disabled={s.paused}>Take the heart to the workstation</button>}
        </section>
      )}

      {s.stage !== 'REPORT' && s.stage !== 'ENTRY' && !station && <Joystick />}
      {s.subtitle && s.stage !== 'REPORT' && (
        <div className={`pointer-events-none fixed left-1/2 z-30 w-[min(640px,calc(100vw-32px))] -translate-x-1/2 transition-[bottom] duration-300 max-md:bottom-auto max-md:top-16 ${station && inProc ? 'bottom-44' : 'bottom-6'}`} aria-live="polite" role="status">
          <div key={s.subtitle.text} className="ui-in rounded-[16px] bg-[#111]/[0.86] px-4 py-3 text-white md:ml-[220px]">
            <p className="text-[12px] font-semibold text-[#ffb4ab]">{s.subtitle.name}{s.subtitle.tier === 0 ? ' · subtitles only' : ''}</p>
            <p className="mt-0.5 text-[15px] leading-snug" data-testid="suite-subtitle">{s.subtitle.text}</p>
          </div>
        </div>
      )}

      {/* a text version of the monitor for screen readers, once a second */}
      <p className="sr-only" aria-live="off" data-testid="suite-vitals">{s.vitals ? `Simulated vitals: heart rate ${s.vitals.hr}, blood pressure ${s.vitals.sbp} over ${s.vitals.dbp}, SpO2 ${s.vitals.spo2} percent, EtCO2 ${s.vitals.etco2}.` : 'No vitals yet.'}</p>

      {s.stage === 'REPORT' && s.report && <ReportView r={s.report} saved={s.saved} onNew={() => useSuite.getState().resetAll()} onExit={onExit} />}
    </>
  );
}

/** Behind the curtain the graphics card prepares every material (a new one can stop a frame for a second). Ready when six
 *  frames in a row came quickly, or five seconds after everything was loaded on a computer that is simply slow. */
function Smooth() {
  const w = useRef({ good: 0, n: 0, t: 0 });
  useEffect(() => () => { loaded.smooth = false; }, []);
  useFrame((_, dt) => {
    if (loaded.smooth || !(loaded.theatre && loaded.team && loaded.station)) return;
    const s = w.current; s.n++; s.t += dt; s.good = dt < 0.07 ? s.good + 1 : 0;
    if (s.n > 3 && (s.good >= 6 || s.t > 5)) loaded.smooth = true;
  });
  return null;
}

/** Marks the 3D scene as mounted once the orbit controls are in (or a headset session runs); see sceneReady. */
function SceneReady() {
  const get = useThree((t) => t.get);
  useEffect(() => {
    let id = 0;
    const check = () => { const t = get(); if (t.controls || t.gl.xr.isPresenting) sceneReady.ok = true; else id = window.setTimeout(check, 100); };
    check();
    return () => { window.clearTimeout(id); sceneReady.ok = false; };
  }, [get]);
  return null;
}

export default function SuiteApp({ onExit }: { onExit: () => void }) {
  const [gen, setGen] = useState(0); const restart = useCallback(() => setGen((g) => g + 1), []);
  const stage = useSuite((s) => s.stage);
  const trayGlow = useSuite((s) => s.highlight === 'tray');
  const skillMode = useSkills((k) => k.mode);
  const examLevel = useAnatomy((a) => a.level);
  // the chest is opened with the instruments in the examination and at the start of the heart operation
  const level = stage === 'ANATOMY_EXAM' || (stage === 'SKILLS' && skillMode === 'heart') ? examLevel : 0;
  const station = useApp((a) => a.station);
  useEffect(() => {
    if (stage === 'ANATOMY_EXAM') { useSkills.getState().reset('chest'); useAnatomy.getState().set(0); useSuite.getState().startTimeout(); }
    else if (stage === 'SKILLS' && useSkills.getState().mode === 'chest') useSkills.getState().reset('pad');
    if (stage === 'ANATOMY_EXAM' || stage === 'SKILLS') useSuite.getState().log({ type: 'mode', payload: { mode: useSuite.getState().mode } });
  }, [stage]);
  const sessionId = useSuite((s) => s.sessionId);
  const kind = useSuite((s) => s.scenario?.kind ?? 'exam');
  const variant = variantFor(kind);
  useHints();
  useComplicationClock();
  useEffect(() => {
    if (useSuite.getState().stage !== 'ENTRY') useSuite.getState().resetAll();
    const w = window as unknown as { __suite?: Record<string, unknown> }; w.__suite = Object.assign(w.__suite ?? {}, { xrOrigin: () => nav.xrOrigin, teamCue, useSuite, physio, useSkills, useFirstPerson, useAnatomy,
      // test hook: a point in the heart's local metres → world (null unless the heart operation is on)
      heartPoint: (x: number, y: number, z: number) => { const r = examHeart.root; if (!r) return null; r.updateMatrixWorld(); return new THREE.Vector3(x, y, z).applyMatrix4(r.matrixWorld).toArray(); } });
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null; if (t && /input|textarea|select/i.test(t.tagName)) return;
      if (e.key.toLowerCase() === 'm') lookAtMonitor('keyboard');
      if (e.key.toLowerCase() === 'p') { const s = useSuite.getState(); if (s.paused) s.resume(); else if (!['ENTRY', 'REPORT'].includes(s.stage)) s.pause(); }
    };
    window.addEventListener('keydown', onKey);
    useFirstPerson.getState().set({ suite: true });
    // opened from the simulator's procedure library or a deep link: straight to the heart workstation
    const req = stationRequest.pending; stationRequest.pending = null;
    const timers: number[] = [];
    if (req) {
      walkIn(); useSuite.getState().enter();
      timers.push(window.setTimeout(() => {
        useSuite.getState().skipPrep(); useSuite.getState().chooseScenario(SCENARIOS[0]); useSuite.getState().go('ANATOMY_EXAM');
        // the 3D scene first (a cold first load mounts it seconds later, and its first effects reset the chest)
        const open = () => {
          if (!sceneReady.ok) { timers.push(window.setTimeout(open, 200)); return; }
          useSuite.getState().skipTimeout(); useAnatomy.getState().set(LEVELS.length - 1); useFirstPerson.getState().set({ gloves: true, gown: true }); setStation(true);
          const run = () => {
            if (!loaded.heart || !useApp.getState().station) { if (!useApp.getState().station) setStation(true); timers.push(window.setTimeout(run, 300)); return; }
            if (useAnatomy.getState().level !== LEVELS.length - 1) useAnatomy.getState().set(LEVELS.length - 1);
            if (req.kind === 'proc') useApp.getState().practise(req.id, { surprise: req.surprise });
            else if (req.kind === 'tour') { useApp.setState({ tour: true }); bus.emit({ type: 'inside', id: 'RA' }); }
            else if (req.kind === 'case') useApp.getState().setSheet('newcase');
            timers.push(window.setTimeout(() => { loaded.station = true; }, 500));
          };
          timers.push(window.setTimeout(run, 1500));
        };
        timers.push(window.setTimeout(open, 900));
      }, 700));
    }
    return () => { loaded.station = true; timers.forEach((t) => window.clearTimeout(t)); window.removeEventListener('keydown', onKey); useSuite.getState().resetAll(); useFirstPerson.getState().set({ suite: false, gloves: false, gown: false }); };
  }, []);
  const exit = () => { void xrStore.getState().session?.end(); onExit(); };
  return (
    <div className="fixed inset-0 bg-[#dfe4e8]">
      <div className="absolute inset-0" role="region" aria-label="3D operating theatre">
        <SceneBoundary onRestart={restart}>
          <Canvas key={gen} shadows={LIGHT ? false : 'percentage'} camera={{ position: [-2.7, 1.62, 5.4], fov: 60, near: 0.01, far: 40 }} dpr={LIGHT ? 1 : [1, 2]}
            gl={{ antialias: true, powerPreference: 'high-performance' }}
            onCreated={({ gl }) => { gl.toneMapping = toneMapping(); gl.toneMappingExposure = 1.0; }}>
            <XR store={xrStore}>
              <ContextGuard onRestart={restart} />
              <IfInSessionMode deny={['immersive-vr', 'immersive-ar']}>
                <OrbitControls makeDefault enableDamping minDistance={0.2} maxDistance={3} maxPolarAngle={Math.PI * 0.68} />
                <DesktopNav key={sessionId} start="scrub" />
              </IfInSessionMode>
              <XRNav key={`xr-${sessionId}`} start="scrub" />
              <ProbeHook />
              <Theatre variant={variant} doorOpen={nav.doorOpen} trayGlow={trayGlow}
                onColliders={(c) => { nav.colliders = [...c, ...TEAM_COLLIDERS]; }} onFloorDoubleClick={(p) => stepTo(p)} />
              <Team />
              <Monitor3D />
              <PrepStation />
              <group visible={!station}><ExamHeart active={!station && stage === 'ANATOMY_EXAM' && level >= LEVELS.length - 1} op={stage === 'SKILLS' && skillMode === 'heart'} /></group>
              <Instruments active={!station && (stage === 'SKILLS' || stage === 'ANATOMY_EXAM')} />
              <HeartStation />
              <XrayScreen />
              <SceneReady />
              <PostFX />
              <Smooth />
              <Patient chestOpen={level >= 1} />
              <AnatomyLayers level={level} interactive={stage === 'ANATOMY_EXAM'} />
              <IfInSessionMode allow={['immersive-vr']}>{!station && <XRStagePanel />}<GownBody /></IfInSessionMode>
            </XR>
          </Canvas>
        </SceneBoundary>
      </div>
      <Overlay onExit={exit} />
    </div>
  );
}
