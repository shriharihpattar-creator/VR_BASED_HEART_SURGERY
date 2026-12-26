# Surgical Suite: progress log

Branch `feature/surgical-suite` (local; never pushed). Resume from the first unchecked item.

## Status

| Phase | Status |
|---|---|
| P0 Audit & plan | ✅ BASELINE, ASSET_INVENTORY (+ generated table), PLAN (reuse matrix, risks, Mermaid, state and event model, test plan), SECURITY draft |
| P1 Vertical slice | ✅ Gates green (typecheck, lint, 210 unit tests + secret scan, build, E2E smoke ALL PASS with CSP). Regression run on the Suite build: see below |
| P2 Theatre realism | ✅ Detailed procedural theatre in metres; per-vertex baked lighting; procedural PBR materials; room-cube reflections; one shadow light; desktop walking and VR teleport; scrub area and corridor; tone mapping decided. Gates green, budget met (106 draw calls, 385k triangles in the theatre view, software renderer) |
| P3 Characters & dialogue | 🟡 Partial: three rigged CC0 MakeHuman characters in scrubs, caps and fitted masks, with procedural idle, look-at and speaking motion. Not done: walk cycles, the tier-1 voice files, blinks |
| P4–P10 | ⏳ not started |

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

## Phase 2 (done) and Phase 3 (partial)

### Theatre (`environment/theatre.js`)

The theatre is pure geometry, shared with the bake. It has two variants from the realism matrix (`procedures/realismMatrix.ts`):

- **cardiac:** includes the heart-lung machine and perfusionist stool;
- **hybrid:** includes the C-arm, the imaging boom display and lead aprons.

Every room contains:

- the table with its sections, pads, rails, drape and anaesthesia screen;
- twin LED light heads on spring arms;
- the laminar canopy and troffers;
- the anaesthesia workstation (bellows, vaporisers, cylinders, circuit) and its boom;
- the primary and slave monitors (live);
- the back table, Mayo stand, kick bucket, ESU cart, IV pole with pumps and bags, defibrillator cart and glass cabinets;
- the clock and signs;
- a hermetic sliding door with a vision panel;
- a scrub room (sink with sensor goosenecks, mirror, cap and mask dispensers, hand-rub) and a corridor.

### Lighting and materials

- **Bake:** `tools/bake_suite.mjs` gives per-vertex AO plus area light from the canopy and panels, with ray-traced shadows (three-mesh-bvh, about 18 s per variant). A unit test fails if the bake is stale.
- **Materials:** `environment/materials.ts` generates seeded procedural textures: speckled vinyl, HPL, ceiling tiles, brushed steel (anisotropy), drape weave, perforated diffuser and the LED field.
- **Reflections:** a PMREM cube of the room, rendered once after load.
- **Shadows:** one shadow-casting light (the surgical light), off on Quest.

### Tone mapping

**Khronos PBR Neutral** chosen over AgX:

- side-by-side screenshots: AgX visibly desaturates the heart tissue and the drapes;
- Neutral keeps albedo colours (`?tm=agx` to compare).

### Navigation

- **Desktop:** WASD (Shift faster), double-click the floor to step there, collisions against walls, equipment and people.
- **VR:** teleport onto the floors, snap turn (angle and seated height from the comfort settings).
- **Enter the theatre:**
  - desktop: a guided walk through the door, or a cut with reduced motion;
  - VR: an instant move.

### People

Three CC0 MakeHuman characters (see ASSET_INVENTORY.md for the pipeline and hashes).

- **Arms:** relaxed, and scrubbed staff hold their hands in front.
- **Idle:** breathing and weight shift.
- **Look-at:** the head turns towards the learner (clamped, damped).
- **While speaking:** a nod and a hand gesture; the mask moves on word boundaries; a name tag shows.
- **Loading:** the people GLBs are cached on first use, not precached.

### Still open

- **Characters:**
  - walk cycles and waypoints;
  - two-bone IK pointing and hand-over;
  - blinks (no eyelid shape keys yet);
  - LODs and texture atlases (11 materials each);
  - KTX2.
- **Measurement:**
  - dev HUD overlay (stats are exposed as `window.__suite.stats()` and checked by the E2E test);
  - benchmark route writing JSON;
  - Quest measurements.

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

7. **People:** MakeHuman/MPFB (CC0, rigged), chosen by the user over AI-generated statues or Sketchfab. The
   theatre machines are modelled in code (the user's choice), so they carry no licence issue.
8. **Characters load on demand:** the 13 MB of characters are runtime-cached, not precached, so the first visit
   to the app is not heavier.

## Blockers

None.


## Surgical instruments task (2026-12-25)
- New stage `SKILLS`, reachable from the scenario choice ("Surgical instruments") or after the examination ("Next: instruments").
- On the Mayo tray: scalpel, forceps, needle holder, scissors (real size) and a synthetic practice pad. Ten guided steps: pick the scalpel, incise along the dotted line, forceps on the edge, three stitches with the needle holder, cut the ends with the scissors.
- Desktop: press and drag an instrument; its tip follows the pointer on the pad. XR: grip, hand grab or trigger ray to hold; touch the pad with the tip. Controller vibration on pick, cutting and each step (vibration only, no force feedback).
- Events `skills.pick` (with `correct`) and `skills.step`; the report adds actions done (of 6) and wrong-instrument picks, from the log only.
- Status: ✅ desktop E2E (all 6 actions, wrong pick logged, report) · 🧪 XR emulator grip of the scalpel · 🥽 not tried on a Quest headset · 🩺 educational skills practice on a synthetic pad, unreviewed.

## Heart operation (2026-12-25)
- Six instruments on the tray (scalpel, forceps, retractor, needle holder, annuloplasty ring, scissors). "Heart operation" in the instruments stage: retractor opens the heart (clipping plane, inside visible), three stitches at marks around the mitral valve, seat the ring, cut the ends. Educational practice, unreviewed 🩺.
- Feel: controller vibrates on each simulated heartbeat while holding the heart or with an instrument at it (vibration only, no force feedback).
- Fast strokes on the pad now cut every segment between frames.
- ✅ desktop E2E (pad fast stroke, all 6 heart steps, report) · 🥽 not tried on a Quest headset.

## Heart hologram and floating holder (2026-12-25)
- Holographic heart above the operating table (user's reference image): shared heart geometry, faceted see-through shader with rim glow, beats with the simulated patient; orbit rings, a halo, four circular gauges, particles; projector ring on the table. Visual only.
- Examination heart floats above a glowing holder on the tray with a slow bob; wetter surface (more clearcoat). A procedural skin texture was tried and not shipped (it looked blocky).
- ✅ desktop screenshot check, no console errors · 🥽 Quest cost not measured.
- Operating table back with a fully draped patient (chest field uncovered); hologram above the chest; live ECG strip (lead II from the physiology worker) beside it; during the heart operation the hologram opens too and shows the stitches and the ring at the mitral valve. Team members look at their own work when not speaking (surgeon: heart and field; scrub nurse: back table, tray, field; anaesthetist: monitor and patient). Bake re-run.
- Changed on request: no patient body and no operating table. A round hologram projector stands in the table's place; the hologram, live ECG and the mirrored inside-heart operation float above it. Bake re-run. Heart-operation E2E ALL PASS with the hologram; 216 unit tests.
- Changed on request: no hologram look. The real heart (same tissue material as the examination heart, ~2.7× life size) floats above the stand, beating and turning; during the heart operation it opens and shows the stitches and ring. Live ECG strip kept. Heart-operation E2E ALL PASS.
- One heart only (2.5× life size) floating above the stand for the examination and the heart operation; the tray heart removed. Heart tank (user's second reference): steel caps, glass cylinder of blue fluid, bubbles, tubes, ECG display on the base, two idle robotic arms; the glass lowers into the base during the heart operation. Heart-operation E2E rerun.
- Heart lab: opening the tank is step 1 of the heart operation (green button on the base: click, XR ray or poke; or the panel button) — the fluid drains, then the glass lowers. Lab benches (microscope, beakers, flasks, tube rack, centrifuge, incubator), wall shelves with bottles, a wall display and a data screen with the simulated patient's live values and ECG. Wording: "Heart Lab". Scene: 147 draw calls (budget 150) on the desktop build. Heart-operation E2E (7 steps incl. the 3D tank button) ALL PASS; 216 unit tests.

## Realism upgrade — Phase 2 (26 Dec 2026, local branch, not deployed)
- Operating table back; the patient is the app's Z-Anatomy body (skin layer; Light version on Quest) laid supine (`anatomy/Patient.tsx`, `PATIENT_MATRIX`), under sterile drapes (lower body, arms, shoulders), chest field uncovered; anaesthesia screen moved to the neck.
- The heart is life size at its anatomical position (body.json heart centre → world); the chest opens (a window over the sternum, inside of the chest wall shaded) for the examination and the heart operation; the lifted heart returns to the chest and turns back to its anatomical orientation.
- Removed from the theatre: tank, robotic arms, lab benches, wall data screens (git history keeps them).
- Surgical lights over the chest; surgeon across the table at the chest; scrub nurse by the instrument trolley; learner spawn beside the table.
- Instruments: tip checked on every pointer move as well as each frame; smaller grab boxes; time-based camera moves; merged pad meshes (fewer draw calls); compact instruction panel.
- Checks: 216 unit tests · lint · tsc · build · suite_smoke ALL PASS (23 checks, incl. XR emulator grab of the heart in the chest) · heart-operation E2E ALL PASS (pad + 6 heart steps). 🥽 not tried on a headset.

## Realism upgrade — Phases 3–11 (26 Dec 2026, local branch `feature/realistic-or-audit`, not deployed)
| Phase | Delivered | Status |
|---|---|---|
| 3 Room & equipment | Cloth drapes shaped from the patient's skin (generated height map `environment/drapeHeight.js` from Z-Anatomy, CC BY-SA 4.0), arm boards, suction unit and tubing, ECG/oximeter cables, IV line, open instrument set on the back table; re-baked | ✅ desktop screenshots |
| 4 Characters | Scrubbed staff in sterile gowns (long sleeves) and gloves (bone-weight shading of the MakeHuman skin), nurse reaches to the tray, surgeon leans over the field | ✅ screenshots · no blinks (the CC0 characters have no eyelid shape keys) |
| 5 First-person VR | The learner's hands (skin → sterile gloves) and gown sleeves at the real controller grip pose, finger curl from grip/trigger; tracked hands shaded the same; gown torso when looking down; touch detection with a haptic tap (vibration only) | 🧪 IWER emulator screenshot · 🥽 not on a headset |
| 6 Preparation | Prep trolley: cap, mask, alcohol hand rub, sterile gown, gloves; order enforced; nurse lines; checklist; VR look updates; skip (logged); FSM path TEAM_BRIEFING → PREP_CAP_MASK → SCRUB → GOWN_GLOVE → SCENARIO_SELECT | ✅ `tests/suite_prep.py` |
| 7 Anatomy | Chest muscles, ribs/sternum/costal cartilages, lungs/trachea/diaphragm (Z-Anatomy subsets) and an approximate pericardium inside the patient; peel level by level; click/point names structures (BVH raycast); heart grab at the last level | ✅ smoke test · 🩺 unreviewed |
| 8 Guided procedure | Mitral valve repair practice from `mvRepair` (simplified): open chest, identify the mitral valve, choose/pick instruments, lift the back flap, three stitches with an entry→exit motion, seat the ring, cut, saline test; spoken cues; errors; surgeon demonstration after two errors | ✅ `tests/suite_heart_op.py` · 🩺 NOT medically reviewed |
| 9 Dialogue, ECG, complications | Atrial fibrillation (simulated) from the engine after the ring is seated (worker `setCond`), monitor event banner, anaesthetist lines, acknowledgement by checking the monitor, resolution; audio controls (mute = subtitles only, volume) on desktop and in VR | ✅ heart-op test (AF on the monitor, acknowledged) |
| 10 Report & replay | Procedure, formative training score, completed/missed tasks, correct/incorrect interactions, demonstrations, complications, mistake review with "Replay from here", data replay (stage, vitals, rhythm, events, ECG strip) | ✅ heart-op test |
| 11 Optimise & test | Instruments merged per material (skills stage 156 → 132 draw calls; theatre 106), geometry disposal, full regression run | see FINAL_REPORT |

Not done / limits: no photoreal characters or textures (MakeHuman CC0, procedural materials); no blinking; no pre-generated voice files (browser speech synthesis, English voices; quality depends on the device); no force feedback; Quest frame rate not measured; all clinical content unreviewed.

## Opening the chest with the instruments, and polish (26 Dec 2026, local branch `feature/polish`, not deployed)
- **Layer cutting with the tray instruments** (`procedures/Instruments.tsx` → `CHEST_STEPS`), in the examination and as the first part of the heart operation: scalpel along the marked midline over the breastbone (skin opens) → scalpel along the same line again, deeper (tissue down to the breastbone; the text says a cautery pen is normally used) → retractor on the glowing mark (rib cage opens; the text says the breastbone is normally divided with a sternal saw, which this simulator does not have) → forceps lift the pericardium at the yellow mark → scissors along the line on the pericardium (heart exposed). Cut lines follow the patient's real skin height (generated `MIDLINE_SKIN` profile) and the pericardium's shape; 85 % of a line opens the layer; a stroke beside the line is a logged mistake (the surgeon demonstrates after two); spoken cues; desktop tip rides on the layer being cut (ray–surface bisection), VR tip must touch it. The anatomy level and the steps stay in sync; the examination keeps a "Skip: open the next layer without the instruments" button and "Close a layer". Report: chest tasks (skipped ones count as missed), `CHEST_ACTIONS` = 5, heart operation = 5 + 9 steps.
- **Characters:** eyes, eyebrows and eyelashes were loose meshes that did not follow the head (empty sockets when a head turned); now attached to the head bone. Eyes showed no iris (the cornea shell was opaque); the cornea is cut away so the iris shows. Blinking added (thin skin-coloured lids, every 2–6 s, sometimes twice; no shape keys needed). Nurse's gown plain (street-clothes print removed).
- **Drapes:** fall as one continuous fold from every point they rest on (cone envelope + smoothing) instead of following the body's outline; re-baked.
- Tried and not kept: copying skin weights to the one unskinned scrub top (it tore at the armpits when the arms moved).
- Checks: see the table in FINAL_REPORT (chest E2E `tests/suite_chest.py`).

## Theatre, team and surgery realism (26 Dec 2026, local branch `feature/or-team`, not deployed)
- **Team does the work:** at every "pick up" step the scrub nurse reaches to the tray, takes the instrument the step needs, names it, and holds it out handle-first (fingers closed on it) for the learner to take; she now stands at the tray. While the learner cuts, spreads or works on the heart, the surgeon's hands hold the near wound edge either side of the work. When the simulated complication is acknowledged, the anaesthetist turns to the syringe pump on the IV pole and works it until it resolves. Shared, per-frame cue object `characters/teamCue.ts`; two-bone arm IK and finger curl in `Team.tsx`.
- **Surgery looks real:** antiseptic (povidone-iodine coloured, wet-looking) painted over the chest and upper abdomen; raw wound edges around each opened layer; a sternal retractor (blades on the sternal edges, toothed rack, crank) holds the chest open after the spreading step; green stay sutures hold the opened pericardium; Yankauer suction tip on the drape. Simplified educational shapes.
- **Theatre:** anaesthesia machine breathing system (CO2 absorber, APL valve, reservoir bag, vaporiser dials, O2 flush), forced-air warming unit with its hose, swab counting rack, live field-camera display on the back wall (small render every 4th frame, every 12th on Quest), count board (checklist steps; counts left blank, not simulated), control panel by the door, wall gas outlets; kick bucket moved; re-baked. Theatre stage 128 draw calls (budget 150).
- **People:** the scrub nurse's top now has skinning (copied by vertex and bone name from the anaesthetist's identical top), so it follows her arms; glove cuffs over the gown sleeves.

### From the reference pages (Gigantic Work's WebXR appendicectomy theatre; NipsApp's VR medical training), same branch
- **WHO Surgical Safety Checklist time-out** before the first incision (examination and heart operation): five items, each said by a team member and confirmed by the learner (button, VR panel button or the word "confirmed"); items that do not apply to a simulated patient say so (antibiotics, imaging). The nurse hands over nothing until it is done; the count board shows its state; skipping is logged and reported.
- **Voice requests** (browser speech recognition where available — Chrome/Edge desktop; not the Quest browser): say an instrument's name and the scrub nurse names it and holds it out; "confirmed" during the time-out; "monitor" checks the monitor. Logged as `voice` events.
- **Diathermy pen** as a real instrument for the deeper cut (replaces the "scalpel stands in" note): buzz (Web Audio, follows voice volume/mute), smoke puffs, the generator's CUT display lights, its cable follows it, stronger controller vibration. Chest opening is now 10 steps (5 tool actions).
- **Guided / Assessment mode** (chosen at the scenario): assessment shows a timer and hides hints, the glowing tray ring and the surgeon's demonstrations; the report says which mode was used.
- **Export:** "Actions CSV" (every logged action with its time) beside the existing JSON and trends CSV.

## Heart workstation, moving around (27 Dec 2026, local branch `feature/station`, not deployed)
- **Moving:** desktop — W A S D or the arrow keys (Shift faster), ← → turn, an on-screen joystick (bottom right; push to walk, push sideways to turn), drag to look, double-click the floor to step there. VR — left thumbstick walks (walls and equipment stop you), right thumbstick snap-turns about your head, point at the floor and pull the trigger to teleport.
- **Heart workstation** (`station/HeartStation.tsx`): once the chest is open (examination, or after the heart operation), "Take the heart to the workstation" sets the heart on a sterile stand beside the table. The app's full heart model runs there (the same code the simulator used — `HeartView`, `HeartSim`, the procedure runtime, `ProcScene`, `Imager`):
  - views: X-ray (glass wall, blood colours), slice with echo views and a cut slider, cutaway, exploded, electrical, blood flow, labels;
  - go inside the right/left atria and ventricles, and the blood tour (the theatre disappears while you are inside);
  - operations: open-heart (VSD patch, aortic valve replacement, mitral valve repair), catheter procedures (coronary stent, septal occluder, TAVR, mitral clip, Watchman, pulsed field ablation, leadless pacemaker) with the live X-ray and echo, rhythm and emergency (cardioversion, internal defibrillation, pericardial drain), complication drills, patient cases (diagnose, then treat), the coach, debrief;
  - a fluoroscopy (X-ray) screen on a boom beside the table shows the live X-ray during catheter procedures;
  - VR: the app's VR panel (views, chambers, operations) and the X-ray/echo panel follow you;
  - "Put the heart back in the chest" returns it; workstation use is logged for the report.
- **Moved out of the main simulator (on request):** X-ray, slice, cutaway and exploded views, going inside, the operations, drills and patient cases (side panel, keyboard shortcuts, VR panel). The simulator keeps the body, the beating heart with electrical/flow/labels, conditions, guided scenes and the quiz, and points to the Surgical Suite. Its landing-page procedure library, the blood-tour button, "new case" and the deep links (#practice/<id>, #drill/<id>) now open the Suite straight at the workstation with that procedure.
