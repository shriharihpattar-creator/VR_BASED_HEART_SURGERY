# Screenshot harness: python3 tests/shots.py <outdir> '<json list of [name, [actions...]]>'
# actions: "click:Button name", "key:x", "wait:ms", "js:code"
import asyncio, sys, json
from playwright.async_api import async_playwright
URL = 'http://localhost:4173/'
async def main(outdir, steps):
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width':1440,'height':860})
        logs = []
        pg.on('console', lambda m: logs.append(f'{m.type}: {m.text}') if m.type in ('error','warning') else None)
        pg.on('pageerror', lambda e: logs.append('PAGEERROR: ' + str(e)))
        await pg.goto(URL)
        await pg.wait_for_function('window.__sim && window.__sim.world.body', timeout=180000)
        await pg.wait_for_timeout(2000)
        for name, acts in steps:
            for a in acts:
                kind, val = a.split(':', 1)
                if kind == 'click': await pg.get_by_role('button', name=val).first.click()
                elif kind == 'key': await pg.keyboard.press(val)
                elif kind == 'wait': await pg.wait_for_timeout(int(val))
                elif kind == 'js': print(name, await pg.evaluate(val))
                elif kind == 'clickat':
                    xy = await pg.evaluate(f'window.__sim.project({val})'); print(name, 'click', xy)
                    await pg.mouse.click(xy[0], xy[1])
                elif kind == 'mouse':
                    x, y = [float(q) for q in val.split(',')]; await pg.mouse.click(x, y)
            await pg.wait_for_timeout(2000)
            await pg.screenshot(path=f'{outdir}/{name}.png')
        print('\n'.join(logs[:30]) or 'no errors')
        await b.close()
asyncio.run(main(sys.argv[1], json.loads(sys.argv[2])))
