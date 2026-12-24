# CARDIOVERSE: Meta Quest test plan

Everything in this repository was tested in a desktop browser with a software GPU (SwiftShader) and with Meta's WebXR
emulator (IWER, Quest 3 profile). **None of it has been measured on a physical Quest yet.** This plan is how to do that,
and the table at the end is where the results go. Until it is filled in, every headset number is **UNKNOWN**.

## Setup

1. Quest 3 or 3S, latest system software, Quest Browser. Note the exact device, OS version and browser version.
2. Open https://shriharihpattar-creator.github.io/VR_BASED_HEART_SURGERY/ once with Wi-Fi on (the app caches itself).
3. Settings (gear icon): set **Picture quality** for the run (High or Light), and under **Comfort (VR)** turn on
   **Performance overlay**. Leave the vignette On and snap turn 30° unless a test says otherwise.
4. Frame rate: the overlay is not visible inside immersive VR. Use the Quest's own **OVR Metrics Tool** (or Meta Quest
   Developer Hub performance HUD) to read the frame rate in the headset. After each run, the app also records the
   browser's frame times with the attempt (Progress, then *Export with step metrics (JSON)*: `comfort.frames`).

## Measurements per view

For each view, stand still for 30 s, then look around slowly for 30 s. Record the lowest steady frame rate shown by the
Metrics Tool and whether you saw judder.

| Step | How to get there |
| --- | --- |
| Body view | Enter VR from the simulator; the body is in front of you. |
| Heart view | Wrist menu or panel: *Open the heart*. |
| Inside the left ventricle | Panel: chamber *Left ventricle*. |
| Procedure | Training, New case, Practice; or the side panel's *Mitral clip*. Keep the X-ray image visible. |
| Surprise drill | Side panel, *Complication drills*, any drill. |

## Comfort

1. Before the session, give the Fast Motion Sickness rating (0-20) in the New case sheet; after the case, in the debrief.
2. Repeat one procedure with the vignette **Off** and **On**; note any difference in comfort.
3. Seated: Settings, Comfort, *Seated*, raise the view so the heart is at chest height. Check teleport keeps the height.
4. Snap turn at 15°, 30°, 45° and 60°: note which is most comfortable.

## Function checks (headset only)

1. Grab and turn the heart with one hand, resize with two; teleport; snap turn; the wrist menu.
2. Panel buttons with the trigger and with a pinch; vibration on presses and while holding the beating heart.
3. A full case with controllers (left stick moves the catheter) and with hands (pinch).
4. The X-ray image on the VR panel updates smoothly (it is now read back asynchronously, see docs/PERF.md).
5. After one visit: Wi-Fi off, reload; the app still opens.

## Results

Fill in one row per view and quality setting. Leave UNKNOWN where not measured. Measured FPS means the headset's
own tool (not the app's browser timing). Comfort score is the after-session FMS (0-20).

| View | Quality | Measured FPS | Comfort score | Device |
| --- | --- | --- | --- | --- |
| Body | High | UNKNOWN | UNKNOWN | UNKNOWN |
| Body | Light | UNKNOWN | UNKNOWN | UNKNOWN |
| Heart | High | UNKNOWN | UNKNOWN | UNKNOWN |
| Heart | Light | UNKNOWN | UNKNOWN | UNKNOWN |
| Inside the left ventricle | High | UNKNOWN | UNKNOWN | UNKNOWN |
| Inside the left ventricle | Light | UNKNOWN | UNKNOWN | UNKNOWN |
| Procedure (mitral clip, X-ray on) | High | UNKNOWN | UNKNOWN | UNKNOWN |
| Procedure (mitral clip, X-ray on) | Light | UNKNOWN | UNKNOWN | UNKNOWN |
| Surprise drill (stent, VF) | Light | UNKNOWN | UNKNOWN | UNKNOWN |

## What the automated tests already cover (emulator and desktop, not headset)

- `tests/vr_emulator.py`: enter VR, grab, resize, panel press, teleport, snap turn (at the configured angle), the
  comfort vignette during the body-to-heart move, seated height (`SNAP=45 SEATED=0.4`).
- `tests/vr_procedures.py`: all 14 treatments with emulated controllers; with emulated hands.
- `tests/comfort.py`: comfort settings persist, performance overlay, on-screen vignette, motion-sickness ratings.
- `tests/offline.py`: offline reload.
- `tests/perf_stats.py`: draw calls and triangles per view (renderer statistics, valid on any GPU) and X-ray
  read-back main-thread time (software GPU, relative only).
