// A short, stable fingerprint of a procedure's step list. Saved with assessments and replays so a result
// recorded against one version of the steps is never compared silently with another.
import { PROCEDURES } from '../procedures/defs';
import type { Step } from '../procedures/defs';
import type { TreatmentId } from '../engine/conditions';

function fnv1a(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}

export function stepLabel(s: Step): string {
  const l = 'label' in s && typeof s.label === 'string' ? s.label : s.text.split(/(?<=\.)\s/)[0];
  return l.length > 70 ? `${l.slice(0, 67)}…` : l;
}

export function stepId(s: Step): string {
  return `${s.kind}:${s.tool ?? '-'}:${stepLabel(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;
}

const cache = new Map<string, string>();
export function procedureVersion(id: TreatmentId): string {
  let v = cache.get(id);
  if (!v) { v = fnv1a(PROCEDURES[id].steps.map(stepId).join('|')); cache.set(id, v); }
  return v;
}
