import { useEffect } from 'react';
import { useApp } from '../app/store';
import { bus } from '../app/bus';
import { session } from '../procedures/session';

/** Procedure keys: arrows move or turn the device, Space holds, Enter presses, 1-4 answer a question. */
function procKey(e: KeyboardEvent, down: boolean): boolean {
  const s = useApp.getState(); const p = s.proc;
  if (!p || p.done || !session.run || s.sheet) return false;
  const k = e.key;
  if ((k === 'ArrowUp' || k === 'ArrowDown') && p.moving) {
    session.input.dir = down ? (k === 'ArrowUp' ? 1 : -1) : 0; session.input.slow = e.shiftKey; e.preventDefault(); return true;
  }
  if ((k === 'ArrowLeft' || k === 'ArrowRight') && p.kind === 'rotate') { session.input.turn = down ? (k === 'ArrowRight' ? 1 : -1) : 0; e.preventDefault(); return true; }
  if (k === ' ' && p.kind === 'hold') { if (!e.repeat) s.holdAction(down); e.preventDefault(); return true; }
  if (k === 'Enter' && (p.kind === 'press' || p.kind === 'rotate')) { if (down && !e.repeat) s.pressAction(); e.preventDefault(); return true; }
  if (p.kind === 'choice' && /^[1-4]$/.test(k)) { if (down) { const o = p.options[Number(k) - 1]; if (o) s.chooseOption(o.id); } return true; }
  if (!down && (k === 'Shift')) { session.input.slow = false; return false; }
  return false;
}

/** Keyboard shortcuts for every desktop action (off while the Surgical Suite is open: it has its own keys). */
export function useShortcuts(enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      const s = useApp.getState(); const k = e.key; const lk = k.toLowerCase();
      // an open sheet or the guide is modal: only Escape (close) reaches the shortcuts
      if (s.sheet || s.guide !== null) {
        if (k === 'Escape') { if (s.guide !== null) s.setGuide(null); else if (s.sheet === 'quiz') s.closeQuiz(); else s.setSheet(null); }
        return;
      }
      if (s.screen === 'sim' && procKey(e, true)) return;
      if (lk === 'p' && !e.ctrlKey && !e.metaKey) { s.setSheet('progress'); return; }
      // on the landing page Enter opens the simulator, unless it is pressing a focused button or link
      // (preventDefault: the same keypress must not also press the guide's Next button, which takes focus as the simulator opens)
      if (s.screen !== 'sim') { if (k === 'Enter' && !t?.closest?.('button, a, [role="button"]')) { e.preventDefault(); s.go('sim'); } if (k === '?') s.setSheet('help'); return; }
      if (s.space === 'body') {
        if ('1234t'.includes(lk) && lk.length === 1) { s.setSpace('heart'); return; }
        if (k === 'Escape') { s.setPick(null); return; }
      }
      if (k === 'Escape' && s.pick) { s.setPick(null); return; }
      if (lk === 'g') { s.setSpace(s.space === 'body' ? 'heart' : 'body'); return; }
      if (s.view.slice && !s.inside && 'wsadqe'.includes(lk) && lk.length === 1) {
        const m: Record<string, object> = { w: { move: 1 }, s: { move: -1 }, a: { yaw: 0.12 }, d: { yaw: -0.12 }, q: { pitch: 0.12 }, e: { pitch: -0.12 } };
        bus.emit({ type: 'sliceNudge', ...m[lk] }); e.preventDefault(); return;
      }
      if (s.inside && (k === 'ArrowRight' || k === 'ArrowLeft')) { bus.emit({ type: 'nextStop', dir: k === 'ArrowRight' ? 1 : -1 }); e.preventDefault(); return; }
      if (!s.inside && k.startsWith('Arrow')) {
        if (k === 'ArrowLeft') bus.emit({ type: 'turn', angle: -0.15 });
        if (k === 'ArrowRight') bus.emit({ type: 'turn', angle: 0.15 });
        if (k === 'ArrowUp') bus.emit({ type: 'tilt', angle: -0.15 });
        if (k === 'ArrowDown') bus.emit({ type: 'tilt', angle: 0.15 });
        e.preventDefault(); return;
      }
      const speeds = [0.25, 1, 2] as const; const si = speeds.indexOf(s.speed);
      const map: Record<string, () => void> = {
        x: () => s.toggleView('xray'), c: () => s.toggleView('slice'), v: () => s.toggleView('cut'), u: () => s.toggleView('explode'), e: () => s.toggleView('elec'), b: () => s.toggleView('flow'), l: () => s.toggleView('labels'),
        '1': () => bus.emit({ type: 'inside', id: 'RA' }), '2': () => bus.emit({ type: 'inside', id: 'RV' }),
        '3': () => bus.emit({ type: 'inside', id: 'LA' }), '4': () => bus.emit({ type: 'inside', id: 'LV' }),
        t: () => { if (s.tour) bus.emit({ type: 'outside' }); else { useApp.setState({ tour: true }); bus.emit({ type: 'inside', id: 'RA' }); } },
        o: () => bus.emit({ type: 'outside' }),
        ' ': () => s.togglePause(), m: () => s.toggleSound(), r: () => bus.emit({ type: 'resetView' }),
        '[': () => s.setSpeed(speeds[Math.max(0, si - 1)]), ']': () => s.setSpeed(speeds[Math.min(2, si + 1)]),
        '+': () => s.setHr(6), '=': () => s.setHr(6), '-': () => s.setHr(-6),
        n: () => s.setSheet('newcase'), h: () => s.setCoach(!s.coach), d: () => s.openDiagnosis(), '?': () => s.setSheet('help'),
        k: () => { if (s.pick) s.quizPart(); else useApp.setState({ quiz: null, sheet: 'quiz' }); },
        pageup: () => bus.emit({ type: 'zoom', factor: 1.15 }), pagedown: () => bus.emit({ type: 'zoom', factor: 1 / 1.15 }),
      };
      const f = map[lk] ?? map[k];
      if (f) { f(); if (k === ' ' || k.startsWith('Page')) e.preventDefault(); }
    };
    const onUp = (e: KeyboardEvent) => { procKey(e, false); };
    // Alt + mouse wheel pushes or pulls the catheter (the plain wheel still zooms)
    const onWheel = (e: WheelEvent) => {
      const run = session.run; const p = useApp.getState().proc;
      if (!e.altKey || !run || !p?.moving || p.done) return;
      e.preventDefault(); e.stopImmediatePropagation();
      const v = e.deltaY < 0 ? 1 : -1, md = Math.round(Math.min(0.1, Math.abs(e.deltaY) / 4000) * 1e5);
      if (session.log) session.log.act({ a: 'nudge', v, md }); else run.move(v, md / 1e5, false);
    };
    const blur = () => { session.input.dir = 0; session.input.turn = 0; if (session.run?.holding) useApp.getState().holdAction(false); };
    window.addEventListener('keydown', onKey); window.addEventListener('keyup', onUp); window.addEventListener('blur', blur);
    window.addEventListener('wheel', onWheel, { capture: true, passive: false });
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('keyup', onUp); window.removeEventListener('blur', blur); window.removeEventListener('wheel', onWheel, { capture: true }); };
  }, [enabled]);
}
