"""The 3D view survives a graphics reset: WebGL context lost then restored (the renderer recovers), and lost for good
(the app starts a fresh canvas after 4 s). Usage: python3 tests/context_loss.py (needs `npx vite preview` on 4173)."""
import asyncio, sys
from playwright.async_api import async_playwright

URL = 'http://localhost:4173/'
async def main():
    ok = True
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width': 1280, 'height': 800})
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)[:300]))
        await pg.goto(URL); await pg.wait_for_function('window.__sim && window.__sim.world.body', timeout=180000)
        await pg.evaluate("window.__sim.useApp.setState({ quality: 'quest' }); window.__sim.useApp.getState().go('sim')"); await pg.wait_for_timeout(5000)
        frames = "() => window.__sim.gl.info.render.frame"
        # 1. lost, then restored by the browser: the same canvas keeps drawing
        await pg.evaluate("() => { document.querySelector('canvas').dataset.first = '1'; }")
        await pg.evaluate("() => { window.__lc = window.__sim.gl.getContext().getExtension('WEBGL_lose_context'); window.__lc.loseContext(); }")
        await pg.wait_for_timeout(800)
        shown = await pg.evaluate("() => document.body.innerText.includes('Graphics reset')")
        await pg.evaluate("() => window.__lc.restoreContext()"); await pg.wait_for_timeout(2500)
        f0 = await pg.evaluate(frames); await pg.wait_for_timeout(1500); f1 = await pg.evaluate(frames)
        same = await pg.evaluate("() => document.querySelector('canvas').dataset.first === '1'")
        r1 = shown and f1 > f0 and same and not await pg.evaluate("() => window.__sim.gl.getContext().isContextLost()")
        print('lost and restored: notice shown', shown, '| drawing again', f1 > f0, '| same canvas', same, '->', 'PASS' if r1 else 'FAIL'); ok &= r1
        # 2. lost for good: a new canvas (new context) after 4 s, and the body is back
        await pg.evaluate("() => window.__sim.gl.getContext().getExtension('WEBGL_lose_context').loseContext()")
        await pg.wait_for_timeout(9000)
        fresh = await pg.evaluate("() => { const n = document.querySelector('canvas'); return !!n && n.dataset.first !== '1'; }")
        alive = await pg.evaluate("() => !window.__sim.gl.getContext().isContextLost()")
        f0 = await pg.evaluate(frames); await pg.wait_for_timeout(1500); f1 = await pg.evaluate(frames)
        body = await pg.evaluate("() => !!window.__sim.scene.getObjectByName('body')")
        r2 = fresh and alive and f1 > f0 and body
        print('lost for good: new canvas', fresh, '| context alive', alive, '| drawing', f1 > f0, '| body back', body, '->', 'PASS' if r2 else 'FAIL'); ok &= r2
        print('page errors:', errs[:5]); ok &= not errs
        await b.close()
    print('ALL PASS' if ok else 'FAILED'); sys.exit(0 if ok else 1)
asyncio.run(main())
