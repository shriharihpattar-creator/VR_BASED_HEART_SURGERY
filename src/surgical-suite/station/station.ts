// Where the heart workstation stands, shared by the scene, the lamp, the field camera and the team.
import * as THREE from 'three';
import { create } from 'zustand';
import { PHONE } from '../../app/device';
/** Where the heart sits on the workstation (world metres) and its display scale: close to life size, so that the hands,
 *  the instruments and the heart are in proportion. */
export const STATION = { p: new THREE.Vector3(0.36, 1.27, -0.76), s: 0.17 };
/** Desktop view of the workstation: leaning over the table, the surgeon across it. */
export const STATION_VIEW = PHONE
  // a tall screen: a little further back, and the heart in the upper half, above the board
  ? { eye: new THREE.Vector3(0.6, 1.46, -0.26), target: new THREE.Vector3(0.355, 1.185, -0.76) }
  : { eye: new THREE.Vector3(0.58, 1.45, -0.34), target: new THREE.Vector3(0.345, 1.285, -0.76) };

/** The learner's view during an operation. Steady by default: dragging, scrolling and the walking keys leave it alone, so
 *  the heart stays in the middle while the hands work. `free`: the learner moves the view (drag, scroll, joystick). */
export const useView = create<{ free: boolean }>(() => ({ free: false }));
