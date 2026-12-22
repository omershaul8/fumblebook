import { useEffect, useMemo, useState } from 'react';
import { catalog, type CatalogGroup } from '../lib/items';
import { SRD } from '../lib/srd';
import type { Character } from '../lib/types';
import { BookTag, SourceFilter } from './library/BookTag';
import { scrimClose } from './outside';

const FILTERS: { key: CatalogGroup | 'all'; label: string }[] = [
  { key: 'all', label: 'All' }, { key: 'weapon', label: 'Weapons' }, { key: 'armor', label: 'Armor' }, { key: 'gear', label: 'Gear' },
  { key: 'tool', label: 'Tools' }, { key: 'ammunition', label: 'Ammo' }, { key: 'focus', label: 'Focus' }, { key: 'pack', label: 'Packs' }, { key: 'magic', label: 'Magic' },
];

/** Bottom sheet: search the rules items and add one, or start a custom item. */
export function AddItemSheet(props: { c: Character; onPick: (srdId: string) => void; onCustom: () => void; onClose: () => void }) {
  const { c, onClose } = props;
  const list = useMemo(() => catalog(SRD[c.edition]), [c.edition]);
  const filters = FILTERS.filter((f) => f.key !== 'magic' || list.some((e) => e.group === 'magic'));
  const [book, setBook] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<CatalogGroup | 'all'>('all');
  const [added, setAdded] = useState<string | null>(null);

  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [onClose]);

  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = list.filter((e) => (filter === 'all' || e.group === filter) && (book === null || (e.book ?? '') === book) && words.every((w) => e.name.toLowerCase().includes(w)));

  return (
    <div className="scrim" {...scrimClose(onClose)}>
      <div className="pad add-sheet" role="dialog" aria-modal="true" aria-label="Add item">
        <div className="grab" />
        <div className="row"><h3 className="grow sheet-title">Add item</h3><button type="button" className="mini" onClick={onClose} aria-label="Close">×</button></div>
        <input className="search" type="search" placeholder="Search items" aria-label="Search items" value={q} autoFocus onChange={(e) => setQ(e.target.value)} />
        <div className="row wrap filter-chips">
          {filters.map((f) => (
            <button key={f.key} type="button" className={filter === f.key ? 'chip on' : 'chip'} onClick={() => setFilter(f.key)}>{f.label}</button>
          ))}
        </div>
        <SourceFilter edition={c.edition} value={book} onChange={setBook} />
        <ul className="catalog">
          {shown.length === 0 && <li className="hint">Nothing matches. Make it a custom item below.</li>}
          {shown.map((e) => (
            <li key={e.id}>
              <button type="button" className="cat-row" onClick={() => { props.onPick(e.id); setAdded(e.name); }}>
                <span className="grow"><span className="cat-name">{e.name}</span><small>{e.group === 'pack' ? 'Pack: adds what is inside' : e.detail}</small></span>
                <BookTag book={e.book} />
                {e.cost && <span className="tag gold">{e.cost.toLowerCase()}</span>}
                <span className="tag">{e.weight} lb</span>
              </button>
            </li>
          ))}
        </ul>
        <p className="hint">{added ? `Added ${added}. Tap another to add more.` : `Tap one to add it with all its rules (${c.edition} list).`}</p>
        <button type="button" className="add wide" onClick={props.onCustom}>+ Custom item (not in the rules)</button>
      </div>
    </div>
  );
}
