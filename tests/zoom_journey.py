# Zoom journey: scroll onto the chest to lift the heart out, onto a wall to go inside (needs `npx vite preview --port 4173`).
import asyncio
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width':1280,'height':800}); errs=[]
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://localhost:4173/'); await pg.wait_for_function('window.__sim && window.__sim.world.body', timeout=180000)
        await pg.keyboard.press('Enter'); await pg.wait_for_timeout(3000)
        for i in range(80):
            c = await pg.evaluate('(() => { const S = window.__sim; const v = new (S.scene.position.constructor)(); S.sim.mainMesh.getWorldPosition(v); S.sim.root.getWorldPosition(v); return S.project(v.x, v.y, v.z); })()')
            await pg.mouse.move(c[0], c[1]); await pg.mouse.wheel(0, -100); await pg.wait_for_timeout(150)
            sp = await pg.evaluate('window.__sim.useApp.getState().space')
            if sp == 'heart': print('heart space after', i + 1, 'notches', flush=True); break
        await pg.wait_for_function('window.__sim.world.transition > 0.99', timeout=120000); await pg.wait_for_timeout(1000)
        xy = await pg.evaluate('window.__sim.project(0, 1.27, -0.62)'); await pg.mouse.move(xy[0], xy[1])
        for i in range(60):
            await pg.mouse.wheel(0, -100); await pg.wait_for_timeout(120)
            ins = await pg.evaluate('window.__sim.useApp.getState().inside')
            if ins: print('then inside after', i + 1, 'notches:', ins, flush=True); break
        await pg.wait_for_timeout(1500)
        for i in range(40):
            await pg.mouse.wheel(0, 100); await pg.wait_for_timeout(150)
            if not await pg.evaluate('window.__sim.useApp.getState().inside'): print('back outside after', i + 1, 'notches out', flush=True); break
        out = await pg.evaluate('window.__sim.useApp.getState().inside')
        print('PASS' if out is None and not errs else 'FAIL', 'errors', errs[:3]); await b.close()
asyncio.run(main())
