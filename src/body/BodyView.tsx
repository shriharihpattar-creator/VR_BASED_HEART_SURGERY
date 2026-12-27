import { LIGHT, PHONE } from '../app/device';
import { useEffect, useRef, useState } from 'react';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { BodyScene } from './BodyScene';
import { loadBodyIndex, loadVessels } from './bodyData';
import { useApp } from '../app/store';
import { world } from '../app/world';

/** Turn a click (mouse or VR controller ray) into a picked part. Shared by the body and the heart. */
export function handlePick(e: ThreeEvent<MouseEvent>) {
  if ((e.delta ?? 0) > 4) return; // that was a drag to turn the view
  e.stopPropagation();
  const st = useApp.getState();
  let skin: THREE.Intersection | null = null;
  for (const h of e.intersections) {
    const o = h.object;
    let shown = true; for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) { shown = false; break; }
    if (!shown) continue;
    if (world.sim?.owns(o)) {
      const r = world.sim.resolveHit(h); if (!r) continue;
      const inBody = st.space === 'body';
      st.setPick({ name: inBody ? 'Heart' : r.name, system: 'Heart', text: inBody ? 'Heart' : null, groups: inBody ? ['Thorax'] : [r.inner ? 'Inside wall' : 'Outside wall'], kind: 'heart', inner: r.inner, at: r.point.toArray() as [number, number, number] });
      world.body?.select(null);
      return;
    }
    if (o.userData.layer === 'skin') { skin ??= h; continue; }
    if (o.userData.layer || o.userData.vesselGroup) { choose(h); return; }
  }
  if (skin) choose(skin);
  else st.setPick(null);

  function choose(h: THREE.Intersection) {
    const ref = world.body?.resolve(h); if (!ref) return;
    world.body?.select(ref);
    st.setPick({ name: ref.name, system: ref.system, text: ref.text, groups: ref.groups, kind: ref.kind, at: ref.point.toArray() as [number, number, number] });
  }
}

/** Loads the Z-Anatomy body and keeps its layers, selection and blood flow in step with the app. */
export function BodyView() {
  const [body, setBody] = useState<BodyScene | null>(null);
  const lowRef = useRef(false);
  const layers = useApp((s) => s.layers);
  const pick = useApp((s) => s.pick);
  const { gl } = useThree();

  useEffect(() => {
    let alive = true;
    const base = import.meta.env.BASE_URL;
    (async () => {
      // the heart is the first thing on screen: start the body (about 5 MB) once it is in, or after 6 s at most
      for (let t = 0; t < 60 && !world.sim && alive; t++) await new Promise((r) => setTimeout(r, 100));
      // on a phone only once the body is asked for (it opens on the heart)
      if (PHONE && !(useApp.getState().screen === 'sim' && useApp.getState().space === 'body')) await new Promise<void>((r) => { const un = useApp.subscribe((s) => { if (s.screen === 'sim' && s.space === 'body') { un(); r(); } }); });
      if (!alive) return;
      performance.mark('cv:body-fetch-start');
      const idx = await loadBodyIndex(base);
      const b = new BodyScene(idx, base);
      const L = useApp.getState().layers;
      await Promise.all((['skeleton', 'organs', 'skin', 'brain'] as const).filter((k) => L[k]).map((k) => b.ensureLayer(k)));
      const quest = LIGHT;
      // the heart model draws its own coronary vessels and great-vessel roots: skip the body's copies there
      const skip = new Set<string>(); const lo = idx.heart.lo, hi = idx.heart.hi, m = 0.004;
      for (const v of idx.vessels.info) if (v.c.every((x, i) => x > lo[i] - m && x < hi[i] + m)) skip.add(v.n);
      b.setVessels(await loadVessels(base), quest ? 7000 : 18000, skip);
      if (!alive) return;
      b.applyLayers(useApp.getState().layers);
      world.body = b; setBody(b); performance.mark('cv:body-ready');
    })().catch((e) => useApp.getState().setMsg('Could not load the body', String(e)));
    return () => { alive = false; world.body = null; };
  }, []);

  const see = useApp((s) => s.seeThrough);
  useEffect(() => { body?.applyLayers(layers); }, [body, layers]);
  useEffect(() => { body?.setSeeThrough(see); }, [body, see]);
  useEffect(() => { if (!pick || pick.kind === 'heart') body?.select(null); }, [body, pick]);

  const _v = useRef(new THREE.Vector3());
  useFrame(({ camera, size }) => {
    // the heart's place on the screen, for the hotspot in the body view
    if (world.heartAt && useApp.getState().space === 'body' && !gl.xr.isPresenting) {
      const v = _v.current.set(...world.heartAt).project(camera);
      world.heartScreen = v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1 ? { x: (v.x * 0.5 + 0.5) * size.width, y: (0.5 - v.y * 0.5) * size.height } : null;
    } else world.heartScreen = null;
    if (body?.vessels) { const want = world.detail === 'low' ? Math.min(body.vessels.total, 3000) : body.vessels.total; if (body.vessels.active !== want) body.vessels.setActive(want); }
    if (body && lowRef.current !== (world.detail === 'low')) { lowRef.current = world.detail === 'low'; body.setDetail(lowRef.current); }
    if (!body || !world.beat) return;
    const visible = body.root.visible;
    if (visible) body.update(world.simDt, world.beat, gl.xr.isPresenting ? 900 : world.pixelScale);
  });

  return body ? <primitive object={body.root} onClick={handlePick} /> : null;
}
