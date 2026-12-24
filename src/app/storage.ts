// Versioned browser storage. Every key this app writes is listed here with its schema version; migrate() runs
// once at start-up, upgrades or drops anything from an older or unknown version, and never throws.
// IndexedDB attempts have their own record format (src/app/attempts.ts, normalizeAttempt).

export const STORAGE_VERSION = 2;
export const KEYS = {
  schema: 'cv.schema',
  quality: 'cv.quality',          // 'auto' | 'high' | 'quest'
  guideDone: 'cv.guide.done',     // '1'
  surprises: 'cv.surprises',      // '0' | '1'
  comfort: 'cv.comfort',          // JSON, see src/vr/comfort.ts (field v)
  progress: 'cv.progress',        // JSON progress summary, see below (field v)
  coach: 'cv.coach',              // JSON coach settings, see src/coach/coach.ts (field v)
} as const;

function ls(): Storage | null { try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; } }

export function readJSON<T>(key: string): T | null {
  const s = ls(); if (!s) return null;
  try { const v = s.getItem(key); return v ? JSON.parse(v) as T : null; } catch { return null; }
}
export function writeJSON(key: string, v: unknown) { try { ls()?.setItem(key, JSON.stringify(v)); } catch { /* blocked: keep for this visit */ } }

/** Upgrade stored values from older versions. Version 1 = everything saved before this file existed. */
export function migrate(store: Storage | null = ls()) {
  if (!store) return;
  try {
    const v = Number(store.getItem(KEYS.schema) ?? '1');
    if (v >= STORAGE_VERSION) return;
    // v1 -> v2: drop invalid values; JSON settings gain a version field when next saved
    const q = store.getItem(KEYS.quality); if (q && !['auto', 'high', 'quest'].includes(q)) store.removeItem(KEYS.quality);
    const sp = store.getItem(KEYS.surprises); if (sp && sp !== '0' && sp !== '1') store.removeItem(KEYS.surprises);
    for (const k of [KEYS.comfort, KEYS.progress, KEYS.coach]) {
      const raw = store.getItem(k); if (!raw) continue;
      try { const o = JSON.parse(raw); if (!o || typeof o !== 'object') store.removeItem(k); } catch { store.removeItem(k); }
    }
    store.setItem(KEYS.schema, String(STORAGE_VERSION));
  } catch { /* storage unavailable */ }
}

/* ---------------------------------------------------------------- progress summary */
/** A small copy of the saved attempts' totals, readable instantly on the landing page (IndexedDB is async). */
export interface ProgressSummary {
  v: 1;
  cases: number; treated: number; bestScore: number | null; lastDate: string | null;
  /** Best score per hands-on procedure id. */
  best: Record<string, number>;
}
export const EMPTY_PROGRESS: ProgressSummary = { v: 1, cases: 0, treated: 0, bestScore: null, lastDate: null, best: {} };

export function readProgress(): ProgressSummary | null {
  const p = readJSON<ProgressSummary>(KEYS.progress);
  if (!p || p.v !== 1 || typeof p.cases !== 'number') return null;
  return { ...EMPTY_PROGRESS, ...p, best: p.best && typeof p.best === 'object' ? p.best : {} };
}

export function addToProgress(p: ProgressSummary, a: { date: string; solved: boolean; score: number; procedure?: string }): ProgressSummary {
  const best = { ...p.best };
  if (a.procedure) best[a.procedure] = Math.max(best[a.procedure] ?? 0, a.score);
  return { v: 1, cases: p.cases + 1, treated: p.treated + (a.solved ? 1 : 0), bestScore: Math.max(p.bestScore ?? 0, a.score), lastDate: a.date, best };
}

export function summarise(list: { date: string; solved: boolean; score: number; procedure?: string }[]): ProgressSummary {
  return [...list].sort((x, y) => x.date.localeCompare(y.date)).reduce(addToProgress, EMPTY_PROGRESS);
}

export const writeProgress = (p: ProgressSummary) => writeJSON(KEYS.progress, p);
export const clearProgressSummary = () => { try { ls()?.removeItem(KEYS.progress); } catch { /* ignore */ } };
