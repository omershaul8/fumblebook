import { bookName, libraryBooks } from '../../lib/library';
import { editionsOf } from '../../lib/bookFile';
import type { Edition } from '../../lib/types';

/** Small mark with the book something comes from. Nothing for the free rules. */
export function BookTag({ book }: { book?: string }) {
  return book ? <span className="tag book-tag" title={bookName(book)}>{bookName(book)}</span> : null;
}

/** "Tidewrack Coast, page 20" */
export const bookLine = (x: { book?: string; page?: number } | null | undefined): string =>
  (x?.book ? `${bookName(x.book)}${x.page ? `, page ${x.page}` : ''}` : '');

/** Things grouped by book: the free rules first, then each book in the order of the shelf. */
export function byBook<T>(items: T[], bookOf: (x: T) => string | undefined): { book: string; name: string; items: T[] }[] {
  const groups = new Map<string, T[]>();
  for (const it of items) { const b = bookOf(it) ?? ''; groups.set(b, [...(groups.get(b) ?? []), it]); }
  const order = ['', ...libraryBooks().map((b) => b.id)];
  return [...groups].sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0])).map(([book, list]) => ({ book, name: book ? bookName(book) : 'The free rules', items: list }));
}

/** "All sources" menu for the add lists; only there when a switched-on book has something for these rules. */
export function SourceFilter({ edition, value, onChange }: { edition: Edition; value: string | null; onChange: (v: string | null) => void }) {
  const books = libraryBooks().filter((b) => b.on && editionsOf(b.rules).includes(edition));
  if (!books.length) return null;
  return (
    <select className="source-filter" aria-label="Source" value={value ?? '*'} onChange={(e) => onChange(e.target.value === '*' ? null : e.target.value)}>
      <option value="*">All sources</option>
      <option value="">The free rules</option>
      {books.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
    </select>
  );
}
