// What this device can carry. The headset and phones get the light version of the scenes (no shadows, no glow, simpler
// meshes, the screen's own resolution); on a phone the starting page also shows still pictures, and the 3D heart and the
// body load only when the simulator is opened.
const nav = typeof navigator === 'undefined' ? null : navigator;
export const QUEST = !!nav && /OculusBrowser|Quest/i.test(nav.userAgent);
export const PHONE = !!nav && !QUEST && typeof matchMedia === 'function' && matchMedia('(pointer: coarse) and (hover: none)').matches && Math.min(screen.width, screen.height) < 820;
export const LIGHT = QUEST || PHONE;
