import { useMemo, useState } from 'react';
import guide from '../../../docs/book-format.md?raw';
import template from '../../data/template-book.json?raw';
import { bookFileText, describeEntry, KIND_ONE, kindCount, KINDS, parseJson, readBookFile, type Book, type BookFile, type Entry, type Kind, type Raw } from '../../lib/bookFile';
import { bookEntries, crossNotes, inFreeRules, libraryBooks, mergeBooks, saveLibrary } from '../../lib/library';
import { loadCharacters } from '../../lib/storage';
import { InfoPop } from '../create/parts';
import { FreeRules } from './FreeRules';
import { useBack } from '../back';

const inFrame = (() => { try { return window.self !== window.top; } catch { return true; } })();
const RULES = { '2014': '2014', '2024': '2024', both: '2014 and 2024' };
/** A colour for the spine that stays the same for each book. */
const spine = (id: string) => ({ ['--hue' as string]: String([...id].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) % 360, 7)) });

type View = { name: 'shelf' } | { name: 'free' } | { name: 'import' } | { name: 'text'; title: string; text: string; file: string; hint: string } | { name: 'check'; file: BookFile; from: string } | { name: 'book'; id: string };

/** Settings › Library: the shelf of imported books. */
export function Library({ onBack }: { onBack: () => void }) {
  const [books, setBooks] = useState<Book[]>(libraryBooks);
  const [view, setView] = useState<View>({ name: 'shelf' });
  const [kept, setKept] = useState(true);
  const [message, setMessage] = useState('');
  const show = (v: View) => { setView(v); window.scrollTo?.(0, 0); };
  const save = async (next: Book[], say = '') => {
    setBooks(next);
    setMessage(say);
    setKept(await saveLibrary(next));
  };
  useBack(() => show({ name: 'shelf' }), view.name !== 'shelf');
  const book = view.name === 'book' ? books.find((b) => b.id === view.id) : undefined;
  const title = view.name === 'free' ? 'The free rules' : view.name === 'check' ? 'Check the book' : view.name === 'import' ? 'Import a book' : view.name === 'text' ? view.title : book ? book.name : 'Library';

  return (
    <>
      <header className="topbar lib-top">
        <button type="button" className="back" onClick={() => (view.name === 'shelf' ? onBack() : show({ name: 'shelf' }))}>‹ {view.name === 'shelf' ? 'Settings' : 'Library'}</button>
        <h1>{title}</h1>
      </header>
      <div className="page library">
        {!kept && <p className="warn">This page can’t save to the browser here, so your books are gone when it closes.</p>}
        {view.name === 'shelf' || (view.name === 'book' && !book) ? (
          <>
            <p className="hint">Books of your own content. Switched-on books appear everywhere in the app.</p>
            {message && <p className="lib-said" role="status">{message}</p>}
            <ul className="shelf">
              <li>
                <button type="button" className="shelf-open" onClick={() => show({ name: 'free' })}><i className="spine free" aria-hidden /><span className="grow"><b>The free rules (SRD)</b><small>Built in · 2014 and 2024 · tap to read</small></span></button>
                <span className="tag">always on</span>
              </li>
              {books.map((b) => (
                <li key={b.id} className={b.on ? '' : 'off'}>
                  <button type="button" className="shelf-open" onClick={() => show({ name: 'book', id: b.id })}>
                    <i className="spine" style={spine(b.id)} aria-hidden />
                    <span className="grow"><b>{b.name}</b><small>{RULES[b.rules]} · {bookEntries(b).map((x) => kindCount(x.kind, x.list.length)).join(', ')}</small></span>
                  </button>
                  <button type="button" role="switch" aria-checked={b.on} aria-label={`Use ${b.name}`} className="toggle-row" onClick={() => save(books.map((x) => (x.id === b.id ? { ...x, on: !x.on } : x)))}><span className={b.on ? 'toggle on' : 'toggle'} /></button>
                </li>
              ))}
            </ul>
            <div className="row wrap">
              <button type="button" className="primary" onClick={() => show({ name: 'import' })}>+ Import a book</button>
              <button type="button" className="ghost" onClick={() => show({ name: 'text', title: 'Template', text: template, file: 'tidewrack-coast.json', hint: 'A small made-up book with one filled-in example of everything. Change the words, then import it.' })}>Get the template</button>
              <button type="button" className="ghost" onClick={() => show({ name: 'text', title: 'Format guide', text: guide, file: 'book-format.md', hint: 'Explains every field of a book file.' })}>Format guide</button>
            </div>
            <p className="hint">The template is a file with one filled-in example of everything. Copy an example, change the words, import it.</p>
          </>
        ) : view.name === 'free' ? (
          <FreeRules />
        ) : view.name === 'import' ? (
          <ImportView books={books} onRead={(file, from) => show({ name: 'check', file, from })} />
        ) : view.name === 'text' ? (
          <TextOut key={view.title} {...view} />
        ) : view.name === 'check' ? (
          <CheckView books={books} file={view.file} from={view.from} onFile={(file) => setView({ ...view, file })} onCancel={() => show({ name: 'shelf' })}
            onAdd={(next, n) => { save(next, `Added ${n} ${n === 1 ? 'entry' : 'entries'}. ${view.file.books.length === 1 ? 'The book is' : 'The books are'} switched on.`); show({ name: 'shelf' }); }} />
        ) : book ? (
          <BookView book={book} onSave={(b) => save(books.map((x) => (x.id === b.id ? b : x)))} onDelete={() => { save(books.filter((x) => x.id !== book.id), `Deleted ${book.name}.`); show({ name: 'shelf' }); }}
            onText={() => show({ name: 'text', title: 'Book file', text: textOf(book), file: `${book.id.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`, hint: `${book.name} as a file, to keep or share.` })} />
        ) : null}
      </div>
    </>
  );
}

const textOf = (b: Book): string => bookFileText({ credits: b.credits ?? [], books: [{ ...b, entries: bookEntries(b).flatMap(({ kind, list }) => list.map((raw) => ({ kind, raw }))) }] });

function ImportView({ books, onRead }: { books: Book[]; onRead: (f: BookFile, from: string) => void }) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const read = (t: string, from: string) => {
    try { onRead(readBookFile(t, books), from); } catch (e) { setError((e as Error).message); }
  };
  return (
    <>
      <p className="hint">Pick a book file (.json), or paste its text. You’ll see what’s in it before anything is added.</p>
      <label className="button primary lib-file">Choose a file
        <input type="file" accept="application/json,.json,text/plain" onChange={(e) => {
          const f = e.target.files?.[0];
          setError('');
          if (f) f.text().then((t) => read(t, f.name), () => setError('That file couldn’t be opened.'));
          e.target.value = '';
        }} />
      </label>
      <textarea rows={8} className="lib-json" spellCheck={false} aria-label="Book text" placeholder={'…or paste the text here, starting with {'} value={text} onChange={(e) => { setText(e.target.value); setError(''); }} />
      {error && <p className="warn" role="alert">{error}</p>}
      <div className="row"><button type="button" disabled={!text.trim()} onClick={() => read(text, 'the pasted text')}>Check the text</button></div>
    </>
  );
}

function TextOut({ text, file, hint }: { text: string; file: string; hint: string }) {
  const [said, setSaid] = useState('');
  const download = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: file.endsWith('.json') ? 'application/json' : 'text/markdown' }));
    a.download = file;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  return (
    <>
      <p className="hint">{hint}</p>
      <div className="row wrap">
        {!inFrame && <button type="button" className="primary" onClick={download}>Download</button>}
        <button type="button" className={inFrame ? 'primary' : 'ghost'} onClick={() => { (navigator.clipboard?.writeText(text) ?? Promise.reject(new Error())).then(() => setSaid('Copied.'), () => setSaid('Copying is blocked here. Tap in the text, select all, and copy it.')); }}>Copy the text</button>
      </div>
      {said && <p className="lib-said" role="status">{said}</p>}
      <textarea rows={18} readOnly className="lib-json" aria-label={file} value={text} onFocus={(e) => e.target.select()} />
    </>
  );
}

const SOLO: Kind[] = ['classes', 'subclasses', 'species', 'backgrounds'];

/** What's in the file, checked entry by entry, before it goes on the shelf. */
function CheckView({ books, file, from, onFile, onCancel, onAdd }: { books: Book[]; file: BookFile; from: string; onFile: (f: BookFile) => void; onCancel: () => void; onAdd: (next: Book[], count: number) => void }) {
  const [replace, setReplace] = useState<string[]>([]);
  const [editing, setEditing] = useState<Entry | null>(null);
  const next = useMemo(() => mergeBooks(books, file, (e) => !e.errors.length, (id) => replace.includes(id)), [books, file, replace]);
  const cross = useMemo(() => crossNotes(next, file.books.map((b) => b.id)), [next, file]);
  const good = file.books.reduce((n, b) => n + b.entries.filter((e) => !e.errors.length).length, 0);
  /** Check the whole file again after one entry changed (null: leave it out). */
  const swap = (entry: Entry, raw: Raw | null) => {
    const list = file.books.map((b) => ({ ...b, entries: b.entries.flatMap((e) => (e !== entry ? [e] : raw ? [{ ...e, raw }] : [])) }));
    if (!list.some((b) => b.entries.length)) { onCancel(); return; }
    onFile({ ...readBookFile(bookFileText({ credits: file.credits, books: list }), books), notes: file.notes });
    setEditing(null);
  };
  return (
    <>
      {file.notes.map((n) => <p key={n} className="warn">{n}</p>)}
      {file.books.map((b) => {
        const have = books.find((x) => x.id === b.id);
        const notesOf = (e: Entry) => [...e.notes, ...(e.errors.length ? [] : cross(b.id, e.kind, e.raw.id)), ...(!e.errors.length && inFreeRules(e.kind, e.name, e.raw.rules ?? b.rules) ? [`Same name as ${/^[aeiou]/.test(KIND_ONE[e.kind]) ? 'an' : 'a'} ${KIND_ONE[e.kind]} in the free rules. Both will be kept.`] : [])];
        const rows = b.entries.map((e) => ({ e, notes: notesOf(e) }));
        const flagged = rows.filter((r) => r.e.errors.length || r.notes.length);
        const fine = rows.filter((r) => !r.e.errors.length && !r.notes.length).map((r) => r.e);
        return (
          <section key={b.id} className="lib-check">
            <h3>{b.name}</h3>
            <p className="hint">For {RULES[b.rules]} characters · {b.entries.length} {b.entries.length === 1 ? 'entry' : 'entries'} found in {from}</p>
            {b.notes.map((n) => <p key={n} className="hint">{n}</p>)}
            {have && (
              <div className="lib-have">
                <p>“{have.name}” is already on your shelf.</p>
                <div className="seg" role="group" aria-label={`What to do with ${b.name}`}>
                  <button type="button" className={replace.includes(b.id) ? '' : 'on'} onClick={() => setReplace(replace.filter((x) => x !== b.id))}>Add to it</button>
                  <button type="button" className={replace.includes(b.id) ? 'on' : ''} onClick={() => setReplace([...replace, b.id])}>Replace it</button>
                </div>
                <p className="hint">{replace.includes(b.id) ? 'Everything in the old book goes; only this file’s entries stay.' : 'New entries join it. Entries with the same id are updated.'}</p>
              </div>
            )}
            <ul className="lib-list">
              {flagged.slice(0, 60).map(({ e, notes }, i) => (
                <li key={`${e.kind}-${i}-${e.name}`}>
                  <span className={e.errors.length ? 'mark bad' : 'mark note'} aria-label={e.errors.length ? 'Has a mistake' : 'Note'}>!</span>
                  <span className="grow">
                    <b>{e.name}</b>
                    <small>{describeEntry(e.kind, e.errors.length ? { ...e.raw } : e.raw)}</small>
                    {e.errors.slice(0, 4).map((x) => <small key={x} className="bad-line">{x}</small>)}
                    {e.errors.length > 4 && <small className="bad-line">…and {e.errors.length - 4} more.</small>}
                    {e.errors.length > 0 && <small>Fix it here, or it’s left out.</small>}
                    {notes.map((x) => <small key={x}>{x}</small>)}
                  </span>
                  {editing !== e && <button type="button" className="tag lib-fix" onClick={() => setEditing(e)}>{e.errors.length ? 'Fix' : 'Edit'}</button>}
                  {editing === e && <EntryEditor entry={e} onDone={(raw) => swap(e, raw)} onCancel={() => setEditing(null)} />}
                </li>
              ))}
              {flagged.length > 60 && <li><span className="hint">…and {flagged.length - 60} more with notes or mistakes.</span></li>}
              {KINDS.flatMap((kind) => {
                const list = fine.filter((e) => e.kind === kind);
                if (list.length > 1 && !(SOLO.includes(kind) && list.length <= 6)) {
                  return [<li key={kind}><span className="mark ok" aria-label="Fine">✓</span><span className="grow"><b>{kindCount(kind, list.length)}</b><small>{list.slice(0, 5).map((e) => e.name).join(', ')}{list.length > 5 ? '…' : ''}</small></span></li>];
                }
                return list.map((e) => <li key={`${kind}-${e.raw.id}-${e.raw.rules ?? ''}`}><span className="mark ok" aria-label="Fine">✓</span><span className="grow"><b>{e.name}</b><small>{describeEntry(kind, e.raw)}</small></span></li>);
              })}
            </ul>
          </section>
        );
      })}
      <div className="row wrap lib-foot">
        <button type="button" className="primary" disabled={!good || !!editing} onClick={() => onAdd(next, good)}>Add {good} to the library</button>
        <button type="button" className="ghost" onClick={onCancel}>Cancel</button>
      </div>
    </>
  );
}

function EntryEditor({ entry, onDone, onCancel }: { entry: Entry; onDone: (raw: Raw | null) => void; onCancel: () => void }) {
  const [text, setText] = useState(() => JSON.stringify(entry.raw, null, 2));
  const [error, setError] = useState('');
  const check = () => {
    try {
      const raw = parseJson(text);
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('An entry starts with { and ends with }.');
      onDone(raw as Raw);
    } catch (e) { setError((e as Error).message); }
  };
  return (
    <div className="lib-edit">
      <textarea rows={10} className="lib-json" spellCheck={false} aria-label={`${entry.name} as text`} value={text} onChange={(e) => { setText(e.target.value); setError(''); }} />
      {error && <p className="warn" role="alert">{error}</p>}
      <div className="row wrap">
        <button type="button" className="primary" onClick={check}>Check again</button>
        <button type="button" className="danger" onClick={() => onDone(null)}>Leave it out</button>
        <button type="button" className="ghost" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}

const readable = (r: Raw): string => [r.text ?? r.summary, ...[...(r.traits ?? []), ...(r.features ?? []), ...(r.actions ?? [])].map((f: Raw) => `${f.name}${f.level ? ` (level ${f.level})` : ''}. ${f.text}`), r.higherLevels].filter(Boolean).join('\n\n');

/** One book: what's in it, by kind. */
function BookView({ book, onSave, onDelete, onText }: { book: Book; onSave: (b: Book) => void; onDelete: () => void; onText: () => void }) {
  const [open, setOpen] = useState<{ kind: Kind; raw: Raw } | null>(null);
  const [sure, setSure] = useState<'book' | 'entry' | null>(null);
  const users = useMemo(() => loadCharacters().filter((c) => c.classes.some((k) => k.classId?.startsWith(`${book.id}:`) || k.subclassId?.startsWith(`${book.id}:`))).map((c) => c.name || 'Unnamed'), [book.id]);
  const remove = () => {
    if (!open) return;
    onSave({ ...book, entries: { ...book.entries, [open.kind]: (book.entries[open.kind] ?? []).filter((r) => r !== open.raw) } });
    setOpen(null); setSure(null);
  };
  return (
    <>
      <p className="hint">{[`For ${RULES[book.rules]} characters`, book.publisher, book.license].filter(Boolean).join(' · ')}</p>
      <button type="button" role="switch" aria-checked={book.on} className="toggle-row" onClick={() => onSave({ ...book, on: !book.on })}><span className={book.on ? 'toggle on' : 'toggle'} /><span>{book.on ? 'Switched on' : 'Switched off'}</span></button>
      {bookEntries(book).map(({ kind, list }) => (
        <details key={kind} className="lib-kind" open={list.length <= 12}>
          <summary>{kindCount(kind, list.length)}</summary>
          <ul className="lib-list">
            {list.map((raw, i) => (
              <li key={`${raw.id}-${i}`}><button type="button" className="shelf-open" onClick={() => { setOpen({ kind, raw }); setSure(null); }}><span className="grow"><b>{raw.name}</b><small>{describeEntry(kind, raw)}</small></span></button></li>
            ))}
          </ul>
        </details>
      ))}
      {(book.credits ?? []).map((x) => <p key={x} className="hint credit">{x}</p>)}
      {sure === 'book' ? (
        <section className="card">
          <b>Delete {book.name}?</b>
          <p className="hint">Characters keep what they already have.{users.length ? ` ${users.join(' and ')} can’t level up without this book.` : ''} Switching the book off instead keeps it on the shelf.</p>
          <div className="row"><button type="button" className="danger" onClick={onDelete}>Delete</button><button type="button" className="ghost" onClick={() => setSure(null)}>Keep</button></div>
        </section>
      ) : (
        <div className="row wrap"><button type="button" className="ghost" onClick={onText}>Get the book file</button><button type="button" className="ghost" onClick={() => setSure('book')}>Delete the book</button></div>
      )}
      {open && (
        <InfoPop title={open.raw.name} onClose={() => setOpen(null)}>
          <p className="small muted">{describeEntry(open.kind, open.raw)}{open.raw.page ? ` · page ${open.raw.page}` : ''}</p>
          <p className="rule-text">{readable(open.raw) || 'No text.'}</p>
          {sure === 'entry'
            ? <div className="row"><span className="small grow">Take it out of the book?</span><button type="button" className="danger" onClick={remove}>Remove</button><button type="button" className="ghost" onClick={() => setSure(null)}>Keep</button></div>
            : <div className="row"><button type="button" className="ghost" onClick={() => setSure('entry')}>Remove from the book</button></div>}
        </InfoPop>
      )}
    </>
  );
}
