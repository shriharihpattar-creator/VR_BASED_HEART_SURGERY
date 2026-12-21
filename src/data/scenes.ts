// Guided scenes: short step-by-step tours. Each step sets the views, turns the heart towards a part
// (or picks an echo slice) and shows a one-line caption in the information card.
import type { ViewKey } from '../app/store';
import type { SliceId } from '../heart/HeartSim';

export interface SceneStep {
  t: string;
  b: string;
  /** Views switched on for this step (every other view is off, except blood flow which stays on). */
  view?: Partial<Record<ViewKey, boolean>>;
  /** An echo slice for this step (turns the heart itself). */
  slice?: Exclude<SliceId, 'free'>;
  /** What to turn towards: a heart label (e.g. "Mitral valve"), a coronary vessel, "SA node", "AV node", "front", "back", "top", "apex". */
  face?: string;
  /** Zoom relative to the home size. */
  zoom?: number;
  /** Whole-body steps happen in the body view. */
  space?: 'body' | 'heart';
}

export interface Scene { id: string; title: string; steps: SceneStep[] }

export const SCENES: Scene[] = [
  {
    id: 'structure', title: 'Structure', steps: [
      { t: 'Four chambers', b: 'Two atria on top collect blood; two ventricles below pump it out. The septum keeps the right side (low-oxygen blood) apart from the left (oxygen-rich).', slice: 'a4c', view: { slice: true } },
      { t: 'Right side', b: 'Blood from the body arrives through the venae cavae into the right atrium, passes the tricuspid valve into the right ventricle and leaves through the pulmonary valve to the lungs.', view: { xray: true }, face: 'Right ventricle' },
      { t: 'Left side', b: 'Blood from the lungs arrives through the pulmonary veins into the left atrium, passes the mitral valve into the left ventricle and leaves through the aortic valve to the body.', view: { xray: true }, face: 'Left ventricle' },
      { t: 'Outflow tracts', b: 'Each ventricle narrows into an outflow tract under its exit valve. The right one, in front, leads to the pulmonary artery and crosses over the left one, which leads to the aorta.', slice: 'plax', view: { slice: true } },
      { t: 'Muscle wall', b: 'The left ventricle wall is about three times thicker than the right: it pumps against the high pressure of the whole body, the right only against the lungs.', slice: 'saxMid', view: { slice: true } },
    ],
  },
  {
    id: 'valves', title: 'Valves', steps: [
      { t: 'Four valves', b: 'All four valves sit close together in a firm fibrous plate at the base of the heart. They only let blood go one way.', slice: 'saxAv', view: { slice: true } },
      { t: 'Mitral valve', b: 'Two flaps between the left atrium and left ventricle. Cords (chordae) tie them to papillary muscles so they cannot flip back into the atrium.', slice: 'plax', view: { slice: true, labels: true } },
      { t: 'Tricuspid valve', b: 'Three flaps between the right atrium and right ventricle, held by cords in the same way.', slice: 'a4c', view: { slice: true, labels: true } },
      { t: 'Aortic valve', b: 'Three half-moon cusps between the left ventricle and the aorta. The coronary arteries start just above it.', view: { xray: true, labels: true }, face: 'Aortic valve', zoom: 1.4 },
      { t: 'Pulmonary valve', b: 'Three cusps between the right ventricle and the pulmonary artery, the highest and most forward of the four.', view: { xray: true, labels: true }, face: 'Pulmonary valve', zoom: 1.4 },
    ],
  },
  {
    id: 'electrical', title: 'Electrical system', steps: [
      { t: 'SA node', b: 'Each beat starts in the sinoatrial node, a small patch of special cells at the top of the right atrium: the natural pacemaker.', view: { elec: true }, face: 'SA node', zoom: 1.3 },
      { t: 'Atria', b: 'The signal spreads across both atria in about a tenth of a second and they squeeze, topping up the ventricles.', view: { elec: true }, face: 'front' },
      { t: 'AV node and His bundle', b: 'The atrioventricular node delays the signal for a moment so the ventricles can fill, then passes it down the His bundle in the septum: the only electrical path between atria and ventricles.', view: { elec: true, xray: true }, face: 'AV node', zoom: 1.3 },
      { t: 'Purkinje fibres', b: 'Right and left bundle branches run down the septum to the tip and spread through the ventricle walls, so the ventricles squeeze from the tip upwards and push blood out.', view: { elec: true, xray: true }, face: 'apex' },
    ],
  },
  {
    id: 'coronaryArteries', title: 'Coronary arteries', steps: [
      { t: 'Coronary arteries', b: 'The heart muscle has its own blood supply. Two coronary arteries start from the aorta just above the aortic valve.', face: 'front' },
      { t: 'Left anterior descending', b: 'The busiest branch runs down the front of the heart over the septum and feeds the front of the left ventricle and most of the septum. A blockage here causes the most serious heart attacks.', face: 'Anterior interventricular artery', zoom: 1.2 },
      { t: 'Circumflex', b: 'The other branch of the left coronary artery curves round the left side in the groove between the atrium and the ventricle.', face: 'Circumflex artery of heart' },
      { t: 'Right coronary artery', b: 'It runs round the right side and usually feeds the back of the heart, the SA node and the AV node.', face: 'Right coronary artery' },
    ],
  },
  {
    id: 'coronaryVeins', title: 'Coronary veins', steps: [
      { t: 'Great cardiac vein', b: 'Used blood from the heart muscle drains through veins running beside the arteries. The great cardiac vein follows the front artery up and round the left side.', face: 'Great cardiac vein' },
      { t: 'Middle cardiac vein', b: 'It runs up the back of the heart over the septum.', face: 'Middle cardiac vein' },
      { t: 'Coronary sinus', b: 'The veins join into the coronary sinus at the back, which empties into the right atrium.', face: 'Coronary sinus', zoom: 1.2 },
    ],
  },
  {
    id: 'vessels', title: 'Great vessels', steps: [
      { t: 'Aorta', b: 'The largest artery leaves the left ventricle, arches over the top and carries oxygen-rich blood to the whole body.', view: { labels: true }, face: 'Aorta' },
      { t: 'Pulmonary artery', b: 'It leaves the right ventricle in front of the aorta and splits in two to carry low-oxygen blood to the lungs.', view: { labels: true }, face: 'Pulmonary artery' },
      { t: 'Venae cavae', b: 'The superior and inferior venae cavae bring low-oxygen blood from the upper and lower body into the right atrium.', view: { labels: true }, face: 'Superior vena cava' },
      { t: 'Pulmonary veins', b: 'Four pulmonary veins bring oxygen-rich blood back from the lungs into the left atrium at the back of the heart.', view: { labels: true }, face: 'back' },
    ],
  },
  {
    id: 'circulation', title: 'Whole-body circulation', steps: [
      { t: 'Two circuits', b: 'The heart is two pumps side by side. The right pumps blood through the lungs, the left pumps it round the body. Red: oxygen-rich; blue: low-oxygen.', space: 'body' },
      { t: 'Arteries carry it out', b: 'With each beat the left ventricle pushes blood into the aorta; you can see the pulse wave run out along the arteries.', space: 'body' },
      { t: 'Veins bring it back', b: 'In the tissues, blood gives up oxygen and turns blue. Veins bring it back to the right atrium, and the lungs refill it with oxygen.', space: 'body' },
    ],
  },
];
