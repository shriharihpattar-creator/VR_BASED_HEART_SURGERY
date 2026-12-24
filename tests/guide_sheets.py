# The first-visit guide must never block a sheet (Training, Quiz, Progress, Settings).
# Runs Chrome without the automation flag so the guide appears as it does for a real first visit.
# Usage: python3 tests/guide_sheets.py   (needs `npx vite preview --port 4173`)
import asyncio, json
from playwright.async_api import async_playwright

URL = 'http://localhost:4173/'

async def fresh(b):
    ctx = await b.new_context(viewport={'width': 1280, 'height': 800})  # new profile: guide not seen yet
    pg = await ctx.new_page()
    await pg.goto(URL); await pg.wait_for_function('window.__sim && window.__sim.world.body', timeout=180000)
    return ctx, pg

async def top_is(pg, locator):
    bb = await locator.bounding_box()
    return await pg.evaluate('([x, y, label]) => { const e = document.elementFromPoint(x, y); return !!e && !!e.closest(`[aria-label="${label}"]`); }',
                             [bb['x'] + bb['width'] / 2, bb['y'] + bb['height'] / 2, 'Close'])

async def state(pg):
    return await pg.evaluate('(() => { const s = window.__sim.useApp.getState(); return { sheet: s.sheet, guide: s.guide, mode: s.mode }; })()')

async def main():
    results = {}
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-blink-features=AutomationControlled'])

        # 1. first visit, Training in the top bar: the sheet is on top and its X closes it
        ctx, pg = await fresh(b)
        await pg.get_by_role('button', name='Training', exact=True).first.click(); await pg.wait_for_timeout(1200)
        x = pg.get_by_role('dialog', name='New case').get_by_role('button', name='Close')
        on_top = await top_is(pg, x); await x.click(); await pg.wait_for_timeout(800)
        results['training_then_close'] = on_top and (await state(pg))['sheet'] is None
        await ctx.close()

        # 2. first visit, Training, then choose Learn: the case starts
        ctx, pg = await fresh(b)
        await pg.get_by_role('button', name='Training', exact=True).first.click(); await pg.wait_for_timeout(1200)
        await pg.get_by_role('dialog', name='New case').get_by_role('button', name='Learn Hints are free, labels are on and every target lights up.').click()
        await pg.wait_for_timeout(1500); s = await state(pg)
        await pg.wait_for_timeout(2500)
        has_diag = await pg.get_by_role('button', name='Diagnose', exact=False).count() > 0
        results['training_then_learn'] = s['sheet'] is None and s['mode'] == 'case' and has_diag
        await ctx.close()

        # 3. the guide is showing (Enter the Simulation), then Training: the guide steps aside and the sheet works
        ctx, pg = await fresh(b)
        await pg.get_by_role('button', name='Enter the Simulation', exact=False).first.click(); await pg.wait_for_timeout(2500)
        guide_shown = (await state(pg))['guide'] == 0
        await pg.get_by_role('button', name='Training', exact=True).first.click(); await pg.wait_for_timeout(1200)
        x = pg.get_by_role('dialog', name='New case').get_by_role('button', name='Close')
        on_top = await top_is(pg, x); await x.click(); await pg.wait_for_timeout(800)
        results['guide_then_training'] = guide_shown and on_top and (await state(pg))['sheet'] is None
        await ctx.close()

        # 4. Start a patient case on the landing page (the sheet opens after the fly-in)
        ctx, pg = await fresh(b)
        await pg.get_by_role('button', name='Start a patient case', exact=True).first.click(); await pg.wait_for_timeout(3500)
        x = pg.get_by_role('dialog', name='New case').get_by_role('button', name='Close')
        on_top = await top_is(pg, x); await x.click(); await pg.wait_for_timeout(800)
        results['tile_then_close'] = on_top and (await state(pg))['sheet'] is None
        await ctx.close()

        # 5. guide alone still works: Next, Next, Start
        ctx, pg = await fresh(b)
        await pg.get_by_role('button', name='Enter the Simulation', exact=False).first.click(); await pg.wait_for_timeout(2500)
        for n in ('Next', 'Next', 'Start'): await pg.get_by_role('button', name=n, exact=True).click(); await pg.wait_for_timeout(500)
        results['guide_steps'] = (await state(pg))['guide'] is None and await pg.evaluate("localStorage.getItem('cv.guide.done')") == '1'
        await ctx.close()
        await b.close()
    print(json.dumps(results))
    print('ALL PASS' if all(results.values()) else 'FAILURES')

asyncio.run(main())
