# Preparation station E2E (needs `npx vite preview --port 4173`): Get ready → take the gloves too early (refused, logged)
# → cap, mask, hand rub, gown, gloves in order → scenario choice; the VR first-person look is updated; the report lists it.
import asyncio, sys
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
async def take(pg, item):
    await settle(pg)
    p = await pg.evaluate(f"window.__suite.objectPos('prep-{item}')")
    x, y = await pg.evaluate(f'window.__suite.project({p[0]},{p[1]},{p[2]})')
    await pg.mouse.click(x, y); await pg.wait_for_timeout(1800)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width': 1100, 'height': 680}); pg.set_default_timeout(150000); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        await pg.goto(BASE + '?seed=5#suite')
        await wait_js(pg, '!!(window.__suite && window.__suite.project && window.__suite.useSuite)')
        await pg.get_by_role('button', name='Enter the theatre').click(); await pg.wait_for_timeout(4000)
        await pg.get_by_role('button', name='Get ready').click()
        await wait_js(pg, "window.__suite.useSuite.getState().stage === 'PREP_CAP_MASK'")
        await take(pg, 'gloves')
        st = await pg.evaluate('(() => { const s = window.__suite.useSuite.getState(); return [s.stage, s.lastBlocked, s.prep.gloves] })()')
        check('out_of_order_refused', st[0] == 'PREP_CAP_MASK' and not st[2] and st[1], str(st))
        for item in ['cap', 'mask', 'rub', 'gown', 'gloves']:
            await take(pg, item)
        st = await pg.evaluate('(() => { const s = window.__suite.useSuite.getState(); return [s.stage, s.prep] })()')
        check('prep_complete_to_scenario', st[0] == 'SCENARIO_SELECT' and all(st[1].values()), str(st))
        fp = await pg.evaluate('(() => { const f = window.__suite.useFirstPerson.getState(); return [f.suite, f.gloves, f.gown] })()')
        check('vr_look_updated', fp == [True, True, True], str(fp))
        await pg.screenshot(path='/tmp/skills/prep_done.png')
        await pg.get_by_role('button', name='Start the examination').click(); await pg.wait_for_timeout(1500)
        await pg.get_by_role('button', name='Skip the time-out').click(); await pg.wait_for_timeout(600)
        for _ in range(4): await pg.get_by_role('button', name='Open the next layer').click(); await pg.wait_for_timeout(800)
        await pg.get_by_role('button', name='Finish the examination').click()
        await wait_js(pg, "window.__suite.useSuite.getState().stage === 'REPORT'")
        fb = await pg.evaluate("window.__suite.useSuite.getState().report.feedback.join(' | ')")
        check('report_lists_prep', 'Preparation: cap, mask, hand rub, gown, gloves put on (complete); 1 item taken out of order' in fb, fb[:300])
        check('no_console_errors', not errs, str(errs[:3]))
        await b.close()
    print('ALL PASS' if all(res.values()) else 'SOME FAIL')
asyncio.run(main())
