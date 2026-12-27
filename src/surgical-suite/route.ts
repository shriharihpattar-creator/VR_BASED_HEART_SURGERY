// Whether the Surgical Suite is open (a separate, lazy-loaded route). Opens from ⋯ → Surgical Suite or the address
// #suite. The change goes through the curtain (ui/curtain.ts): the old scene fades out, the new one shows once loaded.
import { create } from 'zustand';
import { loaded, through } from '../ui/curtain';

const fromHash = () => typeof location !== 'undefined' && location.hash === '#suite';
const suiteReady = () => loaded.theatre && loaded.team && loaded.station && loaded.smooth;
const simReady = () => loaded.heart;

export const useSuiteRoute = create<{ open: boolean; openSuite: () => void; closeSuite: () => void }>((set, get) => ({
  open: fromHash(),
  openSuite: () => {
    if (location.hash !== '#suite') history.replaceState(null, '', '#suite');
    if (!get().open) through('Preparing the operating theatre', () => set({ open: true }), suiteReady);
  },
  closeSuite: () => {
    if (location.hash === '#suite') history.replaceState(null, '', location.pathname + location.search);
    if (get().open) through('Back to the simulator', () => set({ open: false }), simReady);
  },
}));

if (typeof window !== 'undefined') {
  window.addEventListener('hashchange', () => { const r = useSuiteRoute.getState(); if (fromHash() !== r.open) (fromHash() ? r.openSuite : r.closeSuite)(); });
  if (fromHash()) through('Preparing the operating theatre', () => {}, suiteReady, true);
}
