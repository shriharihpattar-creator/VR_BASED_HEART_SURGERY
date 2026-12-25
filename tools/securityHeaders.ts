// Security headers for the Vite dev and preview servers (§16.2). GitHub Pages, the production host, cannot send
// headers; docs/surgical-suite/SECURITY.md gives the same lines for a header-capable host.
// The CSP allows the one inline script in index.html by its SHA-256 hash (computed from the built page at server start).
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';

export const BASE_HEADERS: Record<string, string> = {
  'Permissions-Policy': 'xr-spatial-tracking=(self), microphone=(self), camera=(), geolocation=(), payment=()',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
};

/** SHA-256 hashes of executable inline <script> blocks (JSON-LD and other data blocks are not scripts). */
export function inlineScriptHashes(html: string): string[] {
  const out: string[] = [];
  for (const m of html.matchAll(/<script(\s[^>]*)?>([\s\S]*?)<\/script>/g)) {
    const attrs = m[1] ?? '';
    if (/\ssrc=/.test(attrs) || /type=["']application\/(ld\+)?json["']/.test(attrs)) continue;
    out.push(`'sha256-${createHash('sha256').update(m[2], 'utf8').digest('base64')}'`);
  }
  return out;
}

export function csp(hashes: string[]): string {
  return [
    "default-src 'self'", `script-src 'self' 'wasm-unsafe-eval' ${hashes.join(' ')}`.trim(), "worker-src 'self' blob:",
    "img-src 'self' data: blob:", "media-src 'self' blob:", "connect-src 'self' blob: data:", "font-src 'self'",
    "style-src 'self' 'unsafe-inline'", "object-src 'none'", "base-uri 'self'", "frame-ancestors 'none'", "form-action 'self'",
  ].join('; ');
}

export function securityHeaders(): Plugin {
  return {
    name: 'cardioverse-security-headers',
    // dev: no CSP (React Fast Refresh injects an inline preamble); the other headers apply
    configureServer(server) { server.middlewares.use((_req, res, next) => { for (const [k, v] of Object.entries(BASE_HEADERS)) res.setHeader(k, v); next(); }); },
    configurePreviewServer(server) {
      const outDir = server.config.build.outDir;
      const file = resolve(server.config.root, outDir, 'index.html');
      const policy = csp(existsSync(file) ? inlineScriptHashes(readFileSync(file, 'utf8')) : []);
      // CV_NO_CSP=1: only for the older Playwright tests whose string predicates Playwright evaluates with new Function()
      const sendCsp = !process.env.CV_NO_CSP;
      server.middlewares.use((_req, res, next) => {
        for (const [k, v] of Object.entries(BASE_HEADERS)) res.setHeader(k, v);
        if (sendCsp) res.setHeader('Content-Security-Policy', policy);
        next();
      });
    },
  };
}
