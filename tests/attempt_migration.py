# Old saved attempts survive the assessment update: seed IndexedDB with a record in the pre-assessment format,
# load the app, and check the record is listed unchanged and exported next to a new one.
# Usage: python3 tests/attempt_migration.py   (needs `npx vite preview --port 4173`)
import asyncio, json, csv, io
from playwright.async_api import async_playwright

URL = 'http://localhost:4173/'
OLD = dict(date='2026-11-01T10:00:00.000Z', mode='practice', condition='stemi', conditionName='Heart attack', diagnosis='Heart attack',
           diagnosisCorrect=True, treatment='Stent', treatmentCorrect=True, wrongDiagnoses=0, wrongTreatments=0, wrongActions=1, complications=0,
           hints=0, secondsToDiagnosis=30, totalSeconds=200, solved=True, score=92)

SEED = '''(old) => new Promise((res) => {
  const r = indexedDB.open('cardioverse', 2);
  r.onupgradeneeded = () => { const db = r.result; db.createObjectStore('attempts', { keyPath: 'id', autoIncrement: true }); db.createObjectStore('quizzes', { keyPath: 'id', autoIncrement: true }); };
  r.onsuccess = () => { const tx = r.result.transaction('attempts', 'readwrite'); tx.objectStore('attempts').add(old); tx.oncomplete = () => { r.result.close(); res(true); }; };
  r.onerror = () => res(false);
})'''

async def main():
    out = {}
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = await b.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(URL + '?seed=1'); await pg.wait_for_timeout(500)
        await pg.evaluate("() => new Promise(r => { const d = indexedDB.deleteDatabase('cardioverse'); d.onsuccess = d.onerror = d.onblocked = () => r(true); })")
        out['seeded'] = await pg.evaluate(SEED, OLD)
        await pg.reload(); await pg.wait_for_function('!!(window.__sim && window.__sim.attempts)', timeout=60000)
        # the app's own attempts module, exposed on window.__sim for tests
        res = await pg.evaluate('''async () => { const A = window.__sim.attempts; if (!A) return { missing: true };
          const before = await A.listAttempts();
          await A.saveAttempt({ ...before[0], id: undefined, date: new Date().toISOString(), score: 80, procedure: 'stent',
            assessment: { version: 'osats-inspired-1.0', procedure: 'stent', procedureVersion: 'x', sampleHz: 10, label: 'Training feedback, not clinically validated.',
              totals: { seconds: 10, pathMm: 1, netMm: 1, contactS: 0, forceIntegral: 0, highForceS: 0, peakForce: 0, hesitations: 0, hesitationS: 0, toolSwaps: 1, requiredToolSwaps: 1, wrong: 0, complications: 0, hints: 0, steps: 1 },
              steps: [], events: [], surprise: null, solved: true, domains: [{ id: 'knowledge', name: 'k', score: 5, basis: '' }], overall: 5, feedback: [] } });
          const after = await A.listAttempts();
          const csv = A.toCSV(after).split('\\n');
          return { before: before.length, oldScore: before[0].score, oldV: before[0].v, oldAssessment: before[0].assessment === undefined,
            after: after.length, newV: after[1].v, csv: csv.join('\\n'),
            dbVersion: await new Promise(r => { const q = indexedDB.open('cardioverse'); q.onsuccess = () => { r(q.result.version); q.result.close(); }; }) }; }''')
        rows = list(csv.reader(io.StringIO(res.pop('csv', '')))) if 'csv' in res else []
        res['csvRows'] = len(rows); res['sameCols'] = len(rows) == 3 and len({len(r) for r in rows}) == 1
        res['newNote'] = rows[2][-1] if len(rows) == 3 else None
        out.update(res); out['errors'] = errs
        await b.close()
    ok = out.get('seeded') and out.get('before') == 1 and out.get('oldScore') == 92 and out.get('oldV') == 1 and out.get('oldAssessment') \
        and out.get('after') == 2 and out.get('newV') == 2 and out.get('sameCols') and out.get('newNote') == 'Training feedback, not clinically validated.' and out.get('dbVersion') == 2 and not out['errors']
    print(json.dumps(out, indent=1)); print('ALL PASS' if ok else 'FAILURES')

asyncio.run(main())
