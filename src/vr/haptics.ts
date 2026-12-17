// Short vibrations on the Quest controllers (ignored when the hardware or browser has none).
import { xrStore } from './xrStore';

type Hand = 'left' | 'right' | 'both';
export function pulse(hand: Hand, intensity = 0.4, ms = 30) {
  for (const s of xrStore.getState().inputSourceStates) {
    if (s.type !== 'controller') continue;
    if (hand !== 'both' && s.inputSource.handedness !== hand) continue;
    const gp = s.inputSource.gamepad as (Gamepad & { hapticActuators?: { pulse?: (v: number, d: number) => Promise<boolean> }[] }) | undefined;
    try {
      const act = gp?.hapticActuators?.[0];
      if (act?.pulse) void act.pulse(intensity, ms);
      else void (gp?.vibrationActuator as unknown as { playEffect?: (t: string, o: object) => Promise<string> } | undefined)?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: intensity, weakMagnitude: intensity });
    } catch { /* no haptics */ }
  }
}

/** Which hand a pointer event came from (pmndrs pointer state is the input-source state). */
export function handOf(e: unknown): Hand {
  const h = (e as { pointerState?: { inputSource?: XRInputSource } }).pointerState?.inputSource?.handedness;
  return h === 'left' || h === 'right' ? h : 'both';
}
