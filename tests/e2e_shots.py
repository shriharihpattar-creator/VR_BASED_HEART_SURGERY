import asyncio, sys
from playwright.async_api import async_playwright
URL = 'http://localhost:4173/'
steps = [
  ('start', []),
  ('sim', ['click:Start simulation']),
  ('xray', ['key:x']),
  ('slice', ['key:x', 'key:c']),
  ('inside', ['key:c', 'key:1', 'wait:1500']),
  ('case', ['key:o', 'wait:800', 'key:n']),
]
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width':1440,'height':860})
        logs = []
        pg.on('console', lambda m: logs.append(f'{m.type}: {m.text}') if m.type in ('error',) else None)
        pg.on('pageerror', lambda e: logs.append('PAGEERROR: ' + str(e)))
        await pg.goto(URL)
        await pg.wait_for_function('window.__sim', timeout=90000)
        await pg.wait_for_timeout(2500)
        for name, acts in steps:
            for a in acts:
                kind, val = a.split(':', 1)
                if kind == 'click': await pg.get_by_role('button', name=val).first.click()
                elif kind == 'key': await pg.keyboard.press(val)
                elif kind == 'wait': await pg.wait_for_timeout(int(val))
            await pg.wait_for_timeout(2500)
            await pg.screenshot(path=f'/home/claude/shots_v2/{name}.png')
        print('\n'.join(logs[:20]) or 'no errors')
        await b.close()
asyncio.run(main())
