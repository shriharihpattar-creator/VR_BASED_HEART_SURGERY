import { useEffect, useState } from 'react';
import { emulatorReady, xrStore } from './xrStore';
import { useApp } from '../app/store';

type VRState = 'checking' | 'supported' | 'unsupported' | 'presenting';

/** Checks WebXR support and enters or leaves VR. Explains why when VR is not available. */
export function useVRSupport() {
  const [state, setState] = useState<VRState>('checking');
  const [reason, setReason] = useState('');

  useEffect(() => {
    let alive = true;
    const check = async () => {
      try {
        if (!window.isSecureContext) { setState('unsupported'); setReason('VR needs a secure (https) address.'); return; }
        const ok = !!navigator.xr && (await navigator.xr.isSessionSupported('immersive-vr'));
        if (!alive) return;
        setState(ok ? 'supported' : 'unsupported');
        setReason(ok ? 'Start the VR session' : 'This browser has no VR headset. Open this address in the Meta Quest Browser.');
      } catch {
        if (alive) { setState('unsupported'); setReason('VR is blocked here, for example inside a preview frame. Open the page from its own address.'); }
      }
    };
    // check after the (optional) emulator has had its chance to install, so the answers can't race
    void emulatorReady.finally(() => { if (alive) void check(); });
    const unsub = xrStore.subscribe((s) => {
      const presenting = !!s.session;
      useApp.setState({ xr: presenting });
      setState((prev) => (presenting ? 'presenting' : prev === 'presenting' ? 'supported' : prev));
    });
    return () => { alive = false; unsub(); };
  }, []);

  const enter = () => {
    const app = useApp.getState();
    if (state === 'presenting') { void xrStore.getState().session?.end(); return; }
    if (state !== 'supported') { if (app.screen === 'start') app.notify('VR is not available in this browser', reason); else app.setMsg('VR not available here', reason); return; }
    if (app.screen !== 'sim') app.go('sim');
    xrStore.enterVR().catch((e: unknown) => app.setMsg('Could not start VR', String(e)));
  };
  return { state, reason, enter };
}
