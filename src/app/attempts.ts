// Every finished training attempt, saved in the browser (IndexedDB) and exportable as CSV or JSON.
// Records are schemaless objects; fields added later are optional and old records are read through
// normalizeAttempt(), so no IndexedDB upgrade is needed and nothing saved earlier is changed or lost.
import type { Assessment } from '../assessment/types';
import type { ActionLog } from '../replay/types';
import { addToProgress, clearProgressSummary, EMPTY_PROGRESS, readProgress, writeProgress } from './storage';
import { ASSESSMENT_LABEL, ASSESSMENT_VERSION } from '../assessment/types';
export interface Attempt {
  id?: number;
  date: string;            // ISO time
  mode: 'learn' | 'practice' | 'exam';
  condition: string;       // condition id
  conditionName: string;
  diagnosis: string;       // what the student diagnosed first ('' when the case skipped diagnosis)
  diagnosisCorrect: boolean;
  treatment: string;
  treatmentCorrect: boolean;
  wrongDiagnoses: number;
  wrongTreatments: number;
  wrongActions: number;
  complications: number;
  hints: number;
  secondsToDiagnosis: number;
  totalSeconds: number;
  solved: boolean;
  score: number;
  /** Record format: 1 = before assessments (no field saved), 2 = may carry procedure and assessment. */
  v?: number;
  /** Hands-on procedure id, when the attempt reached one. */
  procedure?: string;
  /** Objective procedural metrics and domain scores (training feedback, not clinically validated). */
  assessment?: Assessment;
  /** Every input of the hands-on procedure, replayable (src/replay). */
  replay?: ActionLog;
  /** Seeded case: seed, level 1-3, and whether the time limit ended it. */
  seed?: number; level?: number; timedOut?: boolean;
  /** Comfort for this attempt: Fast Motion Sickness ratings (0-20) before and after, settings, frame times. */
  comfort?: AttemptComfort;
}

export interface AttemptComfort {
  fmsPre: number | null; fmsPost: number | null;
  vignette: string; seated: boolean; snapDeg: number; vr: boolean;
  /** Frame times from the render loop (browser-measured, not GPU time). */
  frames: { p50: number; p95: number; fps: number; targetHz: number | null; slowShare: number | null } | null;
}

export const ATTEMPT_FORMAT = 2;

/** Read any saved record, old or new, as the current shape. Never throws; unknown fields are kept. */
export function normalizeAttempt(raw: unknown): Attempt {
  const a = (raw && typeof raw === 'object' ? raw : {}) as Partial<Attempt> & Record<string, unknown>;
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  const str = (v: unknown) => (typeof v === 'string' ? v : '');
  const assessment = a.assessment && typeof a.assessment === 'object' && Array.isArray((a.assessment as Assessment).domains) ? a.assessment as Assessment : undefined;
  return {
    ...a,
    date: str(a.date), mode: a.mode === 'learn' || a.mode === 'exam' ? a.mode : 'practice', condition: str(a.condition), conditionName: str(a.conditionName),
    diagnosis: str(a.diagnosis), diagnosisCorrect: !!a.diagnosisCorrect, treatment: str(a.treatment), treatmentCorrect: !!a.treatmentCorrect,
    wrongDiagnoses: num(a.wrongDiagnoses), wrongTreatments: num(a.wrongTreatments), wrongActions: num(a.wrongActions), complications: num(a.complications),
    hints: num(a.hints), secondsToDiagnosis: num(a.secondsToDiagnosis), totalSeconds: num(a.totalSeconds), solved: !!a.solved, score: num(a.score),
    v: typeof a.v === 'number' ? a.v : 1, procedure: typeof a.procedure === 'string' ? a.procedure : undefined, assessment,
    comfort: a.comfort && typeof a.comfort === 'object' ? a.comfort as AttemptComfort : undefined,
    replay: a.replay && typeof a.replay === 'object' && (a.replay as ActionLog).format === 'cardioverse-replay' ? a.replay as ActionLog : undefined,
  };
}

/** One finished quiz round. */
export interface QuizResult { id?: number; date: string; topic: string; total: number; correct: number; wrong: string[] }

const DB = 'cardioverse', STORE = 'attempts', QUIZ = 'quizzes';
let mem: Attempt[] = []; // fallback when IndexedDB is unavailable (private windows, tests)
let memQ: QuizResult[] = [];

function open(): Promise<IDBDatabase | null> {
  return new Promise((res) => {
    if (typeof indexedDB === 'undefined') return res(null);
    try {
      const r = indexedDB.open(DB, 2);
      r.onupgradeneeded = () => {
        const db = r.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
        if (!db.objectStoreNames.contains(QUIZ)) db.createObjectStore(QUIZ, { keyPath: 'id', autoIncrement: true });
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => res(null);
    } catch { res(null); }
  });
}

/** Saves an attempt; resolves to its key (null when it could only be kept in memory). */
export async function saveAttempt(a: Attempt): Promise<number | null> {
  const db = await open();
  a = { ...a, v: ATTEMPT_FORMAT };
  writeProgress(addToProgress(readProgress() ?? EMPTY_PROGRESS, a));
  if (a.id == null) delete a.id; // an explicit undefined key is rejected by IndexedDB's auto-increment store
  if (!db) { mem.push({ ...a, id: mem.length + 1 }); return null; }
  return new Promise<number | null>((res) => {
    const tx = db.transaction(STORE, 'readwrite'); const r = tx.objectStore(STORE).add(a); let key: number | null = null;
    r.onsuccess = () => { key = typeof r.result === 'number' ? r.result : null; };
    tx.oncomplete = () => res(key); tx.onerror = () => { mem.push(a); res(null); };
  });
}

/** Adds fields to a saved attempt (e.g. the motion-sickness rating given after the debrief). Other fields are kept. */
export async function updateAttempt(id: number, patch: Partial<Attempt>): Promise<boolean> {
  const db = await open(); if (!db) return false;
  return new Promise<boolean>((res) => {
    const tx = db.transaction(STORE, 'readwrite'); const st = tx.objectStore(STORE); const g = st.get(id);
    g.onsuccess = () => { if (g.result) st.put({ ...g.result, ...patch, id }); };
    tx.oncomplete = () => res(!!g.result); tx.onerror = () => res(false);
  });
}

export async function listAttempts(): Promise<Attempt[]> {
  const db = await open();
  if (!db) return mem.map(normalizeAttempt);
  return new Promise((res) => {
    const r = db.transaction(STORE, 'readonly').objectStore(STORE).getAll();
    r.onsuccess = () => res([...(r.result as unknown[]), ...mem].map(normalizeAttempt));
    r.onerror = () => res(mem.map(normalizeAttempt));
  });
}

export async function saveQuiz(q: QuizResult): Promise<void> {
  const db = await open();
  if (!db) { memQ.push(q); return; }
  await new Promise<void>((res) => { const tx = db.transaction(QUIZ, 'readwrite'); tx.objectStore(QUIZ).add(q); tx.oncomplete = () => res(); tx.onerror = () => { memQ.push(q); res(); }; });
}

export async function listQuizzes(): Promise<QuizResult[]> {
  const db = await open();
  if (!db) return [...memQ];
  return new Promise((res) => {
    const r = db.transaction(QUIZ, 'readonly').objectStore(QUIZ).getAll();
    r.onsuccess = () => res([...(r.result as QuizResult[]), ...memQ]); r.onerror = () => res([...memQ]);
  });
}

/** Delete every saved case attempt and quiz result in this browser. */
export async function clearProgress(): Promise<void> {
  mem = []; memQ = []; clearProgressSummary();
  const db = await open(); if (!db) return;
  await new Promise<void>((res) => { const tx = db.transaction([STORE, QUIZ], 'readwrite'); tx.objectStore(STORE).clear(); tx.objectStore(QUIZ).clear(); tx.oncomplete = () => res(); tx.onerror = () => res(); });
}

const COLS: (keyof Attempt)[] = ['date', 'mode', 'seed', 'level', 'timedOut', 'procedure', 'conditionName', 'diagnosis', 'diagnosisCorrect', 'treatment', 'treatmentCorrect', 'wrongDiagnoses',
  'wrongTreatments', 'wrongActions', 'complications', 'hints', 'secondsToDiagnosis', 'totalSeconds', 'solved', 'score'];
/** Assessment columns (empty for attempts saved before assessments existed). */
const ACOLS: [string, (x: Assessment) => unknown][] = [
  ['procedureVersion', (x) => x.procedureVersion], ['assessmentVersion', (x) => x.version],
  ['overall', (x) => x.overall],
  ...(['knowledge', 'handling', 'flow', 'safety', 'efficiency'] as const).map((d) => [d, (x: Assessment) => x.domains.find((k) => k.id === d)?.score ?? ''] as [string, (x: Assessment) => unknown]),
  ['procSeconds', (x) => x.totals.seconds], ['pathMm', (x) => x.totals.pathMm], ['netMm', (x) => x.totals.netMm],
  ['contactS', (x) => x.totals.contactS], ['forceIntegral', (x) => x.totals.forceIntegral], ['highForceS', (x) => x.totals.highForceS],
  ['peakForce', (x) => x.totals.peakForce], ['hesitations', (x) => x.totals.hesitations], ['hesitationS', (x) => x.totals.hesitationS],
  ['toolSwaps', (x) => x.totals.toolSwaps], ['recogniseS', (x) => x.surprise?.recogniseS ?? ''], ['rescueS', (x) => x.surprise?.rescueS ?? ''],
  ['assessmentNote', () => ASSESSMENT_LABEL],
];

export function toCSV(list: Attempt[]): string {
  const esc = (v: unknown) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const rows = list.map(normalizeAttempt);
  const head = (k: string) => (k === 'date' ? 'timestamp' : k === 'procedure' ? 'procedureId' : k);
  return [[...COLS.map(head), ...ACOLS.map(([k]) => k)].join(','),
    ...rows.map((a) => [...COLS.map((c) => esc(a[c])), ...ACOLS.map(([, f]) => esc(a.assessment ? f(a.assessment) : ''))].join(','))].join('\n');
}

/** Everything saved in this browser as one JSON document (attempts with full step metrics, and quizzes). */
export function toJSON(list: Attempt[], quizzes: QuizResult[]): string {
  return JSON.stringify({
    format: 'cardioverse-attempts', formatVersion: ATTEMPT_FORMAT, assessmentVersion: ASSESSMENT_VERSION, note: ASSESSMENT_LABEL,
    exported: new Date().toISOString(), attempts: list.map(normalizeAttempt), quizzes,
  }, null, 2);
}

function download(text: string, type: string, name: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a'); a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export async function downloadJSON() {
  download(toJSON(await listAttempts(), await listQuizzes()), 'application/json', `cardioverse-attempts-${new Date().toISOString().slice(0, 10)}.json`);
}

export async function downloadCSV() {
  const quizzes = await listQuizzes();
  const qcsv = ['date,topic,correct,total,missed', ...quizzes.map((q) => [q.date, q.topic, q.correct, q.total, `"${q.wrong.join('; ').replace(/"/g, '""')}"`].join(','))].join('\n');
  const csv = toCSV(await listAttempts()) + (quizzes.length ? '\n\nQuizzes\n' + qcsv : '');
  download(csv, 'text/csv', `cardioverse-attempts-${new Date().toISOString().slice(0, 10)}.csv`);
}
