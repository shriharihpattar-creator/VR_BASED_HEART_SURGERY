import { create } from 'zustand';
import { CASES, CONDITIONS, TREATMENT_WHY, scoreCase, type ConditionId, type DiagnosisId, type TreatmentId } from '../engine/conditions';
import { engine } from '../engine/engine';
import { heartAudio } from '../engine/audio';
import { bus } from './bus';
import { DEFAULT_LAYERS, type LayerKey } from '../body/BodyScene';

export type Screen = 'start' | 'sim';
export type Space = 'body' | 'heart';
/** A picked part, as shown in the details card. */
export interface PickInfo { name: string; system: string; text: string | null; groups: string[]; kind: 'layer' | 'vessel' | 'heart'; inner?: boolean; at: [number, number, number] }
export type ViewKey = 'xray' | 'slice' | 'elec' | 'flow' | 'labels';
export type Speed = 0.25 | 1 | 2;

export interface CaseState {
  k: Exclude<ConditionId, 'normal'>;
  stage: 'explore' | 'diag' | 'treat' | 'done';
  t0: number; hints: number; wrongD: number; wrongT: number; tDiag: number; score?: number;
}

interface AppState {
  screen: Screen;
  view: Record<ViewKey, boolean>;
  inside: string | null;
  tour: boolean;
  hr: number; speed: Speed; paused: boolean; sound: boolean;
  cond: ConditionId; treated: boolean; fxStent: number;
  mode: 'explore' | 'case'; cs: CaseState | null;
  msg: { t: string; b: string };
  sheet: null | 'help' | 'credits' | 'settings';
  quality: 'auto' | 'high' | 'quest';
  xr: boolean;
  space: Space;
  layers: Record<LayerKey, boolean>;
  pick: PickInfo | null;

  go(screen: Screen): void;
  setSpace(s: Space): void;
  toggleLayer(k: LayerKey): void;
  setPick(p: PickInfo | null): void;
  toggleView(k: ViewKey): void;
  setMsg(t: string, b: string): void;
  setHr(delta: number): void;
  setSpeed(s: Speed): void;
  togglePause(): void;
  restart(): void;
  toggleSound(): void;
  setCond(c: ConditionId): void;
  startCase(): void;
  hint(): void;
  openDiagnosis(): void;
  diagnose(id: DiagnosisId): void;
  treat(id: TreatmentId): void;
  exitCase(): void;
  setSheet(s: AppState['sheet']): void;
  setQuality(q: AppState['quality']): void;
}

const heartState = () => {
  const s = useApp.getState();
  return { cond: s.cond, treated: s.treated, hr: s.hr, speed: s.speed, paused: s.paused };
};

export const useApp = create<AppState>((set, get) => ({
  screen: 'start',
  view: { xray: false, slice: false, elec: false, flow: true, labels: false },
  inside: null, tour: false,
  hr: 72, speed: 1, paused: false, sound: false,
  cond: 'normal', treated: false, fxStent: 0,
  mode: 'explore', cs: null,
  msg: { t: 'The body', b: 'Drag to turn, scroll to zoom. Click any bone, organ, artery or vein for details. Switch layers on the left.' },
  sheet: null, quality: 'auto', xr: false,
  space: 'body', layers: { ...DEFAULT_LAYERS }, pick: null,

  go: (screen) => set({ screen }),
  setSpace: (space) => {
    if (space === get().space) return;
    if (space === 'body' && get().inside) bus.emit({ type: 'outside' });
    set({ space, pick: null });
    if (space === 'heart') get().setMsg('The heart', 'Lifted out of the chest. Drag to turn it, scroll to zoom, click any part for details. Try X-ray (X), Slice (C) or go inside (1–4).');
    else get().setMsg('The body', 'Drag to turn, scroll to zoom. Click any bone, organ, artery or vein for details. Switch layers on the left.');
  },
  toggleLayer: (k) => set({ layers: { ...get().layers, [k]: !get().layers[k] } }),
  setPick: (pick) => set({ pick }),
  setMsg: (t, b) => set({ msg: { t, b } }),
  toggleView: (k) => {
    const on = !get().view[k];
    set({ view: { ...get().view, [k]: on } });
    if (!on) return;
    if (k === 'xray') get().setMsg('X-ray', 'The outer wall turns to glass. Blue chambers carry low-oxygen blood, red chambers carry oxygen-rich blood.');
    if (k === 'slice') { bus.emit({ type: 'sliceFromCamera' }); get().setMsg('Slice', get().xr ? 'The cut follows your left controller. Pull the trigger to freeze it.' : 'W and S move the cut. A, D, Q and E turn it.'); }
    if (k === 'elec') get().setMsg('Electrical system', 'Each beat starts at the SA node at the top of the right atrium, spreads over the atria, pauses at the AV node, then races down the septum and through the ventricles.');
    if (k === 'labels') get().setMsg('Labels', 'The main parts are named. Valve labels appear when you can see inside the heart.');
  },
  setHr: (d) => { const hr = Math.min(180, Math.max(40, get().hr + d)); set({ hr }); get().setMsg('Heart rate', `Base rate set to ${hr} bpm. Watch the monitor: at fast rates the heart has less time to fill, so each beat pumps less blood and cardiac output rises only a little.`); },
  setSpeed: (speed) => { set({ speed }); get().setMsg('Speed', speed === 1 ? 'Normal speed.' : speed < 1 ? 'Slow motion: a quarter of normal speed.' : 'Fast: twice normal speed.'); },
  togglePause: () => set({ paused: !get().paused }),
  restart: () => { engine.reset(heartState()); set({ paused: false }); },
  toggleSound: () => { const on = !get().sound; if (on) heartAudio.enable(); else heartAudio.disable(); set({ sound: on }); },
  setCond: (c) => {
    engine.miLevel = 1;
    set({ cond: c, treated: false, fxStent: 0 });
    engine.reset(heartState());
    if (get().mode === 'explore') get().setMsg(CONDITIONS[c].name, CONDITIONS[c].info);
  },
  startCase: () => {
    const keys = Object.keys(CASES) as CaseState['k'][];
    let k = keys[Math.floor(Math.random() * keys.length)];
    const prev = get().cs?.k;
    if (prev && keys.length > 1) while (k === prev) k = keys[Math.floor(Math.random() * keys.length)];
    set({ mode: 'case', cs: { k, stage: 'explore', t0: performance.now(), hints: 0, wrongD: 0, wrongT: 0, tDiag: 0 } });
    get().setCond(k);
    if (get().inside) bus.emit({ type: 'outside' });
    get().setMsg('New case', `${CASES[k].story} Explore the heart, then press Diagnose.`);
  },
  hint: () => {
    const cs = get().cs; if (!cs || cs.stage === 'done') return;
    const h = CASES[cs.k].hints[Math.min(cs.hints, 1)];
    set({ cs: { ...cs, hints: cs.hints + 1 } });
    get().setMsg(`Hint ${cs.hints + 1}`, h);
  },
  openDiagnosis: () => { const cs = get().cs; if (!cs || cs.stage !== 'explore') return; set({ cs: { ...cs, stage: 'diag' } }); get().setMsg('Diagnose', 'What is wrong with this heart?'); },
  diagnose: (id) => {
    const cs = get().cs; if (!cs) return;
    if (id === cs.k) {
      set({ cs: { ...cs, stage: 'treat', tDiag: (performance.now() - cs.t0) / 1000 } });
      get().setMsg('Correct diagnosis', `${CONDITIONS[cs.k].name}. ${CONDITIONS[cs.k].info} Now choose the treatment.`);
    } else {
      const wrongD = cs.wrongD + 1; set({ cs: { ...cs, wrongD } });
      get().setMsg('Not quite', `Look again. ${CASES[cs.k].hints[Math.min(wrongD - 1, 1)]}`);
    }
  },
  treat: (id) => {
    const cs = get().cs; if (!cs) return;
    if (id !== CASES[cs.k].treat) {
      set({ cs: { ...cs, wrongT: cs.wrongT + 1 } });
      get().setMsg('Wrong treatment', id === 'mvr' ? TREATMENT_WHY.mvr : 'That treatment does not fix this problem. Think about what is actually wrong.');
      return;
    }
    if (id === 'defib' || id === 'cardio') { heartAudio.zap(); bus.emit({ type: 'flash', color: '#ffffff' }); }
    set({ treated: true, fxStent: id === 'stent' ? 0.0001 : 0 });
    engine.reset(heartState());
    const total = (performance.now() - cs.t0) / 1000;
    const score = scoreCase({ wrongDiagnoses: cs.wrongD, wrongTreatments: cs.wrongT, hints: cs.hints, secondsToDiagnosis: cs.tDiag });
    set({ cs: { ...cs, stage: 'done', score } });
    get().setMsg(`Treated. Score ${score}/100`, `${TREATMENT_WHY[id]} Diagnosis in ${Math.round(cs.tDiag)} s, total ${Math.round(total)} s. Wrong answers: ${cs.wrongD + cs.wrongT}. Hints: ${cs.hints}.`);
  },
  exitCase: () => { set({ mode: 'explore', cs: null }); get().setCond('normal'); },
  setSheet: (sheet) => set({ sheet }),
  setQuality: (quality) => set({ quality }),
}));

export const getHeartState = heartState;
