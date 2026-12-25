# Surgical Suite: threat model (Phase 0 draft, updated per phase)

## Assets

1. **The learner's local training records:** Suite sessions in IndexedDB `cardioverse-suite`, plus the
   existing `cardioverse` DB.
2. **The integrity of what the app shows:** monitor values, assessment, reports. These must not be spoofable
   into "results".
3. **The app shell and its supply chain:** npm packages, model files, service-worker cache.
4. **The learner's device:** microphone (future, opt-in speech), XR sensors.

There are no secrets, no server and no accounts. The app is static on GitHub Pages.

## Trust boundaries

| Boundary | Untrusted side |
|---|---|
| Browser storage | IndexedDB and localStorage contents (may be edited or corrupted) |
| URL | Hash and query (`#suite`, `#practice/…`, `?emulate`) |
| Imported files | Future replay and report import |
| Worker messages | Same origin, but validated by shape |
| Optional network | The Attending Coach endpoint (existing, user-entered); a future TTS proxy |
| Speech | Future speech-recognition transcripts (only whitelisted intents) |

## Threats and mitigations

| Threat | Mitigation (status) |
|---|---|
| XSS through stored or imported text | React text rendering only. No `dangerouslySetInnerHTML`, `innerHTML`, `eval` or `new Function` in `src/` (scan in the secret-scan script). Validators on every IndexedDB read (P1 ✅ for Suite records). |
| CSV formula injection in exports | `sanitizeCsvCell` prefixes `= + - @ \t \r` with `'` (P1 ✅, unit-tested). |
| Oversized or malformed stored records (quota, crash) | Strict type guards, size caps (2 MB per session record, 200 events per minute cap) and quota errors caught (P1 ✅). |
| Secrets committed or bundled | `scripts/secret-scan.mjs` over `src/` and `dist/`, run with `npm test` (P1 ✅). `VITE_*` contains no keys. `.env*` git-ignored, `.env.example` empty. |
| Clickjacking, injected scripts | CSP and `frame-ancestors 'none'` on vite dev and preview (P1 ✅). Production host GitHub Pages cannot send headers: documented as a residual risk with the equivalent config for a header-capable host (below). |
| Supply chain | No new runtime dependencies. Dev-only ESLint, pinned. `npm ci` with the lockfile. Assets self-hosted, no hotlinking, SHA-256 in the inventory. |
| Service worker serves stale or poisoned content | Workbox precache with revisioned URLs, same-origin only. Existing `skipWaiting` + `clientsClaim` takeover documented in the pre-launch audit. |
| Spoofed results | Reports are computed from the event log and the recorder only. Nothing is hardcoded. Labelled "Educational simulation results — not clinically validated." |
| Microphone privacy (future) | Off by default, push-to-talk, explicit opt-in. Only the recognized intent is stored, never audio. |

## Headers (dev and preview: `vite.config.ts` `server.headers` / `preview.headers`)

```
Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval' 'sha256-<boot script>'; worker-src 'self' blob:;
  img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; font-src 'self'; style-src 'self' 'unsafe-inline';
  object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'
Permissions-Policy: xr-spatial-tracking=(self), microphone=(self), camera=(), geolocation=(), payment=()
Referrer-Policy: no-referrer
X-Content-Type-Options: nosniff
```

Notes on the policy:

- **`style-src 'unsafe-inline'`** is needed because React inline `style` attributes, framer-motion transforms
  and three.js/r3f canvas sizing write inline styles.
- **The boot script hash** covers the small inline shell script in `index.html`. It is computed at build time
  by the plugin in `vite.config.ts`.
- **`connect-src 'self'`** blocks the optional Attending Coach endpoint. That is intended in dev and preview;
  the coach falls back to its local mode.
- **Production:** GitHub Pages cannot send headers. On a header-capable host (Netlify `_headers`, Cloudflare
  Pages, nginx), send the same lines plus `Strict-Transport-Security: max-age=31536000`.

## Residual risks

- No real CSP or frame-ancestors on GitHub Pages.
- Build-time `npm audit` moderates (workbox-build chain).
- IWER-only XR testing.
