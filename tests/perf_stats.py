# Draw calls, triangles and particles in each view (from three.js renderer.info), compared with the
# performance budget. Frame rates here come from a software renderer and are not meaningful.
import asyncio, json, sys
from playwright.async_api import async_playwright
STATS = '(() => { const i = window.__sim.gl.info.render; return { calls: i.calls, tris: i.triangles, points: i.points }; })()'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width': 1440, 'height': 860})
        await pg.goto('http://localhost:4173/'); await pg.wait_for_function('window.__sim && window.__sim.world.body', timeout=180000)
        out = {}; imgs = {}
        async def grab(name):
            await pg.wait_for_timeout(2500); out[name] = await pg.evaluate(STATS)
        for q in ['high', 'quest']:
            await pg.evaluate(f"window.__sim.useApp.getState().setQuality('{q}')")
            await pg.evaluate("window.__sim.useApp.getState().go('sim'); window.__sim.useApp.getState().setSpace('body')")
            await pg.wait_for_function('window.__sim.world.transition < 0.01', timeout=120000); await grab(f'{q}: body view')
            await pg.evaluate("window.__sim.useApp.setState({ view: { xray: false, slice: false, elec: false, flow: true, labels: false } })")
            await pg.evaluate("window.__sim.useApp.getState().setSpace('heart')")
            await pg.wait_for_function('window.__sim.world.transition > 0.99', timeout=120000); await grab(f'{q}: heart view')
            await pg.evaluate("window.__sim.bus.emit({type:'inside', id:'LV'})"); await grab(f'{q}: inside the left ventricle')
            await pg.evaluate("window.__sim.bus.emit({type:'outside'})"); await pg.wait_for_timeout(800)
            await pg.evaluate("window.__sim.useApp.getState().practise('clip')"); await grab(f'{q}: procedure (mitral clip)')
            if q == 'high':
                # X-ray image read-back: main-thread time per image, synchronous vs asynchronous (software GPU, relative only)
                for mode in ['sync', 'async']:
                    await pg.evaluate(f"(() => {{ const I = window.__sim.imaging; I.async = {'true' if mode == 'async' else 'false'}; I.cpuMs = 0; I.renders = 0; window.__sim.frameStats.resetAttempt(); }})()")
                    await pg.wait_for_timeout(8000)
                    imgs[mode] = await pg.evaluate("(() => { const I = window.__sim.imaging, f = window.__sim.frameStats.attemptSummary(); return { images: I.renders, msPerImage: I.renders ? Math.round(I.cpuMs / I.renders * 100) / 100 : null, frameP50: f && f.p50, frameP95: f && f.p95, frameP99: f && f.p99 }; })()")
            await pg.evaluate("window.__sim.useApp.getState().exitCase()")
        for k, v in out.items(): print(f'{k:40s} draw calls {v["calls"]:4d}   triangles {v["tris"]:8d}   points {v["points"]:6d}', flush=True)
        for k, v in imgs.items(): print(f'X-ray read-back {k:5s}: {v}', flush=True)
        await b.close()
asyncio.run(main())
