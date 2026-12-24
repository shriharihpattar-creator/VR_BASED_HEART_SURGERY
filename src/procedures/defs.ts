// Instruments, catheter devices and the step-by-step treatments for the 8 conditions.
// Each step needs the right tool in hand and one action: touch a target, move the catheter, hold, press, choose or rotate.
import type { TreatmentId } from '../engine/conditions';
import { VEIN_NAMES, type Vein } from './geometry';

export type ToolId =
  | 'sheath' | 'guidewire' | 'ice' | 'stent' | 'tavr' | 'clip' | 'occluder' | 'watchman' | 'pfa' | 'transseptal' | 'leadless' | 'pacingWire'
  | 'pads' | 'paddles' | 'needle' | 'suction' | 'forceps' | 'scissors' | 'needleHolder' | 'retractor' | 'patch' | 'prosthesis' | 'ring' | 'probe';

/** Lower-case the first letter for use inside a sentence (keeps acronyms such as ICE and TAVR). */
export const lower = (t: string) => (/^[A-Z]{2}/.test(t) ? t : t[0].toLowerCase() + t.slice(1));

export interface Tool { name: string; kind: 'open' | 'catheter' | 'external'; what: string; how: string }

export const TOOLS: Record<ToolId, Tool> = {
  sheath: { name: 'Sheath', kind: 'catheter', what: 'A short plastic tube placed in the leg artery or vein.', how: 'It keeps the entry point open so wires and catheters can go in and out without bleeding.' },
  guidewire: { name: 'Guidewire', kind: 'catheter', what: 'A thin, flexible wire with a soft tip.', how: 'It is steered first; every device then slides over it like a train on a rail.' },
  ice: { name: 'ICE probe', kind: 'catheter', what: 'Intracardiac echo: a tiny ultrasound camera on a catheter.', how: 'Placed in the right atrium, it shows live slices of the heart and color jets from leaks.' },
  stent: { name: 'Balloon stent', kind: 'catheter', what: 'A metal mesh tube crimped on a balloon.', how: 'Inflating the balloon at the blockage pushes the plaque aside and leaves the mesh holding the artery open.' },
  tavr: { name: 'TAVR valve', kind: 'catheter', what: 'A new tissue valve sewn into a metal frame, crimped small.', how: 'Expanded inside the old valve, it pushes the calcified cusps aside and takes over.' },
  clip: { name: 'Mitral clip', kind: 'catheter', what: 'A small clip with two arms.', how: 'It grasps the two mitral flaps in the middle so they meet again and the leak shrinks.' },
  watchman: { name: 'Watchman plug', kind: 'catheter', what: 'A parachute-shaped plug: a self-expanding metal frame with small anchoring barbs, covered with fabric on the side facing the atrium.', how: 'Opened in the mouth of the left atrial appendage, it seals it so clots cannot form there and escape; tissue grows over it in the following weeks.' },
  pfa: { name: 'Pulsed field ablation catheter', kind: 'catheter', what: 'A catheter whose tip opens into five splines carrying electrodes, shaped as a basket or a flower.', how: 'Very short high-voltage pulses kill the heart-muscle cells they touch without heating them, leaving a ring of scar that blocks stray electrical signals.' },
  occluder: { name: 'Septal occluder', kind: 'catheter', what: 'Two wire-mesh discs joined by a short waist.', how: 'One disc opens on each side of the hole and they clamp the septum, sealing it.' },
  transseptal: { name: 'Transseptal needle', kind: 'catheter', what: 'A long curved needle inside a catheter.', how: 'It crosses the thin fossa ovalis from the right to the left atrium.' },
  leadless: { name: 'Leadless pacemaker', kind: 'catheter', what: 'A pacemaker the size of a large vitamin capsule.', how: 'Fixed into the right-ventricular wall with small tines, it senses and paces without wires.' },
  pacingWire: { name: 'Temporary pacing wire', kind: 'catheter', what: 'A thin wire that touches the right ventricle.', how: 'An external box sends pulses through it to keep the heart beating while a problem is fixed.' },
  pads: { name: 'Defibrillator pads', kind: 'external', what: 'Sticky electrode pads for the chest wall.', how: 'They deliver the shock through the chest; the machine can time it to the R wave (synchronised).' },
  paddles: { name: 'Internal paddles', kind: 'open', what: 'Spoon-shaped paddles for the open chest.', how: 'Placed directly on the heart, they need only 10-20 joules.' },
  needle: { name: 'Pericardial needle and drain', kind: 'open', what: 'A long needle with a soft drain that slides over it.', how: 'Entered below the breastbone and aimed at the fluid around the heart, then left as a drain.' },
  suction: { name: 'Suction', kind: 'open', what: 'A suction tube and syringe.', how: 'Draws out blood or fluid so the field stays clear or the sac empties.' },
  probe: { name: 'Probe', kind: 'open', what: 'A thin steel rod with a smooth ball tip.', how: 'Touch any part with it to name it and read what it does. It never counts as a wrong move.' },
  forceps: { name: 'Forceps', kind: 'open', what: 'Fine tweezers for tissue.', how: 'Lift and hold tissue or valve flaps.' },
  scissors: { name: 'Scissors', kind: 'open', what: 'Fine surgical scissors.', how: 'Cut along a planned line, for example to remove calcified valve cusps.' },
  needleHolder: { name: 'Needle holder', kind: 'open', what: 'A locking clamp that grips a curved needle.', how: 'Places stitches, for example to sew in a patch or a valve.' },
  retractor: { name: 'Retractor', kind: 'open', what: 'A blade that holds tissue apart.', how: 'Keeps the chest or a heart chamber open so the surgeon can see.' },
  patch: { name: 'Patch', kind: 'open', what: 'A small sheet of fabric (or the patient\u2019s own pericardium).', how: 'Sewn over a hole such as a VSD; the heart\u2019s lining grows over it.' },
  prosthesis: { name: 'Surgical valve', kind: 'open', what: 'A new tissue valve on a sewing ring.', how: 'Slid down the stitches placed around the old valve\u2019s ring, then tied in place.' },
  ring: { name: 'Annuloplasty ring', kind: 'open', what: 'A firm ring the size of a healthy mitral valve.', how: 'Sewn around the stretched valve ring to bring the flaps back together.' },
};

export const TRAY: ToolId[] = ['sheath', 'guidewire', 'ice', 'stent', 'tavr', 'clip', 'occluder', 'watchman', 'pfa', 'transseptal', 'leadless', 'pacingWire', 'pads', 'paddles', 'needle', 'suction',
  'forceps', 'scissors', 'needleHolder', 'retractor', 'patch', 'prosthesis', 'ring', 'probe'];

export interface Option { id: string; label: string; ok: boolean; why: string; flag?: string }

export type Step = { tool?: ToolId; text: string; done: string;
  /** Part of a surprise emergency (shown with an alarm); the last rescue step ends it. */
  urgent?: boolean; endsSurprise?: boolean } & (
  | { kind: 'target'; target: string }
  | { kind: 'reach'; route: string; mark: string }                         // push until the tip passes the mark
  | { kind: 'place'; route: string; mark: string; tol: number }            // stop with the tip within tol (mm) of the mark
  | { kind: 'hold'; seconds: number; max?: number; gauge: 'pressure' | 'charge' | 'suction'; label: string; needs?: { route: string; mark: string; tol: number }; at?: { route: string; mark: string } }
  | { kind: 'press'; label: string; needs?: { route: string; mark: string; tol: number } }
  | { kind: 'choice'; question: string; options: Option[] }
  | { kind: 'rotate'; label: string; tol: number }
  /** Click every marked point (in order for a cut line). A risky point fills the same slot but sets a flag whose
   *  consequence shows later (e.g. a stitch through the conduction bundle → heart block when the heart restarts). */
  | { kind: 'points'; pts: string[]; order?: boolean; act: 'cut' | 'stitch' | 'remove'; risky?: Record<string, { slot: string; flag: string; note: string }> }
);

/** The open-heart operations (heart stopped, on bypass). */
export const OPEN_SURGERY: ReadonlySet<string> = new Set(['vsdPatch', 'avr', 'mvRepair']);

export interface ProcedureDef { id: TreatmentId; name: string; kind: 'catheter' | 'open' | 'external'; summary: string; steps: Step[] }

/** The parts every open-heart operation shares: open the chest, go on bypass, stop the heart … close, restart, come off bypass. */
const OPEN_START = (cut: string, where: string): Step[] => [
  { tool: 'retractor', kind: 'target', target: 'sternum', text: 'The breastbone has been divided down the middle. Take the retractor and spread it to open the chest.', done: 'Chest open: the heart is in view inside its sac.' },
  { kind: 'press', label: 'Start bypass', text: 'Connect the heart-lung machine (one tube drains blue blood from the right atrium, one returns red blood to the aorta) and start bypass.', done: 'On bypass: the machine now pumps and oxygenates the blood.' },
  { kind: 'press', label: 'Clamp the aorta, give cardioplegia', text: 'Clamp the aorta above the heart and give cardioplegia, a cold potassium solution that stops the heart and protects the muscle.', done: 'The heart has stopped and is protected. The monitor shows the bypass pressure.' },
  { tool: 'scissors', kind: 'points', act: 'cut', order: true, pts: [1, 2, 3, 4].map((i) => cut + 'Cut' + i), text: `Take the scissors and cut along the dotted line on the ${where}, from the first mark to the last. Stay on the line.`, done: `The ${where} is open.` },
  { tool: 'retractor', kind: 'target', target: cut + 'Open', text: 'Take the retractor and hold the incision open.', done: 'Held open: you can see inside.' },
];
const OPEN_END = (cut: string, where: string): Step[] => [
  { tool: 'needleHolder', kind: 'points', act: 'stitch', pts: [1, 2, 3].map((i) => cut + 'Close' + i), text: `Take the needle holder and close the ${where} with a stitch at each mark.`, done: `The ${where} is closed.` },
  { kind: 'choice', question: 'Before taking the clamp off the aorta:', text: 'Decide what to do before the heart is allowed to beat again.', done: 'Ready to restart the heart.', options: [
    { id: 'deair', label: 'Let air out of the heart first (de-air)', ok: true, why: 'Air that got in while the heart was open must be let out, or a bubble can be pumped to the brain.' },
    { id: 'release', label: 'Take the clamp off straight away', ok: false, why: 'Air left in the heart can be pumped into the aorta and up to the brain: an air stroke.', flag: 'airRisk' },
  ] },
  { kind: 'press', label: 'Release the clamp', text: 'Take the clamp off the aorta. Warm blood reaches the heart muscle again and washes the cardioplegia out.', done: 'Clamp off: the heart is beating again.' },
  { kind: 'press', label: 'Come off bypass', text: 'Slowly turn the heart-lung machine down and watch the heart take over.', done: 'Off bypass: the heart is pumping on its own.' },
];

export const PROCEDURES = {
  stent: {
    id: 'stent', name: 'Coronary stent', kind: 'catheter',
    summary: 'Through the leg artery, over the arch to the left coronary artery, wire past the plaque, then inflate a stent on it.',
    steps: [
      { tool: 'sheath', kind: 'target', target: 'accessArtery', text: 'Take the sheath and place it in the leg artery (marked where the catheter enters).', done: 'Arterial access gained.' },
      { tool: 'guidewire', kind: 'reach', route: 'coronary', mark: 'beyond', text: 'Take the guidewire. Push it up the aorta, into the left coronary artery and past the yellow plaque.', done: 'The wire has crossed the blockage.' },
      { tool: 'stent', kind: 'place', route: 'coronary', mark: 'plaque', tol: 3, text: 'Take the balloon stent. Slide it over the wire and stop with the balloon centered on the plaque.', done: 'Stent centered on the plaque.' },
      { tool: 'stent', kind: 'hold', seconds: 1.6, max: 3.6, gauge: 'pressure', label: 'Inflate', needs: { route: 'coronary', mark: 'plaque', tol: 3 }, text: 'Hold Inflate until the balloon reaches about 12 atmospheres, then let go. Do not over-inflate.', done: 'Stent expanded: blood flows past the plaque again.' },
      { tool: 'stent', kind: 'press', label: 'Withdraw balloon', text: 'Deflate and withdraw the balloon, leaving the stent in place.', done: 'Balloon removed. Watch the front wall regain its color and the ST segment fall.' },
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
    summary: 'Through the leg artery, cross the narrow valve, center the new valve in the annulus and expand it.',
    steps: [
      { tool: 'sheath', kind: 'target', target: 'accessArtery', text: 'Take the sheath and place it in the leg artery.', done: 'Arterial access gained.' },
      { tool: 'guidewire', kind: 'reach', route: 'aortic', mark: 'lv', text: 'Take the guidewire. Push it over the arch and through the narrow aortic valve into the left ventricle.', done: 'Wire across the valve.' },
      { tool: 'tavr', kind: 'hold', seconds: 2, max: 6, gauge: 'pressure', label: 'Expand valve', at: { route: 'aortic', mark: 'implant' }, text: 'Take the TAVR valve, bring it into the old valve and center it on the depth marker (offset near 0 mm): too high can block a coronary opening, too low can press on the conduction path. Then hold Expand.', done: 'New valve expanded: full opening, the jet is gone.' },
      { tool: 'tavr', kind: 'press', label: 'Remove delivery catheter', text: 'Remove the delivery catheter.', done: 'Valve in place.' },
    ],
  },
  clip: {
    id: 'clip', name: 'Mitral clip', kind: 'catheter',
    summary: 'Through the leg vein, across the atrial septum, line the clip up with the leak and grasp both flaps.',
    steps: [
      { tool: 'sheath', kind: 'target', target: 'accessVein', text: 'Take the sheath and place it in the leg vein.', done: 'Venous access gained.' },
      { tool: 'ice', kind: 'target', target: 'iceRa', text: 'Take the ICE probe and place it in the right atrium.', done: 'Live ICE view on: you can see the leak as a color jet.' },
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
} as Record<TreatmentId, ProcedureDef>;

PROCEDURES.pacemaker2 = {
  id: 'pacemaker2', name: 'Two-chamber leadless pacemaker', kind: 'catheter',
  summary: 'Through the leg vein: one capsule fixed into the right-ventricular septum, a second into the right atrial appendage, then pair them so the ventricles follow the atria.',
  steps: [
    { tool: 'sheath', kind: 'target', target: 'accessVein', text: 'Take the sheath and place it in the leg vein.', done: 'Venous access gained.' },
    { tool: 'leadless', kind: 'place', route: 'pacer', mark: 'septum', tol: 3, text: 'Take the leadless pacemaker. Steer the first capsule through the tricuspid valve and press it gently onto the septum. Do not push through the wall.', done: 'Capsule on the septum.' },
    { tool: 'leadless', kind: 'press', label: 'Twist to fix', needs: { route: 'pacer', mark: 'septum', tol: 3.5 }, text: 'Twist to engage the fixation tines.', done: 'Tines engaged.' },
    { tool: 'leadless', kind: 'press', label: 'Tug test', text: 'Do a gentle tug test to check it holds.', done: 'Holds firm.' },
    { tool: 'leadless', kind: 'press', label: 'Release (ventricle)', text: 'Release the ventricular capsule.', done: 'Ventricular capsule in place.' },
    { tool: 'leadless', kind: 'place', route: 'pacerRa', mark: 'appendage', tol: 3, text: 'Load the second capsule. Steer it up into the right atrial appendage, at the front of the right atrium, and press it gently onto the wall: the atrial wall is thin.', done: 'Capsule in the appendage.' },
    { tool: 'leadless', kind: 'press', label: 'Twist to fix', needs: { route: 'pacerRa', mark: 'appendage', tol: 3.5 }, text: 'Twist to fix it in the appendage.', done: 'Fixed in the atrium.' },
    { tool: 'leadless', kind: 'press', label: 'Tug test', text: 'Gentle tug test.', done: 'Holds firm.' },
    { tool: 'leadless', kind: 'press', label: 'Release (atrium)', text: 'Release the atrial capsule.', done: 'Atrial capsule in place.' },
    { kind: 'press', label: 'Pair the pacemakers', text: 'Pair the two capsules so they signal to each other: the ventricle will now follow each atrial beat after a short delay.', done: 'Two-chamber pacing: each atrial beat is followed by a ventricular beat, in order.' },
  ],
};

Object.assign(PROCEDURES, {
  vsdPatch: {
    id: 'vsdPatch', name: 'Patch closure of the VSD', kind: 'open',
    summary: 'Open heart, on bypass: through the right atrium and tricuspid valve, sew a fabric patch over the hole.',
    steps: [
      ...OPEN_START('ra', 'right atrium'),
      { tool: 'patch', kind: 'target', target: 'vsdHole', text: 'Look through the tricuspid valve to the hole in the septum. Take the patch and lay it over the hole on the right-ventricle side.', done: 'Patch in position.' },
      { tool: 'needleHolder', kind: 'points', act: 'stitch', pts: [1, 2, 3, 4, 5, 6].map((i) => 'ps' + i),
        risky: { ps5rim: { slot: 'ps5', flag: 'blockRisk', note: 'A stitch went through the edge of the hole where the conduction bundle runs.' }, ps6rim: { slot: 'ps6', flag: 'blockRisk', note: 'A stitch went through the edge of the hole where the conduction bundle runs.' } },
        text: 'Take the needle holder and sew the patch with a stitch at each mark. The lower edge of the hole carries the heart\u2019s conduction bundle: there, stitch on the right-ventricle side, a little away from the edge.', done: 'Patch sewn in: the leak is closed.' },
      ...OPEN_END('ra', 'right atrium'),
    ],
  },
  avr: {
    id: 'avr', name: 'Aortic valve replacement', kind: 'open',
    summary: 'Open heart, on bypass: open the aorta, cut out the calcified cusps, sew in a new valve.',
    steps: [
      ...OPEN_START('ao', 'aorta'),
      { tool: 'scissors', kind: 'points', act: 'remove', pts: ['cusp1', 'cusp2', 'cusp3'], text: 'Cut out each of the three thick, calcified cusps.', done: 'The old cusps are out.' },
      { tool: 'suction', kind: 'hold', seconds: 1.5, gauge: 'suction', label: 'Clear the debris', text: 'Take the suction and hold Clear the debris until every loose piece of calcium is gone, so none can be carried to the brain.', done: 'Field clear.' },
      { tool: 'needleHolder', kind: 'points', act: 'stitch', pts: [1, 2, 3, 4, 5, 6].map((i) => 'an' + i),
        risky: { an4rim: { slot: 'an4', flag: 'blockRisk', note: 'A deep stitch below the right and non-coronary cusps caught the conduction bundle.' } },
        text: 'Place a stitch at each mark around the valve ring. Below the right and non-coronary cusps the conduction bundle lies close: take a small bite there, at the ring itself.', done: 'Stitches around the ring.' },
      { tool: 'prosthesis', kind: 'press', label: 'Seat the valve', text: 'Take the new valve, pass the stitches through its sewing ring and slide it down into place.', done: 'The new valve sits in the ring.' },
      { tool: 'needleHolder', kind: 'press', label: 'Tie the stitches', text: 'Tie every stitch so the valve is held all the way round.', done: 'Valve tied in: it opens wide.' },
      ...OPEN_END('ao', 'aorta'),
    ],
  },
  mvRepair: {
    id: 'mvRepair', name: 'Mitral valve repair', kind: 'open',
    summary: 'Open heart, on bypass: open the left atrium, stitch the floppy flaps together and sew in a support ring.',
    steps: [
      ...OPEN_START('la', 'left atrium'),
      { tool: 'forceps', kind: 'target', target: 'mvLeaflet', text: 'Take the forceps and lift the back flap of the mitral valve to find the floppy part.', done: 'The middle of the back flap is floppy and does not meet the front flap.' },
      { tool: 'needleHolder', kind: 'points', act: 'stitch', pts: ['mvEdge1', 'mvEdge2'], text: 'Stitch the middle of the two flaps together at the two marks (edge-to-edge repair).', done: 'The flaps are joined in the middle.' },
      { tool: 'needleHolder', kind: 'points', act: 'stitch', pts: [1, 2, 3, 4].map((i) => 'ring' + i), text: 'Place a stitch at each mark around the valve ring for the support ring.', done: 'Stitches around the ring.' },
      { tool: 'ring', kind: 'press', label: 'Seat the ring', text: 'Take the annuloplasty ring, pass the stitches through it, lower it onto the valve ring and tie.', done: 'Ring in place: the valve ring is back to a normal size.' },
      { kind: 'press', label: 'Test with saline', text: 'Fill the left ventricle with saline and watch the valve close.', done: 'The flaps meet: no leak.' },
      ...OPEN_END('la', 'left atrium'),
    ],
  },
} satisfies Partial<Record<TreatmentId, ProcedureDef>>);

/** Before any device goes into the left atrium: look for a clot in the appendage (in atrial fibrillation there is one). */
const CLOT_CHECK = (what: string, route: string): Step[] => [
  { tool: 'sheath', kind: 'target', target: 'accessVein', text: 'Take the sheath and place it in the leg vein.', done: 'Venous access gained.' },
  { tool: 'ice', kind: 'target', target: 'laa', text: 'Take the ICE probe and look into the left atrial appendage for a clot.', done: 'Appendage checked.' },
  { kind: 'choice', question: 'A clot sits in the appendage. What now?', text: 'Decide what to do about the clot.', done: 'The appendage is clear of clot.', options: [
    { id: 'thinner', label: `Blood thinner first, ${what} once the clot has gone`, ok: true, why: 'A few weeks of blood thinner dissolves the clot and stops new ones forming; a repeat scan confirms the appendage is clear.' },
    { id: 'goAhead', label: `Go ahead with the ${what} now`, ok: false, why: 'Catheters and devices in the left atrium can knock a clot loose, and it would travel to the brain.', flag: 'clotRisk' },
  ] },
  { tool: 'transseptal', kind: 'place', route, mark: 'fossa', tol: 3, text: 'Take the transseptal needle. Bring its tip to the fossa ovalis, the thin part of the wall between the atria.', done: 'Needle on the fossa ovalis.' },
  { tool: 'transseptal', kind: 'press', label: 'Puncture septum', needs: { route, mark: 'fossa', tol: 3 }, text: 'Puncture the septum to reach the left atrium.', done: 'Across into the left atrium.' },
];

const PLUG_SIZES = (first: boolean): Option[] => [
  { id: 'p20', label: '20 mm', ok: false, why: 'Smaller than the 21 mm opening: it cannot grip the wall, so it leaves a gap and can pull out.', flag: first ? 'smallPlug' : undefined },
  { id: 'p24', label: '24 mm', ok: true, why: 'About 14 % wider than the opening: squeezed enough to grip and seal (aim for 10\u201330 %).' },
  { id: 'p35', label: '35 mm', ok: false, why: 'Two thirds wider than the opening: squashed too much to open into its shape, so it would not seal.' },
];

/** One pulmonary vein: catheter on the opening, a pulse, a turn so the splines cover the gaps, a second pulse. */
const VEIN = (v: Vein, first: boolean): Step[] => {
  const route = 'pv' + v, name = VEIN_NAMES[v];
  return [
    { tool: 'pfa', kind: 'place', route, mark: 'ostium', tol: 3, text: first ? `Take the ablation catheter, open it as a flower and press it gently onto the opening of the ${name} pulmonary vein.` : `Pull back into the atrium and steer to the opening of the ${name} pulmonary vein.`, done: `Catheter on the ${name} vein.` },
    { tool: 'pfa', kind: 'press', label: 'Fire', needs: { route, mark: 'ostium', tol: 4 }, text: 'Fire a pulse. Keep the catheter centered on the opening.', done: 'First pulse: scar where the five splines touched.' },
    { tool: 'pfa', kind: 'rotate', label: 'Confirm turn', tol: 8, text: 'Turn the catheter about 36\u00b0 (A/D or the turn buttons) so the splines sit over the gaps between the first scars, then confirm.', done: 'Splines over the gaps.' },
    { tool: 'pfa', kind: 'press', label: 'Fire again', needs: { route, mark: 'ostium', tol: 4 }, text: 'Fire again to close the ring.', done: `Ring of scar around the ${name} vein.` },
  ];
};

Object.assign(PROCEDURES, {
  watchman: {
    id: 'watchman', name: 'Watchman appendage plug', kind: 'catheter',
    summary: 'Through the leg vein and across the septum, size the appendage on ICE, open the plug in its mouth, tug-test it and release it.',
    steps: [
      ...CLOT_CHECK('plug', 'laa'),
      { kind: 'choice', question: 'ICE measures the opening of the appendage at 21 mm. Which plug?', text: 'Choose the plug size: it must be 10\u201330 % wider than the opening so it grips the wall.', done: 'Plug chosen.', options: PLUG_SIZES(true) },
      { tool: 'watchman', kind: 'place', route: 'laa', mark: 'ostium', tol: 3, text: 'Take the Watchman plug. Bring it to the opening of the appendage.', done: 'Plug at the opening.' },
      { tool: 'watchman', kind: 'press', label: 'Deploy plug', needs: { route: 'laa', mark: 'ostium', tol: 3.5 }, text: 'Pull the sheath back so the plug opens in the mouth of the appendage.', done: 'Plug open in the appendage.' },
      { tool: 'watchman', kind: 'press', label: 'Tug test', text: 'Tug gently on the delivery cable to check the plug is anchored.', done: 'The plug holds: its barbs are anchored.' },
      { tool: 'ice', kind: 'press', label: 'Check the seal', text: 'Take the ICE probe and look for any gap around the plug.', done: 'Sealed: no blood flows past the plug.' },
      { tool: 'watchman', kind: 'press', label: 'Release plug', text: 'Take the plug cable again and unscrew it to release the plug.', done: 'Plug released: the appendage is sealed.' },
    ],
  },
  pfa: {
    id: 'pfa', name: 'Pulsed field ablation', kind: 'catheter',
    summary: 'Across the septum, put the five-spline catheter on the opening of each pulmonary vein and fire short pulses, turning it between pulses, until each vein has a complete ring of scar.',
    steps: [
      ...CLOT_CHECK('ablation', 'pvLS'),
      ...VEIN('LS', true), ...VEIN('LI', false), ...VEIN('RI', false), ...VEIN('RS', false),
      { tool: 'pfa', kind: 'press', label: 'Check the rhythm', text: 'Pull the catheter back into the atrium and check the rhythm on the monitor.', done: 'All four veins isolated: the rhythm is regular again.' },
    ],
  },
} satisfies Partial<Record<TreatmentId, ProcedureDef>>);

/** Steps added when a tool causes a complication (the student must recover). */
export const RECOVERY: Record<string, Step[]> = {
  plugOut: [
    { tool: 'watchman', kind: 'press', label: 'Recapture the plug', text: 'Complication: the plug is too small for the opening and came loose on the tug test. Pull it back into the sheath before it can float away.', done: 'Plug recaptured in the sheath.' },
    { kind: 'choice', question: 'The opening measures 21 mm. Which plug now?', text: 'Choose a plug 10\u201330 % wider than the opening.', done: 'Bigger plug chosen.', options: PLUG_SIZES(false) },
    { tool: 'watchman', kind: 'press', label: 'Deploy plug', needs: { route: 'laa', mark: 'ostium', tol: 3.5 }, text: 'Open the new plug in the mouth of the appendage.', done: 'New plug open.' },
    { tool: 'watchman', kind: 'press', label: 'Tug test', text: 'Tug test again.', done: 'The plug holds.' },
  ],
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
  bleeding: [
    { tool: 'suction', kind: 'hold', seconds: 1.5, gauge: 'suction', label: 'Clear the blood', text: 'Complication: the cut went off the line and the field is filling with blood. Take the suction and hold Clear the blood until you can see again.', done: 'Field clear: carry on along the line.' },
  ],
  vfOpen: [
    { tool: 'paddles', kind: 'target', target: 'paddleRv', text: 'The heart restarted in ventricular fibrillation, which is common after the clamp comes off. Take the internal paddles and place one on the right ventricle.', done: 'First paddle on.' },
    { tool: 'paddles', kind: 'target', target: 'paddleLv', text: 'Place the other paddle behind the left ventricle.', done: 'Second paddle on.' },
    { tool: 'paddles', kind: 'hold', seconds: 1, gauge: 'charge', label: 'Charge 20 J', text: 'Hold Charge (10\u201320 J is enough directly on the heart).', done: 'Charged.' },
    { tool: 'paddles', kind: 'press', label: 'Shock (unsynchronised)', text: 'Shock.', done: 'The heart is beating in a normal rhythm.' },
  ],
  vf: [
    { tool: 'pads', kind: 'hold', seconds: 1.2, gauge: 'charge', label: 'Charge 200 J', text: 'Complication: the unsynchronised shock started ventricular fibrillation. Charge for an unsynchronised 200 J shock.', done: 'Charged.' },
    { tool: 'pads', kind: 'press', label: 'Shock (unsynchronised)', text: 'Stand clear and shock.', done: 'Defibrillated.' },
  ],
};
