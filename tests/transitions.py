# The curtain between the simulator and the theatre: it covers the change, lifts only when the new scene is loaded, and never stays.
import asyncio, sys
from playwright.async_api import async_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:4177/'
SHOTS = sys.argv[2] if len(sys.argv) > 2 else None
res = {}
def check(n, ok, d=''): res[n] = bool(ok); print('PASS' if ok else 'FAIL', n, d, flush=True)
REC = """window.__c=[];setInterval(()=>{const c=document.querySelector('[data-testid=curtain]');if(!c)return;const up=c.classList.contains('opacity-100'),s=window.__suite,a=window.__sim&&window.__sim.useApp.getState();
const k=[up,!!document.querySelector('[aria-label="3D operating theatre"]'),(s&&s.stats&&s.scene&&s.scene.getObjectByName('team')?s.scene.getObjectByName('team').children.length:0),!!(a&&a.proc)].join();const l=window.__c;if(l[l.length-1]!==k)l.push(k)},30)"""
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        ctx = await b.new_context(viewport={'width': 1440, 'height': 810}); await ctx.add_init_script(REC); pg = await ctx.new_page(); pg.set_default_timeout(150000)
        errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
        down = "document.querySelector('[data-testid=curtain]').classList.contains('opacity-0')"
        await pg.goto(BASE); await pg.wait_for_function('window.__sim'); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(3000)
        await pg.evaluate("location.hash='#suite'"); await pg.wait_for_timeout(700)
        if SHOTS: await pg.screenshot(path=SHOTS + '/t_curtain.jpg', type='jpeg', quality=85)
        await pg.wait_for_function(down); await pg.wait_for_timeout(1500)
        c = await pg.evaluate('window.__c')
        check('theatre_shown_only_when_complete', not any(k.startswith('false,true,') and not k.startswith('false,true,3') for k in c), str(c))
        if SHOTS: await pg.screenshot(path=SHOTS + '/t_entry.jpg', type='jpeg', quality=85)
        await pg.get_by_role('button', name='Leave the Surgical Suite').click(); await pg.wait_for_timeout(1000); await pg.wait_for_function(down); await pg.wait_for_timeout(1000)
        check('back_in_the_simulator', await pg.evaluate("location.hash===''&&!document.querySelector('[aria-label=\"3D operating theatre\"]')"))
        await pg.goto('about:blank'); await pg.goto(BASE + '#practice/avr'); await pg.wait_for_function("window.__sim&&window.__sim.useApp.getState().proc"); await pg.wait_for_function(down); await pg.wait_for_timeout(4000)
        c = await pg.evaluate('window.__c')
        check('practice_link_opens_straight_at_the_operation', not any(k.startswith('false,true,') and k.endswith('false') for k in c), str(c))
        r = await pg.evaluate('(()=>{const o=window.__sim.sim.root;return [o.position.x,o.position.y,o.position.z,o.scale.x].map(v=>+v.toFixed(2))})()')
        check('heart_on_its_stand', r == [0.36, 1.27, -0.76, 0.17], str(r))
        if SHOTS:
            await pg.screenshot(path=SHOTS + '/t_op.jpg', type='jpeg', quality=85)
            await pg.evaluate("window.__sim.useApp.getState().exitCase()"); await pg.wait_for_timeout(6000); await pg.screenshot(path=SHOTS + '/t_bench.jpg', type='jpeg', quality=85)
        check('no_page_errors', not errs, str(errs)); print('ALL PASS' if all(res.values()) else 'SOME FAILED'); await b.close()
asyncio.run(main())
