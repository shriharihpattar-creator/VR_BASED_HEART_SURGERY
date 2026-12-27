# 'Watch all' at the heart workstation carries each operation to the end without a mistake. Usage: suite_watch.py avr mvRepair ...
import asyncio, sys
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        ok=True
        for P in sys.argv[1:]:
            pg=await b.new_page(viewport={'width':360,'height':240}); pg.set_default_timeout(200000); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)[:200]))
            await pg.goto('http://localhost:4177/#practice/'+P)
            await pg.wait_for_function("window.__suite&&window.__suite.snap&&window.__sim&&window.__sim.useApp.getState().proc",timeout=240000); await pg.wait_for_timeout(3000)
            # the logic is under test, not the picture: hide the costly parts so steps run at a normal pace
            await pg.evaluate("(()=>{const s=window.__suite.scene;for(const n of ['theatre','team'])s.getObjectByName(n).visible=false;window.__sim.sim.root.visible=false;})()")
            await pg.evaluate("[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Watch all').click()")
            s=None; last=None
            for _ in range(500):
                await pg.wait_for_timeout(1000)
                s=await pg.evaluate("(()=>{const r=window.__sim.session.run,a=window.__sim.useApp.getState();return r?[r.i,r.steps.length,r.done,r.solved,r.wrong,r.complications,a.cs&&a.cs.stage]:null})()")
                if s != last: last = s; print(P, s, flush=True)
                if s is None or s[2]: break
            good=bool(s and s[2] and s[3] and s[4]==0 and not errs); ok&=good
            print('PASS' if good else 'FAIL','watch_all',P,s,errs[:2],flush=True); await pg.close()
        print('ALL PASS' if ok else 'FAILURES'); await b.close()
asyncio.run(main())
