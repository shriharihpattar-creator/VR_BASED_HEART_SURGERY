// The landing page's procedure library, deep links (#practice/<id>, #drill/<id>), the blood tour and patient cases now
// open the Surgical Suite's heart workstation: the request is kept here while the Suite opens.
import type { TreatmentId } from '../../engine/conditions';
import { useSuiteRoute } from '../route';
import { loaded } from '../../ui/curtain';

export type StationRequest = { kind: 'proc'; id: TreatmentId; surprise: boolean } | { kind: 'tour' } | { kind: 'case' } | { kind: 'open' };
export const stationRequest: { pending: StationRequest | null } = { pending: null };
/** Set once the Suite's 3D scene has mounted (with its orbit controls, or in a headset): the hand-off waits for it, since
 * on a cold first load the scene mounts seconds later and its first effects put the chest back to the skin. */
export const sceneReady = { ok: false };

export function openStation(req: StationRequest) {
  stationRequest.pending = req; loaded.station = false;   // the curtain stays down until the operation is set up
  useSuiteRoute.getState().openSuite();
}
