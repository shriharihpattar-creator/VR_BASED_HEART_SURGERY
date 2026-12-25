# Surgical Suite: baseline before any Suite code

Recorded 25 Dec 2026 on branch `feature/surgical-suite`, created from `feature/minimal-nav` at `b8ab827`
(which is `main` 6fe8673 + the local pre-launch audit fixes + the minimal nav). Nothing has been pushed.

## Toolchain (from `node_modules`, verified)

| Package | Version |
|---|---|
| react | 19.3.1 |
| vite | 8.4.4 |
| typescript | 7 (tsc `-b`, strict) |
| three | 0.187.0 |
| @react-three/fiber | 9.8.2 |
| @react-three/xr | 6.6.32 (IWER 2.9.2 emulator, loaded only with `?emulate` or in dev) |
| zustand | 5.1.0 |
| Node (CI) | 22 |

## Gates as found

| Gate | Command | Result |
|---|---|---|
| Install | `npm ci --no-audit --no-fund` | exit 0 |
| Typecheck | `npx tsc -b` | exit 0 |
| Lint | none | **Not configured.** There is no ESLint config or lint script in the repo. Pre-existing gap. |
| Unit tests | `npx vitest run` | **164 / 164 passed** (10 files) |
| Build | `npx vite build` | exit 0 |
| `npm audit` | `npm audit` | 4 moderate (glob, minimatch, workbox-build, vite-plugin-pwa): build-time tooling only; the only fix offered is a downgrade |

## Bundle (production build of the base commit)

| Chunk | Raw | Gzip |
|---|---:|---:|
| `index-*.js` (app + React + three + r3f + xr) | 2,080.49 kB | 618.52 kB |
| Service-worker precache | 69 entries | 21,528.86 KiB |

The XR emulator chunks (`emulate`, room scenes, about 4.9 MB) load only on demand and are not precached.

## Known failures and gaps carried in (not hidden)

From the final pre-deployment verification run on the same code:

- **`tests/zoom_journey.py` fails:** the body-view heart hotspot button covers the heart and swallows wheel
  events, so scrolling onto the heart does not lift it out. This is a real bug and is also live on `main`
  (BodyUI.tsx, since 77bc759).
- **Three VR emulator tests were out of date and have been fixed (tests only):** they waited for frames on the
  landing page, which shows a still picture on the software renderer. They also clicked a landing "Enter VR"
  button that no longer exists.
- **Body-view triangles are above the documented Quest budget:** 366,927 at Light against about 250k, and
  README/docs/PERF.md still show 298,577.
- **Lint is not configured** (above).

## How the ECG/vitals engine works (Phase 0 finding)

`src/engine/` is **state-driven, not decorative**:

- `Engine` steps a beat clock and a Windkessel circulation (`Hemo`, with a baroreflex) at a fixed 250 Hz.
- Lead II ECG comes from `ecgValue()`, a sum-of-Gaussians model whose timing follows the beat (PR from rate,
  QT by Bazett) and whose morphology follows the condition (ST elevation, AF, CHB, paced, low voltage with
  alternans).
- The arterial pressure trace comes from the circulation. Pleth is the pressure delayed about 200 ms and
  low-passed.
- HR and BP are **measured from the waveforms**, not set.
- The only randomness is AF RR variability, through `BeatClock(rng)`; the RNG can be injected.

The Suite therefore reuses this engine (seeded) inside a Web Worker instead of writing a new one.
