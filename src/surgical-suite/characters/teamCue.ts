// What the team is doing, shared between the task (procedures/Instruments.tsx) and the characters (Team.tsx), outside
// React state (read and written every frame).
import * as THREE from 'three';

export const teamCue = {
  /** the instrument the current step needs and where it lies on the tray (set by the task; null: nothing to hand over) */
  present: null as null | { tool: string; slot: THREE.Vector3 },
  /** the scrub nurse's right hand (world) and whether she is holding the presented instrument (set by the nurse) */
  nurseHand: new THREE.Vector3(),
  nurseHolding: false,
  /** where the learner is working right now (world), for the surgeon's assisting hands (set by the task) */
  work: null as null | THREE.Vector3,
};
