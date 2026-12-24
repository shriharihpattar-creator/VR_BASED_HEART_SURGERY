// The running procedure and the live inputs that drive it (held buttons, keys, the VR thumbstick).
import type { ProcGeometry } from './geometry';
import type { ProcedureRun } from './runtime';
import type { AssessmentRecorder } from '../assessment/recorder';

export const session: {
  geo: ProcGeometry | null;
  run: ProcedureRun | null;
  /** Read-only observer measuring the running procedure for the debrief assessment. */
  rec: AssessmentRecorder | null;
  /** Seconds into the case when the procedure started (for the debrief timeline). */
  offset: number;
  input: { dir: number; slow: boolean; turn: number; stick: number };
} = { geo: null, run: null, rec: null, offset: 0, input: { dir: 0, slow: false, turn: 0, stick: 0 } };
