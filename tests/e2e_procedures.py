# End-to-end: complete every hands-on treatment in the browser with the mouse only
# (tray buttons, clicks on the heart's target zones, held Push/Pull/action buttons, answers).
# Usage: python3 tests/e2e_procedures.py <outdir> [proc ...]   (needs `npx vite preview --port 4173`)
import asyncio, sys, json, time, os
from playwright.async_api import async_playwright

URL = 'http://localhost:4173/'
ALL = ['stent', 'occluder', 'tavr', 'clip', 'cardioversion', 'defib', 'drain', 'pacemaker', 'vsdPatch', 'avr', 'mvRepair', 'watchman', 'pfa', 'pacemaker2']

STATE = '''(() => { const S = window.__sim, r = S.session.run, p = S.useApp.getState().proc, st = r && r.step;
  return { cs: S.useApp.getState().cs && S.useApp.getState().cs.stage, sheet: S.useApp.getState().sheet, done: !!(r && r.done), i: r ? r.i : -1,
    kind: st ? st.kind : null, tool: st && st.tool || null, held: r ? r.tool : null, target: st && st.target || null,
    pt: st && st.kind === 'points' ? st.pts.find(q => !r.d.open.marks[q]) : null,
    ok: st && st.options ? st.options.find(o => o.ok).label : null, label: st && st.label || null,
    off: p ? p.offMm : null, tol: p ? p.tol : null, angle: r ? r.d.clip.angle : null, gauge: p && p.gauge ? p.gauge.value : null,
    wrong: r ? r.wrong : 0, comp: r ? r.complications : 0, toolName: st && st.tool ? window.__tools[st.tool] : null }; })()'''

OFF = '(() => { const r = window.__sim.session.run; if (!r || !r.step) return null; const c = r.ctx(r.step), t = r.tipInfo(); return c && t && t.route === c.route ? t.offMm : null; })()'

async def target_xy(pg, tid):
    return await pg.evaluate('''(id) => { const m = window.__sim.proc.targets.get(id); const v = new (window.__sim.scene.position.constructor)(); m.getWorldPosition(v);
      return window.__sim.project(v.x, v.y, v.z); }''', tid)

async def hold(pg, name, until, limit=90):
    btn = pg.get_by_role('button', name=name, exact=True).first
    await btn.hover(); await pg.mouse.down()
    t0 = time.time()
    try:
        while time.time() - t0 < limit:
            if await until(): return True
            await pg.wait_for_timeout(60)
        return False
    finally:
        await pg.mouse.up()

DRILL = {'stent': 'VF', 'tavr': 'heart block', 'occluder': 'heart block', 'clip': 'tamponade', 'watchman': 'tamponade', 'pfa': 'tamponade',
         'pacemaker': 'tamponade', 'pacemaker2': 'tamponade', 'avr': 'heart block', 'mvRepair': 'VF', 'vsdPatch': 'VF'}

async def run_proc(pg, proc, outdir, log):
    drill = proc.startswith('drill:'); proc = proc[6:] if drill else proc
    name = await pg.evaluate(f'window.__procNames["{proc}"]')
    if drill: name = f'{name} · {DRILL[proc]}'   # the Complication drills row: same procedure plus a surprise emergency
    tab = pg.get_by_role('tab', name='Practice', exact=True)   # the procedures are on the side panel's Practice tab
    if await tab.count(): await tab.first.click(); await pg.wait_for_timeout(300)
    await pg.get_by_role('button', name=name, exact=True).first.click()
    await pg.wait_for_timeout(600)
    shot_mid = False; t0 = time.time(); last = None; same = 0
    while time.time() - t0 < 600:
        s = await pg.evaluate(STATE)
        if s['done'] or s['cs'] == 'done': break
        key = (s['i'], s['kind']); same = same + 1 if key == last else 0
        if os.environ.get('XRAY_SHOTS') and key != last and await pg.locator('figure', has_text='X-ray').count():  # the X-ray card at each step
            await pg.wait_for_timeout(400); await pg.locator('figure', has_text='X-ray').first.screenshot(path=f'{outdir}/{proc}_xr_{s["i"]}.png')
        last = key
        if same > 400: log(f'{proc}: stuck at {key}'); break
        if s['tool'] and s['held'] != s['tool']:
            tray = pg.get_by_role('toolbar', name='Instrument tray')
            if await tray.get_by_role('button', name=s['toolName'], exact=True).count() == 0:  # in the other section of the tray
                for sec in ('Catheter lab', 'Surgical'):
                    if await tray.get_by_role('tab', name=sec, exact=True).get_attribute('aria-selected') != 'true':
                        await tray.get_by_role('tab', name=sec, exact=True).click(); await pg.wait_for_timeout(150); break
                continue
            await tray.get_by_role('button', name=s['toolName'], exact=True).click(); await pg.wait_for_timeout(150); continue
        k = s['kind']
        if k in ('target', 'points'):  # a zone, or the next mark of a cut or a row of stitches
            xy = await target_xy(pg, s['target'] if k == 'target' else s['pt'])
            covered = await pg.evaluate('([x, y]) => { const e = document.elementFromPoint(x, y); return !e || e.tagName !== "CANVAS"; }', xy)
            if covered:  # like a student: zoom out (Page Down) until the zone is in view
                log(f'{proc}: target {s["target"] or s["pt"]} under the interface, zooming out'); await pg.keyboard.press('PageDown'); await pg.wait_for_timeout(600); continue
            await pg.mouse.click(xy[0], xy[1]); await pg.wait_for_timeout(250); continue
        if k == 'choice':
            await pg.get_by_role('button', name=s['ok'], exact=True).first.click(); await pg.wait_for_timeout(250); continue
        if k == 'rotate':
            a = s['angle']
            if abs(a) > 8:
                dev = 'catheter' if proc == 'pfa' else 'clip'
                nm = f'Turn the {dev} left' if a > 0 else f'Turn the {dev} right'
                async def ok():
                    q = await pg.evaluate('window.__sim.session.run.d.clip.angle'); return abs(q) <= 6
                await hold(pg, nm, ok); continue
            await pg.get_by_role('button', name=s['label'], exact=True).first.click(); await pg.wait_for_timeout(250); continue
        if k == 'reach':
            i0 = s['i']
            async def moved():
                return (await pg.evaluate('window.__sim.session.run.i')) != i0
            await hold(pg, 'Push the catheter', moved); continue
        off, tol = s['off'], s['tol']
        if off is not None and tol is not None and abs(off) > tol * 0.5:
            fine = abs(off) < 14
            nm = ('Push slowly' if fine else 'Push the catheter') if off < 0 else ('Pull back slowly' if fine else 'Pull the catheter back')
            async def close():
                q = await pg.evaluate(OFF)
                return q is None or abs(q) <= tol * 0.4 or (q > 0) != (off > 0) or (not fine and abs(q) < 10)
            await hold(pg, nm, close); await pg.wait_for_timeout(150); continue
        if k == 'place':
            await pg.wait_for_timeout(200); continue
        if k == 'press':
            if not shot_mid and proc not in ('vsdPatch', 'avr', 'mvRepair'): await pg.screenshot(path=f'{outdir}/{proc}_mid.png'); shot_mid = True
            await pg.get_by_role('button', name=s['label'], exact=True).first.click(); await pg.wait_for_timeout(300); continue
        if k == 'hold':
            pass
            async def full():
                g = await pg.evaluate('(() => { const p = window.__sim.useApp.getState().proc; return p ? [p.gauge ? p.gauge.value : 1, p.kind, p.i] : [1, null, -1]; })()')
                if g[2] != s['i'] or g[1] != 'hold': return True
                return g[0] >= 1.02
            await hold(pg, s['label'], full)
            if not shot_mid: await pg.screenshot(path=f'{outdir}/{proc}_mid.png'); shot_mid = True
            await pg.wait_for_timeout(200); continue
        await pg.wait_for_timeout(100)
    await pg.wait_for_timeout(1200)
    s = await pg.evaluate(STATE)
    await pg.screenshot(path=f'{outdir}/{proc}_debrief.png')
    deb = await pg.get_by_role('dialog', name='Operation report').count()
    sx = await pg.evaluate('(() => { const r = window.__sim.session.run; return r && r.sx ? { recognised: r.sx.recognised != null, rescued: r.sx.rescued != null } : null; })()')
    res = dict(proc=('drill:' if drill else '') + proc, done=s['done'], wrong=s['wrong'], complications=s['comp'], debrief=deb > 0, seconds=round(time.time() - t0), **({'surprise': sx} if drill else {}))
    # the objective assessment: shown with its label, saved with the attempt
    res['assessment'] = await pg.evaluate('''(async () => { const a = window.__sim.useApp.getState().cs && window.__sim.useApp.getState().cs.assessment;
      const shown = !!document.querySelector('[data-testid=assessment-label]');
      return a ? { overall: a.overall, domains: a.domains.map(d => d.score), steps: a.steps.length, pathMm: a.totals.pathMm, label: a.label, shown } : null; })()''')
    # the saved action log replays to the same run; the scripted reference comparison is shown with its label
    await pg.wait_for_timeout(1500)
    res['replay'] = await pg.evaluate('''(async () => { const S = window.__sim; const list = await S.attempts.listAttempts(); const last = list[list.length - 1];
      if (!last || !last.replay) return null; const r = S.replay.replay(JSON.parse(JSON.stringify(last.replay)), S.session.geo);
      return { ok: r.ok, identical: r.ok && r.identical, missing: r.ok ? r.missing.length : -1, actions: last.replay.actions.length,
        refShown: !!document.querySelector('[data-testid=reference-label]') }; })()''')
    log(json.dumps(res))
    if deb:  # the debrief's own close button must work (it sits over the 3D view)
        await pg.get_by_role('dialog', name='Operation report').get_by_role('button', name='Close').click(); await pg.wait_for_timeout(800)
        res['debrief'] = await pg.evaluate('window.__sim.useApp.getState().sheet') is None
        log(json.dumps(res))
        await pg.get_by_role('button', name='Exit training', exact=True).first.click(); await pg.wait_for_timeout(800)
    return res

async def main(outdir, procs):
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width': 1440, 'height': 860})
        errs = []
        pg.on('pageerror', lambda e: errs.append('PAGEERROR: ' + str(e)))
        pg.on('console', lambda m: errs.append('console.error: ' + m.text) if m.type == 'error' else None)
        await pg.goto(URL); await pg.wait_for_function('window.__sim && window.__sim.world.body && window.__sim.proc', timeout=180000)
        await pg.keyboard.press('Enter'); await pg.wait_for_timeout(800)
        await pg.keyboard.press('g'); await pg.wait_for_timeout(2500)
        await pg.evaluate('window.__tools = window.__sim.defs.tools; window.__procNames = window.__sim.defs.procNames;')
        out = []
        for proc in procs: out.append(await run_proc(pg, proc, outdir, lambda m: print(m, flush=True)))
        print('page errors:', errs[:10] or 'none', flush=True)
        ok = all(r['done'] and r['debrief'] and (r.get('assessment') or {}).get('shown') and (r.get('assessment') or {}).get('label') == 'Training feedback, not clinically validated.' and (r.get('replay') or {}).get('identical') and (r.get('replay') or {}).get('refShown') and r['wrong'] == 0 and r['complications'] == 0 and (not r['proc'].startswith('drill:') or (r.get('surprise') or {}).get('rescued')) for r in out) and not errs
        print('ALL PASS' if ok else 'FAILURES', flush=True)
        await b.close()

asyncio.run(main(sys.argv[1], sys.argv[2:] or ALL))
