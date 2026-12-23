// Search box for heart parts, guided scenes, views, conditions and procedures.
import { useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { useApp, SLICE_INFO } from '../app/store';
import { bus } from '../app/bus';
import { SCENES } from '../data/scenes';
import { curatedParts } from '../data/anatomyInfo';
import { CONDITIONS, TREATMENTS, type ConditionId } from '../engine/conditions';
import { TOOLS, TRAY } from '../procedures/defs';

interface Hit { kind: string; label: string; words: string; go: () => void }

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** A heart part: open the heart, turn it towards the part and show its card. */
function showPart(name: string) {
  const s = useApp.getState();
  if (s.space !== 'heart') s.setSpace('heart');
  s.endScene();
  setTimeout(() => {
    const st = useApp.getState();
    // parts inside the heart need the wall see-through; the nodes show with the electrical system
    if (/valve|papillary|septum|ventricle|atrium/i.test(name) && !st.view.xray && !st.view.slice && !st.view.cut) st.toggleView('xray');
    if (/node/i.test(name) && !st.view.elec) st.toggleView('elec');
    bus.emit({ type: 'facePart', key: name, zoom: 1.2 });
    useApp.getState().setPick({ name: cap(name), system: 'Heart', text: null, groups: [], kind: 'heart', at: [0, 0, 0] });
  }, s.space !== 'heart' ? 900 : 0);
}

function allHits(): Hit[] {
  const s = () => useApp.getState();
  const toHeart = () => { if (s().space !== 'heart') s().setSpace('heart'); };
  const hits: Hit[] = [];
  for (const sc of SCENES) hits.push({ kind: 'Guided scene', label: sc.title, words: sc.steps.map((x) => x.t).join(' '), go: () => s().startScene(sc.id) });
  for (const [id, [t, b]] of Object.entries(SLICE_INFO)) hits.push({ kind: 'Echo view', label: t, words: `slice echo ${b}`, go: () => { toHeart(); s().endScene(); s().setSliceView(id as keyof typeof SLICE_INFO); } });
  const views: [string, 'xray' | 'cut' | 'explode' | 'elec' | 'flow' | 'labels', string][] = [['X-ray', 'xray', 'glass see through'], ['Cutaway', 'cut', 'window open wall'], ['Exploded view', 'explode', 'apart separate chambers pieces'], ['Electrical system', 'elec', 'conduction signal'], ['Blood flow', 'flow', 'particles'], ['Labels', 'labels', 'names']];
  for (const [l, k, w] of views) hits.push({ kind: 'View', label: l, words: w, go: () => { toHeart(); if (!s().view[k]) s().toggleView(k); } });
  for (const [k, , heart] of curatedParts()) if (heart && k !== 'heart') hits.push({ kind: 'Heart part', label: cap(k), words: k === 'anterior interventricular artery' ? 'LAD left anterior descending' : '', go: () => showPart(k) });
  hits.push({ kind: 'Heart part', label: 'SA node', words: 'sinoatrial pacemaker', go: () => showPart('SA node') });
  hits.push({ kind: 'Heart part', label: 'AV node', words: 'atrioventricular His bundle', go: () => showPart('AV node') });
  for (const c of Object.keys(CONDITIONS) as ConditionId[]) hits.push({ kind: 'Condition', label: CONDITIONS[c].name, words: CONDITIONS[c].short, go: () => { toHeart(); s().endScene(); s().setCond(c); } });
  for (const t of TRAY) hits.push({ kind: 'Instrument', label: TOOLS[t].name, words: TOOLS[t].what, go: () => s().openToolCard(t) });
  for (const [id, name] of TREATMENTS) hits.push({ kind: 'Practise', label: name, words: id, go: () => { toHeart(); s().practise(id); } });
  return hits;
}

export function SearchBox() {
  const [q, setQ] = useState(''); const [sel, setSel] = useState(0);
  const all = useMemo(allHits, []);
  const box = useRef<HTMLInputElement>(null);
  const terms = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  // names that start with or contain what was typed come before matches found only in descriptions
  const rank = (h: Hit) => { const l = h.label.toLowerCase(), all1 = terms.join(' '); return l.startsWith(all1) ? 0 : terms.every((t) => l.includes(t)) ? 1 : 2; };
  const found = terms.length ? all.filter((h) => terms.every((t) => (h.label + ' ' + h.words + ' ' + h.kind).toLowerCase().includes(t)))
    .map((h, i) => [h, rank(h), i] as const).sort((a, b) => a[1] - b[1] || a[2] - b[2]).map(([h]) => h).slice(0, 8) : [];
  const run = (h: Hit) => { h.go(); setQ(''); setSel(0); box.current?.blur(); };
  return (
    <div className="relative mb-4">
      <label className="flex h-9 items-center gap-2 rounded-full bg-black/[0.05] px-3 text-[14px] focus-within:ring-2 focus-within:ring-[#0071e3]">
        <Search size={15} aria-hidden className="text-ink-2" />
        <input ref={box} value={q} onChange={(e) => { setQ(e.target.value); setSel(0); }} placeholder="Search parts, scenes, views"
          className="w-full bg-transparent outline-none placeholder:text-ink-2" aria-label="Search parts, scenes and views" role="combobox" aria-expanded={found.length > 0} aria-controls="search-results"
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { setSel((v) => Math.min(found.length - 1, v + 1)); e.preventDefault(); }
            if (e.key === 'ArrowUp') { setSel((v) => Math.max(0, v - 1)); e.preventDefault(); }
            if (e.key === 'Enter' && found[sel]) run(found[sel]);
            if (e.key === 'Escape') { setQ(''); box.current?.blur(); }
          }} />
      </label>
      {terms.length > 0 && (
        <ul id="search-results" role="listbox" aria-label="Search results" className="card absolute left-0 right-0 top-11 z-30 max-h-[360px] overflow-y-auto p-1.5 shadow-card">
          {found.length === 0 && <li className="px-3 py-2 text-[13px] text-ink-2">Nothing found.</li>}
          {found.map((h, i) => (
            <li key={h.kind + h.label} role="option" aria-selected={i === sel}>
              <button className={`flex w-full flex-col items-start rounded-[10px] px-3 py-1.5 text-left ${i === sel ? 'bg-black/[0.06]' : 'hover:bg-black/[0.04]'}`} onMouseEnter={() => setSel(i)} onClick={() => run(h)}>
                <span className="text-[14px] font-medium text-ink">{h.label}</span>
                <span className="text-[11.5px] text-ink-2">{h.kind}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
