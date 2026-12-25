#!/usr/bin/env node
// Secret scan (part of `npm test`): fails if anything that looks like a credential is in src/ or the built dist/,
// or if src/ uses dangerous HTML/JS APIs. Prints only file:line and the rule name, never the matched text.
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const SECRET_RULES = [
  ['AWS access key', /\bAKIA[0-9A-Z]{16}\b/],
  ['Private key block', /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----/],
  ['GitHub token', /\bgh[pousr]_[A-Za-z0-9]{36,}\b/],
  ['Google API key', /\bAIza[0-9A-Za-z_-]{35}\b/],
  ['Slack token', /\bxox[abprs]-[0-9A-Za-z-]{10,}\b/],
  ['OpenAI-style key', /\bsk-(?:proj-)?[A-Za-z0-9_-]{32,}\b/],
  ['Anthropic key', /\bsk-ant-[A-Za-z0-9_-]{20,}\b/],
  ['Stripe live key', /\b[rs]k_live_[0-9A-Za-z]{20,}\b/],
  ['Assigned secret', /\b(?:api[_-]?key|secret|password|access[_-]?token)\s*[:=]\s*['"][A-Za-z0-9_\-+/=]{16,}['"]/i],
];
const CODE_RULES = [
  ['dangerouslySetInnerHTML', /dangerouslySetInnerHTML/],
  ['innerHTML assignment', /\.(?:inner|outer)HTML\s*=(?!=)/],
  ['eval()', /(?<![\w.])eval\s*\(/],
  ['new Function()', /\bnew\s+Function\s*\(/],
];

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name.startsWith('.')) continue;
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) yield* walk(p);
    else if (st.size < 8 * 1024 * 1024 && /\.(?:[cm]?[jt]sx?|json|html|css|md|txt|webmanifest)$/.test(name)) yield p;
  }
}

let problems = 0, files = 0;
function scan(dir, rules) {
  if (!existsSync(dir)) return;
  for (const f of walk(dir)) {
    files++;
    const lines = readFileSync(f, 'utf8').split('\n');
    lines.forEach((line, i) => { for (const [name, re] of rules) if (re.test(line)) { problems++; console.log(`${relative(ROOT, f)}:${i + 1}  ${name}`); } });
  }
}
const only = process.argv[2]; // a folder to scan with every rule (used by the unit test)
if (only) scan(only, [...SECRET_RULES, ...CODE_RULES]);
else {
  scan(join(ROOT, 'src'), [...SECRET_RULES, ...CODE_RULES]);
  scan(join(ROOT, 'dist'), SECRET_RULES);
  scan(join(ROOT, 'public'), SECRET_RULES);
  if (existsSync(join(ROOT, '.env'))) console.log('note: a .env file exists in the repository folder; it is git-ignored and must never be committed');
}
console.log(problems ? `secret-scan: ${problems} problem(s) in ${files} files` : `secret-scan: clean (${files} files)`);
process.exit(problems ? 1 : 0);
