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

## Decisions

- Each phase is committed and pushed to `main` only after `npm test` and `npm run build` pass, so the live site (GitHub
  Pages, deployed by CI on push) always matches a tested commit.

## Tests performed

(Filled in per phase with the commands actually run and their results.)

## Known limitations

- Nothing has been run on a physical Meta Quest; all VR results are from Meta's IWER emulator (Quest 3 profile).

## Unfinished work

(Updated per phase.)
