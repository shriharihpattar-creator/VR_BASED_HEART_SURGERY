# Export body layers, heart parts and vessel centerlines from the Z-Anatomy Startup.blend.
# Run with the bpy module (pip install bpy==5.2.6):  python3 tools/za_export.py <Startup.blend> <out_dir>
# Output (raw, Blender metres, Z-up) is post-processed by tools/build_body.py and tools/build_real_heart.py.
# Z-Anatomy (Gauthier Kervyn) is CC BY-SA 4.0, built on BodyParts3D (DBCLS, CC BY 4.0).
import bpy, numpy as np, sys, json, re, os
from mathutils import Vector
from mathutils.geometry import interpolate_bezier

BLEND, OUT = sys.argv[-2], sys.argv[-1]
os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.open_mainfile(filepath=BLEND)
D = bpy.data
SKIP_SUFFIX = re.compile(r'\.(g|j|t|s|i)$')

HEART = ['Right atrium', 'Right ventricle', 'Left atrium', 'Left ventricle', 'Pulmonary trunk',
         'Inferior papillary muscle of right ventricle', 'Anterior papillary muscle of right ventricle', 'Septal papillary muscle of right ventricle',
         'Inferior papillary muscle of left ventricle',
         'Inferior leaflet of right atrioventricular valve', 'Septal leaflet of right atrioventricular valve', 'Posterior leaflet of left atrioventricular valve',
         'Left coronary leaflet', 'Non-coronary leaflet', 'Right coronary leaflet',
         'Anterior semilunar leaflet of pulmonary valve', 'Left semilunar leaflet of pulmonary valve', 'Right semilunar leaflet of pulmonary valve']

def coll_objs(name):
    return [o for o in D.collections[name].objects]

def in_coll(o, names):
    return any(c.name in names for c in o.users_collection)

ORGANS_EXACT = {'Superior lobe of right lung', 'Middle lobe of right lung', 'Inferior lobe of right lung', 'Superior lobe of left lung', 'Inferior lobe of left lung',
                'Trachea', 'Liver', 'Gallbladder', 'Stomach', 'Pancreas', 'Duodenum', 'Ascending colon', 'Transverse colon', 'Descending colon', 'Sigmoid colon',
                'Vermiform appendix', 'Kidney.l', 'Kidney.r', 'Suprarenal gland.l', 'Suprarenal gland.r', 'Urinary bladder', 'Thyroid gland', 'Spleen',
                'Diaphragm', 'Rectum', 'Caecum', 'Cecum', 'Larynx', 'Thyroid cartilage', 'Thymus'}
BRAIN_COLLS = {'Left cerebral hemisphere', 'Right cerebal hemisphere', 'Right cerebral hemisphere', 'Cerebellum', 'Brainstem', 'Brain stem'}

def layer_of(o):
    if o.type != 'MESH' or len(o.data.vertices) < 20 or SKIP_SUFFIX.search(o.name) or o.name in HEART:
        return None
    cs = {c.name for c in o.users_collection}
    n = o.name.lower()
    if '9: Regions of human body' in cs:
        return None if ('hair' in n) else 'skin'
    if '1: Skeletal system' in cs:
        return 'skeleton'
    if '4: Muscular system' in cs:
        if o.name in ('Diaphragm',):
            return 'organs'
        if any(m.type in ('WIREFRAME', 'SKIN') for m in o.modifiers) or 'fascia' in n or 'aponeurosis' in n or 'sheath' in n or 'retinacul' in n:
            return None
        return 'muscles'
    if o.name in ORGANS_EXACT:
        return 'organs'
    if '7: Nervous system & Sense organs' in cs and cs & BRAIN_COLLS:
        if any(k in n for k in ('white matter', 'nucleus', 'ventricle', 'commissure', 'fornix', 'peduncle', 'capsule', 'tract', 'fasciculus', 'body', 'thalam', 'pallidus', 'putamen', 'claustrum', 'amygd', 'hippocamp', 'septum', 'insula')):
            return None
        return 'brain'
    return None

def ratio_for(layer, nv):
    if layer == 'skeleton':
        return 0.25 if nv > 2000 else (0.5 if nv > 500 else 1.0)
    if layer == 'muscles':
        return 0.08 if nv > 1500 else (0.22 if nv > 400 else 1.0)
    if layer == 'organs':
        return 0.55 if nv > 1500 else 1.0
    if layer == 'brain':
        return 0.15 if nv > 1000 else 0.4
    return 1.0

layers = {}
for o in D.objects:
    L = layer_of(o)
    if L:
        layers.setdefault(L, []).append(o)
print({k: len(v) for k, v in layers.items()})

# prepare modifiers
for L, objs in layers.items():
    for o in objs:
        o.hide_viewport = False; o.hide_set(False)
        for m in o.modifiers:
            if L == 'skin' and m.type == 'SOLIDIFY':
                m.show_viewport = False
            if m.type == 'SUBSURF':
                m.levels = min(m.levels, 1)
        r = ratio_for(L, len(o.data.vertices))
        if r < 1.0:
            dm = o.modifiers.new('ExportDecimate', 'DECIMATE'); dm.ratio = r; dm.use_collapse_triangulate = True
for n in HEART:
    o = D.objects[n]
    for m in o.modifiers:
        if m.type == 'SUBSURF':
            m.show_viewport = True; m.levels = 1
    if not any(m.type == 'SUBSURF' for m in o.modifiers) and len(o.data.vertices) < 3000 and 'leaflet' not in n:
        sm = o.modifiers.new('ExportSub', 'SUBSURF'); sm.levels = 1

# make sure every layer collection is visible in the view layer
def unexclude(lc):
    lc.exclude = False; lc.hide_viewport = False
    for ch in lc.children: unexclude(ch)
unexclude(bpy.context.view_layer.layer_collection)
for c in D.collections: c.hide_viewport = False
bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()

def grab(o):
    ev = o.evaluated_get(dg)
    me = ev.to_mesh()
    me.calc_loop_triangles()
    nv = len(me.vertices)
    if nv == 0 or len(me.loop_triangles) == 0:
        ev.to_mesh_clear(); return None
    M = np.array(ev.matrix_world, dtype=np.float64)
    v = np.zeros(nv * 3, np.float32); me.vertices.foreach_get('co', v); v = v.reshape(-1, 3)
    n = np.zeros(nv * 3, np.float32); me.vertices.foreach_get('normal', n); n = n.reshape(-1, 3)
    f = np.zeros(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get('vertices', f); f = f.reshape(-1, 3)
    ev.to_mesh_clear()
    vw = (np.c_[v, np.ones(nv)] @ M.T)[:, :3]
    R = M[:3, :3]; nw = n @ np.linalg.inv(R)  # normal matrix (inverse-transpose, row vectors)
    if np.linalg.det(R) < 0:
        f = f[:, ::-1]
    nw /= np.maximum(np.linalg.norm(nw, axis=1, keepdims=True), 1e-9)
    return vw.astype(np.float32), nw.astype(np.float32), f

TEXTS = {t.name: t.as_string() for t in D.texts}
def base_name(n):
    return re.sub(r'\.(l|r|g|j|t|s|i|o\d*[lr]?)$', '', n)
def text_key(o):
    cands = [o.name, base_name(o.name)]
    p = o.parent
    while p is not None and len(cands) < 6:
        cands.append(base_name(p.name)); p = p.parent
    for c in cands:
        if c in TEXTS: return c
    return None
def collections_of(o):
    return [c.name for c in o.users_collection if not c.name[:2].rstrip(':').isdigit()]

meta = {}
for L, objs in layers.items():
    P, N, F, PID, parts = [], [], [], [], []
    off = 0
    for o in objs:
        g = grab(o)
        if g is None: continue
        v, n, f = g
        pid = len(parts)
        parts.append({'name': o.name, 'text': text_key(o), 'groups': collections_of(o)[:4]})
        P.append(v); N.append(n); F.append(f + off); PID.append(np.full(len(v), pid, np.uint16)); off += len(v)
    np.savez_compressed(f'{OUT}/layer_{L}.npz', v=np.concatenate(P), n=np.concatenate(N), f=np.concatenate(F), pid=np.concatenate(PID))
    meta[L] = parts
    print(L, 'parts', len(parts), 'verts', off, 'tris', sum(len(x) for x in F))

# heart parts at full detail
hp = {}
for name in HEART:
    v, n, f = grab(D.objects[name])
    hp[name + '|v'] = v; hp[name + '|n'] = n; hp[name + '|f'] = f
np.savez_compressed(f'{OUT}/heart_parts.npz', **hp)
meta['heart_text'] = {name: text_key(D.objects[name]) for name in HEART}

# curves: vessel centrelines (+ tubular organs)
def sample_curve(o):
    cu = o.data; M = o.matrix_world; depth = cu.bevel_depth or 0.0005
    out = []
    for s in cu.splines:
        pts = []
        if s.type == 'BEZIER':
            bp = s.bezier_points; nseg = len(bp) - (0 if s.use_cyclic_u else 1)
            res = max(2, min(cu.resolution_u, 8))
            for i in range(nseg):
                a, b = bp[i], bp[(i + 1) % len(bp)]
                seg = interpolate_bezier(a.co, a.handle_right, b.handle_left, b.co, res + 1)
                for j, p in enumerate(seg):
                    if i > 0 and j == 0: continue
                    t = j / res; r = a.radius * (1 - t) + b.radius * t
                    pts.append(list(M @ p) + [r * depth])
            if len(bp) == 1:
                pts.append(list(M @ bp[0].co) + [bp[0].radius * depth])
        else:
            for p in s.points:
                pts.append(list(M @ Vector(p.co[:3])) + [p.radius * depth])
        if len(pts) >= 2:
            out.append([[round(x, 5) for x in q] for q in pts])
    return out

curves = []
for o in D.objects:
    if o.type != 'CURVE' or SKIP_SUFFIX.search(o.name): continue
    cs = {c.name for c in o.users_collection}
    mat = o.data.materials[0].name if len(o.data.materials) and o.data.materials[0] else ''
    if '5: Cardiovascular system' in cs:
        kind = {'Artery': 'a', 'Vein': 'v', 'Pulmonary artery': 'pa', 'Pulmonary vein': 'pv'}.get(mat)
        if not kind: continue
    elif '8: Visceral systems' in cs:
        kind = 'airway' if 'bronch' in o.name.lower() else ('gut' if o.name in ('Oesophagus', 'Jejunum') else None)
        if not kind: continue
    else:
        continue
    sp = sample_curve(o)
    if sp:
        curves.append({'name': o.name, 'kind': kind, 'text': text_key(o), 'groups': collections_of(o)[:4], 'splines': sp})
json.dump(curves, open(f'{OUT}/curves.json', 'w'))
print('curves', len(curves), 'splines', sum(len(c['splines']) for c in curves))

json.dump(meta, open(f'{OUT}/meta.json', 'w'))
used = set()
for L in layers:
    for p in meta.get(L, []):
        if p['text']: used.add(p['text'])
for c in curves:
    if c['text']: used.add(c['text'])
for k in meta['heart_text'].values():
    if k: used.add(k)
for k in ['Heart', 'Skin', 'Skeleton', 'Human skeleton', 'Lung', 'Lungs', 'Brain', 'Cerebrum', 'Aorta', 'Vena cava', 'Pulmonary valve', 'Aortic valve']:
    if k in TEXTS: used.add(k)
json.dump({k: TEXTS[k] for k in sorted(used)}, open(f'{OUT}/texts.json', 'w'))
print('texts used', len(used))
