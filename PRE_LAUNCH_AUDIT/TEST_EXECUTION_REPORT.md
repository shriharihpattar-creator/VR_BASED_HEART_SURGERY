# Test execution report

All runs are local: `npx vite preview --port 4173` serving the production build, with Chrome driven by Playwright using
a software GPU (SwiftShader). Every result below is from an actual run. Logs are in `/tmp/audit/` on the audit machine.

## Initial run (before fixes)

| # | Step | Command | Result |
|---|---|---|---|
| 1 | Dependency install verification | `npm ls --depth=0` | exit 0, no missing or invalid packages |
| 2 | Type checking (TypeScript strict) | `npx tsc -b` | exit 0, no errors |
| 3 | Linting | none | **NOT RUN: no ESLint configuration in the repository** (L1) |
| 4 | Unit tests | `npx vitest run` | **164 / 164 passed** (10 files) |
| 5 | Production build | `npx vite build` | exit 0; precache 75 entries, 26,290 KiB |
| 6 | Dependency audit | `npm audit --json` | 4 moderate (build tooling), 0 high, 0 critical |
| 7 | E2E: landing page | `python3 tests/landing.py` | ALL PASS |
| 8 | E2E: release audit (no 404s or console errors, deep link, coach, seeded cases) | `python3 tests/audit.py` | ALL PASS |
| 9 | E2E: graphics reset recovery | `python3 tests/context_loss.py` | ALL PASS |
| 10 | E2E: offline (PWA) | `python3 tests/offline.py` | OFFLINE PASS |
| 11 | E2E: VR comfort ratings | `python3 tests/comfort.py` | ALL PASS |
| 12 | E2E: guide and sheets | `python3 tests/guide_sheets.py` | **FAILED**: clicked landing buttons removed today at the user's request (T1) |
| 13 | Responsive (7 widths) | `/tmp/audit/responsive.py` | Landing OK at all widths; **simulator top bar and panels broken on phones** (R1–R3) |
| 14 | Lighthouse (desktop) | `lighthouse --preset=desktop` | Perf 56*, A11y 92, Best practices 100, SEO 92 |
| 15 | Stress (earlier today) | 150 random clicks; 10 full cycles | 0 errors; no memory growth |

\* Software GPU: performance not representative (see PERFORMANCE_AUDIT.md).

APIs, databases and authentication: **N/A** (no backend). Component tests (React Testing Library) are not used in the
repo; the UI is covered end to end instead.

## Failure testing

| Scenario | How | Result |
|---|---|---|
| Internet connection lost after first visit | `tests/offline.py`: service worker installed, then network blocked | Body and heart load from the cache: **PASS** |
| Graphics card reset (context lost, then restored) | `tests/context_loss.py`: `WEBGL_lose_context` | Notice shown, same canvas resumes: **PASS** |
| Graphics context lost for good | same test | New canvas after 4 s, body back: **PASS** |
| A panel throws an error | `AppBoundary` (code review) | Shows "Try again / Back to start / Reload page" instead of a blank page. Not forced in a test. **UNVERIFIED** at runtime. |
| Heart model fails to download | `HeroStill` (code review): "Couldn't load the 3D heart. Try again" | **UNVERIFIED** at runtime |
| Slow device | Landing page swaps to a still picture when frames are too slow | Seen in every software-GPU run here |

## Regression run (after fixes)

| # | Step | Result |
|---|---|---|
| 1 | `npx tsc -b` | exit 0 |
| 2 | `npx vitest run` | **164 / 164 passed** |
| 3 | `npx vite build` | exit 0; **precache 69 entries, 21,526 KiB** (was 75 / 26,290: −4.8 MB, fix P1); `sitemap.xml` and JSON-LD present in `dist/` |
| 4 | `tests/landing.py` | ALL PASS |
| 5 | `tests/audit.py` (no failed requests, no console errors, deep link, coach, seeded cases) | ALL PASS |
| 6 | `tests/context_loss.py` | ALL PASS |
| 7 | `tests/offline.py` | OFFLINE PASS (body and heart load with no network) |
| 8 | `tests/comfort.py` | ALL PASS |
| 9 | `tests/guide_sheets.py`, updated for the button-free landing page (T1) | First run after the update: **FAILED** at "guide steps". Root cause: pressing Enter on the landing page also pressed the guide's Next button, which takes focus as the simulator opens, so the guide skipped step 1 (**real bug**, fix K1 in `src/ui/useShortcuts.ts`). After the fix: **ALL PASS** (training_then_close, training_then_learn, guide_then_training, guide_steps). |
| 10 | `tests/e2e_procedures.py stent clip avr`: three full procedures with assessment, debrief and replay | **ALL PASS**: each completed with 0 wrong actions, 0 complications, replay identical, label "Training feedback, not clinically validated." (691 s) |
| 11 | Responsive, 7 widths | **No horizontal overflow on the landing page at any width; simulator fits on 320, 375 and 430 px phones.** At 768 and 1024 the only overhang was the 28 px slide-in animation still running when measured (body is `overflow: hidden`, so no scrollbar). |
| 12 | Lighthouse (desktop) | Performance 57*, **Accessibility 100** (was 92), Best practices 100, SEO 92; LCP 1.4 s, CLS 0 |
| 13 | Final build with fix K1: landing, audit, context_loss re-run | ALL PASS |

\* Software GPU, not representative.

## Summary

All executed suites pass after the fixes. One real bug was found by the tests (K1) and fixed. Lint was not run (no
configuration). Component, API and database tests: N/A.
