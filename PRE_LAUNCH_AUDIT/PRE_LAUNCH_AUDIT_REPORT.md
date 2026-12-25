# CARDIOVERSE: pre-launch audit report

Audit date: 25 Dec 2026. Branch: `audit/pre-launch` (local, **not pushed**). Base: `main` at `6fe8673`.

## 1. Project architecture summary

| Area | What it is |
|---|---|
| Type | Static single-page web app (PWA) with WebXR. No backend. |
| Frontend | React 19, TypeScript (strict), Vite 8, Tailwind CSS 4, framer-motion |
| 3D / VR | three.js 0.187, @react-three/fiber, drei, @react-three/xr (Meta Quest 3), three-mesh-bvh; custom GLSL shaders; meshopt-packed models |
| State | zustand store (`src/app/store.ts`) plus a per-frame `world` object |
| Data | Anatomy and procedure definitions in code and JSON (`public/models`). Attempts in IndexedDB; settings in localStorage. |
| Modules | `app` (store, director, camera), `body` (body layers), `heart` (beating heart sim), `engine` (ECG and vitals), `procedures` (14 procedures, 24 instruments), `training`, `assessment`, `replay`, `coach`, `vr`, `ui` |
| Size | 77 TS/TSX files, ~11.8k lines; 9.8 MB of models |
| Tests | Vitest unit tests (164), Python Playwright end-to-end tests (landing, audit, offline, context loss, comfort, guide sheets, procedures). The VR emulator tests were not run in this audit; they were run in the final verification on 25 Dec (all pass) |
| CI/CD | GitHub Actions: `npm ci` → `npm test` → build → GitHub Pages (on push to `main`) |
| Env vars / secrets | None |

Dead or suspicious items noted: the WebXR emulator's room chunks (4.9 MB) were being precached for every visitor (fixed);
no ESLint configuration.

## 2. Issues by severity

| Severity | Found | Fixed | Remaining |
|---|---|---|---|
| Critical | 0 | 0 | 0 |
| High | 2 (phone layout of the simulator: top bar overflow, overlapping panels) | 2 | 0 |
| Medium | 7 (playback bar on phones, emulator precache, 2 invalid ARIA, Enter skipping the guide's first step, cramped phone simulator, main bundle size) | 5 | 2 (phone layout design, bundle splitting) |
| Low | 6 (no CSP, build-tool advisories, keyboard hint, sitemap/structured data, linter, outdated test) | 3 | 3 (CSP, advisories, linter) |

Details: BUG_FIX_REPORT.md. Security: SECURITY_AUDIT.md. Performance: PERFORMANCE_AUDIT.md. Layout:
RESPONSIVE_TEST_REPORT.md. SEO and accessibility: SEO_ACCESSIBILITY_REPORT.md. Test runs: TEST_EXECUTION_REPORT.md.
Hosting: DEPLOYMENT_READINESS.md.

## 3. Not applicable / not tested

- Authentication, forms with server submission, APIs, databases, rate limiting, CORS: **N/A** (none exist).
- Security headers, HTTPS, production performance: **NOT TESTED — PRODUCTION ENVIRONMENT NOT AVAILABLE** to this audit
  (GitHub Pages controls headers).
- Meta Quest 3 frame rate: **UNVERIFIED** (no headset).
- Real-GPU INP: **UNVERIFIED** (lab machine has no GPU).

## 4. Evidence summary

- Type check, 164 unit tests and the production build pass.
- Every end-to-end suite passes after the fixes: landing, release audit, graphics reset recovery, offline, VR comfort,
  guide sheets, and 3 full procedures (stent, mitral clip, aortic valve replacement).
- 0 failed requests and 0 console errors in the release audit.
- Lighthouse accessibility 100, best practices 100, SEO 92; LCP 1.4 s, CLS 0.
- No horizontal overflow at 7 widths; phone layout of the simulator fixed.
- No secrets, no XSS sinks, 0 high or critical dependency advisories.

## 5. Final launch verdict

# READY WITH MINOR ISSUES

Core functionality works and is verified by real test runs. No critical or high-severity issue remains. Remaining
documented, non-critical items:

1. No Content-Security-Policy (GitHub Pages cannot send headers; meta policy provided). Low.
2. 4 moderate advisories in build-time tooling only. Low.
3. Simulator on phones is usable but cramped; needs a phone layout. Medium.
4. Main bundle 618 KB gzip; code-splitting recommended. Medium.
5. No linter configured. Low.
6. Not verifiable here: Quest 3 frame rate, real-GPU INP, production headers/HTTPS.

**Nothing was pushed or deployed during this audit.** The fixes are committed on the local branch `audit/pre-launch`.
Merging into `main` deploys them (GitHub Actions) and needs the owner's approval.
