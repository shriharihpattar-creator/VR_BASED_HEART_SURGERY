# Pack the Z-Anatomy export (tools/za_export.py) into compact files for the web app.
#   python3 tools/build_body.py <export_dir> <public/models>
# Writes body/<layer>.bin (gzip), body/vessels.bin (gzip), body/body.json and body/texts.json.
# Coordinates: three.js Y-up metres, feet at y = 0, body facing +z.
import numpy as np, json, gzip, re, sys, os
from scipy.spatial import cKDTree

SRC, DST = sys.argv[1], sys.argv[2]
OUT = os.path.join(DST, 'body'); os.makedirs(OUT, exist_ok=True)
meta = json.load(open(f'{SRC}/meta.json'))
Z0 = float(np.load(f'{SRC}/layer_skin.npz')['v'][:, 2].min())

def to_yup(v):
    v = np.asarray(v, np.float64)
    return np.stack([v[:, 0], v[:, 2] - Z0, -v[:, 1]], 1)

def nice(name):
    n = re.sub(r'\.(g|j|t|s|i)$', '', name)
    side = ''
    m = re.search(r'\.(l|r)$', n)
    if m:
        side = ' (left)' if m.group(1) == 'l' else ' (right)'; n = n[:-2]
    n = re.sub(r'\s*\(//.*$', '', n)
    return n + side

def pack_mesh(v, n, f, pid):
    lo, hi = v.min(0), v.max(0); span = np.maximum(hi - lo, 1e-6)
    q = np.round((v - lo) / span * 65535).astype(np.uint16)
    nn = np.clip(np.round(n * 127), -127, 127).astype(np.int8)
    nv = len(v); idx32 = nv > 65535
    parts = []; buf = bytearray()
    def add(arr):
        nonlocal buf
        while len(buf) % 4: buf += b'\0'
        o = len(buf); b = arr.tobytes(); buf += b; parts.append([o, len(b)])
    add(q); add(np.c_[nn, np.zeros((nv, 1), np.int8)]); add(pid.astype(np.uint16)); add(f.astype(np.uint32 if idx32 else np.uint16))
    return bytes(buf), dict(nv=nv, nf=len(f), idx32=idx32, lo=lo.round(6).tolist(), hi=hi.round(6).tolist(), parts=parts)

COLORS = {'skin': 'skin', 'skeleton': 'bone', 'organs': 'organ', 'brain': 'brain', 'muscles': 'muscle'}
body = {'z0': Z0, 'layers': {}, 'credit': 'Z-Anatomy (CC BY-SA 4.0) / BodyParts3D (DBCLS, CC BY 4.0)'}
for L in ['skin', 'skeleton', 'organs', 'brain', 'muscles']:
    d = np.load(f'{SRC}/layer_{L}.npz')
    v = to_yup(d['v']); n = to_yup(d['n']) + np.array([0, Z0, 0]); n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    f = d['f']; pid = d['pid']
    raw, info = pack_mesh(v, n, f, pid)
    open(f'{OUT}/{L}.bin', 'wb').write(gzip.compress(raw, 9))
    parts = []
    for i, p in enumerate(meta[L]):
        sel = v[pid == i]
        c = sel.mean(0) if len(sel) else np.zeros(3)
        parts.append({'n': nice(p['name']), 't': p['text'], 'g': p['groups'][:2], 'c': c.round(4).tolist()})
    info['partsInfo'] = parts; info['kind'] = COLORS[L]
    body['layers'][L] = info
    print(L, info['nv'], info['nf'], 'gz', os.path.getsize(f'{OUT}/{L}.bin'))

# ---------------------------------------------------------------- vessels
curves = json.load(open(f'{SRC}/curves.json'))
hp = np.load(f'{SRC}/heart_parts.npz')
heart_pts = to_yup(np.concatenate([hp[k] for k in hp.files if k.endswith('|v')]))
HC = heart_pts.mean(0)
body['heart'] = {'c': HC.round(5).tolist(), 'lo': heart_pts.min(0).round(5).tolist(), 'hi': heart_pts.max(0).round(5).tolist()}

def resample(P, R):
    seg = np.linalg.norm(np.diff(P, axis=0), axis=1); cum = np.r_[0, np.cumsum(seg)]; L = cum[-1]
    if L < 1e-5: return None, None
    rr = max(float(np.median(R)), 3e-4)
    step = float(np.clip(6 * rr, 0.005, 0.025))
    n = max(2, int(np.ceil(L / step)) + 1)
    s = np.linspace(0, L, n)
    Q = np.stack([np.interp(s, cum, P[:, k]) for k in range(3)], 1); RQ = np.maximum(np.interp(s, cum, R), 3e-4)
    return Q, RQ

splines = []  # dict(curve, kind, P, R)
for ci, c in enumerate(curves):
    for s in c['splines']:
        a = np.array(s, np.float64)
        P, R = resample(to_yup(a[:, :3]), a[:, 3])
        if P is None: continue
        splines.append({'ci': ci, 'kind': c['kind'], 'P': P, 'R': R})
print('splines', len(splines), 'points', sum(len(s['P']) for s in splines))

ROOTS = {'a': ['Ascending aorta'], 'pa': ['Bifurcation of pulmonary trunk', 'Left pulmonary artery', 'Right pulmonary artery'],
         'v': ['Superior vena cava', 'Inferior vena cava (thoracic part)', 'Coronary sinus'],
         'pv': ['Right superior pulmonary vein', 'Right inferior pulmonary vein', 'Left superior pulmonary vein', 'Left inferior pulmonary vein'],
         'airway': [], 'gut': []}
GROUP = {'a': 'art', 'pa': 'part', 'v': 'ven', 'pv': 'pven', 'airway': 'air', 'gut': 'gut'}

def orient_group(idx, roots):
    """Order every spline proximal->distal (from the heart) and give network distance d per point."""
    done = {}
    for i in idx:
        nm = curves[splines[i]['ci']]['name']
        if nm in roots:
            P = splines[i]['P']
            if np.linalg.norm(P[0] - HC) > np.linalg.norm(P[-1] - HC):
                splines[i]['P'] = P[::-1].copy(); splines[i]['R'] = splines[i]['R'][::-1].copy()
            P = splines[i]['P']
            splines[i]['d'] = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))] + np.linalg.norm(P[0] - HC) * 0.5
            done[i] = True
    pending = [i for i in idx if i not in done]
    for tol in (0.004, 0.008, 0.015, 0.03, 0.06, 0.12, 1.0):
        changed = True
        while changed and pending:
            changed = False
            pts = np.concatenate([splines[i]['P'] for i in done]); dd = np.concatenate([splines[i]['d'] for i in done])
            rr = np.concatenate([splines[i]['R'] for i in done])
            tree = cKDTree(pts)
            best = []
            for i in pending:
                P = splines[i]['P']
                d0, j0 = tree.query(P[0]); d1, j1 = tree.query(P[-1])
                gap0 = d0 - max(rr[j0], splines[i]['R'][0]); gap1 = d1 - max(rr[j1], splines[i]['R'][-1])
                if min(gap0, gap1) <= tol:
                    best.append((min(gap0, gap1), i, 0 if gap0 <= gap1 else 1, j0 if gap0 <= gap1 else j1, d0 if gap0 <= gap1 else d1))
            if not best: break
            best.sort()
            for g, i, end, j, dist in best[: max(1, len(best) // 3)]:
                if end == 1:
                    splines[i]['P'] = splines[i]['P'][::-1].copy(); splines[i]['R'] = splines[i]['R'][::-1].copy()
                P = splines[i]['P']
                splines[i]['d'] = dd[j] + dist + np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
                done[i] = True; pending.remove(i); changed = True
    for i in pending:  # isolated pieces: orient by distance to heart
        P = splines[i]['P']
        if np.linalg.norm(P[0] - HC) > np.linalg.norm(P[-1] - HC):
            splines[i]['P'] = P[::-1].copy(); splines[i]['R'] = splines[i]['R'][::-1].copy()
        P = splines[i]['P']
        splines[i]['d'] = np.linalg.norm(P[0] - HC) + np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    return len(pending)

for k, roots in ROOTS.items():
    idx = [i for i, s in enumerate(splines) if s['kind'] == k]
    if not idx: continue
    if roots:
        left = orient_group(idx, set(roots))
        print(k, 'splines', len(idx), 'unattached', left)
    else:
        for i in idx:
            P = splines[i]['P']; splines[i]['d'] = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]

# vessel table + binary (x,y,z,r,d) per point
vessels = []; vidx = {}
for s in splines:
    ci = s['ci']
    if ci not in vidx:
        c = curves[ci]; vidx[ci] = len(vessels)
        vessels.append({'n': nice(c['name']), 't': c['text'], 'k': GROUP[c['kind']], 'g': c['groups'][:2]})
order = sorted(range(len(splines)), key=lambda i: (splines[i]['kind'], -float(splines[i]['R'].max())))
arr = []; table = []; off = 0
for i in order:
    s = splines[i]; n = len(s['P'])
    arr.append(np.c_[s['P'], s['R'], s['d']].astype(np.float32))
    table.append([vidx[s['ci']], off, n]); off += n
pts = np.concatenate(arr)
open(f'{OUT}/vessels.bin', 'wb').write(gzip.compress(pts.tobytes(), 9))
for vi, v in enumerate(vessels):
    sel = np.concatenate([arr[k][:, :3] for k, t in enumerate(table) if t[0] == vi])
    v['c'] = sel.mean(0).round(4).tolist()
body['vessels'] = {'count': int(off), 'splines': table, 'info': vessels}
print('vessel points', off, 'gz', os.path.getsize(f'{OUT}/vessels.bin'))

json.dump(body, open(f'{OUT}/body.json', 'w'), separators=(',', ':'))
print('body.json', os.path.getsize(f'{OUT}/body.json'))

# ---------------------------------------------------------------- texts (Wikipedia via Z-Anatomy, CC BY-SA)
T = json.load(open(f'{SRC}/texts.json'))
if os.path.exists(f'{SRC}/za_texts.json'):
    ALL = json.load(open(f'{SRC}/za_texts.json'))
    for k in ['Heart', 'Right atrium', 'Left atrium', 'Right ventricle', 'Left ventricle', 'Aorta', 'Pulmonary trunk', 'Superior vena cava',
              'Inferior vena cava', 'Pulmonary veins', 'Aortic valve', 'Pulmonary valve', 'Right atrioventricular valve', 'Left atrioventricular valve',
              'Interventricular septum', 'Papillary muscles', 'Chordae tendineae', 'Coronary sinus', 'Great cardiac vein', 'Middle cardiac vein',
              'Left coronary artery', 'Right coronary artery', 'Anterior interventricular artery', 'Circumflex artery of heart', 'Lung', 'Brain', 'Skin']:
        if k in ALL and k not in T: T[k] = ALL[k]
clean = {}
for k, s in T.items():
    s = s.split('\n==')[0]
    paras = [re.sub(r'\s+', ' ', p).strip() for p in s.split('\n\n')]
    paras = [p for p in paras if p and not (p.isupper() and len(p) < 80)]
    paras = [re.sub(r'\(\s*[,;]?\s*\)', '', p).replace(' ,', ',').replace('  ', ' ') for p in paras]
    out = ''
    for p in paras:
        if len(out) + len(p) > 700 and out: break
        out += (' ' if out else '') + p
    if out: clean[k] = out[:900]
json.dump(clean, open(f'{OUT}/texts.json', 'w'), separators=(',', ':'))
print('texts', len(clean), os.path.getsize(f'{OUT}/texts.json'))
