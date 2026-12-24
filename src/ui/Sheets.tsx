import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { useEffect } from 'react';
import { useApp } from '../app/store';

const KEYS: [string, string][] = [
  ['Drag · scroll · right-drag', 'Turn the camera, zoom (towards the pointer in the body view), move'],
  ['Click', 'Show details for any bone, organ, vessel or heart part'],
  ['G · Esc', 'Switch between the body and the heart · close the details card'],
  ['Arrow keys', 'Turn the heart. Inside a chamber: previous or next chamber'],
  ['X · C · E · B · L', 'X-ray · Slice · Electrical · Blood flow · Labels'],
  ['W S · A D · Q E', 'In Slice: move the cut · turn it · tilt it'],
  ['1 · 2 · 3 · 4', 'Go inside the right atrium · right ventricle · left atrium · left ventricle'],
  ['T · O', 'Blood tour · back outside'],
  ['Space · [ ] · + −', 'Pause · slower or faster speed · heart rate'],
  ['M · R', 'Sound · reset the view'],
  ['N · D', 'New training case · diagnose'],
  ['H', 'Attending Coach: hint, explain, and the debrief after a case'],
  ['K · P', 'Quiz (on the selected part, or pick a topic) · progress'],
  ['Mouse wheel', 'Zoom; keep zooming onto the heart to lift it out of the body, then onto a wall to go inside; zoom out to leave'],
  ['Procedure: ↑ ↓ · Shift', 'Push or pull the catheter · fine moves (also Alt + mouse wheel)'],
  ['V', 'Cutaway: a window in the front wall'],
  ['U', 'Exploded view: chambers and great vessels pulled apart'],
  ['Tool cards', 'The Tool cards button on the tray, or right-click any tool: what it is, how it works, an animated 3D close-up'],
  ['Probe', 'On the surgical tray: touch any part to name it, at any time, without a wrong move'],
  ['Click a held tool again', 'Put it back on the tray'],
  ['Guided scenes', 'Structure, valves, electrical system, coronary arteries and veins, great vessels, whole-body circulation: step through with Next and Back'],
  ['Search', 'Type in the box at the top of the left panel: parts, scenes, echo views, conditions and procedures'],
  ['Slice echo views', 'With the slice on: four-chamber, long axis, short axis or valve level, and a slider for the cut position'],
  ['Procedure: ← → · Space · Enter', 'Turn the clip or the ablation catheter · hold an action (inflate, expand, charge, aspirate) · press an action'],
  ['Procedure: 1 – 4', 'Answer a question'],
  ['Open-heart surgery', 'Pick scissors and click the marks along the dotted line (or along the line itself) to cut; pick the needle holder and click each mark to stitch'],
  ['?', 'Show these shortcuts'],
  ['VR: grip · both grips', 'Grab and turn the heart · resize it'],
  ['VR: trigger', 'Press panel buttons, pick a part for details, teleport (point at the floor)'],
  ['VR: right stick · A · B', 'Snap-turn 30° · body or heart · close the details card'],
  ['VR: left X · Y · wrist', 'Skin · blood flow · turn the left controller to your face for the wrist menu'],
  ['VR: left stick up · down', 'During a procedure: push or pull the catheter (tilt a little for fine moves)'],
  ['VR: trigger or pinch on a mark', 'Open-heart surgery: cut along the line or place a stitch'],
];

const CREDITS: [string, string][] = [
  ['Body and heart models', 'Z-Anatomy by Gauthier Kervyn (CC BY-SA 4.0), built on BodyParts3D by DBCLS (CC BY 4.0). Adapted for the web (decimated, packed, heart landmarks measured) by CARDIOVERSE; the adapted models are shared under CC BY-SA 4.0.'],
  ['Descriptions', 'Short “what it is” texts from Wikipedia contributors (CC BY-SA 4.0), as bundled in Z-Anatomy.'],
  ['3D engine', 'three.js (MIT), React Three Fiber, Drei and @react-three/xr by Poimandres (MIT).'],
  ['Interface', 'React, Tailwind CSS, Framer Motion, Lucide icons (ISC), Inter typeface (SIL Open Font License).'],
  ['VR', 'Controller models: WebXR Input Profiles (MIT). Testing: Meta IWER emulator (MIT).'],
  ['Offline and detail', 'Offline caching: vite-plugin-pwa and Workbox (MIT). Low-detail meshes: meshoptimizer (MIT).'],
  ['Procedures', 'Steps follow public descriptions of each treatment (AHA and Mayo Clinic on TAVR, NICE on VSD closure, Siemens Healthineers on ICE, UCSF and the WATCHMAN FLX instructions (Boston Scientific, FDA) on the Watchman, the FARAWAVE instructions and FDA summary on pulsed field ablation, AORN on cardiothoracic instruments; CTSNet and Johnson & Johnson Institute operative steps for aortic valve replacement and mitral repair, Children\'s Wisconsin and Cleveland Clinic on VSD patch closure and mitral repair), simplified for teaching.'],
  ['Medical content', 'Simplified for education. Vital signs follow textbook physiology (Frank–Starling, Windkessel, Bazett) but this is not a clinically validated training system.'],
];

export function Sheets() {
  const { sheet, setSheet } = useApp();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setSheet(null); };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  }, [setSheet]);
  return (
    <AnimatePresence>
      {(sheet === 'help' || sheet === 'credits') && (
        <motion.div className="fixed inset-0 z-40 flex items-center justify-center bg-ink/20 p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          onClick={() => setSheet(null)}>
          <motion.div role="dialog" aria-modal="true" aria-label={sheet === 'help' ? 'Shortcuts' : 'Credits'}
            className="max-h-[85vh] w-full max-w-[640px] overflow-y-auto rounded-sheet bg-surface p-8 shadow-card"
            initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 24, opacity: 0 }} transition={{ duration: 0.4, ease: [0, 0, 0.5, 1] }}
            onClick={(e) => e.stopPropagation()}>
            <div className="mb-5 flex items-center justify-between">
              <h2 className="text-[28px] font-semibold">{sheet === 'help' ? 'Shortcuts' : 'Credits'}</h2>
              <button className="flex h-10 w-10 items-center justify-center rounded-full bg-raised hover:bg-line" onClick={() => setSheet(null)} aria-label="Close"><X size={18} /></button>
            </div>
            <dl className="grid grid-cols-[minmax(0,180px)_minmax(0,1fr)] gap-x-6 gap-y-3 text-[15px]">
              {(sheet === 'help' ? KEYS : CREDITS).map(([a, b]) => (
                <div key={a} className="contents"><dt className="font-semibold">{a}</dt><dd className="text-ink-strong">{b}</dd></div>
              ))}
            </dl>
            {sheet === 'help' && <p className="mt-6 text-[14px] text-ink-2">In VR: trigger presses buttons and selects, grip grabs the heart, both grips resize it.</p>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
