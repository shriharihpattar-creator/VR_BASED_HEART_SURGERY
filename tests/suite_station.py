# Heart workstation E2E (needs a preview server): open the chest (skip buttons), take the heart to the workstation,
# X-ray view, inside the left ventricle and back, an open-heart operation (AVR) and a catheter one (stent) with the live
# X-ray, the keyboard pushing the wire, the heart back in the chest, the report lines.
import asyncio, base64, sys
from playwright.async_api import async_playwright
res = {}
def check(n, ok, d=''): res[n] = bool(ok); print(('PASS' if ok else 'FAIL'), n, d, flush=True)
BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:4173/'
SHOTS = sys.argv[2] if len(sys.argv) > 2 else ''
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width':1280,'height':760}); errs=[]
        pg.set_default_timeout(150000)
        pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        await pg.goto(BASE + '?seed=3#suite')
        for _ in range(400):
            if await pg.evaluate('!!(window.__suite && window.__suite.useSuite && window.__suite.chestPoint)'): break
            await pg.wait_for_timeout(250)
        await pg.get_by_role('button', name='Enter the theatre').click(); await pg.wait_for_timeout(3000)
        await pg.get_by_role('button', name='Skip preparation').click(); await pg.wait_for_timeout(1000)
        await pg.get_by_role('button', name='Start the examination').click(); await pg.wait_for_timeout(2500)
        await pg.get_by_role('button', name='Skip the time-out').click(); await pg.wait_for_timeout(600)
        for _ in range(4): await pg.get_by_role('button', name='Open the next layer').click(); await pg.wait_for_timeout(700)
        await pg.get_by_role('button', name='Take the heart to the workstation').click()
        for _ in range(200):
            if await pg.evaluate('!!(window.__sim && window.__sim.sim)'): break
            await pg.wait_for_timeout(300)
        await pg.wait_for_timeout(6000)
        if SHOTS: await pg.screenshot(path=f'{SHOTS}/st1.jpg', type='jpeg', quality=85)
        st = await pg.evaluate("(() => { const a = window.__sim.useApp.getState(); const p = window.__sim.sim.root.position; return [a.station, a.space, [p.x, p.y, p.z].map(v => +v.toFixed(2))]; })()")
        check('heart_on_workstation', st[0] and st[1] == 'heart' and abs(st[2][0] - 0.36) < 0.02 and abs(st[2][2] + 0.76) < 0.02, str(st))
        txt = await pg.evaluate("document.body.innerText")
        check('workbench_panel', 'Heart workstation' in txt and 'Aortic valve replacement' in txt and 'Coronary stent' in txt)
        # the orbit controls replaced (a late scene mount on a slow first load, or leaving a VR session): the heart stays on the stand
        await pg.evaluate("(() => { const c = window.__suite.three.controls(); window.__suite.three.setControls(null); setTimeout(() => window.__suite.three.setControls(c), 600); })()")
        await pg.wait_for_timeout(5000)
        for _ in range(40):   # the camera eases back over 1.2 s of rendered time (few frames per second here)
            if abs((await pg.evaluate('window.__suite.stats().eye'))[0] - 0.58) < 0.05: break
            await pg.wait_for_timeout(1000)
        st = await pg.evaluate("(() => { const a = window.__sim.useApp.getState(); return [a.station, a.screen, window.__suite.three.controls() !== null, window.__suite.stats().eye]; })()")
        check('stays_when_controls_change', st[0] and st[1] == 'sim' and st[2] and abs(st[3][0] - 0.58) < 0.05 and abs(st[3][2] + 0.34) < 0.05, str(st))
        await pg.get_by_role('tab', name='Look', exact=True).click(); await pg.wait_for_timeout(1500)
        await pg.get_by_role('button', name='X-ray', exact=True).click(); await pg.wait_for_timeout(5000)
        check('xray_view', await pg.evaluate('window.__sim.useApp.getState().view.xray'))
        if SHOTS: await pg.screenshot(path=f'{SHOTS}/st2.jpg', type='jpeg', quality=85)
        await pg.get_by_role('button', name='X-ray', exact=True).click(); await pg.wait_for_timeout(1000)
        await pg.get_by_role('button', name='Left ventricle', exact=True).click(); await pg.wait_for_timeout(7000)
        if SHOTS: await pg.screenshot(path=f'{SHOTS}/st3.jpg', type='jpeg', quality=85)
        hid = await pg.evaluate("(() => { const t = window.__suite.scene.getObjectByName('theatre-floor'); return t ? t.visible : null; })()")
        check('inside_left_ventricle', await pg.evaluate('window.__sim.useApp.getState().inside') == 'LV' and hid is False, str(hid))
        await pg.get_by_role('button', name='Back outside').click(); await pg.wait_for_timeout(5000)
        hid = await pg.evaluate("window.__suite.scene.getObjectByName('theatre-floor').visible")
        check('back_outside_theatre_back', await pg.evaluate('window.__sim.useApp.getState().inside') is None and hid is True)
        await pg.get_by_role('tab', name='Operate', exact=True).click()
        await pg.get_by_role('button', name='Aortic valve replacement', exact=True).click(); await pg.wait_for_timeout(8000)
        if SHOTS: await pg.screenshot(path=f'{SHOTS}/st4.jpg', type='jpeg', quality=85)
        txt = await pg.evaluate("document.body.innerText")
        check('avr_started', await pg.evaluate('window.__sim.useApp.getState().proc && window.__sim.useApp.getState().proc.id') == 'avr' and 'Step 2 of 14' in txt)
        # the team works at the stand, the nurse hands over the next instrument and "Do this step for me" carries out a step
        await pg.evaluate("window.__sim.useApp.getState().pressAction()"); await pg.wait_for_timeout(1500)
        await pg.evaluate("window.__sim.useApp.getState().pressAction()"); await pg.wait_for_timeout(9000)
        r = await pg.evaluate("(() => { const s = window.__suite.scene, g = (n) => s.getObjectByName(n); return [g('team-surgeon').position.x, g('nurse-tool').visible, g('step-marker').visible, g('bypass-lines').visible]; })()")
        check('team_marker_and_bypass', r[0] > -0.2 and all(r[1:]), str(r))
        await pg.evaluate("[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Do this step for me').click()")
        for _ in range(60):
            await pg.wait_for_timeout(1000)
            if await pg.evaluate('window.__sim.useApp.getState().proc.i') > 3: break
        await pg.wait_for_timeout(1500)
        r = await pg.evaluate("(() => { const p = window.__sim.useApp.getState().proc; return [p.i, p.wrong, p.held, window.__suite.scene.getObjectByName('held-tool').visible]; })()")
        check('do_this_step_for_me', r[0] == 4 and r[1] == 0 and r[3], str(r))
        await pg.evaluate('window.__sim.useApp.getState().exitCase()'); await pg.wait_for_timeout(2000)
        await pg.get_by_role('button', name='Coronary stent', exact=True).click(); await pg.wait_for_timeout(10000)
        f0 = await pg.evaluate('window.__sim.imaging.frames')
        check('stent_live_xray', await pg.evaluate("window.__sim.session.run && window.__sim.session.run.id") == 'stent' and f0 > 0, str(f0))
        if SHOTS: await pg.screenshot(path=f'{SHOTS}/st5.jpg', type='jpeg', quality=85)
        # the procedure's keys come before the walking keys: pick the sheath, place it, then the wire moves with ↑
        eye0 = await pg.evaluate('window.__suite.stats().eye')
        await pg.evaluate("window.__sim.useApp.getState().pickTool('sheath')"); await pg.wait_for_timeout(500)
        await pg.evaluate("window.__sim.useApp.getState().clickTarget('accessArtery')"); await pg.wait_for_timeout(1500)
        await pg.evaluate("window.__sim.useApp.getState().pickTool('guidewire')"); await pg.wait_for_timeout(1500)
        s0 = await pg.evaluate("window.__sim.session.run.dev ? JSON.stringify(window.__sim.session.run.dev) : JSON.stringify(window.__sim.useApp.getState().proc)")
        await pg.keyboard.down('ArrowUp'); await pg.wait_for_timeout(3000); await pg.keyboard.up('ArrowUp'); await pg.wait_for_timeout(1000)
        s1 = await pg.evaluate("window.__sim.session.run.dev ? JSON.stringify(window.__sim.session.run.dev) : JSON.stringify(window.__sim.useApp.getState().proc)")
        eye1 = await pg.evaluate('window.__suite.stats().eye')
        check('arrow_pushes_the_wire_not_the_learner', s0 != s1 and eye0 == eye1, f'{eye0} {eye1}')
        await pg.evaluate("window.__sim.useApp.getState().exitCase()"); await pg.wait_for_timeout(1500)
        await pg.get_by_role('button', name='Put the heart back in the chest').click(); await pg.wait_for_timeout(3000)
        back = await pg.evaluate("[window.__sim.useApp.getState().station, window.__suite.scene.getObjectByName('heart-station-stand') == null]")
        check('heart_back_in_chest', back[0] is False and back[1], str(back))
        ev = await pg.evaluate("window.__suite.useSuite.getState().events.filter(e => e.type === 'station').map(e => e.payload.action)")
        check('report_events', 'heart to the workstation' in ev and 'started: avr' in ev and 'started: stent' in ev and 'heart back in the chest' in ev, str(ev))
        bad = [e for e in errs if 'WebGL' not in e and 'GPU' not in e]
        check('no_page_errors', not bad, str(bad[:3]))
        print('ALL PASS' if all(res.values()) else 'SOME FAILED')
        await b.close()
asyncio.run(main())
