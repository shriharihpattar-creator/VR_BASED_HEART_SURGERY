// Objective procedural metrics and competency scores for one hands-on attempt.
// Every number says where it comes from (MetricSource). None of it is clinically validated.

/** Version of the metric definitions and scoring thresholds. Change it whenever a formula or threshold changes. */
export const ASSESSMENT_VERSION = 'osats-inspired-1.0';
/** Shown wherever an assessment result appears. */
export const ASSESSMENT_LABEL = 'Training feedback, not clinically validated.';
/** The observer samples the running procedure this many times per simulated second. */
export const SAMPLE_HZ = 10;
/** A gap with no input longer than this counts as a hesitation (seconds). */
export const HESITATE_S = 2;
/** Simulated wall force at or above this counts as wall contact (0..1; 1 = the simulated wall tears). */
export const CONTACT_FORCE = 0.2;
/** Simulated wall force at or above this counts as high force. */
export const HIGH_FORCE = 0.5;

/**
 * - simulated: produced by the simulation model itself (the wall-force proxy, the surprise onset).
 * - software-derived: measured in software from the student's input in the virtual scene (times, counts, distances).
 * - hardware-measured: read from a physical sensor (none in this version).
 * - clinically-validated: checked against clinical outcomes (none in this version).
 */
export type MetricSource = 'simulated' | 'software-derived' | 'hardware-measured' | 'clinically-validated';

export interface StepMetrics {
  index: number;
  /** Stable id from the step's kind, tool and label (indexes shift when recovery steps are inserted). */
  id: string;
  label: string;
  tool: string | null;
  /** Run seconds when the step became current and when it ended (null while still running). */
  start: number; end: number | null; seconds: number;
  /** Distance the device or needle tip travelled along its path, both directions (mm, virtual scene). */
  pathMm: number;
  /** Seconds with the simulated wall force at or above CONTACT_FORCE. */
  contactS: number;
  /** Integral of the simulated wall force over time (force units x s). */
  forceIntegral: number;
  /** Seconds with the simulated wall force at or above HIGH_FORCE. */
  highForceS: number;
  peakForce: number;
  hesitations: number; hesitationS: number;
  toolSwaps: number; wrong: number; complications: number;
}

export interface Totals {
  seconds: number; pathMm: number;
  /** Forward progress of each device along its path (furthest point reached minus start), summed (mm). */
  netMm: number;
  contactS: number; forceIntegral: number; highForceS: number; peakForce: number;
  hesitations: number; hesitationS: number;
  toolSwaps: number;
  /** Tool changes the step list itself needs (a change of required tool between steps). */
  requiredToolSwaps: number;
  wrong: number; complications: number; hints: number; steps: number;
}

export const METRIC_SOURCES: Record<keyof Totals | 'recogniseS' | 'rescueS', MetricSource> = {
  seconds: 'software-derived', pathMm: 'software-derived', netMm: 'software-derived',
  contactS: 'simulated', forceIntegral: 'simulated', highForceS: 'simulated', peakForce: 'simulated',
  hesitations: 'software-derived', hesitationS: 'software-derived', toolSwaps: 'software-derived', requiredToolSwaps: 'software-derived',
  wrong: 'software-derived', complications: 'simulated', hints: 'software-derived', steps: 'software-derived',
  recogniseS: 'software-derived', rescueS: 'software-derived',
};

export interface AssessmentEvent { t: number; kind: 'ok' | 'wrong' | 'complication' | 'info'; text: string; step: number }

/** Raw measurements for one attempt, before scoring. */
export interface AttemptMetrics {
  version: string;
  procedure: string;
  procedureVersion: string;
  sampleHz: number;
  totals: Totals;
  steps: StepMetrics[];
  events: AssessmentEvent[];
  surprise: { name: string; recogniseS: number | null; rescueS: number | null; recogniseTarget: number; rescueTarget: number } | null;
  solved: boolean;
}

export type DomainId = 'knowledge' | 'handling' | 'flow' | 'safety' | 'efficiency';

export interface DomainScore {
  id: DomainId;
  name: string;
  /** 1..5, or null when the domain does not apply to this procedure (shown as "not scored"). */
  score: number | null;
  /** What the score was computed from, in plain words with the actual value. */
  basis: string;
}

/** Metrics plus the OSATS-inspired domain scores and feedback. */
export interface Assessment extends AttemptMetrics {
  label: string;
  domains: DomainScore[];
  /** Mean of the scored domains, one decimal. */
  overall: number;
  feedback: string[];
}
