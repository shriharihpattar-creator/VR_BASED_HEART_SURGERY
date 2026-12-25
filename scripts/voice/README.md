# Pre-generated voice (tier 1): not active in this build

**Status: 📦 NEEDS ASSETS / ⏳ Phase 3.** The app currently speaks with the browser's speech synthesis (tier 2),
or shows subtitles only (tier 0), and the report records which tier spoke each line.

## Why tier 1 is not active

The offline text-to-speech models named in the brief cannot be downloaded in the environment where Phase 1 was
built, because only package registries and GitHub are reachable:

- **Kokoro-82M** (Apache-2.0): weights hosted on Hugging Face.
- **Piper** voices: the licence varies by voice; hosted on Hugging Face.

Before using either, verify the model licence and each voice's licence at the time of use, and record them in
`docs/surgical-suite/ASSET_INVENTORY.md`.

## Plan (Phase 3)

1. `scripts/voice/generate.ts` reads every line in `src/surgical-suite/dialogue/lines.ts`.
   - Lines with live values (`{hr}` and similar) stay on tier 2.
   - It renders each fixed line with a locally run model, giving one consistent English voice per role.
   - It encodes to Opus/OGG with an AAC fallback.
2. It writes `public/voice/manifest.json`: `{ audioId: { file, sha256, durationMs, jaw: [[tMs, open01], …] } }`.
   The jaw track comes from the amplitude envelope, or from Rhubarb Lip Sync (MIT; verify).
3. `src/surgical-suite/audio/voice.ts` plays tier 1 when the manifest has the line's `audioId`, through Web
   Audio positional sound at the speaker.
