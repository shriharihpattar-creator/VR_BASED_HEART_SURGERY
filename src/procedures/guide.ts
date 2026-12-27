// What to do now, in the learner's order: first take the instrument, then one action. The step texts carry both (and a
// reason) in one paragraph; here they are split, so the board, the marker and the VR panel show one thing at a time.
import type { ProcSnap } from '../app/store';
import { TOOLS, lower, type Step } from './defs';

export interface Guide { take: string | null; main: string; tip: string }
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** The step's own words: the action without "Take the …", and what is left (the reason, a warning). */
export function splitStep(text: string, tool: Step['tool'] | null): Guide {
  const tips: string[] = [];
  const list = text.split(/(?<=\.)\s+(?=[A-Z])/).map((s) => s.replace(/\s*\(([^)]{28,})\)/, (_, x: string) => { tips.push(`${cap(x)}.`); return ''; }));
  let k = 0;
  if (tool) {
    const t = list.findIndex((s) => /^Take (the|a) /.test(s));
    if (t >= 0) {
      const rest = /^Take (?:the|a) [^.,]*?(?:,| and) (.+)$/s.exec(list[t]);
      if (rest) { list[t] = cap(rest[1]); k = t; } else { list.splice(t, 1); k = Math.min(t, list.length - 1); }
    }
  }
  const main = list.splice(k, 1)[0] ?? text;
  return { take: tool ? lower(TOOLS[tool].name) : null, main, tip: [...list, ...tips].join(' ') };
}
export const guideOf = (p: Pick<ProcSnap, 'text' | 'tool'>) => splitStep(p.text, p.tool);

/** How to do it with the mouse, the keys or the hands; empty when the button says it all. */
export function howTo(p: ProcSnap): string {
  if (p.kind === 'target') return p.showGuide ? 'Click the green ring.' : 'Click the right place on the heart.';
  if (p.kind === 'points') return p.act === 'cut' ? 'Click the green ring, then the next one, along the line.' : p.act === 'remove' ? 'Click the green ring on each cusp.' : 'Click the green ring to place each stitch.';
  if (p.kind === 'reach') return 'Hold Push until the tip passes the green ring.';
  if (p.kind === 'place') return 'Push or pull until the tip is on the green ring.';
  if (p.kind === 'rotate') return 'Turn until the text is green, then confirm.';
  if (p.kind === 'hold') return 'Press and hold until the bar is full, then let go.';
  return '';
}

/** Messages that say something went wrong (the rest are only confirmations). */
export const isWarning = (title: string) => /^(Not quite|Careful|Complication|Let go too early|Stay on the line|Recover|Alarm|No hints)|^Take the .* first$/.test(title);
