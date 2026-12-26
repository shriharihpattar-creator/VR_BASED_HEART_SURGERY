// Strict validation of Suite session records read back from IndexedDB (or imported): storage is untrusted.
// Rejects anything malformed, oversized or with unexpected types; never evaluates content.
import type { SuiteReport } from '../reporting/report';

export const MAX_RECORD_BYTES = 2 * 1024 * 1024;
const MAX_EVENTS = 20000, MAX_NUMERICS = 4 * 3600, MAX_STRIPS = 200, MAX_STRIP_SAMPLES = 250 * 40;
const EVENT_TYPES = new Set(['stage', 'session.pause', 'session.resume', 'session.abort', 'audio.unlock', 'dialogue.line', 'dialogue.speechError', 'exam.grab', 'exam.release', 'exam.rotate', 'exam.inspect', 'monitor.look', 'physio.marker', 'skills.pick', 'skills.step', 'prep.don', 'prep.skip', 'skills.error', 'skills.demo', 'complication', 'timeout', 'voice', 'mode', 'station']);

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const isStr = (x: unknown, max = 500): x is string => typeof x === 'string' && x.length <= max;
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const isNumOrNull = (x: unknown) => x === null || isNum(x);

/** Rough size of a record (typed arrays counted by byte length). */
export function approxBytes(x: unknown, depth = 0): number {
  if (depth > 8) return Infinity;
  if (x == null) return 4;
  if (typeof x === 'string') return x.length * 2;
  if (typeof x === 'number' || typeof x === 'boolean') return 8;
  if (ArrayBuffer.isView(x)) return x.byteLength;
  if (Array.isArray(x)) { let s = 0; for (const v of x) { s += approxBytes(v, depth + 1); if (s > MAX_RECORD_BYTES) return s; } return s; }
  if (typeof x === 'object') { let s = 0; for (const [k, v] of Object.entries(x)) { s += k.length * 2 + approxBytes(v, depth + 1); if (s > MAX_RECORD_BYTES) return s; } return s; }
  return Infinity;
}

export type Validation = { ok: true; value: SuiteReport } | { ok: false; reason: string };

export function validateReport(raw: unknown): Validation {
  if (!isObj(raw)) return { ok: false, reason: 'not an object' };
  if (approxBytes(raw) > MAX_RECORD_BYTES) return { ok: false, reason: 'too large' };
  if (raw.v !== 1) return { ok: false, reason: 'unknown version' };
  if (!isStr(raw.id, 64) || !/^[A-Za-z0-9_-]+$/.test(raw.id)) return { ok: false, reason: 'bad id' };
  if (!isStr(raw.label) || !isStr(raw.createdAt, 40) || Number.isNaN(Date.parse(raw.createdAt))) return { ok: false, reason: 'bad header' };
  if (!isNum(raw.durationS) || raw.durationS < 0 || raw.durationS > 24 * 3600 || !isNum(raw.seed)) return { ok: false, reason: 'bad numbers' };
  if (raw.completion !== 'complete' && raw.completion !== 'aborted') return { ok: false, reason: 'bad completion' };
  const sc = raw.scenario; if (!isObj(sc) || !isStr(sc.id, 64) || !isStr(sc.title) || !isNum(sc.version)) return { ok: false, reason: 'bad scenario' };
  const ev = raw.events; if (!Array.isArray(ev) || ev.length > MAX_EVENTS) return { ok: false, reason: 'bad events' };
  for (const e of ev) if (!isObj(e) || !isNum(e.t) || !isStr(e.type, 40) || !EVENT_TYPES.has(e.type) || !isObj(e.payload)) return { ok: false, reason: 'bad event' };
  const tk = raw.tasks as Record<string, unknown> | undefined;
  if (tk !== undefined && !(isObj(tk) && Array.isArray(tk.completed) && Array.isArray(tk.missed) && Array.isArray(tk.mistakes) && Array.isArray(tk.complications) && isObj(tk.assessment) && isNum((tk.assessment as Record<string, unknown>).score))) return { ok: false, reason: 'bad tasks' };
  const rec = raw.recording; if (!isObj(rec) || rec.v !== 1 || !Array.isArray(rec.numerics) || rec.numerics.length > MAX_NUMERICS || !Array.isArray(rec.strips) || rec.strips.length > MAX_STRIPS || !Array.isArray(rec.markers)) return { ok: false, reason: 'bad recording' };
  for (const n of rec.numerics) if (!isObj(n) || !isNum(n.t) || !isNumOrNull(n.hr) || !isNumOrNull(n.sbp) || !isNumOrNull(n.dbp) || !isNum(n.map) || !isNumOrNull(n.spo2) || !isNum(n.etco2) || !isNum(n.temp) || !isStr(n.rhythm, 120)) return { ok: false, reason: 'bad numerics' };
  for (const s of rec.strips) if (!isObj(s) || !isStr(s.label, 120) || !isNum(s.t0) || !isNum(s.fs) || !(s.codes instanceof Int16Array) || s.codes.length > MAX_STRIP_SAMPLES || s.n !== s.codes.length) return { ok: false, reason: 'bad strip' };
  if (!Array.isArray(raw.feedback) || !raw.feedback.every((f) => isStr(f, 400))) return { ok: false, reason: 'bad feedback' };
  if (!Array.isArray(raw.timeline) || !Array.isArray(raw.dialogue) || !isObj(raw.vitals) || !isObj(raw.interactions) || !Array.isArray(raw.stages)) return { ok: false, reason: 'bad body' };
  return { ok: true, value: raw as unknown as SuiteReport };
}
