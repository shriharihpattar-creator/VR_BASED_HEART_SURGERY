# CARDIOVERSE Surgical Suite: plan

Educational simulation, not clinically validated. Every Suite screen and report says so.

## 1. Where it lives

The app has no router. It switches between `screen: 'start' | 'sim'` in the Zustand store. The Suite is a
**separate lazy-loaded route**:

- It opens from **⋯ → Surgical Suite** in the simulator bar, or from the address `#suite`.
- While the Suite is open, `App.tsx` renders `<SuiteApp/>` (from `React.lazy`) **instead of** the main canvas.
- The main canvas unmounts and is rebuilt on return. This is the same remount path the context-loss recovery
  already uses and tests. One WebGL context at a time matters on the Quest.
- The Suite reuses the app's single `xrStore` (same foveation, controller profiles and emulator rules), so
  `Enter VR` behaves the same everywhere.

```mermaid
flowchart LR
  subgraph Main thread
    UI[SuiteApp DOM overlay<br/>stage panels, subtitles, report] --> S[(useSuite store<br/>stage, scenario, events, snapshot)]
    R3F[Suite Canvas<br/>room, monitor, exam heart] --> S
    S --> D[Dialogue scheduler] --> V[Voice: tier 1 files / tier 2 Web Speech]
    C[Physiology client] --> S
    C --> M[Monitor sweep canvas<br/>CanvasTexture]
    C --> REC[Recorder<br/>1 Hz numerics, ECG strips Int16 delta]
    REC --> RPT[Report builder] --> DB[(IndexedDB cardioverse-suite v1)]
  end
  subgraph Worker
    W[physio.worker<br/>Engine seeded, fixed 250 Hz] -- batches every 100 ms --> C
  end
  S -- scenario events --> W
```

## 2. Reuse matrix

| Suite capability | Decision | Files | Why |
|---|---|---|---|
| ECG and vitals | **Reuse** | `src/engine/engine.ts`, `ecg.ts`, `hemo.ts`, `physiology.ts` | State-driven and measured from waveforms (BASELINE.md). Run a **new seeded instance** in a worker; nothing in it touches the DOM. |
| Seeded randomness | **Extend** | `BeatClock(rng)` | The RNG can already be injected; the Suite passes mulberry32(seed). |
| EtCO₂, temperature, MAP = CO × SVR readout | **New (thin layer)** | `surgical-suite/physiology/model.ts` | The engine has no capnography or temperature. A documented algebraic layer over CO and MAP. |
| Heart model | **Reuse** | `loadHeart()` / `unpackHeart()` in `src/heart/HeartSim.ts`, `public/models/heart_mesh.mo.bin` | Same Z-Anatomy heart and same decoder. A lighter exam material; the beat comes from the worker's cardiac phase. |
| XR session, controller models, haptics | **Reuse** | `src/vr/xrStore.ts`, `src/vr/haptics.ts`, `useVRSupport` | Single XR store; `pulse()` already feature-detects. |
| Grab and two-hand resize | **Extend (pattern)** | `src/vr/VRRig.tsx` `heartGrabHandlers` | Same pmndrs pointer model (`pointerType === 'grab'`); a Suite copy acting on the exam heart instead of `world.sim.root`. |
| Error boundaries, context loss | **Reuse** | `src/ui/Recover.tsx` (`SceneBoundary`, `ContextGuard`) | Proven, tested recovery. |
| IndexedDB | **Extend** | new DB `cardioverse-suite` v1 in `surgical-suite/persistence/` | Keeps the existing `cardioverse` DB (attempts, quizzes) untouched; separate versioning and migration test. |
| Assessment, replay of procedures | **Adapt later (P7–P9)** | `src/procedures/runtime.ts`, `src/replay/*`, `src/assessment/*` | Wrapped through adapters, not rewritten. |
| 24 instruments | **Adapt later (P6)** | `src/procedures/toolModels.ts` (procedural) | Grip, tip and scale fixed in data. |
| Design language | **Reuse** | `index.css` (`lp-metal`, `pill`, `card`), GlobalBar pill style | Suite overlays match the white, silver and graphite UI. |

## 3. State model

- **One Suite store (`useSuite`, Zustand)** with these fields: stage, scenario, seed, events, latest
  physiology snapshot (≤ 4 Hz), audio state, subtitle line and history, report.
- **The physiology worker is the single source of truth for physiology.** The store holds only the last
  snapshot. Waveforms go straight from the client into the monitor ring buffers and the recorder, and never
  pass through React state.

### Stages

A discriminated string union with a transition table and guards, in `surgical-suite/app/stageMachine.ts`:

```
ENTRY → TEAM_BRIEFING → SCENARIO_SELECT → PREP_CAP_MASK → SCRUB → GOWN_GLOVE → READINESS_AND_SIGN_IN → TIME_OUT
      → PROCEDURE ⇄ ANATOMY_EXAM → COMPLETE | ABORTED → SIGN_OUT → REPORT → REPLAY
```

- **Phase 1 builds the Anatomy Examination path:**
  `ENTRY → TEAM_BRIEFING → SCENARIO_SELECT → ANATOMY_EXAM → COMPLETE → REPORT`.
- A scenario of kind `'exam'` is the only kind allowed to go `SCENARIO_SELECT → ANATOMY_EXAM`.
- The procedure kinds are typed but have **no data yet**, so the guard blocks them and the UI does not offer
  them. There are no placeholder buttons.
- `ABORTED` is reachable from every active stage, and an abort still produces a (partial) report.
- Pause and resume act on the worker and on the stage timer.

## 4. Event model

Events are an append-only log of `{ t, type, payload }`, where `t` is seconds of simulation time and `type`
comes from a typed union:

| Group | Event types |
|---|---|
| Stage | `stage` (from, to) |
| Session | `session.pause`, `session.resume`, `session.abort` |
| Dialogue | `dialogue.line` (id, speaker, tier) |
| Audio | `audio.unlock` |
| Exam heart | `exam.grab` (hand), `exam.release`, `exam.rotate` (degrees, desktop drag), `exam.inspect` (part) |
| Monitor | `monitor.look` (gaze or hover on the monitor) |
| Physiology | `physio.marker` |

The log is the backbone for assessment, the report and replay. The report reads **only** the log plus the
recorder.

## 5. Integration points

- `App.tsx`: one lazy import and one branch (`suite ? <SuiteApp/> : …existing…`).
- `GlobalBar.tsx` ⋯ menu: one entry. Hash `#suite` opens the Suite.
- No change to the existing stores, engine or heart code. The Suite imports `Engine`, `BeatClock`,
  `loadHeart` and `xrStore`.

## 6. Dependencies

**No new runtime dependencies.**

Dev only, for the lint gate, which the repo does not have:

- `eslint`, `@eslint/js`, `typescript-eslint`, at exact pinned versions.
- Scoped to `src/surgical-suite/**` so the existing code is not reformatted or flagged.
- Why: the Phase gates require lint.
- Licences: MIT. No install scripts.

The browser Web Speech API and Web Workers are platform features and need no package.

## 7. Phases

Phases follow §20 of the brief. **Phase 1 is the vertical slice**: route, room shell, monitor driven by the
worker, exam heart with grab, rotate and release (desktop and XR), one spoken line with subtitles, store and
event log, and a minimal report from recorded data. Later phases are listed in PROGRESS.md with their status.

## 8. Test plan

### Unit (vitest)

- stage machine transitions and guards;
- worker model determinism (same seed gives identical samples);
- R-peak timing matching heart rate;
- EtCO₂ and temperature ranges;
- recorder Int16 delta round-trip and strip windows;
- report built only from recorded data;
- dialogue scheduler priority and interrupts;
- IndexedDB record validator (malformed, oversized, hostile);
- CSV formula-injection neutralization;
- secret scan of `src/` and `dist/`.

### E2E (existing Python Playwright, no new dependency)

`tests/suite_smoke.py` checks:

- desktop flow ENTRY → REPORT;
- audio unlock on the first gesture;
- subtitle visible;
- monitor receiving worker samples;
- grab and rotate of the exam heart;
- report saved to IndexedDB;
- no console errors;
- no CSP violations under the documented meta policy (in the Suite preview test).

XR grab and release run under IWER (`?emulate`).

### Regression

The existing Python suites:

- landing, audit, guide sheets, context loss, comfort, offline;
- procedures;
- the VR emulator tests.

## 9. Risk register

| # | Area | Risk | Likelihood / impact | Mitigation |
|---|---|---|---|---|
| R1 | Performance | Main canvas plus a Suite canvas would mean two WebGL contexts on the Quest | High / high | Unmount the main canvas while the Suite is open (remount path already tested). |
| R2 | Performance | Quest frame rate unknown; body view already over its triangle budget | High / high | Suite room is a light procedural shell. Exam heart uses the 36k-triangle `.lo` mesh on the Quest. Per-stage `renderer.info` stats. Quest numbers are **⏳** until measured on a headset (QUEST_TEST_PLAN.md). |
| R3 | Licensing | Z-Anatomy is CC BY-SA 4.0: derivatives must stay share-alike and attributed | Certain / medium | Exam heart reuses the already-attributed adapted files. Credits screen unchanged. No new third-party models in P1. |
| R4 | Licensing | Character and voice assets with unclear terms | Medium / high | Not added. 📦 NEEDS ASSETS with exact specs (ASSET_INVENTORY.md). Stop condition §21 if a licence is unclear. |
| R5 | Medical content | Procedure steps drifting into operative technique, doses or settings | Medium / high | Content stays at the general educational level, ships `medicalReviewStatus: 'unreviewed'` (🩺), and carries the "not clinically validated" label everywhere. |
| R6 | Voice | `speechSynthesis` missing or low quality in the Quest browser | Medium / medium | Feature-detected. Subtitles are always on. The report records which tier spoke each line. Tier 1 pipeline documented. |
| R7 | Security | GitHub Pages cannot send HTTP headers (no real CSP or frame-ancestors) | Certain / medium | Headers configured for vite dev and preview. Production equivalents documented. Meta CSP only after the inline boot script is hashed (SECURITY.md). |
| R8 | XR | IWER emulation differs from a real Quest (hand tracking, haptics, comfort) | Certain / medium | Everything XR is marked 🥽 unless measured on a headset. |
| R9 | Robustness | Worker blocked or crashed: the monitor freezes silently | Low / high | Client watchdog: a "no samples" alarm after 2 s. A readiness check fails visibly. |
