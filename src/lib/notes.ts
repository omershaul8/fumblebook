import { newId } from './character';
import type { Character } from './types';

export const NOTE_CATS = ['backstory', 'session', 'quest', 'npc', 'place', 'item', 'lore', 'other'] as const;
export type NoteCat = (typeof NOTE_CATS)[number];

export const CAT_NAMES: Record<NoteCat, { one: string; many: string }> = {
  backstory: { one: 'Backstory', many: 'Backstory' }, session: { one: 'Session', many: 'Sessions' },
  quest: { one: 'Quest', many: 'Quests' }, npc: { one: 'NPC', many: 'NPCs' }, place: { one: 'Place', many: 'Places' },
  item: { one: 'Item', many: 'Items' }, lore: { one: 'Lore', many: 'Lore' }, other: { one: 'Other', many: 'Other' },
};

export interface Note {
  id: string;
  title: string;
  cat: NoteCat;
  text: string;
  pinned: boolean;
  /** Quests: finished. */
  done?: boolean;
  createdAt: number;
  updatedAt: number;
}

/** The old four text boxes become notes (empty ones are skipped); Backstory starts pinned. */
export function migrateNotes(old: Partial<Character['notes']> | undefined, now = Date.now()): Note[] {
  const from: [keyof Character['notes'], string, NoteCat][] = [
    ['backstory', 'Backstory', 'backstory'], ['session', 'Session log', 'session'], ['npcs', 'NPCs', 'npc'], ['quests', 'Quests', 'quest'],
  ];
  return from
    .filter(([k]) => (old?.[k] ?? '').trim())
    .map(([k, title, cat]) => ({ id: newId(), title, cat, text: old![k]!, pinned: cat === 'backstory', createdAt: now, updatedAt: now }));
}

const DAY = (t: number) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

/** A new note; a Session note is titled "Session N · 20 Dec". */
export function newNote(cat: NoteCat, journal: Note[], now = Date.now()): Note {
  const n = journal.filter((x) => x.cat === 'session').length + 1;
  return { id: newId(), title: cat === 'session' ? `Session ${n} · ${DAY(now)}` : '', cat, text: '', pinned: false, createdAt: now, updatedAt: now };
}

export const noteDate = (t: number): string => DAY(t);

/** Notes matching the search (title and text), pinned first, then one group per category in a fixed order. Done quests sink. */
export function groupNotes(journal: Note[], q = ''): { pinned: Note[]; groups: { cat: NoteCat; notes: Note[] }[] } {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hit = (n: Note) => words.every((w) => `${n.title}\n${n.text}`.toLowerCase().includes(w));
  const order = (a: Note, b: Note) => Number(!!a.done) - Number(!!b.done) || b.updatedAt - a.updatedAt;
  const shown = journal.filter(hit);
  return {
    pinned: shown.filter((n) => n.pinned).sort(order),
    groups: NOTE_CATS.map((cat) => ({ cat, notes: shown.filter((n) => !n.pinned && n.cat === cat).sort(order) })).filter((g) => g.notes.length),
  };
}

/** First line of the text, for the card. */
export const preview = (n: Note): string => n.text.split('\n').map((l) => l.trim()).find(Boolean) ?? '';
