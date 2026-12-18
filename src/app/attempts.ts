// Every finished training attempt, saved in the browser (IndexedDB) and exportable as CSV.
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

export async function saveAttempt(a: Attempt): Promise<void> {
  const db = await open();
  if (!db) { mem.push({ ...a, id: mem.length + 1 }); return; }
  await new Promise<void>((res) => {
    const tx = db.transaction(STORE, 'readwrite'); tx.objectStore(STORE).add(a);
    tx.oncomplete = () => res(); tx.onerror = () => { mem.push(a); res(); };
  });
}

export async function listAttempts(): Promise<Attempt[]> {
  const db = await open();
  if (!db) return [...mem];
  return new Promise((res) => {
    const r = db.transaction(STORE, 'readonly').objectStore(STORE).getAll();
    r.onsuccess = () => res([...(r.result as Attempt[]), ...mem]);
    r.onerror = () => res([...mem]);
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
  mem = []; memQ = [];
  const db = await open(); if (!db) return;
  await new Promise<void>((res) => { const tx = db.transaction([STORE, QUIZ], 'readwrite'); tx.objectStore(STORE).clear(); tx.objectStore(QUIZ).clear(); tx.oncomplete = () => res(); tx.onerror = () => res(); });
}

const COLS: (keyof Attempt)[] = ['date', 'mode', 'conditionName', 'diagnosis', 'diagnosisCorrect', 'treatment', 'treatmentCorrect', 'wrongDiagnoses',
  'wrongTreatments', 'wrongActions', 'complications', 'hints', 'secondsToDiagnosis', 'totalSeconds', 'solved', 'score'];

export function toCSV(list: Attempt[]): string {
  const esc = (v: unknown) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return [COLS.join(','), ...list.map((a) => COLS.map((c) => esc(a[c])).join(','))].join('\n');
}

export async function downloadCSV() {
  const quizzes = await listQuizzes();
  const qcsv = ['date,topic,correct,total,missed', ...quizzes.map((q) => [q.date, q.topic, q.correct, q.total, `"${q.wrong.join('; ').replace(/"/g, '""')}"`].join(','))].join('\n');
  const csv = toCSV(await listAttempts()) + (quizzes.length ? '\n\nQuizzes\n' + qcsv : '');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  const a = document.createElement('a'); a.href = url; a.download = `cardioverse-attempts-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
