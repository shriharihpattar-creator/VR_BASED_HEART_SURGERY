// Where the learner can stand: the theatre, the scrub room, the corridor and (while it is open) the doorway,
// minus the footprint of the equipment. Used by desktop walking and by VR teleport.
import { DOOR } from './theatre';

export type Rect = [number, number, number, number]; // x0, z0, x1, z1
const MARGIN = 0.25;
export const AREAS: Rect[] = [[-3.5, -3.5, 3.5, 3.5], [-3.5, 3.5, 0.5, 6.5], [-6.0, 4.5, -3.5, 5.9]];

export function walkable(x: number, z: number, colliders: Rect[], doorOpen: boolean): boolean {
  const inArea = AREAS.some(([x0, z0, x1, z1]) => x > x0 + MARGIN && x < x1 - MARGIN && z > z0 + MARGIN && z < z1 - MARGIN)
    || (doorOpen && x > DOOR.x0 + MARGIN && x < DOOR.x1 - MARGIN && z > DOOR.z - 0.6 && z < DOOR.z + 0.6)
    // the corridor opening in the scrub room's west wall
    || (x > -3.5 - 0.6 && x < -3.5 + 0.6 && z > 4.5 + MARGIN && z < 5.9 - MARGIN);
  if (!inArea) return false;
  return !colliders.some(([x0, z0, x1, z1]) => x > x0 - 0.2 && x < x1 + 0.2 && z > z0 - 0.2 && z < z1 + 0.2);
}

/** Move from (x, z) by (dx, dz), sliding along whatever blocks the way. */
export function slide(x: number, z: number, dx: number, dz: number, colliders: Rect[], doorOpen: boolean): [number, number] {
  if (walkable(x + dx, z + dz, colliders, doorOpen)) return [x + dx, z + dz];
  if (walkable(x + dx, z, colliders, doorOpen)) return [x + dx, z];
  if (walkable(x, z + dz, colliders, doorOpen)) return [x, z + dz];
  return [x, z];
}
