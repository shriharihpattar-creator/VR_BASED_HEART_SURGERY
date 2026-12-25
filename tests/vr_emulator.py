# Drives Meta's WebXR emulator (IWER, Quest 3 profile) through the VR core: enter VR, grab, press, teleport, snap-turn.
# Emulator results are not headset results: frame rate, comfort, hand tracking and haptics need the real Quest.
import asyncio, sys, json, os, math
# Comfort settings under test (defaults: 30° snap, standing): SNAP=45 SEATED=0.4 python3 tests/vr_emulator.py
SNAP = int(os.environ.get('SNAP', '30')); SEATED = float(os.environ.get('SEATED', '0'))
from playwright.async_api import async_playwright
URL = 'http://localhost:4173/?emulate'
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp'
results = []
def check(name, ok, detail=''):
    results.append((name, bool(ok), detail)); print(('PASS' if ok else 'FAIL'), name, detail)

async def frames(pg, n):
    f0 = await pg.evaluate('window.__sim.world.frames')
    await pg.wait_for_function(f'window.__sim.world.frames >= {f0 + n}', timeout=300000)

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width': 1280, 'height': 800})
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        await pg.add_init_script(f"try {{ localStorage.setItem('cv.comfort', JSON.stringify({{ vignette: 'on', seated: {'true' if SEATED else 'false'}, seatedOffset: {SEATED or 0.4}, snapDeg: {SNAP}, perfOverlay: false }})); }} catch (e) {{}}")
        await pg.goto(URL)
        await pg.wait_for_function('window.__sim && window.__sim.world.body && window.__iwer', timeout=240000)
        # the landing page shows a still picture (render loop paused) when frames are slow, as on this software renderer; the loop resumes in VR
        if not await pg.evaluate("window.__sim.useApp.getState().landingStill"): await frames(pg, 5)
        await pg.keyboard.press('Enter'); await pg.wait_for_timeout(2500)  # the landing page has no buttons: Enter opens the simulator, whose top bar has Enter VR
        btn = pg.get_by_role('button', name='Enter VR').first
        await btn.click()
        await pg.wait_for_function('window.__sim.useApp.getState().xr === true', timeout=60000)
        check('enter VR', True)
        # drive the emulated Quest directly (no on-screen emulator UI is installed)
        await pg.evaluate("""(() => {
          const dev = window.__iwer; const c = (d) => d === 'controller-left' ? dev.controllers.left : dev.controllers.right;
          window.__vr = {
            pose: (d, p, q) => { const o = c(d); o.position.set(p[0], p[1], p[2]); if (q) o.quaternion.set(q[0], q[1], q[2], q[3]); },
            button: (d, index, value) => c(d).updateButtonValue(['trigger', 'squeeze'][index], value),
            stick: (d, x, y) => c(d).updateAxes('thumbstick', x, y),
          };
        })()""")
        await pg.wait_for_timeout(3000)
        await pg.screenshot(path=f'{OUT}/vr_body.png')
        # heart space
        await pg.evaluate("window.__sim.useApp.getState().setSpace('heart')")
        vmax = 0.0
        for _ in range(3000):
            lv, tr = await pg.evaluate('[(window.__comfort || {}).level || 0, window.__sim.world.transition]')
            vmax = max(vmax, lv)
            if tr > 0.99: break
            await pg.wait_for_timeout(30)
        check('comfort vignette during the guided move', vmax > 0.3, f'peak level {vmax:.2f}')
        oy = await pg.evaluate("window.__sim.vrOrigin.obj.position.y")
        check('seated height' if SEATED else 'standing height', abs(oy - SEATED) < 1e-6, f'origin y {oy:.2f} m')
        await frames(pg, 3)
        await pg.screenshot(path=f'{OUT}/vr_heart.png')
        # --- grab: put the right controller inside the heart, squeeze, move, release
        before = await pg.evaluate("window.__sim.sim.root.position.toArray()")
        await pg.evaluate("(() => { const p = window.__sim.sim.root.position; return window.__vr.pose('controller-right', [p.x, p.y, p.z], [0,0,0,1]); })()")
        await frames(pg, 3)
        await pg.evaluate("window.__vr.button('controller-right', 1, 1)")
        await frames(pg, 3)
        for k in range(6):
            await pg.evaluate(f"(() => {{ const p = window.__sim.sim.root.position; return window.__vr.pose('controller-right', [{-0.0} + 0.03 * {k + 1}, 1.28 + 0.01 * {k + 1}, -0.7]); }})()")
            await frames(pg, 2)
        after = await pg.evaluate("window.__sim.sim.root.position.toArray()")
        await pg.evaluate("window.__vr.button('controller-right', 1, 0)")
        dx = after[0] - before[0]
        check('grab moves the heart', dx > 0.1, f'heart moved {dx:.3f} m in x')
        # --- two-hand resize
        s0 = await pg.evaluate("window.__sim.sim.root.scale.x")
        await pg.evaluate("(async () => { const p = window.__sim.sim.root.position; await window.__vr.pose('controller-left', [p.x - 0.05, p.y, p.z], [0,0,0,1]); await window.__vr.pose('controller-right', [p.x + 0.05, p.y, p.z], [0,0,0,1]); })()")
        await frames(pg, 3)
        await pg.evaluate("(async () => { await window.__vr.button('controller-left', 1, 1); await window.__vr.button('controller-right', 1, 1); })()")
        await frames(pg, 3)
        for k in range(6):
            await pg.evaluate(f"(async () => {{ const p = window.__sim.sim.root.position; await window.__vr.pose('controller-left', [p.x - 0.05 - 0.025 * {k + 1}, p.y, p.z]); await window.__vr.pose('controller-right', [p.x + 0.05 + 0.025 * {k + 1}, p.y, p.z]); }})()")
            await frames(pg, 2)
        s1 = await pg.evaluate("window.__sim.sim.root.scale.x")
        await pg.evaluate("(async () => { await window.__vr.button('controller-left', 1, 0); await window.__vr.button('controller-right', 1, 0); })()")
        check('two-hand resize', s1 > s0 * 1.3, f'scale {s0:.3f} -> {s1:.3f}')
        await pg.evaluate("window.__sim.bus.emit({ type: 'resetView' })")
        await frames(pg, 5)
        # --- press a panel button with the controller ray (trigger)
        x0 = await pg.evaluate("window.__sim.useApp.getState().view.xray")
        aim = """(name) => { const sc = window.__sim.scene; let o = null; sc.traverse((c) => { if (c.name === name && c.visible) o = c; });
            if (!o) return null; const T = o.position.constructor; const w = new T(); o.getWorldPosition(w);
            const cp = new T(0.15, 1.35, -0.15); const og = window.__sim.vrOrigin.obj.position;  // the pose is relative to the XR origin (raised when seated)
            const d = new T(w.x - cp.x - og.x, w.y - cp.y - og.y, w.z - cp.z - og.z).normalize();
            const Q = window.__sim.sim.root.quaternion.constructor; const q = new Q().setFromUnitVectors(new T(0,0,-1), d);
            window.__vr.pose('controller-right', [cp.x, cp.y, cp.z], [q.x, q.y, q.z, q.w]); return [w.x, w.y, w.z]; }"""
        where = await pg.evaluate(f"({aim})('vr-button:X-ray')")
        await frames(pg, 5)
        print('vrlog', await pg.evaluate("(window.__vrLog || []).slice(-4)"))
        await pg.evaluate("window.__vr.button('controller-right', 0, 1)")
        await frames(pg, 3)
        await pg.evaluate("window.__vr.button('controller-right', 0, 0)")
        await frames(pg, 4)
        x1 = await pg.evaluate("window.__sim.useApp.getState().view.xray")
        check('panel button press (X-ray)', where is not None and x1 != x0, f'button at {where}, xray {x0} -> {x1}')
        await pg.screenshot(path=f'{OUT}/vr_panel.png')
        # --- slice in VR: starts as the four-chamber view fixed to the heart; echo views and Cut +/- from the panel
        async def press(name):
            w = await pg.evaluate(f"({aim})('vr-button:{name}')")
            await frames(pg, 4); await pg.evaluate("window.__vr.button('controller-right', 0, 1)"); await frames(pg, 3)
            await pg.evaluate("window.__vr.button('controller-right', 0, 0)"); await frames(pg, 4)
            return w
        await press('X-ray')   # X-ray back off
        await press('Slice')
        s_a = await pg.evaluate("(() => { const s = window.__sim.useApp.getState(); return [s.view.slice, s.sliceView, !!window.__sim.sim.slicePreset]; })()")
        await press('Long axis'); await frames(pg, 30)
        await press('Cut +')
        s_b = await pg.evaluate("(() => { const s = window.__sim.useApp.getState(); return [s.sliceView, s.sliceMm]; })()")
        await pg.screenshot(path=f'{OUT}/vr_slice.png')
        check('VR slice: echo views and Cut +', s_a == [True, 'a4c', True] and s_b[0] == 'plax' and s_b[1] > 0, f'{s_a} then {s_b}')
        await press('Slice')
        # --- teleport: right stick forward while pointing at the floor, then release
        o0 = await pg.evaluate("window.__sim.vrOrigin.obj.position.toArray()")
        await pg.evaluate("(() => { const a = -0.7; window.__vr.pose('controller-right', [0.15, 1.3, -0.2], [Math.sin(a/2), 0, 0, Math.cos(a/2)]); })()")
        await frames(pg, 4)
        await pg.evaluate("window.__vr.button('controller-right', 0, 1)")
        await frames(pg, 3)
        await pg.evaluate("window.__vr.button('controller-right', 0, 0)")
        await frames(pg, 5)
        o1 = await pg.evaluate("window.__sim.vrOrigin.obj.position.toArray()")
        print('vrlog', await pg.evaluate("(window.__vrLog || []).slice(-6)"))
        moved = ((o1[0]-o0[0])**2 + (o1[2]-o0[2])**2) ** 0.5
        check('teleport', moved > 0.3, f'origin moved {moved:.2f} m to {[round(v,2) for v in o1]}')
        # --- snap turn (comfort setting)
        r0 = await pg.evaluate("window.__sim.vrOrigin.obj.rotation.y")
        await pg.evaluate("window.__vr.stick('controller-right', 1, 0)")
        await frames(pg, 4)
        await pg.evaluate("window.__vr.stick('controller-right', 0, 0)")
        await frames(pg, 3)
        r1 = await pg.evaluate("window.__sim.vrOrigin.obj.rotation.y")
        check(f'snap turn {SNAP}°', abs(abs(r1 - r0) - math.radians(SNAP)) < 0.05, f'{math.degrees(r1 - r0):.1f}°')
        await pg.screenshot(path=f'{OUT}/vr_after.png')
        check('no page errors', not [e for e in errs if 'favicon' not in e], '; '.join(errs[:3]))
        await b.close()
    print(json.dumps([[n, ok] for n, ok, _ in results]))
asyncio.run(main())
