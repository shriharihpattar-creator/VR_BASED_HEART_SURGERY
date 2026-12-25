// The Suite's single session store. The physiology worker stays the source of truth for physiology: the store keeps
// only the latest numerics snapshot (updated at 1 Hz) and a handle to the client that owns the recording.
import { create } from 'zustand';
import { canTransition, type FlowContext } from './stageMachine';
import { AVAILABLE_KINDS, EXAM } from '../scenarios';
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
}

export const physio = new PhysioClient();

let handle: SpeakHandle | null = null;
const scheduler = new DialogueScheduler({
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

function flowContext(s: { scenario: Scenario | null }): FlowContext {
  return { scenarioKind: s.scenario?.kind ?? null, availableKinds: AVAILABLE_KINDS, prepComplete: false, readinessPassed: false, timeOutDone: false, signOutDone: false };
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
  audio: { unlocked: false, webAudio: false, speech: false }, subtitle: null, history: [], speaking: 0, heldOnce: false,
  lastBlocked: null, report: null, saved: null, createdAt: new Date().toISOString(), sessionId: newId(), highlight: null,

  log: (d) => {
    const e = { t: Math.round(physio.t * 1000) / 1000, ...d } as SuiteEvent;
    set((s) => ({ events: s.events.length < 20000 ? [...s.events, e] : s.events }));
    if (d.type === 'exam.grab') set({ heldOnce: true });
    if (d.type === 'monitor.look') get().sayLine('exam.vitals');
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

  resetAll: () => {
    scheduler.reset(); unsubNumerics?.(); unsubNumerics = null; physio.reset();
    set({ stage: 'ENTRY', scenario: null, seed: sessionSeed(), events: [], vitals: null, paused: false, subtitle: null, history: [], speaking: 0, heldOnce: false,
      lastBlocked: null, report: null, saved: null, createdAt: new Date().toISOString(), sessionId: newId(), highlight: null });
  },
}));
