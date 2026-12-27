# The guided operation with the mouse alone: every step of the valve operation is done by clicking (or pressing and
# holding) the green ring that the board and the marker point to; the board shows one thing at a time.
import asyncio, sys
from playwright.async_api import async_playwright
SHOTS = sys.argv[1] if len(sys.argv) > 1 else ''
res = {}
def check(n, ok, d=''): res[n] = bool(ok); print('PASS' if ok else 'FAIL', n, d, flush=True)
A = 'window.__sim.useApp.getState()'
RING = """(() => { const S = window.__suite.scene, m = S.getObjectByName('step-marker'); if (!m || !m.visible) return null; let cam = null; const V = m.position.constructor;
  const p = m.getWorldPosition(new V()); cam = window.__suite.three.camera(); p.project(cam); return [(p.x + 1) / 2 * innerWidth, (1 - p.y) / 2 * innerHeight]; })()"""
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width': 1366, 'height': 720}); pg.set_default_timeout(200000); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
        await pg.goto('http://localhost:4177/#practice/avr')
        await pg.wait_for_function(f"window.__suite&&window.__suite.snap&&window.__sim&&{A}.proc", timeout=240000)
        await pg.wait_for_function("(document.querySelector('[data-testid=curtain]')?.getAttribute('aria-hidden') ?? 'true') === 'true'"); await pg.evaluate("window.__suite.scene.getObjectByName('theatre').visible=false"); await pg.wait_for_timeout(8000)
        # the view is held steady; one button frees it, and puts it back
        EYE = "window.__suite.three.camera().position.toArray().map(v => +v.toFixed(3))"
        async def drag():
            await pg.mouse.move(700, 560); await pg.mouse.down(); await pg.mouse.move(820, 570, steps=6); await pg.mouse.up(); await pg.keyboard.press('ArrowRight'); await pg.wait_for_timeout(2500)
        e0 = await pg.evaluate(EYE); await drag(); await pg.mouse.wheel(0, 300); await pg.wait_for_timeout(1500); check('view_stays_still', e0 == await pg.evaluate(EYE), str(e0))
        await pg.get_by_role('button', name='Move view').click(); await pg.wait_for_timeout(500); await drag(); e1 = await pg.evaluate(EYE); check('move_view_frees_it', e1 != e0, str(e1))
        if SHOTS: await pg.screenshot(path=f'{SHOTS}/free.jpg', type='jpeg', quality=80)
        await pg.get_by_role('button', name='Keep view steady').click()
        for _ in range(40):
            await pg.wait_for_timeout(500); e2 = await pg.evaluate(EYE)
            if max(abs(a - b) for a, b in zip(e0, e2)) < 0.005: break
        check('button_brings_it_back', max(abs(a - b) for a, b in zip(e0, e2)) < 0.005, str(e2))
        out = 0; both = 0; seen = set()
        for _ in range(90):
            s = await pg.evaluate(f"(()=>{{const p={A}.proc;return p&&[p.i,p.done,p.kind,p.tool,p.held,p.ptsLeft,p.wrong,p.n]}})()")
            if not s or s[1]: break
            need = s[3] and s[3] != s[4]
            btn = await pg.evaluate("[...document.querySelectorAll('[aria-label=\"What to do now\"] button')].map(b=>b.textContent.trim())")
            if need and btn != ['Take it']: both += 1; print('board', s, btn)
            if s[2] == 'choice': await pg.evaluate(f"{A}.chooseOption(window.__sim.session.run.step.options.find(o=>o.ok).id)"); await pg.wait_for_timeout(800); continue
            r = None
            for _ in range(40):
                r = await pg.evaluate(RING)
                if r: break
                await pg.wait_for_timeout(300)
            if not r: print('no ring at', s); break
            await pg.wait_for_timeout(1200 if not need else 2500); r = await pg.evaluate(RING) or r
            if not (0 < r[0] < 1366 and 60 < r[1] < 720): out += 1; print('ring out of view', s, r, flush=True)
            if SHOTS and (s[0], bool(need)) not in seen: await pg.screenshot(path=f'{SHOTS}/g{s[0]:02d}{"a" if need else "b"}.jpg', type='jpeg', quality=80)
            seen.add((s[0], bool(need)))
            await pg.mouse.move(*r); await pg.wait_for_timeout(500); await pg.mouse.down(); await pg.wait_for_timeout(150)
            if s[2] == 'hold' and not need:
                for _ in range(200):
                    if await pg.evaluate(f"{A}.proc.i !== {s[0]} || (window.__sim.session.run.gauge()?.value ?? 0) >= 1.02"): break
                    await pg.wait_for_timeout(100)
            await pg.mouse.up(); await pg.wait_for_timeout(900)
            q = await pg.evaluate(f"(()=>{{const p={A}.proc;return p&&[p.i,p.done,p.kind,p.tool,p.held,p.ptsLeft,p.wrong,p.n]}})()")
            if q == s: print('nothing happened at', s, r); res['stuck'] = False; await pg.screenshot(path='/tmp/stuck.jpg', type='jpeg'); break
        f = await pg.evaluate("(()=>{const r=window.__sim.session.run;return r&&[r.done,r.solved,r.wrong,r.complications]})()")
        check('whole_operation_by_clicking_the_rings', f and f[0] and f[1] and f[2] == 0 and f[3] == 0, str(f))
        check('rings_in_view', out == 0, str(out)); check('board_shows_one_thing', both == 0, str(both)); check('no_page_errors', not errs, str(errs[:2]))
        print('ALL PASS' if all(res.values()) else 'FAILURES'); await b.close()
asyncio.run(main())
