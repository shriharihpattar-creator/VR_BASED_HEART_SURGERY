import { createXRStore } from '@react-three/xr';
import { SuiteController, SuiteHand } from './gloves';

// Meta's WebXR emulator (IWER, Quest 3 profile) for testing on a laptop: injected on localhost or with ?emulate in the
// address, and only when the browser cannot run a real immersive-vr session. On the Quest it is never used.
const wantEmulator = typeof window !== 'undefined' && (import.meta.env.DEV || new URLSearchParams(window.location.search).has('emulate'));

/** One XR store for the whole app. Controllers and hands get ray, grab and teleport pointers. */
export const xrStore = createXRStore({
  foveation: 0.6,
  // controller and hand models ship with the app (works offline and on networks that block CDNs)
  baseAssetPath: typeof document !== 'undefined' ? new URL('xr-profiles/', document.baseURI).href : undefined,
  handTracking: true,
  // a slow trigger pull or pinch still counts as a click (the default limit is 300 ms)
  // (both use the default controller/hand with these pointer settings; in the Surgical Suite they draw the learner's hands)
  controller: SuiteController,
  hand: SuiteHand,
  emulate: false,
});

/** Resolves true once the emulator is installed (false when not wanted or a real headset runtime exists). */
export const emulatorReady: Promise<boolean> = (async () => {
  if (!wantEmulator) return false;
  const real = await navigator.xr?.isSessionSupported('immersive-vr').catch(() => false);
  if (real) return false;
  const { XRDevice, metaQuest3 } = await import('iwer');
  const dev = new XRDevice(metaQuest3, { stereoEnabled: false });
  dev.position.set(0, 1.6, 0);
  dev.installRuntime({ forceInstall: true });
  (window as unknown as { __iwer?: unknown }).__iwer = dev;
  return true;
})().catch(() => false);
