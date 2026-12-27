# The first-visit guide must never block a sheet (Quiz, Progress, Settings); Training opens the Surgical Suite's heart workstation.
# Runs Chrome without the automation flag so the guide appears as it does for a real first visit.
# Usage: python3 tests/guide_sheets.py   (needs `npx vite preview --port 4173`)
import asyncio, json
from playwright.async_api import async_playwright

URL = 'http://localhost:4173/'

async def fresh(b):
    ctx = await b.new_context(viewport={'width': 1280, 'height': 800})  # new profile: guide not seen yet
    pg = await ctx.new_page(); pg.set_default_timeout(150000)
    await pg.goto(URL); await pg.wait_for_function('window.__sim && window.__sim.world.body', timeout=180000)
    return ctx, pg

async def enter(pg):
    await pg.keyboard.press('Enter'); await pg.wait_for_timeout(2500)   # the landing page has no buttons: Enter opens the simulator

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

        # 1. first visit, Quiz in the top bar: the sheet is on top and its X closes it
        ctx, pg = await fresh(b); await enter(pg)
        await pg.get_by_role('button', name='Quiz', exact=True).first.click(); await pg.wait_for_timeout(1200)
        x = pg.get_by_role('dialog', name='Quiz').get_by_role('button', name='Close')
        on_top = await top_is(pg, x); await x.click(); await pg.wait_for_timeout(800)
        results['quiz_then_close'] = on_top and (await state(pg))['sheet'] is None
        await ctx.close()

        # 2. Training (patient cases and operations moved to the Surgical Suite): it opens the heart workstation with the
        # New case sheet on top; choosing Learn starts the case there
        ctx, pg = await fresh(b); await enter(pg)
        await pg.get_by_role('button', name='Training', exact=True).first.click()
        await pg.wait_for_function("location.hash === '#suite' && !!(window.__suite && window.__sim && window.__sim.useApp.getState().station && window.__sim.useApp.getState().sheet === 'newcase')", timeout=240000)
        await pg.wait_for_timeout(1500)
        await pg.get_by_role('dialog', name='New case').get_by_role('button', name='Learn Hints are free, labels are on and every target lights up.').click()
        await pg.wait_for_timeout(2500); s = await state(pg)
        has_diag = await pg.get_by_role('button', name='Diagnose', exact=False).count() > 0
        results['training_opens_workstation_case'] = s['sheet'] is None and s['mode'] == 'case' and has_diag
        await ctx.close()

        # 3. the guide is showing (Enter the Simulation), then Quiz: the guide steps aside and the sheet works
        ctx, pg = await fresh(b)
        await enter(pg)
        guide_shown = (await state(pg))['guide'] == 0
        await pg.get_by_role('button', name='Quiz', exact=True).first.click(); await pg.wait_for_timeout(1200)
        x = pg.get_by_role('dialog', name='Quiz').get_by_role('button', name='Close')
        on_top = await top_is(pg, x); await x.click(); await pg.wait_for_timeout(800)
        results['guide_then_quiz'] = guide_shown and on_top and (await state(pg))['sheet'] is None
        await ctx.close()

        # 4. (removed: the landing page no longer has a 'Start a patient case' link; Training in the simulator covers the sheet)

        # 5. guide alone still works: Next, Next, Start
        ctx, pg = await fresh(b)
        await enter(pg)
        for n in ('Next', 'Next', 'Start'): await pg.get_by_role('button', name=n, exact=True).click(); await pg.wait_for_timeout(500)
        results['guide_steps'] = (await state(pg))['guide'] is None and await pg.evaluate("localStorage.getItem('cv.guide.done')") == '1'
        await ctx.close()
        await b.close()
    print(json.dumps(results))
    print('ALL PASS' if all(results.values()) else 'FAILURES')

asyncio.run(main())
