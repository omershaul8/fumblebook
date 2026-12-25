import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { byBook } from '../library/BookTag';
import { useBack } from '../back';

/** Pick one card from a list; the chosen card shows its details underneath. */
export function CardChoice<T extends { id: string; name: string; book?: string }>(props: {
  items: T[];
  selected: string | null;
  onSelect: (id: string) => void;
  sub?: (item: T) => React.ReactNode;
}) {
  const groups = byBook(props.items, (x) => x.book);
  const grid = (items: T[]) => (
    <div className="choice-grid">
      {items.map((it) => (
        <button key={it.id} type="button" className={props.selected === it.id ? 'choice on' : 'choice'} onClick={() => props.onSelect(it.id)} aria-pressed={props.selected === it.id}>
          <b>{it.name}</b>
          {props.sub && <small>{props.sub(it)}</small>}
        </button>
      ))}
    </div>
  );
  // With books on the shelf, the cards stand under the name of their book.
  return groups.length < 2 ? grid(props.items) : <>{groups.map((g) => <div key={g.book} className="by-book"><h4>{g.name}</h4>{grid(g.items)}</div>)}</>;
}

/** Pick up to `count` options shown as chips. */
export function ChipPick(props: {
  label: string;
  count: number;
  options: string[];
  selected: string[];
  onChange: (next: string[]) => void;
  name?: (o: string) => string;
  hint?: string;
  detail?: (o: string) => React.ReactNode;
  /** The Library book an option comes from; options then stand under their book's name. */
  book?: (o: string) => string | undefined;
  /** A heading per option instead, such as Skills and Tools; the options come in that order. */
  heading?: (o: string) => string;
}) {
  const { count, options, selected, onChange } = props;
  const valid = selected.filter((s) => options.includes(s));
  const [open, setOpen] = useState<string | null>(null);
  const toggle = (o: string) => {
    if (valid.includes(o)) onChange(valid.filter((x) => x !== o));
    else if (count === 1) onChange([o]);
    else if (valid.length < count) onChange([...valid, o]);
  };
  // Once everything is picked the rest fades. With one pick a faded option can still be tapped, to change your mind.
  const full = valid.length >= count;
  const headed = (h: (o: string) => string) => [...new Set(options.map(h))].map((name) => ({ book: name, name, items: options.filter((o) => h(o) === name) }));
  return (
    <div className="pick">
      <div className="pick-head">
        <b>{props.label}</b>
        <span className={valid.length === Math.min(count, options.length) ? 'count done' : 'count'}>{valid.length} / {Math.min(count, options.length)}</span>
      </div>
      {props.hint && <p className="hint">{props.hint}</p>}
      {(props.heading ? headed(props.heading) : byBook(options, (o) => props.book?.(o))).map((g, _i, all) => (
      <div key={g.book} className="chips-wrap">
        {all.length > 1 && <h4 className="chips-book">{g.name}</h4>}
        {g.items.map((o) => {
          const on = valid.includes(o);
          return (
            <span key={o} className="chip-wrap">
              <button type="button" className={on ? 'chip on' : full ? 'chip rest' : 'chip'} disabled={!on && full && count !== 1} onClick={() => toggle(o)} aria-pressed={on}>
                {props.name ? props.name(o) : o}
              </button>
              {props.detail && <button type="button" className="info" aria-label={`About ${props.name ? props.name(o) : o}`} onClick={() => setOpen(open === o ? null : o)}>i</button>}
            </span>
          );
        })}
      </div>
      ))}
      {open && props.detail && <InfoPop title={props.name ? props.name(open) : open} onClose={() => setOpen(null)}>{props.detail(open)}</InfoPop>}
    </div>
  );
}

/** A feature or trait with its rules text folded away. */
export function Rule(props: { name: string; desc: string }) {
  if (!props.desc) return <li><b>{props.name}</b></li>;
  return (
    <li>
      <details>
        <summary><b>{props.name}</b></summary>
        <p className="rule-text">{props.desc}</p>
      </details>
    </li>
  );
}

/** A centred pop-up card over a dimmed page. Tapping outside (or Escape, or ×) closes it without touching what's under it. */
export function InfoPop({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useBack(onClose);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [onClose]);
  const outside = (e: React.SyntheticEvent) => { if (e.target === e.currentTarget) { e.preventDefault(); e.stopPropagation(); onClose(); } };
  return createPortal(
    <div className="scrim info-scrim" onClick={outside}>
      <div className="info-pop" role="dialog" aria-modal="true" aria-label={title}>
        <div className="row"><h3 className="grow">{title}</h3><button type="button" className="mini" aria-label="Close" onClick={onClose}>×</button></div>
        <div className="info-body">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
