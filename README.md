# CARDIOVERSE

A real-time 3D and VR simulator for **VR-Based Surgical Complication Training – Human Heart**.
Students start with a real human body (skin, skeleton, organs, brain, muscles and every named artery and vein,
with blood flowing through them), click any part for details, then lift the beating heart out of the chest,
see inside it, and diagnose and treat complications, on a laptop (mouse and keyboard) or on a Meta Quest 3 (WebXR).

> Educational simulation. Not a clinically validated training system.

**Live app:** https://shriharihpattar-creator.github.io/VR_BASED_HEART_SURGERY/

## Use it

- **Laptop:** open the live app in Chrome or Edge. Drag to turn, scroll to zoom, press `?` for every shortcut.
  Add `?emulate` to the address to try VR mode with Meta's emulator when no headset is connected.
- **Meta Quest 3:** open the same address in the Quest Browser and press **Enter VR**.

| Keys | Action |
| --- | --- |
| Click · G · Esc | Details for any part · switch body/heart · close details |
| X · C · E · B · L | X-ray · Slice · Electrical system · Blood flow · Labels |
| W S · A D · Q E | Move, turn and tilt the slice |
| 1 · 2 · 3 · 4 · T · O | Inside right atrium · right ventricle · left atrium · left ventricle · blood tour · outside |
| Space · [ ] · + − · M | Pause · speed · heart rate · sound |
| N · D · H | Training case · diagnose · hint |

## What works now

- **Body view (EasyAnat-style):** Z-Anatomy skin (see-through), skeleton, organs, brain and muscles as layers you switch on and off.
- **Real blood flow:** 1,950 artery and vein segments from Z-Anatomy, oriented away from or back to the heart. Red cells stream
  through translucent vessels; arteries surge with each beat and a pulse wave runs out from the heart; veins flow steadily back.
- **Click for details:** every bone, organ, vessel and heart part shows what it is, how it works and when it goes wrong.
- **Body to heart:** the real heart beats inside the chest; *Open the heart* lifts it out to the simulation pedestal.
- Beating heart built from the real Z-Anatomy heart: 4 chambers with real wall thickness, papillary muscles, coronary arteries and
  veins, great vessels, baked ambient occlusion, epicardial fat, trabeculae; valves, flow paths and conduction measured on it.
- One simulation clock drives contraction, valves, blood particles, ECG, heart sounds and the electrical wave.
- Views: X-ray, slice with solid cut faces, electrical system, blood flow, labels, inside each chamber, blood tour.
- Conditions: heart attack, hole in the heart, narrow aortic valve, atrial fibrillation, ventricular fibrillation.
- Training cases with diagnosis, treatment and a score out of 100.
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

## Develop

```bash
npm install
npm run dev      # local server; shows Meta's Quest emulator when no headset is present
npm test         # engine and vital-sign unit tests
python3 tests/vr_emulator.py   # with `npx vite preview` running: enter VR, grab, two-hand resize, panel press,
                               # teleport and snap-turn in Meta's WebXR emulator (IWER, Quest 3 profile)
npm run build    # production build in dist/
```

Every push to `main` builds, tests and deploys to GitHub Pages (`.github/workflows/deploy.yml`).
In the repository settings, **Pages → Source** must be set to **GitHub Actions**.

## Architecture

```text
src/engine/   beat clock, physiology, ECG, blood speed, conditions, audio (no React)
src/heart/    HeartSim (three.js scene: mesh, shaders, valves, particles, slice), HeartView, Lab
src/body/     BodyScene (layers, picking, VesselSystem with blood flow), BodyView, loaders
src/data/     curated anatomy notes (how it works, when it goes wrong)
src/ui/       start screen, simulation screen, monitor, sheets, shortcuts
src/vr/       XR store and VR entry
src/app/      zustand store and command bus
public/models heart mesh, body layers, vessel centre-lines, descriptions
tools/        za_export.py (Blender bpy export from Z-Anatomy), build_body.py, build_real_heart.py
```

Rebuild the models (needs `pip install bpy==5.2.6 trimesh embreex networkx scipy` and the Z-Anatomy `Startup.blend`):

```bash
python3 tools/za_export.py path/to/Startup.blend /tmp/za
python3 tools/build_body.py /tmp/za public/models
python3 tools/build_real_heart.py /tmp/za public/models
```

## Credits

- Body and heart models: [Z-Anatomy](https://github.com/LluisV/Z-Anatomy) by Gauthier Kervyn (CC BY-SA 4.0), based on
  [BodyParts3D](https://lifesciencedb.jp/bp3d/) by DBCLS (CC BY 4.0). The adapted model files in `public/models` are CC BY-SA 4.0
  (see `LICENSE-models.md`).
- Part descriptions: Wikipedia contributors (CC BY-SA 4.0), as bundled in Z-Anatomy.
- Controller and hand models in `public/xr-profiles`: WebXR Input Profiles by the Immersive Web Community Group (MIT),
  bundled so VR works offline. Meta's IWER WebXR emulator (MIT) for testing.
- three.js (MIT), React Three Fiber, Drei and @react-three/xr (MIT), React, Tailwind CSS, Framer Motion, Lucide (ISC), Inter (SIL OFL).
