# Deployment readiness

## Important context

The audit brief says the site is not launched and must not be deployed. In fact, a GitHub Pages deployment of `main`
already exists at https://shriharihpattar-creator.github.io/VR_BASED_HEART_SURGERY/. It was set up earlier in this
project at the owner's request, and `.github/workflows/deploy.yml` deploys every push to `main`.

**During this audit nothing was pushed, so the live site was not changed.** The fixes sit on the local branch
`audit/pre-launch`. Pushing that branch, or merging it into `main`, would deploy it, and needs the owner's approval.

## Production configuration

| Item | Status |
|---|---|
| Build | `tsc -b && vite build`, relative base `./`; static files in `dist/` |
| Hosting | GitHub Pages via Actions (`npm ci` → `npm test` → `npm run build` → deploy). The pipeline runs the unit tests before every deploy. |
| Environment variables | None needed (only Vite's built-in `BASE_URL`, `DEV`, `PROD`) |
| API base URLs / database / auth redirects / CORS | N/A: no backend |
| HTTPS | Provided by GitHub Pages. **NOT TESTED — PRODUCTION ENVIRONMENT NOT AVAILABLE** to this audit. |
| Custom domain | None configured (not requested) |
| Offline / PWA | Service worker precaches the app and models; `tests/offline.py` checks it |
| Error handling | Panel errors show "Try again / Back to start / Reload"; the 3D view restarts itself; graphics resets recover (`tests/context_loss.py`) |
| Logging / monitoring | Console plus the last 10 errors in `sessionStorage`. **No remote error monitoring** (none configured). |
| Rollback | Revert the commit on `main` and push; Pages redeploys the previous build in about 2 minutes. Each deploy is a commit. |
| Backups | The source is in Git. There is no user data on a server to back up. |

## Before approving launch

1. Review and merge `audit/pre-launch` (it includes the fixes in BUG_FIX_REPORT.md).
2. Open the live site on a Meta Quest 3 and check the frame rate (not measured).
3. Optionally add the CSP from SECURITY_AUDIT.md and re-run the end-to-end tests.
