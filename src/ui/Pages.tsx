import { useLayoutEffect, useRef, useState, type ReactNode, type TouchEvent } from 'react';
import { TextInput } from './fields';
import { currentLook } from './appLook';
import { Floating } from './outside';
import { useBack } from './back';

/**
 * Pieces used by the Turning Pages look: hand-drawn ink filters, the illuminated name,
 * the running head and the page turner at the foot of each page.
 */

/** SVG filters that make CSS borders look hand-drawn (used from pages.css as url(#ink-rough)). */
export function InkFilters() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden focusable="false">
      <filter id="ink-rough"><feTurbulence type="fractalNoise" baseFrequency=".035" numOctaves="2" seed="3" /><feDisplacementMap in="SourceGraphic" scale="3" /></filter>
      <filter id="ink-rough2"><feTurbulence type="fractalNoise" baseFrequency=".05" numOctaves="2" seed="9" /><feDisplacementMap in="SourceGraphic" scale="2.2" /></filter>
    </svg>
  );
}

const NAME_MAX = 31;
const NAME_MAX_PLAIN = 27;
const NAME_MIN = 14.5;

/** A word too long for any line breaks with a hyphen in its middle, not wherever the line ends. */
const breakable = (name: string) => name.replace(/\p{L}{14,}/gu, (w) => `${w.slice(0, Math.ceil(w.length / 2))}\u00ad${w.slice(Math.ceil(w.length / 2))}`);

/**
 * Sizes the name so that every word fits on one line, beside the big initial if it can: letters differ a lot in
 * width ("w" and "m" against "i"), so the words are measured instead of counting letters.
 */
function useNameSize(name: string) {
  const ref = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      const pen = document.createElement('canvas').getContext('2d');
      const initial = el.querySelector<HTMLElement>('.initial');
      if (!pen || !el.clientWidth) return;
      const look = getComputedStyle(el);
      pen.font = `${look.fontWeight} 100px ${look.fontFamily}`;
      const widest = Math.max(1, ...(initial ? name.slice(1) : name).split(/\s+/).map((w) => pen.measureText(w).width));
      const room = el.clientWidth - (initial ? initial.offsetWidth + 7 : 0);
      el.style.fontSize = `${Math.max(NAME_MIN, Math.min(initial ? NAME_MAX : NAME_MAX_PLAIN, Math.floor((room * 1000) / widest) / 10))}px`;
    };
    fit();
    const seen = new ResizeObserver(fit);
    seen.observe(el);
    let live = true;
    void document.fonts?.ready.then(() => { if (live) fit(); });
    return () => { live = false; seen.disconnect(); };
  }, [name]);
  return ref;
}

/** The character's name, on as many lines as it needs; tap to edit. In Turning Pages it has an illuminated first letter. */
export function NameField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [editing, setEditing] = useState(false);
  const name = value.trim();
  const nameRef = useNameSize(editing ? '' : name);
  const pages = currentLook() === 'pages';
  if (editing || !name) {
    return (
      <span onBlur={() => setEditing(false)} className="name-wrap">
        <TextInput className="name" value={value} onChange={onChange} label="Name" autoFocus={editing} />
      </span>
    );
  }
  return (
    <button ref={nameRef} type="button" className="name-view" onClick={() => setEditing(true)} aria-label={`Name: ${name}. Tap to edit.`}>
      {pages ? <><span className="initial" aria-hidden>{name[0]}</span>{breakable(name).slice(1)}</> : breakable(name)}
    </button>
  );
}

const ROMAN = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x'];
export const roman = (n: number) => ROMAN[n] ?? String(n + 1);

/** Running head at the top of the page: back to the shelf on the left, the chapter on the right. */
export function RunningHead({ chapter, onBack, tabs, tab, onPick }: {
  chapter: string; onBack: () => void;
  tabs?: { id: string; name: string }[]; tab?: string; onPick?: (id: string, dir: 1 | -1) => void;
}) {
  const [open, setOpen] = useState(false);
  useBack(() => setOpen(false), open);
  const i = tabs ? tabs.findIndex((t) => t.id === tab) : -1;
  return (
    <div className="running-head">
      <button type="button" className="back" onClick={onBack}>‹ the shelf</button>
      {tabs && onPick ? (
        <button type="button" className="chapter" aria-expanded={open} onClick={() => setOpen((v) => !v)}>{chapter} <small aria-hidden>▾</small></button>
      ) : <span>{chapter}</span>}
      {open && tabs && onPick && (
        <>
          <div className="slip-dim" onClick={() => setOpen(false)} />
          <div className="contents slip" role="menu">
            <b>Contents</b>
            {tabs.map((t, k) => (
              <button key={t.id} type="button" role="menuitem" className={t.id === tab ? 'on' : ''} onClick={() => { setOpen(false); onPick(t.id, k < i ? -1 : 1); }}>
                <span>{t.name}</span><i /><em>{roman(k)}</em>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/** Foot of the page: turn back, the page number (tap for contents), turn forward. */
export function PageTurner({ tabs, tab, onPick, extra }: { tabs: { id: string; name: string }[]; tab: string; onPick: (id: string, dir: 1 | -1) => void; extra?: ReactNode }) {
  const [contents, setContents] = useState(false);
  const i = tabs.findIndex((t) => t.id === tab);
  const prev = tabs[i - 1];
  const next = tabs[i + 1];
  return (
    <nav className="page-turner" aria-label="Pages">
      {contents && (
        <Floating className="contents" role="menu" onClose={() => setContents(false)} keep=".folio">
          <b>Contents</b>
          {tabs.map((t, k) => (
            <button key={t.id} type="button" role="menuitem" className={t.id === tab ? 'on' : ''} onClick={() => { setContents(false); onPick(t.id, k < i ? -1 : 1); }}>
              <span>{t.name}</span><i /><em>{roman(k)}</em>
            </button>
          ))}
        </Floating>
      )}
      <button type="button" className="turn" disabled={!prev} onClick={() => prev && onPick(prev.id, -1)} aria-label={prev ? `Previous page: ${prev.name}` : 'First page'}>☜</button>
      <button type="button" className="folio" onClick={() => setContents((v) => !v)} aria-expanded={contents} aria-label={`Page ${i + 1}: ${tabs[i]?.name}. Tap for contents.`}>— {roman(i)} —</button>
      <button type="button" className="turn" disabled={!next} onClick={() => next && onPick(next.id, 1)} aria-label={next ? `Next page: ${next.name}` : 'Last page'}>☞</button>
      {extra}
    </nav>
  );
}

/** Horizontal swipe on the page body turns the page. Ignores mostly-vertical drags and drags that start on inputs. */
export function useSwipe(onTurn: (dir: 1 | -1) => void) {
  const start = useRef<{ x: number; y: number; t: number } | null>(null);
  return {
    onTouchStart: (e: TouchEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest('input, textarea, select, [data-noswipe], .scrim, .overlay, .popover, .contents, .slip-dim')) { start.current = null; return; }
      const p = e.touches[0];
      start.current = { x: p.clientX, y: p.clientY, t: Date.now() };
    },
    onTouchEnd: (e: TouchEvent) => {
      const s = start.current;
      start.current = null;
      if (!s) return;
      const p = e.changedTouches[0];
      const dx = p.clientX - s.x;
      const dy = p.clientY - s.y;
      if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.8 && Date.now() - s.t < 700) onTurn(dx < 0 ? 1 : -1);
    },
  };
}
