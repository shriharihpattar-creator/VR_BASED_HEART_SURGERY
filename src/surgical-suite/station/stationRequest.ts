// The landing page's procedure library, deep links (#practice/<id>, #drill/<id>), the blood tour and patient cases now
// open the Surgical Suite's heart workstation: the request is kept here while the Suite opens.
import type { TreatmentId } from '../../engine/conditions';
import { useSuiteRoute } from '../route';

export type StationRequest = { kind: 'proc'; id: TreatmentId; surprise: boolean } | { kind: 'tour' } | { kind: 'case' } | { kind: 'open' };
export const stationRequest: { pending: StationRequest | null } = { pending: null };

export function openStation(req: StationRequest) {
  stationRequest.pending = req;
  useSuiteRoute.getState().openSuite();
}
