# CARDIOVERSE Surgical Suite — Realism upgrade: audit and plan (Phase 1)

Date: 26 Dec 2026 · Branch: `feature/realistic-or-audit` (from `main` = `4431c46`, the "heart lab" build that is live).
Scope: the Surgical Suite route (`#suite`) and the parts of the main simulator it can reuse.
Nothing is pushed, merged or deployed by this work. The live site stays on `4431c46` until you approve.

Your prompt mentions an attached screenshot of the current Suite. Only the text file arrived, so this audit is based on
the code and on the current build (screenshots `CARDIOVERSE_Heart_lab*.png`).

Status labels: ✅ verified · 🟡 partial · 🧪 emulator/test only · 🥽 needs a headset · 📦 needs an asset · 🩺 needs medical review · ⏳ not started

---

## 1. What is already implemented, and which files draw the current scene

### Suite files (`src/surgical-suite/`)
| What you see / what runs | File | Notes |
|---|---|---|
| Route, canvas, overlay panel, stage panel in VR, test hooks | `SuiteApp.tsx` | Lazy route `#suite`; the main simulator canvas is unmounted while the Suite is open |
| Room shell, walls, floor, ceiling, lights canopy, Mayo stand, surgical lights, anaesthesia machine and boom, back table, ESU, IV pole, defibrillator, cabinets, monitor housings, scrub room, heart-lung machine or hybrid C-arm | `environment/theatre.js` (+ `theatre.d.ts`) | Built from boxes, cylinders and tubes in code; ≈90k vertices; walk colliders |
| The stand where the operating table used to be | `environment/theatre.js` → `table()` | Replaced by a round "hologram projector" stand on request |
| Baked lighting (AO + area lights with shadows) | `tools/bake_suite.mjs` → `public/models/suite/bake-*.bin` | Per-vertex; re-run after any geometry change |
| Materials (procedural vinyl, HPL, ceiling tiles, brushed steel, fabric weave, LED field) | `environment/materials.ts` | Canvas-generated textures, no photographic PBR maps |
| Lights, reflections (PMREM), clock, signs, sliding door | `environment/Theatre.tsx` | One shadow-casting spot (off on Quest) |
| Heart tank, glass, fluid, bubbles, tubes, two robotic arms, ECG strips, green "open tank" button | `anatomy/HeartHologram.tsx` | Named after its first version (a hologram); now the tank |
| The one heart (floating, 2.5× life size): examination (grab, turn, name parts) and the heart-operation cut-away | `anatomy/ExamHeart.tsx` | Z-Anatomy heart mesh shared with the main simulator; beats from the physiology worker |
| Six instruments, practice pad, heart-operation steps, desktop drag, XR grab, haptic pulses | `procedures/Instruments.tsx` | Proximity triggers ("tip near a mark → stitch appears") |
| Lab benches, glassware, shelves, wall display, data screen | `environment/LabProps.tsx` | Added for the "heart lab" look |
| Surgeon, scrub nurse, anaesthetist | `characters/Team.tsx` + `public/models/suite/people/*.glb` | MakeHuman CC0, `game_engine` rig; idle breathing, sway, look-at, speaking gesture |
| Walking, door glide, VR teleport, snap turn | `environment/Navigation.tsx`, `environment/nav.ts` | Uses the app's comfort settings |
| Patient monitor (ECG, ABP, pleth, CO₂ and numerics) | `monitoring/Monitor3D.tsx`, `monitoring/monitorRenderer.ts` | Draws the worker's samples; labelled simulated |
| Physiology: 250 Hz waveforms, 1 Hz numerics, recording | `physiology/{model,physio.worker,client,recorder,protocol,prng}.ts` | Reuses the seeded engine in `src/engine` (conditions such as AF or VF exist there) |
| Experience flow | `app/stageMachine.ts`, `app/store.ts`, `types.ts` | The stages already exist: `PREP_CAP_MASK`, `SCRUB`, `GOWN_GLOVE`, `READINESS_AND_SIGN_IN`, `TIME_OUT`, `PROCEDURE`, `SIGN_OUT`, `REPLAY`; none of them has an implementation yet |
| Team speech and subtitles | `dialogue/lines.ts`, `dialogue/scheduler.ts`, `audio/voice.ts` | Real browser text-to-speech (Web Speech API, English voices); subtitles always on; tier-1 audio files not generated |
| Report, export, saving | `reporting/report.ts`, `reporting/ReportView.tsx`, `persistence/{suiteDb,validate}.ts`, `security/csv.ts` | Trends, ECG strips, timeline, feedback, JSON/CSV/print; IndexedDB with validators |
| Procedure rows (setting, team, allowed interactions) | `procedures/realismMatrix.ts` | All rows 🩺 unreviewed, no sources |

### Main-simulator systems the Suite can reuse
| System | Files | Why it matters |
|---|---|---|
| **Full anatomical body** (Z-Anatomy / BodyParts3D, CC BY-SA 4.0 / CC BY 4.0) | `src/body/*`, `public/models/body/*` | Skin, skeleton (sternum, **12 ribs**, costal cartilages, clavicles), organs (**5 lung lobes**, trachea, diaphragm), muscles (pectoralis, intercostals), vessels; the heart's place in the body is recorded (`body.json → heart`). Light versions exist (`*.lo.bin`) |
| Beating heart with coronary vessels | `src/heart/HeartSim.ts` | Deforming heart shader, coronary layer, contrast layer |
| **Procedure definitions** (14 procedures) | `src/procedures/defs.ts`, `runtime.ts`, `session.ts`, `ProcScene.ts`, `surprises.ts` | `mvRepair` (mitral valve repair) already has steps with anatomical targets (`mvLeaflet`, `mvEdge1/2`, `ring1–4`) and the open-heart start/end (sternum, bypass, clamp, de-air). `surprises.ts` drives complications. All 🩺 unreviewed |
| Assessment and replay | `src/assessment/*`, `src/replay/*` | Scoring rules and a deterministic replay driver |
| XR | `src/vr/xrStore.ts`, `VRRig.tsx`, `haptics.ts`, `comfort.ts` | Hand tracking already enabled; grab/ray/teleport pointers; haptic pulses |

---

## 2. Why it looks unrealistic
1. **No patient.** The centre of the room is a stand with a floating heart in a glass tank: it reads as science fiction, not surgery. Robotic arms and lab benches add to that.
2. **Equipment is built from primitives** (boxes and cylinders) with flat or procedural colours: no photographic PBR textures, no fine detail, few cables.
3. **Lighting is per-vertex** (coarse baked AO) with one shadow light: contact shadows and small-scale shading are missing.
4. **Characters are MakeHuman-grade:** realistic proportions, but simple scrubs (no proper gowns or gloves), no skin normal maps, no blinks, no walking or task animations; they mostly stand and breathe.
5. **Instruments are simple shapes** (cylinders and boxes) rather than modelled instrument profiles.
6. **Heart scale is 2.5× life size** and it floats; it is not in a chest.
7. **The overlay panel is large** and covers part of the view.
8. **In VR you see default controller models**, no gloved hands and no gown.

## 3. 3D models that need replacing or adding
| Item | Plan | Source / licence | Label |
|---|---|---|---|
| Operating table | Model again in detail (table top sections, rails, column, base, pads), in code or Blender | Own work | ⏳ |
| **Patient** | Reuse the Z-Anatomy body already in the repo, rotated supine onto the table; skin layer under drapes, chest field exposed; anatomy layers revealed in exploration mode | Z-Anatomy CC BY-SA 4.0 (already credited) | ⏳ |
| Pericardium | Not in the body data: model an educational pericardial sac around the heart | Own work, labelled approximate | ⏳ 🩺 |
| Heart | Same Z-Anatomy heart at **life size**, placed at the body's recorded heart position | Already in repo | ⏳ |
| Tank, robotic arms, lab benches | Remove from the theatre (kept in git history) | — | ⏳ |
| Team | Upgrade the MakeHuman characters: surgical gowns, gloves, better skin (normal maps), blinks, task animations; or licensed commercial characters if you buy them | MakeHuman CC0, or a purchase (your decision) | 📦 |
| Instruments | Model real profiles (scalpel, Debakey forceps, needle holder, Metzenbaum scissors, sternal retractor, annuloplasty ring) | Own work (Blender through your Blender connection) | ⏳ |
| Anaesthesia workstation, suction unit, cabinets, cables | Rebuild with more detail and PBR materials; CC0 models where they exist | Own work / CC0 only | 📦 |
| First-person gloved hands and gown | Glove material on the pmndrs hand/controller models; a gown torso that follows the headset | Own work | ⏳ |

High-quality free medical-equipment models are rare. I will only use assets whose licence I can check (CC0, or CC-BY with attribution). Nothing paid, and no sign-ups, without your approval.

## 4. Interactions that are fake or incomplete
- **Heart operation and practice pad:** a step completes when the instrument tip comes near a mark. There is no needle path, no knot and no tissue behaviour.
- **Desktop instrument drag** keeps the tip on a fixed plane.
- **XR "trigger ray" holding** lets you hold an instrument at a distance (like telekinesis).
- **Tank button:** a click step.
- **Preparation** (cap, mask, scrub, gown, gloves, readiness, Time Out): the stages exist in the state machine, but nothing is built.
- **Hands:** no virtual hands, no hand-to-object collision; grabbing uses the pointer library's grab sphere.
- **Complications:** none in the Suite (the engine and `surprises.ts` support them).
- **Replay:** a `REPLAY` stage exists; there is no replay viewer in the Suite.
- **Assessment:** counts only (steps done, wrong picks); no scoring rubric.
- **Voice:** real text-to-speech, but voice quality depends on the browser and device; no pre-generated voice files.
- **Haptics:** controller vibration only (no force feedback, and it will stay that way).

## 5. Systems to reuse as they are
Physiology worker, recorder and monitor · dialogue scheduler, voice and subtitles · stage machine and store · report, persistence, validators and CSV · instrument grab code · Team rig code (look-at, speaking) · navigation, teleport and comfort · body-layer loader · HeartSim · procedure definitions (`mvRepair`) · assessment scoring and the replay driver.

## 6. Systems to improve
Theatre geometry and materials (PBR maps, more detail) · lighting (light maps or higher-density bake, contact shadows) · characters (clothing, animation, blinks, gestures) · instrument models · interaction model (hands, collision, two-handed tasks, real suturing motion) · overlay and VR panels (compact, movable, hideable) · report (completed/missed/correct/incorrect tasks, complications, scoring, mistake review) · voice (pre-generated English voice files, audio controls).

---

## 7. Implementation order (your phases, with what each one delivers)
| Phase | Delivers | Size | Main risks |
|---|---|---|---|
| 1 ✅ | This audit and the asset inventory | Done | — |
| 2 ✅ | Operating table and supine patient (Z-Anatomy body, skin, drapes), life-size heart in the chest, lights, monitors and trolley around the table; tank, arms and lab benches removed | M | Body draw cost on Quest; the lying pose is a rigid rotation (no rig) |
| 3 🟡 | Room and equipment upgrade: detailed table, anaesthesia workstation, suction, cabinets, cables, PBR materials, better bake and contact shadows | L | Free licensed models are scarce; Quest budget |
| 4 🟡 | Characters: gowns, gloves, skin normal maps, blinks, task animations (nurse handing instruments, surgeon gesturing to the field) | L | Hand-made animation quality; better characters may need a purchase |
| 5 ✅ | First-person VR: gloved tracked hands (controllers and hand tracking), gown visible when looking down, hand-object collision | M | 🥽 needs headset testing |
| 6 ✅ | Preparation station: pick up cap, mask, gown and gloves and put them on; nurse guidance; checklist; appearance updates | M | — |
| 7 ✅ | Anatomy exploration: skin → muscles → ribs/sternum → lungs → pericardium → heart, at life size, in the patient; touch and hold the heart at designated points; haptic heartbeat | M | Lifting the heart out of the chest is not anatomical: it will be an explicit "examination mode" |
| 8 ✅ | Guided mitral valve repair in the patient, from `mvRepair`: explain → identify → choose instrument → pick up → move to target → perform → feedback, with real motions (stitch paths, ring seating) | L | 🩺 the sequence is unreviewed |
| 9 🟡 | Dialogue (pre-generated English voices plus browser speech as fallback), ECG and complications from the engine (`surprises.ts`) | M | Voice generation tool and voice licence |
| 10 ✅ | Report with completed/missed tasks, correct/incorrect interactions, complications, trends, mistake review, replay viewer, saved with the existing store | M | — |
| 11 🟡 | Testing and optimisation: LODs, compressed textures, draw-call and memory budget, regression suites, emulator VR runs | M | 🥽 Quest FPS unknown until you run it |

After every phase: TypeScript, unit tests, production build, console check, Suite E2E and the main-simulator regression suite. All work is committed locally on a branch, with no push, merge or deploy.

## Decisions I need from you
1. **Patient body:** reuse the Z-Anatomy body already in the project (recommended: anatomically layered, licensed, already credited), or build a MakeHuman patient (CC0) for the skin with the Z-Anatomy layers inside. (Earlier tonight you asked for no body and no bed; this prompt asks for both, so I'm following the prompt.)
2. **Characters:** upgrade the existing MakeHuman team (free, CC0), or buy licensed commercial characters (you'd make the purchase).
3. **Medical review:** the prompt asks for medically reviewed task sequences. Nobody has reviewed `mvRepair` yet. Unless you name a reviewer, it ships labelled "unreviewed".
4. **First procedure:** mitral valve repair (recommended; it matches the current heart operation and `mvRepair`).
5. **Futuristic parts** (tank, robotic arms, lab benches): remove them from the theatre (recommended), or keep them as an optional separate "heart lab" room.

## Decisions (26 Dec 2026)
Z-Anatomy patient · upgrade the MakeHuman team (CC0) · remove the tank, arms and lab benches · mitral valve repair first, labelled not medically reviewed.

All phases implemented on 26 Dec 2026; 🟡 = partly (3: drapes/lines/suction added, table and anaesthesia workstation not rebuilt, no photographic PBR maps; 4: gowns, gloves and task movements, but no skin normal maps or blinks; 9: browser speech synthesis only, no pre-generated voice files; 11: draw calls cut and disposal added, no new LODs or compressed textures) (see PROGRESS.md for what each delivered and its limits). 🥽 Headset testing is still to do.
