# Landing page: the live heart lifted out in the opening, the live preview views, the procedure library,
# the top bar, and every button that leads into the simulator or opens a sheet. Mouse only.
# Usage: python3 tests/landing.py   (needs `npx vite preview --port 4173`)
import asyncio, json, re
from playwright.async_api import async_playwright

URL = 'http://localhost:4173/'
ST = "window.__sim.useApp.getState()"

async def main():
    res = {}
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        ctx = await b.new_context(viewport={'width': 1440, 'height': 900})
        await ctx.grant_permissions(['clipboard-read', 'clipboard-write'], origin=URL.rstrip('/'))
        pg = await ctx.new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        await pg.goto(URL)
        await pg.wait_for_function('window.__sim && window.__sim.world.body', timeout=120000)
        await pg.wait_for_timeout(4000)
        ev = pg.evaluate
        L = pg.locator('#landing')
        def btn(name, exact=True, last=False, scope=None):
            loc = (scope or L).get_by_role('button', name=name, exact=exact)
            return loc.last if last else loc.first
        async def home():
            await pg.get_by_role('button', name='CARDIOVERSE home').click(); await pg.wait_for_timeout(4000)
            return await ev(f"{ST}.screen === 'start' && document.getElementById('landing').scrollTop === 0 && window.__sim.world.transition > 0.95")
        TABS = ['Anatomy', 'Blood flow', 'Structure', 'Electrical system']
        async def to_step(i):
            await ev("(() => { const el = document.getElementById('landing'), pv = document.getElementById('simulation'); el.scrollTo(0, el.scrollTop + pv.getBoundingClientRect().top - 56); })()")
            await pg.wait_for_timeout(700)
            await L.get_by_role('tab', name=re.compile('^' + TABS[i])).click(); await pg.wait_for_timeout(1500)

        res['hero_heart_lifted'] = await ev(f"{ST}.screen === 'start' && window.__sim.world.transition > 0.95")

        # the live preview shows each view on the real heart
        want = ["v.labels && !v.xray", "v.xray", "v.explode", "v.elec"]
        ok = True
        for i, w in enumerate(want):
            await to_step(i); ok = ok and await ev(f"(() => {{ const v = {ST}.view; return !!({w}); }})()")
        res['preview_views'] = ok
        # the section scrolls like any other: nothing pins it
        res['preview_not_pinned'] = await ev("document.getElementById('simulation').offsetHeight <= innerHeight * 1.2")
        await ev("document.getElementById('landing').scrollTo(0, 0)"); await pg.wait_for_timeout(1200)
        res['views_clean_in_hero'] = await ev(f"(() => {{ const v = {ST}.view; return !v.labels && !v.xray && !v.explode && !v.elec; }})()")

        # top bar jumps to a section
        await pg.get_by_role('navigation', name='Main').get_by_role('button', name='Procedures', exact=True).click(); await pg.wait_for_timeout(2500)
        res['nav_jump'] = abs(await ev("document.getElementById('procedures').getBoundingClientRect().top") - 56) < 30

        # procedure library filter
        await L.get_by_role('tab', name='Open-heart surgery', exact=False).click(); await pg.wait_for_timeout(900)
        res['library_filter'] = await L.locator('#procedures').get_by_role('link', name='Practice', exact=False).count() == 3

        # copy the address; Enter on a focused button does not jump into the simulator
        await btn('Copy').click(); await pg.wait_for_timeout(400)
        res['copy_link'] = (await ev('navigator.clipboard.readText()')).startswith('http')
        await btn('Copied').focus(); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(300)
        res['enter_on_button_stays'] = await ev(f"{ST}.screen") == 'start'

        for name, sheet, last in [('Open the tool cards', 'tools', False), ('Start a quiz', 'quiz', False), ('See progress', 'progress', False), ('Help', 'help', True), ('Credits', 'credits', True)]:
            await btn(name, last=last).click(); await pg.wait_for_timeout(700)
            okk = await ev(f"{ST}.sheet") == sheet and await ev(f"{ST}.screen") == 'start'
            await pg.keyboard.press('Escape'); await pg.wait_for_timeout(500)
            res['sheet_' + sheet] = okk and await ev(f"{ST}.sheet") is None

        await pg.get_by_role('button', name='Enter VR').first.click(); await pg.wait_for_timeout(600)
        res['vr_toast'] = await pg.get_by_role('status').filter(has_text='VR is not available').count() == 1

        # into the simulator and back, from each entry point
        await ev("document.getElementById('landing').scrollTo(0, 0)"); await pg.wait_for_timeout(800)
        checks = [
            (lambda: btn('Enter the Simulation', scope=pg.get_by_role('navigation', name='Main')), f"{ST}.screen === 'sim' && {ST}.space === 'heart' && window.__sim.world.transition > 0.99", 'enter_simulation'),
            (lambda: btn('Explore Anatomy: Explore the anatomy'), f"{ST}.space === 'heart' && {ST}.view.labels", 'explore_anatomy'),
            (lambda: btn('Surgical Interaction: Try a guided procedure'), f"{ST}.proc && /TAVR/.test({ST}.proc.name)", 'guided_procedure'),
            (lambda: L.get_by_role('link', name='Practice Aortic valve replacement', exact=True).first, f"{ST}.proc && {ST}.proc.name === 'Aortic valve replacement'", 'library_practise'),
            (lambda: btn('Take the blood tour'), f"{ST}.inside === 'RA'", 'blood_tour'),
            (lambda: btn('Start a patient case'), f"{ST}.sheet === 'newcase'", 'patient_case'),
        ]
        for get, cond, key in checks:
            await get().click(); await pg.wait_for_timeout(3800)
            res['launch_' + key] = await ev(cond)
            res['home_after_' + key] = await home()

        # Open this view keeps the preview's view
        await to_step(1); await btn('Open this view', exact=False).click(); await pg.wait_for_timeout(3000)
        res['open_this_view_keeps_xray'] = await ev(f"{ST}.screen === 'sim' && {ST}.space === 'heart' && {ST}.view.xray")
        res['home_after_open_view'] = await home()

        # leaving from the bottom: the heart comes along behind the page all the way down, so the 3D view keeps drawing there
        await ev("(() => { const el = document.getElementById('landing'); el.scrollTo(0, el.scrollHeight); })()"); await pg.wait_for_timeout(1500)
        f0 = await ev('window.__sim.world.frames'); await pg.wait_for_timeout(800)
        paused = not await ev(f"{ST}.landingCovered")   # (a slow device, like this test's software GPU, may still show the still picture and not draw)
        await btn('Launch CARDIOVERSE', exact=False).click(); await pg.wait_for_timeout(2800)
        f1 = await ev('window.__sim.world.frames'); await pg.wait_for_timeout(1500)
        res['launch_from_bottom_resumes_3d'] = paused and await ev('window.__sim.world.frames') - f1 >= 2 and await ev(f"{ST}.screen === 'sim' && {ST}.space === 'heart'")

        res['no_page_errors'] = not errs
        print(json.dumps(res, indent=1))
        if errs: print('errors:', errs[:5])
        print('ALL PASS' if all(res.values()) else 'FAILURES')
        await b.close()

asyncio.run(main())
