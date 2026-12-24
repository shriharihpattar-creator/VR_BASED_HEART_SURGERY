// Quiz questions: anatomy, blood flow, the electrical system, the 8 conditions and their treatments.
// Plain, educational wording; each answer comes with a one-line reason. Parts can also generate a
// "which part is this?" question from their curated notes (Quiz me on a part card).
import { baseName, curatedParts, notesFor } from './anatomyInfo';

export type QuizTopic = 'anatomy' | 'flow' | 'electrical' | 'conditions' | 'treatment';
export const TOPICS: [QuizTopic, string][] = [
  ['anatomy', 'Anatomy'], ['flow', 'Blood flow'], ['electrical', 'Electrical system'], ['conditions', 'Conditions'], ['treatment', 'Treatments and tools'],
];

export interface Question { id: string; topic: QuizTopic; q: string; options: string[]; answer: number; why: string; tags?: string[] }

export const QUESTIONS: Question[] = [
  // anatomy
  { id: 'a1', topic: 'anatomy', q: 'Which chamber pumps oxygen-rich blood to the whole body?', options: ['Left ventricle', 'Right ventricle', 'Left atrium', 'Right atrium'], answer: 0, why: 'The left ventricle pushes blood into the aorta at high pressure, which is why its wall is the thickest.', tags: ['left ventricle', 'heart'] },
  { id: 'a2', topic: 'anatomy', q: 'Which valve lies between the left atrium and the left ventricle?', options: ['Tricuspid valve', 'Mitral valve', 'Aortic valve', 'Pulmonary valve'], answer: 1, why: 'The mitral valve has two flaps and lets blood pass from the left atrium into the left ventricle.', tags: ['mitral valve', 'left atrium', 'left ventricle'] },
  { id: 'a3', topic: 'anatomy', q: 'Which vessel carries low-oxygen blood from the heart to the lungs?', options: ['Pulmonary veins', 'Aorta', 'Pulmonary trunk (artery)', 'Superior vena cava'], answer: 2, why: 'Arteries carry blood away from the heart; the pulmonary trunk takes blue blood from the right ventricle to the lungs.', tags: ['pulmonary trunk', 'pulmonary valve', 'right ventricle'] },
  { id: 'a4', topic: 'anatomy', q: 'Which vessels bring oxygen-rich blood back from the lungs?', options: ['Pulmonary veins', 'Pulmonary trunk', 'Vena cava', 'Coronary sinus'], answer: 0, why: 'Four pulmonary veins return red blood from the lungs into the left atrium.', tags: ['pulmonary veins', 'left atrium', 'lung'] },
  { id: 'a5', topic: 'anatomy', q: 'Where do the coronary arteries start?', options: ['From the left ventricle wall', 'From the aorta just above the aortic valve', 'From the pulmonary trunk', 'From the right atrium'], answer: 1, why: 'The left and right coronary arteries branch from the aortic root, so the heart muscle is fed first.', tags: ['aorta', 'left coronary artery', 'right coronary artery', 'aortic valve'] },
  { id: 'a6', topic: 'anatomy', q: 'What stops the mitral valve flaps from flipping back into the atrium?', options: ['The coronary sinus', 'Chordae tendineae and papillary muscles', 'The fossa ovalis', 'The pericardium'], answer: 1, why: 'Thin cords (chordae) tie the flaps to papillary muscles, which tighten as the ventricle squeezes.', tags: ['papillary muscle', 'mitral valve', 'tricuspid valve'] },
  { id: 'a7', topic: 'anatomy', q: 'Which part of the heart has the thickest muscle wall?', options: ['Right atrium', 'Left atrium', 'Right ventricle', 'Left ventricle'], answer: 3, why: 'About 10 to 12 mm thick: it has to push blood through the whole body.', tags: ['left ventricle', 'septum'] },
  { id: 'a8', topic: 'anatomy', q: 'What is the fossa ovalis?', options: ['A thin spot in the wall between the atria', 'A hole between the ventricles', 'The opening of the coronary sinus', 'A pouch of the left atrium'], answer: 0, why: 'It is what is left of the foramen ovale, an opening used before birth. Catheters cross here to reach the left atrium.', tags: ['right atrium', 'left atrium', 'septum'] },
  { id: 'a9', topic: 'anatomy', q: 'Where do most of the heart’s own veins drain?', options: ['Into the left atrium', 'Into the aorta', 'Into the coronary sinus and then the right atrium', 'Into the pulmonary veins'], answer: 2, why: 'The great, middle and small cardiac veins join the coronary sinus, which opens into the right atrium.', tags: ['coronary sinus', 'great cardiac vein', 'middle cardiac vein', 'right atrium'] },
  { id: 'a10', topic: 'anatomy', q: 'Which artery runs down the front of the heart between the two ventricles?', options: ['Right coronary artery', 'Left anterior descending (anterior interventricular) artery', 'Circumflex artery', 'Pulmonary artery'], answer: 1, why: 'The LAD feeds the front wall and most of the septum; blocking it causes a large heart attack.', tags: ['anterior interventricular artery', 'left coronary artery'] },
  { id: 'a11', topic: 'anatomy', q: 'How many flaps does the tricuspid valve have?', options: ['Two', 'Three', 'Four', 'One'], answer: 1, why: 'Tri means three. The mitral valve is the one with two flaps.', tags: ['tricuspid valve'] },
  // blood flow
  { id: 'f1', topic: 'flow', q: 'After the right atrium, where does blood go next?', options: ['Through the tricuspid valve into the right ventricle', 'Through the mitral valve into the left ventricle', 'Straight into the aorta', 'Into the pulmonary veins'], answer: 0, why: 'Right atrium → tricuspid valve → right ventricle → pulmonary valve → lungs.', tags: ['right atrium', 'tricuspid valve', 'right ventricle'] },
  { id: 'f2', topic: 'flow', q: 'What makes the first heart sound (“lub”)?', options: ['The aortic and pulmonary valves closing', 'The mitral and tricuspid valves closing', 'Blood hitting the aorta', 'The atria squeezing'], answer: 1, why: 'When the ventricles start to squeeze, the inlet valves snap shut: lub. Dub is the outlet valves closing.', tags: ['mitral valve', 'tricuspid valve'] },
  { id: 'f3', topic: 'flow', q: 'What makes the second heart sound (“dub”)?', options: ['The aortic and pulmonary valves closing', 'The mitral and tricuspid valves closing', 'The SA node firing', 'The ventricles filling'], answer: 0, why: 'At the end of squeezing, the pressure in the arteries pushes the outlet valves shut.', tags: ['aortic valve', 'pulmonary valve'] },
  { id: 'f4', topic: 'flow', q: 'About how much blood does a resting heart pump each minute?', options: ['Half a liter', 'About 5 liters', 'About 20 liters', 'About 50 liters'], answer: 1, why: 'About 70 ml per beat × about 70 beats a minute ≈ 5 liters: roughly all the blood in the body, every minute.', tags: ['heart'] },
  { id: 'f5', topic: 'flow', q: 'What is a normal resting blood pressure in an adult?', options: ['About 60/30 mmHg', 'About 120/80 mmHg', 'About 200/120 mmHg', 'About 40/20 mmHg'], answer: 1, why: 'The top number is the peak while the heart squeezes (systolic), the bottom the lowest while it relaxes (diastolic).', tags: ['aorta'] },
  { id: 'f6', topic: 'flow', q: 'When do the coronary arteries fill best?', options: ['While the ventricles squeeze', 'While the heart relaxes (diastole)', 'Only during exercise', 'When the atria squeeze'], answer: 1, why: 'Squeezing muscle presses on its own arteries, so most coronary flow happens while the heart relaxes.', tags: ['left coronary artery', 'right coronary artery', 'anterior interventricular artery'] },
  // electrical
  { id: 'e1', topic: 'electrical', q: 'Where does each normal heartbeat start?', options: ['AV node', 'SA node', 'Purkinje fibres', 'Bundle of His'], answer: 1, why: 'The sinoatrial node in the wall of the right atrium is the natural pacemaker.', tags: ['right atrium'] },
  { id: 'e2', topic: 'electrical', q: 'What briefly delays the signal so the atria can finish filling the ventricles?', options: ['The AV node', 'The SA node', 'The aortic valve', 'The septum'], answer: 0, why: 'The atrioventricular node slows the signal for about a tenth of a second (the PR interval).', tags: ['septum'] },
  { id: 'e3', topic: 'electrical', q: 'What does the P wave on the ECG show?', options: ['The ventricles squeezing', 'The atria being activated', 'The ventricles recovering', 'The valves closing'], answer: 1, why: 'P = atrial activation, QRS = ventricular activation, T = ventricles recovering.' },
  { id: 'e4', topic: 'electrical', q: 'What does the QRS complex show?', options: ['Atrial activation', 'Ventricular activation', 'Ventricular recovery', 'The AV node delay'], answer: 1, why: 'The narrow, tall spike is the signal racing through both ventricles, normally in under 0.12 s.' },
  { id: 'e5', topic: 'electrical', q: 'What is a normal resting heart rate in an adult?', options: ['20–40 bpm', '60–100 bpm', '120–160 bpm', '180–220 bpm'], answer: 1, why: 'Below 60 is called bradycardia and above 100 tachycardia, though fit people often rest below 60.' },
  // conditions
  { id: 'c1', topic: 'conditions', q: 'Chest pain with ST elevation on the ECG most likely means…', options: ['A heart attack from a blocked coronary artery', 'Atrial fibrillation', 'A leaky mitral valve', 'Normal exercise'], answer: 0, why: 'ST elevation shows heart muscle that is losing its blood supply right now.', tags: ['anterior interventricular artery', 'left coronary artery', 'right coronary artery'] },
  { id: 'c2', topic: 'conditions', q: 'An irregularly irregular rhythm with no clear P waves is…', options: ['Complete heart block', 'Atrial fibrillation', 'Ventricular fibrillation', 'Sinus rhythm'], answer: 1, why: 'The atria quiver instead of squeezing, so there are no P waves and the ventricles beat at random intervals.', tags: ['left atrium', 'right atrium'] },
  { id: 'c3', topic: 'conditions', q: 'A chaotic ECG with no pulse and no blood pressure is…', options: ['Atrial fibrillation', 'Ventricular fibrillation', 'Heart block', 'Tamponade'], answer: 1, why: 'The ventricles quiver and pump nothing: cardiac arrest. It needs an immediate shock.' },
  { id: 'c4', topic: 'conditions', q: 'P waves and QRS complexes that keep their own separate rhythms, with a slow rate around 40, mean…', options: ['Complete heart block', 'Atrial fibrillation', 'A heart attack', 'Aortic stenosis'], answer: 0, why: 'No signal crosses the AV node, so a slow backup pacemaker in the ventricles takes over.' },
  { id: 'c5', topic: 'conditions', q: 'Low blood pressure, swollen neck veins and quiet heart sounds after chest surgery suggest…', options: ['Cardiac tamponade', 'Mitral regurgitation', 'Hole in the heart', 'High blood pressure'], answer: 0, why: 'Fluid in the sac around the heart squeezes it so it cannot fill (Beck’s triad).' },
  { id: 'c6', topic: 'conditions', q: 'A loud murmur while the heart squeezes and a big pressure drop across the aortic valve mean…', options: ['Aortic stenosis', 'Mitral regurgitation', 'Ventricular fibrillation', 'Tamponade'], answer: 0, why: 'A narrow, stiff aortic valve makes the left ventricle push much harder to get blood out.', tags: ['aortic valve', 'aorta'] },
  { id: 'c7', topic: 'conditions', q: 'Blood leaking back into the left atrium each time the left ventricle squeezes is…', options: ['Mitral regurgitation', 'Aortic stenosis', 'A hole in the heart', 'Heart block'], answer: 0, why: 'The mitral flaps no longer meet, so part of every beat goes backwards.', tags: ['mitral valve', 'left atrium', 'papillary muscle'] },
  { id: 'c8', topic: 'conditions', q: 'Through a ventricular septal defect, blood mostly flows…', options: ['From the left ventricle to the right', 'From the right ventricle to the left', 'From the aorta to the atria', 'It does not move'], answer: 0, why: 'The left ventricle’s pressure is much higher, so blood shunts left to right and extra blood goes to the lungs.', tags: ['septum', 'left ventricle', 'right ventricle'] },
  { id: 'c9', topic: 'conditions', q: 'Why does atrial fibrillation raise the risk of stroke?', options: ['It raises blood pressure', 'Blood pools in the left atrial appendage and can clot', 'It blocks the coronary arteries', 'It thins the blood'], answer: 1, why: 'A clot from the appendage can travel to the brain. Blood thinners or closing the appendage lower the risk.', tags: ['left atrium'] },
  // treatments and tools
  { id: 't1', topic: 'treatment', q: 'What is a guidewire for?', options: ['To cut tissue', 'A rail that catheters and devices slide over', 'To measure blood pressure', 'To close the skin'], answer: 1, why: 'The soft-tipped wire is steered first; every device then follows it to the target.' },
  { id: 't2', topic: 'treatment', q: 'Ventricular fibrillation is treated with…', options: ['A synchronised shock', 'An unsynchronised shock straight away', 'A stent', 'A blood thinner'], answer: 1, why: 'There are no R waves to time to, so the shock must not wait for one.' },
  { id: 't3', topic: 'treatment', q: 'Why is cardioversion for atrial fibrillation timed to the R wave?', options: ['To use less energy', 'To avoid shocking on the T wave, which can start VF', 'To make it painless', 'To open the valves'], answer: 1, why: 'A shock during the vulnerable T wave can trigger ventricular fibrillation.' },
  { id: 't4', topic: 'treatment', q: 'A clot is seen in the left atrial appendage before planned cardioversion. What now?', options: ['Shock straight away', 'At least 3 weeks of blood thinner first', 'Put a Watchman plug over the clot', 'Nothing, clots are harmless'], answer: 1, why: 'Restoring the atrial squeeze can push the clot out to the brain. A plug must never go in over a clot.', tags: ['left atrium'] },
  { id: 't5', topic: 'treatment', q: 'Where does the needle go in to drain fluid around the heart?', options: ['Through the back', 'Just below the breastbone, aimed at the fluid', 'Through the neck', 'Between the right ribs'], answer: 1, why: 'The subxiphoid route reaches the sac with the least risk; the needle must stop before touching the heart.' },
  { id: 't6', topic: 'treatment', q: 'For a mitral clip from the leg vein, how does the catheter reach the left atrium?', options: ['Through the aortic valve', 'Through the fossa ovalis (transseptal puncture)', 'Through the coronary sinus', 'Through the pulmonary artery'], answer: 1, why: 'A needle crosses the thin wall between the atria, guided by ultrasound.', tags: ['mitral valve', 'left atrium'] },
  { id: 't7', topic: 'treatment', q: 'A TAVR valve set too low can cause…', options: ['A blocked coronary artery', 'Heart block from pressure on the conduction path', 'A stroke from the appendage', 'Tamponade every time'], answer: 1, why: 'The conduction path runs just below the aortic valve. Set too high, the frame can block a coronary opening instead.', tags: ['aortic valve'] },
  { id: 't8', topic: 'treatment', q: 'What does ICE stand for in catheter procedures?', options: ['Intracardiac echocardiography', 'Internal cardiac electrode', 'Intravenous contrast exam', 'Implanted cardiac emitter'], answer: 0, why: 'A tiny ultrasound probe on a catheter that images the heart from inside the right atrium.' },
  { id: 't9', topic: 'treatment', q: 'A leadless pacemaker is fixed into…', options: ['The left atrium', 'The right ventricle', 'The aorta', 'The skin of the chest'], answer: 1, why: 'It is carried up the leg vein, through the tricuspid valve, and its tines grip the right-ventricular wall.' },
  { id: 't10', topic: 'treatment', q: 'How much energy do internal paddles placed directly on the heart need?', options: ['About 10–20 joules', 'About 200 joules', 'About 1,000 joules', 'No energy'], answer: 0, why: 'Directly on the heart far less energy is needed than through the chest wall.' },
  { id: 't11', topic: 'treatment', q: 'A septal occluder closes a hole by…', options: ['Stitching it shut', 'Opening one disc on each side of the wall', 'Burning the edges', 'Inflating a balloon in it'], answer: 1, why: 'Two wire-mesh discs clamp the septum between them; tissue then grows over the device.', tags: ['septum'] },
];

export function shuffle<T>(a: T[], rnd = Math.random): T[] {
  const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b;
}

/** Shuffle a question's options, keeping track of the right one. */
function mix(q: Question): Question {
  const order = shuffle(q.options.map((_, i) => i));
  return { ...q, options: order.map((i) => q.options[i]), answer: order.indexOf(q.answer) };
}

/** A round of questions for a topic (or all topics). */
export function pickQuestions(topic: QuizTopic | 'all', n = 8): Question[] {
  const pool = topic === 'all' ? QUESTIONS : QUESTIONS.filter((q) => q.topic === topic);
  return shuffle(pool).slice(0, n).map(mix);
}

/** Questions about one part: its tagged questions plus a "which part is this?" question from its notes. */
export function questionsForPart(name: string, system: string): Question[] {
  const b = baseName(name);
  const tagged = QUESTIONS.filter((q) => q.tags?.some((t) => b.includes(t) || t.includes(b)));
  const out = shuffle(tagged).slice(0, 3);
  const notes = notesFor(name, system);
  const parts = curatedParts(); const me = parts.find(([k]) => k === b);
  if (notes && me) {
    const masked = notes.how.split(/(?<=\.)\s/)[0].replace(new RegExp(b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), 'this part');
    const first = masked.charAt(0).toUpperCase() + masked.slice(1);
    const others = shuffle(parts.filter(([k, , heart]) => k !== b && heart === me[2] && k !== 'heart')).slice(0, 3).map(([k]) => k);
    const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
    out.unshift({ id: 'part:' + b, topic: 'anatomy', q: `Which part does this? “${first}”`, options: [cap(b), ...others.map(cap)], answer: 0, why: notes.how });
  }
  return out.map(mix);
}
