# Surgical Suite: progress log

Branch `feature/surgical-suite` (local; never pushed). Resume from the first unchecked item.

## Status

| Phase | Status |
|---|---|
| P0 Audit & plan | ✅ BASELINE, ASSET_INVENTORY (+ generated table), PLAN (reuse matrix, risks, Mermaid, state and event model, test plan), SECURITY draft |
| P1 Vertical slice | ✅ Gates green (typecheck, lint, 210 unit tests + secret scan, build, E2E smoke ALL PASS with CSP). Regression run on the Suite build: see below |
| P2–P10 | ⏳ not started |

## P1 checklist

- [x] Stage machine (typed union + transition table + guards) with unit tests
- [x] Suite store + append-only event log
- [x] Physiology worker (reused `Engine`, seeded; fixed 250 Hz; 1 Hz numerics; EtCO₂ and temperature layer), with determinism and R-peak tests
- [x] Monitor: sweep traces with erase bar on a CanvasTexture; numerics ≤ 4 Hz; SIMULATED tag; no-samples watchdog
- [x] Recorder: 1 Hz numerics, ECG strips (baseline, around events, periodic), Int16 delta, round-trip test
- [x] Room shell in real metres (procedural; no third-party assets)
- [x] Exam heart (reused Z-Anatomy mesh) on a sterile tray: grab, rotate, release on desktop (drag) and in XR (grip, two-hand resize); beat driven by the worker's cardiac phase
- [x] Voice: tier detection; tier 2 Web Speech with boundary-driven speaking indicator; audio unlock on first gesture; subtitles (DOM + XR panel) with history
- [x] Minimal report from recorded data + IndexedDB save (validated) + CSV and JSON export (sanitized)
- [x] Entry: ⋯ → Surgical Suite and `#suite`; lazy route; exit back to the simulator
- [x] Gates: typecheck, scoped lint, unit, build, E2E smoke, no console errors, docs

## Regression on the Suite build (preview with `CV_NO_CSP=1`)

Run 25 Dec 2026, 19:13–19:20, all on the Suite build:

| Test | Result |
|---|---|
| landing | ALL PASS |
| guide sheets | ALL PASS |
| audit | ALL PASS |
| context loss | ALL PASS |
| offline | PASS |
| comfort | ALL PASS |

`tests/suite_smoke.py` was run with the CSP on and passed all 19 checks (ALL PASS).

## Next (Phase 2)

- Theatre realism: props by matrix row, CC0 PBR textures, baked lightmaps and AO.
- AgX vs PBR Neutral comparison.
- Teleport.
- Dev HUD and benchmark route.
- Draw-call and triangle stats per stage.

## Decisions

1. **Route:** the Suite replaces the main canvas while open (one WebGL context on the Quest). Reuses the
   tested remount path.
2. **Physiology:** reuse `src/engine` in a worker instead of writing a new model. It is already state-driven
   (BASELINE.md).
3. **Voice tier:** tier 1 model weights (Kokoro or Piper) cannot be downloaded here (only package registries
   and GitHub are reachable), so tier 2 (Web Speech) is active. Tier 1 is planned for Phase 3
   (`scripts/voice/README.md`); no generation script exists yet.
4. **Lint:** the repo has none. ESLint's TypeScript parser (typescript-eslint) requires TypeScript < 6.1, and
   the repo uses TypeScript 7 (native), so **oxlint 1.99.0** (MIT, dev, pinned) lints `src/surgical-suite/**`
   and the Suite tests.
   - `react/immutability` is off, because react-three-fiber mutates three.js objects in frame loops by design.
   - The existing code is not linted, so it is not reformatted.
5. **No characters in P1** (📦 NEEDS ASSETS). Voice lines are attributed to roles in subtitles. No placeholder
   is presented as a person.
6. **Security headers:** implemented for the preview server (CSP with the hash of the inline boot script);
   the dev server sends no CSP because of the React Refresh preamble. `CV_NO_CSP=1` exists only for the older
   Playwright tests.

## Blockers

None.
