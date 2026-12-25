// Voice output in three tiers (§9.1):
//   tier 1  pre-generated audio files listed in a manifest (public/voice/manifest.json): none are generated in this
//           build (the offline TTS model could not be downloaded here; see scripts/voice/README.md);
//   tier 2  the browser's speech synthesis (Web Speech API), feature-detected, never assumed;
//   tier 0  subtitles only, when the browser has no speech synthesis.
// Subtitles are always shown whatever the tier. The tier that actually spoke each line is logged.
import type { Speaker, VoiceTier } from '../types';

export interface VoiceState { webAudio: boolean; speech: boolean; unlocked: boolean }

let ctx: AudioContext | null = null;
let unlocked = false;

export function speechAvailable(): boolean { return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined'; }

/** Unlock audio on the first user gesture (autoplay policy): resume a Web Audio context and prime speech synthesis. */
export function unlockAudio(): VoiceState {
  if (!unlocked) {
    try {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AC) { ctx = ctx ?? new AC(); void ctx.resume(); }
    } catch { ctx = null; }
    unlocked = true;
  }
  return { webAudio: !!ctx, speech: speechAvailable(), unlocked };
}

export function audioContext() { return ctx; }

/** Distinct, consistent English voice settings per role (voice chosen from the browser's English voices by index). */
const ROLE: Record<Speaker, { idx: number; pitch: number; rate: number }> = {
  SURGEON: { idx: 0, pitch: 0.92, rate: 0.98 },
  SCRUB_NURSE: { idx: 1, pitch: 1.12, rate: 1.0 },
  ANAESTHETIST: { idx: 2, pitch: 1.0, rate: 0.96 },
};

function englishVoices(): SpeechSynthesisVoice[] {
  try { return window.speechSynthesis.getVoices().filter((v) => /^en(-|_|$)/i.test(v.lang)); } catch { return []; }
}

export interface SpeakHandle { tier: VoiceTier; stop: () => void }
/** Audio controls (the overlay and the VR panel change them): muted = subtitles only. */
export const voiceSettings = { muted: false, volume: 1 };

/**
 * Speak a line. `onBoundary` fires on word boundaries (drives the speaking indicator / jaw), `onError` if the browser
 * fails to speak (the subtitle then stays up for a reading time), `onEnd` once when the line is over or stopped.
 * The subtitle is kept for at least a reading time even when speech ends sooner; a timeout guarantees onEnd.
 */
export function speak(text: string, speaker: Speaker, onEnd: () => void, onBoundary?: () => void, onError?: (e: string) => void): SpeakHandle {
  let ended = false, spokeDone = false;
  const words = text.split(/\s+/).length;
  const reading = Math.max(2200, (words / 3.2) * 1000 + 800);
  const t0 = performance.now();
  const finish = () => { if (ended) return; ended = true; clearTimeout(timer); onEnd(); };
  const afterSpeech = () => { if (spokeDone) return; spokeDone = true; const left = reading - (performance.now() - t0); if (left > 0) { clearTimeout(timer); timer = setTimeout(finish, left); } else finish(); };
  let timer = setTimeout(finish, reading + 6000);
  if (!speechAvailable() || voiceSettings.muted) { clearTimeout(timer); timer = setTimeout(finish, reading); return { tier: 0, stop: finish }; }
  try {
    const u = new SpeechSynthesisUtterance(text);
    const r = ROLE[speaker]; const vs = englishVoices();
    if (vs.length) u.voice = vs[r.idx % vs.length];
    u.lang = u.voice?.lang ?? 'en-GB'; u.pitch = r.pitch; u.rate = r.rate; u.volume = voiceSettings.volume;
    u.onboundary = () => onBoundary?.();
    u.onend = afterSpeech;
    u.onerror = (ev) => { if (ev.error !== 'interrupted' && ev.error !== 'canceled') onError?.(String(ev.error)); afterSpeech(); };
    window.speechSynthesis.speak(u);
  } catch (e) { onError?.(String(e)); clearTimeout(timer); timer = setTimeout(finish, reading); return { tier: 0, stop: finish }; }
  return { tier: 2, stop: () => { try { window.speechSynthesis.cancel(); } catch { /* ignore */ } finish(); } };
}
