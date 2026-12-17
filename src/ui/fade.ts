// Short fade to colour and back, used for chamber jumps (comfort) and the defibrillator flash.
let busy = false;
export function fadeThen(fn: () => void, color = '#000000', holdMs = 120) {
  const el = document.getElementById('fade');
  if (!el || busy) { fn(); return; }
  busy = true;
  el.style.background = color;
  el.style.opacity = '1';
  window.setTimeout(() => {
    fn();
    window.setTimeout(() => { el.style.opacity = '0'; busy = false; }, holdMs);
  }, 220);
}
