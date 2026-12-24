// OSATS-inspired 1-5 scores for five domains, computed only from the measured metrics with the explicit
// thresholds below. "OSATS-inspired" means the domain names follow the Objective Structured Assessment of
// Technical Skills idea of rating several aspects of a procedure on a 1-5 scale. The thresholds are design
// choices for this trainer, not values taken from OSATS or from expert data, and the scores are not validated.
import { ASSESSMENT_LABEL, HESITATE_S, HIGH_FORCE, type Assessment, type AttemptMetrics, type DomainId, type DomainScore } from './types';

/** Upper bounds for scores 5, 4, 3 and 2 (lower is better); anything above the last bound scores 1. */
type LowerBetter = readonly [number, number, number, number];
/** Lower bounds for scores 5, 4, 3 and 2 (higher is better); anything below the last bound scores 1. */
type HigherBetter = readonly [number, number, number, number];

export const THRESHOLDS = {
  /** Procedural knowledge: wrong actions plus hints used. */
  knowledge: [0, 1, 3, 5] as LowerBetter,
  /** Instrument handling, force part: seconds at or above HIGH_FORCE simulated wall force. */
  handlingForce: [0.5, 2, 5, 10] as LowerBetter,
  /** Instrument handling, tool part: tool changes beyond those the steps need. */
  handlingTools: [0, 1, 3, 5] as LowerBetter,
  /** Flow of operation: share of the time spent in pauses longer than HESITATE_S. */
  flow: [0.05, 0.10, 0.20, 0.35] as LowerBetter,
  /** Safety and complication management: complications (tool-caused, plus late recognition or rescue of a surprise). */
  safety: [0, 0, 1, 2] as LowerBetter,
  /** Efficiency: economy of motion, forward progress divided by total tip travel. */
  efficiency: [0.9, 0.75, 0.6, 0.4] as HigherBetter,
  /** Below this much tip travel (mm) the procedure has no catheter or needle travel to judge. */
  minPathMm: 5,
} as const;

const lower = (v: number, t: LowerBetter) => (v <= t[0] ? 5 : v <= t[1] ? 4 : v <= t[2] ? 3 : v <= t[3] ? 2 : 1);
const higher = (v: number, t: HigherBetter) => (v >= t[0] ? 5 : v >= t[1] ? 4 : v >= t[2] ? 3 : v >= t[3] ? 2 : 1);
const pct = (v: number) => `${Math.round(v * 100)}%`;
const s1 = (v: number) => `${Math.round(v * 10) / 10}`;

export const DOMAIN_NAMES: Record<DomainId, string> = {
  knowledge: 'Procedural knowledge', handling: 'Instrument handling', flow: 'Flow of operation',
  safety: 'Safety and complications', efficiency: 'Efficiency of motion',
};

export function scoreDomains(m: AttemptMetrics): DomainScore[] {
  const t = m.totals;
  const knowledgeErr = t.wrong + t.hints;
  const excessSwaps = Math.max(0, t.toolSwaps - t.requiredToolSwaps);
  const pauseShare = t.seconds > 0 ? t.hesitationS / t.seconds : 0;
  const economy = t.pathMm >= THRESHOLDS.minPathMm ? Math.min(1, t.netMm / t.pathMm) : null;
  const unrescued = !!m.surprise && m.surprise.rescueS == null;
  const forceScore = lower(t.highForceS, THRESHOLDS.handlingForce), toolScore = lower(excessSwaps, THRESHOLDS.handlingTools);
  return [
    { id: 'knowledge', name: DOMAIN_NAMES.knowledge, score: lower(knowledgeErr, THRESHOLDS.knowledge),
      basis: `${t.wrong} wrong action${t.wrong === 1 ? '' : 's'} and ${t.hints} hint${t.hints === 1 ? '' : 's'} over ${t.steps} steps` },
    { id: 'handling', name: DOMAIN_NAMES.handling, score: Math.min(forceScore, toolScore),
      basis: `${s1(t.highForceS)} s at high simulated wall force (peak ${pct(t.peakForce)} of the tear level); ${excessSwaps} extra tool change${excessSwaps === 1 ? '' : 's'}` },
    { id: 'flow', name: DOMAIN_NAMES.flow, score: lower(pauseShare, THRESHOLDS.flow),
      basis: `${t.hesitations} pause${t.hesitations === 1 ? '' : 's'} over ${HESITATE_S} s, ${pct(pauseShare)} of ${Math.round(t.seconds)} s` },
    { id: 'safety', name: DOMAIN_NAMES.safety, score: unrescued ? 1 : lower(t.complications, THRESHOLDS.safety),
      basis: `${t.complications} complication${t.complications === 1 ? '' : 's'}${m.surprise ? `; surprise ${unrescued ? 'not rescued' : 'rescued'}` : ''}` },
    { id: 'efficiency', name: DOMAIN_NAMES.efficiency, score: economy == null ? null : higher(economy, THRESHOLDS.efficiency),
      basis: economy == null ? 'Not scored: no catheter or needle travel in this procedure' : `${pct(economy)} of ${Math.round(t.pathMm)} mm tip travel moved forward` },
  ];
}

export function feedback(m: AttemptMetrics, domains: DomainScore[]): string[] {
  const t = m.totals; const out: string[] = [];
  const clean = m.steps.filter((s) => !s.wrong && !s.complications).length;
  out.push(`${clean} of ${m.steps.length} steps (${pct(m.steps.length ? clean / m.steps.length : 0)}) were done without a wrong action or complication.`);
  if (t.hesitations) out.push(`You paused for more than ${HESITATE_S} s ${t.hesitations} time${t.hesitations === 1 ? '' : 's'}; pauses took ${pct(t.seconds ? t.hesitationS / t.seconds : 0)} of the procedure time.`);
  else out.push(`No pause longer than ${HESITATE_S} s: the steps followed each other without stopping.`);
  if (t.pathMm >= THRESHOLDS.minPathMm) out.push(`${pct(Math.min(1, t.netMm / t.pathMm))} of the ${Math.round(t.pathMm)} mm of tip travel moved the device forward; the rest was pulling back and re-advancing.`);
  if (t.peakForce > 0) out.push(t.highForceS > 0
    ? `The simulated wall force was high (at least ${pct(HIGH_FORCE)} of the tear level) for ${s1(t.highForceS)} s, peaking at ${pct(t.peakForce)}.`
    : `The simulated wall force stayed below ${pct(HIGH_FORCE)} of the tear level (peak ${pct(t.peakForce)}).`);
  const slow = [...m.steps].sort((a, b) => b.seconds - a.seconds)[0];
  if (slow && t.seconds > 0) out.push(`The longest step was "${slow.label}" (${Math.round(slow.seconds)} s, ${pct(slow.seconds / t.seconds)} of the time).`);
  if (m.surprise) {
    const sp = m.surprise;
    out.push(sp.recogniseS == null ? 'The surprise complication was not recognised.'
      : `You recognised the surprise complication in ${Math.round(sp.recogniseS)} s (target ${sp.recogniseTarget} s)${sp.rescueS != null ? ` and rescued the patient in ${Math.round(sp.rescueS)} s (target ${sp.rescueTarget} s)` : ' but did not finish the rescue'}.`);
  }
  const weakest = domains.filter((d) => d.score != null).sort((a, b) => a.score! - b.score!)[0];
  if (weakest && weakest.score! < 4) out.push(`Focus next on ${weakest.name.toLowerCase()} (${weakest.score}/5).`);
  return out;
}

export function assess(m: AttemptMetrics): Assessment {
  const domains = scoreDomains(m);
  const scored = domains.filter((d) => d.score != null);
  const overall = scored.length ? Math.round((scored.reduce((a, d) => a + d.score!, 0) / scored.length) * 10) / 10 : 0;
  return { ...m, label: ASSESSMENT_LABEL, domains, overall, feedback: feedback(m, domains) };
}
