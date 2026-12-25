# Completes the hands-on treatments inside Meta's WebXR emulator (IWER, Quest 3 profile):
# controllers (ray + trigger on the panel and the heart's target zones, left thumbstick pushes the catheter)
# and hands (pinch on the same buttons and zones; Push/Pull held with a pinch).
# Emulator results are not headset results. Usage: python3 tests/vr_procedures.py <outdir> [controller|hand] [proc ...]
import asyncio, sys, json, time
from playwright.async_api import async_playwright

URL = 'http://localhost:4173/?emulate'
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp'
MODE = sys.argv[2] if len(sys.argv) > 2 else 'controller'
PROCS = sys.argv[3:] or ['stent', 'occluder', 'tavr', 'clip', 'cardioversion', 'defib', 'drain', 'pacemaker', 'vsdPatch', 'avr', 'mvRepair', 'watchman', 'pfa', 'pacemaker2']
SHORT = {'stent': 'Stent', 'occluder': 'Occluder', 'tavr': 'TAVR', 'clip': 'Mitral clip', 'cardioversion': 'Cardioversion', 'defib': 'Defibrillation', 'drain': 'Pericardial drain', 'pacemaker': 'Pacemaker',
         'vsdPatch': 'VSD patch (open)', 'avr': 'Valve replacement (open)', 'mvRepair': 'Mitral repair (open)', 'pfa': 'Ablation (PFA)', 'watchman': 'Watchman plug', 'pacemaker2': 'Two-chamber pacer'}
TOOL_SHORT = {'needle': 'Drain needle', 'needleHolder': 'Needle holder', 'pacingWire': 'Pacing wire', 'transseptal': 'Transseptal', 'leadless': 'Leadless pacer', 'pads': 'Pads', 'prosthesis': 'Surgical valve', 'ring': 'Mitral ring', 'watchman': 'Watchman plug', 'pfa': 'PFA catheter'}

STATE = '''(() => { const S = window.__sim, r = S.session.run, p = S.useApp.getState().proc, st = r && r.step;
  return { stage: S.useApp.getState().cs && S.useApp.getState().cs.stage, done: !!(r && r.done), i: r ? r.i : -1,
    kind: st ? st.kind : null, tool: st && st.tool || null, held: r ? r.tool : null, target: st && st.target || null,
    pt: st && st.kind === 'points' ? st.pts.find(q => !r.d.open.marks[q]) : null,
    ok: st && st.options ? st.options.find(o => o.ok).label : null, label: st && st.label || null,
    off: p ? p.offMm : null, tol: p ? p.tol : null, angle: r ? r.d.clip.angle : null,
    wrong: r ? r.wrong : 0, comp: r ? r.complications : 0, toolName: st && st.tool ? S.defs.tools[st.tool] : null }; })()'''

SETUP = """(() => {
  const dev = window.__iwer; const S = window.__sim;
  const ctl = (h) => dev.controllers[h], hand = (h) => dev.hands[h];
  const T = S.scene.position.constructor, Q = S.sim.root.quaternion.constructor;
  window.__vr = {
    mode: (m) => { dev.primaryInputMode = m; },
    pose: (h, p, q) => { const o = (dev.primaryInputMode === 'hand' ? hand(h) : ctl(h)); o.position.set(p[0], p[1], p[2]); if (q) o.quaternion.set(q[0], q[1], q[2], q[3]); },
    select: (h, v) => { if (dev.primaryInputMode === 'hand') hand(h).updatePinchValue(v); else ctl(h).updateButtonValue('trigger', v); },
    stick: (h, x, y) => ctl(h).updateAxes('thumbstick', x, y),
    aim: (name, h = 'right') => {
      let o = null; S.scene.traverse((c) => { if (c.name === name) { let vis = true; for (let p = c; p; p = p.parent) if (!p.visible) vis = false; if (vis) o = c; } });
      if (!o) return null; const w = new T(); o.getWorldPosition(w);
      const cp = h === 'right' ? new T(0.12, 1.32, -0.12) : new T(-0.12, 1.32, -0.12);
      const d = new T(w.x - cp.x, w.y - cp.y, w.z - cp.z).normalize(); const q = new Q().setFromUnitVectors(new T(0, 0, -1), d);
      window.__vr.pose(h, [cp.x, cp.y, cp.z], [q.x, q.y, q.z, q.w]); return [w.x, w.y, w.z];
    },
  };
})()"""

async def frames(pg, n):
    f0 = await pg.evaluate('window.__sim.world.frames')
    await pg.wait_for_function(f'window.__sim.world.frames >= {f0 + n}', timeout=300000)

async def click(pg, name, hand='right'):
    w = await pg.evaluate(f'window.__vr.aim({json.dumps(name)}, "{hand}")')
    if w is None: return False
    await frames(pg, 3)
    await pg.evaluate(f'window.__vr.select("{hand}", 1)'); await frames(pg, 2)
    await pg.evaluate(f'window.__vr.select("{hand}", 0)'); await frames(pg, 3)
    return True

async def hold(pg, name, until, limit=240, hand='right'):
    w = await pg.evaluate(f'window.__vr.aim({json.dumps(name)}, "{hand}")')
    if w is None: return False
    await frames(pg, 3)
    await pg.evaluate(f'window.__vr.select("{hand}", 1)')
    t0 = time.time()
    try:
        while time.time() - t0 < limit:
            await frames(pg, 1)
            if await until(): return True
        return False
    finally:
        await pg.evaluate(f'window.__vr.select("{hand}", 0)'); await frames(pg, 2)

OFF = '(() => { const r = window.__sim.session.run; if (!r || !r.step) return null; const c = r.ctx(r.step), t = r.tipInfo(); return c && t && t.route === c.route ? t.offMm : null; })()'

async def stick_until(pg, y, until, limit=240, pulse=False):
    # pulse: tilt the stick for one frame at a time (fine positioning at the emulator's low frame rate)
    t0 = time.time()
    await pg.evaluate(f'window.__vr.stick("left", 0, {y})')
    try:
        while time.time() - t0 < limit:
            await frames(pg, 1)
            if pulse: await pg.evaluate('window.__vr.stick("left", 0, 0)'); await frames(pg, 1)
            if await until(): return True
            if pulse: await pg.evaluate(f'window.__vr.stick("left", 0, {y})')
        return False
    finally:
        await pg.evaluate('window.__vr.stick("left", 0, 0)'); await frames(pg, 2)

async def run_proc(pg, proc, log):
    hands = MODE == 'hand'
    await pg.evaluate("window.__sim.useApp.getState().setSpace('heart')")
    await pg.wait_for_function('window.__sim.world.transition > 0.99', timeout=300000)
    # open the Training tab and start the procedure from the panel
    if await pg.evaluate("!window.__sim.useApp.getState().proc"):
        await click(pg, 'vr-button:Training')
        ok = await click(pg, 'vr-button:' + SHORT[proc])
        if not ok: log(f'{proc}: no panel button'); return None
    t0 = time.time(); last = None; same = 0; shot = False; tray_picks = 0
    while time.time() - t0 < 1500:
        s = await pg.evaluate(STATE)
        if s['done'] or s['stage'] == 'done': break
        key = (s['i'], s['kind'], s['held']); same = same + 1 if key == last else 0; last = key
        if same > 60: log(f'{proc}: stuck at {key} {s}'); break
        if s['tool'] and s['held'] != s['tool']:
            # the 3D instrument tray first; the panel button if the tray slot did not take it
            await click(pg, 'tray3d:' + s['tool'])
            if (await pg.evaluate('window.__sim.session.run.tool')) == s['tool']: tray_picks += 1; continue
            await click(pg, 'vr-button:' + TOOL_SHORT.get(s['tool'], s['toolName'])); continue
        k = s['kind']
        if k in ('target', 'points'): await click(pg, 'target:' + (s['target'] or s['pt'])); continue
        if k == 'choice': await click(pg, 'vr-button:' + s['ok']); continue
        if k == 'rotate':
            a = s['angle']
            if abs(a) > 8:
                async def ok():
                    return abs(await pg.evaluate('window.__sim.session.run.d.clip.angle')) <= 6
                await hold(pg, 'vr-button:' + ('Turn ◀' if a > 0 else 'Turn ▶'), ok); continue
            await click(pg, 'vr-button:' + s['label']); continue
        if k == 'reach':
            i0 = s['i']
            async def moved():
                return (await pg.evaluate('window.__sim.session.run.i')) != i0
            if hands: await hold(pg, 'vr-button:Push', moved)
            else: await stick_until(pg, -1, moved)
            continue
        off, tol = s['off'], s['tol']
        if off is not None and tol is not None and abs(off) > tol * 0.5:
            fine = abs(off) < 14
            async def close():
                q = await pg.evaluate(OFF)
                return q is None or abs(q) <= tol * 0.4 or (q > 0) != (off > 0) or (not fine and abs(q) < 10)
            if hands: await hold(pg, 'vr-button:' + (('Fine +' if fine else 'Push') if off < 0 else ('Fine −' if fine else 'Pull')), close)
            else: await stick_until(pg, (-0.4 if fine else -1) if off < 0 else (0.4 if fine else 1), close, pulse=fine)
            continue
        if k == 'place': await frames(pg, 3); continue
        if k == 'press':
            if not shot: await pg.screenshot(path=f'{OUT}/vr_{MODE}_{proc}.png'); shot = True
            await click(pg, 'vr-button:' + s['label']); continue
        if k == 'hold':
            i0 = s['i']
            async def full():
                g = await pg.evaluate('(() => { const p = window.__sim.useApp.getState().proc; return p ? [p.gauge ? p.gauge.value : 1, p.i, p.kind] : [1, -1, null]; })()')
                return g[1] != i0 or g[2] != 'hold' or g[0] >= 1.02
            await hold(pg, 'vr-button:' + s['label'], full)
            continue
        await frames(pg, 2)
    await frames(pg, 4)
    s = await pg.evaluate(STATE)
    res = dict(mode=MODE, proc=proc, done=s['done'], stage=s['stage'], wrong=s['wrong'], complications=s['comp'], tray_picks=tray_picks, seconds=round(time.time() - t0))
    log(json.dumps(res))
    await pg.screenshot(path=f'{OUT}/vr_{MODE}_{proc}_done.png')
    await click(pg, 'vr-button:Exit training')
    await frames(pg, 3)
    return res

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width': 1100, 'height': 700})
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        await pg.goto(URL)
        await pg.wait_for_function('window.__sim && window.__sim.world.body && window.__iwer && window.__sim.proc', timeout=240000)
        if not await pg.evaluate("window.__sim.useApp.getState().landingStill"): await frames(pg, 5)  # the landing pauses its render loop (still picture) on slow renderers
        await pg.keyboard.press('Enter'); await pg.wait_for_timeout(2500)  # the landing page has no buttons: Enter opens the simulator, whose top bar has Enter VR
        await pg.get_by_role('button', name='Enter VR').first.click()
        await pg.wait_for_function('window.__sim.useApp.getState().xr === true', timeout=60000)
        await pg.evaluate(SETUP)
        if MODE == 'hand': await pg.evaluate("window.__vr.mode('hand')")
        await pg.evaluate("window.__vr.pose('left', [-0.25, 1.05, -0.3], [0, 0, 0, 1])")
        await frames(pg, 5)
        out = []
        for proc in PROCS:
            r = await run_proc(pg, proc, lambda m: print(m, flush=True))
            out.append(r)
        print('page errors:', errs[:5] or 'none', flush=True)
        ok = all(r and r['done'] and r['wrong'] == 0 and r['complications'] == 0 for r in out) and not errs
        print('ALL PASS' if ok else 'FAILURES', flush=True)
        await b.close()

asyncio.run(main())
