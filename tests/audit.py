# Release audit in the browser: no failed requests (404s) or console errors while the landing page, the body,
# the heart and a procedure load; landing copy checks; the Attending Coach opens with H and answers.
# Usage: python3 tests/audit.py <outdir>   (needs `npx vite preview --port 4173`)
import asyncio, json, sys, re
from playwright.async_api import async_playwright

URL = 'http://localhost:4173/'
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp'
res = {}

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width': 1440, 'height': 900})
        bad, errs = [], []
        pg.on('response', lambda r: bad.append(f'{r.status} {r.url}') if r.status >= 400 else None)
        pg.on('requestfailed', lambda r: bad.append(f'failed {r.url}') if 'localhost' in r.url else None)
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        await pg.goto(URL + '?x=1'); await pg.evaluate("localStorage.setItem('cv.guide.done', '1')")
        await pg.goto(URL)
        await pg.wait_for_function('!!(window.__sim && window.__sim.world.body)', timeout=180000)
        await pg.wait_for_timeout(2500)
        L = pg.locator('#landing')
        res['hero_counts'] = await pg.get_by_test_id('library-count').inner_text()
        await pg.screenshot(path=f'{OUT}/audit_hero.jpg', type='jpeg', quality=85)
        res['copy_url'] = await pg.locator('#vr-url').inner_text()
        await pg.evaluate("document.querySelector('#experience').scrollIntoView()"); await pg.wait_for_timeout(1500)
        await pg.screenshot(path=f'{OUT}/audit_bento.jpg', type='jpeg', quality=85)
        res['spelling'] = [w for w in ['Practise', 'Recognise', 'centred', 'labelled', 'colour'] if w in await L.inner_text()]
        # deep link opens the exact procedure: on the Surgical Suite's heart workstation (operations moved there)
        await pg.goto(URL + '#practice/occluder'); await pg.reload()
        await pg.wait_for_function("!!(window.__suite && window.__sim && window.__sim.useApp.getState().station)", timeout=240000)
        await pg.wait_for_function("window.__sim.useApp.getState().proc && window.__sim.session.run && window.__sim.session.run.id === 'occluder'", timeout=120000)
        res['deep_link'] = await pg.evaluate("window.__sim.session.run.id")
        # coach: H opens it; it answers from the state
        await pg.keyboard.press('h'); await pg.wait_for_timeout(800)
        res['coach'] = await pg.get_by_test_id('coach-answer').inner_text() if await pg.get_by_test_id('coach-answer').count() else None
        res['coach_source'] = await pg.get_by_test_id('coach-source').inner_text() if await pg.get_by_test_id('coach-source').count() else None
        await pg.screenshot(path=f'{OUT}/audit_coach.jpg', type='jpeg', quality=85)
        # adaptive, seeded case: same seed → same case; the time limit and seed show in the case
        await pg.keyboard.press('h'); await pg.evaluate("window.__sim.useApp.getState().exitCase(); window.__sim.useApp.getState().setSheet('newcase')"); await pg.wait_for_timeout(1200)
        res['adaptive_reason'] = await pg.get_by_test_id('adaptive-reason').inner_text()
        await pg.get_by_role('textbox', name='Case seed').fill('424242'); await pg.get_by_role('button', name='Open seeded case').click(); await pg.wait_for_timeout(1500)
        a = await pg.evaluate("(() => { const c = window.__sim.useApp.getState().cs; return { seed: c.seed, k: c.k, hr: window.__sim.useApp.getState().hr, limit: c.timeLimit, story: c.story }; })()")
        await pg.evaluate("window.__sim.useApp.getState().exitCase(); window.__sim.useApp.getState().setSheet('newcase')"); await pg.wait_for_timeout(1200)
        await pg.get_by_role('textbox', name='Case seed').fill('424242'); await pg.get_by_role('button', name='Open seeded case').click(); await pg.wait_for_timeout(1500)
        b2 = await pg.evaluate("(() => { const c = window.__sim.useApp.getState().cs; return { seed: c.seed, k: c.k, hr: window.__sim.useApp.getState().hr, limit: c.timeLimit, story: c.story }; })()")
        res['seeded_same'] = a == b2 and a['seed'] == 424242 and a['limit'] is not None
        res['seeded'] = a
        # double slash address collapses
        await pg.goto(URL.rstrip('/') + '//'); await pg.wait_for_timeout(1500)
        res['double_slash'] = pg.url
        await pg.wait_for_timeout(500)
        res['bad_requests'] = bad; res['console_errors'] = errs[:5]
        await b.close()
    print(json.dumps(res, indent=1))
    ok = (res['copy_url'].endswith('VR_BASED_HEART_SURGERY/') is not None and not res['spelling'] and res['deep_link'] == 'occluder'
          and res['coach'] and res['seeded_same'] and res['adaptive_reason'] and not res['bad_requests'] and not res['console_errors'] and not res['double_slash'].endswith('//'))
    print('ALL PASS' if ok else 'FAILURES')

asyncio.run(main())
