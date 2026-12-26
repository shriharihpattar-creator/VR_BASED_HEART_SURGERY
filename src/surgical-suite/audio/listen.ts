// Voice requests (the browser's speech recognition, where available: Chrome and Edge on desktop; not the Quest
// browser): the learner asks the scrub nurse for an instrument by name, says "confirmed" during the time-out, or
// "monitor" to check the monitor. Recognition runs in the browser/OS speech service, not in this app.
export type VoiceCommand = { kind: 'tool'; tool: 'scalpel' | 'forceps' | 'retractor' | 'needleHolder' | 'ring' | 'scissors' | 'diathermy' } | { kind: 'confirm' } | { kind: 'monitor' };

const TOOLS: [RegExp, Extract<VoiceCommand, { kind: 'tool' }>['tool']][] = [
  [/\b(scalpel|knife|blade)\b/, 'scalpel'],
  [/\b(diathermy|cautery|bovie|cautery pen|diathermy pen)\b/, 'diathermy'],
  [/\b(retractor|spreader)\b/, 'retractor'],
  [/\b(forceps|pick ?ups|tweezers)\b/, 'forceps'],
  [/\b(needle ?holder|needle ?driver|needle)\b/, 'needleHolder'],
  [/\b(annuloplasty|ring)\b/, 'ring'],
  [/\b(scissors|scissor)\b/, 'scissors'],
];

/** What a spoken phrase asks for, or null. */
export function parseCommand(text: string): VoiceCommand | null {
  const t = text.toLowerCase();
  for (const [re, tool] of TOOLS) if (re.test(t)) return { kind: 'tool', tool };
  if (/\b(confirm|confirmed|check|checked|agreed|yes)\b/.test(t)) return { kind: 'confirm' };
  if (/\bmonitor\b/.test(t)) return { kind: 'monitor' };
  return null;
}

type Rec = { lang: string; continuous: boolean; interimResults: boolean; start(): void; stop(): void; onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null; onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null };
const Ctor = (): (new () => Rec) | null => {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};
export const recognitionAvailable = () => !!Ctor();

/** Listen until stopped; calls onPhrase with each final phrase. Returns the stop function. */
export function startListening(onPhrase: (text: string) => void, onState: (on: boolean, error?: string) => void): () => void {
  const C = Ctor(); if (!C) { onState(false, 'not available'); return () => {}; }
  let stopped = false; const r = new C();
  r.lang = 'en-US'; r.continuous = true; r.interimResults = false;
  r.onresult = (e) => { for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) onPhrase(e.results[i][0].transcript); };
  r.onerror = (e) => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { stopped = true; onState(false, e.error); } };
  r.onend = () => { if (!stopped) { try { r.start(); } catch { onState(false); } } else onState(false); };
  try { r.start(); onState(true); } catch { onState(false, 'could not start'); }
  return () => { stopped = true; try { r.stop(); } catch { /* already stopped */ } };
}
