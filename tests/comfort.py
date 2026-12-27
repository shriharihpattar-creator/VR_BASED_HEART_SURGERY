# Comfort settings in the browser: they persist across reloads, the performance overlay shows frame times, the
# on-screen vignette appears during a guided move, and motion-sickness ratings reach the case and the settings.
# Usage: python3 tests/comfort.py   (needs `npx vite preview --port 4173`)
import asyncio, json
from playwright.async_api import async_playwright

URL = 'http://localhost:4173/'
results = []
def check(name, ok, detail=''):
    results.append((name, bool(ok))); print(('PASS' if ok else 'FAIL'), name, detail, flush=True)

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width': 1280, 'height': 800}); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(URL); await pg.evaluate("localStorage.removeItem('cv.comfort'); localStorage.setItem('cv.guide.done', '1')")
        await pg.reload(); await pg.wait_for_function('!!(window.__sim && window.__sim.world.body)', timeout=180000)
        await pg.evaluate("window.__sim.useApp.getState().go('sim')"); await pg.wait_for_timeout(1500)
        await pg.evaluate("window.__sim.useApp.getState().setSheet('settings')"); await pg.wait_for_timeout(600)
        dlg = pg.get_by_role('dialog', name='Settings')
        await dlg.get_by_role('group', name='Vignette').get_by_role('button', name='Strong').click()
        await dlg.get_by_role('group', name='Snap turn angle').get_by_role('button', name='45°').click()
        await dlg.get_by_role('button', name='Standing').click()
        await dlg.get_by_role('slider', name='Seated height offset (m)').fill('0.55')
        await dlg.get_by_role('button', name='Overlay off').click()
        saved = json.loads(await pg.evaluate("localStorage.getItem('cv.comfort')"))
        check('settings saved', saved['vignette'] == 'strong' and saved['snapDeg'] == 45 and saved['seated'] and abs(saved['seatedOffset'] - 0.55) < 1e-9 and saved['perfOverlay'], json.dumps(saved))
        await pg.reload(); await pg.wait_for_function('!!(window.__sim && window.__sim.world.body)', timeout=180000)
        await pg.evaluate("window.__sim.useApp.getState().go('sim')"); await pg.wait_for_timeout(1500)
        await pg.evaluate("window.__sim.useApp.getState().setSheet('settings')"); await pg.wait_for_timeout(600)
        dlg = pg.get_by_role('dialog', name='Settings')
        pressed = await dlg.get_by_role('group', name='Snap turn angle').get_by_role('button', name='45°').get_attribute('aria-pressed')
        check('settings survive a reload', pressed == 'true', f'45° pressed={pressed}')
        await pg.evaluate("window.__sim.useApp.getState().setSheet(null)"); await pg.wait_for_timeout(1500)
        txt = await pg.get_by_test_id('perf-overlay').text_content()
        check('performance overlay shows frame times', 'fps' in (txt or '') and 'calls' in (txt or ''), (txt or '').replace('\n', ' | '))
        # guided move: body -> heart; the on-screen vignette rises while it runs
        space = await pg.evaluate("window.__sim.useApp.getState().space")
        await pg.evaluate("window.__sim.useApp.getState().setSpace(window.__sim.useApp.getState().space === 'heart' ? 'body' : 'heart')")
        peak = 0.0
        for _ in range(200):
            lv = float(await pg.get_by_test_id('comfort-vignette').get_attribute('data-level') or 0); peak = max(peak, lv)
            if await pg.evaluate('!window.__sim.world.directing') and peak > 0: break
            await pg.wait_for_timeout(25)
        after = 1.0
        for _ in range(100):  # the software renderer runs at a few frames per second: allow up to 10 s to fade out
            after = float(await pg.get_by_test_id('comfort-vignette').get_attribute('data-level') or 0)
            if after == 0: break
            await pg.wait_for_timeout(100)
        check('vignette during the guided move, gone after', peak > 0.2 and after == 0, f'from {space}: peak {peak}, after {after}')
        # motion sickness before the case reaches the case
        await pg.evaluate("window.__sim.useApp.getState().setSheet('newcase')"); await pg.wait_for_timeout(600)
        nc = pg.get_by_role('dialog', name='New case')
        await nc.get_by_role('slider', name='Motion sickness 0 to 20').fill('6')
        await nc.get_by_role('button').filter(has_text='Practice').first.click(); await pg.wait_for_timeout(800)
        pre = await pg.evaluate("window.__sim.useApp.getState().cs && window.__sim.useApp.getState().cs.fmsPre")
        check('rating before the case is kept with the case', pre == 6, f'fmsPre={pre}')
        # after the case: a rise of 7 turns the vignette up (on -> strong; it is already strong, so set it to on first)
        await pg.evaluate("""(() => { localStorage.setItem('cv.comfort', JSON.stringify({ ...JSON.parse(localStorage.getItem('cv.comfort')), vignette: 'on' })); })()""")
        await pg.reload(); await pg.wait_for_function('!!(window.__sim && window.__sim.world.body)', timeout=180000)
        await pg.evaluate("""(() => { const S = window.__sim.useApp; S.getState().go('sim');
          S.setState({ mode: 'case', cs: { tm: 'practice', k: 'mi', stage: 'done', events: [], hints: 0, wrongD: 0, wrongT: 0, tDiag: 0, t0: 0, firstDiag: null, fmsPre: 6, score: 90, total: 100, solved: true, direct: true, treatment: 'stent' }, sheet: 'debrief' }); })()""")
        await pg.wait_for_timeout(1000)
        db = pg.get_by_role('dialog', name='Operation report')
        await db.get_by_role('slider', name='Motion sickness 0 to 20').fill('13')
        await db.get_by_role('button', name='Save rating').click(); await pg.wait_for_timeout(500)
        st = await db.get_by_role('status').text_content()
        mode = json.loads(await pg.evaluate("localStorage.getItem('cv.comfort')"))
        check('a high rating after the case turns the vignette up and says why', mode['vignette'] == 'strong' and 'motion sickness' in (mode.get('autoReason') or '') and 'vignette' in (st or ''), st)
        check('no page errors', not errs, '; '.join(errs[:3]))
        await b.close()
    print('ALL PASS' if all(ok for _, ok in results) else 'FAILURES')

asyncio.run(main())
