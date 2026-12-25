# CARDIOVERSE performance: measurements and changes

Measured 2026-12-24 with `python3 tests/perf_stats.py` (Chrome, SwiftShader software GPU, 1440 x 860 page).
Draw calls, triangles and points come from three.js `renderer.info` and are the same on any GPU. Timings from the
software renderer are **relative only**; they say nothing about frame rates on a Quest. **Quest frame rates are
UNKNOWN**: nothing has been measured on a headset (see `docs/QUEST_TEST_PLAN.md`).

## Scene cost per view

Budget used for the Quest: under 100 draw calls; about 250k triangles in the body view and about 150k elsewhere.

| View | High: calls / triangles / points | Light (Quest): calls / triangles / points | Within budget on Light? |
| --- | --- | --- | --- |
| Body | 90 / 1,280,128 / 18,025 | 90 / 366,927 / 3,000 | calls yes; triangles about 47% over |
| Heart | 79 / 173,638 / 0 | 79 / 173,638 / 0 | calls yes; triangles about 16% over |
| Inside the left ventricle | 34 / 165,550 / 3,010 | 34 / 165,550 / 3,010 | calls yes; triangles about 10% over |
| Procedure (mitral clip, X-ray on) | 98 / 324,364 / 3,010 | 98 / 216,046 / 3,010 | calls just under; triangles about 44% over |

Re-measured 25 Dec 2026 (`tests/perf_stats.py`, software renderer). The body view grew from 298,577 triangles at
Light (24 Dec) after the more muscular body, the face detail and the finger muscles; the other views are within a few
draw calls and about 1% of the earlier figures.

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

## Change made: the landing-page heart arrives sooner

Measured with a fresh browser profile, network throttled to 20 Mbit/s and 40 ms latency, local preview server,
software GPU (so the CPU-bound parts are slower than on a real laptop; compare before and after, not absolute times).
Marks: `performance.getEntriesByType('mark')`, names starting `cv:`.

| Moment (ms after navigation) | Before | After |
| --- | --- | --- |
| Heart mesh download starts | 1,708 (after the scripts, Canvas and HeartView mounted) | 73 (preloaded from index.html) |
| Heart mesh download ends | 3,485 | 1,547 |
| Body models start (about 5 MB) | 1,712 (in parallel with the heart) | 3,800 (after the heart) |
| First frame with the heart | about 5,160 | 3,416 |
| Service-worker precache download (27 MB) | from the window load event, during the first load | after the heart is on screen + 1.5 s, at idle |

What changed:
- `index.html` preloads the heart mesh and `heart_data.json` (high priority); the page's own `fetch` reuses the
  preloaded response (Verified: one page request per file).
- The body (about 5 MB) waits for the heart (at most 6 s), instead of sharing the bandwidth with it.
- Procedure geometry, instrument scene and X-ray/ICE imaging are built when the page is idle (or at once when a
  procedure starts) instead of before the first picture.
- While the heart is loading, the landing canvas does not draw (nothing to show yet), so the main thread is free.
- The service worker registers after the heart is on screen; meshes and pictures are precached without Workbox's
  cache-busting query so they can come from the browser's HTTP cache instead of a second download.
  **Assumption:** on GitHub Pages (Cache-Control max-age=600) the precache reuses the cached copy; not testable here.

Measured on the live site from the user's laptop (RTX 4050, Chrome on Windows), 24 Dec: with the files cached the heart
drew 578 ms after navigation; with an empty cache the page script alone (578 KB compressed) took about 3 s to arrive,
so on that connection the 2.2 MB heart mesh was the main wait on a first visit. Two follow-up changes:
- The heart mesh is packed with meshoptimizer's codecs (`tools/pack_heart.mjs` → `heart_mesh.mo.bin`): **2.27 MB → 0.62 MB**
  (vertices and triangles reordered for the GPU cache, positions in 16-bit steps of about 0.02 mm, the VSD variant
  stored as the 188 triangles it removes). The page decodes it with three.js's bundled meshopt decoder (no new
  dependency) back into the same byte layout; `tests/heart_pack.test.ts` checks the round trip.
- The landing page shows the live heart as soon as it draws two frames (it used to keep the still picture up for a
  1.5 s frame-rate check), the white veil fades in 0.5 s (was 1.6 s after a 0.25 s delay), and the heart's rise
  starts when it is ready, from part-way up. A device drawing under 12 fps still falls back to the picture afterwards.
- Cold load measured again on the same laptop after the change: heart mesh 606 KB in 3.0 s, page script 587 KB in
  4.2 s, heart on screen at 5.2 s, i.e. 0.6 s after the script ran (the script is now the wait, not the heart).
  So `index.html` now draws the still heart and the "Loading the 3D heart…" note before any script arrives, at the
  same place the landing page puts them, and `main.tsx` fades that out once the page is up.
- A deployed update no longer reloads the page under the user (it showed the heart disappearing and coming back);
  the new version opens on the next visit.
- After 400 ms without the heart, a quiet "Loading the 3D heart…" note shows inside the heart frame; if the download
  fails, "Couldn't load the 3D heart. Try again" retries without reloading the page. The hero badge and rhythm buttons
  are absolutely positioned and the still picture has fixed dimensions, so nothing shifts when the heart appears.
- Not changed: the heart mesh is already gzip-compressed (4.9 MB raw → 2.2 MB); the hero uses no textures (all
  surface detail is procedural), so KTX2/Basis would not help; meshopt re-encoding is the next step (est. a further
  30-50%, needs a new mesh format and decoder).
- Remaining main-thread cost on the software GPU: one long task of about 1.4 s while the room reflection map (PMREM)
  and the first shaders compile. **UNKNOWN** on real GPUs (expected far shorter).

## Looked at, not changed (and why)

- **Triangles at Light** are over budget in every view (table above). The heart mesh is the main subject of the app;
  a cheaper heart LOD in the heart view would change what students look at, so it needs a visual check on the headset
  first. Low-detail heart and body meshes already exist (`tools/make_lods.mjs`) and are used for the small heart inside
  the body. Next step: try the low-detail heart at Light in the heart view and compare on the Quest.
- **Particles at Light:** already reduced (body view 18,025 to 3,000 points). Inside the ventricle 2,100 points at both
  settings; small next to the triangle cost, left as is.
- **Overdraw:** not measurable with renderer statistics, and a software GPU says nothing about fill rate on the Quest's
  tiled GPU. Left for the headset test (OVR Metrics Tool GPU utilisation).
- **Per-frame allocations:** the assessment observer, frame log, vignette and action logger allocate nothing per frame
  (the logger writes frames into one growing Float64Array and builds the JSON log once, at the end of the case).

## How to reproduce

```bash
npm run build && npx vite preview --port 4173 &
python3 tests/perf_stats.py
```
