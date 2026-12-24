// Curated "how it works" and "when it goes wrong" notes for the parts students click most.
// The "what it is" text comes from the Z-Anatomy descriptions (Wikipedia, CC BY-SA 4.0) when available.

export interface PartNotes { what?: string; how: string; wrong?: string }

const N: Record<string, PartNotes> = {
  heart: {
    what: 'A fist-sized muscular pump in the middle of the chest, tilted so its tip points down and to the left.',
    how: 'Two pumps side by side. The right side sends low-oxygen blood to the lungs; the left side sends oxygen-rich blood to the whole body. About 70 beats a minute, around 5 liters of blood a minute at rest.',
    wrong: 'Blocked coronary arteries (heart attack), leaky or narrow valves, holes between chambers and rhythm problems such as atrial fibrillation.',
  },
  'right atrium': {
    how: 'Collects low-oxygen blood from the body through the superior and inferior vena cava and from the heart itself through the coronary sinus. The SA node in its wall starts every heartbeat. It squeezes the last of its blood through the tricuspid valve.',
    wrong: 'It stretches when the tricuspid valve leaks or the lungs are under high pressure. Atrial flutter often starts here.',
  },
  'left atrium': {
    how: 'Receives oxygen-rich blood from the lungs through four pulmonary veins and passes it through the mitral valve into the left ventricle. Its small pouch (the left atrial appendage) is where clots can form.',
    wrong: 'In atrial fibrillation it quivers instead of squeezing; blood pools in the appendage and can clot, which is why AF causes strokes.',
  },
  'right ventricle': {
    how: 'A thin-walled, crescent-shaped pump wrapped around the left ventricle. It pushes blood through the pulmonary valve to the lungs at low pressure (about 25 mmHg).',
    wrong: 'Fails when lung pressure is high (pulmonary hypertension) or after a large pulmonary embolism.',
  },
  'left ventricle': {
    how: 'The strongest chamber, with a wall about 1 cm thick. It squeezes oxygen-rich blood through the aortic valve into the aorta at about 120 mmHg. Papillary muscles and chordae hold the mitral valve shut while it contracts.',
    wrong: 'A heart attack scars part of its wall; high blood pressure or a narrow aortic valve makes the wall thicken; a weak ventricle causes heart failure.',
  },
  septum: {
    what: 'The wall between the left and right sides of the heart.',
    how: 'Keeps oxygen-rich and low-oxygen blood apart. The electrical bundle of His and its branches run down it to the apex.',
    wrong: 'A hole in it (ventricular septal defect) lets blood leak from left to right, overloading the lungs.',
  },
  aorta: {
    how: 'The main artery of the body. It rises from the left ventricle, arches over the heart and runs down in front of the spine. Its elastic wall stretches with each beat and recoils to keep blood moving between beats.',
    wrong: 'An aneurysm (a weak, bulging wall) or a dissection (a tear inside the wall) are emergencies.',
  },
  'pulmonary trunk': {
    how: 'Carries low-oxygen blood from the right ventricle and splits into the left and right pulmonary arteries, one for each lung. It is an artery that carries blue blood.',
    wrong: 'A clot from the legs can lodge here or in its branches (pulmonary embolism).',
  },
  'superior vena cava': { how: 'Returns blood from the head, neck and arms to the right atrium. No valve sits at its opening.', wrong: 'Can be squeezed by a tumour in the chest, making the face and arms swell.' },
  'inferior vena cava': { how: 'The largest vein. It returns blood from the legs, abdomen and pelvis to the right atrium, running up beside the spine and through the diaphragm.', wrong: 'Can be compressed in late pregnancy when lying flat; clots can extend into it from the leg veins.' },
  'pulmonary veins': { how: 'Four veins that bring oxygen-rich blood from the lungs into the left atrium. They are veins that carry red blood.', wrong: 'Atrial fibrillation often starts from muscle around their openings; ablation isolates them.' },
  'tricuspid valve': { how: 'Three flaps between the right atrium and right ventricle. Opens to let blood in, snaps shut when the ventricle squeezes; chordae stop the flaps flipping back.', wrong: 'Leaks when the right ventricle enlarges; can be infected in people who inject drugs.' },
  'mitral valve': { how: 'Two flaps between the left atrium and left ventricle. It closes at the start of each squeeze (the first heart sound, “lub”).', wrong: 'Mitral regurgitation (a leak) and mitral stenosis (narrowing, often after rheumatic fever). Can be repaired with a clip passed through a vein.' },
  'aortic valve': { how: 'Three half-moon cusps at the exit of the left ventricle. They open as blood is ejected and close when it stops (the second heart sound, “dub”). The coronary arteries start just above them.', wrong: 'Aortic stenosis: the cusps calcify and stiffen, the ventricle strains, and the patient gets chest pain, breathlessness or fainting. Treated by surgical replacement or TAVR.' },
  'pulmonary valve': { how: 'Three cusps at the exit of the right ventricle that stop blood falling back from the lungs.', wrong: 'Narrowing is usually present from birth (for example in tetralogy of Fallot).' },
  'anterior interventricular artery': { what: 'Also called the left anterior descending artery (LAD).', how: 'Runs down the front groove between the ventricles and feeds the front of the left ventricle and most of the septum. It is the artery most often blocked in a heart attack.', wrong: 'A blockage here is sometimes called the “widow-maker” because it starves so much muscle. Treated with a balloon and stent or a bypass graft.' },
  'circumflex artery of heart': { how: 'Curves around the left side of the heart in the groove between atrium and ventricle and feeds the side and back of the left ventricle.', wrong: 'Blockage causes a lateral heart attack that can be hard to see on an ECG.' },
  'right coronary artery': { how: 'Runs in the right groove between atrium and ventricle. Feeds the right ventricle and, in most people, the SA and AV nodes and the bottom of the heart.', wrong: 'Blockage can cause an inferior heart attack and slow heart rhythms because it supplies the nodes.' },
  'left coronary artery': { how: 'A short trunk (the left main) starting above the aortic valve. It splits into the anterior interventricular (LAD) and circumflex arteries.', wrong: 'Narrowing of the left main is high risk because it supplies most of the left ventricle; usually treated with bypass surgery.' },
  'great cardiac vein': { how: 'Collects used blood from the front of the heart, runs alongside the LAD and drains into the coronary sinus.', wrong: 'Used as a route for pacemaker leads that pace the left ventricle.' },
  'middle cardiac vein': { how: 'Runs up the back groove between the ventricles and drains into the coronary sinus.' },
  'coronary sinus': { how: 'A wide vein on the back of the heart that collects most of the heart’s own used blood and empties it into the right atrium.', wrong: 'Doctors pass leads through it for cardiac resynchronisation therapy.' },
  'papillary muscle': { how: 'Finger-like muscles inside the ventricles. They tighten the chordae tendineae so the valve flaps stay shut while the ventricle squeezes.', wrong: 'Can rupture after a heart attack, causing a sudden severe valve leak.' },
  lung: { how: 'Air reaches tiny sacs (alveoli) through branching bronchi. Blood from the pulmonary arteries passes thin capillary walls, drops carbon dioxide and picks up oxygen, then returns to the heart in the pulmonary veins.', wrong: 'Pneumonia, asthma, COPD, lung cancer and clots in the pulmonary arteries.' },
  liver: { how: 'Gets blood from two sources (hepatic artery and portal vein). It cleans the blood, stores energy, makes bile and many blood proteins, then drains into the inferior vena cava.', wrong: 'Hepatitis, fatty liver and cirrhosis. A congested liver is a sign of right-sided heart failure.' },
  kidney: { how: 'Each kidney filters about 90 liters of blood a day through a million nephrons and keeps salt, water and acid in balance. Gets a fifth of everything the heart pumps.', wrong: 'Damaged by high blood pressure and diabetes; a failing heart reduces their blood supply.' },
  stomach: { how: 'A muscular bag that stores food, mixes it with acid and enzymes, and releases it slowly into the duodenum.' },
  brain: { how: 'Uses about a fifth of the body’s oxygen. It is fed by the carotid and vertebral arteries, which join in a ring (the circle of Willis) at its base.', wrong: 'A clot from the heart (for example in atrial fibrillation) can block a brain artery and cause a stroke.' },
  diaphragm: { how: 'The main breathing muscle. When it contracts it flattens and pulls air into the lungs. The heart sits on top of it.' },
  spleen: { how: 'Filters old red blood cells and helps fight infection.' },
  'common carotid artery': { how: 'Carries blood up the neck to the head and splits into internal (brain) and external (face and scalp) branches. You can feel its pulse beside the windpipe.', wrong: 'Plaque at the split can break off and cause a stroke.' },
  'internal jugular vein': { how: 'Drains the brain and face and joins the subclavian vein to form the brachiocephalic vein.', wrong: 'Doctors use it for central lines; its pulse helps judge pressure in the right heart.' },
  'femoral artery': { how: 'The main artery of the thigh. It is the usual entry point for catheters going to the heart (or the radial artery at the wrist).', wrong: 'Narrowing causes leg pain on walking (peripheral artery disease).' },
  'radial artery': { how: 'Runs along the thumb side of the forearm; this is where you feel the pulse at the wrist. Cardiologists often enter here for angiography.' },
  'great saphenous vein': { how: 'The longest vein, running just under the skin from the ankle to the groin. Its valves stop blood falling back down the leg.', wrong: 'Leaky valves cause varicose veins. Surgeons use it as a bypass graft for blocked coronary arteries.' },
  'femoral vein': { how: 'Carries blood from the leg back towards the heart. Muscle contractions in the calf help push the blood upwards.', wrong: 'Deep vein thrombosis forms here; a piece can travel to the lungs.' },
};

const SYSTEM: Record<string, PartNotes> = {
  Skeleton: { how: 'Bones hold the body up, protect organs (the ribs and sternum guard the heart and lungs), anchor muscles and make blood cells in their marrow.' },
  Muscle: { how: 'Skeletal muscles pull on bones through tendons. They work in pairs: one contracts while its partner relaxes.' },
  Skin: { how: 'The skin protects against injury and germs, controls temperature and carries nerves for touch and pain. This region is one of the surface areas used to describe where things are.' },
  Organ: { how: 'One of the organs of the chest or abdomen, supplied by branches of the aorta and drained by veins that return to the heart.' },
  Brain: { how: 'Part of the brain. The folds of the cortex (gyri) handle movement, sensation, language and thinking.' },
  Artery: { how: 'Arteries carry blood away from the heart. Their muscular, elastic walls stretch with each beat, which is the pulse you can feel.', wrong: 'Plaque (atherosclerosis) narrows arteries; a clot on a plaque blocks them.' },
  Vein: { how: 'Veins carry blood back to the heart at low pressure. Many have one-way valves, and nearby muscles squeeze them to keep blood moving.', wrong: 'Clots can form in slow-moving blood (deep vein thrombosis).' },
  'Pulmonary artery': { how: 'Pulmonary arteries carry low-oxygen blood from the right ventricle into the lungs.' },
  'Pulmonary vein': { how: 'Pulmonary veins bring oxygen-rich blood from the lungs back to the left atrium.' },
  Airway: { how: 'Airways branch more than 20 times, from the trachea to the bronchioles, carrying air to the alveoli.' },
  'Digestive tract': { how: 'Moves food along by waves of muscle contraction (peristalsis).' },
  Heart: N.heart,
};

const ALIASES: [RegExp, string][] = [
  [/^aorta$|ascending aorta|aortic arch|thoracic aorta|abdominal aorta/, 'aorta'],
  [/papillary muscle/, 'papillary muscle'],
  [/lobe of (left|right) lung|^lung/, 'lung'],
  [/^liver|segment of liver/, 'liver'],
  [/^kidney/, 'kidney'],
  [/common carotid/, 'common carotid artery'],
  [/pulmonary vein/, 'pulmonary veins'],
  [/inferior vena cava/, 'inferior vena cava'],
  [/pulmonary trunk|pulmonary artery$/, 'pulmonary trunk'],
];

const HEART_KEYS = ['heart', 'right atrium', 'left atrium', 'right ventricle', 'left ventricle', 'septum', 'aorta', 'pulmonary trunk', 'superior vena cava',
  'inferior vena cava', 'pulmonary veins', 'tricuspid valve', 'mitral valve', 'aortic valve', 'pulmonary valve', 'anterior interventricular artery',
  'circumflex artery of heart', 'right coronary artery', 'left coronary artery', 'great cardiac vein', 'middle cardiac vein', 'coronary sinus', 'papillary muscle'];

/** Parts with curated notes (lower-case names), with whether they belong to the heart. */
export function curatedParts(): [string, PartNotes, boolean][] {
  return Object.entries(N).filter(([k]) => k === k.toLowerCase()).map(([k, v]) => [k, v, HEART_KEYS.includes(k)]);
}

export function baseName(name: string) {
  return name.toLowerCase().replace(/\s*\((left|right)\)\s*$/, '').trim();
}

/** Curated notes for a part, falling back to the notes for its system. */
export function notesFor(name: string, system: string): PartNotes | null {
  const b = baseName(name);
  if (N[b]) return N[b];
  for (const [re, key] of ALIASES) if (re.test(b) && N[key]) return N[key];
  return SYSTEM[system] ?? null;
}

/** Keys to try in the Z-Anatomy description table. */
export function textKeys(name: string, text: string | null): string[] {
  const b = name.replace(/\s*\((left|right)\)\s*$/, '');
  const keys = [text ?? '', b, b.charAt(0).toUpperCase() + b.slice(1)];
  const alias: Record<string, string> = {
    'Tricuspid valve': 'Right atrioventricular valve', 'Mitral valve': 'Left atrioventricular valve', 'Pulmonary trunk': 'Pulmonary trunk',
    'Pulmonary veins': 'Pulmonary veins', 'Aorta': 'Aorta', 'Septum': 'Interventricular septum',
  };
  if (alias[b]) keys.push(alias[b]);
  return keys.filter(Boolean);
}
