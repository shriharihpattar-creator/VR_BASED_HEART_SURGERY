# Performance audit

## Environment and caveats

- Lab runs: this audit container (2 CPU cores, **no GPU**: Chrome renders WebGL in software with SwiftShader). The 3D
  scene then runs on the CPU, so Total Blocking Time and Time to Interactive are **not representative** of a real device.
- Real-device numbers come from the user's laptop (RTX 4050), measured earlier in this project through the desktop app's
  browser. They are quoted where available and marked as such.
- Quest 3 frame rate: **UNKNOWN. Not measured** (no headset available to this audit).

## Bundle (production build, `npx vite build`)

| Asset | Size | gzip |
|---|---|---|
| Main JS `index-*.js` | 2,077 KB | 618 KB |
| CSS | 57.8 KB | 12.2 KB |
| XR emulator chunks (`emulate`, `office_*`, `meeting_room`, `living_room`, `music_room`) | 4.9 MB | ~1.9 MB |
| 3D models (`public/models`) | 9.8 MB | (meshopt-packed; heart mesh 606 KB) |

The emulator chunks are loaded only with `?emulate` or in development (`src/vr/xrStore.ts`).

## Lighthouse (desktop preset, local preview, software GPU)

| Category | Score |
|---|---|
| Performance | 56 (not representative: software WebGL) |
| Accessibility | 92 before fixes → **100 after** |
| Best practices | 100 |
| SEO | 92 (the only fail is `robots.txt` at the local server root, which serves the app) |

| Metric | Lab value | Target | Note |
|---|---|---|---|
| LCP | 1.3 s | ≤ 2.5 s | **Met** |
| CLS | 0 | ≤ 0.1 | **Met** |
| FCP | 0.8 s | – | Boot screen with a still heart and a heartbeat line paints before the JS runs |
| TBT / INP | 22.7 s TBT | INP ≤ 200 ms | **Not measurable here.** Software GPU on the main thread. **UNVERIFIED** on real hardware. |

## Real-device measurements (user's laptop, measured earlier in this project)

| Measure | Value |
|---|---|
| Idle frame rate on the landing page | 144 fps (display cap) |
| Entering the simulator, before the fix | one 76 ms frame at the click |
| Fix applied | panels mount a few frames apart (`useStaged` in `src/ui/SimScreen.tsx`) |
| Cold load: first paint (boot screen) / heart drawn | 0.84 s / ~4.1–5.2 s |

## Memory and stability (local, software GPU)

| Test | Result |
|---|---|
| 150 random clicks across every visible control | 0 page errors, 0 console errors |
| 10 full cycles (body → heart → every view → a procedure → back → every layer preset) | GPU geometries stable at 137, textures stable at 19, JS heap ~86 MB: **no leak** |

## Changes made

| # | Change | Effect |
|---|---|---|
| P1 | Service worker precache no longer includes the XR emulator chunks (`vite.config.ts` `globIgnores`) | **~4.9 MB less downloaded in the background on every first visit.** Precache: 75 entries / 26.3 MB → **69 entries / 21.5 MB**. |
| P2 | Staged panel mounting when entering the simulator (made earlier today) | Removes the 76 ms stall at the click |

## Recommendations (not done: refactors)

1. Split the main bundle: lazy-load the procedure scene, training and assessment code (about 600 KB gzip → smaller first load).
2. Serve responsive images for the landing pictures (Lighthouse estimates 152–161 KB savings).
3. Measure frame rate on a Quest 3 before launch.
