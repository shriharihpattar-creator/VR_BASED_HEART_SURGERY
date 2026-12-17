import { useEffect } from 'react';
import { useApp } from '../app/store';
import { bus } from '../app/bus';

/** Keyboard shortcuts for every desktop action. */
export function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      const s = useApp.getState(); const k = e.key; const lk = k.toLowerCase();
      if (s.screen !== 'sim') { if (k === 'Enter') s.go('sim'); if (k === '?') s.setSheet('help'); return; }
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
        x: () => s.toggleView('xray'), c: () => s.toggleView('slice'), e: () => s.toggleView('elec'), b: () => s.toggleView('flow'), l: () => s.toggleView('labels'),
        '1': () => bus.emit({ type: 'inside', id: 'RA' }), '2': () => bus.emit({ type: 'inside', id: 'RV' }),
        '3': () => bus.emit({ type: 'inside', id: 'LA' }), '4': () => bus.emit({ type: 'inside', id: 'LV' }),
        t: () => { if (s.tour) bus.emit({ type: 'outside' }); else { useApp.setState({ tour: true }); bus.emit({ type: 'inside', id: 'RA' }); } },
        o: () => bus.emit({ type: 'outside' }),
        ' ': () => s.togglePause(), m: () => s.toggleSound(), r: () => bus.emit({ type: 'resetView' }),
        '[': () => s.setSpeed(speeds[Math.max(0, si - 1)]), ']': () => s.setSpeed(speeds[Math.min(2, si + 1)]),
        '+': () => s.setHr(6), '=': () => s.setHr(6), '-': () => s.setHr(-6),
        n: () => s.startCase(), h: () => s.hint(), d: () => s.openDiagnosis(), '?': () => s.setSheet('help'),
        pageup: () => bus.emit({ type: 'zoom', factor: 1.15 }), pagedown: () => bus.emit({ type: 'zoom', factor: 1 / 1.15 }),
      };
      const f = map[lk] ?? map[k];
      if (f) { f(); if (k === ' ' || k.startsWith('Page')) e.preventDefault(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
