import { useMemo, useState } from 'react';
import { freeSections, searchSections, type RuleEntry, type RuleSection } from '../../lib/freeRules';
import type { Edition } from '../../lib/types';
import { InfoPop } from '../create/parts';

/** The built-in free rules, to read: pick the edition, open a kind, tap an entry for its full text. */
export function FreeRules() {
  const [edition, setEdition] = useState<Edition>('2024');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<RuleEntry | null>(null);
  const all = useMemo(() => freeSections(edition), [edition]);
  const found = useMemo(() => searchSections(all, q), [all, q]);
  return (
    <>
      <p className="hint">Built into the app, always on, and only to read.</p>
      <div className="seg" role="group" aria-label="Rules">
        {(['2024', '2014'] as const).map((e) => <button key={e} type="button" aria-pressed={edition === e} className={edition === e ? 'on' : ''} onClick={() => setEdition(e)}>{e} rules</button>)}
      </div>
      <input type="search" aria-label="Search the free rules" placeholder="Search by name" value={q} onChange={(e) => setQ(e.target.value)} />
      {found.map((s) => <Section key={`${edition}-${s.id}-${q.trim() ? 'q' : ''}`} s={s} startOpen={!!q.trim()} onPick={setOpen} />)}
      {!found.length && <p className="hint">Nothing in the {edition} free rules has that name.</p>}
      {open && <InfoPop title={open.name} onClose={() => setOpen(null)}><EntryText e={open} /></InfoPop>}
    </>
  );
}

function Section({ s, startOpen, onPick }: { s: RuleSection; startOpen: boolean; onPick: (e: RuleEntry) => void }) {
  const [open, setOpen] = useState(startOpen);
  return (
    <details className="lib-kind" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>{s.title} ({s.entries.length})</summary>
      {/* Long lists are only drawn once opened. */}
      {open && (
        <ul className="lib-list">
          {s.entries.flatMap((e, i) => [
            ...(e.group && e.group !== s.entries[i - 1]?.group ? [<li key={`g-${e.group}`} className="lib-group">{e.group}</li>] : []),
            <li key={e.id}><button type="button" className="shelf-open" onClick={() => onPick(e)}><span className="grow"><b>{e.name}</b><small>{e.line}</small></span></button></li>,
          ])}
        </ul>
      )}
    </details>
  );
}

function EntryText({ e }: { e: RuleEntry }) {
  const fold = e.blocks.length > 6;
  return (
    <>
      {e.line && !e.facts.length && <p className="small muted">{e.line}</p>}
      {e.facts.length > 0 && <dl className="facts">{e.facts.map(([k, v]) => [<dt key={k}>{k}</dt>, <dd key={`${k}-v`}>{v}</dd>])}</dl>}
      {e.table && (
        <details className="lib-block"><summary>By level</summary>
          <div className="lib-table"><table><thead><tr>{e.table.head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>{e.table.rows.map((r) => <tr key={r[0]}>{r.map((x, i) => <td key={i}>{x}</td>)}</tr>)}</tbody></table></div>
        </details>
      )}
      {e.blocks.map((b, i) => (fold && b.head
        ? <details key={i} className="lib-block"><summary>{b.head}</summary><p className="rule-text">{b.text}</p></details>
        : <p key={i} className="rule-text">{b.head && <b>{b.head}. </b>}{b.text}</p>))}
      {!e.blocks.length && !e.facts.length && <p className="hint">No text.</p>}
    </>
  );
}
