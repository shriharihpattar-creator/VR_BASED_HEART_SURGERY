# CARDIOVERSE

A real-time 3D and VR simulator for **VR-Based Surgical Complication Training – Human Heart**.
Students start with a real human body (skin, skeleton, organs, brain, muscles and every named artery and vein,
with blood flowing through them), click any part for details, then lift the beating heart out of the chest,
see inside it, and diagnose and treat complications, on a laptop (mouse and keyboard) or on a Meta Quest 3 (WebXR).

> Educational simulation. Not a clinically validated training system.

**CARDIOVERSE is a procedural-training and assessment platform, not a full surgical simulator.** It teaches the order of
steps, instrument choice, catheter handling and complication recognition on a simplified heart model. Tissue mechanics,
forces and physiology are simplified models; assessment scores are training feedback, not clinically validated.

**Live app:** https://shriharihpattar-creator.github.io/VR_BASED_HEART_SURGERY/

![Procedure: mitral clip with live X-ray and ICE ultrasound](docs/screenshots/08-procedure-mitral-clip.jpg)

## Use it

- **Landing page:** the address opens on a white-and-silver landing page. The hero is the live, beating heart lifted out of
  the body; a live preview shows anatomy labels, blood flow, the exploded view and the electrical system on it as you scroll;
  a procedure library starts any of the 14 treatments. Every button opens that part of the real simulator.
- **Laptop:** open the live app in Chrome or Edge. Drag to turn, scroll to zoom, press `?` for every shortcut.
  A 3-step guide opens on the first visit (Settings → *Show the 3-step guide* brings it back).
- **Offline:** after the first visit the whole app (about 27 MB) is cached; it opens without a network, also in the Quest
  Browser, and can be installed as an app from the browser menu.
  Add `?emulate` to the address to try VR mode with Meta's emulator when no headset is connected.
- **Meta Quest 3:** open the same address in the Quest Browser and press **Enter VR**.

| Keys | Action |
| --- | --- |
| Click · G · Esc | Details for any part · switch body/heart · close details |
| X · C · E · B · L | X-ray · Slice · Electrical system · Blood flow · Labels |
| W S · A D · Q E | Move, turn and tilt the slice |
| V | Cutaway: a window in the front wall |
| U | Exploded view: chambers and great vessels pulled apart |
| 1 · 2 · 3 · 4 · T · O | Inside right atrium · right ventricle · left atrium · left ventricle · blood tour · outside |
| Space · [ ] · + − · M | Pause · speed · heart rate · sound |
| Mouse wheel | Zoom; keep zooming onto the heart to lift it out of the body, onto a wall to go inside, back out to leave |
| N · D · H | Training case · diagnose · hint |
| K · P | Quiz (on the selected part, or choose a topic) · progress |
| ↑ ↓ (Shift) · Alt + wheel | Procedure: push or pull the catheter (fine) |
| ← → · Space · Enter · 1–4 | Procedure: turn the clip · hold an action · press an action · answer |

## Screenshots

| | |
| --- | --- |
| ![Landing page](docs/screenshots/01-start.jpg) Landing page, over the live body | ![The heart lifts out](docs/screenshots/18-landing-heart-lifts.jpg) Scrolling lifts the heart out of the chest |
| ![Landing sections](docs/screenshots/19-landing-sections.jpg) Each picture opens that view in the simulator | ![Body](docs/screenshots/03-body.jpg) Body view, click any part |
| ![Heart](docs/screenshots/04-heart.jpg) The heart with labels | ![Inside](docs/screenshots/05-inside-left-ventricle.jpg) Inside the left ventricle |
| ![Slice](docs/screenshots/06-slice.jpg) Slice | ![Case](docs/screenshots/07-case.jpg) A training case (rhythm name hidden) |
| ![Stent](docs/screenshots/09-procedure-stent.jpg) Coronary stent, inflating | ![Debrief](docs/screenshots/10-debrief.jpg) Debrief |
| ![Quiz](docs/screenshots/11-quiz.jpg) Quiz | ![Progress](docs/screenshots/12-progress.jpg) Progress |
| ![Guide](docs/screenshots/02-guide.jpg) 3-step guide | ![VR](docs/screenshots/13-vr-emulator.jpg) VR (Meta's emulator, Quest 3 profile) |
| ![Open-heart surgery](docs/screenshots/14-open-heart-surgery.jpg) Aortic valve replacement: aorta opened, stitches round the ring, heart stopped on bypass | ![Four-chamber](docs/screenshots/16-four-chamber.jpg) Slice: the four-chamber echo view |
| ![Cutaway](docs/screenshots/15-cutaway.jpg) Cutaway window in the front wall | ![Guided scene](docs/screenshots/17-guided-scene.jpg) Guided scene: the SA node, first step of the electrical system |

## What works now

- **Landing page:** hero with the live heart (lifted out of the body as the page opens, slowly circling, live heart rate),
  "More Than Observation. Experience." feature cards, a sticky live preview that switches the real heart between anatomy, blood
  flow, structure and electrical views (Open this view keeps it in the simulator), a filterable procedure library, instruments,
  how it works with headset steps and copy-the-address, and a closing call to action. The 3D view stops drawing while covered.
- **Body view (EasyAnat-style):** Z-Anatomy skin (see-through), skeleton, organs, brain and muscles as layers you switch on and off.
- **Real blood flow:** 1,950 artery and vein segments from Z-Anatomy, oriented away from or back to the heart. Red cells stream
  through translucent vessels; arteries surge with each beat and a pulse wave runs out from the heart; veins flow steadily back.
- **Click for details:** every bone, organ, vessel and heart part shows what it is, how it works and when it goes wrong.
- **Body to heart:** the real heart beats inside the chest; *Open the heart* lifts it out to the simulation pedestal.
- Beating heart built from the real Z-Anatomy heart: 4 chambers with real wall thickness, papillary muscles, coronary arteries and
  veins, great vessels, baked ambient occlusion, epicardial fat, trabeculae; valves, flow paths and conduction measured on it.
- One simulation clock drives contraction, valves, blood particles, ECG, heart sounds and the electrical wave.
- Views: X-ray, slice with solid cut faces and the standard echo views (four-chamber, long axis, short axis, valve level)
  with a cut-position slider in mm, a cutaway window in the front wall, electrical system, blood flow, labels, inside each
  chamber, blood tour. In VR the slice uses the echo views, fixed to the heart, with Cut + / Cut − buttons.
- Guided scenes with Next/Back steps: structure, valves, electrical system, coronary arteries, coronary veins, great
  vessels, whole-body circulation; each step sets the views, turns the heart to the part and shows a caption.
- A search box for heart parts, guided scenes, echo views, views, instruments, conditions and procedures.
- Exploded view (U): the four chambers and the great vessels move apart, labels follow, the valves stay in the middle.
- **8 conditions:** heart attack, hole in the heart, narrow aortic valve, leaky mitral valve, atrial fibrillation,
  ventricular fibrillation, cardiac tamponade and complete heart block, each with its own heart picture, ECG, pressures and sounds.
- **Complication training (phase 6).** A case gives a patient story; the rhythm name stays hidden. The student explores,
  diagnoses (8 options), chooses the treatment and then performs it by hand on the beating heart:

  | Condition | Treatment, performed step by step |
  | --- | --- |
  | Heart attack | Sheath in the leg artery → guidewire over the arch past the plaque → balloon stent centred on it → hold to inflate (~12 atm) → withdraw |
  | Hole in the heart | Venous sheath → ICE probe → wire through the hole → occluder: open the left disc, pull back to the septum, open the right disc |
  | Narrow aortic valve | Arterial sheath → wire across the valve → centre the TAVR valve in the annulus → hold to expand |
  | Leaky mitral valve | Venous sheath → ICE → transseptal needle to the fossa ovalis and puncture → clip above the valve → turn the arms across the leak → catch both flaps → close |
  | Atrial fibrillation | ICE finds the appendage clot → choose blood thinner first → pads → sync on → charge → shock |
  | Ventricular fibrillation | Internal paddles on the right and left ventricles → 10–20 J → unsynchronised → charge → shock |
  | Cardiac tamponade | Subxiphoid entry → needle into the fluid (not the heart) → hold to aspirate → leave the drain |
  | Complete heart block | Venous sheath → leadless pacemaker through the tricuspid valve onto the septum → twist → tug test → release |
  | Complete heart block (two-chamber) | As above, then a second capsule into the right atrial appendage → twist → tug test → release → pair the two capsules so the ventricle follows each atrial beat |

  **Two more catheter treatments for atrial fibrillation** (both check the appendage for clot first and cross the septum):

  | Treatment | Performed step by step |
  | --- | --- |
  | Pulsed field ablation | Sheath → ICE: clot in the appendage → blood thinner first → transseptal puncture → at each of the four pulmonary vein openings: five-spline catheter centred on the opening → pulse → turn 36° so the splines cover the gaps → second pulse → check the rhythm (regular again) |
  | Watchman plug | Sheath → ICE: clot → blood thinner first → transseptal puncture → size the plug (opening 21 mm, plug 10–30 % wider) → bring it to the appendage opening → deploy → tug test → check the seal on ICE → release (lowers stroke risk; the rhythm stays irregular) |

  Their complications: a pulse fired off-centre leaves a gap in the scar ring → atrial fibrillation goes on → go back and
  touch up the gap; an undersized plug leaves a gap and pulls out on the tug test → recapture it and use the right size;
  going ahead with a clot in the appendage → the clot is knocked loose → stroke warning.

  **Open-heart surgery** (with the heart stopped on the heart-lung machine), the other choice for three of the conditions:

  | Condition | Operation, performed step by step |
  | --- | --- |
  | Hole in the heart | Open the chest → start bypass → clamp the aorta and stop the heart → scissors cut the right atrium along the dotted line → retractor holds it open → patch over the hole → needle holder stitches it in (avoiding the conduction bundle) → close → de-air → release the clamp → come off bypass |
  | Narrow aortic valve | Open → bypass → clamp → cut the aorta → scissors cut out the three calcified cusps → suction clears the debris → stitches round the ring → seat the surgical valve → tie → close → de-air → release → off bypass |
  | Leaky mitral valve | Open → bypass → clamp → cut the left atrium → forceps lift the flap → stitch the flaps together in the middle → stitches round the valve → seat the mitral ring → test with saline → close → de-air → release → off bypass |

  While stopped, the monitor shows a flat ECG and the bypass pump's steady pressure. Open-surgery complications:
  cutting off the line → bleeding → clear it with suction; a stitch on the conduction bundle → heart block → pacing;
  skipping de-airing → stroke warning; the heart restarting in VF after the valve operation → shock it with the internal paddles.

  - A 24-piece instrument tray in two sections (catheter lab and surgical, like two trolleys); every step needs the right instrument and the right target zone, and a wrong one gets a
    short reason. Catheters follow centre-lines measured on the real heart and bend with every beat; a depth marker,
    a millimetre read-out and a wall-contact meter guide each placement.
  - Tool cards (the Tool cards button on the tray, right-click a tool, or search): what each instrument is, how it works,
    where it is used here, with an animated 3D close-up you can drag to turn.
  - The probe: pick it at any time (it never counts as a wrong move) and touch any part to open its card.
  - In VR, the instruments also lie as 3D models on a steel tray beside the pedestal: point and pull the trigger (or pinch)
    to pick one up, the one in hand lifts; pick it again to put it back. On the laptop, click the held tool again to put it back.
  - Live **X-ray** (fluoroscopy-style, from the front) and **ICE ultrasound** (a cut through the heart from the probe in the
    right atrium, with a colour jet for leaks) images.
  - **Tool-caused complications, and recovery:** pushing through the wall → tamponade → drain it; a TAVR valve set too high
    → blocked coronary (ST elevation) → reposition; too low → heart block → temporary pacing; an unsynchronised shock →
    VF → defibrillate; shocking with a clot in the appendage → stroke warning; over-inflating a balloon → torn artery.
  - **Learn / Practice / Exam:** Learn lights up every target and the needed instrument (hints free); Practice gives hints
    on request for 8 points each; Exam has no hints, a timer, and reveals the condition only in the debrief.
  - **Debrief:** score out of 100, the condition and the reasoning, your diagnosis and treatment, and a timed list of
    every action. Every attempt is saved in the browser (IndexedDB) and can be exported as CSV.
  - Any procedure can also be practised directly from *Practise a procedure*.
- **Accurate vital signs.** The monitor shows ECG lead II, an arterial pressure (ABP) trace and a pulse-oximeter (pleth) trace.
  Every number is *measured from the simulated waveforms*, like a real bedside monitor:
  - Each beat is timed in real seconds from the heart rate: PR 120–200 ms, QRS 80 ms, QT by Bazett (QTc 400 ms),
    ejection time 413 − 1.7 × HR ms. Fast rates shorten diastole far more than systole.
  - Stroke volume follows Frank–Starling: less filling time at fast rates, no atrial kick in atrial fibrillation,
    weaker muscle after a heart attack, limited by venous return.
  - Blood pressure comes from a 3-element Windkessel aorta filled by that stroke volume; systolic, diastolic and mean
    are read from the pressure wave every beat. A baroreflex raises rate, resistance and contractility when pressure falls.
  - The heart rate is averaged from the last four R-R intervals; SpO₂ is blank when there is no pulse.
  - Normal at 72 bpm reads about 119/78 (97), CO 5.2 L/min, SV 72 mL, EF 61 %. Heart attack: lower pressure, faster rate,
    EF about 39 %, recovering after the stent. Narrow aortic valve: peak gradient about 90 mmHg, narrow pulse pressure.
    Hole in the heart: Qp:Qs about 1.7. Atrial fibrillation: irregular, about 110 bpm. VF: no pulse; pressure falls
    to about 7 mmHg within seconds. `tests/vitals.test.ts` checks these against textbook values.
- **VR core (phase 2):** grab the heart with the grip button and turn it; grab with both hands to resize it;
  a floating control panel (left) and the live patient monitor (right) follow you; a wrist menu appears when you turn
  the left controller towards your face; teleport by pointing at the floor and pulling the trigger; 30° snap-turn on the
  right stick; 0.3-second fades on every jump; vibration on grab, on button presses and on each heartbeat while holding
  the heart. Point and pull the trigger on any part for a floating details card.
  Buttons: right **A** body ↔ heart, **B** close card; left **X** skin, **Y** blood flow.
- **Procedures in VR:** the panel turns into the procedure panel (step, live read-out, instrument tray, the step's controls);
  point and pull the trigger (or pinch) on the heart's target zones; push the left thumbstick forward or back to move the
  catheter (Push and Pull buttons for hands); the left controller vibrates on wall contact. The X-ray and ICE images float
  above the monitor.
- **Learning (phase 7):**
  - **Zoom journey both ways:** scroll onto the chest to lift the heart out, onto any wall to enter the chamber behind it,
    scroll forward and back inside it, and scroll out to leave.
  - **Quizzes:** 43 questions on anatomy, blood flow, the electrical system, the 8 conditions and the treatments, each answer
    with its reason; *Quiz me* on any part card asks about that part. Also in VR from the Training tab.
  - **Progress:** cases, average score, patients treated, quiz results, a score chart, results by condition, CSV export and
    *Clear progress*. Everything stays in the browser (IndexedDB); nothing is sent anywhere.
  - **Settings:** picture quality (Automatic, High, Light), heart sounds and VR comfort.
- **Performance:** a lighter detail level (simplified body layers and heart for the body view, thinner vessel tubes, fewer
  blood particles, lower resolution, fewer X-ray and ICE updates) is used on the Quest, with the Light setting, or
  automatically when frames run slow. Measured with three.js render statistics (`tests/perf_stats.py`):

  | View | High: draw calls / triangles | Light (Quest): draw calls / triangles | Budget, Quest |
  | --- | --- | --- | --- |
  | Body | 90 / 1,280k | 90 / 367k | under 100 / about 250k |
  | Heart | 79 / 174k | 79 / 174k | under 100 / about 150k |
  | Inside the left ventricle | 34 / 166k | 34 / 166k | under 100 / about 150k |
  | Procedure (mitral clip, X-ray on) | 98 / 324k | 98 / 216k | under 100 / about 150k |

  The X-ray and ICE images are read back from the GPU asynchronously (no frame stall); details and measurements in
  [docs/PERF.md](docs/PERF.md). Every view is above its triangle budget on Light (the body view by about 47%).
  Frame rates on the headset have not been measured yet: they need the Quest test plan.
- **Objective procedure assessment:** a read-only observer measures every hands-on attempt at 10 samples per simulated
  second: time per step, device-tip travel, time in wall contact and the integral and peak of the simulated wall force,
  pauses over 2 s, tool changes, wrong actions, complications, and surprise recognition and rescue times. Each metric is
  marked as *software-derived* (from the student's input in the virtual scene) or *simulated* (from the model); none is
  hardware-measured or clinically validated. Five OSATS-inspired 1-5 scores (procedural knowledge, instrument handling,
  flow of operation, safety and complications, efficiency of motion) use explicit, versioned thresholds
  (`src/assessment/scoring.ts`, `osats-inspired-1.0`). The debrief shows the domain chart, an error and complication
  timeline, a step table and plain-language feedback with the actual percentages, labelled **Training feedback, not
  clinically validated.** Attempts export as CSV or as JSON with every step's metrics; attempts saved before this
  feature still load.
- **Replay and scripted reference:** every input to a procedure is logged (action, target, time, step, procedure version,
  seed) and saved with the attempt; replaying the log gives the same run (checked in the browser on real mouse sessions).
  Logs from another version of a procedure's steps are refused, not misread. The debrief compares the attempt with a
  scripted reference run of the same procedure: *Scripted reference performance — not an expert clinical benchmark.*
- **VR comfort:** a vignette that narrows the view only during guided moves (body to heart, entering a chamber), seated
  mode (raises the view 0.1-0.8 m), snap turn 15/30/45/60°, a performance overlay (frame times, draw calls), and an
  optional Fast Motion Sickness rating (0-20) before and after each case, saved with the attempt; a high or rising rating
  turns the vignette up. Settings are saved in the browser (Settings, Comfort).
- **Attending Coach (shortcut H):** Hint, Explain and, after a case, Debrief inside the simulator. Answers are built only
  from the case's state (procedure, step, instrument in hand, vital signs, active complication) and the simulator's own
  step and instrument data, so they work offline and give the same answer for the same state. No AI model is connected
  by default; an optional endpoint can be set in Settings, and its reply is shown only if it stays within that state.
- **Landing page library:** search, a "Complication drills only" switch, and links that open one procedure directly:
  `…/#practice/stent`, `…/#drill/tavr`. The hero previews Sinus, AFib, VFib and complete heart block on the live heart.
- **Seeded and adaptive cases:** the New case sheet suggests the next case from your results (level 1-3 and a
  condition you have not tried or scored lowest on, with the reason shown). A case seed reproduces the same patient,
  rate, surprise and time limit on any device; seeds are saved with each attempt.
- **Surprise complications (drills):** 11 drills add an emergency that happens even when every step is right (ventricular
  fibrillation, complete heart block or tamponade, depending on the procedure). The monitor changes first; the student has
  20 s to recognise it from the monitor and 90 s to rescue the patient with the instruments, and the debrief shows both times.
  Practice and Exam cases can include one (switch in the New case sheet); the drills are also listed in the side panel and on
  the landing page. Simplified for teaching, not a clinical protocol.

## Develop

```bash
npm install
npm run dev      # local server; shows Meta's Quest emulator when no headset is present
npm test         # engine, vital-sign, procedure, assessment, replay and comfort unit tests
# with `npx vite preview --port 4173` running:
python3 tests/vr_emulator.py /tmp            # enter VR, grab, resize, panel press, teleport, snap-turn (IWER, Quest 3)
python3 tests/e2e_procedures.py /tmp         # all 14 treatments with the mouse in the browser
python3 tests/guide_sheets.py                # first visit: the welcome guide never blocks Training / New case / Debrief
python3 tests/landing.py                     # landing page: live heart, preview views, library, top bar, every button into the simulator and back
python3 tests/vr_procedures.py /tmp controller   # all 14 treatments with emulated Quest controllers
python3 tests/vr_procedures.py /tmp hand stent   # with emulated hands (pinch)
python3 tests/offline.py                     # loads once, goes offline, reloads: body and heart still load
python3 tests/attempt_migration.py           # attempts saved before the assessment feature still load and export
python3 tests/audit.py /tmp                  # no failed requests or console errors; landing copy, deep link, coach
python3 tests/comfort.py                     # comfort settings persist, performance overlay, vignette, motion-sickness ratings
SNAP=45 SEATED=0.4 python3 tests/vr_emulator.py /tmp   # the VR core with other comfort settings
python3 tests/perf_stats.py                  # draw calls, triangles and particles per view, High and Light
python3 tests/readme_shots.py docs/screenshots   # the screenshots above (PNG; the README uses JPEG copies)
npm run build    # production build in dist/
```

Every push to `main` builds, tests and deploys to GitHub Pages (`.github/workflows/deploy.yml`).
In the repository settings, **Pages → Source** must be set to **GitHub Actions**.

## Architecture

```text
src/engine/   beat clock, physiology, haemodynamics, ECG, conditions and cases, audio (no React)
src/procedures/ routes and targets measured on the heart (geometry), the 14 procedures and instruments (defs),
              the step runner with complications (runtime), 3D instruments (ProcScene), X-ray and ICE images (Imaging)
src/heart/    HeartSim (three.js scene: mesh, shaders, valves, particles, slice), HeartView, Lab
src/body/     BodyScene (layers, picking, VesselSystem with blood flow), BodyView, loaders
src/data/     curated anatomy notes (how it works, when it goes wrong), quiz questions
src/ui/       landing page, simulation screen, monitor, procedure controls, quiz, progress, settings, guide, shortcuts
src/vr/       XR store and VR entry, rig, panels, comfort (vignette, seated, snap angle), frame-time log
src/assessment/ procedure metrics observer, OSATS-inspired scoring, procedure version fingerprint
src/replay/   action log, replay, scripted reference
src/app/      zustand store (case flow, modes, scoring), attempts (IndexedDB, CSV), command bus,
              Director (body ↔ heart moves), LandingCamera (landing page camera and screen framing)
public/models heart mesh, body layers, vessel centre-lines, descriptions
tools/        za_export.py (Blender bpy export from Z-Anatomy), build_body.py, build_real_heart.py,
              make_lods.mjs (low-detail triangle lists with meshoptimizer)
```

Rebuild the models (needs `pip install bpy==5.2.6 trimesh embreex networkx scipy` and the Z-Anatomy `Startup.blend`):

```bash
python3 tools/za_export.py path/to/Startup.blend /tmp/za
python3 tools/build_body.py /tmp/za public/models
python3 tools/build_real_heart.py /tmp/za public/models
node tools/make_lods.mjs
```

## Quest checklist (to be confirmed on the headset)

The full plan, with a results table to fill in, is in [docs/QUEST_TEST_PLAN.md](docs/QUEST_TEST_PLAN.md). Performance
measurements and what was changed are in [docs/PERF.md](docs/PERF.md). Engineering notes: [NOTES.md](NOTES.md).


1. Enter VR from the Quest Browser; the scene is steady at 72 fps or more in the body view, the heart view and a procedure.
2. Grab the heart with one hand, resize it with two; teleport and snap-turn work; the wrist menu appears when you look at your left wrist.
3. Panel buttons press with the trigger and with a pinch; the controllers vibrate on presses and while holding the beating heart.
4. Zoom journey and inside views are comfortable (no judder during the fades).
5. A full case: diagnose, then complete the treatment with controllers (left stick moves the catheter) and with hands.
6. Quiz from the Training tab; the result appears in Progress on the laptop of the same browser profile only.
7. After one visit, turn Wi-Fi off and reload: the app still opens.

## Credits

- Body and heart models: [Z-Anatomy](https://github.com/LluisV/Z-Anatomy) by Gauthier Kervyn (CC BY-SA 4.0), based on
  [BodyParts3D](https://lifesciencedb.jp/bp3d/) by DBCLS (CC BY 4.0). The adapted model files in `public/models` are CC BY-SA 4.0
  (see `LICENSE-models.md`).
- Part descriptions: Wikipedia contributors (CC BY-SA 4.0), as bundled in Z-Anatomy.
- Controller and hand models in `public/xr-profiles`: WebXR Input Profiles by the Immersive Web Community Group (MIT),
  bundled so VR works offline. Meta's IWER WebXR emulator (MIT) for testing.
- Offline caching: vite-plugin-pwa and Workbox (MIT). Low-detail meshes: meshoptimizer (MIT).
- three.js (MIT), React Three Fiber, Drei and @react-three/xr (MIT), React, Tailwind CSS, Framer Motion, Lucide (ISC), Inter (SIL OFL).
- Procedure steps are simplified from public descriptions: AHA, Mayo Clinic, NICE, Siemens Healthineers, UCSF and AORN for the
  catheter treatments, Boston Scientific's WATCHMAN FLX and FARAWAVE instructions and FDA summaries for the appendage plug and
  pulsed field ablation; CTSNet and Johnson & Johnson Institute operative steps, Children's Wisconsin and Cleveland Clinic for the
  open-heart operations. Educational only, not clinically validated.
