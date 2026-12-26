import { Icon } from '../icons';
import { useEffect, useRef, useState } from 'react';
import { CAT_NAMES, groupNotes, newNote, NOTE_CATS, noteDate, preview, type Note, type NoteCat } from '../../lib/notes';
import { currentLook } from '../appLook';
import type { TabProps } from '../types';
import { useBack } from '../back';

const isEmpty = (n: Note) => !n.title.trim() && !n.text.trim();

export function NotesTab({ c, edit }: TabProps) {
  const journal = c.journal ?? [];
  const [openId, setOpenId] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [folded, setFolded] = useState<Set<NoteCat>>(new Set());
  const top = useRef<HTMLDivElement>(null);
  const open = journal.find((n) => n.id === openId);

  const add = (cat: NoteCat) => {
    const n = newNote(cat, journal);
    edit((d) => { d.journal = [...(d.journal ?? []), n]; });
    setOpenId(n.id);
  };
  const close = () => {
    // A note left with no title and no text is dropped.
    if (open && isEmpty(open)) edit((d) => { d.journal = (d.journal ?? []).filter((x) => x.id !== open.id); });
    setOpenId(null);
  };
  // Opening or closing a note starts at its top. Not when the page itself is opened: scrolling while it turns
  // pushed the whole leaf sideways.
  const shownId = useRef(openId);
  useEffect(() => {
    if (shownId.current === openId) return;
    shownId.current = openId;
    if (currentLook() === 'pages') top.current?.closest('.sheet')?.scrollTo?.({ top: 0 });
    else top.current?.scrollIntoView?.({ block: 'start' });
  }, [openId]);

  if (open) return <div ref={top} className="notes-anchor"><NoteEditor note={open} journal={journal} edit={edit} onClose={close} /></div>;

  const { pinned, groups } = groupNotes(journal, q);
  const toggle = (cat: NoteCat) => setFolded((f) => { const n = new Set(f); if (n.has(cat)) n.delete(cat); else n.add(cat); return n; });
  const card = (n: Note) => (
    <li key={n.id}>
      <div className={['note-card', n.pinned ? 'pin' : '', n.done ? 'done' : ''].join(' ')}>
        {n.cat === 'quest' && (
          <button type="button" className={n.done ? 'quest-tick on' : 'quest-tick'} role="checkbox" aria-checked={!!n.done} aria-label={`${n.title || 'Quest'} done`}
            onClick={() => edit((d) => { const x = d.journal?.find((y) => y.id === n.id); if (x) { x.done = !x.done; x.updatedAt = Date.now(); } })} />
        )}
        <button type="button" className="note-open" onClick={() => setOpenId(n.id)}>
          <span className="row"><b className="grow">{n.pinned && <span className="note-pin" role="img" aria-label="Pinned"><Icon name="pin" size={15} /></span>}{n.title || 'Untitled'}</b><small className="muted">{noteDate(n.updatedAt)}</small></span>
          {n.pinned && <span className={`note-cat cat-${n.cat}`}>{CAT_NAMES[n.cat].one}</span>}
          {preview(n) && <span className="note-prev">{preview(n)}</span>}
        </button>
      </div>
    </li>
  );

  return (
    <div ref={top} className="notes-anchor">
      <section className="card notes">
        <div className="card-head"><h3>Notes</h3><button type="button" className="chip add" onClick={() => add('other')}>+ Note</button></div>
        {journal.length > 0 && <input className="search" type="search" placeholder="Search notes" aria-label="Search notes" value={q} onChange={(e) => setQ(e.target.value)} />}
        {journal.length === 0 && <p className="hint">Keep your backstory, session logs, quests, NPCs and places here. Tap + Note, or + next to a category below.</p>}
        {q && !pinned.length && !groups.length && <p className="hint">No notes match “{q}”.</p>}
        {pinned.length > 0 && <ul className="plain">{pinned.map(card)}</ul>}
        {groups.map(({ cat, notes }) => {
          const shut = folded.has(cat) && !q;
          const open = notes.filter((n) => !n.done).length;
          return (
            <div key={cat} className="note-group">
              <div className="note-head">
                <button type="button" className="note-fold" aria-expanded={!shut} onClick={() => toggle(cat)}>
                  <span className={`note-cat cat-${cat}`}>{CAT_NAMES[cat].many}</span>
                  <span className="muted small">{cat === 'quest' ? `${open} open${notes.length > open ? ` · ${notes.length - open} done` : ''}` : notes.length}</span>
                  <span className="grow" />
                  <span className="muted">{shut ? '▸' : '▾'}</span>
                </button>
                <button type="button" className="mini" aria-label={`New ${CAT_NAMES[cat].one} note`} onClick={() => add(cat)}>+</button>
              </div>
              {!shut && <ul className="plain">{notes.map(card)}</ul>}
            </div>
          );
        })}
        {!q && journal.length > 0 && (
          <div className="row wrap note-new">
            <span className="muted small">New:</span>
            {NOTE_CATS.filter((cat) => !groups.some((g) => g.cat === cat)).map((cat) => (
              <button key={cat} type="button" className="chip" onClick={() => add(cat)}>+ {CAT_NAMES[cat].one}</button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function NoteEditor({ note, journal, edit, onClose }: { note: Note; journal: Note[]; edit: TabProps['edit']; onClose: () => void }) {
  const [confirm, setConfirm] = useState(false);
  useBack(onClose);
  const text = useRef<HTMLTextAreaElement>(null);
  const change = (fn: (n: Note) => void) => edit((d) => { const n = d.journal?.find((x) => x.id === note.id); if (n) { fn(n); n.updatedAt = Date.now(); } });
  // Grow the text box with its content.
  useEffect(() => {
    const t = text.current;
    if (!t) return;
    t.style.height = 'auto';
    t.style.height = `${Math.max(260, t.scrollHeight + 4)}px`;
  }, [note.text]);
  // Long titles take as many lines as they need.
  const title = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const t = title.current;
    if (!t) return;
    t.style.height = 'auto';
    t.style.height = `${t.scrollHeight + t.offsetHeight - t.clientHeight}px`;
  }, [note.title]);
  const pickCat = (cat: NoteCat) => change((n) => {
    n.cat = cat;
    if (cat === 'session' && !n.title.trim()) n.title = newNote('session', journal.filter((x) => x.id !== n.id)).title;
    if (cat !== 'quest') delete n.done;
  });

  return (
    <section className="card note-editor">
      <div className="row">
        <button type="button" className="ghost back-link" onClick={onClose}>‹ Notes</button>
        <span className="grow" />
        <button type="button" className={note.pinned ? 'icon-btn on' : 'icon-btn'} aria-pressed={note.pinned} aria-label={note.pinned ? 'Unpin' : 'Pin to top'} title={note.pinned ? 'Unpin' : 'Pin to top'} onClick={() => change((n) => { n.pinned = !n.pinned; })}><Icon name="pin" /></button>
        {confirm ? (
          <>
            <button type="button" className="danger" onClick={() => { edit((d) => { d.journal = (d.journal ?? []).filter((x) => x.id !== note.id); }); onClose(); }}>Delete</button>
            <button type="button" className="ghost" onClick={() => setConfirm(false)}>Keep</button>
          </>
        ) : <button type="button" className="icon-btn" aria-label="Delete note" title="Delete" onClick={() => setConfirm(true)}><Icon name="trash" /></button>}
      </div>
      <textarea ref={title} className="note-title" rows={1} value={note.title} placeholder="Title" aria-label="Title" enterKeyHint="done"
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } }}
        onChange={(e) => change((n) => { n.title = e.target.value.replace(/\s*\n\s*/g, ' '); })} />
      <div className="row wrap filter-chips" role="radiogroup" aria-label="Category">
        {NOTE_CATS.map((cat) => (
          <button key={cat} type="button" role="radio" aria-checked={note.cat === cat} className={note.cat === cat ? `chip on cat-chip cat-${cat}` : 'chip'} onClick={() => pickCat(cat)}>{CAT_NAMES[cat].one}</button>
        ))}
      </div>
      {note.cat === 'quest' && (
        <button type="button" role="switch" aria-checked={!!note.done} className="toggle-row" onClick={() => change((n) => { n.done = !n.done; })}>
          <span className={note.done ? 'toggle on' : 'toggle'} /><span>Quest done</span>
        </button>
      )}
      <textarea ref={text} className="note-text" value={note.text} placeholder="Write here…" aria-label="Note text" onChange={(e) => change((n) => { n.text = e.target.value; })} />
      <p className="muted small">Saved as you type · changed {noteDate(note.updatedAt)}, {new Date(note.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</p>
    </section>
  );
}
