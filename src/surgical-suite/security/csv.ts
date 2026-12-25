// CSV export that spreadsheet apps cannot turn into formulas: a cell starting with = + - @ tab or CR gets a leading '.
export function sanitizeCsvCell(v: unknown): string {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  if (/[",\n\r]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
  return s;
}

export function toCsv(header: string[], rows: unknown[][]): string {
  return [header, ...rows].map((r) => r.map(sanitizeCsvCell).join(',')).join('\r\n');
}

/** A safe download file name: letters, digits, dash, underscore and dot only; no leading dot; at most 80 characters. */
export function safeFileName(name: string, ext: string): string {
  const base = name.normalize('NFKD').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[.-]+/, '').slice(0, 80) || 'cardioverse';
  return `${base}.${ext.replace(/[^a-z0-9]/gi, '')}`;
}
