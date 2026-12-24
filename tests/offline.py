# Offline check: after one visit the service worker has cached everything, and the app loads with no network.
# Usage: python3 tests/offline.py   (needs `npx vite preview --port 4173`)
import asyncio
from playwright.async_api import async_playwright

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        ctx = await b.new_context(viewport={'width': 1200, 'height': 760})
        pg = await ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://localhost:4173/')
        await pg.wait_for_function('window.__sim && window.__sim.world.body', timeout=180000)
        await pg.evaluate('navigator.serviceWorker.ready.then(() => true)')
        # wait until the precache holds the heart and body models
        await pg.wait_for_function('''(async () => { const ks = await caches.keys(); for (const k of ks) { const c = await caches.open(k); const r = await c.keys();
          if (r.some(q => q.url.includes('heart_mesh.mo.bin')) && r.some(q => q.url.includes('skin.bin'))) return true; } return false; })()''', timeout=120000, polling=1000)
        n = await pg.evaluate('(async () => { let n = 0; for (const k of await caches.keys()) n += (await (await caches.open(k)).keys()).length; return n; })()')
        print('cached entries:', n, flush=True)
        await ctx.set_offline(True)
        await pg.reload()
        await pg.wait_for_function('window.__sim && window.__sim.world.body && window.__sim.sim', timeout=180000)
        await pg.keyboard.press('Enter'); await pg.wait_for_timeout(1500); await pg.keyboard.press('g')
        await pg.wait_for_function('window.__sim.world.transition > 0.99', timeout=120000); await pg.wait_for_timeout(1500)
        await pg.screenshot(path='/tmp/v/offline.png')
        print('OFFLINE PASS: body and heart loaded with no network' if not errs else 'errors: ' + str(errs[:3]), flush=True)
        await b.close()

asyncio.run(main())
