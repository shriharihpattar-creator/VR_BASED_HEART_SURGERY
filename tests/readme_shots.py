# Screenshots for the README and the project report (docs/screenshots). Needs `npx vite preview --port 4173`.
import asyncio, sys
from playwright.async_api import async_playwright
OUT = sys.argv[1] if len(sys.argv) > 1 else 'docs/screenshots'
FAST = open('/tmp/fast.js').read()

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width': 1440, 'height': 860})
        S = 'window.__sim.useApp.getState()'
        async def shot(name, wait=2500):
            await pg.wait_for_timeout(wait); await pg.screenshot(path=f'{OUT}/{name}.png'); print('saved', name, flush=True)
        await pg.goto('http://localhost:4173/'); await pg.wait_for_function('window.__sim && window.__sim.world.body', timeout=180000)
        await pg.evaluate(FAST)
        await shot('01-start', 3000)
        await pg.evaluate(f"{S}.go('sim')"); await pg.wait_for_timeout(1000)
        await pg.evaluate(f"{S}.setGuide(1)"); await shot('02-guide', 1500); await pg.evaluate(f"{S}.setGuide(null)")
        # pick the heart in the body
        xy = await pg.evaluate('(() => { const v = new (window.__sim.scene.position.constructor)(); window.__sim.sim.root.getWorldPosition(v); return window.__sim.project(v.x, v.y, v.z); })()')
        await pg.evaluate(f"window.__sim.useApp.setState({{ layers: {{ ...{S}.layers, skin: false }} }})"); await pg.wait_for_timeout(1500)
        await pg.mouse.click(xy[0], xy[1]); await shot('03-body', 3000)
        await pg.evaluate(f"{S}.setPick(null); {S}.setSpace('heart')"); await pg.wait_for_function('window.__sim.world.transition > 0.99', timeout=120000)
        await pg.evaluate(f"{S}.toggleView('labels')"); await shot('04-heart', 3000); await pg.evaluate(f"{S}.toggleView('labels')")
        await pg.evaluate("window.__sim.bus.emit({type:'inside', id:'LV'})"); await shot('05-inside-left-ventricle', 3500)
        await pg.evaluate("window.__sim.bus.emit({type:'outside'})"); await pg.wait_for_timeout(1200)
        await pg.evaluate(f"{S}.toggleView('slice')"); await shot('06-slice', 3000); await pg.evaluate(f"{S}.toggleView('slice')")
        await pg.evaluate(f"{S}.startCase('practice', 'mr')"); await shot('07-case', 4000)
        await pg.evaluate(f"{S}.exitCase(); {S}.practise('clip')"); await pg.wait_for_timeout(800)
        await pg.evaluate('window.__fast((r) => r.i >= 6)'); await shot('08-procedure-mitral-clip', 5000)
        await pg.evaluate(f"{S}.exitCase(); {S}.practise('stent')"); await pg.wait_for_timeout(800)
        await pg.evaluate('window.__fast((r) => r.i >= 3)'); await shot('09-procedure-stent', 5000)
        await pg.evaluate('window.__fast()'); await shot('10-debrief', 3000)
        await pg.evaluate(f"{S}.setSheet(null); {S}.exitCase(); {S}.startQuiz('conditions')"); await pg.wait_for_timeout(800)
        await pg.evaluate(f"{S}.answerQuiz(window.__sim.useApp.getState().quiz.qs[0].answer)"); await shot('11-quiz', 1500)
        await pg.evaluate(f"{S}.closeQuiz(); {S}.setSheet('progress')"); await shot('12-progress', 2500)
        await b.close()
asyncio.run(main())
