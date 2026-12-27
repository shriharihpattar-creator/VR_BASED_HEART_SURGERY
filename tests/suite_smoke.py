# Surgical Suite smoke test (needs `npx vite preview --port 4173`):
#   desktop: #suite opens the lazy route → Enter the theatre (audio unlock) → subtitles → monitor gets worker samples
#   → examination: click names a part, drag lifts and turns the heart, keys N/E/M → Finish → report built from the
#   recording and saved in IndexedDB → back to the simulator (its canvas is rebuilt);
#   XR (IWER, ?emulate): Enter VR → grip the heart with the right controller → it follows → release returns it to the tray.
# No console errors are allowed on the Suite route. Emulator results are not headset results.
import asyncio, json, sys
from playwright.async_api import async_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:4173/'
res = {}
async def wait_js(pg, expr, timeout=180000):
    # polls with page.evaluate (not wait_for_function, which Playwright runs through new Function(): blocked by the CSP)
    for _ in range(int(timeout / 250)):
        try:
            if await pg.evaluate(expr): return
        except Exception: pass
        await pg.wait_for_timeout(250)
    raise TimeoutError(expr)

def check(name, ok, detail=''):
    res[name] = bool(ok); print(('PASS' if ok else 'FAIL'), name, detail, flush=True)

STATE = '''(() => { const s = window.__suite.useSuite.getState(), p = window.__suite.physio;
  return { stage: s.stage, events: s.events.map(e => e.type), batches: p.batches, written: p.written, vitals: s.vitals, saved: s.saved,
           report: s.report && { completion: s.report.completion, inter: s.report.interactions, strips: s.report.recording.strips.length, numerics: s.report.recording.numerics.length } }; })()'''

async def desktop(b):
    pg = await b.new_page(viewport={'width': 1366, 'height': 820}); pg.set_default_timeout(150000); errs = []
    pg.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
    pg.on('console', lambda m: errs.append('console: ' + m.text) if m.type == 'error' else None)
    seen_csp = []
    pg.on('console', lambda m: seen_csp.append(m.text) if 'Content Security Policy' in m.text or 'Refused to' in m.text else None)
    resp = await pg.goto(BASE + '?seed=42#suite')
    hdr = (resp.headers if resp else {})
    check('security_headers', 'default-src' in hdr.get('content-security-policy', '') and hdr.get('x-content-type-options') == 'nosniff', hdr.get('content-security-policy', 'none')[:60])
    await wait_js(pg, '!!(window.__suite && window.__suite.project && window.__suite.useSuite)', 180000)
    check('suite_route_lazy', await pg.evaluate("!window.__sim || !window.__sim.world.body"), '(simulator canvas not mounted)')
    await pg.wait_for_timeout(1500)
    st0 = await pg.evaluate('window.__suite.stats()')
    check('starts_in_scrub_area', st0['eye'][2] > 3.6, str(st0['eye']))
    await pg.get_by_role('button', name='Enter the theatre').first.click(); await pg.wait_for_timeout(1200)
    s = await pg.evaluate(STATE)
    check('audio_unlock_logged', 'audio.unlock' in s['events'])
    sub = await pg.evaluate("document.querySelector('[data-testid=suite-subtitle]')?.textContent || ''")
    said = await pg.evaluate("window.__suite.useSuite.getState().history.map(h => h.text).join(' | ')")
    check('subtitle_visible', bool(sub) and 'Welcome to the cardiac operating theatre' in (sub + said), repr(sub[:60]))
    await pg.wait_for_timeout(2500)
    s = await pg.evaluate(STATE)
    check('monitor_receives_samples', s['batches'] > 5 and s['written'] > 250, f"{s['batches']} batches, {s['written']} samples")
    v = s['vitals'] or {}
    check('vitals_measured', v.get('hr') and 55 <= v['hr'] <= 90 and v.get('sbp') and v.get('spo2'), json.dumps(v))
    await wait_js(pg, 'window.__suite.stats().team === 3', 60000)
    st1 = await pg.evaluate('window.__suite.stats()')
    check('walked_into_theatre', st1['eye'][2] < 1.5, str(st1['eye']))
    check('team_of_three_loaded', st1['team'] == 3, str(st1['team']))
    check('scene_budget', st1['calls'] <= 150 and st1['triangles'] <= 750000, f"{st1['calls']} draw calls, {st1['triangles']} triangles")
    await pg.get_by_role('button', name='Skip preparation').first.click(); await pg.wait_for_timeout(600)
    await pg.get_by_role('button', name='Start the examination').first.click(); await pg.wait_for_timeout(2500)
    await pg.get_by_role('button', name='Skip the time-out').click(); await pg.wait_for_timeout(600)
    for _ in range(4): await pg.get_by_role('button', name='Open the next layer').first.click(); await pg.wait_for_timeout(1200)
    check('anatomy_layers_opened', await pg.evaluate('window.__suite.useAnatomy.getState().level') == 4)
    await pg.wait_for_timeout(2500)
    c = await pg.evaluate('window.__suite.project(-0.615, 1.115, -0.922)')  # the heart in the patient's open chest
    await pg.mouse.click(c[0], c[1]); await pg.wait_for_timeout(600)
    await pg.mouse.move(c[0], c[1]); await pg.mouse.down()
    for i in range(20): await pg.mouse.move(c[0] + i * 10, c[1] + i * 3); await pg.wait_for_timeout(20)
    await pg.mouse.up(); await pg.wait_for_timeout(600)
    await pg.keyboard.press('n'); await pg.keyboard.press('e'); await pg.keyboard.press('m'); await pg.wait_for_timeout(800)
    s = await pg.evaluate(STATE)
    check('click_names_part', s['events'].count('exam.inspect') >= 2, str(s['events'].count('exam.inspect')))
    check('drag_grab_rotate_release', all(t in s['events'] for t in ('exam.grab', 'exam.rotate', 'exam.release')))
    check('monitor_check_logged', 'monitor.look' in s['events'])
    await pg.get_by_role('button', name='Finish the examination').first.click()
    await wait_js(pg, "window.__suite.useSuite.getState().saved !== null", 30000)
    s = await pg.evaluate(STATE)
    r = s['report'] or {}
    check('report_from_recording', s['stage'] == 'REPORT' and r.get('completion') == 'complete' and r['inter']['grabs'] >= 1 and r['strips'] >= 2 and r['numerics'] >= 3, json.dumps(r))
    check('report_saved', s['saved'] == 'saved')
    stored = await pg.evaluate('''new Promise((res) => { const q = indexedDB.open('cardioverse-suite'); q.onsuccess = () => { const g = q.result.transaction('sessions').objectStore('sessions').getAll(); g.onsuccess = () => res(g.result.length); g.onerror = () => res(-1); }; q.onerror = () => res(-1); })''')
    check('report_in_indexeddb', stored >= 1, str(stored))
    check('report_visible', await pg.get_by_role('dialog', name='Session report').count() == 1)
    check('no_console_errors', not errs, str(errs[:3]))
    await pg.get_by_role('button', name='Back to the simulator').first.click()
    await wait_js(pg, 'window.__sim && window.__sim.world.body', 180000)
    check('back_to_simulator', await pg.evaluate("location.hash !== '#suite'"))
    await pg.wait_for_timeout(3000)
    check('csp_clean_suite_and_simulator', not seen_csp, str(seen_csp[:2]))
    await pg.close()

async def xr(b):
    pg = await b.new_page(viewport={'width': 1100, 'height': 700}); pg.set_default_timeout(150000); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    await pg.goto(BASE + '?emulate&seed=7#suite')
    await wait_js(pg, '!!(window.__suite && window.__suite.useSuite && window.__iwer)', 180000)
    await pg.get_by_role('button', name='Enter the theatre').first.click(); await pg.wait_for_timeout(800)
    await pg.get_by_role('button', name='Skip preparation').first.click(); await pg.wait_for_timeout(500)
    await pg.get_by_role('button', name='Start the examination').first.click(); await pg.wait_for_timeout(2500)
    await pg.evaluate('window.__suite.useAnatomy.getState().set(4)'); await pg.wait_for_timeout(1500)
    await pg.get_by_role('button', name='Enter VR').first.click()
    await wait_js(pg, '!!(window.__suite && window.__iwer && window.__iwer.controllers && window.__iwer.controllers.right)', 60000)
    await pg.wait_for_timeout(2500)
    # the XR origin stands at the theatre spawn (-0.5, 0, 0.15): the heart (world -0.615, 1.115, -0.922) is at (-0.115, 1.115, -1.072) in the session's space
    await pg.evaluate("(() => { const c = window.__iwer.controllers.right; c.position.set(-0.115, 1.115, -1.072); })()"); await pg.wait_for_timeout(600)
    await pg.evaluate("window.__iwer.controllers.right.updateButtonValue('squeeze', 1)"); await pg.wait_for_timeout(600)
    await pg.evaluate("window.__iwer.controllers.right.position.set(-0.08, 1.35, -0.9)"); await pg.wait_for_timeout(800)
    ev1 = await pg.evaluate('window.__suite.useSuite.getState().events.filter(e => e.type.startsWith("exam.")).map(e => e.type + ":" + (e.payload.hand || ""))')
    await pg.evaluate("window.__iwer.controllers.right.updateButtonValue('squeeze', 0)"); await pg.wait_for_timeout(800)
    ev2 = await pg.evaluate('window.__suite.useSuite.getState().events.filter(e => e.type.startsWith("exam.")).map(e => e.type + ":" + (e.payload.hand || ""))')
    check('xr_grab', 'exam.grab:right' in ev1, str(ev1))
    check('xr_release_returns_to_tray', 'exam.release:right' in ev2, str(ev2))
    check('xr_no_errors_or_csp_violations', not errs, str(errs[:3]))
    await pg.close()

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        await desktop(b)
        if '--no-xr' not in sys.argv: await xr(b)
        await b.close()
    bad = [k for k, v in res.items() if not v]
    print('ALL PASS' if not bad else 'FAILURES: ' + ', '.join(bad))
asyncio.run(main())
