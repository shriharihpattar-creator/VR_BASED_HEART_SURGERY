"""Builds an anatomical heart with real chambers for the VR simulation.
Muscle solid = outer shape minus blood spaces (lumen). Units ~ decimetres.
x = patient's left (+), y = up, z = anterior (+)."""
import numpy as np, json, gzip, sys
from skimage.measure import marching_cubes
import fast_simplification as fs

np.set_printoptions(precision=3, suppress=True)
V = lambda *a: np.array(a, dtype=np.float64)
def nrm(v): return v / np.linalg.norm(v)

# ---------------- frames -----------------
B = V(0.00, 0.03, -0.04)          # centre of the AV (base) plane
A = V(0.30, -0.66, 0.16)          # apex
d = nrm(A - B); L = np.linalg.norm(A - B)
er = nrm(V(-0.45, 0.10, 0.85)); er = nrm(er - d * er.dot(d))   # toward RV (ant-right)
ep = np.cross(d, er)                                           # third axis
def frame(ax, ref):
    ax = nrm(ax); r = nrm(ref - ax * ref.dot(ax)); return np.stack([ax, r, np.cross(ax, r)], 1)
RV_FR = np.stack([d, er, ep], 1)

def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1); return b * (1 - h) + a * h - k * h * (1 - h)
def smax(a, b, k): return -smin(-a, -b, k)

# ---------------- primitives (evaluated on point subsets) -----------------
class Ell:
    def __init__(s, c, radii, R=np.eye(3), taper=0.0):
        s.c = np.asarray(c, float); s.r = np.asarray(radii, float); s.R = R; s.t = taper
        s.ext = s.r.max() + 0.02
    def bbox(s): return s.c - s.ext, s.c + s.ext
    def f(s, P):
        q = (P - s.c) @ s.R
        r = np.broadcast_to(s.r, q.shape).copy()
        if s.t:
            t = np.clip(q[:, 0] / s.r[0], 0, 1)
            sc = 1 - s.t * t ** 1.4
            r[:, 1] *= sc; r[:, 2] *= sc
        k0 = np.linalg.norm(q / r, axis=1); k1 = np.linalg.norm(q / (r * r), axis=1)
        return k0 * (k0 - 1) / np.maximum(k1, 1e-9)

def catmull(pts, n=12):
    pts = np.asarray(pts, float); P = np.vstack([2 * pts[0] - pts[1], pts, 2 * pts[-1] - pts[-2]])
    out = []
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1:i + 3]
        for t in np.linspace(0, 1, n, endpoint=False):
            t2, t3 = t * t, t * t * t
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
    out.append(pts[-1]); return np.array(out)

class Tube:
    def __init__(s, pts, r, smooth=True):
        s.p = catmull(pts) if smooth and len(pts) > 2 else np.asarray(pts, float)
        r = np.atleast_1d(np.asarray(r, float))
        s.r = np.interp(np.linspace(0, 1, len(s.p)), np.linspace(0, 1, len(r)), r) if len(r) > 1 else np.full(len(s.p), r[0])
    def bbox(s):
        m = s.r.max() + 0.02; return s.p.min(0) - m, s.p.max(0) + m
    def f(s, P):
        out = np.full(len(P), 1e3)
        for i in range(len(s.p) - 1):
            a, b = s.p[i], s.p[i + 1]; ab = b - a
            t = np.clip(((P - a) @ ab) / ab.dot(ab), 0, 1)
            dist = np.linalg.norm(P - (a + t[:, None] * ab), axis=1) - (s.r[i] * (1 - t) + s.r[i + 1] * t)
            np.minimum(out, dist, out=out)
        return out

def ev(prim, P, big=1.0):
    lo, hi = prim.bbox(); lo = lo - 0.15; hi = hi + 0.15
    m = np.all((P >= lo) & (P <= hi), axis=1)
    out = np.full(len(P), big);
    if m.any(): out[m] = prim.f(P[m])
    return out

# ---------------- anatomy -----------------
at = lambda t, side=0.0, sidep=0.0: B + t * L * d + er * side + ep * sidep
# ventricles
LV_o = Ell(at(0.47, -0.03), [0.47, 0.30, 0.30], RV_FR, taper=0.42)
RV_o = Ell(at(0.40, 0.15, 0.02), [0.39, 0.21, 0.30], RV_FR, taper=0.45)
LV_c = Ell(at(0.45, -0.065), [0.35, 0.16, 0.16], RV_FR, taper=0.55)
RV_c = Ell(at(0.37, 0.245, 0.02), [0.29, 0.07, 0.22], RV_FR, taper=0.45)
# atria
RA_C = V(-0.30, 0.17, -0.02); LA_C = V(0.06, 0.21, -0.27)
RA_o = Ell(RA_C, [0.178, 0.165, 0.160]);  RA_c = Ell(RA_C, [0.148, 0.135, 0.130])
LA_o = Ell(LA_C, [0.200, 0.130, 0.140]);  LA_c = Ell(LA_C, [0.172, 0.103, 0.112])
RAA_o = Ell(V(-0.21, 0.30, 0.13), [0.09, 0.05, 0.075], frame(V(0.6, 0.3, 0.7), V(0, 1, 0)))
RAA_c = Ell(V(-0.215, 0.30, 0.125), [0.065, 0.028, 0.05], frame(V(0.6, 0.3, 0.7), V(0, 1, 0)))
LAA_o = Ell(V(0.27, 0.22, -0.07), [0.085, 0.042, 0.06], frame(V(0.3, 0.1, 1.0), V(0, 1, 0)))
LAA_c = Ell(V(0.27, 0.22, -0.075), [0.06, 0.022, 0.04], frame(V(0.3, 0.1, 1.0), V(0, 1, 0)))

# valves: centre, normal (direction of forward flow), radius
TV = dict(c=V(-0.155, 0.065, 0.045), r=0.072); MV = dict(c=V(0.065, 0.075, -0.150), r=0.068)
AV = dict(c=V(-0.010, 0.190, -0.010), r=0.058); PV = dict(c=V(0.095, 0.265, 0.175), r=0.058)
RVc_top = at(0.22, 0.225, 0.02); LVc_top = at(0.20, -0.065)
TV['n'] = nrm(at(0.33, 0.21, -0.02) - RA_C)
MV['n'] = nrm(at(0.42, -0.07) - LA_C)
AV['n'] = nrm(V(-0.03, 0.42, 0.03) - AV['c'])
PV['n'] = nrm(V(0.155, 0.40, 0.10) - PV['c'])
# channels (lumen) through the valves
CH = [Tube([RA_C, TV['c'], TV['c'] + TV['n'] * 0.10], TV['r'], smooth=False),
      Tube([LA_C, MV['c'], MV['c'] + MV['n'] * 0.10], MV['r'], smooth=False),
      Tube([at(0.30, -0.05), AV['c'] - AV['n'] * 0.08, AV['c']], [0.075, AV['r']], smooth=False),
      Tube([at(0.33, 0.20, 0.05), RVc_top + V(0.06, 0.07, 0.05), PV['c'] - PV['n'] * 0.05, PV['c']], [0.065, 0.06, PV['r']])]
# outer muscle around the outflow tracts / roots
CH_O = [Tube([at(0.26, 0.17, 0.05), RVc_top + V(0.07, 0.08, 0.06), PV['c'] + PV['n'] * 0.02], [0.11, 0.10, PV['r'] + 0.025]),
        Tube([at(0.15, -0.03), AV['c'] + AV['n'] * 0.02], [0.13, AV['r'] + 0.03], smooth=False)]

# great vessels: (name, control points, outer radius, wall)
VES = {
 'aorta': ([AV['c'] - AV['n'] * 0.01, V(-0.03, 0.40, 0.03), V(-0.01, 0.53, -0.03), V(0.09, 0.63, -0.16),
            V(0.21, 0.60, -0.33), V(0.25, 0.42, -0.49), V(0.25, 0.12, -0.53), V(0.24, -0.20, -0.50)], [0.09, 0.088, 0.083, 0.08, 0.078, 0.075, 0.072, 0.07], 0.016),
 'brachio': ([V(0.01, 0.61, -0.08), V(-0.04, 0.72, -0.06), V(-0.06, 0.82, -0.05)], 0.042, 0.01),
 'lcca':    ([V(0.11, 0.65, -0.19), V(0.11, 0.75, -0.18), V(0.11, 0.84, -0.17)], 0.032, 0.009),
 'lsub':    ([V(0.18, 0.63, -0.29), V(0.21, 0.73, -0.30), V(0.24, 0.83, -0.31)], 0.037, 0.009),
 'pa':      ([PV['c'] - PV['n'] * 0.01, V(0.155, 0.40, 0.10), V(0.175, 0.47, -0.01), V(0.16, 0.49, -0.10)], [0.088, 0.086, 0.082, 0.078], 0.014),
 'lpa':     ([V(0.16, 0.49, -0.10), V(0.28, 0.49, -0.16), V(0.40, 0.46, -0.20)], 0.058, 0.011),
 'rpa':     ([V(0.16, 0.49, -0.10), V(0.03, 0.45, -0.20), V(-0.15, 0.43, -0.23), V(-0.40, 0.41, -0.23)], 0.058, 0.011),
 'svc':     ([V(-0.27, 0.70, -0.04), V(-0.28, 0.50, -0.04), V(-0.30, 0.27, -0.03)], 0.068, 0.010),
 'ivc':     ([V(-0.22, -0.30, -0.16), V(-0.25, -0.10, -0.12), V(-0.29, 0.05, -0.06)], 0.078, 0.010),
 'rspv':    ([V(-0.36, 0.31, -0.36), V(-0.25, 0.28, -0.33), V(-0.10, 0.25, -0.30)], 0.043, 0.008),
 'ripv':    ([V(-0.36, 0.10, -0.34), V(-0.25, 0.13, -0.32), V(-0.10, 0.16, -0.30)], 0.043, 0.008),
 'lspv':    ([V(0.43, 0.31, -0.34), V(0.34, 0.28, -0.31), V(0.20, 0.25, -0.29)], 0.043, 0.008),
 'lipv':    ([V(0.43, 0.11, -0.32), V(0.34, 0.14, -0.30), V(0.20, 0.17, -0.29)], 0.043, 0.008),
}
REGION = {'RV': 0, 'LV': 1, 'RA': 2, 'LA': 3, 'aorta': 4, 'pa': 5, 'svc': 6, 'ivc': 7, 'pv': 8}
def vreg(n): return {'brachio': 'aorta', 'lcca': 'aorta', 'lsub': 'aorta', 'lpa': 'pa', 'rpa': 'pa',
                     'rspv': 'pv', 'ripv': 'pv', 'lspv': 'pv', 'lipv': 'pv'}.get(n, n)
VES_O = {n: Tube(p, r) for n, (p, r, w) in VES.items()}
# lumen extends past the open ends of the vessel so the tube is open
def ext_pts(p):
    p = [np.asarray(x) for x in p]
    return [p[0] - nrm(p[1] - p[0]) * 0.06] + p + [p[-1] + nrm(p[-1] - p[-2]) * 0.06]
VES_L = {}
for n, (p, r, w) in VES.items():
    rr = np.atleast_1d(r); rr = np.concatenate([[rr[0]], rr, [rr[-1]]]) - w
    pts = ext_pts(p)
    if n in ('aorta', 'pa'): pts = pts[1:]; rr = rr[1:]           # start at the valve, not below it
    if n in ('svc', 'ivc') or n.endswith('pv'): pts = pts[:-1]; rr = rr[:-1]   # inner end joins the atrium
    if n in ('lpa', 'rpa', 'brachio', 'lcca', 'lsub'): pts = pts[1:]; rr = rr[1:]
    VES_L[n] = Tube(pts, rr)
# veins enter atria: extend lumen into the chamber
VES_L['svc'] = Tube(ext_pts(VES['svc'][0])[:-1] + [RA_C], VES['svc'][1] - VES['svc'][2])
VES_L['ivc'] = Tube(ext_pts(VES['ivc'][0])[:-1] + [RA_C], VES['ivc'][1] - VES['ivc'][2])
for n in ('rspv', 'ripv', 'lspv', 'lipv'):
    VES_L[n] = Tube(ext_pts(VES[n][0])[:-1] + [LA_C], VES[n][1] - VES[n][2])

# papillary muscles + moderator band (muscle inside cavities)
pap_base1 = at(0.62, -0.14, 0.09); pap_tip1 = at(0.36, -0.09, 0.06)
pap_base2 = at(0.62, -0.14, -0.10); pap_tip2 = at(0.36, -0.09, -0.07)
rpap_base = at(0.55, 0.27, 0.10); rpap_tip = at(0.36, 0.23, 0.06)
mod_a = at(0.52, 0.16, -0.02); mod_b = at(0.55, 0.27, 0.10)
PAP = [Tube([pap_base1, pap_tip1], [0.045, 0.022], smooth=False), Tube([pap_base2, pap_tip2], [0.045, 0.022], smooth=False),
       Tube([rpap_base, rpap_tip], [0.03, 0.016], smooth=False), Tube([mod_a, mod_b], 0.016, smooth=False)]
# VSD (membranous/upper muscular septum)
VSD_C = at(0.30, 0.085, 0.02)
VSD = Tube([at(0.30, -0.02, 0.02), at(0.30, 0.20, 0.02)], 0.035, smooth=False)

OUT_CH = {'LV': [LV_o], 'RV': [RV_o, CH_O[0]], 'RA': [RA_o, RAA_o], 'LA': [LA_o, LAA_o], 'aorta': [CH_O[1]]}
LUM_CH = {'LV': [LV_c, CH[1], CH[2]], 'RV': [RV_c, CH[0], CH[3]], 'RA': [RA_c, RAA_c], 'LA': [LA_c, LAA_c]}

class EndCut:
    def __init__(s, e, u, R): s.e = np.asarray(e, float); s.u = nrm(np.asarray(u, float)); s.R = R + 0.03
    def bbox(s): return s.e - 0.25, s.e + 0.25
    def f(s, P):
        q = P - s.e; a = q @ s.u; rad = np.linalg.norm(q - a[:, None] * s.u, axis=1)
        return np.maximum(np.maximum(rad - s.R, -a), a - 0.2)
CUTS = []
for n, (p, r, w) in VES.items():
    rr = np.atleast_1d(r)
    if n not in ('pa', 'aorta') and not n.endswith('pv') and n not in ('svc',) and n != 'ivc': CUTS.append(EndCut(np.asarray(p[-1]) - nrm(np.asarray(p[-1]) - np.asarray(p[-2])) * 0.01, np.asarray(p[-1]) - np.asarray(p[-2]), rr[-1]))
    if n == 'aorta': CUTS.append(EndCut(np.asarray(p[-1]) - nrm(np.asarray(p[-1]) - np.asarray(p[-2])) * 0.01, np.asarray(p[-1]) - np.asarray(p[-2]), rr[-1]))
    if n in ('svc', 'ivc') or n.endswith('pv'): CUTS.append(EndCut(np.asarray(p[0]) + nrm(np.asarray(p[1]) - np.asarray(p[0])) * 0.01, np.asarray(p[0]) - np.asarray(p[1]), rr[0]))

def fields(P, vsd=False, comps=False):
    o = np.full(len(P), 1.0); comp_o = {}
    order = [('LV', LV_o, 0.0), ('RV', RV_o, 0.09), ('RV', CH_O[0], 0.06), ('aorta', CH_O[1], 0.06),
             ('RA', RA_o, 0.07), ('RA', RAA_o, 0.04), ('LA', LA_o, 0.07), ('LA', LAA_o, 0.04)]
    for name, pr, k in order:
        v = ev(pr, P); o = smin(o, v, k) if k else np.minimum(o, v)
        if comps: comp_o[name] = np.minimum(comp_o.get(name, 1.0), v)
    for n, t in VES_O.items():
        v = ev(t, P); o = smin(o, v, 0.035)
        if comps: comp_o[vreg(n)] = np.minimum(comp_o.get(vreg(n), 1.0), v)
    l = np.full(len(P), 1.0); comp_l = {}
    for name, prs in LUM_CH.items():
        for pr in prs:
            v = ev(pr, P); l = smin(l, v, 0.02)
            if comps: comp_l[name] = np.minimum(comp_l.get(name, 1.0), v)
    for n, t in VES_L.items():
        v = ev(t, P); l = smin(l, v, 0.015)
        if comps: comp_l[vreg(n)] = np.minimum(comp_l.get(vreg(n), 1.0), v)
    if vsd: l = smin(l, ev(VSD, P), 0.015)
    for pp in PAP: l = smax(l, -ev(pp, P), 0.012)
    m = np.maximum(o, -l)
    for c in CUTS: m = np.maximum(m, -ev(c, P))
    return (m, o, l, comp_o, comp_l) if comps else m

# ---------------- grid + marching cubes -----------------
LO = V(-0.58, -0.80, -0.68); HI = V(0.62, 1.07, 0.48); H = float(sys.argv[1]) if len(sys.argv) > 1 else 0.0065
xs = np.arange(LO[0], HI[0], H); ys = np.arange(LO[1], HI[1], H); zs = np.arange(LO[2], HI[2], H)
print('grid', len(xs), len(ys), len(zs), len(xs) * len(ys) * len(zs) / 1e6, 'M')

def grid_field(vsd):
    F = np.empty((len(xs), len(ys), len(zs)), np.float32)
    YY, ZZ = np.meshgrid(ys, zs, indexing='ij')
    for i, x in enumerate(xs):
        P = np.stack([np.full(YY.size, x), YY.ravel(), ZZ.ravel()], 1)
        F[i] = fields(P, vsd).reshape(YY.shape)
    return F

def mesh(vsd, target_tris):
    F = grid_field(vsd)
    v, f, _, _ = marching_cubes(F, 0.0, spacing=(H, H, H))
    v = v + LO; print('mc', len(v), len(f))
    v, f = fs.simplify(v.astype(np.float32), f.astype(np.int32), target_reduction=1 - target_tris / len(f))
    v = v.astype(np.float64); print('simplified', len(v), len(f))
    # orientation: normals must point out of the muscle
    e = 1e-3; g = np.zeros_like(v)
    for k in range(3):
        dv = np.zeros(3); dv[k] = e; g[:, k] = (fields(v + dv, vsd) - fields(v - dv, vsd)) / (2 * e)
    g /= np.linalg.norm(g, axis=1, keepdims=True) + 1e-12
    fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    if (fn * g[f].mean(1)).sum() < 0: f = f[:, ::-1].copy()
    # vertex normals = SDF gradient (smooth, exact orientation)
    return v, f, g, F

# coronary + landmark helpers --------------------------------------------
def outer_only(P):
    _, o, _, _, _ = fields(P, comps=True); return o
def project(P, off):
    P = np.array(P, float)
    for _ in range(8):
        e = 1e-3; g = np.zeros_like(P)
        for k in range(3):
            dv = np.zeros(3); dv[k] = e; g[:, k] = (outer_only(P + dv) - outer_only(P - dv)) / (2 * e)
        g /= np.linalg.norm(g, axis=1, keepdims=True)
        P = P - (outer_only(P) - off)[:, None] * g
    return P
def surf_curve(ctrl, off, n=10):
    return project(catmull(ctrl, n), off)

def main():
    out = {}
    meshes = {}
    for key, vsd in (('normal', False), ('vsd', True)):
        v, f, nrml, F = mesh(vsd, 105000)
        m, o, l, co, cl = fields(v, vsd, comps=True)
        inner = np.abs(l) < np.abs(o)
        names = list(REGION)
        Do = np.stack([np.abs(co.get(n, np.full(len(v), 9.))) for n in names], 1)
        Dl = np.stack([np.abs(cl.get(n, np.full(len(v), 9.))) for n in names], 1)
        reg = np.where(inner, Dl.argmin(1), Do.argmin(1))
        soft = np.clip(0.5 + (np.abs(o) - np.abs(l)) / 0.03, 0, 1)
        meshes[key] = dict(v=v, f=f, n=nrml, inner=inner, reg=reg, soft=soft)
    # coronary arteries & veins on the outer surface ---------------------
    ant = ep if ep[2] > 0 else -ep                 # anterior side of the ventricle axis
    post = -ant
    def groove(t, side):  # interventricular groove line
        return at(t, 0.10) + side * 0.30
    LAD = surf_curve([V(0.07, 0.22, 0.02), V(0.15, 0.16, 0.12), groove(0.15, ant), groove(0.35, ant), groove(0.55, ant), groove(0.75, ant), groove(0.92, ant), A + d * 0.04], 0.016, 8)
    LCX = surf_curve([V(0.07, 0.22, 0.02), V(0.20, 0.15, -0.02), V(0.30, 0.07, -0.08), V(0.32, -0.02, -0.20), V(0.24, -0.08, -0.32)], 0.015, 8)
    RCA = surf_curve([V(-0.07, 0.22, 0.07), V(-0.16, 0.14, 0.16), V(-0.25, 0.04, 0.15), V(-0.33, -0.08, 0.04), V(-0.30, -0.14, -0.12), V(-0.18, -0.16, -0.24), groove(0.30, post), groove(0.55, post), groove(0.75, post)], 0.016, 8)
    DIAG = surf_curve([LAD[len(LAD) // 4], at(0.40, -0.10, 0.0) + ant * 0.18 + V(0.15, 0, 0), at(0.62, -0.25) + ant * 0.05], 0.012, 8)
    DIAG2 = surf_curve([LAD[len(LAD) // 2], at(0.62, -0.15) + ant * 0.10 + V(0.12, 0, 0), at(0.80, -0.25)], 0.011, 8)
    OM = surf_curve([LCX[len(LCX) // 3], at(0.45, -0.30) + post * 0.05, at(0.72, -0.24) + post * 0.05], 0.011, 8)
    MARG = surf_curve([RCA[len(RCA) // 3], at(0.45, 0.34, 0.05), at(0.70, 0.25, 0.05)], 0.011, 8)
    GCV = surf_curve([groove(0.85, ant) + er * 0.05, groove(0.60, ant) + er * 0.05, groove(0.35, ant) + er * 0.05, V(0.20, 0.13, 0.07), V(0.32, 0.04, -0.10), V(0.24, -0.04, -0.30), V(0.0, -0.06, -0.34)], 0.014, 8)
    MCV = surf_curve([groove(0.85, post) + er * 0.04, groove(0.55, post) + er * 0.04, groove(0.25, post) + er * 0.04, V(-0.05, -0.07, -0.32)], 0.012, 8)
    cor = {'LAD': (LAD, 0.017, 'a'), 'LCX': (LCX, 0.015, 'a'), 'RCA': (RCA, 0.017, 'a'), 'DIAG': (DIAG, 0.010, 'a'),
           'DIAG2': (DIAG2, 0.009, 'a'), 'OM': (OM, 0.010, 'a'), 'MARG': (MARG, 0.009, 'a'),
           'GCV': (GCV, 0.016, 'v'), 'MCV': (MCV, 0.013, 'v')}
    out['coronary'] = {k: dict(p=np.round(p, 4).tolist(), r=r, t=t) for k, (p, r, t) in cor.items()}
    # fat & LAD territory weights per vertex ---------------------------
    def dist_poly(P, pts):
        dmin = np.full(len(P), 9.)
        for i in range(len(pts) - 1):
            a, b = pts[i], pts[i + 1]; ab = b - a
            t = np.clip(((P - a) @ ab) / ab.dot(ab), 0, 1)
            dmin = np.minimum(dmin, np.linalg.norm(P - (a + t[:, None] * ab), axis=1))
        return dmin
    lad_cut = len(LAD) // 4
    for key, M in meshes.items():
        v = M['v']; reg = M['reg']; inner = M['inner']
        axial = (v - B) @ d
        fat_av = np.exp(-((axial - 0.0) / 0.045) ** 2)
        dc = np.minimum.reduce([dist_poly(v, cor[k][0]) for k in ('LAD', 'LCX', 'RCA', 'GCV', 'MCV')])
        fat_c = np.exp(-(dc / 0.032) ** 2) * 0.85
        fat = np.maximum(fat_av, fat_c) * (~inner) * np.isin(reg, [0, 1, 2, 3])
        dl = dist_poly(v, LAD[lad_cut:])
        lad = np.clip((0.26 - dl) / 0.14, 0, 1) * np.isin(reg, [0, 1]) * np.where(reg == 0, 0.5, 1.0) * (axial > 0.08)
        M['fat'] = fat; M['lad'] = lad
    # blood paths ------------------------------------------------------
    def vline(n, rev=False):
        p = catmull(VES[n][0], 6); return p[::-1] if rev else p
    rv_low = at(0.55, 0.20, 0.02); lv_low = at(0.62, -0.06)
    rvot = [at(0.33, 0.22, 0.06), RVc_top + V(0.06, 0.07, 0.05), PV['c'] - PV['n'] * 0.04]
    right_core = [(RA_C, 'in'), (TV['c'] - TV['n'] * 0.03, 'in'), (TV['c'] + TV['n'] * 0.05, 'av'), (at(0.40, 0.21, 0.0), 'av'), (rv_low, 'v'),
                  (rvot[0], 'v'), (rvot[1], 'v'), (rvot[2], 'v'), (PV['c'], 'out')]
    pa = [(p, 'out') for p in catmull(VES['pa'][0], 4)[1:]]
    paths = []
    for src in ('svc', 'ivc'):
        pre = [(p, 'in') for p in catmull(VES[src][0], 4)]
        for dst in ('lpa', 'rpa'):
            post_ = [(p, 'out') for p in catmull(VES[dst][0], 4)[1:]]
            paths.append(dict(side='R', pts=pre + right_core + pa + post_))
    left_core = [(LA_C, 'in'), (MV['c'] - MV['n'] * 0.03, 'in'), (MV['c'] + MV['n'] * 0.05, 'av'), (at(0.45, -0.07), 'av'), (lv_low, 'v'),
                 (at(0.35, -0.02), 'v'), (at(0.22, -0.03), 'v'), (AV['c'] - AV['n'] * 0.05, 'v'), (AV['c'], 'out')]
    ao = [(p, 'out') for p in catmull(VES['aorta'][0], 6)[1:]]
    for src in ('rspv', 'ripv', 'lspv', 'lipv'):
        pre = [(p, 'in') for p in catmull(VES[src][0], 4)]
        paths.append(dict(side='L', pts=pre + left_core + ao))
    # VSD shunt path (LV -> RV -> PA), used only in the VSD case
    shunt = [(LA_C, 'in'), (MV['c'], 'av'), (at(0.42, -0.07), 'av'), (at(0.32, -0.05, 0.02), 'v'), (VSD_C, 'v'), (at(0.30, 0.24, 0.03), 'v'),
             (rvot[0], 'v'), (rvot[1], 'v'), (rvot[2], 'v'), (PV['c'], 'out')] + pa + [(p, 'out') for p in catmull(VES['lpa'][0], 4)[1:]]
    paths.append(dict(side='S', pts=[(p, 'in') for p in catmull(VES['lspv'][0], 4)] + shunt))
    # check paths are inside blood
    for pth in paths:
        P = np.array([p for p, _ in pth['pts']]); _, _, l, _, _ = fields(P, vsd=(pth['side'] == 'S'), comps=True)
        bad = (l > -0.01).sum()
        if bad: print('path', pth['side'], 'points outside lumen:', bad, np.round(l[l > -0.01], 3))
        pth['pts'] = [[*np.round(p, 4).tolist(), {'in': 0, 'av': 1, 'v': 2, 'out': 3}[c]] for p, c in pth['pts']]
    out['paths'] = paths
    # valves
    def ring_basis(n, ref):
        a = nrm(ref - n * ref.dot(n)); return a, np.cross(n, a)
    vv = {}
    for name, vd, cnt, ref, kind in (('tricuspid', TV, 3, er, 'av'), ('mitral', MV, 2, ant, 'av'), ('aortic', AV, 3, ant, 'sl'), ('pulmonary', PV, 3, V(0, 0, 1), 'sl')):
        a, b = ring_basis(vd['n'], ref)
        vv[name] = dict(c=np.round(vd['c'], 4).tolist(), n=np.round(vd['n'], 4).tolist(), a=np.round(a, 4).tolist(), b=np.round(b, 4).tolist(), r=vd['r'], k=cnt, kind=kind)
    out['valves'] = vv
    out['pap'] = {'mitral': [np.round(pap_tip1, 4).tolist(), np.round(pap_tip2, 4).tolist()], 'tricuspid': [np.round(rpap_tip, 4).tolist(), np.round(at(0.34, 0.16, -0.10), 4).tolist(), np.round(at(0.30, 0.25, 0.14), 4).tolist()]}
    # landmarks
    lv_c, rv_c = at(0.45, -0.065), at(0.37, 0.225, 0.02)
    out['axis'] = dict(B=B.tolist(), d=d.tolist(), L=L, er=er.tolist(), ep=ep.tolist(), A=A.tolist())
    out['atria'] = dict(RA=RA_C.tolist(), LA=LA_C.tolist())
    out['vsd'] = dict(c=np.round(VSD_C, 4).tolist(), n=er.tolist(), r=0.035)
    out['plaque'] = np.round(LAD[lad_cut], 4).tolist()
    out['clot'] = np.round(V(0.25, 0.22, -0.085), 4).tolist()
    out['nodes'] = dict(SA=np.round(V(-0.265, 0.30, 0.04), 4).tolist(), AV=np.round(V(-0.10, 0.10, -0.04), 4).tolist())
    sept = lambda t, s=0.0: at(t, 0.115 + s, 0.0)
    out['conduction'] = {
        'internodal': np.round(catmull([out['nodes']['SA'], V(-0.22, 0.22, 0.02), V(-0.16, 0.14, -0.02), out['nodes']['AV']], 6), 4).tolist(),
        'bachmann': np.round(catmull([out['nodes']['SA'], V(-0.10, 0.30, -0.10), V(0.08, 0.30, -0.20), V(0.20, 0.26, -0.24)], 6), 4).tolist(),
        'his': np.round(catmull([out['nodes']['AV'], V(-0.04, 0.06, 0.0), sept(0.18)], 4), 4).tolist(),
        'lbb': np.round(catmull([sept(0.18), sept(0.4, -0.045), sept(0.65, -0.05), at(0.82, -0.05), at(0.75, -0.20), at(0.45, -0.21)], 6), 4).tolist(),
        'lbb2': np.round(catmull([sept(0.4, -0.045), at(0.62, -0.10, -0.13), at(0.45, -0.12, -0.19)], 6), 4).tolist(),
        'rbb': np.round(catmull([sept(0.18), sept(0.4, 0.04), mod_a, mod_b, at(0.45, 0.31, 0.14)], 6), 4).tolist(),
    }
    out['labels'] = {
        'Right atrium': (RA_C + V(-0.17, 0.02, 0.06)).tolist(), 'Left atrium': (LA_C + V(0.12, 0.11, -0.06)).tolist(),
        'Right ventricle': (at(0.42, 0.30, 0.10)).tolist(), 'Left ventricle': (at(0.55, -0.27, 0.0)).tolist(),
        'Aorta': V(0.02, 0.58, 0.02).tolist(), 'Pulmonary artery': V(0.24, 0.42, 0.14).tolist(),
        'Superior vena cava': V(-0.36, 0.62, 0.0).tolist(), 'Inferior vena cava': V(-0.30, -0.26, -0.12).tolist(),
        'Pulmonary veins': V(0.46, 0.21, -0.32).tolist(), 'Septum': at(0.50, 0.11, 0.0).tolist(), 'Apex': (A + d * 0.06).tolist(),
        'Tricuspid valve': TV['c'].tolist(), 'Mitral valve': MV['c'].tolist(), 'Aortic valve': AV['c'].tolist(), 'Pulmonary valve': PV['c'].tolist(),
    }
    # inside stops: position, look-at point
    out['stops'] = [
        dict(id='RA', name='Right atrium', p=(RA_C + V(-0.04, 0.03, 0.02)).tolist(), look=TV['c'].tolist(),
             text='Right atrium. Blue, low-oxygen blood arrives from the body through the two vena cavae, then drops through the tricuspid valve below you.'),
        dict(id='RV', name='Right ventricle', p=at(0.42, 0.215, 0.03).tolist(), look=PV['c'].tolist(),
             text='Right ventricle. When it squeezes, the tricuspid valve slams shut and blood is pushed up through the pulmonary valve to the lungs.'),
        dict(id='PA', name='Pulmonary artery', p=catmull(VES['pa'][0], 4)[4].tolist(), look=V(0.16, 0.49, -0.10).tolist(),
             text='Pulmonary artery. This blood is heading to the lungs to pick up oxygen. It splits into left and right branches ahead.'),
        dict(id='LA', name='Left atrium', p=(LA_C + V(0.0, 0.02, -0.01)).tolist(), look=MV['c'].tolist(),
             text='Left atrium. Red, oxygen-rich blood returns from the lungs through four pulmonary veins and flows down through the mitral valve.'),
        dict(id='LV', name='Left ventricle', p=at(0.45, -0.07).tolist(), look=AV['c'].tolist(),
             text='Left ventricle. The thickest, strongest chamber. Look for the papillary muscles and the chordae holding the mitral valve flaps.'),
        dict(id='AO', name='Aorta', p=catmull(VES['aorta'][0], 6)[5].tolist(), look=V(0.09, 0.63, -0.16).tolist(),
             text='Aorta. Blood leaves the heart here and travels to the whole body. The coronary arteries branch off just above the aortic valve.'),
    ]
    out['tour'] = ['RA', 'RV', 'PA', 'LA', 'LV', 'AO']
    # pack meshes -------------------------------------------------------
    blob = bytearray(); info = {}
    for key, M in meshes.items():
        v = M['v'].astype(np.float32); n8 = np.clip(np.round(M['n'] * 127), -127, 127).astype(np.int8)
        attr = np.stack([M['reg'], np.round(M['soft'] * 255), np.round(M['fat'] * 255), np.round(M['lad'] * 255)], 1).astype(np.uint8)
        f = M['f'].astype(np.uint32 if len(v) > 65535 else np.uint16)
        parts = []
        for arr in (v, n8, attr, f):
            off = len(blob); b = arr.tobytes(); blob += b
            while len(blob) % 4: blob += b'\0'
            parts.append([off, len(b)])
        info[key] = dict(nv=len(v), nf=len(f), idx32=bool(f.dtype == np.uint32), parts=parts)
        print(key, 'verts', len(v), 'tris', len(f))
    out['mesh'] = info
    gz = gzip.compress(bytes(blob), 9)
    open('heart_mesh.bin.gz', 'wb').write(gz)
    json.dump(out, open('heart_data.json', 'w'), separators=(',', ':'))
    print('mesh bytes', len(blob), 'gz', len(gz))

if __name__ == '__main__':
    # quick sanity checks on key points
    pts = {'RA_C': RA_C, 'LA_C': LA_C, 'LVc': at(0.45, -0.065), 'RVc': at(0.37, 0.225, 0.02), 'TV': TV['c'], 'MV': MV['c'], 'AV': AV['c'], 'PV': PV['c'], 'VSD': VSD_C}
    P = np.array(list(pts.values())); m, o, l, _, _ = fields(P, comps=True)
    for k, a, b, c in zip(pts, m, o, l): print(f'{k:5s} muscle {a:+.3f} outer {b:+.3f} lumen {c:+.3f}')
    print('d', d, 'er', er, 'ep', ep)
    main()
