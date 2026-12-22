// The Library: books of imported content, kept in this browser (IndexedDB, because books can be big), and joined
// with the free rules for the rest of the app.
import { get, set } from 'idb-keyval';
import { compileBooks, type Compiled } from './compileBooks';
import { editionsOf, KINDS, readBookFile, type Book, type BookFile, type Entry, type Kind } from './bookFile';
import { setBookMonsters } from './followers';
import { setBookInvocations } from './invocations';
import { setBookMetamagic } from './metamagic';
import { BASE_SRD, SRD } from './srd';

const KEY = 'palimpsest.library.v1';
let books: Book[] = [];

export const libraryBooks = (): Book[] => books;
export const bookName = (id: string): string => books.find((b) => b.id === id)?.name ?? id;

function put(c: Compiled): void {
  Object.assign(SRD, c.srd);
  setBookMonsters(c.monsters);
  setBookInvocations(c.invocations);
  setBookMetamagic(c.metamagic);
}

/** Use these books in the app (without saving them). */
export function applyBooks(next: Book[]): void {
  books = next;
  try {
    put(compileBooks(next.filter((b) => b.on)));
  } catch (e) {
    // A book the app can't read any more must never keep the characters from opening.
    console.error('Library:', e);
    put({ srd: { ...BASE_SRD }, monsters: { '2014': [], '2024': [] }, invocations: { '2014': [], '2024': [] }, metamagic: { '2014': [], '2024': [] } });
  }
}

/** Load the saved books before the app starts. Storage that is blocked just means an empty Library. */
export async function loadLibrary(): Promise<void> {
  try {
    const slow = new Promise<undefined>((done) => { setTimeout(() => done(undefined), 3000); });
    const saved = await Promise.race([get<Book[]>(KEY), slow]);
    if (Array.isArray(saved) && saved.length) applyBooks(saved);
  } catch { /* previews may block storage */ }
}

/** Change the Library. Returns false when the books only last until the page closes. */
export async function saveLibrary(next: Book[]): Promise<boolean> {
  applyBooks(next);
  try { await set(KEY, next); return true; } catch { return false; }
}

export const bookEntries = (b: Pick<Book, 'entries'>): { kind: Kind; list: NonNullable<Book['entries'][Kind]> }[] =>
  KINDS.map((kind) => ({ kind, list: b.entries[kind] ?? [] })).filter((x) => x.list.length > 0);

/** Books made from the entries that go in (`keep`), joined with what the Library already has from the same source. */
export function mergeBooks(have: Book[], file: BookFile, keep: (e: Entry) => boolean, replace: (id: string) => boolean): Book[] {
  const out = [...have];
  for (const f of file.books) {
    const good = f.entries.filter(keep);
    if (!good.length) continue;
    const i = out.findIndex((b) => b.id === f.id);
    const old = i >= 0 ? out[i] : null;
    const entries: Book['entries'] = old && !replace(f.id) ? { ...old.entries } : {};
    for (const kind of KINDS) {
      const add = good.filter((e) => e.kind === kind).map((e) => e.raw);
      if (add.length) entries[kind] = [...(entries[kind] ?? []).filter((r) => !add.some((x) => x.id === r.id && (x.rules ?? '') === (r.rules ?? ''))), ...add];
    }
    const book: Book = { id: f.id, name: f.name, rules: f.rules, publisher: f.publisher, license: f.license, credits: file.credits.length ? file.credits : old?.credits, on: true, addedAt: old?.addedAt ?? Date.now(), entries };
    if (i >= 0) out[i] = book; else out.push(book);
  }
  return out;
}

/** Notes about each entry that only show up when a book meets the rules and the other books (missing spells, classes…). */
export function crossNotes(next: Book[], ids: string[]): (book: string, kind: Kind, id: string) => string[] {
  const notes = new Map<string, Set<string>>();
  compileBooks(next.filter((b) => b.on || ids.includes(b.id)), (book, kind, id, text) => {
    const key = `${book}|${kind}|${id}`;
    if (!notes.has(key)) notes.set(key, new Set());
    notes.get(key)!.add(text);
  });
  return (book, kind, id) => [...(notes.get(`${book}|${kind}|${id}`) ?? [])];
}

/** Books inside a backup file, checked again like any other import. */
export function booksFromBackup(raw: unknown): Book[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((b): Book[] => {
    try {
      const file = readBookFile(JSON.stringify({ format: 'palimpsest-data', version: 1, sources: [{ id: b.id, name: b.name, rules: b.rules, ...(b.publisher ? { publisher: b.publisher } : {}), ...(b.license ? { license: b.license } : {}) }], credits: b.credits ?? [], ...b.entries }));
      return mergeBooks([], file, (e) => !e.errors.length, () => true).map((x) => ({ ...x, on: b.on !== false }));
    } catch { return []; }
  });
}

const FREE: Partial<Record<Kind, (s: (typeof BASE_SRD)['2014']) => { name: string }[]>> = {
  classes: (s) => s.classes, subclasses: (s) => s.classes.flatMap((c) => c.subclasses), species: (s) => s.species, backgrounds: (s) => s.backgrounds,
  feats: (s) => [...s.feats, ...s.levelFeats], spells: (s) => s.spells, items: (s) => s.gear,
};
/** Does the free rules' list have something with this name? */
export function inFreeRules(kind: Kind, name: string, rules: Book['rules']): boolean {
  const key = name.trim().toLowerCase();
  return editionsOf(rules).some((e) => FREE[kind]?.(BASE_SRD[e]).some((x) => x.name.toLowerCase() === key));
}
