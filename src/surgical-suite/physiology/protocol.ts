// Messages between the main thread and the physiology worker. Every message is checked by shape on arrival.
import type { Numerics } from '../types';
import type { ConditionId } from '../../engine/conditions';

export type ToWorker =
  | { type: 'start'; seed: number; hr: number; cond: ConditionId; timeScale?: number }
  | { type: 'pause' } | { type: 'resume' } | { type: 'stop' }
  | { type: 'setHr'; hr: number }
  | { type: 'setCond'; cond: ConditionId };

export type FromWorker =
  | { type: 'batch'; t0: number; n: number; ecg: Float32Array; abp: Float32Array; pleth: Float32Array; co2: Float32Array; cv: Float32Array; ca: Float32Array }
  | { type: 'numerics'; v: Numerics }
  | { type: 'ready' };

export function isToWorker(m: unknown): m is ToWorker {
  if (!m || typeof m !== 'object') return false;
  const o = m as Record<string, unknown>;
  switch (o.type) {
    case 'start': return Number.isFinite(o.seed) && Number.isFinite(o.hr) && typeof o.cond === 'string' && (o.timeScale === undefined || (typeof o.timeScale === 'number' && o.timeScale > 0 && o.timeScale <= 8));
    case 'setHr': return Number.isFinite(o.hr);
    case 'setCond': return typeof o.cond === 'string' && ['normal', 'mi', 'vsd', 'as', 'mr', 'af', 'vf', 'tamp', 'chb'].includes(o.cond);
    case 'pause': case 'resume': case 'stop': return true;
    default: return false;
  }
}

export function isFromWorker(m: unknown): m is FromWorker {
  if (!m || typeof m !== 'object') return false;
  const o = m as Record<string, unknown>;
  if (o.type === 'ready') return true;
  if (o.type === 'numerics') return !!o.v && typeof o.v === 'object';
  if (o.type === 'batch') return Number.isFinite(o.t0) && Number.isInteger(o.n) && (o.n as number) >= 0 && (o.n as number) <= 2500 && o.ecg instanceof Float32Array && (o.ecg as Float32Array).length === o.n;
  return false;
}
