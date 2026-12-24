// Seeded training cases and adaptive difficulty. A seed fixes everything random about a case (which condition,
// the patient's resting sinus rate, the patient details in the story, whether a surprise complication can happen,
// and the time limit), so the same seed gives the same case on any device and is saved with the attempt.
// The physiology of each condition is unchanged; only these case parameters vary.
import { CASES, TREATMENT_FOR, type DiagnosisId, type TreatmentId } from '../engine/conditions';
import { SURPRISE_FOR } from '../procedures/surprises';

export const CASE_GEN_VERSION = 'cases-1.0';
export type Level = 1 | 2 | 3;
/** Bounds for the case time limit (seconds), whatever the level. */
export const TIME_LIMIT_RANGE: [number, number] = [180, 600];

export interface SeededCase {
  version: string;
  seed: number;
  level: Level;
  condition: DiagnosisId;
  /** Resting sinus (SA node) rate for this patient, bpm. */
  sinusRate: number;
  patient: { age: number; sex: 'woman' | 'man' };
  surprise: boolean;
  /** Seconds for the whole case, or null (no limit at level 1). */
  timeLimit: number | null;
  /** Why this case was chosen (adaptive), in plain words; empty for a plain seeded case. */
  reason: string;
}

/** mulberry32: small, fast, deterministic 32-bit PRNG. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export const newSeed = () => (Math.floor(Math.random() * 0xffffffff) >>> 0) || 1;
const CONDITIONS = Object.keys(CASES) as DiagnosisId[];
/** Plausible resting sinus rates per condition (the condition itself may change the measured rate). */
const RATE: Partial<Record<DiagnosisId, [number, number]>> = { mi: [80, 104], tamp: [96, 118], af: [70, 90], vf: [70, 90], chb: [66, 84], as: [62, 82], mr: [68, 88], vsd: [66, 86] };
const AGE: Partial<Record<DiagnosisId, [number, number]>> = { vsd: [16, 34], mi: [46, 74], as: [68, 88], chb: [70, 90], af: [55, 82], mr: [55, 80], vf: [45, 75], tamp: [40, 75] };

export function generateCase(seed: number, opts: { level?: Level; condition?: DiagnosisId; reason?: string } = {}): SeededCase {
  const r = rng(seed); const level = opts.level ?? 2;
  const condition = opts.condition ?? CONDITIONS[Math.floor(r() * CONDITIONS.length)];
  const [lo, hi] = RATE[condition] ?? [62, 90];
  const sinusRate = Math.round(lo + r() * (hi - lo));
  const [a0, a1] = AGE[condition] ?? [40, 80];
  const age = Math.round(a0 + r() * (a1 - a0));
  const sex = r() < 0.5 ? 'woman' : 'man';
  const hasDrill = !!SURPRISE_FOR[TREATMENT_FOR_CASE(condition)];
  const surprise = level >= 2 && hasDrill && r() < (level === 3 ? 0.85 : 0.4);
  const base = level === 1 ? null : level === 2 ? 480 : 300;
  const timeLimit = base == null ? null : clamp(Math.round(base * (0.9 + r() * 0.2)), TIME_LIMIT_RANGE[0], TIME_LIMIT_RANGE[1]);
  return { version: CASE_GEN_VERSION, seed, level, condition, sinusRate, patient: { age, sex }, surprise, timeLimit, reason: opts.reason ?? '' };
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const TREATMENT_FOR_CASE = (k: DiagnosisId): TreatmentId => CASES[k].treat;

/** The case story with this patient's age and sex (the clinical part of the story is unchanged). */
export function storyFor(c: SeededCase): string {
  return CASES[c.condition].story.replace(/^\d+-year-old (woman|man|student|girl|boy)/i, (m) => (/student/i.test(m) ? `${c.patient.age}-year-old student` : `${c.patient.age}-year-old ${c.patient.sex}`));
}

/* ---------------------------------------------------------------- adaptive difficulty */
export interface HistoryItem { condition: string; solved: boolean; score: number; overall?: number | null; complications?: number; weakest?: string | null; level?: number | null; date: string }

/**
 * Next case from recent results (deterministic for a given history and seed):
 * - level: the mean of the last three assessment scores (1-5, or the case score / 20 when no assessment) ≥ 4.3 with no
 *   complications → up one level; < 3 or two unsolved in a row → down one; otherwise the same. Starts at 2.
 * - condition: one never attempted first, else the one with the lowest best score; ties broken by the seed.
 */
export function adaptiveCase(history: HistoryItem[], seed: number): SeededCase {
  const recent = [...history].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3);
  const mark = (h: HistoryItem) => (h.overall != null ? h.overall : h.score / 20);
  let level: Level = 2; let why = 'Standard level';
  if (recent.length) {
    const prevLevel = (recent[0].level === 1 || recent[0].level === 3 ? recent[0].level : 2) as Level; level = prevLevel; const mean = recent.reduce((a, h) => a + mark(h), 0) / recent.length;
    const clean = recent.every((h) => !h.complications);
    const failing = recent.length >= 2 && !recent[0].solved && !recent[1].solved;
    if (mean >= 4.3 && clean) { level = Math.min(3, prevLevel + 1) as Level; why = `Harder: your last ${recent.length} results average ${mean.toFixed(1)}/5 with no complications`; }
    else if (mean < 3 || failing) { level = Math.max(1, prevLevel - 1) as Level; why = failing ? 'Easier: the last two cases were not solved' : `Easier: your last ${recent.length} results average ${mean.toFixed(1)}/5`; }
    else why = `Same level (${prevLevel}): your last ${recent.length} results average ${mean.toFixed(1)}/5`;
  }
  const best = new Map<string, number>();
  for (const h of history) best.set(h.condition, Math.max(best.get(h.condition) ?? -1, h.score));
  const untried = CONDITIONS.filter((c) => !best.has(c));
  const r = rng(seed ^ 0x9e3779b9);
  let condition: DiagnosisId; let cwhy: string;
  if (untried.length) { condition = untried[Math.floor(r() * untried.length)]; cwhy = 'a condition you have not tried yet'; }
  else {
    const low = Math.min(...CONDITIONS.map((c) => best.get(c)!));
    const pool = CONDITIONS.filter((c) => best.get(c) === low);
    condition = pool[Math.floor(r() * pool.length)]; cwhy = `your lowest best score (${low})`;
  }
  const weak = recent.find((h) => h.weakest)?.weakest;
  return generateCase(seed, { level, condition, reason: `${why}; ${cwhy}${weak ? `; focus: ${weak.toLowerCase()}` : ''}.` });
}

export { TREATMENT_FOR };
