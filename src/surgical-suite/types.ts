// Shared types for the Surgical Suite: stages, scenarios, the append-only event log, physiology snapshots.
// Educational simulation, not clinically validated.

/** Every stage of the Suite's experience flow (§6 of the brief). */
export type Stage =
  | 'ENTRY' | 'TEAM_BRIEFING' | 'SCENARIO_SELECT'
  | 'PREP_CAP_MASK' | 'SCRUB' | 'GOWN_GLOVE' | 'READINESS_AND_SIGN_IN' | 'TIME_OUT'
  | 'PROCEDURE' | 'ANATOMY_EXAM' | 'SKILLS'
  | 'COMPLETE' | 'ABORTED' | 'SIGN_OUT' | 'REPORT' | 'REPLAY';

export type ScenarioKind = 'exam' | 'pci' | 'teer' | 'savr' | 'tavr';

export interface SourceRef { title: string; publisher: string; url: string }

/** A scenario is data. Phase 1 ships one: the Anatomy Examination (heart on a sterile examination tray). */
export interface Scenario {
  id: string;
  version: number;
  kind: ScenarioKind;
  title: string;
  summary: string;
  /** fictional patient; never a real person */
  patient: { label: string; age: number; sex: 'F' | 'M'; note: string };
  /** physiology start state for the worker */
  physio: { cond: 'normal'; hr: number };
  setting: string;
  sources: SourceRef[];
  medicalReviewStatus: 'unreviewed' | 'reviewed';
  reviewer?: string;
}

export type Hand = 'left' | 'right' | 'both' | 'mouse' | 'keyboard';
/** Preparation items, in the order they are put on. */
export type PrepItem = 'cap' | 'mask' | 'rub' | 'gown' | 'gloves';
export const PREP_ORDER: PrepItem[] = ['cap', 'mask', 'rub', 'gown', 'gloves'];

/** Append-only session events: the backbone for assessment, the report and replay. t = seconds since the session began. */
export type SuiteEvent =
  | { t: number; type: 'stage'; payload: { from: Stage; to: Stage } }
  | { t: number; type: 'session.pause'; payload: Record<string, never> }
  | { t: number; type: 'session.resume'; payload: Record<string, never> }
  | { t: number; type: 'session.abort'; payload: { at: Stage } }
  | { t: number; type: 'audio.unlock'; payload: { webAudio: boolean; speech: boolean } }
  | { t: number; type: 'dialogue.line'; payload: { id: string; speaker: Speaker; tier: VoiceTier; text: string } }
  | { t: number; type: 'dialogue.speechError'; payload: { id: string; error: string } }
  | { t: number; type: 'exam.grab'; payload: { hand: Hand } }
  | { t: number; type: 'exam.release'; payload: { hand: Hand; heldS: number; returnedToTray: boolean; dropped: boolean } }
  | { t: number; type: 'exam.rotate'; payload: { deg: number; hand: Hand } }
  | { t: number; type: 'exam.inspect'; payload: { part: string } }
  | { t: number; type: 'skills.pick'; payload: { tool: string; hand: Hand; correct: boolean } }
  | { t: number; type: 'skills.step'; payload: { step: string; tool: string; hand: Hand } }
  | { t: number; type: 'skills.error'; payload: { step: string; kind: string } }
  | { t: number; type: 'skills.demo'; payload: { step: string } }
  | { t: number; type: 'prep.don'; payload: { item: PrepItem; hand: Hand; inOrder: boolean } }
  | { t: number; type: 'prep.skip'; payload: Record<string, never> }
  | { t: number; type: 'complication'; payload: { id: string; phase: 'start' | 'ack' | 'missed' | 'end'; label: string } }
  | { t: number; type: 'timeout'; payload: { item: number; text: string; skipped?: boolean } }
  | { t: number; type: 'voice'; payload: { heard: string; action: string } }
  | { t: number; type: 'mode'; payload: { mode: 'guided' | 'assessment' } }
  | { t: number; type: 'station'; payload: { action: string } }
  | { t: number; type: 'monitor.look'; payload: { via: 'hover' | 'gaze' | 'keyboard' | 'voice' } }
  | { t: number; type: 'physio.marker'; payload: { label: string } };

export type SuiteEventType = SuiteEvent['type'];

export type Speaker = 'SURGEON' | 'SCRUB_NURSE' | 'ANAESTHETIST';
/** 1 = pre-generated audio file, 2 = browser speech synthesis, 0 = subtitles only (no speech available) */
export type VoiceTier = 0 | 1 | 2;

/** Numerics from the physiology worker (sent at 1 Hz). */
export interface Numerics {
  t: number;
  hr: number | null;
  sbp: number | null; dbp: number | null; map: number;
  spo2: number | null;
  etco2: number; rr: number;
  temp: number;
  co: number;
  rhythm: string;
}

export const LABEL = 'Educational simulation — not clinically validated.';
export const REPORT_LABEL = 'Educational simulation results — not clinically validated.';
