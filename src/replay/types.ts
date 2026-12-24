// The action-log format: every input that changes a hands-on procedure, in order, with the simulated time and
// the step it happened in. Replaying a log on the same procedure version gives the same run, step by step,
// because the procedure runtime has no randomness (Verified: no Math.random in src/procedures/runtime.ts) and
// live frames are driven with times rounded to whole milliseconds that the log stores exactly.
import type { SurpriseKind } from '../procedures/surprises';
import type { ToolId } from '../procedures/defs';

export const REPLAY_FORMAT = 'cardioverse-replay';
/** Bump when the meaning of any field or action changes; older logs are then refused rather than misread. */
export const REPLAY_VERSION = 1;

/** One frame: [dtMs, dir (-1, 0, 1), slow (0/1), move time in 1/100 ms, rotation in 1/100 degree]. Idle frames are [dtMs]. */
export type Frame = [number] | [number, number, number, number, number];

export type Action =
  | { a: 'pick'; target: ToolId }
  | { a: 'putBack' }
  | { a: 'click'; target: string }
  | { a: 'surface'; v: [number, number, number] }
  | { a: 'holdStart' } | { a: 'holdEnd' } | { a: 'press' }
  | { a: 'choose'; target: string }
  | { a: 'rotate'; v: number }
  /** A single nudge (mouse wheel): direction and move time in 1/100 ms. */
  | { a: 'nudge'; v: number; md: number }
  /** free = 1 when the hint costs nothing (Learn mode). */
  | { a: 'hint'; free: number }
  | { a: 'frames'; f: Frame[] };

/** An action as logged: the simulated time it happened (s) and the index and id of the step that was current. */
export type LoggedAction = Action & { t: number; step: number; stepId: string };

export interface ActionLog {
  format: typeof REPLAY_FORMAT;
  version: number;
  procedure: string;
  /** Fingerprint of the procedure's step list (src/assessment/version.ts). */
  procedureVersion: string;
  /** Case seed, when the case was generated from one (null otherwise). */
  seed: number | null;
  surprise: SurpriseKind | null;
  /** Pericardial fluid at the start (the drain case starts with fluid). */
  fluid: number;
  /** Who produced it: a student's session, or the scripted reference. */
  source: 'student' | 'scripted-reference';
  actions: LoggedAction[];
  /** The run's own log at the end ([time, kind, text]); a replay is checked against it. */
  events: [number, string, string][];
}
