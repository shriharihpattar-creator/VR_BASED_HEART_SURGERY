import { createXRStore } from '@react-three/xr';

/** One XR store for the whole app. Controllers, hands and transient pointers are added by default. */
export const xrStore = createXRStore({
  foveation: 0.6,
  handTracking: true,
  // Local development shows Meta's emulator when no headset is present; production never injects it.
  emulate: import.meta.env.DEV ? 'metaQuest3' : false,
});
