// The running procedure and the live inputs that drive it (held buttons, keys, the VR thumbstick).
import type { ProcGeometry } from './geometry';
import type { ProcedureRun } from './runtime';
import type { AssessmentRecorder } from '../assessment/recorder';
import type { ActionLogger } from '../replay/drive';

export const session: {
  geo: ProcGeometry | null;
  run: ProcedureRun | null;
  /** Read-only observer measuring the running procedure for the debrief assessment. */
  rec: AssessmentRecorder | null;
  /** Logs every input to the running procedure (and applies it), for replay and the reference comparison. */
  log: ActionLogger | null;
  /** Builds the procedure geometry and scene now if the idle-time build has not run yet. */
  ensureProcedures: () => void;
  /** Seconds into the case when the procedure started (for the debrief timeline). */
  offset: number;
  input: { dir: number; slow: boolean; turn: number; stick: number };
} = { geo: null, run: null, rec: null, log: null, ensureProcedures: () => {}, offset: 0, input: { dir: 0, slow: false, turn: 0, stick: 0 } };
