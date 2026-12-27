// The curtain between the simulator and the operating theatre: it fades in, the scenes are swapped behind it, and it
// lifts only when the new scene is really there, so nobody sees a room or a heart being put together.
import { create } from 'zustand';

export const useCurtain = create<{ up: boolean; text: string }>(() => ({ up: false, text: '' }));
export const FADE_MS = 320;
const MIN_MS = 500, MAX_MS = 60000;
let run = 0;

/** What the coming scene has finished loading (set by its parts, cleared when it closes). */
export const loaded = { theatre: false, team: false, station: true, heart: false, smooth: false };

/** Fade in, call `swap`, then lift when `ready` has held for a moment (or after a minute, whatever happens). */
export function through(text: string, swap: () => void, ready: () => boolean, already = false) {
  if (typeof document === 'undefined' || typeof window === 'undefined') { swap(); return; }
  const my = ++run; useCurtain.setState({ up: true, text });
  window.setTimeout(() => {
    if (my !== run) return;
    swap(); const t0 = performance.now(); let good = 0;
    const check = () => {
      if (my !== run) return;
      const t = performance.now() - t0; good = ready() ? good + 1 : 0;
      if ((good >= 3 && t > MIN_MS) || t > MAX_MS) useCurtain.setState({ up: false }); else window.setTimeout(check, 80);
    };
    check();
  }, already ? 0 : FADE_MS);
}
