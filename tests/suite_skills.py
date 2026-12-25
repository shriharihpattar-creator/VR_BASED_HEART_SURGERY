# Run: python3 tests/suite_skills.py [xr]. Emulator results are not headset results.
# Instruments task E2E: desktop (drag instruments with the mouse through all 10 steps) + XR emulator (grip the scalpel).
import asyncio, sys
from playwright.async_api import async_playwright
BASE = 'http://localhost:4173/'  # npx vite preview --port 4173
res = {}
def check(n, ok, d=''): res[n] = bool(ok); print(('PASS' if ok else 'FAIL'), n, d, flush=True)
async def wait_js(pg, expr, timeout=120000):
    for _ in range(int(timeout / 250)):
        try:
            if await pg.evaluate(expr): return True
        except Exception: pass
        await pg.wait_for_timeout(250)
    raise TimeoutError(expr)
SK = "(() => { const s = window.__suite.useSuite.getState(); return { stage: s.stage, ev: s.events.filter(e => e.type.startsWith('skills')).map(e => e.type + ':' + (e.payload.step || e.payload.tool)) }; })()"
TRAY = (0, 0.985, -0.22)
async def drag_tool(pg, slot, path):
    sx, sy = await pg.evaluate(f'window.__suite.project({slot[0]},{slot[1]},{slot[2]})')
    await pg.mouse.move(sx, sy); await pg.mouse.down(); await pg.wait_for_timeout(120)
    for (x, y, z) in path:
        px, py = await pg.evaluate(f'window.__suite.project({x},{y},{z})')
        await pg.mouse.move(px, py, steps=4); await pg.wait_for_timeout(60)
    await pg.mouse.up(); await pg.wait_for_timeout(250)
async def desktop(b):
    pg = await b.new_page(viewport={'width': 1366, 'height': 820}); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    await pg.goto(BASE + '?seed=42#suite')
    await wait_js(pg, '!!(window.__suite && window.__suite.project && window.__suite.useSuite)')
    await pg.get_by_role('button', name='Enter the theatre').click()
    await wait_js(pg, "window.__suite.useSuite.getState().stage === 'TEAM_BRIEFING'")
    await pg.wait_for_timeout(3800)
    await pg.get_by_role('button', name='Continue').click()
    await pg.get_by_role('button', name='Surgical instruments').click()
    await wait_js(pg, "window.__suite.useSuite.getState().stage === 'SKILLS'")
    await pg.wait_for_timeout(2200)  # camera moves to the tray
    await pg.screenshot(path='/tmp/skills/d0_tray.png')
    pad = TRAY[1] + 0.036; z = TRAY[2]; y0 = TRAY[1] + 0.01
    # wrong instrument first (forceps), then scalpel along the line
    await drag_tool(pg, (-0.15, y0, z), [(-0.15, y0 + 0.05, z)])
    await drag_tool(pg, (-0.215, y0, z), [(-0.08 + i * 0.008, pad, z) for i in range(21)])
    await pg.screenshot(path='/tmp/skills/d1_incision.png')
    await drag_tool(pg, (-0.15, y0, z), [(0.0, pad, z + 0.004)])
    await drag_tool(pg, (0.15, y0, z), [(-0.045, pad, z), (0.0, pad, z), (0.045, pad, z)])
    await drag_tool(pg, (0.215, y0, z), [(0.0, pad, z)])
    await pg.wait_for_timeout(400)
    st = await pg.evaluate(SK)
    steps = [e for e in st['ev'] if e.startswith('skills.step')]
    check('desktop_all_steps', len(steps) == 6, str(steps))
    check('desktop_wrong_pick_logged', any(e == 'skills.pick:forceps' for e in st['ev'][:1]), str(st['ev'][:2]))
    sk = await pg.evaluate('(() => { const t = document.body.innerText; return t.includes("All steps done") })()')
    check('desktop_done_text', sk)
    await pg.screenshot(path='/tmp/skills/d2_done.png')
    await pg.get_by_role('button', name='Finish', exact=True).click()
    await wait_js(pg, "window.__suite.useSuite.getState().stage === 'REPORT'")
    fb = await pg.evaluate("window.__suite.useSuite.getState().report.feedback.join(' | ')")
    check('report_has_skills', '6 of 6 instrument actions' in fb, fb[:300])
    check('no_console_errors', not errs, str(errs[:3]))
    await pg.close()
async def xr(b):
    pg = await b.new_page(viewport={'width': 1100, 'height': 700}); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    await pg.goto(BASE + '?emulate&seed=7#suite')
    await wait_js(pg, '!!(window.__suite && window.__suite.useSuite && window.__iwer)', 180000)
    await pg.get_by_role('button', name='Enter the theatre').first.click(); await pg.wait_for_timeout(800)
    await pg.get_by_role('button', name='Continue').first.click(); await pg.wait_for_timeout(500)
    await pg.get_by_role('button', name='Surgical instruments').first.click(); await pg.wait_for_timeout(2500)
    check('xr_stage_skills', await pg.evaluate("window.__suite.useSuite.getState().stage") == 'SKILLS')
    await pg.get_by_role('button', name='Enter VR').first.click()
    await wait_js(pg, '!!(window.__iwer && window.__iwer.controllers && window.__iwer.controllers.right)', 60000)
    await pg.wait_for_timeout(2500)
    # XR origin at z = 0.45: the scalpel (world -0.215, 0.995, -0.22) is at (-0.215, 0.995, -0.67) in session space
    await pg.evaluate("window.__iwer.controllers.right.position.set(-0.215, 1.0, -0.67)"); await pg.wait_for_timeout(600)
    await pg.evaluate("window.__iwer.controllers.right.updateButtonValue('squeeze', 1)"); await pg.wait_for_timeout(600)
    await pg.evaluate("window.__iwer.controllers.right.position.set(-0.1, 1.15, -0.6)"); await pg.wait_for_timeout(800)
    held = await pg.evaluate("window.__suite.useSuite && (window.__skillsHeld ? window.__skillsHeld() : null)")
    ev1 = await pg.evaluate('window.__suite.useSuite.getState().events.filter(e => e.type.startsWith("skills.")).map(e => e.type + ":" + e.payload.tool + ":" + e.payload.hand)')
    await pg.screenshot(path='/tmp/skills/x1.png')
    await pg.evaluate("window.__iwer.controllers.right.updateButtonValue('squeeze', 0)"); await pg.wait_for_timeout(800)
    check('xr_grip_scalpel', 'skills.pick:scalpel:right' in ev1, str(ev1))
    check('xr_no_errors', not errs, str(errs[:3]))
    await pg.close()
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'])
        if 'xr' not in sys.argv:
            try: await desktop(b)
            except Exception as e: check('desktop_run', False, repr(e)[:300])
        try: await xr(b)
        except Exception as e: check('xr_run', False, repr(e)[:300])
        await b.close()
    print('ALL PASS' if all(res.values()) else 'SOME FAIL', flush=True)
asyncio.run(main())
