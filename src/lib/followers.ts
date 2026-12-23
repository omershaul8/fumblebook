import { newId } from './character';
import { modifier, proficiencyBonus, spellAttack, spellSaveDC, totalLevel, SKILLS } from './rules';
import type { Ability, Character, Edition, Follower, FollowerKind, StatBlock } from './types';
import m2014 from '../data/monsters-2014.json';
import m2024 from '../data/monsters-2024.json';

/** An SRD creature: a stat block with its id and XP. */
export type Monster = StatBlock & { id: string; xp: number; book?: string };

const BASE: Record<Edition, Monster[]> = {
  '2014': m2014 as unknown as Monster[],
  '2024': m2024 as unknown as Monster[],
};

let MONSTERS = BASE;
/** Creatures from switched-on Library books join the free ones. */
export const setBookMonsters = (lists: Record<Edition, Monster[]>): void => {
  MONSTERS = { '2014': [...BASE['2014'], ...lists['2014']], '2024': [...BASE['2024'], ...lists['2024']] };
};

/** The free rules' creatures, without Library books. */
export const freeMonsters = (edition: Edition): Monster[] => BASE[edition];
export const monsters = (edition: Edition): Monster[] => MONSTERS[edition];
export const srdMonster = (edition: Edition, id: string): Monster | undefined => MONSTERS[edition].find((m) => m.id === id);

const ORDER: Ability[] = ['str', 'dex', 'con', 'int', 'wis', 'cha'];

/** "1/4" → 0.25. */
export function crValue(cr: string): number {
  const [a, b] = cr.split('/');
  const n = b ? Number(a) / Number(b) : Number(a);
  return Number.isFinite(n) ? n : 0;
}

/** Main creature type without the tag: "humanoid (any race)" → "humanoid", "swarm of Tiny beasts" → "swarm". */
export const baseType = (type: string): string => {
  const t = type.toLowerCase().replace(/\s*\(.*\)$/, '');
  return t.startsWith('swarm') ? 'swarm' : t;
};

export function monsterTypes(edition: Edition): string[] {
  return [...new Set(MONSTERS[edition].map((m) => baseType(m.type)))].sort();
}

export interface MonsterFilter { q?: string; type?: string; maxCr?: number; book?: string | null }

/** Search SRD creatures by name, main type and highest CR; sorted by CR then name. */
export function findMonsters(edition: Edition, f: MonsterFilter = {}): Monster[] {
  const q = (f.q ?? '').trim().toLowerCase();
  return MONSTERS[edition]
    .filter((m) => !q || m.name.toLowerCase().includes(q))
    .filter((m) => f.book === undefined || f.book === null || (m.book ?? '') === f.book)
    .filter((m) => !f.type || baseType(m.type) === f.type)
    .filter((m) => f.maxCr === undefined || crValue(m.cr) <= f.maxCr)
    .sort((a, b) => crValue(a.cr) - crValue(b.cr) || a.name.localeCompare(b.name));
}

const blockOf = (m: Monster): StatBlock => {
  const { id: _id, xp: _xp, book: _book, ...block } = m;
  return structuredClone(block);
};

export function newFollower(block: StatBlock | null, kind: FollowerKind, extra: Partial<Follower> = {}): Follower {
  const max = block?.hp ?? 0;
  return {
    id: newId(),
    name: block?.name ?? 'Hireling',
    kind,
    block,
    hp: { max, current: max, temp: 0 },
    conditions: [],
    notes: '',
    ...extra,
  };
}

/** A follower from an SRD creature. */
export const fromMonster = (m: Monster, kind: FollowerKind, extra: Partial<Follower> = {}): Follower =>
  newFollower(blockOf(m), kind, { srdId: m.id, ...extra });

export function emptyBlock(name = 'New creature'): StatBlock {
  return {
    name, size: 'Medium', type: 'beast', align: 'unaligned', ac: 10, acNote: '', hp: 10, hd: '', speed: '30 ft.',
    scores: [10, 10, 10, 10, 10, 10], senses: '', languages: '', cr: '0', pb: 2, traits: [], actions: [],
  };
}

// ---------- numbers from a stat block ----------

export const blockMod = (b: StatBlock, a: Ability): number => modifier(b.scores[ORDER.indexOf(a)] ?? 10);
export const blockSave = (b: StatBlock, a: Ability): number => b.saves?.[a] ?? blockMod(b, a);
export const blockSkill = (b: StatBlock, skillId: string): number => {
  const s = SKILLS.find((k) => k.id === skillId);
  return b.skills?.[skillId] ?? (s ? blockMod(b, s.ability) : 0);
};
export const blockInit = (b: StatBlock): number => blockMod(b, 'dex');

// ---------- hit points ----------

export function damageFollower(f: Follower, amount: number): Follower {
  const n = Math.max(0, Math.floor(amount));
  const fromTemp = Math.min(f.hp.temp, n);
  return { ...f, hp: { ...f.hp, temp: f.hp.temp - fromTemp, current: Math.max(0, f.hp.current - (n - fromTemp)) } };
}

export function healFollower(f: Follower, amount: number): Follower {
  const n = Math.max(0, Math.floor(amount));
  return { ...f, hp: { ...f.hp, current: Math.min(f.hp.max, f.hp.current + n) } };
}

export const setFollowerTemp = (f: Follower, amount: number): Follower => ({ ...f, hp: { ...f.hp, temp: Math.max(0, Math.floor(amount)) } });

// ---------- spell summons ----------

/** Concentration summons whose spell is no longer being concentrated on. */
export function endedSummons(c: Character): Follower[] {
  const conc = c.spellcasting.concentration.trim().toLowerCase();
  return (c.followers ?? []).filter((f) => f.spell?.concentration && f.spell.name.toLowerCase() !== conc);
}

export interface SummonSpell {
  id: string;
  name: string;
  /** Lowest slot level. */
  level: number;
  concentration: boolean;
  kind: FollowerKind;
  /** Creatures to choose from (SRD ids), or a stat block made from the slot level. */
  forms?: string[];
  scaling?: 'steed' | 'dragon';
  /** The form is a spirit: its creature type is one of these instead of beast. */
  types?: string[];
  /** Any other beast of CR 0 will do too (2024 Find Familiar). */
  anyCr0?: boolean;
  /** Choices for the scaling block (steed type). */
  variants?: string[];
}

export const SPIRITS = ['Celestial', 'Fey', 'Fiend'];

const SUMMONS: Record<Edition, SummonSpell[]> = {
  '2014': [
    { id: 'find-familiar', name: 'Find Familiar', level: 1, concentration: false, kind: 'familiar',
      forms: ['bat', 'cat', 'crab', 'frog', 'hawk', 'lizard', 'octopus', 'owl', 'poisonous-snake', 'quipper', 'rat', 'raven', 'sea-horse', 'spider', 'weasel'], types: SPIRITS },
    { id: 'find-steed', name: 'Find Steed', level: 2, concentration: false, kind: 'mount', types: SPIRITS,
      forms: ['warhorse', 'pony', 'camel', 'elk', 'mastiff'] },
  ],
  '2024': [
    { id: 'find-familiar', name: 'Find Familiar', level: 1, concentration: false, kind: 'familiar',
      forms: ['bat', 'cat', 'frog', 'hawk', 'lizard', 'octopus', 'owl', 'rat', 'raven', 'spider', 'weasel'], types: SPIRITS, anyCr0: true },
    { id: 'find-steed', name: 'Find Steed', level: 2, concentration: false, kind: 'mount', scaling: 'steed', variants: SPIRITS },
    { id: 'summon-dragon', name: 'Summon Dragon', level: 5, concentration: true, kind: 'summon', scaling: 'dragon', variants: ['Acid', 'Cold', 'Fire', 'Lightning', 'Poison'] },
  ],
};

/** Summoning spells for the edition, with forms limited to creatures that exist in the SRD data. */
export function summonSpells(edition: Edition): SummonSpell[] {
  return SUMMONS[edition].map((s) => {
    const named = s.forms?.filter((id) => srdMonster(edition, id));
    const more = s.anyCr0 ? MONSTERS[edition].filter((m) => m.cr === '0' && baseType(m.type) === 'beast' && !named?.includes(m.id)).map((m) => m.id) : [];
    return { ...s, forms: named && [...named, ...more.sort()] };
  });
}

/** The spell whose spirit this follower is, if its creature type can be chosen (familiars and the 2014 steed). */
const spiritSpell = (edition: Edition, f: Follower): SummonSpell | undefined => (f.srdId && f.block ? SUMMONS[edition].find((s) => s.types && s.name === f.spell?.name) : undefined);
export const spiritTypes = (edition: Edition, f: Follower): string[] => spiritSpell(edition, f)?.types ?? [];

// A 2014 steed understands one language its rider speaks. It is kept as words in the stat block's languages.
const STEED_LANGUAGE = /Understands (?:one language you speak \(your choice\)|(.+?) \(a language you speak\))/;
const understands = (language: string) => (language ? `Understands ${language} (a language you speak)` : 'Understands one language you speak (your choice)');
/** The language picked for a steed, '' when it's still open, null for followers without that pick. */
export function steedLanguage(f: Follower): string | null {
  const m = f.block?.languages.match(STEED_LANGUAGE);
  return m ? m[1] ?? '' : null;
}
export const setSteedLanguage = (f: Follower, language: string): Follower => (f.block ? { ...f, block: { ...f.block, languages: f.block.languages.replace(STEED_LANGUAGE, () => understands(language)) } } : f);
/** Languages the character speaks: from the creator's records, or the "Languages:" line of a blank sheet. */
export function spokenLanguages(c: Character): string[] {
  const known = Object.keys(c.profSources ?? {}).filter((k) => k.startsWith('language:')).map((k) => k.slice(9));
  const line = c.otherProfs.match(/languages?:\s*(.+)/i)?.[1] ?? '';
  return known.length ? known : line.split(',').map((x) => x.trim().replace(/\.$/, '')).filter(Boolean);
}

/** Make a summoned beast the chosen kind of spirit. A 2014 steed is also clever enough to understand you. */
export function asSpirit(edition: Edition, f: Follower, type: string): Follower {
  const s = spiritSpell(edition, f);
  if (!s || !f.block || !s.types!.includes(type)) return f;
  const block = { ...f.block, type: type.toLowerCase(), scores: [...f.block.scores] };
  if (s.id === 'find-steed' && block.scores[ORDER.indexOf('int')] <= 5) {
    block.scores[ORDER.indexOf('int')] = 6;
    block.languages = [block.languages.replace(/^[—–-]+$/, ''), understands('')].filter(Boolean).join('; ');
  }
  return { ...f, block };
}

const fmt = (n: number | null, fallback: string): string => (n === null ? fallback : String(n));

/** 2024 Find Steed: the Otherworldly Steed stat block for a slot level and creature type. */
export function otherworldlySteed(c: Character, level: number, type: string): StatBlock {
  const atk = spellAttack(c);
  const dc = spellSaveDC(c);
  const dmgType = type === 'Fey' ? 'psychic' : type === 'Fiend' ? 'necrotic' : 'radiant';
  const bonus = type === 'Fiend'
    ? { n: 'Fell Glare (Recharges after a Long Rest)', d: `Wisdom Saving Throw: DC ${fmt(dc, 'equals your spell save DC')}, one creature within 60 feet the steed can see. Failure: The target has the Frightened condition until the end of your next turn.`, dc: dc ?? undefined }
    : type === 'Fey'
      ? { n: 'Fey Step (Recharges after a Long Rest)', d: 'The steed teleports, along with its rider, to an unoccupied space of your choice up to 60 feet away from itself.' }
      : { n: 'Healing Touch (Recharges after a Long Rest)', d: `One creature within 5 feet of the steed regains a number of Hit Points equal to 2d8 + ${level}.`, dmg: `2d8+${level}`, type: 'healing' };
  return {
    name: 'Otherworldly Steed', size: 'Large', type: type.toLowerCase(), align: 'neutral',
    ac: 10 + level, acNote: '', hp: 5 + 10 * level, hd: `${level}d10`,
    speed: level >= 4 ? '60 ft., fly 60 ft.' : '60 ft.',
    scores: [18, 12, 14, 6, 12, 8],
    saves: { str: 4, dex: 1, con: 2, int: -2, wis: 1, cha: -1 },
    senses: 'Passive Perception 11', languages: 'Telepathy 1 mile (works only with you)',
    cr: 'None', pb: proficiencyBonus(totalLevel(c)),
    traits: [{ n: 'Life Bond', d: "When you regain Hit Points from a level 1+ spell, the steed regains the same number of Hit Points if you're within 5 feet of it." }],
    actions: [{
      n: 'Otherworldly Slam', d: `Melee Attack Roll: ${atk === null ? 'Bonus equals your spell attack modifier' : `+${atk}`}, reach 5 ft. Hit: 1d8 + ${level} ${dmgType} damage.`,
      atk: atk ?? undefined, dmg: `1d8+${level}`, type: dmgType,
    }],
    bonus: [bonus],
  };
}

/** 2024 Summon Dragon: the Draconic Spirit stat block for a slot level and breath damage type. */
export function draconicSpirit(c: Character, level: number, breath: string): StatBlock {
  const atk = spellAttack(c);
  const dc = spellSaveDC(c);
  const rends = Math.floor(level / 2);
  return {
    name: 'Draconic Spirit', size: 'Large', type: 'dragon', align: 'neutral',
    ac: 14 + level, acNote: '', hp: 50 + 10 * (level - 5), hd: '',
    speed: '30 ft., fly 60 ft., swim 30 ft.',
    scores: [19, 14, 17, 10, 14, 14],
    saves: { str: 4, dex: 2, con: 3, int: 0, wis: 2, cha: 2 },
    res: 'Acid, Cold, Fire, Lightning, Poison', condImm: 'Charmed, Frightened, Poisoned',
    senses: 'Blindsight 30 ft., Darkvision 60 ft.; Passive Perception 12', languages: 'Draconic, understands the languages you know',
    cr: 'None', pb: proficiencyBonus(totalLevel(c)),
    traits: [{ n: 'Shared Resistances', d: 'When you summon the spirit, choose one of its Resistances. You have Resistance to the chosen damage type until the spell ends.' }],
    actions: [
      { n: 'Multiattack', d: `The spirit makes ${rends} Rend attack${rends === 1 ? '' : 's'} and uses Breath Weapon.` },
      { n: 'Rend', d: `Melee Attack Roll: ${atk === null ? 'Bonus equals your spell attack modifier' : `+${atk}`}, reach 10 feet. Hit: 1d6 + ${4 + level} piercing damage.`,
        atk: atk ?? undefined, dmg: `1d6+${4 + level}`, type: 'piercing' },
      { n: 'Breath Weapon', d: `Dexterity Saving Throw: DC ${fmt(dc, 'equals your spell save DC')}, each creature in a 30-foot Cone. Failure: 2d6 ${breath.toLowerCase()} damage. Success: Half damage.`,
        dc: dc ?? undefined, dmg: '2d6', type: breath.toLowerCase() },
    ],
  };
}

/** Make the follower a summoning spell creates. `form` is an SRD id (forms) or a variant (scaling spells); `type` the kind of spirit. */
export function summon(c: Character, s: SummonSpell, level: number, form: string, type = 'Fey'): Follower | null {
  const spell = { name: s.name, level, concentration: s.concentration };
  if (s.scaling === 'steed') return newFollower(otherworldlySteed(c, level, form), s.kind, { spell, notes: `${form} steed` });
  if (s.scaling === 'dragon') return newFollower(draconicSpirit(c, level, form), s.kind, { spell, notes: `Breath: ${form}` });
  const m = srdMonster(c.edition, form);
  if (!m) return null;
  return asSpirit(c.edition, fromMonster(m, s.kind, { spell }), type);
}

/** A hireling with no stat block. */
export const newHireling = (name: string, role: string, pay: string): Follower =>
  newFollower(null, 'hireling', { name: name || 'Hireling', role, pay });

export const KIND_NAMES: Record<FollowerKind, string> = {
  familiar: 'Familiar', companion: 'Companion', mount: 'Mount', summon: 'Summon', sidekick: 'Sidekick', hireling: 'Hireling', other: 'Other',
};

/** An emoji for the follower's avatar, from its creature type. */
export function avatarFor(f: Pick<Follower, 'srdId' | 'block'>): string {
  if (!f.block) return '🧑';
  const t = baseType(f.block.type);
  const byName: Record<string, string> = { owl: '🦉', bat: '🦇', cat: '🐈', frog: '🐸', hawk: '🦅', lizard: '🦎', octopus: '🐙', rat: '🐀', raven: '🐦‍⬛', spider: '🕷️', weasel: '🦡', crab: '🦀', 'sea-horse': '🐴', quipper: '🐟', 'poisonous-snake': '🐍', warhorse: '🐎', 'riding-horse': '🐎', pony: '🐴', camel: '🐫', elk: '🦌', mastiff: '🐕', wolf: '🐺' };
  if (f.srdId && byName[f.srdId]) return byName[f.srdId];
  const byType: Record<string, string> = { beast: '🐾', dragon: '🐉', celestial: '✨', fey: '🧚', fiend: '😈', undead: '💀', elemental: '🔥', construct: '⚙️', humanoid: '🧑', monstrosity: '👹', aberration: '🦑', giant: '🗿', ooze: '🫧', plant: '🌿', swarm: '🐜' };
  return byType[t] ?? '🐾';
}
