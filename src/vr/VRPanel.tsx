// The floating control panel (left) and patient monitor (right) in VR.
// Both stay beside the user: they follow lazily when the user turns or teleports away.
import { guideOf, isWarning } from '../procedures/guide';
import { useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useApp } from '../app/store';
import { bus } from '../app/bus';
import { CONDITIONS, DIAGNOSES, TREATMENTS, type ConditionId, type TreatmentId } from '../engine/conditions';
import { LAYER_LABELS } from '../body/BodyScene';
import { monitorCanvas } from '../ui/Monitor';
import { Button3D, Panel3D, grid } from './ui3d';
import { OPEN_SURGERY, TOOLS, TRAY, type ToolId } from '../procedures/defs';
import { useSuiteRoute } from '../surgical-suite/route';
import { xrStore } from './xrStore';
import { runDemo, stopDemo, useDemo } from '../surgical-suite/station/demo';
import { session } from '../procedures/session';
import { imaging } from '../procedures/Imaging';

const SHORT: Record<TreatmentId, string> = { stent: 'Stent', occluder: 'Occluder', tavr: 'TAVR', clip: 'Mitral clip', cardioversion: 'Cardioversion', defib: 'Defibrillation', drain: 'Pericardial drain', pacemaker: 'Pacemaker', vsdPatch: 'VSD patch (open)', avr: 'Valve replacement (open)', mvRepair: 'Mitral repair (open)', pfa: 'Ablation (PFA)', watchman: 'Watchman plug', pacemaker2: 'Two-chamber pacer' };
const TOOL_SHORT: Partial<Record<string, string>> = { needle: 'Drain needle', needleHolder: 'Needle holder', pacingWire: 'Pacing wire', transseptal: 'Transseptal', leadless: 'Leadless pacer', pads: 'Pads', prosthesis: 'Surgical valve', ring: 'Mitral ring', watchman: 'Watchman plug', pfa: 'PFA catheter' };

type Tab = 'view' | 'inside' | 'condition' | 'training';
const PW = 0.58, PH = 0.56;

/** Keeps a group at a fixed offset from the head, re-centring only when the user looks well away (tag-along). */
function useTagAlong(offsetYaw: number, dist: number, drop: number) {
  const ref = useRef<THREE.Group>(null);
  const { camera } = useThree();
  const target = useMemo(() => ({ yaw: 0, pos: new THREE.Vector3(), init: false }), []);
  useFrame((_, dt) => {
    const g = ref.current; if (!g) return;
    const head = new THREE.Vector3(); camera.getWorldPosition(head);
    const dir = new THREE.Vector3(); camera.getWorldDirection(dir);
    const yaw = Math.atan2(dir.x, dir.z);
    const diff = Math.atan2(Math.sin(yaw - target.yaw), Math.cos(yaw - target.yaw));
    const far = target.pos.distanceTo(head) > dist * 1.8;
    if (!target.init || Math.abs(diff) > 0.75 || far) { target.yaw = yaw; target.init = true; }
    const a = target.yaw + offsetYaw;
    target.pos.set(head.x + Math.sin(a) * dist, head.y - drop, head.z + Math.cos(a) * dist);
    const k = target.init && g.position.lengthSq() > 0 ? Math.min(1, dt * 4) : 1;
    g.position.lerp(target.pos, k);
    g.lookAt(head.x, g.position.y + (head.y - g.position.y) * 0.5, head.z);
  });
  return ref;
}

/** The theatre is a separate scene: VR ends, the theatre opens, and Enter VR is pressed again there. */
const toTheatre = () => { void xrStore.getState().session?.end(); useSuiteRoute.getState().openSuite(); };

export function VRPanel() {
  const s = useApp();
  const [tab, setTab] = useState<Tab>(() => (useApp.getState().station ? 'training' : 'view'));
  const ref = useTagAlong(0.64, 0.7, 0.26);
  const cw = 0.168, ch = 0.046, x0 = -PW / 2 + 0.022, top = PH / 2 - 0.118;

  const items: { label: string; on?: boolean; primary?: boolean; act: () => void }[] = [];
  if (s.space === 'body') {
    items.push({ label: 'Open the heart', primary: true, act: () => s.setSpace('heart') }, { label: 'Operating theatre', act: toTheatre });
    for (const [k, l] of LAYER_LABELS) items.push({ label: l, on: s.layers[k], act: () => s.toggleLayer(k) });
  } else if (tab === 'view') {
    items.push(s.station ? { label: 'Put the heart back', act: () => useApp.setState({ station: false }) } : { label: 'Back to body', act: () => s.setSpace('body') });
    if (!s.station) items.push({ label: 'Operating theatre', act: toTheatre });
    if (s.station) items.push({ label: 'X-ray', on: s.view.xray, act: () => s.toggleView('xray') }, { label: 'Slice', on: s.view.slice, act: () => s.toggleView('slice') },
      { label: 'Cutaway', on: s.view.cut, act: () => s.toggleView('cut') }, { label: 'Exploded', on: s.view.explode, act: () => s.toggleView('explode') });
    // with the slice on: the echo views and moving the cut in and out
    if (s.view.slice) items.push(...([['a4c', 'Four-chamber'], ['plax', 'Long axis'], ['saxMid', 'Short axis'], ['saxAv', 'Valve level']] as const).map(([id, l]) => ({ label: l, on: s.sliceView === id, act: () => s.setSliceView(id) })),
      { label: 'Cut −', act: () => bus.emit({ type: 'sliceNudge', move: -2 }) }, { label: 'Cut +', act: () => bus.emit({ type: 'sliceNudge', move: 2 }) });
    items.push(
      { label: 'Electrical', on: s.view.elec, act: () => s.toggleView('elec') }, { label: 'Blood flow', on: s.view.flow, act: () => s.toggleView('flow') },
      { label: 'Labels', on: s.view.labels, act: () => s.toggleView('labels') }, { label: 'Reset heart', act: () => bus.emit({ type: 'resetView' }) },
      { label: s.paused ? 'Play' : 'Pause', act: s.togglePause }, { label: `Rate −`, act: () => s.setHr(-6) }, { label: `Rate +`, act: () => s.setHr(6) },
      { label: s.sound ? 'Sound on' : 'Sound off', on: s.sound, act: s.toggleSound });
  } else if (tab === 'inside') {
    for (const [id, l] of [['RA', 'Right atrium'], ['RV', 'Right ventricle'], ['LA', 'Left atrium'], ['LV', 'Left ventricle'], ['PA', 'Pulmonary artery'], ['AO', 'Aorta']] as const)
      items.push({ label: l, on: s.inside === id, act: () => bus.emit({ type: 'inside', id }) });
    items.push({ label: 'Blood tour', on: s.tour, act: () => { useApp.setState({ tour: true }); bus.emit({ type: 'inside', id: 'RA' }); } });
    items.push({ label: 'Back outside', act: () => bus.emit({ type: 'outside' }) });
  } else if (tab === 'condition') {
    for (const c of Object.keys(CONDITIONS) as ConditionId[]) items.push({ label: CONDITIONS[c].short, on: s.cond === c && s.mode === 'explore', act: () => s.setCond(c) });
  } else {
    if (!s.cs) {
      items.push({ label: 'Learn case', primary: true, act: () => s.startCase('learn') }, { label: 'Practice case', primary: true, act: () => s.startCase('practice') }, { label: 'Exam case', primary: true, act: () => s.startCase('exam') });
      items.push({ label: 'Quiz', act: () => s.startQuiz('all') });
      for (const [id] of TREATMENTS) items.push({ label: SHORT[id], act: () => s.practise(id) });
    } else {
      if (s.cs.stage === 'explore') { items.push({ label: 'Diagnose', primary: true, act: s.openDiagnosis }); if (s.cs.tm !== 'exam') items.push({ label: 'Hint', act: s.hint }); }
      if (s.cs.stage === 'diag') for (const [id, l] of DIAGNOSES) items.push({ label: l, act: () => s.diagnose(id) });
      if (s.cs.stage === 'treat') for (const [id] of TREATMENTS) items.push({ label: SHORT[id], act: () => s.treat(id) });
      if (s.cs.stage === 'done') items.push({ label: 'Next case', primary: true, act: () => s.startCase(s.cs!.tm) }, { label: 'Same again', act: () => (s.cs!.direct ? s.practise(s.cs!.treatment!) : s.startCase(s.cs!.tm, s.cs!.k)) });
      items.push({ label: 'Exit training', act: s.exitCase });
    }
  }
  // the buttons fit between the tabs and the message box: more items means a fourth column and shorter rows
  const y0 = top - (s.space === 'heart' ? 0.062 : 0), msgTop = -PH / 2 + 0.085 + 0.065 + 0.012;
  const cols = items.length > 12 ? 4 : 3, rows = Math.ceil(items.length / cols), gap = 0.008;
  const bw = cols === 3 ? cw : (PW - 0.044 - (cols - 1) * gap) / cols;
  const bh = Math.min(ch, (y0 - msgTop - (rows - 1) * gap) / Math.max(1, rows));
  const pos = grid(items.length, cols, bw, bh, x0, y0, gap);
  // going inside and the training (operations) tabs live on the Surgical Suite's heart workstation
  const tabs: [Tab, string][] = s.station ? [['training', 'Operate'], ['view', 'View'], ['inside', 'Go inside'], ['condition', 'Condition']] : [['view', 'View'], ['condition', 'Condition']];
  const msgY = -PH / 2 + 0.085;
  if (s.proc && s.cs?.stage === 'proc') return <group ref={ref} name="vr-panel"><VRProcPanel /></group>;
  if (s.quiz) return <group ref={ref} name="vr-panel"><VRQuizPanel /></group>;
  const done = s.cs?.stage === 'done' ? s.cs : null;

  return (
    <group ref={ref} name="vr-panel">
      <Panel3D w={PW} h={PH} eyebrow={s.space === 'body' ? 'Body' : 'Heart'} title="CARDIOVERSE">
        {s.space === 'heart' && grid(4, 4, 0.124, 0.042, x0, top + 0.004).map((p, i) => (
          <Button3D key={tabs[i][0]} label={tabs[i][1]} active={tab === tabs[i][0]} w={0.124} h={0.042} position={p} onPress={() => setTab(tabs[i][0])} />
        ))}
        {items.map((it, i) => <Button3D key={tab + it.label} label={it.label} active={!!it.on} primary={!!it.primary} w={bw} h={bh} position={pos[i]} onPress={it.act} />)}
        <Panel3D w={PW - 0.04} h={0.13} position={[0, msgY, 0.001]} eyebrow={done ? `Debrief · score ${done.score}/100` : s.msg.t}
          body={done ? `${done.solved ? 'Patient treated.' : 'Not solved.'} The patient had ${CONDITIONS[done.k].name[0].toLowerCase() + CONDITIONS[done.k].name.slice(1)}. Wrong diagnoses ${done.wrongD}, wrong treatments ${done.wrongT}, wrong actions ${session.run?.wrong ?? 0}, complications ${session.run?.complications ?? 0}, ${Math.round(done.total ?? 0)} s. ${done.events.filter((e) => e.kind !== 'info').slice(-3).map((e) => e.text).join(' ')}` : s.msg.b} />
      </Panel3D>
    </group>
  );
}

/** Quiz layout: the question, four answers, the reason and Next. */
function VRQuizPanel() {
  const qz = useApp((st) => st.quiz); const a = useApp.getState();
  const W = 0.62, H = 0.62, x0 = -W / 2 + 0.02, top = H / 2 - 0.07;
  if (!qz) return null;
  if (qz.done) {
    return (
      <Panel3D w={W} h={H} eyebrow="Quiz finished" title={`${qz.correct} of ${qz.qs.length} right`}>
        <Panel3D w={W - 0.04} h={0.2} position={[0, top - 0.12, 0.001]} body={qz.wrong.length ? `To look at again: ${qz.wrong.slice(0, 3).join(' ')}` : 'All correct.'} />
        <Button3D label="New questions" primary w={0.28} h={0.05} position={[-0.15, -0.08, 0.002]} onPress={() => a.startQuiz('all')} />
        <Button3D label="Close quiz" w={0.28} h={0.05} position={[0.15, -0.08, 0.002]} onPress={a.closeQuiz} />
      </Panel3D>
    );
  }
  const q = qz.qs[qz.i];
  const pos = grid(q.options.length, 1, W - 0.04, 0.05, x0, top - 0.17, 0.008);
  return (
    <Panel3D w={W} h={H} eyebrow={`${qz.title} · question ${qz.i + 1} of ${qz.qs.length}`}>
      <Panel3D w={W - 0.04} h={0.12} position={[0, top - 0.06, 0.001]} title={q.q} />
      {q.options.map((o, i) => <Button3D key={qz.i + o} label={(qz.picked != null && i === q.answer ? '✓ ' : qz.picked === i ? '✗ ' : '') + o} w={W - 0.04} h={0.05} position={pos[i]}
        active={qz.picked === i} primary={qz.picked != null && i === q.answer} onPress={() => a.answerQuiz(i)} />)}
      {qz.picked != null && <Panel3D w={W - 0.04} h={0.1} position={[0, -H / 2 + 0.14, 0.001]} body={q.why} />}
      {qz.picked != null && <Button3D label={qz.i + 1 < qz.qs.length ? 'Next question' : 'See result'} primary w={0.26} h={0.046} position={[W / 2 - 0.15, -H / 2 + 0.045, 0.002]} onPress={a.nextQuiz} />}
      <Button3D label="Close quiz" w={0.2} h={0.046} position={[-W / 2 + 0.12, -H / 2 + 0.045, 0.002]} onPress={a.closeQuiz} />
    </Panel3D>
  );
}

/** Procedure layout: step, live readout, instrument tray, the step's controls and feedback. */
const groupOf = (t: ToolId): 'cath' | 'open' => (TOOLS[t].kind === 'open' ? 'open' : 'cath');

function VRProcPanel() {
  const p0 = useApp((st) => st.proc); const cs0 = useApp((st) => st.cs); const msg = useApp((st) => st.msg);
  const [pick, setPick] = useState<{ grp: 'cath' | 'open'; i: number; held: string | null } | null>(null);
  const a = useApp.getState(), demo = useDemo((d) => d.on);
  if (!p0 || !cs0) return null;
  const p = p0, cs = cs0;
  const W = 0.68, H = 0.74, x0 = -W / 2 + 0.02, top = H / 2 - 0.07;
  // one section of the tray at a time (like two trolleys): the one in use, or the one asked for
  const auto: 'cath' | 'open' = p.held ? groupOf(p.held) : p.tool && (cs.tm === 'learn' || p.showGuide) ? groupOf(p.tool) : OPEN_SURGERY.has(p.id) || p.id === 'drain' || p.id === 'defib' ? 'open' : 'cath';
  // a section chosen by hand lasts until the step or the tool in hand changes
  const grp = pick && pick.i === p.i && pick.held === p.held ? pick.grp : auto;
  const shown = TRAY.filter((t) => groupOf(t) === grp);
  const TW = (W - 0.04 - 6 * 0.006) / 7;
  const tools = grid(shown.length + 1, 7, TW, 0.04, x0, top - 0.165, 0.006);
  const acts: { label: string; primary?: boolean; on?: boolean; act?: () => void; hold?: (on: boolean) => void }[] = [];
  const mv = (d: number, slow = false) => (on: boolean) => { session.input.dir = on ? d : 0; session.input.slow = slow; };
  if (!p.done && !(p.tool && p.held !== p.tool)) {   // the action's buttons come once its instrument is in the hand
    if (p.moving && p.kind !== 'choice') acts.push({ label: 'Push', hold: mv(1) }, { label: 'Pull', hold: mv(-1) }, { label: 'Fine +', hold: mv(1, true) }, { label: 'Fine −', hold: mv(-1, true) });
    if (p.kind === 'rotate') acts.push({ label: 'Turn ◀', hold: (on) => { session.input.turn = on ? -1 : 0; } }, { label: 'Turn ▶', hold: (on) => { session.input.turn = on ? 1 : 0; } }, { label: p.label ?? 'Confirm', primary: true, act: a.pressAction });
    if (p.kind === 'hold') acts.push({ label: p.label ?? 'Hold', primary: true, hold: (on) => a.holdAction(on) });
    if (p.kind === 'press') acts.push({ label: p.label ?? 'Press', primary: true, act: a.pressAction });
    if (p.kind === 'choice') for (const o of p.options) acts.push({ label: o.label, act: () => a.chooseOption(o.id) });
  }
  if (cs.tm !== 'exam' && !p.done) acts.push({ label: cs.tm === 'learn' ? 'Show me' : 'Hint (−8)', act: a.hint });
  if (a.station && cs.tm !== 'exam' && !p.done) acts.push(demo ? { label: 'I will do it', act: stopDemo } : { label: 'Do it for me', act: () => void runDemo(false) });
  acts.push({ label: 'Stop', act: a.exitCase });
  const choice = p.kind === 'choice';
  const AW = (W - 0.04 - 2 * 0.008) / 3;
  const actPos = grid(acts.length, choice ? 1 : 3, choice ? W - 0.04 : AW, 0.044, x0, top - 0.325, 0.008);
  // one thing at a time, as on the desktop board: the instrument, then the action
  const gd = guideOf(p), line = p.done ? 'Finished.' : p.tool && p.held !== p.tool ? (p.showGuide ? `Take the ${gd.take} from the nurse's hand or the tray.` : 'Choose the instrument for this step.') : p.kind === 'choice' && p.question ? p.question : gd.main;
  const prev = session.run?.steps[p.i - 1]?.done, note = isWarning(msg.t) ? msg : { t: msg.t === prev ? `✓ ${msg.t}` : 'Good to know', b: p.tool && p.held !== p.tool ? TOOLS[p.tool].how : gd.tip };
  const off = p.offMm == null ? '' : Math.abs(p.offMm) <= (p.tol ?? 0) ? 'On the mark. ' : p.offMm < 0 ? `${Math.abs(p.offMm).toFixed(1)} mm short: push. ` : `${p.offMm.toFixed(1)} mm past: pull back. `;
  const pts = p.kind === 'points' && p.held === p.tool ? (p.act === 'cut' ? `Point at the marks along the line in order. ${p.ptsLeft} to go. ` : `Point at each mark. ${p.ptsLeft} to go. `) : '';
  const live = `${pts}${off}${p.force > 0.05 ? `Wall contact ${Math.round(p.force * 10) * 10} %. ` : ''}${p.gauge ? p.gauge.label : ''}${p.angle != null ? `Arms ${Math.abs(Math.round(p.angle / 2) * 2)}° off the leak.` : ''}`;
  return (
    <Panel3D w={W} h={H} eyebrow={`${cs.tm === 'learn' ? 'Learn' : cs.tm === 'practice' ? 'Practice' : 'Exam'} · step ${p.i + 1} of ${p.n}`} title={p.name}>
      <Panel3D w={W - 0.04} h={0.1} position={[0, top - 0.06, 0.001]} body={line} />
      {live && <Panel3D w={W - 0.04} h={0.034} position={[0, top - 0.13, 0.001]} body={live} />}
      {shown.map((t, i) => <Button3D key={t} label={TOOL_SHORT[t] ?? TOOLS[t].name} w={TW} h={0.04} position={tools[i]} active={p.held === t}
        primary={p.tool === t && p.held !== t && p.showGuide} onPress={() => (p.held === t ? a.putBackTool() : a.pickTool(t))} />)}
      <Button3D key={'sec' + grp} label={grp === 'cath' ? 'Surgical ▸' : 'Catheter ▸'} w={TW} h={0.04} position={tools[shown.length]} onPress={() => setPick({ grp: grp === 'cath' ? 'open' : 'cath', i: p.i, held: p.held })} />
      {acts.map((b, i) => <Button3D key={p.i + b.label} label={b.label} w={choice ? W - 0.04 : AW} h={0.044} position={actPos[i]} primary={!!b.primary} onPress={b.act} onHold={b.hold} />)}
      <Panel3D w={W - 0.04} h={0.12} position={[0, -H / 2 + 0.075, 0.001]} eyebrow={note.t} body={note.b} />
    </Panel3D>
  );
}

/** The X-ray and ICE images under the monitor while a procedure runs. */
export function VRImaging() {
  const ref = useTagAlong(-0.55, 0.74, -0.07);
  const on = useApp((s) => !!s.proc && s.cs?.stage === 'proc' && !OPEN_SURGERY.has(s.proc.id));
  const tex = useMemo(() => [imaging.fluoro, imaging.ice].map((c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }), []);
  const last = useRef(-1); const iceMesh = useRef<THREE.Mesh>(null);
  useFrame(() => {
    if (imaging.frames !== last.current) { last.current = imaging.frames; tex[0].needsUpdate = true; tex[1].needsUpdate = true; }
    if (iceMesh.current) iceMesh.current.visible = imaging.iceOn;
  });
  if (!on) return null;
  return (
    <group ref={ref} name="vr-imaging">
      <mesh position={[-0.1, 0, 0]} renderOrder={1100} raycast={() => {}}><planeGeometry args={[0.19, 0.19]} /><meshBasicMaterial map={tex[0]} toneMapped={false} depthTest={false} /></mesh>
      <mesh ref={iceMesh} position={[0.1, 0, 0]} renderOrder={1100} raycast={() => {}}><planeGeometry args={[0.19, 0.19]} /><meshBasicMaterial map={tex[1]} toneMapped={false} depthTest={false} /></mesh>
    </group>
  );
}

/** The bedside monitor as a floating screen to the right, fed live from the page's monitor canvas. */
export function VRMonitor() {
  const ref = useTagAlong(-0.55, 0.72, 0.2);
  const tex = useMemo(() => { const t = new THREE.Texture(); t.colorSpace = THREE.SRGBColorSpace; return t; }, []);
  const mat = useRef<THREE.MeshBasicMaterial>(null);
  const acc = useRef(0);
  useFrame((_, dt) => {
    acc.current += dt; if (acc.current < 1 / 30) return; acc.current = 0;
    const el = monitorCanvas.el; if (!el) return;
    if (tex.image !== el) { tex.image = el; if (mat.current) { mat.current.map = tex; mat.current.needsUpdate = true; } }
    tex.needsUpdate = true;
  });
  return (
    <group ref={ref} name="vr-monitor">
      <mesh renderOrder={1100}><planeGeometry args={[0.42, 0.3]} /><meshBasicMaterial ref={mat} color="#ffffff" toneMapped={false} depthTest={false} /></mesh>
    </group>
  );
}
