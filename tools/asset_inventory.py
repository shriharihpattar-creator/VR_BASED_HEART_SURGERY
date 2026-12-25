# Asset inventory for docs/surgical-suite/ASSET_INVENTORY.md: every file under public/ with size, SHA-256,
# triangle counts (packed CARDIOVERSE meshes and glTF/GLB files) and image resolutions.
# Usage: python3 tools/asset_inventory.py > docs/surgical-suite/ASSET_INVENTORY.generated.md
import hashlib, json, os, struct, sys

ROOT = os.path.join(os.path.dirname(__file__), '..', 'public')

def sha(p):
    h = hashlib.sha256()
    with open(p, 'rb') as f:
        for chunk in iter(lambda: f.read(1 << 20), b''): h.update(chunk)
    return h.hexdigest()

def glb_tris(p):
    """Triangles in a .glb (indexed or not), from the JSON chunk only."""
    with open(p, 'rb') as f:
        head = f.read(12)
        if head[:4] != b'glTF': return None
        n, kind = struct.unpack('<II', f.read(8))
        if kind != 0x4E4F534A: return None
        g = json.loads(f.read(n))
    tris = 0
    for m in g.get('meshes', []):
        for pr in m.get('primitives', []):
            if pr.get('mode', 4) != 4: continue
            acc = g['accessors'][pr['indices']] if 'indices' in pr else g['accessors'][pr['attributes']['POSITION']]
            tris += acc['count'] // 3 if 'indices' in pr else acc['count'] // 3
    return tris

def image_size(p):
    try:
        from PIL import Image
        with Image.open(p) as im: return f'{im.width}×{im.height}'
    except Exception: return ''

body = json.load(open(os.path.join(ROOT, 'models/body/body.json')))
heart = json.load(open(os.path.join(ROOT, 'models/heart_data.json')))
tri = {f'models/body/{k}.bin': v['nf'] for k, v in body['layers'].items()}
tri.update({f'models/body/{k}.lo.bin': v.get('loNf') for k, v in body['layers'].items()})
tri['models/heart_mesh.mo.bin'] = heart['mesh']['normal']['nf']
tri['models/heart_mesh.lo.bin'] = heart['mesh']['normal'].get('loNf')

LIC = {
    'models/': 'CC BY-SA 4.0 (adapted Z-Anatomy, itself based on BodyParts3D CC BY 4.0); see LICENSE-models.md',
    'xr-profiles/': 'MIT, © 2019 Amazon (WebXR Input Profiles assets); see public/xr-profiles/LICENSE.md',
    'landing/': 'Screenshots of CARDIOVERSE itself (project-owned)',
}
def licence(rel):
    for k, v in LIC.items():
        if rel.startswith(k): return v
    if rel.endswith(('.png', '.jpg')) and 'icon' in rel or rel in ('og.jpg', 'apple-touch-icon.png'): return 'Project-owned (generated from the app)'
    return 'Project-owned' if rel.endswith(('.html', '.xml')) else 'UNKNOWN'

rows = []
for dp, _, fs in os.walk(ROOT):
    for f in sorted(fs):
        p = os.path.join(dp, f); rel = os.path.relpath(p, ROOT).replace(os.sep, '/')
        size = os.path.getsize(p); ext = f.rsplit('.', 1)[-1].lower()
        t = tri.get(rel)
        if ext == 'glb': t = glb_tris(p)
        res = image_size(p) if ext in ('png', 'jpg', 'jpeg', 'webp') else ''
        fmt = {'bin': 'packed mesh (meshopt + gzip)', 'glb': 'glTF binary', 'json': 'JSON', 'webp': 'WebP', 'png': 'PNG', 'jpg': 'JPEG'}.get(ext, ext)
        rows.append((rel, size, t, res, fmt, licence(rel), sha(p)))

print('| Path (public/) | Size | Triangles | Resolution | Format | Licence | SHA-256 |')
print('|---|---:|---:|---|---|---|---|')
for rel, size, t, res, fmt, lic, h in sorted(rows):
    print(f'| `{rel}` | {size/1024:,.1f} KiB | {"" if t is None else f"{t:,}"} | {res} | {fmt} | {lic} | `{h[:16]}…` |')
print(f'\nTotal: {len(rows)} files, {sum(r[1] for r in rows)/1048576:.2f} MiB')
