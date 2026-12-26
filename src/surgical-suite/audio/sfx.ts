// Sound effects through the unlocked Web Audio context: the diathermy pen's buzz while it cuts. Follows the voice
// volume and mute setting. Silent if Web Audio is not available.
import { audioContext, voiceSettings } from './voice';

let gain: GainNode | null = null;
function chain(): GainNode | null {
  if (gain) return gain;
  const ctx = audioContext(); if (!ctx) return null;
  gain = ctx.createGain(); gain.gain.value = 0; gain.connect(ctx.destination);
  // a low mains-like hum with a bright edge, band-passed: the electrosurgical "buzz"
  const lo = ctx.createOscillator(); lo.type = 'square'; lo.frequency.value = 118;
  const hi = ctx.createOscillator(); hi.type = 'sawtooth'; hi.frequency.value = 1960;
  const hg = ctx.createGain(); hg.gain.value = 0.12;
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 0.7;
  lo.connect(bp); hi.connect(hg).connect(bp); bp.connect(gain);
  lo.start(); hi.start();
  return gain;
}

/** Turn the buzz on or off (smoothly). */
export function buzz(on: boolean) {
  const g = chain(); const ctx = audioContext(); if (!g || !ctx) return;
  const v = on && !voiceSettings.muted ? 0.05 * voiceSettings.volume : 0;
  g.gain.setTargetAtTime(v, ctx.currentTime, 0.03);
}
