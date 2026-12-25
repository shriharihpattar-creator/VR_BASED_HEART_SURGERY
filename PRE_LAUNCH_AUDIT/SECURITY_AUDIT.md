# Security audit

Scope: the CARDIOVERSE repository as it stands on branch `audit/pre-launch` (based on `main` at `6fe8673`).
Defensive review only. No external service was tested and nothing was deployed.

## Architecture relevant to security

| Area | Finding |
|---|---|
| Backend / API | **None.** Static single-page app (React + Vite), served as files. No server code, no API endpoints. |
| Authentication | **None.** No accounts, no login, no sessions, no cookies set by the app. |
| Database | **None on a server.** Attempt history in the browser's IndexedDB. Settings in `localStorage` (`cv.quality`, `cv.guide.done`, `cv.surprises`). Error notes in `sessionStorage` (`cv.errors`). Nothing leaves the device. |
| Network calls | Same-origin `fetch` of the app's own model files (`models/*.bin`, `heart_data.json`, `body.json`). One external link (GitHub repo) opened with `rel="noreferrer"`. |
| File uploads / forms | None. Only inputs: a search box and a case-seed field (numbers), both client-side. |

So SQL injection, CSRF, IDOR, broken access control, session and cookie issues, insecure uploads, path traversal and CORS
misconfiguration have **no attack surface** here: N/A.

## Checks run

| Check | Command / method | Result |
|---|---|---|
| Secrets in tracked files | `git ls-files \| xargs grep -nIiE "(api[_-]?key\|secret\|password\|token\|PRIVATE KEY\|sk-…\|AIza…)"` | **No secrets.** The only hits were a CI permission line (`id-token: write`), anatomy text and a variable named `key`. |
| `.env` files | `ls -a \| grep .env` | None in the repo. |
| Env vars in the bundle | `grep import.meta.env` | Only `BASE_URL`, `DEV`, `PROD`, all build constants. No secret can leak into the bundle. |
| XSS sinks | `grep dangerouslySetInnerHTML\|innerHTML =\|eval(\|new Function(` in `src/` | **None.** All text is rendered through React (escaped). |
| Dependencies | `npm audit --json` | **4 moderate, 0 high, 0 critical.** See below. |
| Security headers | GitHub Pages serves the files; the repo cannot set response headers | **NOT TESTED — PRODUCTION ENVIRONMENT NOT AVAILABLE** (and not configurable on GitHub Pages). |

## Dependency advisories (npm audit)

| Package | Severity | Path | Shipped to users? |
|---|---|---|---|
| glob | moderate | vite-plugin-pwa → workbox-build → glob | No: build tool only |
| minimatch | moderate | … → glob → minimatch | No: build tool only |
| workbox-build | moderate | vite-plugin-pwa → workbox-build | No: build tool only |
| vite-plugin-pwa | moderate | direct dev dependency | No: build tool only |

The only fix npm offers is downgrading `vite-plugin-pwa` to 1.1.0, a semver-major step backwards. That was **not applied**:
these packages run only on the developer's machine and in CI while building, and never run in a visitor's browser.
**Accepted risk, Low.** Re-check when vite-plugin-pwa publishes a patched release.

## Findings

| # | Issue | Severity | Status |
|---|---|---|---|
| S1 | No Content-Security-Policy. GitHub Pages cannot send headers; a `<meta http-equiv="Content-Security-Policy">` is possible. | Low (no XSS sink found, no user-generated HTML) | **Not changed.** The inline slash-collapsing script in `index.html` would need a hash, and a wrong policy would blank the page right before submission. Recommended policy below. |
| S2 | Build-time advisories (above) | Low | Accepted, documented |
| S3 | HSTS / X-Content-Type-Options / Referrer-Policy | Low | Controlled by GitHub Pages. **NOT TESTED.** |
| S4 | Error details | Info | Errors are logged to the console and `sessionStorage` (last 10, message only); users see plain messages. No stack traces are shown. |

### Recommended CSP (to add after launch approval, then re-test every journey)

```
default-src 'self'; script-src 'self' 'wasm-unsafe-eval' 'sha256-<hash of the inline script in index.html>';
style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' data: blob:;
worker-src 'self' blob:; font-src 'self' data:; media-src 'self' blob: data:; object-src 'none';
base-uri 'self'; form-action 'none'
```

## Verdict for security

No critical or high issues. Remaining items are Low and documented.
