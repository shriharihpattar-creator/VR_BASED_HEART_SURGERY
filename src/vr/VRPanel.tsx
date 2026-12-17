// The floating control panel (left) and patient monitor (right) in VR.
// Both stay beside the user: they follow lazily when the user turns or teleports away.
import { useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useApp } from '../app/store';
import { bus } from '../app/bus';
import { CONDITIONS, DIAGNOSES, TREATMENTS, type ConditionId } from '../engine/conditions';
import { LAYER_LABELS } from '../body/BodyScene';
import { monitorCanvas } from '../ui/Monitor';
import { Button3D, Panel3D, grid } from './ui3d';

type Tab = 'view' | 'inside' | 'condition' | 'training';
const PW = 0.58, PH = 0.56;

/** Keeps a group at a fixed offset from the head, re-centring only when the user looks well away (tag-along). */
function useTagAlong(offsetYaw: number, dist: number, drop: number) {
  const ref = useRef<THREE.Group>(null);
  const { camera } = useThree();
  const target = useMemo(() => ({ yaw: 0, pos: new THREE.Vector3(), init: false }), []);
  useFrame((_, dt) => {
    const g = ref.current; if (!g) return;
    const head = new THREE.Vector3(); camera.getWorldPosition(head);
    const dir = new THREE.Vector3(); camera.getWorldDirection(dir);
    const yaw = Math.atan2(dir.x, dir.z);
    const diff = Math.atan2(Math.sin(yaw - target.yaw), Math.cos(yaw - target.yaw));
    const far = target.pos.distanceTo(head) > dist * 1.8;
    if (!target.init || Math.abs(diff) > 0.75 || far) { target.yaw = yaw; target.init = true; }
    const a = target.yaw + offsetYaw;
    target.pos.set(head.x + Math.sin(a) * dist, head.y - drop, head.z + Math.cos(a) * dist);
    const k = target.init && g.position.lengthSq() > 0 ? Math.min(1, dt * 4) : 1;
    g.position.lerp(target.pos, k);
    g.lookAt(head.x, g.position.y + (head.y - g.position.y) * 0.5, head.z);
  });
  return ref;
}

export function VRPanel() {
  const s = useApp();
  const [tab, setTab] = useState<Tab>('view');
  const ref = useTagAlong(0.55, 0.7, 0.26);
  const cw = 0.168, ch = 0.046, x0 = -PW / 2 + 0.022, top = PH / 2 - 0.118;

  const items: { label: string; on?: boolean; primary?: boolean; act: () => void }[] = [];
  if (s.space === 'body') {
    items.push({ label: 'Open the heart', primary: true, act: () => s.setSpace('heart') });
    for (const [k, l] of LAYER_LABELS) items.push({ label: l, on: s.layers[k], act: () => s.toggleLayer(k) });
  } else if (tab === 'view') {
    items.push({ label: 'Back to body', act: () => s.setSpace('body') });
    items.push({ label: 'X-ray', on: s.view.xray, act: () => s.toggleView('xray') }, { label: 'Slice', on: s.view.slice, act: () => s.toggleView('slice') },
      { label: 'Electrical', on: s.view.elec, act: () => s.toggleView('elec') }, { label: 'Blood flow', on: s.view.flow, act: () => s.toggleView('flow') },
      { label: 'Labels', on: s.view.labels, act: () => s.toggleView('labels') }, { label: 'Reset heart', act: () => bus.emit({ type: 'resetView' }) },
      { label: s.paused ? 'Play' : 'Pause', act: s.togglePause }, { label: `Rate −`, act: () => s.setHr(-6) }, { label: `Rate +`, act: () => s.setHr(6) },
      { label: s.sound ? 'Sound on' : 'Sound off', on: s.sound, act: s.toggleSound });
  } else if (tab === 'inside') {
    for (const [id, l] of [['RA', 'Right atrium'], ['RV', 'Right ventricle'], ['LA', 'Left atrium'], ['LV', 'Left ventricle'], ['PA', 'Pulmonary artery'], ['AO', 'Aorta']] as const)
      items.push({ label: l, on: s.inside === id, act: () => bus.emit({ type: 'inside', id }) });
    items.push({ label: 'Blood tour', on: s.tour, act: () => { useApp.setState({ tour: true }); bus.emit({ type: 'inside', id: 'RA' }); } });
    items.push({ label: 'Back outside', act: () => bus.emit({ type: 'outside' }) });
  } else if (tab === 'condition') {
    for (const c of Object.keys(CONDITIONS) as ConditionId[]) items.push({ label: CONDITIONS[c].short, on: s.cond === c && s.mode === 'explore', act: () => s.setCond(c) });
  } else {
    if (!s.cs) items.push({ label: 'Start a case', primary: true, act: s.startCase });
    else {
      if (s.cs.stage === 'explore') items.push({ label: 'Diagnose', primary: true, act: s.openDiagnosis }, { label: 'Hint', act: s.hint });
      if (s.cs.stage === 'diag') for (const [id, l] of DIAGNOSES) items.push({ label: l, act: () => s.diagnose(id) });
      if (s.cs.stage === 'treat') for (const [id, l] of TREATMENTS) items.push({ label: l, act: () => s.treat(id) });
      if (s.cs.stage === 'done') items.push({ label: 'Next case', primary: true, act: s.startCase });
      items.push({ label: 'Exit training', act: s.exitCase });
    }
  }
  const pos = grid(items.length, 3, cw, ch, x0, top - (s.space === 'heart' ? 0.062 : 0));
  const tabs: [Tab, string][] = [['view', 'View'], ['inside', 'Go inside'], ['condition', 'Condition'], ['training', 'Training']];
  const msgY = -PH / 2 + 0.085;

  return (
    <group ref={ref} name="vr-panel">
      <Panel3D w={PW} h={PH} eyebrow={s.space === 'body' ? 'Body' : 'Heart'} title="CARDIOVERSE">
        {s.space === 'heart' && grid(4, 4, 0.124, 0.042, x0, top + 0.004).map((p, i) => (
          <Button3D key={tabs[i][0]} label={tabs[i][1]} active={tab === tabs[i][0]} w={0.124} h={0.042} position={p} onPress={() => setTab(tabs[i][0])} />
        ))}
        {items.map((it, i) => <Button3D key={tab + it.label} label={it.label} active={!!it.on} primary={!!it.primary} w={cw} h={ch} position={pos[i]} onPress={it.act} />)}
        <Panel3D w={PW - 0.04} h={0.13} position={[0, msgY, 0.001]} eyebrow={s.msg.t} body={s.msg.b} />
      </Panel3D>
    </group>
  );
}

/** The bedside monitor as a floating screen to the right, fed live from the page's monitor canvas. */
export function VRMonitor() {
  const ref = useTagAlong(-0.55, 0.72, 0.2);
  const tex = useMemo(() => { const t = new THREE.Texture(); t.colorSpace = THREE.SRGBColorSpace; return t; }, []);
  const mat = useRef<THREE.MeshBasicMaterial>(null);
  const acc = useRef(0);
  useFrame((_, dt) => {
    acc.current += dt; if (acc.current < 1 / 30) return; acc.current = 0;
    const el = monitorCanvas.el; if (!el) return;
    if (tex.image !== el) { tex.image = el; if (mat.current) { mat.current.map = tex; mat.current.needsUpdate = true; } }
    tex.needsUpdate = true;
  });
  return (
    <group ref={ref} name="vr-monitor">
      <mesh renderOrder={1100}><planeGeometry args={[0.42, 0.3]} /><meshBasicMaterial ref={mat} color="#ffffff" toneMapped={false} depthTest={false} /></mesh>
    </group>
  );
}
