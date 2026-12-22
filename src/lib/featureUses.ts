// How many uses limited features have and when they come back, worked out from class level, abilities and
// proficiency bonus. Applied by the creator, by Level up and when a sheet is loaded. Pure logic, no React.
import { modifier, proficiencyBonus, totalLevel } from './rules';
import { usesNow } from './effects';
import { keyOf, SRD, type SrdClass } from './srd';
import type { Ability, Character, ClassEntry, Edition, Feature } from './types';

/** `short`: uses regained on a short rest when a long rest gives all of them back. */
export interface Limit { max: number; recharge: Feature['recharge']; short?: number; unlimited?: boolean; pool?: boolean }
interface Ctx { edition: Edition; level: number; total: number; mod: (a: Ability) => number; table: (name: string) => number }

const once = (recharge: Feature['recharge'] = 'long') => (): Limit => ({ max: 1, recharge });
const byMod = (a: Ability, recharge: Feature['recharge'] = 'long') => (x: Ctx): Limit => ({ max: Math.max(1, x.mod(a)), recharge });
const table = (name: string, recharge: Feature['recharge'], short?: number) => (x: Ctx): Limit => ({ max: x.table(name), recharge, short });
const steps = (x: Ctx, ...from: number[]) => from.filter((n) => x.level >= n).length;
const layOnHands = (x: Ctx): Limit => ({ max: 5 * x.level, recharge: 'long', pool: true });
const inspiration = (x: Ctx): Limit => ({ max: Math.max(1, x.mod('cha')), recharge: x.level >= 5 ? 'short' : 'long' });

type Rules = Record<string, (x: Ctx) => Limit | null>;

/** Class and subclass features, by class id and feature name (without a "(d8)" or "(2 uses)" ending). */
const CLASS_LIMITS: Record<Edition, Record<string, Rules>> = {
  '2014': {
    barbarian: { Rage: (x) => (x.level >= 20 ? { max: 0, recharge: 'long', unlimited: true } : { max: x.table('Rage'), recharge: 'long' }) },
    bard: { 'Bardic Inspiration': inspiration },
    cleric: { 'Channel Divinity': table('Channel Divinity', 'short'), 'Divine Intervention': once() },
    druid: { 'Wild Shape': (x) => (x.level >= 20 ? { max: 0, recharge: 'short', unlimited: true } : { max: 2, recharge: 'short' }), 'Natural Recovery': once() },
    fighter: { 'Second Wind': once('short'), 'Action Surge': table('Action Surge', 'short'), Indomitable: table('Indomitable', 'long') },
    monk: { Ki: table('Ki', 'short'), 'Wholeness of Body': once() },
    paladin: {
      'Divine Sense': (x) => ({ max: 1 + Math.max(0, x.mod('cha')), recharge: 'long' }), 'Lay on Hands': layOnHands,
      'Channel Divinity': once('short'), 'Cleansing Touch': byMod('cha'), 'Holy Nimbus': once(),
    },
    rogue: { 'Stroke of Luck': once('short') },
    sorcerer: { 'Font of Magic': table('Font of Magic', 'long') },
    warlock: {
      'Mystic Arcanum (6th level)': once(), 'Mystic Arcanum (7th level)': once(), 'Mystic Arcanum (8th level)': once(), 'Mystic Arcanum (9th level)': once(),
      "Dark One's Own Luck": once('short'), 'Hurl Through Hell': once(), 'Eldritch Master': once(),
    },
    wizard: { 'Arcane Recovery': once(), 'Signature Spell': () => ({ max: 2, recharge: 'short' }) },
  },
  '2024': {
    barbarian: { Rage: table('Rage', 'long', 1), 'Persistent Rage': once(), 'Intimidating Presence': once() },
    bard: { 'Bardic Inspiration': inspiration },
    cleric: { 'Channel Divinity': table('Channel Divinity', 'long', 1), 'Divine Intervention': once() },
    // Natural Recovery: one free circle spell and one slot recovery.
    druid: { 'Wild Shape': table('Wild Shape', 'long', 1), 'Wild Resurgence': once(), Archdruid: once(), 'Natural Recovery': () => ({ max: 2, recharge: 'long' }) },
    fighter: {
      'Second Wind': table('Second Wind', 'long', 1), 'Action Surge': (x) => ({ max: steps(x, 2, 17), recharge: 'short' }),
      Indomitable: (x) => ({ max: steps(x, 9, 13, 17), recharge: 'long' }),
    },
    monk: { "Monk's Focus": table("Monk's Focus", 'short'), 'Uncanny Metabolism': once(), 'Wholeness of Body': byMod('wis') },
    paladin: { 'Lay On Hands': layOnHands, "Paladin's Smite": once(), 'Channel Divinity': table('Channel Divinity', 'long', 1), 'Faithful Steed': once(), 'Holy Nimbus': once() },
    ranger: { 'Favored Enemy': (x) => ({ max: 1 + steps(x, 1, 5, 9, 13, 17), recharge: 'long' }), Tireless: byMod('wis'), "Nature's Veil": byMod('wis') },
    rogue: { 'Stroke of Luck': once('short') },
    sorcerer: { 'Innate Sorcery': () => ({ max: 2, recharge: 'long' }), 'Font of Magic': table('Font of Magic', 'long'), 'Dragon Wings': once(), 'Dragon Companion': once() },
    warlock: {
      'Magical Cunning': once(), 'Contact Patron': once(), 'Mystic Arcanum': (x) => ({ max: steps(x, 11, 13, 15, 17), recharge: 'long' }),
      "Dark One's Own Luck": byMod('cha'), 'Hurl Through Hell': once(),
    },
    wizard: { 'Arcane Recovery': once(), 'Signature Spells': () => ({ max: 2, recharge: 'short' }) },
  },
};

const byProf = (recharge: Feature['recharge']) => (x: Ctx): Limit => ({ max: proficiencyBonus(x.total), recharge });
/** Species traits, by the start of their name. */
const SPECIES_LIMITS: Record<Edition, Rules> = {
  '2014': { 'Breath Weapon': once('short'), 'Relentless Endurance': once() },
  '2024': {
    'Breath Weapon': byProf('long'), 'Relentless Endurance': once(), 'Adrenaline Rush': byProf('short'), Stonecunning: byProf('long'),
    'Giant Ancestry:': byProf('long'), 'Large Form': (x) => (x.total >= 5 ? { max: 1, recharge: 'long' } : null), 'Draconic Flight': (x) => (x.total >= 5 ? { max: 1, recharge: 'long' } : null),
  },
};

/** A feature's name without what changes as it grows: "(2 uses)", "(1/rest)", "(d8)", "(CR 1 or below)", "(2 dice)". */
export const baseName = (name: string): string =>
  name.replace(/\s*\((\d+|\d+ uses?|\d+\/rest|d\d+|CR [^)]*|\d+ di(e|ce)|\d+ (terrain )?types?|\d+ enemies)\)$/i, '').trim();

const classOf = (edition: Edition, k: ClassEntry): SrdClass | undefined =>
  SRD[edition].classes.find((x) => x.id === k.classId) ?? (k.classId?.includes(':') ? undefined : SRD[edition].classes.find((x) => x.name.toLowerCase() === k.name.trim().toLowerCase()));

/** The limit the rules give a feature on this sheet, or null when it has none (or isn't a rules feature). */
export function featureLimit(c: Character, f: Feature): Limit | null {
  if (f.uses) {
    const n = usesNow(c, f, f.uses);
    return n === 'unlimited' ? { max: 0, recharge: f.uses.recharge, unlimited: true } : { max: n, recharge: f.uses.recharge };
  }
  const ctx = (level: number, cls?: SrdClass): Ctx => ({
    edition: c.edition, level, total: totalLevel(c), mod: (a) => modifier(c.abilities[a]), table: (n) => cls?.levels[level - 1]?.uses[n] ?? 0,
  });
  for (const k of c.classes) {
    const cls = classOf(c.edition, k);
    if (!cls || k.level < 1 || !(f.source === cls.name || cls.subclasses.some((s) => s.name === f.source) || cls.subclass?.name === f.source)) continue;
    const rule = CLASS_LIMITS[c.edition][keyOf(cls)]?.[baseName(f.name)];
    return rule ? rule(ctx(k.level, cls)) : null;
  }
  const species = SRD[c.edition].species.some((s) => s.name === f.source || s.subraces.some((r) => r.name === f.source));
  if (!species) return null;
  const rule = Object.entries(SPECIES_LIMITS[c.edition]).find(([n]) => f.name === n || f.name.startsWith(n.endsWith(':') ? n : `${n}:`));
  return rule ? rule[1](ctx(totalLevel(c))) : null;
}

/** Set every rules feature's uses. Spent uses stay spent. Returns the same sheet when nothing changes. */
export function setFeatureLimits(c: Character): Character {
  let changed = false;
  const features = c.features.map((f) => {
    const l = featureLimit(c, f);
    if (!l) return f;
    const next: Feature = { ...f, usesMax: l.max, usesUsed: Math.min(f.usesUsed, l.max), recharge: l.recharge };
    for (const [key, v] of [['shortRegain', l.short], ['unlimited', l.unlimited], ['pool', l.pool]] as const) {
      if (v) Object.assign(next, { [key]: v }); else delete next[key];
    }
    if ((Object.keys({ ...f, ...next }) as (keyof Feature)[]).every((key) => f[key] === next[key])) return f;
    changed = true;
    return next;
  });
  return changed ? { ...c, features } : c;
}
