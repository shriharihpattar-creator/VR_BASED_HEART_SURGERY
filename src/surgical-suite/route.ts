// Whether the Surgical Suite is open (a separate, lazy-loaded route). Opens from ⋯ → Surgical Suite or the address #suite.
import { create } from 'zustand';

const fromHash = () => typeof location !== 'undefined' && location.hash === '#suite';

export const useSuiteRoute = create<{ open: boolean; openSuite: () => void; closeSuite: () => void }>((set) => ({
  open: fromHash(),
  openSuite: () => { set({ open: true }); if (location.hash !== '#suite') history.replaceState(null, '', '#suite'); },
  closeSuite: () => { set({ open: false }); if (location.hash === '#suite') history.replaceState(null, '', location.pathname + location.search); },
}));

if (typeof window !== 'undefined') window.addEventListener('hashchange', () => { if (fromHash() !== useSuiteRoute.getState().open) useSuiteRoute.setState({ open: fromHash() }); });
