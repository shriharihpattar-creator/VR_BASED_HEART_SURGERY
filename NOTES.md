# CARDIOVERSE engineering notes

Running log for the "Autonomous Engineering Execution" plan (2026-12-24). Markers: **Verified** (read in code or run),
**Assumption** (inferred, not proven), **UNKNOWN** (cannot be determined here).

## Starting point

- **Verified:** branch `main`, starting commit `8c83a3b`. The surprise-complication module (`src/procedures/surprises.ts`
  and edits to `runtime.ts`, `store.ts`, `ProcUI.tsx`, `SimScreen.tsx`, `Landing.tsx`, `audio.ts`, `defs.ts`) was in the
  working copy, uncommitted.
- **Discrepancy:** the plan says to read `CARDIOVERSE_CONTEXT.md` in the repository root. It does not exist (Verified:
  `ls`). The technical audit doc ("CARDIOVERSE technical audit", 2026-12-24) is used as the starting context instead.

## Phase 0: housekeeping

- **Verified:** README listed the Watchman plug, PFA and open-surgery repairs as "not built yet"; all three are implemented
  (`src/procedures/defs.ts`: `watchman`, `pfa`, `vsdPatch`, `avr`, `mvRepair`, using forceps, scissors, needle holder,
  patch, prosthesis and ring). The line was replaced with a description of the surprise drills.
- **Verified:** quiz count is 43 (`QUESTIONS` in `src/data/quiz.ts`, 43 entries); README said 42 and now says 43.
- **Tests before commit:** see the Phase 0 entry in "Tests performed".

## Phase 1: objective procedural assessment

- **Files:** `src/assessment/types.ts` (metric types, sources, constants), `version.ts` (procedure version fingerprint),
  `recorder.ts` (observer), `scoring.ts` (domains, thresholds, feedback); `src/app/attempts.ts` (record format 2,
  `normalizeAttempt`, CSV columns, JSON export); `src/app/store.ts` (recorder per procedure, assessment on finish);
  `src/heart/HeartView.tsx` (one `sample()` call after `run.update`); `src/ui/ProcUI.tsx` (debrief panel).
- **Observer (Verified by unit test):** read-only. A run with and without the recorder ends at the same simulated
  time with the same log. It samples at 10 Hz of *run* time, so results do not depend on frame rate (Verified:
  identical JSON for two runs of the same scripted attempt).
- **Metric sources:** times, counts, tip travel and hesitations are *software-derived* from input in the virtual
  scene; wall force and complications come from the *simulated* model. Nothing is hardware-measured or clinically
  validated. `METRIC_SOURCES` in `types.ts` lists each metric.
- **Force:** `ProcedureRun.force` is a dimensionless 0..1 proxy (Verified in `runtime.ts`: grows with how far the tip
  is pushed past the wall, 1 = tear/puncture, decays at 0.5/s). It is not newtons; the UI says "simulated wall force".
- **Tip travel:** distance along the device's route, both directions, converted with `geo.mm`. "Net" = furthest point
  reached minus start, per device and route. **Assumption:** pulling back counts against economy of motion even when
  a step needs it; no step currently asks for a pull-back to a mark (only `reach`/`place` forward checks were seen).
- **Hesitation:** no change in step, tool, tip (0.5 mm), hold state/progress, clip angle or log for more than 2 s.
  Includes thinking time at choice steps (Design decision: thinking time is part of flow).
- **Scores:** five 1-5 domains with explicit thresholds in `THRESHOLDS` (`scoring.ts`), version
  `osats-inspired-1.0`. The thresholds are design choices for this trainer, not taken from OSATS or expert data.
  Efficiency is "not scored" when there is under 5 mm of tip travel (open surgery, cardioversion, defibrillation)
  instead of inventing a par time. Overall = mean of scored domains.
- **Label:** "Training feedback, not clinically validated." appears in the debrief panel, the JSON export (`note`) and
  every CSV row with an assessment (`assessmentNote`).
- **Storage (Verified by browser test):** no IndexedDB schema change. The database stays at version 2; new records carry
  `v: 2`, old ones read as `v: 1` without an assessment. `tests/attempt_migration.py` seeds a pre-assessment record
  and checks it loads unchanged and exports next to a new one.
- **Bug fixed on the way:** `saveAttempt` with an explicit `id: undefined` threw a `DataError` from IndexedDB's
  auto-increment store; the key is now removed when empty.
- **Test helper:** `loadGeo`/`solve` moved from `tests/procedures.test.ts` to `tests/helpers.ts` (unchanged logic, plus an
  optional per-tick callback) so the assessment and replay tests use the same scripted student.

## Phase 2: deterministic replay and scripted reference

- **Files:** `src/replay/types.ts` (log format, version 1), `drive.ts` (`apply`, `applyFrame`, `ActionLogger`),
  `reference.ts` (scripted reference), `replay.ts` (`checkLog`, `replay`); store actions, `HeartView` frame loop,
  `clickSurface` and the Alt+wheel nudge now go through the logger; debrief comparison in `ProcUI.tsx`.
- **Determinism (Verified):** `src/procedures/runtime.ts` has no randomness (no `Math.random`; the only random calls in
  procedures are the X-ray noise texture in `Imaging.ts`, which does not affect the run). Live frames are driven with
  times rounded to whole milliseconds (remainder carried, so simulated time does not drift); the rounded values are
  what the run sees and what the log stores, so a replay applies exactly the same numbers. Unit tests replay JSON
  round-tripped logs byte-identically (metrics JSON equal) for stent, TAVR, AVR, drain and PFA, plus a student-style
  log with uneven frame times, a wrong tool and a hint.
- **Effect on the live run:** frame times are rounded to 1 ms before reaching the procedure (at most 0.5 ms per frame,
  carried forward). **Assumption:** this is below anything a student can perceive; the engine/heart simulation itself
  is not affected (only `ProcedureRun`).
- **Version checks:** a log carries `version` (format) and `procedureVersion` (fingerprint of the step list). Other
  formats, versions, unknown procedures and step-list mismatches are refused with a reason, never replayed silently.
  Missing/extra events are reported by comparing the log's recorded outcome events with the replay's.
- **Scripted reference:** fixed 20 ms frames; follows the step rules (right tool, steer to each mark, exact holds,
  correct answers). Labelled everywhere "Scripted reference performance — not an expert clinical benchmark." It is
  computed in the browser when the debrief opens (deterministic, no stored dataset).
- **Not implemented:** a visual "ghost" device replaying the reference in 3D. The comparison is numeric (time per
  step, total time, tip travel, steps). The saved log is in the JSON export for later visual replay.
- **Storage:** each new attempt stores its action log (`replay`) in IndexedDB. Size grows with procedure length
  (one small array per frame while acting). **UNKNOWN:** typical size on Quest for long sessions; not measured.

## Phase 3: VR comfort and motion monitoring

- **Files:** `src/vr/comfort.ts` (settings store, vignette rule, FMS rule), `src/vr/frameStats.ts` (frame-time log),
  `src/vr/Comfort.tsx` (VR vignette ring, on-screen vignette, performance overlay); `VRRig.tsx` (snap angle and seated
  height from the settings); Settings sheet (Comfort section); New case sheet and debrief (FMS ratings); attempts
  (`comfort` field, `updateAttempt`).
- **Vignette:** only during guided moves (`world.directing`: body-to-heart moves; plus a 1.2 s pulse when entering or
  leaving a chamber), never for head motion. In VR it is a head-locked sphere with a radial shader, hidden (no draw call)
  when not showing. On screen it is a CSS ring at 60% of the VR strength, only inside the simulator (the landing page
  keeps its look). Modes Off / On (default) / Strong.
- **Seated mode:** raises the XR origin by 0.1-0.8 m (default 0.4 m). **Verified:** nothing else in `src/` moves the XR
  origin (only `VRRig.tsx`), so setting its height does not fight other code. Teleport keeps the height.
- **Snap turn:** 15/30/45/60 degrees (default 30, as before).
- **Frame times:** measured from the render loop (`requestAnimationFrame`, or the XR frame loop in VR): a 900-frame
  ring buffer for the overlay and a 0.5 ms histogram per attempt (no allocation per frame). Not GPU time. The headset's
  target rate is read from `XRSession.frameRate` when the browser exposes it; otherwise it is recorded as unknown.
  **UNKNOWN:** whether the Quest Browser exposes `frameRate` (not testable here). Each attempt saves p50/p95, mean fps,
  target rate and the share of frames over 1.5x the target frame time.
- **Fast Motion Sickness scale (FMS, Keshavarz & Hecht 2011):** optional 0-20 rating before the case (New case sheet)
  and after it (debrief), saved with the attempt. A rating of 10 or more, or a rise of 5 or more, turns the vignette up
  one level and the Settings sheet says why. These thresholds are this app's design choices, not clinical cut-offs.
- **Limitation:** the FMS ratings and the overlay are in the 2D page. In the headset they are entered before entering
  and after leaving VR; the overlay is not visible inside immersive VR (the numbers are still recorded).

## Phase 4: seeded cases and adaptive difficulty (built later the same day)

- `src/training/cases.ts` (`cases-1.0`): a seed (mulberry32) fixes the condition, the patient's resting sinus rate
  (per-condition ranges), age and sex in the story, whether a surprise drill may happen, and the time limit. The
  physiology of each condition is unchanged. Level 1 = Learn, no limit, no surprise; level 2 = Practice, about 8 min;
  level 3 = Exam, about 5 min; every limit is clamped to 180-600 s. When time runs out the case ends as not solved.
- Adaptive picker: mean of the last three results (assessment overall, or case score / 20) ≥ 4.3 with no
  complications → up one level; < 3 or two unsolved in a row → down one; else same. Condition: one never tried, else
  the lowest best score; ties broken by the seed. The reason is shown before the case starts. These rules are design
  choices, not validated.
- The seed, level and time-out are saved with the attempt, in the CSV, and in the replay log (`seed`).
- Tests: `tests/cases.test.ts` (determinism, bounds over 1,500 cases, story, adaptive rules); `tests/audit.py` opens the
  same seed twice in the browser and gets the same case.

## Replay logger: no allocation per frame

- Frames are written into one growing Float64Array while the case runs; the JSON log is built once at the end. Same
  log format (version 1); all replay tests unchanged and passing.

## Phase 5: Quest performance

- **Measured** (`tests/perf_stats.py`, see `docs/PERF.md`): draw calls and triangles per view unchanged by Phases 1-3
  (within 2 calls). Triangles at Light are over the budget in every view (Verified); not changed (see PERF.md).
- **Changed:** X-ray/ICE read-back from synchronous `readRenderTargetPixels` to `readRenderTargetPixelsAsync`
  (Verified present in three 0.187). Main-thread time per image on the software GPU: 48.1 ms before, 4.33 ms after
  (Verified, relative only). Gain on the Quest: UNKNOWN.
- **Known per-frame allocation:** the replay logger's frame entry (see PERF.md).

## Decisions

- Each phase is committed and pushed to `main` only after `npm test` and `npm run build` pass, so the live site (GitHub
  Pages, deployed by CI on push) always matches a tested commit.

## Tests performed

All runs on 2026-12-24 in this workspace: Node 22, Chrome with SwiftShader (software GPU), Meta IWER emulator.

| Phase | Command | Result |
| --- | --- | --- |
| 0 | `npm test` / `npm run build` | 72/72 passed / built |
| 0 | `tests/landing.py` | ALL PASS |
| 1 | `npm test` | 102/102 passed |
| 1 | `tests/attempt_migration.py` | ALL PASS (old record loads as v1, DB stays version 2) |
| 1 | `tests/e2e_procedures.py /tmp stent vsdPatch drill:stent` | ALL PASS; assessment shown with its label each time |
| 2 | `npm test` | 128/128 passed |
| 2 | `tests/e2e_procedures.py /tmp stent avr drill:tavr` | ALL PASS; each saved log of the mouse-driven session replayed **identical** (81 and 23 logged actions for AVR and the TAVR drill), reference comparison shown with its label |
| 3 | `npm test` | 137/137 passed |
| 3 | `tests/vr_emulator.py /tmp` (30°, standing) | first run: 9/10, teleport did not move the origin within 5 frames; rerun: 10/10. Recorded as a timing-sensitive test (the same teleport passed in the seated run) |
| 3 | `SNAP=45 SEATED=0.4 tests/vr_emulator.py /tmp` | first run: panel presses failed because the test aimed the controller as if the origin were at floor level; test fixed to aim relative to the XR origin; rerun: 10/10 (origin y 0.40 m, snap 45°) |
| 3 | `tests/comfort.py` | run 1: the test's fake debrief used a non-existent condition id (fixed); run 2: vignette fade-out too slow at the software renderer's ~3 fps because the easing step was capped at 0.1 s per frame (cap raised to 0.5 s; test waits up to 10 s); run 3: ALL PASS (7/7) |
| 5 | `npm test` / `npm run build` | 137/137 passed / built |
| 5 | `tests/perf_stats.py` | numbers in docs/PERF.md (sync 48.1 ms vs async 4.33 ms main-thread per X-ray image) |
| 5 | `tests/e2e_procedures.py /tmp stent clip` | ALL PASS with the asynchronous X-ray read-back; both logs replayed identical |
| 5 | `tests/offline.py` | OFFLINE PASS (69 cached entries; body and heart load with no network) |
| 6 | `npm test` / `npm run build` | 137/137 passed / built |
| 6 | `tests/landing.py` | ALL PASS |
| 6 | `tests/guide_sheets.py` | ALL PASS |
| 6 | `tests/vr_procedures.py /tmp controller stent` | ALL PASS (emulated controllers) |
| 6 | `tests/vr_procedures.py /tmp hand stent` | ALL PASS (emulated hands) |

The P3 browser tests ran on a build that also contained the Phase 5 read-back change (built together).

## Phase 6: Quest test plan and scope

- `docs/QUEST_TEST_PLAN.md`: setup, measurements per view, comfort checks, function checks and a results table
  (View | Quality | Measured FPS | Comfort score | Device), every value UNKNOWN until measured on a headset.
- README: the scope statement "CARDIOVERSE is a procedural-training and assessment platform, not a full surgical
  simulator.", the assessment, replay and comfort features, new tests, architecture folders, links to PERF and the plan.

## Audit and upgrade (2026-12-24, afternoon)

- **Fixed:** procedure count no longer counts up from 0 (always 14 on first paint and after filters); "1 instruments" →
  singular/plural; repeated slashes in the address are collapsed before any asset loads (inline script in
  `index.html`) and the Quest copy address always has one trailing slash (`src/ui/canonical.ts`); US spelling in all
  user-facing strings (center, labeled, practice, recognize, color, liter, meter; identifiers unchanged); navbar actions
  aligned in one group; the instrument marquee reads once to screen readers (second copy `aria-hidden`).
- **Changed procedure text changes the step-list fingerprint:** replay logs saved before the spelling change are refused
  with "version-mismatch" (by design, Phase 2).
- **Contrast:** primary ink #111111; muted text #8b9099 → #6b7079 (about 4.9:1 on white) and theme ink-2 → #5f636b.
  Crimson only for the VF rhythm preview and emergency drill badges. No dark mode was added.
- **Landing:** bento grid (experience, quiz, progress) with 1 px hairline borders, a glass-like gradient (no backdrop blur,
  to keep scrolling smooth over the live canvas) and restrained hover; soft glow behind the heart; live badge pulses on
  each real QRS from the engine and previews Sinus / AFib / VFib / complete heart block on the live heart (reset to
  normal when entering the simulator); library search, "Complication drills only" switch, cards as deep links
  (`#practice/<id>`, `#drill/<id>`, on load and on hash change); progress card from a versioned localStorage summary
  (rebuilt once from IndexedDB if missing); still, muted heart picture while loading and when the device draws under
  12 fps (canvas stops drawing on the landing page; "Show the live heart" button); disclaimer under both launch areas.
- **Attending Coach** (`src/coach/`): shortcut H (was: hint; the hint is now inside the coach and still costs points in
  Practice), Hint / Explain / Debrief. Answers are built only from a JSON state payload (procedure, step, selected
  instrument, vitals, active complication, mode, assessment) and the simulator's own step and instrument data;
  deterministic and offline. **No AI model is connected.** An optional endpoint (Settings) receives the same payload;
  a reply naming any procedure or instrument outside the payload is discarded for the local answer. Not in VR.
- **Storage:** `src/app/storage.ts` lists every key with schema version 2 and migrates on start (invalid values dropped).
  CSV header now has `timestamp` and `procedureId`.
- **Reduced motion:** CSS already disabled animations; framer-motion now follows the OS setting app-wide
  (`MotionConfig reducedMotion="user"`); the beat pulse is off with reduced motion.
- **Tests:** `npm test` 150/150 (13 new coach/storage/URL tests); `tests/audit.py` ALL PASS (0 failed requests, 0 console
  errors across landing, body, heart and a deep-linked procedure; copy, plural, marquee, spelling, coach checks).
- **Not done:** Meta Quest hardware notes stay "not yet verified on a real Quest 3" (no headset here).

## Training case view fixes (2026-12-24)

- Sidebar tiles no longer cut labels ("Blood flow", "Right ventricle"): labels wrap, tighter padding, key chip pinned right.
- **HR 43 vs "72 BPM SET": intentional, not a sync bug (Verified in `src/engine/hemo.ts` and `engine.ts`).** In the
  complete heart block case the ventricles beat at an escape rate of 38 + 6 x (sympathetic drive), clamped 30-48/min,
  while the atria keep the sinus rate the control sets (`atrialRate = s.hr`). The monitor's HR is the measured
  ventricular rate. The control is now labeled "sinus rate" with a tooltip that explains the difference.
- Heart framing: the heart's home position moved down 12 cm (centre 1.16 m) so its apex sits just above the pedestal
  rim; the heart-view camera looks slightly down at it. Procedure geometry is in heart coordinates, so it follows.
- Labels: in screen space, a label that would overlap a higher-priority one (chambers, great vessels, valves, apex,
  septum, in that order) is hidden with its leader line, every frame, without allocations.
- Double slash: `public/404.html` sends `…/VR_BASED_HEART_SURGERY//` (or any unknown path) to the single-slash address,
  in case GitHub Pages answers 404 before the page's own slash fix can run.

## Inside the heart (2026-12-24)

- Blood cells: inside a chamber the dot size is capped at 14 px (was 90 px), so cells passing the eye no longer show as
  big discs.
- Labels inside a chamber: only that chamber's parts (e.g. LV: mitral and aortic valves, septum, apex), placed on the
  part, sized for about 22 px at any distance, without leader lines (they crossed the walls). Overlaps are hidden.
- Entering or leaving a chamber: after the fade, the view settles from a wider angle over 0.9 s (desktop; off in VR and
  with reduced motion).

## Realistic blood inside the heart (2026-12-24)

- Red blood cells are drawn as biconcave discs (pale thin centre, thick rim, wet highlight) that turn and tilt as they
  flow (per-cell seed; no per-frame allocation). Inside a chamber they take real colors: oxygen-rich bright red,
  oxygen-poor dark red (blood is never blue). Outside, the Blood flow view keeps the red/blue teaching colors; the
  right atrium's text says so. About 43% more cells (930 → 1,330 per heart). Cells are drawn far larger than their real
  size (about 7.5 µm) so they can be seen.
- Inside a chamber, exponential fog in the dark red of blood gives the blood-filled depth (density scales with the
  heart's size). Toggling fog recompiles materials once, during the entry fade.
- Fixed: cell edges wrote alpha < 1 into an opaque material; the see-through canvas showed white speckles on rims.

## More realistic heart surface (2026-12-24)

- Muscle: deeper red-brown, mottled, with fine capillary speckle (was a saturated tomato red).
- Epicardial fat: lobulated, warmer yellow, irregular margins where muscle shows through thin fat, bumpy surface
  (was flat pale stripes with hard edges).
- Aorta and pulmonary trunk: pale pinkish-cream adventitia with fat patches, matte (less clearcoat, rougher, no grainy
  sparkle; was grey and plastic-looking). Shader-only change: no new textures or assets, no extra draw calls.

## Known limitations

- Nothing has been run on a physical Meta Quest; all VR results are from Meta's IWER emulator (Quest 3 profile).
  Quest frame rates, comfort and the size of the read-back gain are UNKNOWN.
- Assessment thresholds are design choices, not derived from expert data; no expert ratings, patient data or clinical
  validation exist. Force is a simulated proxy (0..1), not newtons.
- The scripted reference follows the rules exactly; it is not an expert's performance.
- Efficiency of motion is not scored for procedures without catheter or needle travel.
- FMS ratings and the performance overlay are in the 2D page, not inside immersive VR.
- Triangles at Light are over the Quest budget in every view (docs/PERF.md).
- `tests/vr_emulator.py` teleport check is timing-sensitive (failed once in three runs, passed on rerun).

## Unfinished work

- 3D "ghost" replay of the reference device: not implemented (numeric comparison only).
- Heart LOD at Light in the heart view: needs a visual check on the headset.
- Headset measurements: `docs/QUEST_TEST_PLAN.md`.
- Full browser suites were run on subsets in this round (see the table); the 14-procedure e2e and VR-procedure suites
  were not re-run end to end after Phases 1-5.
