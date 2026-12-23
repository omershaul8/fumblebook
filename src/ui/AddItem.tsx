import { useEffect, useMemo, useRef, useState } from 'react';
import { catalog, itemQuestions, type CatalogGroup, type ItemPick } from '../lib/items';
import { SRD } from '../lib/srd';
import type { Character, ItemKind } from '../lib/types';
import { BookTag, SourceFilter } from './library/BookTag';
import { scrimClose } from './outside';

const FILTERS: { key: CatalogGroup | 'all'; label: string }[] = [
  { key: 'all', label: 'All' }, { key: 'weapon', label: 'Weapons' }, { key: 'armor', label: 'Armor' }, { key: 'gear', label: 'Gear' },
  { key: 'tool', label: 'Tools' }, { key: 'ammunition', label: 'Ammo' }, { key: 'focus', label: 'Focus' }, { key: 'pack', label: 'Packs' }, { key: 'magic', label: 'Magic' },
];

/** Under "Magic": one kind at a time. */
const MAGIC: { label: string; kinds: ItemKind[] }[] = [
  { label: 'Weapons', kinds: ['weapon', 'ammunition'] }, { label: 'Armor', kinds: ['armor', 'shield'] }, { label: 'Potions', kinds: ['potion'] }, { label: 'Scrolls', kinds: ['scroll'] },
  { label: 'Rings', kinds: ['ring'] }, { label: 'Rods, staffs, wands', kinds: ['rod', 'staff', 'wand'] }, { label: 'Wondrous', kinds: ['wondrous', 'gear', 'tool', 'other'] },
];
/** Rows drawn at once; more come while scrolling, so the sheet opens fast with hundreds of items. */
const PAGE = 60;

/** Bottom sheet: search the rules items and add one, or start a custom item. */
export function AddItemSheet(props: { c: Character; onPick: (srdId: string, pick?: ItemPick) => void; onCustom: () => void; onClose: () => void }) {
  const { c, onClose } = props;
  const list = useMemo(() => catalog(SRD[c.edition]), [c.edition]);
  const filters = FILTERS.filter((f) => f.key !== 'magic' || list.some((e) => e.group === 'magic'));
  const [book, setBook] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<CatalogGroup | 'all'>('all');
  const [magic, setMagic] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  const [rows, setRows] = useState(PAGE);
  /** The magic item whose weapon, armor or damage type is being picked. */
  const [asking, setAsking] = useState<{ id: string; pick: ItemPick } | null>(null);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [onClose]);

  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const kinds = filter === 'magic' ? MAGIC.find((m) => m.label === magic)?.kinds : undefined;
  const shown = useMemo(() => {
    const pool = list.filter((e) => (filter === 'all' || e.group === filter) && (book === null || (e.book ?? '') === book) && (!kinds || kinds.includes(e.kind ?? 'other')));
    const inName = (e: (typeof list)[number]) => words.every((w) => e.name.toLowerCase().includes(w));
    // "+1 longsword" also finds Weapon +1, after the items with the words in their name.
    return [...pool.filter(inName), ...(words.length ? pool.filter((e) => e.also && !inName(e) && words.every((w) => `${e.name} ${e.also}`.toLowerCase().includes(w))) : [])];
  }, [list, filter, book, magic, words.join(' ')]);
  useEffect(() => { setRows(PAGE); setAsking(null); listRef.current?.scrollTo(0, 0); }, [shown]);

  const add = (id: string, name: string, pick?: ItemPick) => { props.onPick(id, pick); setAdded(name); setAsking(null); };
  const tap = (id: string, name: string) => {
    if (asking?.id === id) { setAsking(null); return; }
    const asks = itemQuestions(SRD[c.edition], id);
    if (!asks.length) { add(id, name); return; }
    // Searching for "+1 longsword" already answers which weapon.
    const said = asks.find((x) => x.key === 'base')?.options.find((o) => words.length > 0 && words.some((w) => o.name.toLowerCase() === w));
    setAsking({ id, pick: said ? { base: said.id } : {} });
  };

  return (
    <div className="scrim" {...scrimClose(onClose)}>
      <div className="pad add-sheet" role="dialog" aria-modal="true" aria-label="Add item">
        <div className="grab" />
        <div className="row"><h3 className="grow sheet-title">Add item</h3><button type="button" className="mini" onClick={onClose} aria-label="Close">×</button></div>
        <input className="search" type="search" placeholder="Search items" aria-label="Search items" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="row wrap filter-chips">
          {filters.map((f) => (
            <button key={f.key} type="button" className={filter === f.key ? 'chip on' : 'chip'} onClick={() => setFilter(f.key)}>{f.label}</button>
          ))}
        </div>
        {filter === 'magic' && (
          <div className="row wrap filter-chips sub-chips">
            {MAGIC.filter((m) => list.some((e) => e.group === 'magic' && m.kinds.includes(e.kind ?? 'other'))).map((m) => (
              <button key={m.label} type="button" className={magic === m.label ? 'chip on' : 'chip'} onClick={() => setMagic(magic === m.label ? null : m.label)}>{m.label}</button>
            ))}
          </div>
        )}
        <SourceFilter edition={c.edition} value={book} onChange={setBook} />
        <ul className="catalog" ref={listRef} onScroll={(e) => { const l = e.currentTarget; if (rows < shown.length && l.scrollTop + l.clientHeight > l.scrollHeight - 600) setRows(rows + PAGE); }}>
          {shown.length === 0 && <li className="hint">Nothing matches. Make it a custom item below.</li>}
          {shown.slice(0, rows).map((e) => (
            <li key={e.id}>
              <button type="button" className="cat-row" aria-expanded={asking?.id === e.id || undefined} onClick={() => tap(e.id, e.name)}>
                <span className="grow"><span className="cat-name">{e.name}</span><small>{e.group === 'pack' ? 'Pack: adds what is inside' : e.detail}</small></span>
                <BookTag book={e.book} />
                {e.cost && <span className="tag gold">{e.cost.toLowerCase()}</span>}
                {e.weight > 0 && <span className="tag">{e.weight} lb</span>}
              </button>
              {asking?.id === e.id && <Questions c={c} id={e.id} pick={asking.pick} onChange={(pick) => setAsking({ id: e.id, pick })} onAdd={(pick) => add(e.id, e.name, pick)} />}
            </li>
          ))}
        </ul>
        <p className="hint">{added ? `Added ${added}. Tap another to add more.` : `Tap one to add it with all its rules (${c.edition} list).`}</p>
        <button type="button" className="add wide" onClick={props.onCustom}>+ Custom item (not in the rules)</button>
      </div>
    </div>
  );
}

/** "Which weapon?" under a magic item that can be several: the item is added once everything is picked. */
function Questions(props: { c: Character; id: string; pick: ItemPick; onChange: (p: ItemPick) => void; onAdd: (p: ItemPick) => void }) {
  const asks = itemQuestions(SRD[props.c.edition], props.id);
  const ready = asks.every((a) => props.pick[a.key]);
  return (
    <div className="cat-ask">
      {asks.map((a) => (
        <div key={a.key}>
          <small>{a.label}</small>
          <div className="row wrap filter-chips">
            {a.options.map((o) => (
              <button key={o.id} type="button" className={props.pick[a.key] === o.id ? 'chip on' : 'chip'} aria-pressed={props.pick[a.key] === o.id} onClick={() => props.onChange({ ...props.pick, [a.key]: o.id })}>{o.name}</button>
            ))}
          </div>
        </div>
      ))}
      {ready && <button type="button" className="primary small-btn" onClick={() => props.onAdd(props.pick)}>Add to bag</button>}
    </div>
  );
}
