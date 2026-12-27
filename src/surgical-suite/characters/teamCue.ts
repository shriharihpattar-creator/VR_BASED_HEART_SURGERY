// What the team is doing, shared between the task (procedures/Instruments.tsx, station/StationRoom.tsx) and the
// characters (Team.tsx), outside React state (read and written every frame).
import * as THREE from 'three';

export const teamCue = {
  /** the instrument the current step needs and where it lies on the tray (set by the task; null: nothing to hand over) */
  present: null as null | { tool: string; slot: THREE.Vector3 },
  /** the scrub nurse's right hand (world) and whether she is holding the presented instrument (set by the nurse) */
  nurseHand: new THREE.Vector3(),
  nurseHolding: false,
  /** where the learner is working right now (world), for the surgeon's assisting hands (set by the task) */
  work: null as null | THREE.Vector3,
  /** the heart workstation in use: the heart's place; how much the surgeon helps there (0 rest … 1 steadies the heart) */
  station: null as null | THREE.Vector3,
  stationHelp: 0,
  /** the instrument the operation needs next at the workstation, and where the nurse holds it out (near the learner) */
  stationTool: null as null | string,
  handover: new THREE.Vector3(),
};
