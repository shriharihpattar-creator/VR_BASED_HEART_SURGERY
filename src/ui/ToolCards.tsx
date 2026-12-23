// Tool cards: what each instrument is, how it works, where it is used here, with an animated close-up you can turn.
import { useMemo } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { useEffect } from 'react';
import { OrbitControls } from '@react-three/drei';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { useApp } from '../app/store';
import { PROCEDURES, TOOLS, TRAY, type ToolId } from '../procedures/defs';
import { fitModel, makeToolModel } from '../procedures/toolModels';

const KIND: Record<string, string> = { catheter: 'Catheter lab', open: 'Surgical', external: 'On the chest' };

/** Where the tool is used: procedure names, and the first instruction that asks for it. */
export function toolUse(id: ToolId): { procs: string[]; first: string | null } {
  const procs: string[] = []; let first: string | null = null;
  for (const p of Object.values(PROCEDURES)) {
    const st = p.steps.find((s) => s.tool === id);
    if (st) { procs.push(p.name); first ??= st.text; }
  }
  return { procs, first };
}

function Model({ id }: { id: ToolId }) {
  const m = useMemo(() => { const t = makeToolModel(id, true); return { obj: fitModel(t.group, 1.15), animate: t.animate }; }, [id]);
  useFrame((st) => { m.animate(st.clock.elapsedTime); m.obj.rotation.y += 0.003; });
  return <primitive object={m.obj} />;
}

/** A studio reflection so steel looks like steel (no download needed). */
function Studio() {
  const { gl, scene } = useThree();
  useEffect(() => { const pm = new THREE.PMREMGenerator(gl); const env = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environment = env; return () => { env.dispose(); pm.dispose(); }; }, [gl, scene]);
  return null;
}

/** The close-up: the model turning slowly and working; drag to turn it yourself. */
export function CloseUp({ id }: { id: ToolId }) {
  return (
    <div className="h-[210px] w-full overflow-hidden rounded-[16px]" style={{ background: 'radial-gradient(circle at 50% 40%, #ffffff, #e9e9ee)' }} aria-label={`Close-up of the ${TOOLS[id].name.toLowerCase()}, drag to turn it`}>
      <Canvas camera={{ position: [0.9, 0.9, 1.6], fov: 35 }} dpr={[1, 2]} gl={{ antialias: true }}>
        <ambientLight intensity={0.9} />
        <directionalLight position={[2, 3, 2]} intensity={2.2} />
        <directionalLight position={[-2, 1, -1]} intensity={0.8} color="#dfe8ff" />
        <hemisphereLight args={['#ffffff', '#b8b8c0', 0.6]} />
        <Studio />
        <Model key={id} id={id} />
        <OrbitControls enableZoom={false} enablePan={false} />
      </Canvas>
    </div>
  );
}

export function ToolCardSheet() {
  const sheet = useApp((s) => s.sheet); const id = useApp((s) => s.toolCard); const setSheet = useApp((s) => s.setSheet);
  const open = sheet === 'tools' && !!id;
  const use = id ? toolUse(id) : null;
  return (
    <AnimatePresence>
      {open && id && use && (
        <motion.div className="fixed inset-0 z-40 flex items-center justify-center bg-ink/20 p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setSheet(null)}>
          <motion.div role="dialog" aria-modal="true" aria-label={`Tool card: ${TOOLS[id].name}`} className="flex max-h-[88vh] w-full max-w-[860px] gap-6 overflow-hidden rounded-sheet bg-surface p-7 shadow-card"
            initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 24, opacity: 0 }} transition={{ duration: 0.35, ease: [0, 0, 0.5, 1] }} onClick={(e) => e.stopPropagation()}>
            <nav className="w-[200px] shrink-0 overflow-y-auto pr-1" aria-label="Instruments">
              <h2 className="mb-3 text-[13px] font-semibold text-ink-2">Instruments</h2>
              <ul className="space-y-0.5">
                {TRAY.map((t) => (
                  <li key={t}><button onClick={() => useApp.setState({ toolCard: t })} aria-current={t === id}
                    className={`w-full rounded-[10px] px-2.5 py-1.5 text-left text-[13.5px] ${t === id ? 'bg-ink text-white' : 'hover:bg-black/[0.05]'}`}>{TOOLS[t].name}</button></li>
                ))}
              </ul>
            </nav>
            <div className="min-w-0 flex-1 overflow-y-auto">
              <div className="mb-3 flex items-start justify-between gap-3">
                <div>
                  <p className="text-[12px] font-semibold text-accent">{KIND[TOOLS[id].kind] ?? 'Instrument'}</p>
                  <h2 className="mt-0.5 text-[26px] font-semibold leading-tight">{TOOLS[id].name}</h2>
                </div>
                <button className="flex h-10 w-10 items-center justify-center rounded-full bg-raised hover:bg-line" onClick={() => setSheet(null)} aria-label="Close"><X size={18} /></button>
              </div>
              <CloseUp id={id} />
              <h3 className="mt-4 text-[14px] font-semibold">What it is</h3>
              <p className="mt-1 text-[15px] leading-relaxed text-ink-strong">{TOOLS[id].what}</p>
              <h3 className="mt-3 text-[14px] font-semibold">How it works</h3>
              <p className="mt-1 text-[15px] leading-relaxed text-ink-strong">{TOOLS[id].how}</p>
              <h3 className="mt-3 text-[14px] font-semibold">How to use it here</h3>
              <p className="mt-1 text-[15px] leading-relaxed text-ink-strong">
                {id === 'probe' ? 'Pick it from the surgical tray at any time and click (or point at) any part of the heart: its card opens.'
                  : use.first ? `${use.first} Pick it from the tray, or from the 3D tray in VR.` : 'Pick it from the tray when a step asks for it.'}
              </p>
              {use.procs.length > 0 && <p className="mt-2 text-[13px] text-ink-2">Used in: {use.procs.join(' · ')}</p>}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
