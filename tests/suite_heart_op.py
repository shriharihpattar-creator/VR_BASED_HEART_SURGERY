import asyncio, sys
from playwright.async_api import async_playwright
BASE = 'http://localhost:4173/'  # npx vite preview --port 4173
res = {}
def check(n, ok, d=''): res[n] = bool(ok); print(('PASS' if ok else 'FAIL'), n, d, flush=True)
async def wait_js(pg, expr, timeout=240000):
    for _ in range(int(timeout / 250)):
        try:
            if await pg.evaluate(expr): return True
        except Exception: pass
        await pg.wait_for_timeout(250)
    raise TimeoutError(expr)
# heart-local points → world via the heart fx group's matrix (instruments group child 'heartFx' is not named; compute via examHeart root)
W = "(lx,ly,lz) => { const r = window.__heartRoot(); const v = new window.__THREE.Vector3(lx,ly,lz); r.updateMatrixWorld(); v.applyMatrix4(r.matrixWorld); return [v.x,v.y,v.z]; }"
async def drag(pg, slot, pts):
    sx, sy = await pg.evaluate(f'window.__suite.project({slot[0]},{slot[1]},{slot[2]})')
    await pg.mouse.move(sx, sy); await pg.mouse.down(); await pg.wait_for_timeout(120)
    for p in pts:
        px, py = await pg.evaluate(f'window.__suite.project({p[0]},{p[1]},{p[2]})')
        await pg.mouse.move(px, py, steps=6); await pg.wait_for_timeout(120)
    await pg.mouse.up(); await pg.wait_for_timeout(300)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width': 1366, 'height': 820}); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        await pg.goto(BASE + '?seed=3#suite')
        await wait_js(pg, '!!(window.__suite && window.__suite.project && window.__suite.useSuite)')
        await pg.get_by_role('button', name='Enter the theatre').click(); await pg.wait_for_timeout(4000)
        await pg.get_by_role('button', name='Continue').click()
        await pg.get_by_role('button', name='Surgical instruments').click(); await pg.wait_for_timeout(2500)
        # fast single-stroke incision (jump) now cuts the whole line
        z = -0.22; y0 = 0.995; pad = 1.021
        await drag(pg, (-0.24, y0, z), [(-0.075, pad, z), (0.075, pad, z)])
        cut = await pg.evaluate("document.body.innerText.match(/Incision \\d+%/)?.[0]")
        check('fast_stroke_incision', cut and int(cut.split()[1][:-1]) >= 85, str(cut))
        await pg.get_by_role('button', name='Heart operation').click(); await pg.wait_for_timeout(2500)
        await pg.screenshot(path='/tmp/skills/h0.png')
        # find world positions of the heart and the marks from the scene
        info = await pg.evaluate("""(() => { const sc = window.__suite; return null; })()""")
        # step 1: open the tank with the green button on its base (3D click), the panel button as a fallback
        bp = await pg.evaluate("window.__suite.objectPos('tank-open-button')")
        bx, by = await pg.evaluate(f'window.__suite.project({bp[0]},{bp[1]},{bp[2]})')
        await pg.mouse.click(bx, by); await pg.wait_for_timeout(600)
        st0 = await pg.evaluate("window.__suite.useSuite.getState().events.filter(e => e.type === 'skills.step').map(e => e.payload.step)")
        check('tank_button_3d', any('tank' in x for x in st0), str(st0))
        if not any('tank' in x for x in st0): await pg.get_by_role('button', name='Open the tank').click()
        await pg.wait_for_timeout(3000)
        await pg.screenshot(path='/tmp/skills/h_tank_open.png')
        hp = lambda x, y, zz: pg.evaluate(f'window.__suite.heartPoint({x},{y},{zz})')
        c0 = await hp(0, 0, 0)
        await drag(pg, (-0.14, y0, z), [c0])
        await pg.wait_for_timeout(1500)
        await pg.screenshot(path='/tmp/skills/h1_open.png')
        st = await pg.evaluate("window.__suite.useSuite.getState().events.filter(e => e.type === 'skills.step').map(e => e.payload.step)")
        check('heart_opened', any('opened' in s for s in st), str(st))
        import math
        M = (0.0059 * 0.125, -0.0402 * 0.125, -0.2328 * 0.125)
        marks = [await hp(M[0] + 0.012 * math.cos(math.radians(a)), M[1] + 0.012 * math.sin(math.radians(a)), M[2]) for a in (90, 210, 330)]
        mit = await hp(*M)
        await drag(pg, (0.14, y0, z), marks)
        await drag(pg, (0.19, y0, z), [mit])
        await drag(pg, (0.24, y0, z), [marks[0]])
        await pg.wait_for_timeout(500)
        st = await pg.evaluate("window.__suite.useSuite.getState().events.filter(e => e.type === 'skills.step').map(e => e.payload.step)")
        hs = [x for x in st if x.startswith('heart:')]
        check('heart_all_steps', len(hs) == 7, str(hs))
        await pg.screenshot(path='/tmp/skills/h2_done.png'); print('shot', flush=True)
        await pg.get_by_role('button', name='Finish', exact=True).click()
        await wait_js(pg, "window.__suite.useSuite.getState().stage === 'REPORT'")
        fb = await pg.evaluate("window.__suite.useSuite.getState().report.feedback.join(' | ')")
        check('report_heart', 'Heart operation' in fb, fb[-200:])
        check('no_console_errors', not errs, str(errs[:3]))
        await b.close()
    print('ALL PASS' if all(res.values()) else 'SOME FAIL')
asyncio.run(main())
