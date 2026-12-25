import { useEffect, useMemo, useState } from 'react';
import { classIds, findSpells, hasSpell, LEVEL_LABEL, shortTime, spellLine, srdSpell } from '../../lib/spells';
import { SRD, type SrdSpell } from '../../lib/srd';
import type { Character } from '../../lib/types';
import { BookTag, SourceFilter } from '../library/BookTag';
import { scrimClose } from '../outside';
import { SpellFacts } from './SpellCard';
import { useBack } from '../back';

/** Bottom sheet: search the rules spells, tap one to read its page and add it from there, or start a custom spell. */
export function AddSpellSheet(props: { c: Character; onPick: (srdId: string) => void; onCustom: () => void; onClose: () => void }) {
  const { c, onClose } = props;
  const srd = SRD[c.edition];
  const mine = classIds(c);
  const className = c.classes.map((k) => k.name.trim()).filter(Boolean).join(' / ');
  const [q, setQ] = useState('');
  const [level, setLevel] = useState<number | null>(null);
  const [mineOnly, setMineOnly] = useState(mine.some((k) => srd.spells.some((s) => s.classes.includes(k))));
  const [book, setBook] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  /** The spell whose page is open. */
  const [viewing, setViewing] = useState<SrdSpell | null>(null);
  const shown = useMemo(() => findSpells(srd, c, { q, level, mineOnly, book }), [srd, c, q, level, mineOnly, book]);

  useBack(() => { if (viewing) setViewing(null); else onClose(); });
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { if (viewing) setViewing(null); else onClose(); } };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [onClose, viewing]);

  return (<>
    <div className="scrim" {...scrimClose(onClose)}>
      <div className="pad add-sheet" role="dialog" aria-modal="true" aria-label="Add spell">
        <div className="grab" />
        <div className="row"><h3 className="grow sheet-title">Add spell</h3><button type="button" className="mini" onClick={onClose} aria-label="Close">×</button></div>
        <input className="search" type="search" placeholder="Search spells" aria-label="Search spells" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="row wrap filter-chips">
          <button type="button" className={level === null ? 'chip on' : 'chip'} onClick={() => setLevel(null)}>All</button>
          {LEVEL_LABEL.map((l, i) => (
            <button key={l} type="button" className={level === i ? 'chip on' : 'chip'} onClick={() => setLevel(i)}>{i === 0 ? 'Cantrip' : i}</button>
          ))}
        </div>
        {className && (
          <button type="button" role="switch" aria-checked={mineOnly} className="toggle-row" onClick={() => setMineOnly(!mineOnly)}>
            <span className={mineOnly ? 'toggle on' : 'toggle'} /><span>Only {className} spells</span>
          </button>
        )}
        <SourceFilter edition={c.edition} value={book} onChange={setBook} />
        <ul className="catalog">
          {shown.length === 0 && <li className="hint">Nothing matches. Make it a custom spell below.</li>}
          {shown.map((s) => {
            const known = hasSpell(c, s.id);
            return (
              <li key={s.id}>
                <button type="button" className={known ? 'cat-row known' : 'cat-row'} aria-haspopup="dialog" onClick={() => setViewing(s)}>
                  <span className="grow"><span className="cat-name">{s.name}</span><small>{spellLine(s, c.edition)} · {shortTime(s.castingTime)} · {s.range}</small></span>
                  <BookTag book={s.book} />
                  {s.concentration && <span className="tag" title="Concentration">C</span>}
                  {s.ritual && <span className="tag" title="Ritual">R</span>}
                  {known && <span className="tag teal">Known</span>}
                </button>
              </li>
            );
          })}
        </ul>
        <p className="hint">{added ? `Added ${added}.` : `Tap one to read it and add it (${c.edition} list).`}</p>
        <button type="button" className="add wide" onClick={props.onCustom}>+ Custom spell (not in the rules)</button>
      </div>
    </div>
    {viewing && (
      <SpellPage c={c} spell={viewing} onClose={() => setViewing(null)} onAdd={() => { props.onPick(viewing.id); setAdded(viewing.name); setViewing(null); }} />
    )}
  </>);
}

/** A rules spell's page before it's on the sheet: its full text and Add. */
function SpellPage(props: { c: Character; spell: SrdSpell; onAdd: () => void; onClose: () => void }) {
  const { c, spell } = props;
  const known = hasSpell(c, spell.id);
  return (
    <div className="overlay over-sheet" {...scrimClose(props.onClose)}>
      <div className="item-card" role="dialog" aria-modal="true" aria-label={spell.name}>
        <header className="row">
          <h3 className="grow item-title">{spell.name}</h3>
          <button type="button" className="mini" onClick={props.onClose} aria-label="Close">×</button>
        </header>
        <SpellFacts c={c} spell={{ ...srdSpell(spell), id: 'preview' }} />
        <div className="row item-add">
          <span className="grow" />
          <button type="button" className="primary" disabled={known} onClick={props.onAdd}>{known ? 'Already known' : 'Add spell'}</button>
        </div>
      </div>
    </div>
  );
}
