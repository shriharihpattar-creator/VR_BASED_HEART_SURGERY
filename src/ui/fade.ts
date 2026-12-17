// Short fade to colour and back (0.3 s), used for every jump (chambers, teleport, body/heart) and the defibrillator flash.
// The same fade drives a sphere around the head in VR, where the page overlay is not visible.
export const fadeState = { target: 0, color: '#000000' };
let busy = false;
export function fadeThen(fn: () => void, color = '#000000', holdMs = 120) {
  const el = document.getElementById('fade');
  if (busy) { fn(); return; }
  busy = true;
  fadeState.color = color; fadeState.target = 1;
  if (el) { el.style.background = color; el.style.opacity = '1'; }
  window.setTimeout(() => {
    fn();
    window.setTimeout(() => { if (el) el.style.opacity = '0'; fadeState.target = 0; busy = false; }, holdMs);
  }, 220);
}
