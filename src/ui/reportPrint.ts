// The operation report on paper: a plain A4 page of the same facts, handed to the browser's print dialog (where it can
// be saved as a PDF). Built from the attempt's own numbers; the name typed in is only printed, never stored.
export interface PrintReport {
  name: string; operation: string; patient: string; date: string; mode: string; score: number; solved: boolean;
  ledger: [string, number][]; facts: [string, string][]; fixes: { time: string; what: string; instead: string }[];
  steps: { label: string; time: string; result: string }[]; skills: { name: string; score: string; basis: string }[]; note: string;
}
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export function reportHtml(r: PrintReport): string {
  const row = (...c: string[]) => `<tr>${c.map((x) => `<td>${esc(x)}</td>`).join('')}</tr>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>CARDIOVERSE operation report</title><style>
@page { size: A4; margin: 16mm } body { font: 11pt/1.45 Inter, system-ui, 'Segoe UI', sans-serif; color: #111; margin: 0 } h1 { font-size: 20pt; margin: 0 0 1mm; letter-spacing: -.02em } h2 { font-size: 12.5pt; margin: 7mm 0 2mm; break-after: avoid }
p { margin: 0 } .sub { color: #555 } .top { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: .6mm solid #ce1126; padding-bottom: 4mm } .score { font-size: 34pt; font-weight: 650; line-height: 1; text-align: right } .score small { display: block; font-size: 10pt; font-weight: 500; margin-top: 1.5mm }
table { width: 100%; border-collapse: collapse } td, th { text-align: left; vertical-align: top; padding: 1.4mm 3mm 1.4mm 0; border-bottom: .2mm solid #ddd } th { font-weight: 600; color: #555; font-size: 10pt } tr { break-inside: avoid } .note { margin-top: 8mm; color: #555; font-size: 10pt }
</style></head><body><div class="top"><div><h1>${esc(r.operation)}</h1><p class="sub">${esc(r.patient)}</p><p class="sub">${r.name ? `${esc(r.name)}, ` : ''}${esc(r.date)}, ${esc(r.mode)}</p></div><div class="score">${r.score}/100<small>${r.solved ? 'Patient treated' : 'Patient not treated'}</small></div></div>
<h2>Summary</h2><table>${r.facts.map(([k, v]) => row(k, v)).join('')}</table>
<h2>How the score was made</h2><table>${r.ledger.map(([k, v]) => row(k, v > 0 ? `${v}` : `\u2212${-v}`)).join('')}${row('Score', String(r.score))}</table>
<h2>What to correct</h2>${r.fixes.length ? `<table><tr><th>Time</th><th>What happened</th><th>Do this instead</th></tr>${r.fixes.map((f) => row(f.time, f.what, f.instead)).join('')}</table>` : '<p>No mistakes in this operation.</p>'}
<h2>Steps</h2><table><tr><th>Step</th><th>Time</th><th>Result</th></tr>${r.steps.map((s, i) => row(`${i + 1}. ${s.label}`, s.time, s.result)).join('')}</table>
${r.skills.length ? `<h2>Skills</h2><table>${r.skills.map((s) => row(s.name, s.score, s.basis)).join('')}</table>` : ''}
<p class="note">${esc(r.note)}</p></body></html>`;
}

export function printReport(r: PrintReport) {
  const f = document.createElement('iframe'); f.setAttribute('aria-hidden', 'true'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'; document.body.appendChild(f);
  const w = f.contentWindow!, d = w.document; d.open(); d.write(reportHtml(r)); d.close();
  w.addEventListener('afterprint', () => window.setTimeout(() => f.remove(), 500));
  window.setTimeout(() => { w.focus(); w.print(); }, 150);
}
