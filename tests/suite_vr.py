# The theatre in VR (Meta's emulator, IWER; not a headset): from the landing page's button, into VR, straight to the
# operation with the ray, an instrument taken from the nurse by hand, and the marked places cut by touching them.
import asyncio, sys
from playwright.async_api import async_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:4177/'
SHOTS = sys.argv[2] if len(sys.argv) > 2 else None
res = {}
def check(n, ok, d=''): res[n] = bool(ok); print('PASS' if ok else 'FAIL', n, d, flush=True)
HELP = """
window.__vr = {
  // world point → the emulator's session space (undo the origin's place and turn)
  put(hand, w, dir) { const o = window.__suite.xrOrigin(), V = o.position.constructor, Q = o.quaternion.constructor; o.updateMatrixWorld(true); const c = window.__iwer.controllers[hand], p = o.worldToLocal(new V(...w)); c.position.set(p.x, p.y, p.z);
    if (dir) { const d = new V(...dir).normalize().applyQuaternion(o.quaternion.clone().invert()); const q = new Q().setFromUnitVectors(new V(0, 0, -1), d); c.quaternion.set(q.x, q.y, q.z, q.w); } },
  aim(name) { const b = window.__suite.scene.getObjectByName(name); if (!b) return false; const V = b.position.constructor, t = b.getWorldPosition(new V()), e = window.__suite.stats().eye, f = new V(e[0], e[1] - 0.25, e[2]), d = t.clone().sub(f); window.__vr.put('right', f.toArray(), d.toArray()); return true; },
  btn(v) { window.__iwer.controllers.right.updateButtonValue('trigger', v); },
};"""
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width': 900, 'height': 640}); pg.set_default_timeout(200000)
        errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:300]))
        await pg.goto(BASE + '?emulate'); await pg.wait_for_function('window.__sim && window.__iwer')
        await pg.get_by_role('button', name='Enter the operating theatre').first.click()
        await pg.wait_for_function("window.__suite && window.__suite.xrOrigin && document.querySelector('[data-testid=curtain]').classList.contains('opacity-0')")
        check('landing_button_opens_the_theatre', await pg.evaluate("location.hash") == '#suite')
        await pg.get_by_role('button', name='Enter in VR').click(); await pg.wait_for_function('window.__iwer.controllers && window.__iwer.controllers.right && window.__suite.scene.getObjectByName("hand-right")'); await pg.wait_for_timeout(5000)
        await pg.evaluate(HELP)
        async def press(name):
            await pg.wait_for_function('(n) => !!window.__suite.scene.getObjectByName(n)', arg=name)
            await pg.evaluate('(n) => window.__vr.aim(n)', name); await pg.wait_for_timeout(4000); await pg.evaluate('window.__vr.btn(1)'); await pg.wait_for_timeout(2500); await pg.evaluate('window.__vr.btn(0)'); await pg.wait_for_timeout(3000)
        await press('xr-operate')
        await pg.wait_for_function('window.__sim && window.__sim.useApp.getState().station && window.__sim.sim.root.position.x > 0.3'); await pg.wait_for_timeout(9000)
        e = await pg.evaluate('window.__suite.stats().eye'); check('vr_button_to_the_heart', abs(e[0] - 0.52) < 0.06 and abs(e[2] + 0.33) < 0.06, str(e))
        if SHOTS: await pg.screenshot(path=SHOTS + '/v1.jpg', type='jpeg', quality=88)
        await press('vr-button:AVR' if await pg.evaluate("!!window.__suite.scene.getObjectByName('vr-button:AVR')") else await pg.evaluate("(() => { let n = ''; window.__suite.scene.traverse((o) => { if (/^vr-button:.*replacement/i.test(o.name)) n = o.name; }); return n; })()"))
        ok = await pg.evaluate("window.__sim.useApp.getState().proc?.id"); check('vr_operation_started', ok == 'avr', str(ok))
        for _ in range(2): await pg.evaluate('window.__sim.useApp.getState().pressAction()'); await pg.wait_for_timeout(1500)
        await pg.wait_for_function("window.__suite.scene.getObjectByName('nurse-tool').visible"); await pg.wait_for_timeout(3000)
        if SHOTS: await pg.screenshot(path=SHOTS + '/v2.jpg', type='jpeg', quality=88)
        await pg.evaluate("(() => { const n = window.__suite.teamCue.nurseHand; window.__vr.put('right', [n.x, n.y, n.z], [-0.4, -0.2, -0.8]); })()"); await pg.wait_for_timeout(5000)
        h = await pg.evaluate('window.__sim.useApp.getState().proc.held'); check('vr_takes_the_scissors_from_the_nurse', h == 'scissors', str(h))
        i0 = await pg.evaluate('window.__sim.useApp.getState().proc.i')
        for k in range(14):
            # bring the tip to the marker: move the hand by the difference
            await pg.evaluate("""(() => { const s = window.__suite.scene, g = s.getObjectByName('held-tool'), m = s.getObjectByName('step-marker'), o = window.__suite.xrOrigin(), V = g.position.constructor, c = window.__iwer.controllers.right, d = m.getWorldPosition(new V()).sub(g.getWorldPosition(new V())).applyQuaternion(o.quaternion.clone().invert()); c.position.set(c.position.x + d.x, c.position.y + d.y, c.position.z + d.z); })()""")
            await pg.wait_for_timeout(2500)
            if k == 2 and SHOTS: await pg.screenshot(path=SHOTS + '/v3.jpg', type='jpeg', quality=88)
            if await pg.evaluate('window.__sim.useApp.getState().proc.i') > i0: break
        st = await pg.evaluate('(() => { const p = window.__sim.useApp.getState().proc; return [p.i, p.ptsLeft, p.wrong]; })()'); check('vr_cuts_by_touching_the_marks', st[0] == i0 + 1 and st[2] == 0, str(st))
        check('no_page_errors', not errs, str(errs[:3])); print('ALL PASS' if all(res.values()) else 'SOME FAILED'); await b.close()
asyncio.run(main())
