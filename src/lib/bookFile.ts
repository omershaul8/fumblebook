// Reads and checks a book file (the "palimpsest-data" JSON described in docs/book-format.md). Every entry is checked
// on its own, so one mistake never blocks the rest. Imported text is only ever shown as text. Pure logic, no React.
import { hasNoAmount, modTargets } from './items';
import { OLD_NAME } from './oldName';
import { ABILITIES, SKILLS } from './rules';
import { DAMAGE_TYPES, ITEM_KINDS, RARITIES, RECHARGE_AMOUNTS, RECHARGE_TIMES, type Edition, type OnHit } from './types';

export const KINDS = ['classes', 'subclasses', 'species', 'backgrounds', 'feats', 'spells', 'items', 'creatures', 'options'] as const;
export type Kind = (typeof KINDS)[number];
export const KIND_ONE: Record<Kind, string> = {
  classes: 'class', subclasses: 'subclass', species: 'species', backgrounds: 'background', feats: 'feat', spells: 'spell', items: 'item', creatures: 'creature', options: 'class option',
};
export const kindCount = (kind: Kind, n: number): string => `${n} ${n === 1 ? KIND_ONE[kind] : kind === 'options' ? 'class options' : kind}`;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Raw = Record<string, any>;
export type RulesFor = '2014' | '2024' | 'both';

/** One source in the Library, with its entries as they were written in the file. */
export interface Book {
  id: string;
  name: string;
  rules: RulesFor;
  publisher?: string;
  license?: string;
  credits?: string[];
  on: boolean;
  addedAt: number;
  entries: Partial<Record<Kind, Raw[]>>;
}

/** What a file holds before it goes into the Library. */
export interface Entry { kind: Kind; raw: Raw; name: string; errors: string[]; notes: string[] }
export interface FileBook { id: string; name: string; rules: RulesFor; publisher?: string; license?: string; notes: string[]; entries: Entry[] }
export interface BookFile { books: FileBook[]; credits: string[]; notes: string[] }

export const MAX_FILE = 20 * 1024 * 1024;
export const editionsOf = (rules: RulesFor): Edition[] => (rules === 'both' ? ['2014', '2024'] : [rules]);

/** Books people are likely to name, so a file may leave out the description. */
const KNOWN_SOURCES: Record<string, [string, RulesFor]> = {
  'PHB 2014': ["Player's Handbook (2014)", '2014'], 'PHB 2024': ["Player's Handbook (2024)", '2024'],
  'DMG 2014': ["Dungeon Master's Guide (2014)", '2014'], 'DMG 2024': ["Dungeon Master's Guide (2024)", '2024'],
  'MM 2014': ['Monster Manual (2014)', '2014'], 'MM 2024': ['Monster Manual (2024)', '2024'],
  XGE: ["Xanathar's Guide to Everything", '2014'], TCE: ["Tasha's Cauldron of Everything", '2014'],
  MPMM: ['Mordenkainen Presents: Monsters of the Multiverse', '2014'],
};

// ---------- small checkers ----------

type Out = { errors: string[]; notes: string[] };
type Check = (v: unknown, at: string, out: Out) => void;
const show = (v: unknown) => { const s = JSON.stringify(v) ?? 'nothing'; return s.length > 40 ? `${s.slice(0, 40)}…` : s; };
const fail = (out: Out, at: string, want: string, v: unknown) => { out.errors.push(v === undefined ? `${at} is missing (${want}).` : `${at} should be ${want}, not ${show(v)}.`); };

const isObj = (v: unknown): v is Raw => !!v && typeof v === 'object' && !Array.isArray(v);
const test = (want: string, ok: (v: unknown) => boolean): Check => (v, at, out) => { if (!ok(v)) fail(out, at, want, v); };
const text = test('some text', (v) => typeof v === 'string' && v.trim() !== '');
const anyText = test('text', (v) => typeof v === 'string');
const flag = test('true or false', (v) => typeof v === 'boolean');
const num = (min: number, max: number, whole = true) => test(`a${whole ? ' whole' : ''} number from ${min} to ${max}`, (v) => typeof v === 'number' && v >= min && v <= max && (!whole || Number.isInteger(v)));
const DICE = /^\d{1,3}(d\d{1,3})?(\s*[+-]\s*\d{1,3})?$/;
const dice = test('a dice amount such as "1d8"', (v) => typeof v === 'string' && DICE.test(v.trim()));
const id = test('lowercase letters, numbers and dashes, such as "high-elf"', (v) => typeof v === 'string' && /^[a-z0-9][a-z0-9-]*$/.test(v));
/** A pointer to another element: "fireball" or "PHB 2024:fireball". */
const ref = test('the id of another element', (v) => typeof v === 'string' && /^([^:]+:)?[a-z0-9][a-z0-9-]*$/.test(v));
const oneOf = (words: readonly string[], what = `one of ${words.join(', ')}`) => test(what, (v) => typeof v === 'string' && words.includes(v));
const list = (of: Check, min = 0, max = 500): Check => (v, at, out) => {
  if (!Array.isArray(v)) return fail(out, at, 'a list [ … ]', v);
  if (v.length < min || v.length > max) return fail(out, at, min === max ? `a list of ${min}` : `a list with at least ${min}`, v);
  v.forEach((x, i) => of(x, `${at} ${i + 1}`, out));
};
const either = (want: string, ...of: Check[]): Check => (v, at, out) => {
  const tries = of.map((c) => { const o: Out = { errors: [], notes: [] }; c(v, at, o); return o; });
  const good = tries.find((o) => !o.errors.length);
  if (good) { out.notes.push(...good.notes); return; }
  // Show the errors of the form it most looks like, when it is a list or an object.
  if (isObj(v) || Array.isArray(v)) out.errors.push(...tries.reduce((a, b) => (b.errors.some((e) => e.includes('not {') || e.includes('not [')) ? a : b)).errors);
  else fail(out, at, want, v);
};
type Fields = Record<string, Check | [Check]>;
/** Fields in [brackets] are optional. Unknown fields are pointed out: they are usually typing mistakes. */
const obj = (fields: Fields): Check => (v, at, out) => {
  if (!isObj(v)) return fail(out, at || 'The entry', 'an object { … }', v);
  const path = (k: string) => (at ? `${at}: ${k}` : k);
  for (const [k, c] of Object.entries(fields)) {
    if (Array.isArray(c)) { if (v[k] !== undefined && v[k] !== null) c[0](v[k], path(k), out); } else c(v[k], path(k), out);
  }
  for (const k of Object.keys(v)) if (!Object.prototype.hasOwnProperty.call(fields, k)) out.notes.push(`“${path(k)}” isn’t a field the app knows, so it does nothing.`);
};
const map = (keys: (k: string) => boolean, want: string, of: Check): Check => (v, at, out) => {
  if (!isObj(v)) return fail(out, at, want, v);
  for (const [k, x] of Object.entries(v)) { if (keys(k)) of(x, `${at}: ${k}`, out); else out.errors.push(`${at}: “${k}” should be ${want}.`); }
};

// ---------- the format ----------

const AB = ABILITIES.map((a) => a.id as string);
const ability = oneOf(AB);
const skill = oneOf(SKILLS.map((s) => s.id), 'a skill such as "arcana" or "sleightOfHand"');
const damage = oneOf(DAMAGE_TYPES);
const rules = oneOf(['2014', '2024', 'both']);
const levelKey = (k: string) => /^\d+$/.test(k) && Number(k) >= 1 && Number(k) <= 20;
const twenty = (max: number) => list(num(0, max), 20, 20);
const pick = (from: Check) => obj({ choose: num(1, 20), from: list(from, 1), label: [text] });
const someOf = (one: Check) => either('a list, or { "choose": 1, "from": [ … ] }', list(one), pick(one));
const ARMOR = ['light', 'medium', 'heavy', 'shields'];
const TARGETS = new Set(modTargets().flatMap((g) => g.options.map((o) => o.id)));
/** Words for when extra damage counts, and what the app keeps for them. */
export const HIT_COUNTS: Record<string, Partial<OnHit>> = { always: { auto: 'always' }, 'natural 20': { auto: 'nat20' }, ask: {}, switch: { lasting: true } };
const bonus: Check = (v, at, out) => {
  obj({ to: test('something a bonus can change, such as "ac", "save:dex" or "skill:stealth"', (x) => typeof x === 'string' && TARGETS.has(x)), amount: [num(-30, 30)], set: [num(1, 30)], when: [text] })(v, at, out);
  if (isObj(v) && v.amount === undefined && v.set === undefined && !hasNoAmount(String(v.to))) out.errors.push(`${at}: amount is missing (a number).`);
  if (isObj(v) && v.set !== undefined && !String(v.to).startsWith('score:')) out.errors.push(`${at}: “set” only works for ability scores, such as "score:str".`);
};
const onHit: Check = (v, at, out) => {
  obj({ dice: [dice], bonus: [num(-9, 9)], type: [damage], when: [text], counts: [oneOf(Object.keys(HIT_COUNTS))], charges: [num(1, 100)] })(v, at, out);
  if (isObj(v) && v.dice === undefined && v.bonus === undefined) out.errors.push(`${at}: dice is missing (such as "2d6").`);
};
const resist = either('a list of damage types', list(damage), obj({ types: list(damage, 1), when: [text] }));
const spellAt = obj({ level: [num(1, 20)], spell: ref, land: [text] });
const spellPick = obj({ choose: num(1, 10), list: ref, level: [num(1, 9)] });
const gives = obj({
  skills: [someOf(skill)], armor: [list(oneOf(ARMOR))], weapons: [list(text)], tools: [someOf(text)], languages: [either('a list, a number, or { "choose": 1, "from": [ … ] }', num(1, 10), someOf(text))],
  expertise: [either('a number, or { "choose": 1, "from": [ … ] }', num(1, 10), pick(skill))],
  spells: [either('a list of spells, or { "choose": 1, "list": "wizard" }', list(spellAt), spellPick)],
  cantrips: [either('a list of spells, or { "choose": 1, "list": "wizard" }', list(either('a spell id', ref, spellAt)), spellPick)],
  hpPerLevel: [num(1, 5)], resistances: [resist], immunities: [resist],
  unarmoredAC: [obj({ base: num(5, 25), add: [list(ability)], shield: [flag] })],
  bonuses: [list(bonus)], when: [text], feat: [oneOf(['origin'])],
});
const count = either('a number, or numbers by level such as { "2": 2, "10": 3 }', num(1, 30), map(levelKey, 'a level from 1 to 20', num(1, 30)));
const usesMax = either('a number, "proficiency", an ability such as "cha", "unlimited", or numbers by level', num(1, 200), oneOf(['proficiency', 'unlimited', ...AB]),
  map(levelKey, 'a level from 1 to 20', either('a number or "unlimited"', num(1, 200), oneOf(['unlimited']))));
const uses = obj({ max: usesMax, recharge: oneOf(['short rest', 'long rest', 'dawn']) });
const named: Fields = { name: text, text: anyText, uses: [uses], gives: [gives] };
const choose = obj({ count, from: [list(obj(named), 1)], options: [text], feats: [text], write: [text], label: [text] });
const feature = obj({ level: num(1, 20), ...named, choose: [choose] });
const trait = obj({ ...named, choose: [choose] });

const caster = oneOf(['full', 'half', 'third', 'pact']);
const spellcasting = obj({
  ability, slots: [caster], slotTable: [list(list(num(0, 9), 1, 9), 20, 20)], cantrips: [twenty(20)],
  prepared: [either('20 numbers, "ability + level" or "ability + half level"', twenty(60), oneOf(['ability + level', 'ability + half level']))],
  known: [twenty(60)], spellbook: [obj({ start: num(1, 50), perLevel: num(0, 20) })], list: [ref],
});
const amount = obj({ item: ref, qty: [num(1, 1000)] });
const equipPick = obj({ label: text, choose: num(1, 10), from: either('a list of item ids, or the name of an item group', text, list(ref, 1)) });
const equipment = list(list(obj({ items: [list(amount)], gold: [num(0, 100000, false)], pick: [either('one pick or a list of picks', equipPick, list(equipPick))] }), 1));
const ABKEY = (k: string) => AB.includes(k);
const scores = map(ABKEY, 'an ability such as "str"', num(1, 30));
const COMMON: Fields = { id, name: text, source: text, page: [num(1, 9999)], rules: [rules] };
const speciesBits: Fields = {
  speed: [num(0, 200)], darkvision: [num(0, 1000)], abilityBonuses: [map(ABKEY, 'an ability such as "str"', num(-5, 5))],
  abilityBonusChoice: [obj({ choose: num(1, 6), amount: num(1, 5), from: list(ability, 1) })],
  skills: [someOf(skill)], armor: [list(oneOf(ARMOR))], weapons: [list(text)], tools: [someOf(text)], languages: [list(text)], languageChoice: [num(1, 10)],
  spells: [list(spellAt)], spellAbility: [either('a list of abilities', ability, list(ability, 1))], gives: [gives], traits: [list(trait)], text: [anyText],
};
const line = obj({ name: text, text: anyText });
const action = obj({ name: text, text: anyText, attack: [num(-10, 30)], damage: [dice], damageType: [text], saveDC: [num(1, 40)] });

const CHECKS: Record<Kind, Check> = {
  classes: obj({
    ...COMMON, text: [anyText], hitDie: test('6, 8, 10 or 12', (v) => [6, 8, 10, 12].includes(v as number)), primaryAbility: [list(ability)], saves: list(ability, 1), skills: pick(skill),
    armor: [list(oneOf(ARMOR))], weapons: [list(text)], tools: [someOf(text)], equipment: [equipment],
    multiclass: [obj({ requires: [scores], requiresAny: [scores], gains: [list(text)], skills: [pick(skill)] })], spellcasting: [spellcasting],
    subclassLevel: [num(1, 20)], abilityIncreaseLevels: [list(num(1, 20))], epicBoonLevel: [num(1, 20)], weaponMasteries: [twenty(20)], gives: [gives], features: list(feature),
  }),
  subclasses: obj({
    ...COMMON, class: ref, summary: [anyText], text: [anyText], spells: [list(spellAt)], spellsAre: [oneOf(['prepared', 'list'])], spellcasting: [spellcasting], gives: [gives], features: list(feature),
  }),
  species: obj({
    ...COMMON, creatureType: [text], size: list(oneOf(['Tiny', 'Small', 'Medium', 'Large']), 1), ...speciesBits, speed: num(0, 200),
    lineages: [list(obj({ id, name: text, ...speciesBits }))],
  }),
  backgrounds: obj({
    ...COMMON, text: [anyText], abilityScores: [list(ability, 1)], feat: [either('the id of a feat', ref, obj({ feat: ref, list: [text] }))], skills: someOf(skill), tools: [someOf(text)],
    languages: [num(1, 10)], equipment: [equipment], feature: [obj(named)],
  }),
  feats: obj({
    ...COMMON, text: anyText, category: [oneOf(['origin', 'general', 'fighting-style', 'epic-boon'])],
    requires: [obj({ level: [num(1, 20)], scores: [scores], anyScore: [scores], species: [text], spellcasting: [flag], text: [text] })],
    abilityIncrease: [obj({ choose: num(1, 6), from: list(ability, 1), amount: [num(1, 2)], max: [num(20, 30)] })], uses: [uses], gives: [gives], choose: [choose],
  }),
  spells: obj({
    ...COMMON, text: anyText, level: num(0, 9), school: text, classes: list(ref), castingTime: text, range: text, components: text, material: [anyText], duration: text,
    concentration: [flag], ritual: [flag], higherLevels: [anyText],
  }),
  items: obj({
    ...COMMON, text: [anyText], kind: oneOf(ITEM_KINDS), group: [text], cost: [test('a price such as "15 gp"', (v) => typeof v === 'string' && /^\s*[\d,.]+\s*(cp|sp|ep|gp|pp)\s*$/i.test(v))], weight: [num(0, 100000, false)],
    weapon: [obj({ category: oneOf(['simple', 'martial']), type: oneOf(['melee', 'ranged']), damage: dice, damageType: damage, versatile: [dice], properties: [list(text)], range: [test('a range such as "80/320"', (v) => typeof v === 'string' && /^\d+(\/\d+)?$/.test(v.trim()))], mastery: [text] })],
    armor: [obj({ category: oneOf(['light', 'medium', 'heavy', 'shield']), ac: num(0, 30), addDex: [flag], maxDex: [num(0, 10)], minStrength: [num(0, 30)], stealthDisadvantage: [flag] })],
    rarity: [oneOf(RARITIES)], attunement: [either('true, or text such as "by a Wizard"', flag, text)], magicBonus: [num(-9, 9)],
    charges: [obj({ max: num(1, 100), regain: [oneOf(RECHARGE_AMOUNTS)], when: [oneOf(RECHARGE_TIMES)] })], bonuses: [list(bonus)], onHit: [list(onHit)], contents: [list(amount)],
  }),
  creatures: obj({
    ...COMMON, size: text, type: text, alignment: [text], ac: num(0, 40), armorNote: [anyText], hp: num(1, 5000), hitDice: [text], speed: text,
    scores: (v, at, out) => { scores(v, at, out); if (isObj(v)) for (const a of AB) if (v[a] === undefined) out.errors.push(`${at}: ${a} is missing (a number).`); },
    saves: [map(ABKEY, 'an ability such as "str"', num(-10, 30))], skills: [map((k) => SKILLS.some((s) => s.id === k), 'a skill such as "stealth"', num(-10, 40))],
    senses: [anyText], languages: [anyText], cr: test('a challenge rating such as "1/4" or "5"', (v) => typeof v === 'string' && /^(\d{1,2}|1\/[248])$/.test(v)), xp: [num(0, 1000000)], proficiencyBonus: [num(0, 12)],
    vulnerabilities: [anyText], resistances: [anyText], immunities: [anyText], conditionImmunities: [anyText],
    traits: [list(line)], actions: [list(action)], bonusActions: [list(action)], reactions: [list(line)], legendaryActions: [list(line)],
  }),
  options: obj({
    ...COMMON, ...named, kind: test('one word, such as "invocation", "metamagic" or "maneuver"', (v) => typeof v === 'string' && /^[a-z][a-z-]*$/.test(v)),
    cost: [either('a number, or "level"', num(0, 20), oneOf(['level']))], repeatable: [flag],
    requires: [obj({ class: [ref], level: [num(1, 20)], option: [ref], spell: [ref], text: [text] })],
  }),
};

/** Check one entry on its own: `errors` keep it out of the Library, `notes` don't. */
export function checkEntry(kind: Kind, raw: unknown): Entry {
  const out: Out = { errors: [], notes: [] };
  CHECKS[kind](raw, '', out);
  const r = isObj(raw) ? raw : {};
  if (!out.errors.length) {
    if (kind === 'items' && r.kind === 'weapon' && !r.weapon) out.errors.push('weapon is missing (a weapon needs its damage).');
    if (kind === 'items' && (r.kind === 'armor' || r.kind === 'shield') && !r.armor) out.errors.push('armor is missing (it needs its AC).');
    for (const f of [...(Array.isArray(r.features) ? r.features : []), ...(Array.isArray(r.traits) ? r.traits : []), ...(kind === 'feats' ? [r] : [])]) {
      if (isObj(f.choose) && !['from', 'options', 'feats', 'write'].some((k) => f.choose[k] !== undefined)) out.errors.push(`${f.name}: choose needs “from”, “options”, “feats” or “write”.`);
    }
  }
  return { kind, raw: r, name: typeof r.name === 'string' && r.name.trim() ? r.name : typeof r.id === 'string' ? r.id : `Unnamed ${KIND_ONE[kind]}`, errors: [...new Set(out.errors)], notes: [...new Set(out.notes)] };
}

/** Where in the text a JSON mistake is, in words ("line 12"). */
function jsonError(textIn: string, e: Error): string {
  const pos = /position (\d+)/.exec(e.message)?.[1];
  const lineNo = /line (\d+)/.exec(e.message)?.[1] ?? (pos ? String(textIn.slice(0, Number(pos)).split('\n').length) : '');
  const near = pos ? textIn.slice(Math.max(0, Number(pos) - 25), Number(pos) + 5).trim() : '';
  return `This isn’t valid JSON${lineNo ? `: there’s a mistake at line ${lineNo}` : ''}${near ? `, near “${near}”` : ''}. Often it’s a missing or extra comma.`;
}

export function parseJson(textIn: string): unknown {
  const clean = textIn.replace(/^\uFEFF/, '');
  try { return JSON.parse(clean); } catch (e) { throw new Error(jsonError(clean, e as Error)); }
}

/** Read a file: throws with a plain message when it can't be used at all. `known` are sources already in the Library. */
export function readBookFile(textIn: string, known: Pick<Book, 'id' | 'name' | 'rules'>[] = []): BookFile {
  if (textIn.length > MAX_FILE) throw new Error('That file is over 20 MB. Split it into smaller files.');
  const data = parseJson(textIn);
  if (!isObj(data)) throw new Error('A book file starts with { and has lists such as “spells” in it.');
  if (data.app === 'palimpsest' || data.app === OLD_NAME) throw new Error('That’s a character backup. Restore it under Settings › Restore.');
  if (data.format !== 'palimpsest-data') throw new Error('This isn’t a Palimpsest book: “format” should be "palimpsest-data".');
  if (data.version !== 1) throw new Error(`This file is written for version ${show(data.version)} of the format. The app reads version 1.`);
  const notes: string[] = [];
  const books = new Map<string, FileBook>();
  if (data.sources !== undefined && !Array.isArray(data.sources)) throw new Error('“sources” should be a list [ … ].');
  for (const s of (data.sources ?? []) as unknown[]) {
    const out: Out = { errors: [], notes: [] };
    obj({ id: test('a short name without a colon', (v) => typeof v === 'string' && /^[^:]{1,24}$/.test(v) && v.trim() === v), name: text, rules, publisher: [text], license: [text] })(s, '', out);
    const r = isObj(s) ? s : {};
    if (out.errors.length) throw new Error(`The source ${show(r.id ?? r.name)} has a mistake: ${out.errors[0]}`);
    if (books.has(r.id)) throw new Error(`The source “${r.id}” is described twice.`);
    books.set(r.id, { id: r.id, name: r.name, rules: r.rules, publisher: r.publisher, license: r.license, notes: out.notes, entries: [] });
  }
  for (const k of Object.keys(data)) if (!['format', 'version', 'sources', 'credits', ...KINDS].includes(k)) notes.push(`“${k}” isn’t a list the app knows, so it’s skipped.`);
  for (const kind of KINDS) {
    if (data[kind] === undefined) continue;
    if (!Array.isArray(data[kind])) throw new Error(`“${kind}” should be a list [ … ].`);
    for (const raw of data[kind] as unknown[]) {
      const entry = checkEntry(kind, raw);
      const src = typeof entry.raw.source === 'string' && /^[^:]{1,24}$/.test(entry.raw.source) ? entry.raw.source : '?';
      if (!books.has(src)) {
        const have = known.find((b) => b.id === src);
        const famous = KNOWN_SOURCES[src];
        books.set(src, { id: src, name: have?.name ?? famous?.[0] ?? (src === '?' ? 'No source' : src), rules: have?.rules ?? famous?.[1] ?? 'both', entries: [],
          notes: have || famous || src === '?' ? [] : [`“${src}” isn’t described under “sources”, so it counts for both rules.`] });
      }
      const book = books.get(src)!;
      if (typeof entry.raw.id === 'string' && book.entries.some((e) => e.kind === kind && e.raw.id === entry.raw.id && overlaps(e.raw.rules ?? book.rules, entry.raw.rules ?? book.rules))) entry.errors.push(`Another ${KIND_ONE[kind]} in this source has the id “${entry.raw.id}”.`);
      book.entries.push(entry);
    }
  }
  const out = [...books.values()].filter((b) => b.entries.length);
  if (!out.length) throw new Error('There’s nothing in this file to add: every list is empty.');
  return { books: out, credits: (Array.isArray(data.credits) ? data.credits : []).filter((x: unknown): x is string => typeof x === 'string'), notes };
}

export const overlaps = (a: RulesFor, b: RulesFor): boolean => a === 'both' || b === 'both' || a === b;

/** A checked file written out again, so entries that were changed can be checked together. */
export const bookFileText = (f: Pick<BookFile, 'credits'> & { books: { id: string; name: string; rules: RulesFor; publisher?: string; license?: string; entries: { kind: Kind; raw: Raw }[] }[] }): string =>
  JSON.stringify({
    format: 'palimpsest-data', version: 1,
    sources: f.books.filter((b) => b.id !== '?').map((b) => ({ id: b.id, name: b.name, rules: b.rules, ...(b.publisher ? { publisher: b.publisher } : {}), ...(b.license ? { license: b.license } : {}) })),
    ...(f.credits.length ? { credits: f.credits } : {}),
    ...Object.fromEntries(KINDS.map((k) => [k, f.books.flatMap((b) => b.entries.filter((e) => e.kind === k).map((e) => e.raw))] as const).filter(([, l]) => l.length)),
  }, null, 2);

/** One line about an entry, such as "Druid subclass · features at 3, 6, 10, 14". */
export function describeEntry(kind: Kind, r: Raw): string {
  const cap = (s: unknown) => { const t = String(s ?? '').split(':').pop()!.replace(/-/g, ' '); return t.charAt(0).toUpperCase() + t.slice(1); };
  const many = (l: unknown, one: string) => (Array.isArray(l) && l.length ? `${l.length} ${one}${l.length === 1 ? '' : 's'}` : '');
  const parts: unknown[] = {
    classes: () => ['Class', r.hitDie && `d${r.hitDie}`, r.spellcasting && 'spells', many(r.features, 'feature')],
    subclasses: () => [`${cap(r.class)} subclass`, Array.isArray(r.features) && r.features.length && `features at ${[...new Set(r.features.map((f: Raw) => f?.level))].join(', ')}`],
    species: () => ['Species', many(r.traits, 'trait'), many(r.lineages, 'lineage')],
    backgrounds: () => ['Background'],
    feats: () => [r.category ? `${cap(r.category)} feat` : 'Feat'],
    spells: () => [r.level === 0 ? `${cap(r.school)} cantrip` : `Level ${r.level} ${cap(r.school)}`],
    items: () => [cap(r.kind), r.rarity, r.cost],
    creatures: () => [`${r.size} ${r.type}`, `CR ${r.cr}`],
    options: () => [cap(r.kind)],
  }[kind]();
  return parts.filter(Boolean).join(' · ');
}
