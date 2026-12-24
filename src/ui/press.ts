// Press feedback for every button that uses the .pill, .chip or .ix classes: one listener for the whole page sets
// where the pointer went down (the light spreads from there) and restarts the short press animation. No React state.
const SEL = '.pill, .chip, .ix';

export function installPressFeedback() {
  if (typeof window === 'undefined' || (window as unknown as { __press?: boolean }).__press) return;
  (window as unknown as { __press?: boolean }).__press = true;
  window.addEventListener('pointerdown', (e) => {
    const el = (e.target as Element | null)?.closest?.(SEL) as HTMLElement | null;
    if (!el || (el as HTMLButtonElement).disabled) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty('--px', `${e.clientX - r.left}px`); el.style.setProperty('--py', `${e.clientY - r.top}px`);
    el.classList.remove('is-pressing'); void el.offsetWidth; el.classList.add('is-pressing');
    window.setTimeout(() => el.classList.remove('is-pressing'), 520);
  }, { passive: true, capture: true });
}
