// Suite sessions in their own IndexedDB database (the app's existing `cardioverse` DB is left untouched).
// Version history: v1 = store `sessions` (keyPath id). Every read is validated; quota errors are caught.
import type { SuiteReport } from '../reporting/report';
import { validateReport } from './validate';

export const SUITE_DB = 'cardioverse-suite';
export const SUITE_DB_VERSION = 1;
const STORE = 'sessions';

/** Upgrade steps by target version; tested with a fake IndexedDB-like object in unit tests. */
export function upgrade(db: Pick<IDBDatabase, 'objectStoreNames' | 'createObjectStore'>, oldVersion: number) {
  if (oldVersion < 1 && !db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
}

function open(): Promise<IDBDatabase | null> {
  return new Promise((res) => {
    if (typeof indexedDB === 'undefined') return res(null);
    try {
      const r = indexedDB.open(SUITE_DB, SUITE_DB_VERSION);
      r.onupgradeneeded = (e) => upgrade(r.result, e.oldVersion);
      r.onsuccess = () => res(r.result);
      r.onerror = () => res(null);
      r.onblocked = () => res(null);
    } catch { res(null); }
  });
}

export async function saveSession(rep: SuiteReport): Promise<'saved' | 'invalid' | 'unavailable' | 'quota'> {
  if (!validateReport(rep).ok) return 'invalid';
  const db = await open(); if (!db) return 'unavailable';
  return new Promise((res) => {
    try {
      const tx = db.transaction(STORE, 'readwrite'); tx.objectStore(STORE).put(rep);
      tx.oncomplete = () => { db.close(); res('saved'); };
      tx.onerror = () => { db.close(); res(tx.error?.name === 'QuotaExceededError' ? 'quota' : 'unavailable'); };
      tx.onabort = () => { db.close(); res(tx.error?.name === 'QuotaExceededError' ? 'quota' : 'unavailable'); };
    } catch { db.close(); res('unavailable'); }
  });
}

/** Valid sessions only, newest first; invalid records are skipped (and counted). */
export async function listSessions(): Promise<{ sessions: SuiteReport[]; skipped: number }> {
  const db = await open(); if (!db) return { sessions: [], skipped: 0 };
  return new Promise((res) => {
    try {
      const r = db.transaction(STORE, 'readonly').objectStore(STORE).getAll();
      r.onsuccess = () => {
        db.close(); let skipped = 0; const sessions: SuiteReport[] = [];
        for (const x of r.result as unknown[]) { const v = validateReport(x); if (v.ok) sessions.push(v.value); else skipped++; }
        sessions.sort((a, b) => b.createdAt.localeCompare(a.createdAt)); res({ sessions, skipped });
      };
      r.onerror = () => { db.close(); res({ sessions: [], skipped: 0 }); };
    } catch { db.close(); res({ sessions: [], skipped: 0 }); }
  });
}

export async function deleteAllSessions(): Promise<boolean> {
  const db = await open(); if (!db) return false;
  return new Promise((res) => {
    try { const tx = db.transaction(STORE, 'readwrite'); tx.objectStore(STORE).clear(); tx.oncomplete = () => { db.close(); res(true); }; tx.onerror = () => { db.close(); res(false); }; }
    catch { db.close(); res(false); }
  });
}
