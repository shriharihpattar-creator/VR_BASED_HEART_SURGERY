# Chest-opening E2E (needs a preview server): in the examination the chest is opened layer by layer with the
# instruments from the tray: scalpel through the skin, scalpel down to the breastbone, retractor to spread it, forceps to
# lift the pericardium, scissors to open it. A cut away from the line is logged as a mistake. Then the heart is exposed.
# The CPU renderer draws about one frame a second, so moves wait between points.
import asyncio, sys
from playwright.async_api import async_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:4173/'
SHOTS = sys.argv[2] if len(sys.argv) > 2 else ''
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
LEVEL = 'window.__suite.useAnatomy.getState().level'
STEPS = "window.__suite.useSuite.getState().events.filter(e => e.type === 'skills.step').map(e => e.payload.step)"
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width': 1100, 'height': 680}); pg.set_default_timeout(150000); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        await pg.goto(BASE + '?seed=3#suite')
        await wait_js(pg, '!!(window.__suite && window.__suite.project && window.__suite.useSuite && window.__suite.chestPoint)')
        await pg.get_by_role('button', name='Enter the theatre').click(); await pg.wait_for_timeout(4000)
        await pg.get_by_role('button', name='Skip preparation').click()
        await pg.get_by_role('button', name='Start the examination').click(); await pg.wait_for_timeout(3000)
        # the WHO time-out comes first: the nurse holds nothing out until it is done; confirm the five items
        txt = await pg.evaluate("document.body.innerText")
        held_early = await pg.evaluate("window.__suite.objectPos('instrument-scalpel')")
        check('timeout_first', 'WHO Surgical Safety Checklist' in txt and held_early[1] < 1.05, str(held_early))
        for _ in range(5): await pg.get_by_role('button', name='Confirm', exact=True).click(); await pg.wait_for_timeout(700)
        await pg.wait_for_timeout(1500)
        to = await pg.evaluate("window.__suite.useSuite.getState().timeout")
        check('timeout_confirmed', to and to['done'] and not to['skipped'], str(to))
        txt = await pg.evaluate("document.body.innerText")
        check('step_text', 'Take the scalpel' in txt and 'Step 1 of 10' in txt, txt[txt.find('Open the chest'):][:160])
        z = -0.22; y0 = 0.995
        cp = lambda n, u=0.5: pg.evaluate(f"window.__suite.chestPoint('{n}', {u})")
        sk = [await cp('skin', u) for u in (0, 0.25, 0.5, 0.75, 1)]
        # a stroke away from the line first: a mistake, the skin stays closed
        off = [sk[1][0], sk[1][1], sk[1][2] + 0.035]; off2 = [sk[2][0], sk[2][1], sk[2][2] + 0.035]
        await drag(pg, 'scalpel', [off, off2] + sk)
        await settle(pg)
        if SHOTS: await pg.screenshot(path=f'{SHOTS}/chest1.jpg', type='jpeg', quality=85)
        ev = await pg.evaluate("window.__suite.useSuite.getState().events.filter(e => e.type === 'skills.error').map(e => e.payload.kind)")
        check('off_line_logged_once', len([e for e in ev if 'away from the line' in e]) == 1, str(ev))
        check('skin_cut_opens_layer_1', await pg.evaluate(LEVEL) == 1, str(await pg.evaluate(LEVEL)))
        dp = [await cp('deep', u) for u in (0, 0.25, 0.5, 0.75, 1)]
        await drag(pg, 'diathermy', dp)
        check('deep_cut_opens_layer_2', await pg.evaluate(LEVEL) == 2, str(await pg.evaluate(LEVEL)))
        if SHOTS: await pg.screenshot(path=f'{SHOTS}/chest2.jpg', type='jpeg', quality=85)
        await drag(pg, 'retractor', [await cp('spread')])
        check('retractor_opens_layer_3', await pg.evaluate(LEVEL) == 3, str(await pg.evaluate(LEVEL)))
        await settle(pg)
        if SHOTS: await pg.screenshot(path=f'{SHOTS}/chest3.jpg', type='jpeg', quality=85)
        await drag(pg, 'forceps', [await cp('phold')])
        st = await pg.evaluate(STEPS)
        check('forceps_lift_pericardium', any('lifted the pericardium' in s for s in st), str(st[-1:]))
        pp = [await cp('peri', u) for u in (0, 0.25, 0.5, 0.75, 1)]
        await drag(pg, 'scissors', pp)
        check('scissors_open_pericardium', await pg.evaluate(LEVEL) == 4, str(await pg.evaluate(LEVEL)))
        st = await pg.evaluate(STEPS)
        check('all_chest_steps_logged', len([s for s in st if s.startswith('chest:')]) == 5, str(st))
        await settle(pg); await pg.wait_for_timeout(2000)
        if SHOTS: await pg.screenshot(path=f'{SHOTS}/chest4.jpg', type='jpeg', quality=85)
        txt = await pg.evaluate("document.body.innerText")
        check('heart_exposed_text', 'Lift it out to examine it' in txt and 'Finish the examination' in txt)
        await pg.get_by_role('button', name='Finish the examination').click(); await pg.wait_for_timeout(3000)
        rep = await pg.evaluate("document.body.innerText")
        check('report_lists_chest_steps', 'Open the pericardium' in rep and 'Opening the chest with the instruments: 5 of 5' in rep and 'WHO time-out: 5 of 5' in rep, rep[:0])
        bad = [e for e in errs if 'WebGL' not in e and 'GPU' not in e]
        check('no_page_errors', not bad, str(bad[:3]))
        print('ALL PASS' if all(res.values()) else 'SOME FAILED')
        await b.close()
asyncio.run(main())
