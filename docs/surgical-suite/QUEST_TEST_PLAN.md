# Surgical Suite: Meta Quest 3 / 3S manual test plan

Nothing in this file has been measured yet. Every Quest result is **⏳ NOT TESTED** until you run these steps on a
headset and record the numbers.

## Setup

1. WebXR needs a secure origin: use the deployed HTTPS site, or a local HTTPS server on your LAN (below).
2. On the Quest, open the **Meta Quest Browser**. Go to the address and add `#suite` at the end, or open the
   simulator and choose **⋯ → Surgical Suite**.
3. The Suite has no in-app performance HUD yet (planned for Phase 2). Read the frame rate with Meta's own
   **OVR Metrics Tool** overlay on the headset.

### Local HTTPS on the LAN (development)

- Run `npm run build`.
- Generate a certificate for your laptop's LAN IP with mkcert. Keep it outside the repository and **never
  commit it**.
- Point `preview.https` in a local, uncommitted Vite config at that certificate and key.
- Run `npx vite preview --host`.
- Then open `https://<laptop-LAN-IP>:4173/#suite` on the headset.

## Steps and what to record

| # | Step | Record |
|---|---|---|
| 1 | Open `#suite` and wait for the theatre | Time to first frame (s); any error text |
| 2 | Press **Enter VR** | Session starts? (Y/N). Controller models shown with textures? (Y/N) |
| 3 | Stand still for 30 s looking at the tray and monitor | Frame rate from OVR Metrics Tool (Hz): min / typical |
| 4 | Point the controller ray at **Enter the theatre** on the panel and pull the trigger | Audio heard (Y/N), voice quality (1–5), subtitles readable (Y/N) |
| 5 | **Continue**, then **Start the examination** | Panel buttons respond on the first pull? (Y/N) |
| 6 | Reach to the heart and press grip | Heart follows the hand? (Y/N). Lag noticeable? (Y/N) |
| 7 | Grip with both hands and pull apart | Heart scales smoothly? Limits 0.5–3× respected? |
| 8 | Release over the tray, then release below table height | Returns to the tray both times? (Y/N) |
| 9 | Point the ray at the heart and pull the trigger | Structure name appears? Correct region? |
| 10 | Look at the monitor for 1 s | Anaesthetist speaks the live values (HR, BP, SpO₂)? Values match the monitor? |
| 11 | Snap turn with the left stick | 30° turns, no smooth rotation, comfortable? (1–5) |
| 12 | Hand tracking: put the controllers down, pinch-grab the heart | Works? (Y/N) |
| 13 | **Finish the examination**, take off the headset, open the report on the laptop (or on the Quest) | Report shows the grabs, rotation, monitor checks and ECG strips? |
| 14 | 10 minutes in the suite | Comfort (1–5), headset temperature, any frame drops |

## Budgets to compare against

These are starting points from the brief §17.1:

- Frame rate: at least 72 Hz, target 90 Hz.
- Draw calls: at most about 100–150.
- Geometry: about 750k visible triangles or fewer.

Theatre shell plus exam heart: on the Quest the heart uses the 36,104-triangle low-detail mesh. The draw calls
and triangles of the Suite view have not been measured yet. Run `tests/perf_stats.py`-style stats in Phase 2.
