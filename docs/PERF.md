# CARDIOVERSE performance: measurements and changes

Measured 2026-12-24 with `python3 tests/perf_stats.py` (Chrome, SwiftShader software GPU, 1440 x 860 page).
Draw calls, triangles and points come from three.js `renderer.info` and are the same on any GPU. Timings from the
software renderer are **relative only**; they say nothing about frame rates on a Quest. **Quest frame rates are
UNKNOWN**: nothing has been measured on a headset (see `docs/QUEST_TEST_PLAN.md`).

## Scene cost per view

Budget used for the Quest: under 100 draw calls; about 250k triangles in the body view and about 150k elsewhere.

| View | High: calls / triangles / points | Light (Quest): calls / triangles / points | Within budget on Light? |
| --- | --- | --- | --- |
| Body | 86 / 929,646 / 18,025 | 86 / 298,577 / 3,000 | calls yes; triangles about 20% over |
| Heart | 80 / 174,806 / 0 | 80 / 174,806 / 0 | calls yes; triangles about 17% over |
| Inside the left ventricle | 31 / 164,318 / 2,100 | 31 / 164,318 / 2,100 | calls yes; triangles about 10% over |
| Procedure (mitral clip, X-ray on) | 97 / 325,492 / 2,100 | 99 / 217,214 / 2,100 | calls just under; triangles about 45% over |

These match the measurements taken before this round of work (same views, 2026-12-24 morning) to within 2 draw
calls, so Phases 1-3 added no scene cost. The VR comfort vignette adds one draw call only while it is showing.

## Change made: X-ray and ICE image read-back no longer stalls the frame

**Before:** `src/procedures/Imaging.ts` rendered the 224 x 224 X-ray or ICE image into a render target and copied it to
the CPU with `gl.readRenderTargetPixels` 16 times a second (10 in VR, 6 at Light). That call is synchronous: the main
thread waits until the GPU has finished every queued command, which on a tiled mobile GPU like the Quest's breaks
the CPU/GPU overlap. This was the audit's top performance risk.

**After:** the copy uses three.js `readRenderTargetPixelsAsync` (WebGL2 pixel-pack buffer and a fence; available in the
pinned three 0.187, verified in `node_modules/three/src/renderers/WebGLRenderer.js`). The image is finished in the 2D
canvas when the copy is ready; no new image is rendered until then, so the target is never overwritten mid-copy. If
the async path ever throws, the code falls back to the synchronous read (`imaging.async = false`). Same image rates
as before, no new dependency, nothing allocated per frame (three.js creates one small GL buffer per image).

**Measured** (procedure view, mitral clip, High, 8 s per mode, software GPU):

| Read-back | Images in 8 s | Main-thread time per image |
| --- | --- | --- |
| Synchronous (before) | 8 | 48.1 ms |
| Asynchronous (after) | 7 | 4.33 ms |

The page's frame-time percentiles in this run were all above the 125 ms histogram ceiling (the software renderer
draws a few frames per second), so they cannot show the difference; the per-image main-thread time can. On the Quest
the size of the gain is **UNKNOWN** until measured; the direction (no forced pipeline flush) is expected from how
WebGL read-back works, not measured.

## Looked at, not changed (and why)

- **Triangles at Light** are over budget in every view (table above). The heart mesh is the main subject of the app;
  a cheaper heart LOD in the heart view would change what students look at, so it needs a visual check on the headset
  first. Low-detail heart and body meshes already exist (`tools/make_lods.mjs`) and are used for the small heart inside
  the body. Next step: try the low-detail heart at Light in the heart view and compare on the Quest.
- **Particles at Light:** already reduced (body view 18,025 to 3,000 points). Inside the ventricle 2,100 points at both
  settings; small next to the triangle cost, left as is.
- **Overdraw:** not measurable with renderer statistics, and a software GPU says nothing about fill rate on the Quest's
  tiled GPU. Left for the headset test (OVR Metrics Tool GPU utilisation).
- **Per-frame allocations:** the assessment observer, frame log and vignette allocate nothing per frame. The action
  logger allocates one small array per simulated frame while a procedure runs (the replay log entry, 1 or 5 numbers).
  This is small but it is a per-frame allocation; next step: store frames in a flat growing number buffer.

## How to reproduce

```bash
npm run build && npx vite preview --port 4173 &
python3 tests/perf_stats.py
```
