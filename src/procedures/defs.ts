// Instruments, catheter devices and the step-by-step treatments for the 8 conditions.
// Each step needs the right tool in hand and one action: touch a target, move the catheter, hold, press, choose or rotate.
import type { TreatmentId } from '../engine/conditions';

export type ToolId =
  | 'sheath' | 'guidewire' | 'ice' | 'stent' | 'tavr' | 'clip' | 'occluder' | 'transseptal' | 'leadless' | 'pacingWire'
  | 'pads' | 'paddles' | 'needle' | 'suction' | 'forceps' | 'scissors' | 'needleHolder' | 'retractor';

/** Lower-case the first letter for use inside a sentence (keeps acronyms such as ICE and TAVR). */
export const lower = (t: string) => (/^[A-Z]{2}/.test(t) ? t : t[0].toLowerCase() + t.slice(1));

export interface Tool { name: string; kind: 'open' | 'catheter' | 'external'; what: string; how: string }

export const TOOLS: Record<ToolId, Tool> = {
  sheath: { name: 'Sheath', kind: 'catheter', what: 'A short plastic tube placed in the leg artery or vein.', how: 'It keeps the entry point open so wires and catheters can go in and out without bleeding.' },
  guidewire: { name: 'Guidewire', kind: 'catheter', what: 'A thin, flexible wire with a soft tip.', how: 'It is steered first; every device then slides over it like a train on a rail.' },
  ice: { name: 'ICE probe', kind: 'catheter', what: 'Intracardiac echo: a tiny ultrasound camera on a catheter.', how: 'Placed in the right atrium, it shows live slices of the heart and colour jets from leaks.' },
  stent: { name: 'Balloon stent', kind: 'catheter', what: 'A metal mesh tube crimped on a balloon.', how: 'Inflating the balloon at the blockage pushes the plaque aside and leaves the mesh holding the artery open.' },
  tavr: { name: 'TAVR valve', kind: 'catheter', what: 'A new tissue valve sewn into a metal frame, crimped small.', how: 'Expanded inside the old valve, it pushes the calcified cusps aside and takes over.' },
  clip: { name: 'Mitral clip', kind: 'catheter', what: 'A small clip with two arms.', how: 'It grasps the two mitral flaps in the middle so they meet again and the leak shrinks.' },
  occluder: { name: 'Septal occluder', kind: 'catheter', what: 'Two wire-mesh discs joined by a short waist.', how: 'One disc opens on each side of the hole and they clamp the septum, sealing it.' },
  transseptal: { name: 'Transseptal needle', kind: 'catheter', what: 'A long curved needle inside a catheter.', how: 'It crosses the thin fossa ovalis from the right to the left atrium.' },
  leadless: { name: 'Leadless pacemaker', kind: 'catheter', what: 'A pacemaker the size of a large vitamin capsule.', how: 'Fixed into the right-ventricular wall with small tines, it senses and paces without wires.' },
  pacingWire: { name: 'Temporary pacing wire', kind: 'catheter', what: 'A thin wire that touches the right ventricle.', how: 'An external box sends pulses through it to keep the heart beating while a problem is fixed.' },
  pads: { name: 'Defibrillator pads', kind: 'external', what: 'Sticky electrode pads for the chest wall.', how: 'They deliver the shock through the chest; the machine can time it to the R wave (synchronised).' },
  paddles: { name: 'Internal paddles', kind: 'open', what: 'Spoon-shaped paddles for the open chest.', how: 'Placed directly on the heart, they need only 10-20 joules.' },
  needle: { name: 'Pericardial needle and drain', kind: 'open', what: 'A long needle with a soft drain that slides over it.', how: 'Entered below the breastbone and aimed at the fluid around the heart, then left as a drain.' },
  suction: { name: 'Suction', kind: 'open', what: 'A suction tube and syringe.', how: 'Draws out blood or fluid so the field stays clear or the sac empties.' },
  forceps: { name: 'Forceps', kind: 'open', what: 'Fine tweezers for tissue.', how: 'Lift and hold tissue or valve flaps.' },
  scissors: { name: 'Scissors', kind: 'open', what: 'Fine surgical scissors.', how: 'Cut along a planned line, for example to remove calcified valve cusps.' },
  needleHolder: { name: 'Needle holder', kind: 'open', what: 'A locking clamp that grips a curved needle.', how: 'Places stitches, for example to sew in a patch or a valve.' },
  retractor: { name: 'Retractor', kind: 'open', what: 'A blade that holds tissue apart.', how: 'Keeps the chest or a heart chamber open so the surgeon can see.' },
};

export const TRAY: ToolId[] = ['sheath', 'guidewire', 'ice', 'stent', 'tavr', 'clip', 'occluder', 'transseptal', 'leadless', 'pacingWire', 'pads', 'paddles', 'needle', 'suction', 'forceps', 'scissors', 'needleHolder', 'retractor'];

export interface Option { id: string; label: string; ok: boolean; why: string; flag?: string }

export type Step = { tool?: ToolId; text: string; done: string } & (
  | { kind: 'target'; target: string }
  | { kind: 'reach'; route: string; mark: string }                         // push until the tip passes the mark
  | { kind: 'place'; route: string; mark: string; tol: number }            // stop with the tip within tol (mm) of the mark
  | { kind: 'hold'; seconds: number; max?: number; gauge: 'pressure' | 'charge' | 'suction'; label: string; needs?: { route: string; mark: string; tol: number }; at?: { route: string; mark: string } }
  | { kind: 'press'; label: string; needs?: { route: string; mark: string; tol: number } }
  | { kind: 'choice'; question: string; options: Option[] }
  | { kind: 'rotate'; label: string; tol: number }
);

export interface ProcedureDef { id: TreatmentId; name: string; kind: 'catheter' | 'open' | 'external'; summary: string; steps: Step[] }

export const PROCEDURES: Record<TreatmentId, ProcedureDef> = {
  stent: {
    id: 'stent', name: 'Coronary stent', kind: 'catheter',
    summary: 'Through the leg artery, over the arch to the left coronary artery, wire past the plaque, then inflate a stent on it.',
    steps: [
      { tool: 'sheath', kind: 'target', target: 'accessArtery', text: 'Take the sheath and place it in the leg artery (marked where the catheter enters).', done: 'Arterial access gained.' },
      { tool: 'guidewire', kind: 'reach', route: 'coronary', mark: 'beyond', text: 'Take the guidewire. Push it up the aorta, into the left coronary artery and past the yellow plaque.', done: 'The wire has crossed the blockage.' },
      { tool: 'stent', kind: 'place', route: 'coronary', mark: 'plaque', tol: 3, text: 'Take the balloon stent. Slide it over the wire and stop with the balloon centred on the plaque.', done: 'Stent centred on the plaque.' },
      { tool: 'stent', kind: 'hold', seconds: 1.6, max: 3.6, gauge: 'pressure', label: 'Inflate', needs: { route: 'coronary', mark: 'plaque', tol: 3 }, text: 'Hold Inflate until the balloon reaches about 12 atmospheres, then let go. Do not over-inflate.', done: 'Stent expanded: blood flows past the plaque again.' },
      { tool: 'stent', kind: 'press', label: 'Withdraw balloon', text: 'Deflate and withdraw the balloon, leaving the stent in place.', done: 'Balloon removed. Watch the front wall regain its colour and the ST segment fall.' },
    ],
  },
  occluder: {
    id: 'occluder', name: 'Septal occluder', kind: 'catheter',
    summary: 'Through the leg vein to the right ventricle, wire through the hole, then open one disc on each side of the septum.',
    steps: [
      { tool: 'sheath', kind: 'target', target: 'accessVein', text: 'Take the sheath and place it in the leg vein.', done: 'Venous access gained.' },
      { tool: 'ice', kind: 'target', target: 'iceRa', text: 'Take the ICE probe and place it in the right atrium to watch the septum.', done: 'Live ICE view on.' },
      { tool: 'guidewire', kind: 'reach', route: 'vsd', mark: 'lvOpen', text: 'Take the guidewire. Steer it through the tricuspid valve and through the hole into the left ventricle.', done: 'Wire across the hole.' },
      { tool: 'occluder', kind: 'place', route: 'vsd', mark: 'lvOpen', tol: 3, text: 'Take the occluder. Push it over the wire until its tip is in the left ventricle, just past the hole.', done: 'Occluder in the left ventricle.' },
      { tool: 'occluder', kind: 'press', label: 'Open left disc', needs: { route: 'vsd', mark: 'lvOpen', tol: 4 }, text: 'Open the left disc.', done: 'Left disc open.' },
      { tool: 'occluder', kind: 'place', route: 'vsd', mark: 'lvFace', tol: 2, text: 'Pull back gently until the left disc sits flat against the septum.', done: 'Left disc against the septum.' },
      { tool: 'occluder', kind: 'press', label: 'Open right disc', needs: { route: 'vsd', mark: 'lvFace', tol: 2.5 }, text: 'Open the right disc to clamp the septum, then release the device.', done: 'Hole sealed: the purple shunt stops.' },
    ],
  },
  tavr: {
    id: 'tavr', name: 'TAVR (transcatheter aortic valve)', kind: 'catheter',
    summary: 'Through the leg artery, cross the narrow valve, centre the new valve in the annulus and expand it.',
    steps: [
      { tool: 'sheath', kind: 'target', target: 'accessArtery', text: 'Take the sheath and place it in the leg artery.', done: 'Arterial access gained.' },
      { tool: 'guidewire', kind: 'reach', route: 'aortic', mark: 'lv', text: 'Take the guidewire. Push it over the arch and through the narrow aortic valve into the left ventricle.', done: 'Wire across the valve.' },
      { tool: 'tavr', kind: 'hold', seconds: 2, max: 6, gauge: 'pressure', label: 'Expand valve', at: { route: 'aortic', mark: 'implant' }, text: 'Take the TAVR valve, bring it into the old valve and centre it on the depth marker (offset near 0 mm): too high can block a coronary opening, too low can press on the conduction path. Then hold Expand.', done: 'New valve expanded: full opening, the jet is gone.' },
      { tool: 'tavr', kind: 'press', label: 'Remove delivery catheter', text: 'Remove the delivery catheter.', done: 'Valve in place.' },
    ],
  },
  clip: {
    id: 'clip', name: 'Mitral clip', kind: 'catheter',
    summary: 'Through the leg vein, across the atrial septum, line the clip up with the leak and grasp both flaps.',
    steps: [
      { tool: 'sheath', kind: 'target', target: 'accessVein', text: 'Take the sheath and place it in the leg vein.', done: 'Venous access gained.' },
      { tool: 'ice', kind: 'target', target: 'iceRa', text: 'Take the ICE probe and place it in the right atrium.', done: 'Live ICE view on: you can see the leak as a colour jet.' },
      { tool: 'transseptal', kind: 'place', route: 'clip', mark: 'fossa', tol: 3, text: 'Take the transseptal needle. Bring its tip to the fossa ovalis, the thin part of the wall between the atria.', done: 'Needle on the fossa ovalis.' },
      { tool: 'transseptal', kind: 'press', label: 'Puncture septum', needs: { route: 'clip', mark: 'fossa', tol: 3 }, text: 'Puncture the septum to reach the left atrium.', done: 'Across into the left atrium.' },
      { tool: 'clip', kind: 'place', route: 'clip', mark: 'aboveMv', tol: 3, text: 'Take the mitral clip. Bring it down to just above the mitral valve.', done: 'Clip above the valve.' },
      { tool: 'clip', kind: 'rotate', label: 'Line up arms', tol: 12, text: 'Open the arms and turn the clip (A/D or the turn buttons) until the arms cross the leak at right angles, then confirm.', done: 'Arms lined up across the leak.' },
      { tool: 'clip', kind: 'place', route: 'clip', mark: 'leaflets', tol: 3, text: 'Push the open clip through the valve, then pull back gently so the arms catch both flaps.', done: 'Both flaps between the arms.' },
      { tool: 'clip', kind: 'press', label: 'Close clip', needs: { route: 'clip', mark: 'leaflets', tol: 3.5 }, text: 'Close the clip and release it.', done: 'Flaps clipped together: the back-flow jet shrinks.' },
    ],
  },
  cardioversion: {
    id: 'cardioversion', name: 'Synchronised cardioversion', kind: 'external',
    summary: 'Check the left atrial appendage for clot first, treat it, then deliver a shock timed to the R wave.',
    steps: [
      { tool: 'ice', kind: 'target', target: 'laa', text: 'Take the ICE probe and look into the left atrial appendage for a clot before any shock.', done: 'Clot found in the appendage.' },
      { kind: 'choice', question: 'There is a clot in the appendage. What now?', text: 'Decide what to do about the clot.', done: 'Stroke risk dealt with.', options: [
        { id: 'thinner', label: 'Blood thinner first, shock 3 weeks later', ok: true, why: 'At least 3 weeks of blood thinner lets the clot dissolve and stops new ones forming, so the shock is safe.' },
        { id: 'watchman', label: 'Plug the appendage now (Watchman)', ok: false, why: 'A plug must never be pushed in over a clot: it could squeeze the clot out. The plug is a later option, once the appendage is clear, for people who cannot take blood thinners.' },
        { id: 'shock', label: 'Shock straight away', ok: false, why: 'A shock restores atrial squeezing and can push the clot out into the circulation: a stroke.', flag: 'strokeRisk' },
      ] },
      { tool: 'pads', kind: 'target', target: 'padRight', text: 'Take the pads. Put the first pad below the right collarbone.', done: 'First pad on.' },
      { tool: 'pads', kind: 'target', target: 'padApex', text: 'Put the second pad over the apex, on the left side of the chest.', done: 'Second pad on.' },
      { kind: 'choice', question: 'Synchronise the shock to the R wave?', text: 'Choose the shock mode.', done: 'Sync mode set.', options: [
        { id: 'sync', label: 'Sync ON', ok: true, why: 'Atrial fibrillation has R waves: timing the shock to them avoids the vulnerable T wave.' },
        { id: 'nosync', label: 'Sync OFF', ok: false, why: 'An unsynchronised shock can land on the T wave and start ventricular fibrillation.', flag: 'vfRisk' },
      ] },
      { tool: 'pads', kind: 'hold', seconds: 1.2, gauge: 'charge', label: 'Charge 150 J', text: 'Hold Charge until the defibrillator is ready.', done: 'Charged.' },
      { tool: 'pads', kind: 'press', label: 'Shock', text: 'Everyone stand clear, then shock.', done: 'Sinus rhythm is back: P waves before every QRS.' },
    ],
  },
  defib: {
    id: 'defib', name: 'Internal defibrillation', kind: 'open',
    summary: 'Open chest: paddles directly on the heart, low energy, unsynchronised shock.',
    steps: [
      { tool: 'paddles', kind: 'target', target: 'paddleRv', text: 'Take the internal paddles. Place one on the front of the right ventricle.', done: 'First paddle on the right ventricle.' },
      { tool: 'paddles', kind: 'target', target: 'paddleLv', text: 'Place the other behind the left ventricle.', done: 'Second paddle on the left ventricle.' },
      { kind: 'choice', question: 'Energy for internal paddles?', text: 'Choose the energy.', done: 'Energy set.', options: [
        { id: 'j20', label: '10-20 J', ok: true, why: 'Paddles on the heart itself need only 10-20 joules.' },
        { id: 'j200', label: '200 J', ok: false, why: 'Far too much directly on the heart: it burns the muscle.' },
        { id: 'j2', label: '2 J', ok: false, why: 'Too little to stop fibrillation.' },
      ] },
      { kind: 'choice', question: 'Synchronised or not?', text: 'Choose the shock mode.', done: 'Mode set.', options: [
        { id: 'nosync', label: 'Unsynchronised', ok: true, why: 'In VF there are no R waves, so the shock must not wait for one.' },
        { id: 'sync', label: 'Synchronised', ok: false, why: 'The machine would wait for an R wave that never comes: no shock is delivered.' },
      ] },
      { tool: 'paddles', kind: 'hold', seconds: 1, gauge: 'charge', label: 'Charge 20 J', text: 'Hold Charge.', done: 'Charged.' },
      { tool: 'paddles', kind: 'press', label: 'Shock', text: 'Shock.', done: 'The fibrillation stops and a normal beat restarts.' },
    ],
  },
  drain: {
    id: 'drain', name: 'Pericardial drain', kind: 'open',
    summary: 'A needle from below the breastbone into the fluid around the heart, then suction until the heart can fill again.',
    steps: [
      { tool: 'needle', kind: 'target', target: 'skin', text: 'Take the pericardial needle. Choose the entry point just below the breastbone.', done: 'Entry point chosen.' },
      { tool: 'needle', kind: 'place', route: 'drain', mark: 'fluid', tol: 3, text: 'Advance the needle slowly into the fluid layer. Stop before it touches the heart.', done: 'Needle tip in the fluid.' },
      { tool: 'suction', kind: 'hold', seconds: 4, gauge: 'suction', label: 'Aspirate', needs: { route: 'drain', mark: 'fluid', tol: 4 }, text: 'Take the suction and hold Aspirate to draw the fluid out. Watch the blood pressure rise.', done: 'Fluid drained: the chambers fill again.' },
      { tool: 'needle', kind: 'press', label: 'Leave drain in', text: 'Slide the soft drain over the needle and leave it in place.', done: 'Drain in place.' },
    ],
  },
  pacemaker: {
    id: 'pacemaker', name: 'Leadless pacemaker', kind: 'catheter',
    summary: 'Through the leg vein and the tricuspid valve, fix the capsule into the right-ventricular septum.',
    steps: [
      { tool: 'sheath', kind: 'target', target: 'accessVein', text: 'Take the sheath and place it in the leg vein.', done: 'Venous access gained.' },
      { tool: 'leadless', kind: 'place', route: 'pacer', mark: 'septum', tol: 3, text: 'Take the leadless pacemaker. Steer it through the tricuspid valve and press it gently onto the septum. Do not push through the wall.', done: 'Capsule against the septum.' },
      { tool: 'leadless', kind: 'press', label: 'Twist to fix', needs: { route: 'pacer', mark: 'septum', tol: 3.5 }, text: 'Twist to engage the fixation tines.', done: 'Tines engaged.' },
      { tool: 'leadless', kind: 'press', label: 'Tug test', text: 'Do a gentle tug test to check it holds.', done: 'Holds firm.' },
      { tool: 'leadless', kind: 'press', label: 'Release', text: 'Release the capsule and start pacing.', done: 'Pacing: every QRS follows a pacing spike, rate back to normal.' },
    ],
  },
};

/** Steps added when a tool causes a complication (the student must recover). */
export const RECOVERY: Record<string, Step[]> = {
  tamponade: [
    { tool: 'needle', kind: 'target', target: 'skin', text: 'Complication: blood is filling the sac around the heart (tamponade). Take the pericardial needle and choose the entry below the breastbone.', done: 'Entry point chosen.' },
    { tool: 'needle', kind: 'place', route: 'drain', mark: 'fluid', tol: 3, text: 'Advance the needle into the fluid. Stop before the heart.', done: 'Needle in the fluid.' },
    { tool: 'suction', kind: 'hold', seconds: 4, gauge: 'suction', label: 'Aspirate', needs: { route: 'drain', mark: 'fluid', tol: 4 }, text: 'Hold Aspirate until the pressure recovers.', done: 'Tamponade drained.' },
  ],
  block: [
    { tool: 'pacingWire', kind: 'target', target: 'rvPacing', text: 'Complication: complete heart block (the device is pressing on the conduction path). Take a temporary pacing wire and touch the right-ventricular septum.', done: 'Temporary pacing on.' },
  ],
  coronary: [
    { tool: 'tavr', kind: 'place', route: 'aortic', mark: 'implant', tol: 2.5, text: 'Complication: the valve sits too high and blocks a coronary opening (ST elevation, falling pressure). Recapture it and move it lower, onto the annulus.', done: 'Valve moved lower.' },
    { tool: 'tavr', kind: 'hold', seconds: 2, max: 6, gauge: 'pressure', label: 'Expand valve', needs: { route: 'aortic', mark: 'implant', tol: 3 }, text: 'Hold Expand again.', done: 'Valve re-expanded at the right depth: coronary flow restored.' },
  ],
  vf: [
    { tool: 'pads', kind: 'hold', seconds: 1.2, gauge: 'charge', label: 'Charge 200 J', text: 'Complication: the unsynchronised shock started ventricular fibrillation. Charge for an unsynchronised 200 J shock.', done: 'Charged.' },
    { tool: 'pads', kind: 'press', label: 'Shock (unsynchronised)', text: 'Stand clear and shock.', done: 'Defibrillated.' },
  ],
};
