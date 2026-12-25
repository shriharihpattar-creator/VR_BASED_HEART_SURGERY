# A full quiz inside the WebXR emulator with controllers: Training tab → Quiz → answer 8 questions → result saved.
import asyncio, json, sys
sys.argv = ['x', sys.argv[1] if len(sys.argv) > 1 else '/tmp', 'controller']
exec(open('tests/vr_procedures.py').read().split('async def main():')[0])

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width': 1100, 'height': 700}); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(URL)
        await pg.wait_for_function('window.__sim && window.__sim.world.body && window.__iwer && window.__sim.proc', timeout=240000)
        if not await pg.evaluate("window.__sim.useApp.getState().landingStill"): await frames(pg, 5)  # the landing pauses its render loop (still picture) on slow renderers
        await pg.keyboard.press('Enter'); await pg.wait_for_timeout(2500)  # the landing page has no buttons: Enter opens the simulator, whose top bar has Enter VR
        await pg.get_by_role('button', name='Enter VR').first.click()
        await pg.wait_for_function('window.__sim.useApp.getState().xr === true', timeout=60000)
        await pg.evaluate(SETUP); await pg.evaluate("window.__vr.pose('left', [-0.25, 1.05, -0.3], [0, 0, 0, 1])")
        await pg.evaluate("window.__sim.useApp.getState().setSpace('heart')")
        await pg.wait_for_function('window.__sim.world.transition > 0.99', timeout=300000)
        await click(pg, 'vr-button:Training'); await click(pg, 'vr-button:Quiz')
        right = 0
        for n in range(8):
            q = await pg.evaluate('(() => { const z = window.__sim.useApp.getState().quiz; const q = z.qs[z.i]; return { opts: q.options, a: q.answer, i: z.i }; })()')
            pick = q['a'] if n % 3 else (q['a'] + 1) % len(q['opts'])   # every third answer wrong on purpose
            await click(pg, 'vr-button:' + q['opts'][pick])
            ok = await pg.evaluate('window.__sim.useApp.getState().quiz.picked') == pick
            if pick == q['a']: right += 1
            await click(pg, 'vr-button:' + ('Next question' if n < 7 else 'See result'))
            print('question', n + 1, 'answered' if ok else 'NOT ANSWERED', flush=True)
        z = await pg.evaluate('(() => { const z = window.__sim.useApp.getState().quiz; return { done: z.done, correct: z.correct }; })()')
        await pg.screenshot(path=f'{OUT}/vr_quiz_done.png')
        print(json.dumps(z), 'expected correct', right, 'errors', errs[:3])
        print('PASS' if z['done'] and z['correct'] == right and not errs else 'FAIL', flush=True)
        await b.close()
asyncio.run(main())
