// The session report: every section is drawn from the saved report object, which was built only from the event log
// and the physiology recording. Export as schema-versioned JSON, CSV trends (formula-safe) or print.
import { useEffect, useMemo, useState } from 'react';
import { Download, Printer, RotateCcw, ArrowLeft, Play, Pause } from 'lucide-react';
import { decodeDelta } from '../physiology/recorder';
import type { SuiteReport } from './report';
import { trendRows } from './report';
import { safeFileName, toCsv } from '../security/csv';

const fmtT = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const TIER = ['subtitles only (no speech in this browser)', 'pre-generated voice', 'browser speech synthesis'];

function download(name: string, type: string, body: string) {
  const url = URL.createObjectURL(new Blob([body], { type }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** JSON export: typed arrays become plain arrays so the file opens anywhere. */
export function reportJSON(r: SuiteReport) {
  return JSON.stringify({ schema: 'cardioverse-suite-report', ...r }, (_k, v) => (v instanceof Int16Array ? Array.from(v) : v), 2);
}

function Trend({ r, k, color, label, unit, lo, hi }: { r: SuiteReport; k: 'hr' | 'sbp' | 'dbp' | 'spo2' | 'etco2'; color: string; label: string; unit: string; lo: number; hi: number }) {
  const pts = r.recording.numerics.filter((n) => typeof n[k] === 'number');
  const T = Math.max(1, r.durationS);
  const d = pts.map((n, i) => `${i ? 'L' : 'M'}${((n.t / T) * 600).toFixed(1)},${(70 - ((Math.min(hi, Math.max(lo, n[k] as number)) - lo) / (hi - lo)) * 60).toFixed(1)}`).join('');
  return (
    <figure className="rounded-[14px] border border-[#e6e8eb] bg-white p-3">
      <figcaption className="flex justify-between text-[12px] text-[#5d626b]"><span className="font-semibold" style={{ color }}>{label}</span><span>{lo}–{hi} {unit}</span></figcaption>
      <svg viewBox="0 0 600 76" className="mt-1 h-[76px] w-full" role="img" aria-label={`${label} trend over ${fmtT(T)}`}>
        <line x1="0" x2="600" y1="70" y2="70" stroke="#e6e8eb" />
        {r.recording.markers.map((m) => <line key={`${m.t}-${m.label}`} x1={(m.t / T) * 600} x2={(m.t / T) * 600} y1="4" y2="70" stroke="#c7cbd1" strokeDasharray="3 3" />)}
        <path d={d} fill="none" stroke={color} strokeWidth="1.8" />
      </svg>
    </figure>
  );
}

function Strip({ s, markers }: { s: SuiteReport['recording']['strips'][number]; markers: { t: number; label: string }[] }) {
  const path = useMemo(() => {
    const x = decodeDelta(s.codes); const W = 900, step = Math.max(1, Math.floor(x.length / 1800));
    let d = ''; for (let i = 0; i < x.length; i += step) d += `${i ? 'L' : 'M'}${((i / x.length) * W).toFixed(1)},${(50 - Math.max(-1, Math.min(1.8, x[i])) * 26).toFixed(1)}`;
    return d;
  }, [s]);
  const dur = s.n / s.fs;
  const inside = markers.filter((m) => m.t >= s.t0 && m.t <= s.t0 + dur);
  return (
    <figure className="rounded-[14px] border border-[#e6e8eb] bg-white p-3">
      <figcaption className="flex justify-between text-[12px] text-[#5d626b]"><span className="font-semibold text-[#111]">{s.label}</span><span>ECG lead II · {fmtT(s.t0)}–{fmtT(s.t0 + dur)} · {dur.toFixed(0)} s</span></figcaption>
      <svg viewBox="0 0 900 96" className="mt-1 h-[96px] w-full" role="img" aria-label={`ECG strip, ${s.label}`}>
        {Array.from({ length: Math.floor(dur) + 1 }, (_, i) => <line key={i} x1={(i / dur) * 900} x2={(i / dur) * 900} y1="0" y2="84" stroke="#f3d6d6" />)}
        {inside.map((m) => <g key={`${m.t}-${m.label}`}><line x1={((m.t - s.t0) / dur) * 900} x2={((m.t - s.t0) / dur) * 900} y1="0" y2="84" stroke="#2f6f9f" strokeDasharray="4 3" /><text x={((m.t - s.t0) / dur) * 900 + 4} y="10" fontSize="10" fill="#2f6f9f">{m.label}</text></g>)}
        <path d={path} fill="none" stroke="#111" strokeWidth="1.2" />
        {Array.from({ length: Math.floor(dur / 5) + 1 }, (_, i) => <text key={i} x={((i * 5) / dur) * 900 + 2} y="94" fontSize="9" fill="#8a9099">{fmtT(s.t0 + i * 5)}</text>)}
      </svg>
    </figure>
  );
}

/** Session replay (recorded data): a time slider over the session; shows the stage, the simulated vitals, the ECG strip
 *  recorded around that moment and what had happened by then. It replays the record, not a video. */
function Replay({ r, at, setAt }: { r: SuiteReport; at: number; setAt: (t: number) => void }) {
  const [playing, setPlaying] = useState(false);
  const T = Math.max(1, r.durationS);
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => { if (at + 2 >= T) setPlaying(false); setAt(Math.min(T, at + 2)); }, 500);       // 4× speed
    return () => clearInterval(id);
  }, [playing, at, T, setAt]);
  const n = r.recording.numerics.reduce<SuiteReport['recording']['numerics'][number] | null>((best, x) => (x.t <= at && (!best || x.t > best.t) ? x : best), null);
  let stage = 'entry'; for (const e of r.events) { if (e.t > at) break; if (e.type === 'stage') stage = e.payload.to.replace(/_/g, ' ').toLowerCase(); }
  const happened = r.timeline.filter((x) => x.t <= at).slice(-6);
  const strip = r.recording.strips.find((s) => at >= s.t0 && at <= s.t0 + s.n / s.fs) ?? null;
  return (
    <section className="card mt-4 p-5" id="replay"><h2 className="text-[15px] font-semibold">Session replay (recorded data)</h2>
      <div className="mt-3 flex items-center gap-3">
        <button className="pill border border-[#e6e8eb] bg-white" onClick={() => { if (at >= T) setAt(0); setPlaying(!playing); }} aria-label={playing ? 'Pause the replay' : 'Play the replay'}>{playing ? <Pause size={16} aria-hidden /> : <Play size={16} aria-hidden />}{playing ? 'Pause' : 'Play'}</button>
        <input type="range" min={0} max={T} step={1} value={Math.min(at, T)} onChange={(e) => setAt(Number(e.target.value))} className="flex-1" aria-label="Replay time" />
        <span className="tabular-nums text-[13px] text-[#5d626b]">{fmtT(at)} / {fmtT(T)}</span>
      </div>
      <div className="mt-3 grid gap-3 md:grid-cols-3 text-[13px]">
        <div><p className="text-[12px] text-[#6b7079]">Stage</p><p className="font-medium capitalize">{stage}</p></div>
        <div><p className="text-[12px] text-[#6b7079]">Simulated vitals</p><p className="tabular-nums">{n ? `HR ${n.hr ?? '—'} · BP ${n.sbp ?? '—'}/${n.dbp ?? '—'} · SpO₂ ${n.spo2 ?? '—'}%` : 'No data yet'}</p></div>
        <div><p className="text-[12px] text-[#6b7079]">Rhythm</p><p>{n?.rhythm ?? '—'}</p></div>
      </div>
      <ol className="mt-3 space-y-0.5 text-[13px]">{happened.map((x) => <li key={x.k}><span className="mr-2 tabular-nums text-[#6b7079]">{fmtT(x.t)}</span>{x.text}</li>)}</ol>
      {strip ? <div className="mt-3"><Strip s={strip} markers={r.recording.markers} /></div> : <p className="mt-3 text-[12px] text-[#6b7079]">No full-resolution ECG strip was recorded at this moment (strips cover the start, each event, each minute and the end).</p>}
    </section>
  );
}

function Assessment({ r, onReplay }: { r: SuiteReport; onReplay: (t: number) => void }) {
  const k = r.tasks; if (!k) return null;
  return (
    <>
      <section className="card mt-4 p-5"><h2 className="text-[15px] font-semibold">Training assessment</h2>
        <div className="mt-3 flex flex-wrap items-end gap-6">
          <div><p className="text-[12px] text-[#6b7079]">Procedure</p><p className="text-[14px] font-medium">{k.procedure}</p></div>
          <div><p className="text-[12px] text-[#6b7079]">Training score</p><p className="text-[28px] font-semibold tabular-nums leading-none">{k.assessment.score}<span className="text-[14px] text-[#6b7079]"> / 100</span></p></div>
          <div><p className="text-[12px] text-[#6b7079]">Correct interactions</p><p className="text-[18px] tabular-nums">{k.correct}</p></div>
          <div><p className="text-[12px] text-[#6b7079]">Incorrect interactions</p><p className="text-[18px] tabular-nums">{k.incorrect}</p></div>
          <div><p className="text-[12px] text-[#6b7079]">Demonstrations</p><p className="text-[18px] tabular-nums">{k.demonstrations}</p></div>
        </div>
        <p className="mt-2 text-[14px]">{k.assessment.band}</p>
        <p className="mt-1 text-[12px] text-[#6b7079]">{k.assessment.note}</p>
        <div className="mt-4 grid gap-4 md:grid-cols-2 text-[13px]">
          <div><h3 className="font-semibold">Completed tasks ({k.completed.length})</h3><ul className="mt-1 space-y-0.5">{k.completed.map((c) => <li key={c.name + c.t}><span className="text-[#1f7a45]">✓</span> {c.name} <span className="text-[#6b7079] tabular-nums">at {fmtT(c.t)}</span></li>)}</ul></div>
          <div><h3 className="font-semibold">Missed tasks ({k.missed.length})</h3>{k.missed.length ? <ul className="mt-1 space-y-0.5">{k.missed.map((m) => <li key={m}><span className="text-[#b3261e]">○</span> {m}</li>)}</ul> : <p className="mt-1 text-[#5d626b]">None.</p>}</div>
        </div>
      </section>
      {k.complications.length > 0 && (
        <section className="card mt-4 p-5"><h2 className="text-[15px] font-semibold">Simulated complications</h2>
          <ul className="mt-2 space-y-1 text-[14px]">{k.complications.map((c) => <li key={c.t}>{c.label} at {fmtT(c.t)}: {c.acknowledgedAfterS === null ? 'the monitor was not checked in time' : `monitor checked after ${c.acknowledgedAfterS} s`} <button className="ml-2 text-[13px] text-[#2f6fd6] underline" onClick={() => onReplay(c.t)}>Replay</button></li>)}</ul>
        </section>
      )}
      <section className="card mt-4 p-5"><h2 className="text-[15px] font-semibold">Review your mistakes</h2>
        {k.mistakes.length ? <ol className="mt-2 space-y-1 text-[14px]">{k.mistakes.map((m) => <li key={m.t + m.text}><span className="mr-2 tabular-nums text-[#6b7079]">{fmtT(m.t)}</span>{m.text} <button className="ml-2 text-[13px] text-[#2f6fd6] underline print:hidden" onClick={() => onReplay(m.t)}>Replay from here</button></li>)}</ol> : <p className="mt-2 text-[14px] text-[#5d626b]">No mistakes were recorded in this session.</p>}
      </section>
    </>
  );
}

export function ReportView({ r, saved, onNew, onExit }: { r: SuiteReport; saved: string | null; onNew: () => void; onExit: () => void }) {
  const V = r.vitals;
  const row = (k: keyof typeof V, name: string, unit: string) => (
    <tr key={k} className="border-t border-[#eef0f2]"><td className="py-1.5 pr-3 font-medium">{name}</td>{(['min', 'mean', 'max', 'last'] as const).map((s) => <td key={s} className="py-1.5 pr-3 tabular-nums">{V[k][s] ?? '—'}</td>)}<td className="text-[#6b7079]">{unit}</td></tr>
  );
  const base = `cardioverse-suite-${r.createdAt.slice(0, 10)}-${r.id}`;
  const [at, setAt] = useState(0);
  const replayFrom = (t: number) => { setAt(Math.max(0, t - 5)); document.getElementById('replay')?.scrollIntoView({ behavior: 'smooth' }); };
  return (
    <div className="suite-report fixed inset-0 z-40 overflow-y-auto bg-[#f5f6f8]" role="dialog" aria-label="Session report">
      <div className="mx-auto max-w-[980px] px-5 py-8 md:px-8">
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <button className="pill border border-[#e6e8eb] bg-white" onClick={onExit}><ArrowLeft size={16} aria-hidden /> Back to the simulator</button>
          <div className="flex-1" />
          <button className="pill border border-[#e6e8eb] bg-white" onClick={() => download(safeFileName(base, 'json'), 'application/json', reportJSON(r))}><Download size={16} aria-hidden /> JSON</button>
          <button className="pill border border-[#e6e8eb] bg-white" onClick={() => download(safeFileName(`${base}-trends`, 'csv'), 'text/csv', toCsv(['t_s', 'hr_bpm', 'sbp_mmHg', 'dbp_mmHg', 'map_mmHg', 'spo2_pct', 'etco2_mmHg', 'temp_C', 'rhythm'], trendRows(r)))}><Download size={16} aria-hidden /> Trends CSV</button>
          <button className="pill border border-[#e6e8eb] bg-white" onClick={() => download(safeFileName(`${base}-actions`, 'csv'), 'text/csv', toCsv(['t_s', 'event', 'detail'], r.events.map((e) => [e.t, e.type, JSON.stringify(e.payload)])))}><Download size={16} aria-hidden /> Actions CSV</button>
          <button className="pill border border-[#e6e8eb] bg-white" onClick={() => window.print()}><Printer size={16} aria-hidden /> Print</button>
          <button className="pill pill-primary" onClick={onNew}><RotateCcw size={16} aria-hidden /> New session</button>
        </div>

        <header className="mt-6">
          <p className="text-[13px] font-semibold text-[#ce1126]">{r.label}</p>
          <h1 className="mt-1 text-[30px] font-semibold tracking-[-0.02em] text-[#111]">Session report</h1>
          <p className="mt-1 text-[14px] text-[#5d626b]">{new Date(r.createdAt).toLocaleString()} · {fmtT(r.durationS)} · seed {r.seed} · {r.completion === 'complete' ? 'Completed' : 'Stopped early (partial report)'}
            {saved && <> · {saved === 'saved' ? 'Saved on this device' : saved === 'quota' ? 'Not saved: storage full' : 'Not saved'}</>}</p>
        </header>

        <section className="mt-6 grid gap-4 md:grid-cols-2">
          <div className="card p-5"><h2 className="text-[15px] font-semibold">Scenario</h2>
            <p className="mt-2 text-[14px]">{r.scenario.title} (v{r.scenario.version})</p>
            <p className="mt-1 text-[13px] text-[#5d626b]">{r.scenario.setting}</p>
            <p className="mt-1 text-[13px] text-[#5d626b]">Patient: {r.scenario.patient} (fictional)</p>
            <p className="mt-1 text-[13px] text-[#5d626b]">Medical review: {r.scenario.medicalReviewStatus}</p></div>
          <div className="card p-5"><h2 className="text-[15px] font-semibold">Final simulated outcome</h2><p className="mt-2 text-[14px]">{r.finalOutcome}</p>
            <h3 className="mt-3 text-[13px] font-semibold text-[#5d626b]">Stages</h3><p className="text-[13px]">{r.stages.map((s) => s.replace(/_/g, ' ').toLowerCase()).join(' → ')}</p></div>
        </section>

        <Assessment r={r} onReplay={replayFrom} />

        <section className="card mt-4 p-5"><h2 className="text-[15px] font-semibold">Feedback</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-[14px]">{r.feedback.map((f) => <li key={f}>{f}</li>)}</ul>
          <p className="mt-3 text-[12px] text-[#6b7079]">Formative feedback for learning only. It does not measure competence to operate.</p></section>

        <section className="card mt-4 p-5"><h2 className="text-[15px] font-semibold">Interactions</h2>
          <dl className="mt-2 grid grid-cols-2 gap-x-6 gap-y-1 text-[14px] md:grid-cols-4">
            <div><dt className="text-[12px] text-[#6b7079]">Times picked up</dt><dd className="tabular-nums">{r.interactions.grabs}</dd></div>
            <div><dt className="text-[12px] text-[#6b7079]">Time holding</dt><dd className="tabular-nums">{fmtT(r.interactions.heldS)}</dd></div>
            <div><dt className="text-[12px] text-[#6b7079]">Total rotation</dt><dd className="tabular-nums">{r.interactions.rotationDeg}°</dd></div>
            <div><dt className="text-[12px] text-[#6b7079]">Monitor checks</dt><dd className="tabular-nums">{r.interactions.monitorChecks}</dd></div>
          </dl>
          <p className="mt-2 text-[13px] text-[#5d626b]">Structures identified: {r.interactions.inspected.length ? r.interactions.inspected.join(', ') : 'none'}</p></section>

        <section className="card mt-4 p-5"><h2 className="text-[15px] font-semibold">Vital signs (simulated, recorded each second)</h2>
          <table className="mt-2 w-full text-left text-[13px]"><thead className="text-[12px] text-[#6b7079]"><tr><th className="pr-3 font-medium">Vital</th><th className="pr-3 font-medium">Min</th><th className="pr-3 font-medium">Mean</th><th className="pr-3 font-medium">Max</th><th className="pr-3 font-medium">Last</th><th /></tr></thead>
            <tbody>{row('hr', 'Heart rate', 'bpm')}{row('sbp', 'Systolic BP', 'mmHg')}{row('dbp', 'Diastolic BP', 'mmHg')}{row('map', 'Mean arterial pressure', 'mmHg')}{row('spo2', 'SpO₂', '%')}{row('etco2', 'EtCO₂', 'mmHg')}{row('temp', 'Temperature', '°C')}</tbody></table>
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            <Trend r={r} k="hr" color="#1e9e45" label="Heart rate" unit="bpm" lo={40} hi={140} />
            <Trend r={r} k="sbp" color="#d93025" label="Systolic BP" unit="mmHg" lo={60} hi={180} />
            <Trend r={r} k="spo2" color="#0b8fb3" label="SpO₂" unit="%" lo={85} hi={100} />
            <Trend r={r} k="etco2" color="#b38600" label="EtCO₂" unit="mmHg" lo={20} hi={50} />
          </div></section>

        <section className="card mt-4 p-5"><h2 className="text-[15px] font-semibold">ECG strips</h2>
          <p className="mt-1 text-[12px] text-[#6b7079]">Recorded at {r.recording.fs} Hz: baseline, 10 s either side of each marked event, 10 s each minute and the last 30 s. Dashed lines are event markers.</p>
          <div className="mt-3 space-y-3">{r.recording.strips.length ? r.recording.strips.map((s) => <Strip key={`${s.kind}-${s.t0}-${s.label}`} s={s} markers={r.recording.markers} />) : <p className="text-[13px]">No ECG was recorded (session under a second).</p>}</div></section>

        <Replay r={r} at={at} setAt={setAt} />

        <section className="card mt-4 p-5"><h2 className="text-[15px] font-semibold">Timeline and team</h2>
          <ol className="mt-2 space-y-1 text-[13px]">{r.timeline.map((x) => <li key={x.k}><span className="mr-2 tabular-nums text-[#6b7079]">{fmtT(x.t)}</span>{x.text}</li>)}</ol>
          <h3 className="mt-4 text-[13px] font-semibold text-[#5d626b]">What the team said</h3>
          <ol className="mt-1 space-y-1 text-[13px]">{r.dialogue.map((d) => <li key={`${d.t}-${d.id}`}><span className="mr-2 tabular-nums text-[#6b7079]">{fmtT(d.t)}</span><b>{d.speaker.replace('_', ' ').toLowerCase()}:</b> {d.text} <span className="text-[#8a9099]">({TIER[d.tier]}{d.speechFailed ? '; the browser could not speak it, subtitles shown' : ''})</span></li>)}</ol></section>

        <p className="mt-6 pb-8 text-[12px] text-[#6b7079]">{r.label} Fictional patient. The physiology is an educational model (src/engine), not a clinical model.</p>
      </div>
    </div>
  );
}
