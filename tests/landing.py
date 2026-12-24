# Landing page: the scroll story (camera into the chest, the heart lifting out), the section bar,
# and every button that leads into the simulator or opens a sheet. Mouse only.
# Usage: python3 tests/landing.py   (needs `npx vite preview --port 4173`)
import asyncio, json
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
        await pg.wait_for_timeout(2500)
        L = pg.locator('#landing')
        ev = pg.evaluate

        async def scroll_hero(f):
            await ev(f"(() => {{ const el = document.getElementById('landing'); const h = el.querySelector('section').offsetHeight - innerHeight; el.scrollTo(0, h * {f}); }})()")
            await pg.wait_for_timeout(2600)
        async def home():
            await pg.get_by_role('button', name='CARDIOVERSE home').click(); await pg.wait_for_timeout(2600)
            return await ev(f"{ST}.screen === 'start' && document.getElementById('landing').scrollTop === 0")
        async def btn(name, exact=True, last=False):
            loc = L.get_by_role('button', name=name, exact=exact)
            return loc.last if last else loc.first

        # the scroll story
        await scroll_hero(0.66)
        lifted = await ev('window.__sim.world.transition')
        await scroll_hero(0.0)
        res['scroll_lifts_heart'] = lifted > 0.9 and await ev('window.__sim.world.transition') < 0.05

        # the section bar appears after the opening and jumps to a section
        await scroll_hero(1.0)
        await pg.get_by_role('navigation', name='Sections').get_by_role('button', name='VR', exact=True).click(); await pg.wait_for_timeout(2500)
        top = await ev("document.getElementById('vr').getBoundingClientRect().top")
        res['section_bar'] = abs(top - 96) < 30
        if not res['section_bar']: print('vr top', top)

        # the address copies
        await (await btn('Copy')).click(); await pg.wait_for_timeout(400)
        res['copy_link'] = 'Copied' in await (await btn('Copied')).inner_text() and (await ev('navigator.clipboard.readText()')).startswith('http')
        # Enter on a focused button presses that button, it does not jump into the simulator
        await (await btn('Copy')).focus(); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(300)
        res['enter_on_button_stays'] = await ev(f"{ST}.screen") == 'start'

        # sheets open over the landing page and close again
        for name, sheet, exact in [('Open the tool cards', 'tools', True), ('Start a quiz', 'quiz', True), ('See progress', 'progress', True), ('Help', 'help', True), ('Credits', 'credits', True)]:
            await (await btn(name, exact, last=name in ('Help', 'Credits'))).click(); await pg.wait_for_timeout(700)
            ok = await ev(f"{ST}.sheet") == sheet and await ev(f"{ST}.screen") == 'start'
            await pg.keyboard.press('Escape'); await pg.wait_for_timeout(500)
            res['sheet_' + sheet] = ok and await ev(f"{ST}.sheet") is None

        # no headset here: Enter VR explains instead of doing nothing
        await scroll_hero(0.0)
        await L.get_by_role('button', name='Enter VR').first.click(); await pg.wait_for_timeout(600)
        res['vr_toast'] = await pg.get_by_role('status').filter(has_text='VR is not available').count() == 1

        # into the simulator, and back
        await (await btn('Start simulation')).click(); await pg.wait_for_timeout(2800)
        res['start_simulation'] = await ev(f"{ST}.screen === 'sim' && {ST}.space === 'body' && window.__sim.world.transition < 0.01") and await ev('document.getElementById("landing") === null')
        res['home_from_body'] = await home()
        await (await btn('Open the heart')).click(); await pg.wait_for_timeout(2800)
        res['open_heart'] = await ev(f"{ST}.screen === 'sim' && {ST}.space === 'heart' && window.__sim.world.transition > 0.99")
        res['home_from_heart'] = await home() and await ev('window.__sim.world.transition') < 0.01

        checks = [
            ('X-ray: open it in the simulator', f"{ST}.space === 'heart' && {ST}.view.xray"),
            ('Slice: open it in the simulator', f"{ST}.view.slice && {ST}.sliceView === 'a4c'"),
            ('Exploded view: open it in the simulator', f"{ST}.view.explode"),
            ('Go inside: open it in the simulator', f"{ST}.inside === 'RV'"),
            ('Valves', f"{ST}.scene && {ST}.scene.id === 'valves'"),
            ('Two-chamber leadless pacemaker', f"{ST}.proc && {ST}.proc.name === 'Two-chamber leadless pacemaker'"),
            ('Start a patient case', f"{ST}.sheet === 'newcase'"),
        ]
        for name, cond in checks:
            await (await btn(name)).click(); await pg.wait_for_timeout(3600)
            res['launch: ' + name.split(':')[0]] = await ev(cond)
            res['home after ' + name.split(':')[0]] = await home()

        # leaving from the bottom of the page, where the 3D view had stopped drawing
        await ev("(() => { const el = document.getElementById('landing'); el.scrollTo(0, el.scrollHeight); })()"); await pg.wait_for_timeout(1500)
        f0 = await ev('window.__sim.world.frames'); await pg.wait_for_timeout(800)
        paused = await ev('window.__sim.world.frames') == f0 and await ev(f"{ST}.landingCovered")
        await (await btn('Start simulation', last=True)).click(); await pg.wait_for_timeout(2800)
        f1 = await ev('window.__sim.world.frames'); await pg.wait_for_timeout(1500)
        res['bottom_start_resumes_3d'] = paused and await ev('window.__sim.world.frames') - f1 >= 2 and await ev(f"{ST}.screen === 'sim' && window.__sim.world.transition < 0.01")

        res['no_page_errors'] = not errs
        print(json.dumps(res, indent=1))
        if errs: print('errors:', errs[:5])
        print('ALL PASS' if all(res.values()) else 'FAILURES')
        await b.close()

asyncio.run(main())
