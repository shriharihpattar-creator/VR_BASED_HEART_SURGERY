# Build the simulation heart from the real Z-Anatomy heart (exported by tools/za_export.py).
#   python3 tools/build_real_heart.py <export_dir> <public/models>
# Produces heart_data.json + heart_mesh.bin (gzip) in the same layout HeartSim already reads, with landmarks
# (valves, flow paths, conduction, inside stops, VSD variant) measured on the real anatomy.
# Heart frame: h = K * (body_yup - c), K = 8 (so 1 unit = 12.5 cm), body_yup as in tools/build_body.py.
import numpy as np, json, gzip, sys, os
import trimesh, networkx as nx
from scipy.spatial import cKDTree

SRC, DST = sys.argv[1], sys.argv[2]
body = json.load(open(f'{DST}/body/body.json'))
Z0 = body['z0']; K = 8.0
hp = np.load(f'{SRC}/heart_parts.npz')
curves = {c['name']: c for c in json.load(open(f'{SRC}/curves.json'))}

def yup(v):
    v = np.asarray(v, np.float64); return np.stack([v[:, 0], v[:, 2] - Z0, -v[:, 1]], 1)
CH = ['Right ventricle', 'Left ventricle', 'Right atrium', 'Left atrium']
allc = np.concatenate([yup(hp[n + '|v']) for n in CH])
HC = (allc.min(0) + allc.max(0)) / 2
def H(v): return (yup(v) - HC) * K
def nrm(v): v = np.asarray(v, float); return v / np.linalg.norm(v)
mm = K / 1000.0  # one millimetre in heart units

# ------------------------------------------------------------------ meshes
def load(name):
    m = trimesh.Trimesh(H(hp[name + '|v']), hp[name + '|f'], process=True)
    # orient every connected body so normals point out of the tissue
    parts = m.split(only_watertight=False)
    fixed = []
    for p in parts:
        tri = p.triangles; vol = np.einsum('ij,ij->i', tri[:, 0], np.cross(tri[:, 1], tri[:, 2])).sum() / 6
        if vol < 0: p.invert()
        fixed.append(p)
    m = trimesh.util.concatenate(fixed); m.merge_vertices()
    return m

REG = {'RV': 0, 'LV': 1, 'RA': 2, 'LA': 3, 'aorta': 4, 'pa': 5, 'svc': 6, 'ivc': 7, 'pv': 8}
M = {k: load(n) for k, n in zip(['RV', 'LV', 'RA', 'LA'], CH)}
PAP = {'RV': ['Anterior papillary muscle of right ventricle', 'Inferior papillary muscle of right ventricle', 'Septal papillary muscle of right ventricle'],
       'LV': ['Inferior papillary muscle of left ventricle']}
PM = {k: [load(n) for n in v] for k, v in PAP.items()}
trunk = load('Pulmonary trunk')

def inner_flags(m):
    """1 where the surface faces a cavity of the same chamber (endocardium), 0 on the outside."""
    o = m.vertices + m.vertex_normals * (0.15 * mm)
    loc, ri, _ = m.ray.intersects_location(o, m.vertex_normals, multiple_hits=False)
    hit = np.zeros(len(o), bool)
    d = np.linalg.norm(loc - o[ri], axis=1); hit[ri[d < 80 * mm]] = True
    return hit

def smooth_attr(m, a, it=3):
    a = a.astype(float); adj = m.vertex_neighbors
    for _ in range(it):
        a = np.array([0.5 * a[i] + 0.5 * a[nb].mean() if len(nb) else a[i] for i, nb in enumerate(adj)])
    return a

inner = {k: inner_flags(m) for k, m in M.items()}
for k in M: print(k, 'verts', len(M[k].vertices), 'inner frac', inner[k].mean().round(3))
cav = {k: M[k].vertices[inner[k]].mean(0) for k in M}  # rough cavity centres

# ------------------------------------------------------------------ boundary loops -> valve annuli
def loops(m):
    e = m.edges_sorted; u, c = np.unique(e, axis=0, return_counts=True)
    G = nx.Graph(); G.add_edges_from(u[c == 1].tolist())
    return [m.vertices[list(cc)] for cc in nx.connected_components(G) if len(cc) > 12]

def ring(P):
    c = P.mean(0); U, S, Vt = np.linalg.svd(P - c); n = Vt[2]
    r = np.linalg.norm((P - c) - np.outer((P - c) @ n, n), axis=1).mean()
    return c, n, r

LP = {k: [ring(P) + (P,) for P in loops(M[k])] for k in M}
for k, L in LP.items():
    print(k, 'loops', [(len(x[3]), np.round(x[0], 3).tolist(), round(x[2] / mm, 1)) for x in L])

asc = curves['Ascending aorta']['splines'][0]; asc = H(np.array(asc)[:, :3])
if np.linalg.norm(asc[0] - cav['LV']) > np.linalg.norm(asc[-1] - cav['LV']): asc = asc[::-1]

def pick(k, target):
    return min(LP[k], key=lambda x: np.linalg.norm(x[0] - target))

mit = pick('LV', cav['LA']); aor = pick('LV', asc[0]); tri_ = pick('RV', cav['RA'])
tv = trunk.vertices
_tr = sorted([ring(P) + (P,) for P in loops(trunk)], key=lambda x: np.linalg.norm(x[0] - cav['RV'])); pul = _tr[0]
def valve(lp, frm, to, k, kind):
    c, n, r, P = lp
    if np.dot(n, to - frm) < 0: n = -n
    a = nrm(np.cross(n, [0.3, 1, 0.2])); b = np.cross(n, a)
    th = np.arctan2((P - c) @ b, (P - c) @ a); rad = np.linalg.norm((P - c) - np.outer((P - c) @ n, n), axis=1)
    bins = np.linspace(-np.pi, np.pi, 37); rr = []
    for i in range(36):
        s = (th >= bins[i]) & (th < bins[i + 1]); rr.append(rad[s].mean() if s.any() else r)
    rr = np.array(rr); rr = np.convolve(np.r_[rr[-2:], rr, rr[:2]], np.ones(5) / 5, 'valid')
    return dict(c=c, n=n, a=a, b=b, r=float(r), rr=rr, k=k, kind=kind)
V = {'tricuspid': valve(tri_, cav['RA'], cav['RV'], 3, 'av'),
     'mitral': valve(mit, cav['LA'], cav['LV'], 2, 'av'),
     'aortic': valve(aor, cav['LV'], asc[min(2, len(asc) - 1)], 3, 'sl'),
     'pulmonary': valve(pul, cav['RV'], _tr[-1][0], 3, 'sl')}
for k, v in V.items(): print(k, np.round(v['c'], 3), 'r mm', round(v['r'] / mm, 1), 'n', np.round(v['n'], 2))

# ------------------------------------------------------------------ axis
B = (V['mitral']['c'] + V['tricuspid']['c']) / 2
lvo = M['LV'].vertices[~inner['LV']]
apex = lvo[np.argmax((lvo - B) @ nrm(cav['LV'] - B))]
d = nrm(apex - B); L = float(np.linalg.norm(apex - B))
er = cav['RV'] - cav['LV']; er = nrm(er - d * np.dot(er, d)); ep = np.cross(d, er)
def axial(P): return (np.atleast_2d(P) - B) @ d
print('axis L', round(L, 3), 'mm', round(L / mm, 1), 'apex', apex.round(3))

# ------------------------------------------------------------------ vessels (thick-walled tubes)
def centre(name, i=0, maxlen=None, from_pt=None):
    s = np.array(curves[name]['splines'][i], float); P = H(s[:, :3]); R = s[:, 3] * K
    ref = from_pt if from_pt is not None else np.zeros(3)
    if np.linalg.norm(P[-1] - ref) < np.linalg.norm(P[0] - ref): P, R = P[::-1], R[::-1]
    if maxlen:
        cum = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
        keep = cum <= maxlen * K
        if keep.sum() < len(P):
            j = keep.sum(); t = (maxlen * K - cum[j - 1]) / max(cum[j] - cum[j - 1], 1e-9)
            P = np.r_[P[:j], [P[j - 1] + t * (P[j] - P[j - 1])]]; R = np.r_[R[:j], [R[j - 1]]]
        else:
            P, R = P, R
    return P, np.maximum(R, 0.4 * mm)

def resample(P, R, step):
    cum = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    n = max(3, int(np.ceil(cum[-1] / step)) + 1); s = np.linspace(0, cum[-1], n)
    Q = np.stack([np.interp(s, cum, P[:, k]) for k in range(3)], 1)
    # light smoothing keeps the ends fixed
    for _ in range(2): Q[1:-1] = 0.5 * Q[1:-1] + 0.25 * (Q[:-2] + Q[2:])
    return Q, np.interp(s, cum, R)

def tube(P, R, seg=28, wall=0.12, cap0=True, cap1=True):
    n = len(P); T = np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True)
    N = np.zeros_like(P); N[0] = nrm(np.cross(T[0], [0.2, 1, 0.1] if abs(T[0][1]) < 0.9 else [1, 0, 0]))
    for i in range(1, n):
        v = N[i - 1] - T[i] * np.dot(N[i - 1], T[i]); N[i] = nrm(v)
    Bn = np.cross(T, N)
    ang = np.linspace(0, 2 * np.pi, seg, endpoint=False); ca, sa = np.cos(ang), np.sin(ang)
    dirs = ca[None, :, None] * N[:, None, :] + sa[None, :, None] * Bn[:, None, :]     # n x seg x 3
    outer = P[:, None, :] + dirs * R[:, None, None]; innerv = P[:, None, :] + dirs * (R * (1 - wall))[:, None, None]
    V_ = np.r_[outer.reshape(-1, 3), innerv.reshape(-1, 3)]
    Nn = np.r_[dirs.reshape(-1, 3), -dirs.reshape(-1, 3)]
    inn = np.r_[np.zeros(n * seg), np.ones(n * seg)]
    F = []; off = n * seg
    for i in range(n - 1):
        for j in range(seg):
            a, b = i * seg + j, i * seg + (j + 1) % seg; c_, d_ = a + seg, b + seg
            F += [[a, c_, b], [b, c_, d_]]                      # outer, facing out
            F += [[off + a, off + b, off + c_], [off + b, off + d_, off + c_]]   # inner, facing lumen
    def cap(i, sign):
        nonlocal V_, Nn, inn, F
        base = len(V_)
        V_ = np.r_[V_, outer[i], innerv[i]]; Nn = np.r_[Nn, np.repeat(T[i][None] * sign, 2 * seg, 0)]; inn = np.r_[inn, np.zeros(2 * seg)]
        for j in range(seg):
            a, b = base + j, base + (j + 1) % seg; c_, d_ = a + seg, b + seg
            F += [[a, b, c_], [b, d_, c_]] if sign > 0 else [[a, c_, b], [b, c_, d_]]
    if cap0: cap(0, -1)
    if cap1: cap(n - 1, 1)
    return np.asarray(V_), np.asarray(Nn), np.asarray(F), inn

ves = []  # (region, P, R)
def addv(reg, P, R, step=2.5):
    Q, RQ = resample(P, R, step * mm); ves.append((reg, Q, RQ))
# aorta: ascending + arch + start of descending
ao = [centre('Ascending aorta', from_pt=cav['LV'])]
arch = centre('Aortic arch', from_pt=ao[0][0][-1]); thor = centre('Thoracic aorta', maxlen=0.025, from_pt=arch[0][-1])
aoP = np.r_[ao[0][0], arch[0][1:], thor[0][1:]]; aoR = np.r_[ao[0][1], arch[1][1:], thor[1][1:]]
aoP[0] = V['aortic']['c'] - V['aortic']['n'] * 1.5 * mm; aoR[0] = V['aortic']['r'] * 1.05
addv('aorta', aoP, aoR)
for nm in ['Brachiocephalic trunk', 'Left common carotid artery', 'Left subclavian artery']:
    addv('aorta', *centre(nm, maxlen=0.022, from_pt=arch[0][len(arch[0]) // 2]), step=2)
# pulmonary trunk from its two rims, then the branches
tl = loops(trunk); tr = sorted([ring(P) for P in tl], key=lambda x: np.linalg.norm(x[0] - V['pulmonary']['c']))
bif = centre('Bifurcation of pulmonary trunk', from_pt=tr[0][0])
pa0 = V['pulmonary']['c'] - V['pulmonary']['n'] * 1.5 * mm
paP = np.array([pa0, tr[0][0], (tr[0][0] + tr[-1][0]) / 2, tr[-1][0]]); paR = np.array([V['pulmonary']['r'] * 1.05, tr[0][2], (tr[0][2] + tr[-1][2]) / 2, tr[-1][2]])
addv('pa', paP, paR)
for nm in ['Left pulmonary artery', 'Right pulmonary artery']:
    P, R = centre(nm, maxlen=0.035, from_pt=tr[-1][0]); P = np.r_[[tr[-1][0]], P]; R = np.r_[[tr[-1][2] * 0.85], R]; addv('pa', P, R)
# venae cavae and pulmonary veins (start at the atrium)
svcP, svcR = centre('Superior vena cava', from_pt=cav['RA']); addv('svc', svcP, svcR)
ivcP, ivcR = centre('Inferior vena cava (thoracic part)', maxlen=0.016, from_pt=cav['RA'])
ivc2 = (ivcP[-1:], ivcR[-1:])
addv('ivc', ivcP, ivcR)
pvs = []
for nm in ['Right superior pulmonary vein', 'Right inferior pulmonary vein', 'Left superior pulmonary vein', 'Left inferior pulmonary vein']:
    P, R = centre(nm, maxlen=0.022, from_pt=cav['LA']); addv('pv', P, R); pvs.append((P, R))

# ------------------------------------------------------------------ coronary vessels (separate tubes in the app)
GREAT = {'Ascending aorta', 'Aortic arch', 'Thoracic aorta', 'Superior vena cava', 'Inferior vena cava (thoracic part)', 'Bifurcation of pulmonary trunk',
         'Left pulmonary artery', 'Right pulmonary artery', 'Coronary sinus'}
lo, hi = allc.min(0), allc.max(0)
cor = {}; lad_main = None
for nm, c in curves.items():
    if c['kind'] not in ('a', 'v') or nm in GREAT or 'Septal branch' in nm: continue
    for i, s in enumerate(c['splines']):
        a = np.array(s, float); P = yup(a[:, :3])
        if not ((P > lo - 0.006) & (P < hi + 0.006)).all(1).mean() > 0.9: continue
        if nm.startswith(('Hepatic', 'Internal thoracic', 'Posterior intercostal', 'Anterior intercostal', 'Bronchial', 'Oesophageal', 'Pericardiaco', 'Inferior phrenic', 'Superior phrenic', 'Azygos', 'Hemi')): continue
        Q, RQ = resample(H(a[:, :3]), np.maximum(a[:, 3] * K, 0.45 * mm), 1.6 * mm)
        key = f'{nm}#{i}'
        disp = nm.split(' (//')[0] if not nm.startswith('?') else ('Cardiac vein' if c['kind'] == 'v' else 'Coronary artery branch')
        cor[key] = dict(p=Q.round(4).tolist(), rr=RQ.round(4).tolist(), r=float(RQ.mean().round(4)), t='a' if c['kind'] == 'a' else 'v', n=disp)
cs = curves['Coronary sinus']['splines'][0]
Q, RQ = resample(H(np.array(cs)[:, :3]), np.array(cs)[:, 3] * K, 1.6 * mm)
cor['Coronary sinus#0'] = dict(p=Q.round(4).tolist(), rr=RQ.round(4).tolist(), r=float(RQ.mean().round(4)), t='v', n='Coronary sinus')
lads = [k for k in cor if k.startswith('Anterior interventricular artery#')]
lad_key = max(lads, key=lambda k: len(cor[k]['p']))
LADP = np.array(cor[lad_key]['p'])
if np.linalg.norm(LADP[0] - aor[0]) > np.linalg.norm(LADP[-1] - aor[0]):
    for f_ in ('p', 'rr'): cor[lad_key][f_] = cor[lad_key][f_][::-1]
    LADP = LADP[::-1]
cor['LAD'] = cor.pop(lad_key)
print('coronary splines', len(cor), 'LAD pts', len(LADP))

# ------------------------------------------------------------------ assemble mesh + attributes
vs, ns, fs, regs, inns = [], [], [], [], []
def push(v, n, f, reg, inn):
    off = sum(len(x) for x in vs); vs.append(v); ns.append(n); fs.append(f + off); regs.append(np.full(len(v), reg)); inns.append(inn)
for k in ['RV', 'LV', 'RA', 'LA']:
    m = M[k]; push(m.vertices, m.vertex_normals, m.faces, REG[k], smooth_attr(m, inner[k], 2))
for k, lst in PM.items():
    for m in lst: push(m.vertices, m.vertex_normals, m.faces, REG[k], np.ones(len(m.vertices)))
for reg, P, R in ves:
    v, n, f, inn = tube(P, R, seg=32 if R.max() > 6 * mm else 20); push(v, n, f, REG[reg], inn)
Vv = np.concatenate(vs); Nn = np.concatenate(ns); Ff = np.concatenate(fs); Rg = np.concatenate(regs); In = np.concatenate(inns)
chamber = Rg <= 3

# fat: along coronary vessels and the AV groove, on the outer surface only
big = [np.array(c['p']) for k, c in cor.items() if c['r'] > 0.9 * mm]
bigr = np.concatenate([np.array(c['rr']) for k, c in cor.items() if c['r'] > 0.9 * mm])
tree = cKDTree(np.concatenate(big)); dc, jc = tree.query(Vv)
fat_c = np.clip(((6.0 * mm + 2.8 * bigr[jc]) - dc) / (5 * mm), 0, 1)
a_ = axial(Vv)
fat_av = np.clip(1 - np.abs(a_ - 0.3 * mm) / (10 * mm), 0, 1) * 0.9
rng = np.random.default_rng(3)
fat = np.maximum(fat_c, fat_av) * (In < 0.5) * chamber
# LAD territory (for the heart attack scenario): myocardium downstream of the plaque
cut = len(LADP) // 4
dl, _ = cKDTree(LADP[cut:]).query(Vv)
dl = dl - In * 9 * mm
lad = np.clip((24 * mm - dl) / (14 * mm), 0, 1) * np.isin(Rg, [0, 1]) * np.where(Rg == 0, 0.5, 1.0) * (a_ > 0.15 * L)
print('verts', len(Vv), 'tris', len(Ff), 'fat>0.5', (fat > 0.5).mean().round(3), 'lad>0.5', (lad > 0.5).mean().round(3))


# ambient occlusion (baked per vertex): short hemisphere rays against the whole heart
whole = trimesh.Trimesh(Vv, Ff, process=False)
rng = np.random.default_rng(7); NR = 20
dirs = rng.normal(size=(NR, 3)); dirs /= np.linalg.norm(dirs, axis=1, keepdims=True)
occ = np.zeros(len(Vv)); maxd = 11 * mm
for k in range(NR):
    dk = np.where(((Nn @ dirs[k]) < 0)[:, None], -dirs[k], dirs[k])  # flip into the hemisphere
    w = np.abs(Nn @ dirs[k])
    o = Vv + Nn * (0.2 * mm)
    loc, ri, _ = whole.ray.intersects_location(o, dk, multiple_hits=False)
    dist = np.full(len(Vv), np.inf); dist[ri] = np.linalg.norm(loc - o[ri], axis=1)
    occ += w * np.clip(1 - dist / maxd, 0, 1)
ao = 1 - np.clip(occ / (NR * 0.5), 0, 1)
print('ao mean', ao.mean().round(3), 'p10', np.percentile(ao, 10).round(3))

# ------------------------------------------------------------------ VSD variant: a hole through the muscular septum
lvO = M['LV'].vertices[~inner['LV']]; rvTree = cKDTree(M['RV'].vertices)
dd_, _ = rvTree.query(lvO); sept = lvO[dd_ < 2.5 * mm]
sa = axial(sept); band = sept[(sa > 0.3 * L) & (sa < 0.5 * L)]
vsd_c = band.mean(0)
vsd_n = cav['RV'] - cav['LV']; vsd_n = nrm(vsd_n - d * np.dot(vsd_n, d))
vsd_r = 5.5 * mm
cen = Vv[Ff].mean(1); rel = cen - vsd_c; t = rel @ vsd_n; radial = np.linalg.norm(rel - np.outer(t, vsd_n), axis=1)
hole = (radial < vsd_r) & (np.abs(t) < 16 * mm) & np.isin(Rg[Ff[:, 0]], [0, 1])
FfV = Ff[~hole]
# where the closure device sits: on the right-ventricular face of the septum
rvIn = M['RV'].vertices[inner['RV']]
_rel = rvIn - vsd_c; _t = _rel @ vsd_n; _perp = np.linalg.norm(_rel - np.outer(_t, vsd_n), axis=1)
_ok = (_perp < 4 * mm) & (_t > 0); q = rvIn[_ok][np.argmin(_t[_ok])]
vsd_patch = q + vsd_n * 0.6 * mm
print('vsd hole faces', hole.sum(), 'centre', vsd_c.round(3), 'patch', vsd_patch.round(3))

# ------------------------------------------------------------------ cavity helpers for paths and stops
wall = cKDTree(np.concatenate([M[k].vertices for k in M] + [m.vertices for l in PM.values() for m in l]))
def inside(p, home, margin):
    p = np.array(p, float)
    for _ in range(40):
        dist, _ = wall.query(p)
        if dist >= margin: break
        p = p + (home - p) * 0.12
    return p
def catmull(pts, n=8):
    P = np.asarray(pts, float); P = np.r_[[2 * P[0] - P[1]], P, [2 * P[-1] - P[-2]]]; out = []
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
        for t in np.linspace(0, 1, n, endpoint=False):
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))
    out.append(P[-2]); return np.array(out)

TV, MV, AV, PV = V['tricuspid'], V['mitral'], V['aortic'], V['pulmonary']
rvIn_a = axial(rvIn); rv_apex = rvIn[rvIn_a > np.percentile(rvIn_a, 92)].mean(0)
lvIn = M['LV'].vertices[inner['LV']]; lvIn_a = axial(lvIn); lv_apex = lvIn[lvIn_a > np.percentile(lvIn_a, 95)].mean(0)
RAc = inside(cav['RA'], TV['c'] - TV['n'] * 8 * mm, 6 * mm); LAc = inside(cav['LA'], MV['c'] - MV['n'] * 8 * mm, 6 * mm)
RVmid = inside(TV['c'] + TV['n'] * 14 * mm + (rv_apex - TV['c']) * 0.35, cav['RV'], 5 * mm)
RVstop = inside(TV['c'] + nrm(rv_apex - TV['c']) * 2.1 * TV['r'] + (RVOT_pre := (PV['c'] - PV['n'] * 12 * mm) - TV['c']) * 0.25, cav['RV'], 6 * mm)
RVlow = inside(rv_apex + (TV['c'] - rv_apex) * 0.2, cav['RV'], 4 * mm)
RVOT = inside(PV['c'] - PV['n'] * 12 * mm, PV['c'] - PV['n'] * 6 * mm, 5 * mm)
LVmid = inside(MV['c'] + MV['n'] * 16 * mm, cav['LV'], 6 * mm)
LVstop = inside(MV['c'] + nrm(lv_apex - MV['c']) * 2.3 * MV['r'], cav['LV'], 7 * mm)
LVlow = inside(lv_apex + (MV['c'] - lv_apex) * 0.22, cav['LV'], 5 * mm)
LVOT = inside(AV['c'] - AV['n'] * 12 * mm, AV['c'] - AV['n'] * 6 * mm, 5 * mm)

lumen_pts = np.concatenate([P for _, P, _ in ves]); lumen_r = np.concatenate([R for _, _, R in ves])
lumenTree = cKDTree(lumen_pts)
def lumen_radius(p):
    dw, _ = wall.query(p); dv, j = lumenTree.query(p)
    r = dw * 0.65
    if dv < lumen_r[j]: r = max(r, (lumen_r[j] - dv) * 0.8)
    return float(np.clip(r, 1.5 * mm, 11 * mm))

def path(ctrl, cls, n=8):
    pts = catmull(ctrl, n); cl = []
    # class by nearest control point segment
    idx = np.minimum(np.arange(len(pts)) // n, len(cls) - 1)
    return [[*p.round(4).tolist(), int(cls[i]), round(lumen_radius(p), 4)] for p, i in zip(pts, idx)]

svc_top = svcP[-1]; ivc_bot = np.r_[ivcP, ivc2[0][1:]][-1]
lpa = ves[[i for i, x in enumerate(ves) if x[0] == 'pa'][1]][1]; rpa = ves[[i for i, x in enumerate(ves) if x[0] == 'pa'][2]][1]
ao_c = ves[0][1]
paths = []
for src in (svc_top, ivc_bot):
    for dst in (lpa, rpa):
        vein = svcP[::-1] if src is svc_top else np.r_[ivcP, ivc2[0][1:]][::-1]
        ctrl = [vein[0], vein[len(vein) // 2], vein[-1], RAc, TV['c'] - TV['n'] * 4 * mm, TV['c'] + TV['n'] * 6 * mm, RVmid, RVlow, RVOT, PV['c'], tr[0][0], tr[-1][0], dst[len(dst) // 2], dst[-1]]
        cls = [0, 0, 0, 0, 1, 1, 2, 2, 2, 3, 3, 3, 3, 3]
        paths.append(dict(side='R', pts=path(ctrl, cls)))
for P, R in pvs:
    ctrl = [P[-1], P[0], LAc, MV['c'] - MV['n'] * 4 * mm, MV['c'] + MV['n'] * 6 * mm, LVmid, LVlow, LVOT, AV['c'], ao_c[3], ao_c[len(ao_c) // 3], ao_c[len(ao_c) // 2], ao_c[(3 * len(ao_c)) // 4], ao_c[-1]]
    cls = [0, 0, 0, 1, 1, 2, 2, 2, 3, 3, 3, 3, 3, 3]
    paths.append(dict(side='L', pts=path(ctrl, cls)))
vsd_lv = inside(vsd_c - vsd_n * 9 * mm, cav['LV'], 4 * mm); vsd_rv = inside(vsd_patch + vsd_n * 7 * mm, cav['RV'], 4 * mm)
ctrl = [LVlow, vsd_lv, vsd_c - vsd_n * 3 * mm, vsd_c + vsd_n * 4 * mm, vsd_rv, RVOT, PV['c'], tr[0][0], tr[-1][0]]
_sp = path(ctrl, [2, 2, 2, 2, 2, 2, 3, 3, 3], 5)
_mix = next(i for i, q_ in enumerate(_sp) if np.dot(np.array(q_[:3]) - vsd_c, vsd_n) > 0)
paths.append(dict(side='S', pts=_sp, mixAt=_mix))
# purple (mixed) colour starts at point index 4 in the app; make index 4 the septal hole
for pth in paths: print(pth['side'], len(pth['pts']))

# ------------------------------------------------------------------ papillary tips for chordae
def tip(m, toward):
    v = m.vertices; return v[np.argmin(np.linalg.norm(v - toward, axis=1))]
tri_tips = [tip(m, TV['c']) for m in PM['RV']]
mt1 = tip(PM['LV'][0], MV['c'])
ax_ = MV['n']; rel = mt1 - MV['c']; th = np.radians(150)
rot = rel * np.cos(th) + np.cross(ax_, rel) * np.sin(th) + ax_ * np.dot(ax_, rel) * (1 - np.cos(th))
mt2 = inside(MV['c'] + rot, cav['LV'], 4 * mm)

# ------------------------------------------------------------------ conduction system
def onsurf(m, mask, p, off):
    vv = m.vertices[mask]; nn = m.vertex_normals[mask]; j = np.argmin(np.linalg.norm(vv - p, axis=1)); return vv[j] + nn[j] * off
raO = ~inner['RA']; raI = inner['RA']
SA = onsurf(M['RA'], raO, svcP[0] + nrm(svcP[0] - LAc) * 8 * mm + np.array([0, 0, 0.3]) * 4 * mm, 0.8 * mm)
toward_lv = nrm(cav['LV'] - cav['RA'])
AVn = onsurf(M['RA'], raI, TV['c'] + toward_lv * TV['r'] * 0.95 - TV['n'] * 3 * mm, 1.2 * mm)
memb = (TV['c'] + AV['c']) / 2 + d * 6 * mm
crest = inside(vsd_c - d * (0.18 * L) , memb, 1 * mm)
lvSept = inner['LV'] & (rvTree.query(M['LV'].vertices)[0] < 14 * mm)
rvSept = inner['RV'] & (cKDTree(M['LV'].vertices).query(M['RV'].vertices)[0] < 3 * mm)
def along(m, mask, a, b, n=10, off=1.2 * mm, bend=None):
    out = []
    for t in np.linspace(0, 1, n):
        p = a + (b - a) * t
        if bend is not None: p = p + bend * np.sin(np.pi * t)
        out.append(onsurf(m, mask, p, off))
    return np.array(out)
his = np.array([AVn, (AVn + memb) / 2, memb, crest])
lbb = np.r_[[crest], along(M['LV'], lvSept, crest, lv_apex, 10)]
lbb2 = np.r_[[crest], along(M['LV'], lvSept, crest, lv_apex + ep * 12 * mm, 10, bend=ep * 8 * mm)]
rbb = np.r_[[crest], along(M['RV'], rvSept, crest, rv_apex, 10)]
internodal = along(M['RA'], raI, SA, AVn, 9)
la_top = M['LA'].vertices[np.argmax(M['LA'].vertices @ np.array([0, 1, 0.2]))]
bach = np.array([SA, SA + (la_top - SA) * 0.33 + np.array([0, 3, 0]) * mm, SA + (la_top - SA) * 0.66 + np.array([0, 3, 0]) * mm, la_top])

# ------------------------------------------------------------------ misc landmarks
plaque = LADP[cut]
laO = M['LA'].vertices[~inner['LA']]
app = laO[np.argmax((laO - cav['LA']) @ nrm(np.array([0.7, 0.35, 0.6])))]
clot = inside(app + (cav['LA'] - app) * 0.18, cav['LA'], 2.5 * mm)
def ocentre(k): return M[k].vertices[~inner[k]].mean(0)
arch_top = ao_c[np.argmax(ao_c[:, 1])]
labels = {'Right atrium': ocentre('RA'), 'Left atrium': ocentre('LA'), 'Right ventricle': ocentre('RV'), 'Left ventricle': ocentre('LV'),
          'Aorta': arch_top, 'Pulmonary artery': (tr[0][0] + tr[-1][0]) / 2, 'Superior vena cava': svc_top, 'Inferior vena cava': ivc_bot,
          'Pulmonary veins': np.mean([P[-1] for P, _ in pvs], 0), 'Septum': vsd_c, 'Apex': apex,
          'Tricuspid valve': TV['c'], 'Mitral valve': MV['c'], 'Aortic valve': AV['c'], 'Pulmonary valve': PV['c']}

pa_mid = (tr[0][0] + tr[-1][0]) / 2
stops = [
    dict(id='RA', name='Right atrium', p=inside(RAc + (RAc - TV['c']) * 0.45 + d * (-4 * mm), cav['RA'], 6 * mm), look=TV['c'],
         text='Right atrium. Blue, low-oxygen blood arrives from the body through the two vena cavae, then drops through the tricuspid valve below you.'),
    dict(id='RV', name='Right ventricle', p=RVstop, look=PV['c'],
         text='Right ventricle. When it squeezes, the tricuspid valve slams shut and blood is pushed up through the pulmonary valve to the lungs.'),
    dict(id='PA', name='Pulmonary artery', p=inside(tr[0][0] + (tr[-1][0] - tr[0][0]) * 0.3, pa_mid, 2 * mm), look=tr[-1][0] + (tr[-1][0] - tr[0][0]) * 0.6,
         text='Pulmonary artery. This blood is heading to the lungs to pick up oxygen. It splits into left and right branches ahead.'),
    dict(id='LA', name='Left atrium', p=LAc, look=MV['c'],
         text='Left atrium. Red, oxygen-rich blood returns from the lungs through four pulmonary veins and flows down through the mitral valve.'),
    dict(id='LV', name='Left ventricle', p=LVstop, look=AV['c'],
         text='Left ventricle. The thickest, strongest chamber. Look for the papillary muscles and the chordae holding the mitral valve flaps.'),
    dict(id='AO', name='Aorta', p=ao_c[min(4, len(ao_c) - 1)], look=arch_top,
         text='Aorta. Blood leaves the heart here and travels to the whole body. The coronary arteries branch off just above the aortic valve.'),
]

def L3(x): return np.round(np.asarray(x, float), 4).tolist()
out = dict(
    frame=dict(K=K, c=L3(HC)),
    coronary=cor, paths=paths,
    valves={k: dict(c=L3(v['c']), n=L3(v['n']), a=L3(v['a']), b=L3(v['b']), r=round(v['r'], 4), rr=L3(v['rr']), k=v['k'], kind=v['kind']) for k, v in V.items()},
    pap=dict(mitral=[L3(mt1), L3(mt2)], tricuspid=[L3(t) for t in tri_tips]),
    axis=dict(B=L3(B), d=L3(d), L=round(L, 4), er=L3(er), ep=L3(ep), A=L3(apex)),
    atria=dict(RA=L3(cav['RA']), LA=L3(cav['LA'])),
    vsd=dict(c=L3(vsd_c), n=L3(vsd_n), r=round(vsd_r, 4), p=L3(vsd_patch)),
    plaque=L3(plaque), clot=L3(clot), nodes=dict(SA=L3(SA), AV=L3(AVn)),
    conduction=dict(internodal=L3(internodal), bachmann=L3(bach), his=L3(his), lbb=L3(lbb), lbb2=L3(lbb2), rbb=L3(rbb)),
    labels={k: L3(v) for k, v in labels.items()},
    stops=[dict(s, p=L3(s['p']), look=L3(s['look'])) for s in stops], tour=['RA', 'RV', 'PA', 'LA', 'LV', 'AO'],
    c0=[0, 0, 0], unit_mm=round(mm, 6),
)

blob = bytearray(); info = {}
attr = np.stack([Rg, np.round(np.clip(In, 0, 1) * 255), np.round(fat * 255), np.round(lad * 255)], 1).astype(np.uint8)
n8 = np.clip(np.round(Nn * 127), -127, 127).astype(np.int8)
def put(arr):
    global blob
    off = len(blob); b = arr.tobytes(); blob += b
    while len(blob) % 4: blob += b'\0'
    return [off, len(b)]
aoB = put(np.round(ao * 255).astype(np.uint8))
shared = [put(Vv.astype(np.float32)), put(n8), put(attr)]
for key, F in (('normal', Ff), ('vsd', FfV)):
    info[key] = dict(nv=len(Vv), nf=len(F), idx32=True, parts=shared + [put(F.astype(np.uint32)), aoB])
out['mesh'] = info
open(f'{DST}/heart_mesh.bin', 'wb').write(gzip.compress(bytes(blob), 9))
json.dump(out, open(f'{DST}/heart_data.json', 'w'), separators=(',', ':'))
print('mesh bytes', len(blob), 'gz', os.path.getsize(f'{DST}/heart_mesh.bin'), 'json', os.path.getsize(f'{DST}/heart_data.json'))
