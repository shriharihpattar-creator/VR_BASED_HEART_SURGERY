// The Suite's single session store. The physiology worker stays the source of truth for physiology: the store keeps
// only the latest numerics snapshot (updated at 1 Hz) and a handle to the client that owns the recording.
import { TIMEOUT_ITEMS } from '../dialogue/timeout';
import { create } from 'zustand';
import { canTransition, type FlowContext } from './stageMachine';
import { AVAILABLE_KINDS, EXAM } from '../scenarios';
import { useFirstPerson } from '../../vr/gloves';
import { monitorEvent } from '../monitoring/monitorEvent';
import { PREP_ORDER, type PrepItem, type Hand } from '../types';

export const PREP_NAME: Record<PrepItem, string> = { cap: 'cap', mask: 'mask', rub: 'alcohol hand rub', gown: 'sterile gown', gloves: 'sterile gloves' };
import { PhysioClient } from '../physiology/client';
import { buildReport, type SuiteReport } from '../reporting/report';
import { saveSession } from '../persistence/suiteDb';
import { DialogueScheduler } from '../dialogue/scheduler';
import { lineById, renderText, SPEAKER_NAME, type LineView } from '../dialogue/lines';
import { speak, unlockAudio, type SpeakHandle } from '../audio/voice';
import type { Numerics, Scenario, Speaker, Stage, SuiteEvent, VoiceTier } from '../types';

export interface Subtitle { id: string; speaker: Speaker; name: string; text: string; tier: VoiceTier; t: number }

/** Payload of one event type (the store fills in t and type). */
type PayloadOf<T extends SuiteEvent['type']> = Extract<SuiteEvent, { type: T }>['payload'];
type Draft = { [T in SuiteEvent['type']]: { type: T; payload: PayloadOf<T> } }[SuiteEvent['type']];

interface SuiteState {
  stage: Stage;
  scenario: Scenario | null;
  seed: number;
  events: SuiteEvent[];
  vitals: Numerics | null;
  paused: boolean;
  audio: { unlocked: boolean; webAudio: boolean; speech: boolean };
  subtitle: Subtitle | null;
  history: Subtitle[];
  speaking: number; // increments on each spoken word boundary (drives the speaking indicator)
  heldOnce: boolean;
  prep: Record<PrepItem, boolean>;
  /** the WHO time-out before the first incision: null until started this session; item = the item being confirmed */
  timeout: { item: number; done: boolean; skipped: boolean } | null;
  startTimeout(): void;
  confirmTimeout(): void;
  skipTimeout(): void;
  /** guided (hints and demonstrations) or assessment (timed, no hints) */
  mode: 'guided' | 'assessment';
  setMode(m: 'guided' | 'assessment'): void;
  /** the simulated complication of this session (one per session) */
  complication: { id: 'af'; phase: 'active' | 'acked' | 'missed' | 'done'; t0: number; at: number } | null;
  highlight: 'tray' | 'monitor' | 'heart' | null;
  lastBlocked: string | null;
  report: SuiteReport | null;
  saved: 'saved' | 'invalid' | 'unavailable' | 'quota' | null;
  createdAt: string;
  sessionId: string;

  log(e: Draft): void;
  go(to: Stage): boolean;
  chooseScenario(s: Scenario): void;
  enter(): void;
  pause(): void; resume(): void; abort(): void;
  sayLine(id: string): void;
  finish(): void;
  resetAll(): void;
  /** take (put on) a preparation item; returns false when it is not the item's turn */
  don(item: PrepItem, hand: Hand): boolean;
  skipPrep(): void;
  startComplication(id: 'af'): void;
  tickComplication(): void;
}

export const physio = new PhysioClient();

let handle: SpeakHandle | null = null;
export const scheduler = new DialogueScheduler({
  speak: (line, text, done) => {
    const st = useSuite.getState();
    const sub: Subtitle = { id: line.id, speaker: line.speaker, name: SPEAKER_NAME[line.speaker], text, tier: 2, t: physio.t };
    handle = speak(text, line.speaker, () => { handle = null; if (useSuite.getState().subtitle?.id === line.id) useSuite.setState({ subtitle: null }); done(); },
      () => useSuite.setState((s) => ({ speaking: s.speaking + 1 })),
      (err) => useSuite.getState().log({ type: 'dialogue.speechError', payload: { id: line.id, error: err.slice(0, 80) } }));
    sub.tier = handle.tier;
    useSuite.setState({ subtitle: sub, history: [...st.history, sub].slice(-50) });
    st.log({ type: 'dialogue.line', payload: { id: line.id, speaker: line.speaker, tier: handle.tier, text } });
    for (const ef of line.effects) if (ef.kind === 'highlight') useSuite.setState({ highlight: ef.target });
  },
  stop: () => handle?.stop(),
}, () => physio.t); // cooldowns run on session time

function flowContext(s: { scenario: Scenario | null; prep: Record<PrepItem, boolean> }): FlowContext {
  const p = s.prep;
  return { scenarioKind: s.scenario?.kind ?? null, availableKinds: AVAILABLE_KINDS, prepComplete: PREP_ORDER.every((k) => p[k]), capMask: p.cap && p.mask, handRub: p.rub,
    readinessPassed: false, timeOutDone: false, signOutDone: false };
}

const newId = () => `s${Date.now().toString(36)}${Math.floor(performance.now() * 1000 % 1e6).toString(36)}`;
/** Session seed: fixed by ?seed=N in the address (for tests and replays), otherwise from the clock. */
function sessionSeed(): number {
  const q = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('seed') : null;
  const n = q && /^\d{1,10}$/.test(q) ? Number(q) >>> 0 : 0;
  return n || ((Date.now() & 0x7fffffff) >>> 0) || 1;
}

let unsubNumerics: (() => void) | null = null;

export const useSuite = create<SuiteState>((set, get) => ({
  stage: 'ENTRY', scenario: null, seed: sessionSeed(), events: [], vitals: null, paused: false,
  audio: { unlocked: false, webAudio: false, speech: false }, subtitle: null, history: [], speaking: 0, heldOnce: false, prep: { cap: false, mask: false, rub: false, gown: false, gloves: false }, complication: null, timeout: null, mode: 'guided',
  lastBlocked: null, report: null, saved: null, createdAt: new Date().toISOString(), sessionId: newId(), highlight: null,

  log: (d) => {
    const e = { t: Math.round(physio.t * 1000) / 1000, ...d } as SuiteEvent;
    set((s) => ({ events: s.events.length < 20000 ? [...s.events, e] : s.events }));
    if (d.type === 'exam.grab') set({ heldOnce: true });
    if (d.type === 'monitor.look') {
      const c = get().complication;
      if (c && c.phase === 'active') { set({ complication: { ...c, phase: 'acked', at: physio.t } }); get().log({ type: 'complication', payload: { id: c.id, phase: 'ack', label: 'Monitor checked' } }); get().sayLine('comp.af.ack'); }
      else get().sayLine('exam.vitals');
    }
    if (d.type === 'exam.grab' || d.type === 'exam.inspect' || d.type === 'session.abort') physio.recorder.mark(physio.t, d.type === 'exam.inspect' ? `Identified ${d.payload.part}` : d.type === 'exam.grab' ? 'Picked up the heart' : 'Session stopped');
  },

  go: (to) => {
    const s = get(); const r = canTransition(s.stage, to, flowContext(s));
    if (!r.ok) { set({ lastBlocked: r.reason }); return false; }
    const from = s.stage;
    set({ stage: to, lastBlocked: null, highlight: null });
    get().log({ type: 'stage', payload: { from, to } });
    // the team speaks when a stage begins
    const say = get().sayLine;
    if (to === 'TEAM_BRIEFING') { say('brief.welcome'); say('brief.monitor'); }
    if (to === 'PREP_CAP_MASK') say('prep.welcome');
    if (to === 'SCRUB') say('prep.rub');
    if (to === 'GOWN_GLOVE') say('prep.gown');
    if (to === 'SCENARIO_SELECT' && from === 'GOWN_GLOVE') say('prep.done');
    if (to === 'ANATOMY_EXAM') say('exam.intro');
    if (to === 'SKILLS') say('skills.intro');
    if (to === 'COMPLETE') say('exam.done');
    return true;
  },

  chooseScenario: (sc) => set({ scenario: sc }),

  enter: () => {
    const a = unlockAudio();
    set({ audio: { unlocked: true, webAudio: a.webAudio, speech: a.speech } });
    get().log({ type: 'audio.unlock', payload: { webAudio: a.webAudio, speech: a.speech } });
    const sc = get().scenario ?? EXAM;
    physio.start(get().seed, sc.physio.hr, sc.physio.cond);
    unsubNumerics?.(); unsubNumerics = physio.onNumerics((v) => set({ vitals: v }));
    get().go('TEAM_BRIEFING');
  },

  pause: () => { if (get().paused) return; physio.pause(); scheduler.reset(); set({ paused: true, subtitle: null }); get().log({ type: 'session.pause', payload: {} }); },
  resume: () => { if (!get().paused) return; physio.resume(); set({ paused: false }); get().log({ type: 'session.resume', payload: {} }); },

  abort: () => {
    const s = get(); if (!canTransition(s.stage, 'ABORTED', flowContext(s)).ok) return;
    get().log({ type: 'session.abort', payload: { at: s.stage } });
    scheduler.reset();
    get().go('ABORTED');
    get().finish();
  },

  sayLine: (id) => {
    const line = lineById(id); if (!line) return;
    const s = get();
    const view: LineView = { stage: s.stage, vitals: s.vitals, heldOnce: s.heldOnce, lookedAtMonitor: s.events.some((e) => e.type === 'monitor.look') };
    if (!line.conditions(view)) return;
    const text = renderText(line.text, s.vitals); if (!text) return;
    scheduler.say(line, text);
  },

  /** End the session: close the recording, build the report from it and the event log, save it, show it. */
  finish: () => {
    const s = get();
    if (s.stage === 'ANATOMY_EXAM' || s.stage === 'SKILLS') get().go('COMPLETE');
    const rec = physio.recorder.finish();
    const rep = buildReport({ id: s.sessionId, createdAt: s.createdAt, seed: s.seed, scenario: s.scenario ?? EXAM, events: get().events, recording: rec, endedAt: physio.t });
    physio.stop();
    set({ report: rep });
    void saveSession(rep).then((r) => set({ saved: r }));
    const st = get().stage;
    if (st === 'COMPLETE' || st === 'ABORTED') { const from = st; set({ stage: 'REPORT' }); get().log({ type: 'stage', payload: { from, to: 'REPORT' } }); }
  },

  don: (item, hand) => {
    const s = get();
    const turn: Partial<Record<Stage, PrepItem[]>> = { PREP_CAP_MASK: ['cap', 'mask'], SCRUB: ['rub'], GOWN_GLOVE: s.prep.gown ? ['gloves'] : ['gown'] };
    const allowed = (turn[s.stage] ?? []).filter((k) => !s.prep[k]);
    const inOrder = allowed.includes(item);
    get().log({ type: 'prep.don', payload: { item, hand, inOrder } });
    if (!inOrder) { const next = allowed[0] ?? PREP_ORDER.find((k) => !s.prep[k]); set({ lastBlocked: next ? `Not yet: first the ${PREP_NAME[next]}.` : null }); if (next) get().sayLine('prep.order'); return false; }
    const prep = { ...s.prep, [item]: true };
    set({ prep, lastBlocked: null });
    if (item === 'gown') useFirstPerson.getState().set({ gown: true });
    if (item === 'gloves') useFirstPerson.getState().set({ gloves: true });
    if (s.stage === 'PREP_CAP_MASK' && prep.cap && prep.mask) get().go('SCRUB');
    else if (s.stage === 'SCRUB' && prep.rub) get().go('GOWN_GLOVE');
    else if (s.stage === 'GOWN_GLOVE' && prep.gown && prep.gloves) get().go('SCENARIO_SELECT');
    return true;
  },

  startComplication: (id) => {
    if (get().complication) return;
    physio.setCondition(id);
    physio.recorder.mark(physio.t, 'Complication: atrial fibrillation (simulated)');
    monitorEvent.text = 'EVENT: atrial fibrillation (simulated)'; monitorEvent.alarm = true;
    set({ complication: { id, phase: 'active', t0: physio.t, at: physio.t } });
    get().log({ type: 'complication', payload: { id, phase: 'start', label: 'Atrial fibrillation (simulated)' } });
    get().sayLine('comp.af');
  },

  /** Runs twice a second: an unacknowledged complication is missed after 25 s; it resolves 12 s after ack or miss. */
  tickComplication: () => {
    const c = get().complication; if (!c || c.phase === 'done' || get().paused) return;
    const now = physio.t;
    if (c.phase === 'active' && now - c.t0 > 25) {
      set({ complication: { ...c, phase: 'missed', at: now } });
      get().log({ type: 'complication', payload: { id: c.id, phase: 'missed', label: 'Monitor not checked within 25 s' } });
      get().sayLine('comp.af.missed');
    } else if ((c.phase === 'acked' || c.phase === 'missed') && now - c.at > 12) {
      physio.setCondition('normal');
      physio.recorder.mark(now, 'Back in sinus rhythm (simulated)');
      monitorEvent.text = 'Back in sinus rhythm (simulated)'; monitorEvent.alarm = false;
      setTimeout(() => { if (!monitorEvent.alarm) monitorEvent.text = ''; }, 6000);
      set({ complication: { ...c, phase: 'done', at: now } });
      get().log({ type: 'complication', payload: { id: c.id, phase: 'end', label: 'Back in sinus rhythm (simulated)' } });
      get().sayLine('comp.af.end');
    }
  },

  startTimeout: () => {
    if (get().timeout) return;
    set({ timeout: { item: 0, done: false, skipped: false } });
    get().sayLine(TIMEOUT_ITEMS[0].line);
  },
  confirmTimeout: () => {
    const t = get().timeout; if (!t || t.done) return;
    get().log({ type: 'timeout', payload: { item: t.item, text: TIMEOUT_ITEMS[t.item].item } });
    const next = t.item + 1;
    if (next >= TIMEOUT_ITEMS.length) { set({ timeout: { item: next, done: true, skipped: false } }); get().sayLine('timeout.done'); }
    else { set({ timeout: { item: next, done: false, skipped: false } }); get().sayLine(TIMEOUT_ITEMS[next].line); }
  },
  skipTimeout: () => {
    const t = get().timeout; if (t?.done) return;
    get().log({ type: 'timeout', payload: { item: -1, text: 'time out skipped', skipped: true } });
    set({ timeout: { item: t?.item ?? 0, done: true, skipped: true } });
  },
  setMode: (m) => set({ mode: m }),

  skipPrep: () => {
    get().log({ type: 'prep.skip', payload: {} });
    useFirstPerson.getState().set({ gown: true, gloves: true });
    get().go('SCENARIO_SELECT');
  },

  resetAll: () => {
    monitorEvent.text = ''; monitorEvent.alarm = false;
    scheduler.reset(); unsubNumerics?.(); unsubNumerics = null; physio.reset();
    set({ stage: 'ENTRY', scenario: null, seed: sessionSeed(), events: [], vitals: null, paused: false, subtitle: null, history: [], speaking: 0, heldOnce: false, prep: { cap: false, mask: false, rub: false, gown: false, gloves: false }, complication: null, timeout: null,
      lastBlocked: null, report: null, saved: null, createdAt: new Date().toISOString(), sessionId: newId(), highlight: null });
  },
}));
