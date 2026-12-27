// The theatre monitor during an operation at the heart workstation: the same signals as the heart on the stand (the
// app's engine), so the monitor shows what the operation does: the flat ECG and the steady bypass pressure while the
// heart is stopped, an arrhythmia when it happens, the pressure coming back. CO2 and temperature are not modelled by that
// engine: the CO2 trace is the Suite's own while the patient is ventilated and flat on bypass.
import { engine, ECG_RATE } from '../../engine/engine';
import { getHeartState } from '../../app/store';
import type { Channel, PhysioClient } from '../physiology/client';
import type { Numerics } from '../types';
import { FS } from '../physiology/model';

export interface MonitorFeed { cursor: number; batches: number; numerics: Numerics | null; paused: boolean; sample: (ch: Channel, abs: number) => number; silentFor: (now?: number) => number }

export class EngineFeed implements MonitorFeed {
  batches = 1; private total = 0; private head = engine.ecgHead;
  constructor(private base: PhysioClient) { this.total = engine.ecg.length; }
  /** Call every frame: counts the samples the engine has written. */
  advance() { const N = engine.ecg.length; this.total += (engine.ecgHead - this.head + N) % N; this.head = engine.ecgHead; }
  get cursor() { return (this.total * FS) / ECG_RATE - 1; }
  get paused() { return this.base.paused || getHeartState().paused; }
  silentFor() { return 0; }
  sample(ch: Channel, abs: number) {
    const N = engine.ecg.length, back = this.total - 1 - Math.floor((abs * ECG_RATE) / FS), i = (((this.head - 1 - Math.min(back, N - 1)) % N) + N) % N;
    if (ch === 'ecg') return engine.ecg[i];
    if (ch === 'abp') return engine.abp[i];
    if (ch === 'pleth') return engine.pleth[i];
    if (ch === 'co2') return engine.ov.bypass ? 0 : this.base.sample('co2', this.base.cursor - back);
    return 0;
  }
  get numerics(): Numerics | null {
    const hs = getHeartState(), v = engine.vitals(hs), b = this.base.numerics; if (!b) return null;
    const r = (x: number | null) => (x == null ? null : Math.round(x));
    return { ...b, hr: r(v.hr), sbp: r(v.sbp), dbp: r(v.dbp), map: Math.round(v.map ?? 0), spo2: r(v.spo2), etco2: engine.ov.bypass ? 0 : b.etco2, rr: engine.ov.bypass ? 0 : b.rr, rhythm: engine.rhythm(hs) };
  }
}
