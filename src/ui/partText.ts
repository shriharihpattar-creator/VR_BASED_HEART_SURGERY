// Text for a picked part: description (Z-Anatomy / Wikipedia, CC BY-SA 4.0) plus curated notes.
import { loadTexts } from '../body/bodyData';
import { notesFor, textKeys } from '../data/anatomyInfo';
import type { PickInfo } from '../app/store';

export interface PartText { what: string | null; how: string | null; wrong: string | null; fromWiki: boolean }

export async function partText(p: PickInfo): Promise<PartText> {
  const texts = await loadTexts(import.meta.env.BASE_URL);
  const notes = notesFor(p.name, p.system);
  let wiki: string | null = null;
  for (const k of textKeys(p.name, p.text)) if (texts[k]) { wiki = texts[k]; break; }
  const what = notes?.what ? (wiki ? `${notes.what} ${firstSentences(wiki, 2)}` : notes.what) : wiki ? firstSentences(wiki, 3) : null;
  return { what, how: notes?.how ?? null, wrong: notes?.wrong ?? null, fromWiki: !!wiki };
}

export async function partSummary(p: PickInfo): Promise<string> {
  const t = await partText(p);
  return [t.what, t.how].filter(Boolean).join(' ').slice(0, 520) || `Part of the ${p.system.toLowerCase()}.`;
}

function firstSentences(s: string, n: number) {
  const parts = s.match(/[^.!?]+[.!?]+(\s|$)/g) ?? [s];
  return parts.slice(0, n).join('').trim();
}
