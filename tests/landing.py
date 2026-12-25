# Landing page: the live heart lifted out in the opening, no buttons on the page, the heart beside each section showing
# its part, the preview views, the top bar, and scrolling to the end entering the simulator; home brings it back.
# Usage: python3 tests/landing.py   (needs `npx vite preview --port 4173`)
import asyncio, json
from playwright.async_api import async_playwright

URL = 'http://localhost:4173/'
ST = "window.__sim.useApp.getState()"

async def main():
    res = {}
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width': 1440, 'height': 900})
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        await pg.goto(URL)
        await pg.wait_for_function('window.__sim && window.__sim.world.body', timeout=120000)
        await pg.wait_for_timeout(4000)
        ev = pg.evaluate
        async def to(id):
            await ev(f"(() => {{ const el = document.getElementById('landing'), s = el.querySelector('#{id}'); el.scrollTo(0, el.scrollTop + s.getBoundingClientRect().top - 56); }})()")
            await pg.wait_for_timeout(1500)
            await ev(f"(() => {{ const el = document.getElementById('landing'), s = el.querySelector('#{id}'); el.scrollTo(0, el.scrollTop + s.getBoundingClientRect().top - 56); }})()")
            await pg.wait_for_timeout(1800)

        res['hero_heart_lifted'] = await ev(f"{ST}.screen === 'start' && window.__sim.world.transition > 0.95")
        # no buttons on the page itself (only the recovery buttons a slow or failing device may show)
        res['no_buttons'] = await ev("[...document.querySelectorAll('#landing button, #landing a[href^=\"#\"]')].filter((b) => !/Show the live heart|Try again|Close/.test(b.textContent + (b.getAttribute('aria-label') || ''))).length === 0")
        # the heart beside each section, showing the part it is about
        await to('experience'); res['experience_labels'] = await ev(f"{ST}.landingSection === 'experience' && {ST}.view.labels")
        await to('simulation'); res['preview_view'] = await ev(f"{ST}.landingSection === 'simulation' && ({ST}.view.labels || {ST}.view.xray || {ST}.view.explode || {ST}.view.elec || {ST}.view.flow)")
        await to('procedures'); res['procedures_xray'] = await ev(f"{ST}.landingSection === 'procedures' && {ST}.view.xray")
        await to('how'); res['how_electrical'] = await ev(f"{ST}.landingSection === 'how' && {ST}.view.elec")
        # minimal top bar: the wordmark only (it scrolls back to the top)
        await ev("document.getElementById('landing').scrollTo(0, 2400)"); await pg.wait_for_timeout(1200)
        nav = pg.get_by_role('navigation', name='Main')
        only_logo = await nav.get_by_role('button').count() == 1
        await nav.get_by_role('button', name='CARDIOVERSE home').click(); await pg.wait_for_timeout(2500)
        res['nav_minimal'] = only_logo and await ev("document.getElementById('landing').scrollTop") < 40
        # scrolling to the end enters the simulator; scrolling back up first cancels
        await ev("(() => { const el = document.getElementById('landing'); el.scrollTo(0, el.scrollHeight); })()"); await pg.wait_for_timeout(500)
        res['armed_text'] = await pg.get_by_test_id('enter-bar').inner_text()
        await ev("(() => { const el = document.getElementById('landing'); el.scrollTo(0, el.scrollHeight - 1500); })()"); await pg.wait_for_timeout(2200)
        res['scroll_up_cancels'] = await ev(f"{ST}.screen") == 'start'
        await ev("(() => { const el = document.getElementById('landing'); el.scrollTo(0, el.scrollHeight); })()"); await pg.wait_for_timeout(4500)
        res['end_enters_simulator'] = await ev(f"{ST}.screen === 'sim' && {ST}.space === 'heart'")
        # home: back to the top of the landing page with the heart lifted
        await pg.get_by_role('button', name='CARDIOVERSE home').click(); await pg.wait_for_timeout(4000)
        res['home'] = await ev(f"{ST}.screen === 'start' && document.getElementById('landing').scrollTop === 0")
        res['errors'] = errs[:5]
        await b.close()
    print(json.dumps(res, indent=1))
    ok = all(v for k, v in res.items() if k not in ('errors', 'armed_text')) and 'Stepping inside' in res['armed_text'] and not res['errors']
    print('ALL PASS' if ok else 'FAILURES')

asyncio.run(main())
