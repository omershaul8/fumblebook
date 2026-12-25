import { useEffect, useMemo, useRef, useState } from 'react';
import { catalog, itemQuestions, srdItem, type CatalogGroup, type ItemPick } from '../lib/items';
import { SRD } from '../lib/srd';
import type { Character, ItemKind } from '../lib/types';
import { NumInput } from './fields';
import { ItemFacts } from './ItemCard';
import { BookTag, SourceFilter } from './library/BookTag';
import { scrimClose } from './outside';
import { useBack } from './back';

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

/** Bottom sheet: search the rules items, tap one to read its page and add it from there, or start a custom item. */
export function AddItemSheet(props: { c: Character; onPick: (srdId: string, pick: ItemPick, qty: number) => void; onCustom: () => void; onClose: () => void }) {
  const { c, onClose } = props;
  const list = useMemo(() => catalog(SRD[c.edition]), [c.edition]);
  const filters = FILTERS.filter((f) => f.key !== 'magic' || list.some((e) => e.group === 'magic'));
  const [book, setBook] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<CatalogGroup | 'all'>('all');
  const [magic, setMagic] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  const [rows, setRows] = useState(PAGE);
  /** The item whose page is open, with the weapon, armor or damage type picked so far. */
  const [viewing, setViewing] = useState<{ id: string; pick: ItemPick } | null>(null);
  const listRef = useRef<HTMLUListElement>(null);

  useBack(() => { if (viewing) setViewing(null); else onClose(); });
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { if (viewing) setViewing(null); else onClose(); } };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [onClose, viewing]);

  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const kinds = filter === 'magic' ? MAGIC.find((m) => m.label === magic)?.kinds : undefined;
  const shown = useMemo(() => {
    const pool = list.filter((e) => (filter === 'all' || e.group === filter) && (book === null || (e.book ?? '') === book) && (!kinds || kinds.includes(e.kind ?? 'other')));
    const inName = (e: (typeof list)[number]) => words.every((w) => e.name.toLowerCase().includes(w));
    // "+1 longsword" also finds Weapon +1, after the items with the words in their name.
    return [...pool.filter(inName), ...(words.length ? pool.filter((e) => e.also && !inName(e) && words.every((w) => `${e.name} ${e.also}`.toLowerCase().includes(w))) : [])];
  }, [list, filter, book, magic, words.join(' ')]);
  useEffect(() => { setRows(PAGE); listRef.current?.scrollTo(0, 0); }, [shown]);

  const open = (id: string) => {
    // Searching for "+1 longsword" already answers which weapon.
    const said = itemQuestions(SRD[c.edition], id).find((x) => x.key === 'base')?.options.find((o) => words.some((w) => o.name.toLowerCase() === w));
    setViewing({ id, pick: said ? { base: said.id } : {} });
  };

  return (<>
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
              <button type="button" className="cat-row" aria-haspopup="dialog" onClick={() => open(e.id)}>
                <span className="grow"><span className="cat-name">{e.name}</span><small>{e.group === 'pack' ? 'Pack: adds what is inside' : e.detail}</small></span>
                <BookTag book={e.book} />
                {e.cost && <span className="tag gold">{e.cost.toLowerCase()}</span>}
                {e.weight > 0 && <span className="tag">{e.weight} lb</span>}
              </button>
            </li>
          ))}
        </ul>
        <p className="hint">{added ? `Added ${added}.` : `Tap one to read it and add it (${c.edition} list).`}</p>
        <button type="button" className="add wide" onClick={props.onCustom}>+ Custom item (not in the rules)</button>
      </div>
    </div>
    {viewing && (
      <ItemPage c={c} id={viewing.id} pick={viewing.pick} onChange={(pick) => setViewing({ id: viewing.id, pick })} onClose={() => setViewing(null)}
        onAdd={(qty, name) => { props.onPick(viewing.id, viewing.pick, qty); setAdded(qty > 1 ? `${qty} × ${name}` : name); setViewing(null); }} />
    )}
  </>);
}

/** A rules item's page before it's in the bag: what it does, "Which weapon?" for magic items that can be several, and Add. */
function ItemPage(props: { c: Character; id: string; pick: ItemPick; onChange: (p: ItemPick) => void; onAdd: (qty: number, name: string) => void; onClose: () => void }) {
  const { c, id, pick } = props;
  const srd = SRD[c.edition];
  const [qty, setQty] = useState(1);
  const item = srdItem(srd, id, 1, pick);
  if (!item) return null;
  const inside = srd.gear.find((g) => g.id === id)?.contents ?? [];
  const asks = itemQuestions(srd, id);
  const missing = asks.filter((a) => !pick[a.key]);
  return (
    <div className="overlay over-sheet" {...scrimClose(props.onClose)}>
      <div className="item-card" role="dialog" aria-modal="true" aria-label={item.name}>
        <header className="row">
          <h3 className="grow item-title">{item.name}{item.magicBonus ? ` +${item.magicBonus}` : ''}</h3>
          <button type="button" className="mini" onClick={props.onClose} aria-label="Close">×</button>
        </header>
        <ItemFacts c={c} item={{ ...item, id: 'preview' }}>
          {item.charges && <p className="small">Charges {item.charges.max}{item.charges.when !== 'never' && <small className="muted"> · regains {item.charges.regain === 'all' ? 'all' : item.charges.regain} at {item.charges.when}</small>}</p>}
          {inside.length > 0 && (
            <div><small className="muted">Adds what is inside:</small>
              <ul className="pack-list">{inside.map((p) => <li key={p.id}>{srd.gear.find((g) => g.id === p.id)?.name ?? p.id}{p.qty > 1 ? ` × ${p.qty}` : ''}</li>)}</ul></div>
          )}
        </ItemFacts>
        {asks.length > 0 && (
          <div className="cat-ask">
            {asks.map((a) => (
              <div key={a.key}>
                <small>{a.label}</small>
                <div className="row wrap filter-chips">
                  {a.options.map((o) => (
                    <button key={o.id} type="button" className={pick[a.key] === o.id ? 'chip on' : 'chip'} aria-pressed={pick[a.key] === o.id} onClick={() => props.onChange({ ...pick, [a.key]: o.id })}>{o.name}</button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
        <div className="row item-add">
          <label className="small">Quantity <NumInput value={qty} min={1} width={48} label="Quantity" onChange={(v) => setQty(Math.max(1, v))} /></label>
          <span className="grow" />
          <button type="button" className="primary" disabled={missing.length > 0} onClick={() => props.onAdd(qty, item.name)}>{missing.length ? 'Pick one above' : 'Add to bag'}</button>
        </div>
      </div>
    </div>
  );
}
