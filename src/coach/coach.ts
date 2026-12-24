// Attending Coach: Hint, Explain and Debrief for the running hands-on procedure.
// Every answer is built from one JSON state payload (coachState) and the simulator's own data: the 14
// procedures' steps and the 24 instruments' cards. The local engine is deterministic and works offline.
// An optional model endpoint (Settings) receives the same payload; its reply is shown only if it names no
// procedure or instrument outside that payload, otherwise the local answer is used.
import { PROCEDURES, TOOLS, TRAY, type Step, type ToolId } from '../procedures/defs';
import { TREATMENTS, CONDITIONS, type TreatmentId } from '../engine/conditions';
import type { Assessment } from '../assessment/types';
import { KEYS, readJSON, writeJSON } from '../app/storage';

export type CoachMode = 'hint' | 'explain' | 'debrief';

/** Everything the coach may use. Nothing else about the student or the case is sent or read. */
export interface CoachState {
  v: 1;
  procedureId: TreatmentId | null;
  procedureName: string | null;
  stepIndex: number | null;
  stepCount: number | null;
  step: { kind: string; text: string; label: string | null; instrument: ToolId | null } | null;
  selectedInstrument: ToolId | null;
  vitals: { hr: number | null; sbp: number | null; dbp: number | null; spo2: number | null; rhythm: string };
  complicationActive: { name: string; why: string; recognized: boolean } | null;
  trainingMode: 'learn' | 'practice' | 'exam' | null;
  caseDone: boolean;
  /** Offset from the target mark (mm) and tolerance, when the step asks for a position. */
  position: { offMm: number; tolMm: number } | null;
  assessment: Pick<Assessment, 'overall' | 'domains' | 'feedback' | 'label'> | null;
}

export interface CoachAnswer { mode: CoachMode; title: string; lines: string[]; source: 'local' | 'model' }

export const PROCEDURE_IDS = TREATMENTS.map(([id]) => id);
export const INSTRUMENT_IDS = [...TRAY];

const tool = (t: ToolId | null) => (t ? TOOLS[t].name : null);
const lc = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** Plain description of what the current step asks for, by kind. */
function doNext(s: CoachState, st: Step): string {
  const label = s.step?.label;
  switch (st.kind) {
    case 'target': return 'Click the lit target on the heart or body (the marked entry point or structure).';
    case 'reach': return 'Push the device forward (hold Push, the up arrow, or the left thumbstick in VR) until the step completes at the mark.';
    case 'place': return s.position ? `Bring the tip onto the mark: it is ${Math.abs(s.position.offMm).toFixed(1)} mm ${s.position.offMm > 0 ? 'past' : 'short of'} it; anything within ±${s.position.tolMm} mm counts. Use Fine +/− for the last millimeters.` : 'Move the tip onto the mark and stop inside the tolerance band.';
    case 'hold': return `Hold ${label ?? 'the action'} until the gauge fills (about ${st.seconds} s); let go early and it does not count.`;
    case 'press': return `Press ${label ?? 'the action button'}.`;
    case 'choice': return 'Read the monitor and the patient, then choose the answer. The rhythm label and the vital signs are the clues.';
    case 'rotate': return `Turn the device until the angle is within ±${st.tol}°, then press ${label ?? 'the button'}.`;
    case 'points': return st.act === 'stitch' ? 'Place each stitch on the marked points; avoid the points marked as risky.' : st.act === 'cut' ? 'Click the marked points along the cut line, in order.' : 'Click each marked point.';
  }
}

function vitalsLine(v: CoachState['vitals']): string {
  const parts = [`rhythm: ${lc(v.rhythm)}`];
  if (v.hr != null) parts.push(`heart rate ${Math.round(v.hr)}/min`);
  if (v.sbp != null && v.dbp != null) parts.push(`blood pressure ${Math.round(v.sbp)}/${Math.round(v.dbp)}`);
  if (v.spo2 != null) parts.push(`SpO2 ${Math.round(v.spo2)}%`);
  return `Monitor now: ${parts.join(', ')}.`;
}

/** The deterministic local coach. Same state in, same answer out. */
export function localCoach(mode: CoachMode, s: CoachState): CoachAnswer {
  const answer = (title: string, lines: string[]): CoachAnswer => ({ mode, title, lines, source: 'local' });
  if (mode === 'debrief') {
    if (!s.caseDone || !s.assessment) return answer('Debrief', ['The debrief opens when the case is finished.']);
    const a = s.assessment; const scored = a.domains.filter((d) => d.score != null);
    const weakest = [...scored].sort((x, y) => x.score! - y.score!)[0];
    const strongest = [...scored].sort((x, y) => y.score! - x.score!)[0];
    return answer(`Debrief · ${a.overall}/5`, [
      ...(strongest ? [`Strongest: ${lc(strongest.name)} (${strongest.score}/5): ${strongest.basis}.`] : []),
      ...(weakest && weakest !== strongest ? [`Work on: ${lc(weakest.name)} (${weakest.score}/5): ${weakest.basis}.`] : []),
      ...a.feedback.slice(0, 3),
      a.label,
    ]);
  }
  if (!s.procedureId || !s.step) {
    return answer(mode === 'hint' ? 'Hint' : 'Explain', [s.caseDone ? 'The procedure is finished. Open the debrief for your results.' : 'Start a procedure (Training, or the side panel) and the coach will follow each step.']);
  }
  if (s.trainingMode === 'exam') return answer(mode === 'hint' ? 'Hint' : 'Explain', ['No coaching in the exam: use the monitor, the views and the instrument cards.']);
  const def = PROCEDURES[s.procedureId]; const st = def.steps.find((x) => x.text === s.step!.text) ?? (s.stepIndex != null ? def.steps[s.stepIndex] : undefined);
  const head = `Step ${(s.stepIndex ?? 0) + 1} of ${s.stepCount}`;
  const need = s.step.instrument;
  if (mode === 'hint') {
    const lines: string[] = [];
    if (s.complicationActive && !s.complicationActive.recognized) lines.push('The monitor changed suddenly. Before anything else, name what you see on the monitor.');
    if (need && s.selectedInstrument !== need) lines.push(`Pick up the ${tool(need)} first${s.selectedInstrument ? ` (you are holding the ${tool(s.selectedInstrument)})` : ''}.`);
    else if (st) lines.push(doNext(s, st));
    lines.push(`Step: ${s.step.text}`);
    return answer(`Hint · ${head}`, lines);
  }
  // explain
  const lines: string[] = [];
  if (need) lines.push(`${TOOLS[need].name}: ${TOOLS[need].what} ${TOOLS[need].how}`);
  if (st?.done) lines.push(`When this step is done: ${st.done}`);
  lines.push(`${def.name}: ${def.summary}`);
  if (s.complicationActive) lines.push(`${s.complicationActive.recognized ? s.complicationActive.name + ': ' : ''}${s.complicationActive.recognized ? s.complicationActive.why : 'Something changed on the monitor that was not caused by a mistake. Compare the rhythm with a moment ago.'}`);
  lines.push(vitalsLine(s.vitals));
  return answer(`Explain · ${head}`, lines);
}

/* ---------------------------------------------------------------- optional model endpoint */
export interface CoachSettings { v: 1; endpoint: string }
export function readCoachSettings(): CoachSettings { const c = readJSON<CoachSettings>(KEYS.coach); return c && c.v === 1 && typeof c.endpoint === 'string' ? c : { v: 1, endpoint: '' }; }
export function writeCoachSettings(c: CoachSettings) { writeJSON(KEYS.coach, c); }

const KNOWN_NAMES = [...PROCEDURE_IDS.map((id) => PROCEDURES[id].name), ...INSTRUMENT_IDS.map((t) => TOOLS[t].name)];

/** A model reply is accepted only if every procedure or instrument it names is the current one, or the step's. */
export function groundedReply(text: string, s: CoachState): boolean {
  const allowed = new Set([s.procedureName, tool(s.step?.instrument ?? null), tool(s.selectedInstrument)].filter(Boolean) as string[]);
  return KNOWN_NAMES.every((n) => allowed.has(n) || !new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(text));
}

export async function askCoach(mode: CoachMode, s: CoachState, opts: { endpoint?: string; online?: boolean; timeoutMs?: number } = {}): Promise<CoachAnswer> {
  const local = localCoach(mode, s);
  const endpoint = opts.endpoint ?? readCoachSettings().endpoint;
  const online = opts.online ?? (typeof navigator === 'undefined' || navigator.onLine !== false);
  if (!endpoint || !online || s.trainingMode === 'exam') return local;
  const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), opts.timeoutMs ?? 4000);
  try {
    const r = await fetch(endpoint, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctl.signal,
      body: JSON.stringify({ mode, state: s, allowedProcedures: PROCEDURE_IDS, allowedInstruments: INSTRUMENT_IDS, conditions: Object.keys(CONDITIONS),
        instructions: 'Answer only about the given state. Do not give medical advice. This is a training simulator, not clinical guidance.' }),
    });
    if (!r.ok) return local;
    const j = await r.json() as { text?: unknown };
    const text = typeof j.text === 'string' ? j.text.trim().slice(0, 700) : '';
    if (!text || !groundedReply(text, s)) return local;
    return { mode, title: local.title, lines: [text], source: 'model' };
  } catch { return local; } finally { clearTimeout(timer); }
}
