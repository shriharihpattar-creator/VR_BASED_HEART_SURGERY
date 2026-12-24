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

## Decisions

- Each phase is committed and pushed to `main` only after `npm test` and `npm run build` pass, so the live site (GitHub
  Pages, deployed by CI on push) always matches a tested commit.

## Tests performed

(Filled in per phase with the commands actually run and their results.)

## Known limitations

- Nothing has been run on a physical Meta Quest; all VR results are from Meta's IWER emulator (Quest 3 profile).

## Unfinished work

(Updated per phase.)
