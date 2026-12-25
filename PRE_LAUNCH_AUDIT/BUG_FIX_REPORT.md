# Bug fix report

All fixes are on the local branch `audit/pre-launch`. **Nothing was pushed or deployed during this audit.**

| ID | Severity | Issue | Root cause | Fix | Files | Verified by |
|---|---|---|---|---|---|---|
| R1 | High | Simulator top bar wider than phone screens (98 px over at 320 px) | Wordmark and "Enter VR" label always shown | Wordmark hidden below 420 px; VR button icon-only below 640 px (label kept for screen readers) | `src/ui/GlobalBar.tsx` | responsive re-run |
| R2 | High | On phones the info cards and monitor covered the left panel and the heart | Fixed 320 px right column at every width | Right column and monitor hidden below 768 px | `src/ui/SimScreen.tsx` | responsive re-run |
| R3 | Medium | Playback bar cut off on phones | No width limit | `max-w-[calc(100vw-16px)]`, sideways scroll if needed | `src/ui/SimScreen.tsx` | responsive re-run |
| P1 | Medium | Every first visit downloaded ~4.9 MB of WebXR-emulator code for offline use | The service worker precached every built script, including the testing-only emulator rooms | Emulator chunks excluded from precache (`globIgnores`) | `vite.config.ts` | build output (precache size), offline test |
| A1 | Medium | Invalid ARIA: `aria-label` on a plain `div` | Wrapper of the 3D view had no role | `role="region"` | `src/App.tsx` | Lighthouse re-run |
| A2 | Medium | Invalid ARIA: `tablist` without tabs | The preview's tabs became plain items when the landing page lost its buttons | `role="list"` / `listitem` | `src/ui/Landing.tsx` | Lighthouse re-run |
| A3 | Low | Keyboard users were not told how to start | Landing page has no buttons by design | "…, or press Enter" shown on screens 768 px and wider | `src/ui/Landing.tsx` | landing test |
| SEO1 | Low | No sitemap or structured data | Not created | `public/sitemap.xml`; JSON-LD `WebApplication` in `index.html` | `public/sitemap.xml`, `index.html` | build output |
| K1 | Medium | Pressing Enter on the landing page opened the simulator **and** skipped the first step of the first-visit guide | The keypress that followed the keydown reached the guide's Next button, which had just taken focus (`autoFocus`) | `e.preventDefault()` on that Enter | `src/ui/useShortcuts.ts` | guide_sheets re-run: ALL PASS |
| T1 | Low (test debt) | `tests/guide_sheets.py` failed: it clicked landing-page buttons that were removed today at the user's request | Test not updated after the landing change | The test enters with the Enter key and uses the simulator's top bar; the "Start a patient case" landing case is dropped | `tests/guide_sheets.py` | guide_sheets re-run |

## Issues found and not changed

| ID | Severity | Issue | Why not changed |
|---|---|---|---|
| S1 | Low | No Content-Security-Policy | GitHub Pages cannot send headers. A meta CSP needs a hash of the inline script and full re-testing; too risky right before submission. Exact policy given in SECURITY_AUDIT.md. |
| S2 | Low | 4 moderate npm advisories in build tooling | Build-time only; the offered fix is a major downgrade |
| M1 | Medium | Simulator on phones is cramped (left panel covers most of the screen) | Needs a phone layout (bottom sheet): a design change |
| PF1 | Medium | Main JS bundle 2.08 MB (618 KB gzip) | Code-splitting is a refactor; recommended |
| L1 | Low | No linter configured (no ESLint config in the repo) | Adding ESLint means new dependencies; TypeScript strict type-checking runs instead |
