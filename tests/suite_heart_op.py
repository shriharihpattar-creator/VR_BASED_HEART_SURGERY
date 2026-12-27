# Heart-operation E2E (needs `npx vite preview --port 4173`): practice pad incision, then the guided mitral valve repair
# practice in the patient: open the chest with the instruments (skin, down to the breastbone, spread, pericardium) →
# open the left atrium → identify the mitral valve (two wrong choices first → the surgeon demonstrates)
# → forceps on the back flap → three stitches (entry → exit motion) → ring → cut → saline test → report.
# The CPU renderer draws about one frame a second, so moves wait between points.
import asyncio, sys, math
from playwright.async_api import async_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:4173/'
res = {}
def check(n, ok, d=''): res[n] = bool(ok); print(('PASS' if ok else 'FAIL'), n, d, flush=True)
async def wait_js(pg, expr, timeout=240000):
    for _ in range(int(timeout / 250)):
        try:
            if await pg.evaluate(expr): return True
        except Exception: pass
        await pg.wait_for_timeout(250)
    raise TimeoutError(expr)
async def settle(pg):
    last = None
    for _ in range(60):
        e = await pg.evaluate('window.__suite.stats().eye')
        if e == last: return
        last = e; await pg.wait_for_timeout(700)
async def tool_at(pg, tool):
    # the scrub nurse hands the instrument the step needs over: take it wherever it is once it has stopped moving
    last = None
    for _ in range(40):
        p = await pg.evaluate(f"window.__suite.objectPos('instrument-{tool}')")
        if last and max(abs(a - b) for a, b in zip(p, last)) < 0.002: return p
        last = p; await pg.wait_for_timeout(700)
    return last
async def drag(pg, slot, pts):
    await settle(pg)
    if isinstance(slot, str): slot = await tool_at(pg, slot)
    sx, sy = await pg.evaluate(f'window.__suite.project({slot[0]},{slot[1]},{slot[2]})')
    await pg.mouse.move(sx, sy); await pg.mouse.down(); await pg.wait_for_timeout(1500)
    for p in pts:
        px, py = await pg.evaluate(f'window.__suite.project({p[0]},{p[1]},{p[2]})')
        await pg.mouse.move(px, py, steps=6); await pg.wait_for_timeout(1200)
    await pg.mouse.up(); await pg.wait_for_timeout(1500)
async def click_at(pg, p):
    px, py = await pg.evaluate(f'window.__suite.project({p[0]},{p[1]},{p[2]})')
    await pg.mouse.click(px, py); await pg.wait_for_timeout(1500)
STEPS = "window.__suite.useSuite.getState().events.filter(e => e.type === 'skills.step').map(e => e.payload.step)"
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width': 1100, 'height': 680}); pg.set_default_timeout(150000); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        await pg.goto(BASE + '?seed=3#suite')
        await wait_js(pg, '!!(window.__suite && window.__suite.project && window.__suite.useSuite)')
        await pg.get_by_role('button', name='Enter the theatre').click(); await pg.wait_for_timeout(4000)
        await pg.get_by_role('button', name='Skip preparation').click()
        await pg.get_by_role('button', name='Surgical instruments').click(); await pg.wait_for_timeout(2500)
        z = -0.22; y0 = 0.995; pad = 1.021
        await drag(pg, 'scalpel', [(-0.075, pad, z), (-0.03, pad, z), (0.03, pad, z), (0.075, pad, z)])
        cut = await pg.evaluate("document.body.innerText.match(/Incision \\d+%/)?.[0]")
        check('pad_incision', cut and int(cut.split()[1][:-1]) >= 85, str(cut))
        await pg.get_by_role('button', name='Heart operation').click(); await pg.wait_for_timeout(2500)
        await pg.get_by_role('button', name='Skip the time-out').click(); await pg.wait_for_timeout(800)
        # the chest is opened with the instruments, layer by layer
        cp = lambda n, u=0.5: pg.evaluate(f"window.__suite.chestPoint('{n}', {u})")
        U = (0, 0.25, 0.5, 0.75, 1)
        await drag(pg, 'scalpel', [await cp('skin', u) for u in U])
        await drag(pg, 'diathermy', [await cp('deep', u) for u in U])
        await drag(pg, 'retractor', [await cp('spread')])
        await drag(pg, 'forceps', [await cp('phold')])
        await drag(pg, 'scissors', [await cp('peri', u) for u in U])
        lvl = await pg.evaluate('window.__suite.useAnatomy.getState().level')
        st = await pg.evaluate(STEPS)
        check('chest_opened_with_instruments', lvl == 4 and len([x for x in st if 'heart:' in x]) == 5, f'level {lvl} {st}')
        await settle(pg)
        await drag(pg, 'retractor', [tuple(await pg.evaluate('window.__suite.heartPoint(0, 0, 0)'))])
        await pg.wait_for_timeout(2500)
        st = await pg.evaluate(STEPS)
        check('atrium_opened', any('opened the left atrium' in s for s in st), str(st[-1:]))
        hp = lambda x, y, zz: pg.evaluate(f'window.__suite.heartPoint({x},{y},{zz})')
        M = (0.0059 * 0.125, -0.0402 * 0.125, -0.2328 * 0.125)
        LA = (-0.0069 * 0.125, 0.1512 * 0.125, -0.2199 * 0.125)
        await settle(pg)
        for _ in range(2): await click_at(pg, await hp(*LA))
        ev = await pg.evaluate("window.__suite.useSuite.getState().events.filter(e => e.type === 'skills.error' || e.type === 'skills.demo').map(e => e.type + ':' + (e.payload.kind || e.payload.step))")
        check('wrong_choice_logged_and_demo', any(e.startswith('skills.error') for e in ev) and any(e.startswith('skills.demo') for e in ev), str(ev))
        await pg.wait_for_timeout(4500)   # let the demonstration finish
        await click_at(pg, await hp(*M))
        st = await pg.evaluate(STEPS)
        check('mitral_identified', any('identified the mitral valve' in s for s in st), str(st[-2:]))
        await drag(pg, 'forceps', [await hp(M[0], M[1] - 0.009, M[2] + 0.002)])
        dirs = [(math.cos(math.radians(a)), math.sin(math.radians(a))) for a in (90, 210, 330)]
        ent = [await hp(M[0] + 0.019 * c, M[1] + 0.019 * s_, M[2]) for c, s_ in dirs]
        ext = [await hp(M[0] + 0.007 * c, M[1] + 0.007 * s_, M[2]) for c, s_ in dirs]
        await drag(pg, 'needleHolder', [ent[0], ext[0], ent[1], ext[1], ent[2], ext[2]])
        await drag(pg, 'ring', [await hp(*M)])
        # the simulated complication starts when the ring is seated: atrial fibrillation on the monitor
        await wait_js(pg, "window.__suite.useSuite.getState().events.some(e => e.type === 'complication' && e.payload.phase === 'start')", 30000)
        await pg.wait_for_timeout(6000)
        rhythm = await pg.evaluate("window.__suite.useSuite.getState().vitals?.rhythm || ''")
        check('complication_on_monitor', 'fibrillation' in rhythm.lower(), rhythm)
        await pg.keyboard.press('m'); await pg.wait_for_timeout(1500)
        ack = await pg.evaluate("window.__suite.useSuite.getState().events.some(e => e.type === 'complication' && e.payload.phase === 'ack')")
        check('complication_acknowledged', ack)
        if len(sys.argv) > 2:
            import base64
            await pg.wait_for_timeout(3000)
            d = await pg.evaluate("window.__suite.snap([-0.3, 1.6, 0.9], [-1.1, 1.1, -0.1], 50)")
            open(sys.argv[2] + '/anaes_treat.jpg', 'wb').write(base64.b64decode(d.split(',')[1]))
        await drag(pg, 'scissors', [ent[0]])
        await settle(pg)
        await pg.get_by_role('button', name='Test the valve').click(); await pg.wait_for_timeout(1500)
        st = await pg.evaluate(STEPS)
        hs = [x for x in st if x.startswith('heart:')]
        check('heart_all_steps', len(hs) == 14, str(hs))
        await pg.screenshot(path='/tmp/skills/h2_done.png')
        await pg.get_by_role('button', name='Finish', exact=True).click()
        await wait_js(pg, "window.__suite.useSuite.getState().stage === 'REPORT'")
        fb = await pg.evaluate("window.__suite.useSuite.getState().report.feedback.join(' | ')")
        check('report_heart', '14 of 14 steps done' in fb and 'demonstrated' in fb and 'Simulated complication' in fb, fb[-400:])
        txt = await pg.evaluate("document.body.innerText")
        check('report_sections', all(x in txt for x in ['Training assessment', 'Completed tasks', 'Missed tasks', 'Simulated complications', 'Review your mistakes', 'Session replay', 'Educational simulation results — not clinically validated.']))
        await pg.get_by_role('button', name='Replay from here').first.click(); await pg.wait_for_timeout(1500)
        v = await pg.evaluate("Number(document.querySelector('input[aria-label=\"Replay time\"]').value)")
        check('replay_jumps_to_mistake', v > 0, str(v))
        await pg.screenshot(path='/tmp/skills/report.png', full_page=False)
        check('no_console_errors', not errs, str(errs[:3]))
        await b.close()
    print('ALL PASS' if all(res.values()) else 'SOME FAIL')
asyncio.run(main())
