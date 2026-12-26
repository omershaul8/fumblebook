import { migrateNotes } from './notes';
import type { Character, Edition } from './types';

export const newId = (): string => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

export function newCharacter(edition: Edition = '2024', name = 'New hero'): Character {
  return {
    id: newId(),
    edition,
    name,
    species: '',
    background: '',
    classes: [{ name: 'Fighter', level: 1, hitDie: 10, hitDiceUsed: 0 }],
    abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
    saveProfs: [],
    skills: {},
    jackOfAllTrades: false,
    otherProfs: '',
    hp: { max: 10, current: 10, temp: 0 },
    ac: 10,
    speed: 30,
    initiativeBonus: 0,
    conditions: [],
    exhaustion: 0,
    inspiration: false,
    deathSaves: { successes: 0, failures: 0 },
    attacks: [],
    masteries: '',
    defenses: { resistances: '', immunities: '', vulnerabilities: '', acNotes: '' },
    turn: { action: false, bonus: false, reaction: false, movement: false },
    spellcasting: {
      ability: '',
      slots: Array.from({ length: 9 }, () => ({ max: 0, used: 0 })),
      pact: { level: 1, max: 0, used: 0 },
      concentration: '',
    },
    spells: [],
    items: [],
    coins: { cp: 0, sp: 0, ep: 0, gp: 0, pp: 0 },
    features: [],
    notes: { backstory: '', session: '', npcs: '', quests: '' },
    journal: [],
    updatedAt: Date.now(),
  };
}

/** Fill in fields missing from older or hand-edited saves so the app never crashes on them. */
export function normalizeCharacter(raw: unknown): Character {
  if (!raw || typeof raw !== 'object') throw new Error('Not a character');
  const r = raw as Partial<Character>;
  const base = newCharacter(r.edition === '2014' ? '2014' : '2024', r.name ?? 'Unnamed');
  return {
    ...base,
    ...r,
    id: typeof r.id === 'string' && r.id ? r.id : base.id,
    abilities: { ...base.abilities, ...r.abilities },
    hp: { ...base.hp, ...r.hp },
    deathSaves: { ...base.deathSaves, ...r.deathSaves },
    defenses: { ...base.defenses, ...r.defenses },
    turn: { ...base.turn, ...r.turn },
    spellcasting: {
      ...base.spellcasting,
      ...r.spellcasting,
      pact: { ...base.spellcasting.pact, ...r.spellcasting?.pact },
      slots: base.spellcasting.slots.map((s, i) => ({ ...s, ...r.spellcasting?.slots?.[i] })),
    },
    coins: { ...base.coins, ...r.coins },
    notes: { ...base.notes, ...r.notes },
    journal: Array.isArray(r.journal) ? r.journal : migrateNotes(r.notes),
  } as Character;
}

export interface SaveFile {
  app: 'palimpsest';
  version: 1;
  characters: Character[];
  /** Library books, checked again when they are restored. */
  books?: unknown[];
  /** Animated portraits as data URLs, by clip id. */
  clips?: Record<string, string>;
}

export const toSaveFile = (characters: Character[], books: unknown[] = [], clips: Record<string, string> = {}): string =>
  JSON.stringify({ app: 'palimpsest', version: 1, characters, ...(books.length ? { books } : {}), ...(Object.keys(clips).length ? { clips } : {}) } satisfies SaveFile, null, 2);

/** Accepts a full save file, a list of characters, or one character. */
export function parseSaveFile(text: string): Character[] {
  const data = JSON.parse(text);
  const list = Array.isArray(data) ? data : Array.isArray(data?.characters) ? data.characters : [data];
  return list.map(normalizeCharacter);
}
