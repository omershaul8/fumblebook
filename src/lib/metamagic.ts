// Sorcerer: sorcery points (kept as the uses of the Font of Magic feature), Font of Magic swaps between slots and
// points, the Metamagic options a sorcerer knows, and casting a spell with metamagic. Pure logic, no React.
import DATA from '../data/metamagic.json';
import { newId } from './character';
import { abilityMod, spellSaveDC, totalLevel } from './rules';
import { localId } from './srd';
import type { Character, Edition, Spell } from './types';

export interface MetaOption { name: string; cost: number | 'level'; desc: string }

const LIST = DATA as Record<Edition, MetaOption[]>;
let extra: Record<Edition, MetaOption[]> = { '2014': [], '2024': [] };
/** Metamagic from switched-on Library books. */
export const setBookMetamagic = (lists: Record<Edition, MetaOption[]>): void => { extra = lists; };
/** The free rules' options, without Library books. */
export const freeMetamagic = (edition: Edition): MetaOption[] => LIST[edition];
export const metamagicList = (edition: Edition): MetaOption[] => (extra[edition].length ? [...LIST[edition], ...extra[edition]] : LIST[edition]);

/** Options that can join another option on the same spell. */
export const STACKS = ['Empowered Spell', 'Seeking Spell'];

/** How many Metamagic options a sorcerer level adds (2014: 2 at 3rd, +1 at 10th and 17th; 2024: 2 at 2nd, +2 at 10th and 17th). */
export function metamagicGain(edition: Edition, sorcererLevel: number): number {
  const t: Record<number, number> = edition === '2024' ? { 2: 2, 10: 2, 17: 2 } : { 3: 2, 10: 1, 17: 1 };
  return t[sorcererLevel] ?? 0;
}

export const sorcererLevel = (c: Character): number =>
  c.classes.filter((k) => localId(k.classId ?? k.name.trim().toLowerCase()) === 'sorcerer').reduce((n, k) => n + k.level, 0);

// ---------- sorcery points ----------

const POINTS = /^(Font of Magic|Sorcery Points)\b/i;
const pointsIndex = (c: Character): number => c.features.findIndex((f) => POINTS.test(f.name) && f.usesMax > 0);

/** Current and max sorcery points, or null when the character has none. */
export function sorceryPoints(c: Character): { left: number; max: number } | null {
  const f = c.features[pointsIndex(c)];
  return f ? { left: Math.max(0, f.usesMax - f.usesUsed), max: f.usesMax } : null;
}

/** Set the points left (kept between 0 and the max). */
export function setPoints(c: Character, left: number): Character {
  const i = pointsIndex(c);
  if (i < 0) return c;
  const f = c.features[i];
  const used = f.usesMax - Math.max(0, Math.min(f.usesMax, left));
  return { ...c, features: c.features.map((x, j) => (j === i ? { ...x, usesUsed: used } : x)) };
}

/** Points a hand-made sheet should have and doesn't: one per sorcerer level from level 2. 0 when all is well. */
export const missingPoints = (c: Character): number => {
  const level = sorcererLevel(c);
  return !c.locked && level >= 2 && (sorceryPoints(c)?.max ?? 0) < level ? Math.min(20, level) : 0;
};
/** Give a hand-made sheet its sorcery points, on its own Font of Magic feature if it has one. */
export function addPoints(c: Character): Character {
  const max = missingPoints(c);
  if (!max) return c;
  const counted = pointsIndex(c);
  const at = counted >= 0 ? counted : c.features.findIndex((f) => POINTS.test(f.name));
  if (at >= 0) return { ...c, features: c.features.map((f, i) => (i === at ? { ...f, usesMax: max, recharge: 'long' } : f)) };
  return { ...c, features: [...c.features, { id: newId(), name: 'Font of Magic', source: 'Sorcerer', description: 'Your sorcery points.', usesMax: max, usesUsed: 0, recharge: 'long' }] };
}

// ---------- Innate Sorcery (2024) ----------

const innateIndex = (c: Character): number => (c.edition === '2024' ? c.features.findIndex((f) => /^Innate Sorcery\b/.test(f.name)) : -1);
export const hasInnate = (c: Character): boolean => innateIndex(c) >= 0;
export const innateOn = (c: Character): boolean => hasInnate(c) && !!c.spellcasting.innate;
/** How it can be started now: a use, 2 sorcery points (Sorcery Incarnate, when the uses are gone), free on sheets that don't count its uses, or not at all. */
export function innateCost(c: Character): 'use' | 'points' | 'free' | null {
  const f = c.features[innateIndex(c)];
  if (!f) return null;
  if (!f.usesMax) return 'free';
  if (f.usesUsed < f.usesMax) return 'use';
  return c.features.some((x) => /^Sorcery Incarnate/.test(x.name)) && (sorceryPoints(c)?.left ?? 0) >= 2 ? 'points' : null;
}
export function startInnate(c: Character): Character {
  const cost = innateCost(c);
  if (!cost || innateOn(c)) return c;
  const at = innateIndex(c);
  const n: Character = { ...c, spellcasting: { ...c.spellcasting, innate: true } };
  if (cost === 'points') return setPoints(n, sorceryPoints(c)!.left - 2);
  return cost === 'use' ? { ...n, features: c.features.map((f, i) => (i === at ? { ...f, usesUsed: f.usesUsed + 1 } : f)) } : n;
}
export const endInnate = (c: Character): Character => ({ ...c, spellcasting: { ...c.spellcasting, innate: false } });

/** Is this a sorcerer spell? Spells without a source belong to the sheet's first class. */
const sorcererSpell = (c: Character, s: Spell): boolean => {
  const mine = c.classes.filter((k) => localId(k.classId ?? k.name.trim().toLowerCase()) === 'sorcerer');
  return mine.some((k) => s.source === k.name) || (!s.source && c.classes[0] === mine[0] && !!mine[0]);
};
/** Innate Sorcery is active and helps this spell. */
export const innateHelps = (c: Character, s: Spell): boolean => innateOn(c) && sorcererSpell(c, s);
export const castDC = (c: Character, s: Spell): number | null => { const dc = spellSaveDC(c, s.ability); return dc === null ? null : dc + (innateHelps(c, s) ? 1 : 0); };
export const INNATE_ADVANTAGE = 'Innate Sorcery: advantage on sorcerer spell attacks';

/** Arcane Apotheosis: one Metamagic option each turn costs nothing during Innate Sorcery. */
export const freeOption = (c: Character): boolean => innateOn(c) && !c.turn.freeMeta && c.features.some((f) => /^Arcane Apotheosis/.test(f.name));

/** Seeking Spell's reroll: null when it can't be paid, else its cost (0 while Arcane Apotheosis has its free option left this turn). */
export function seekCost(c: Character): number | null {
  if (!knownMetamagic(c).some((o) => o.name === 'Seeking Spell')) return null;
  return freeOption(c) ? 0 : (sorceryPoints(c)?.left ?? 0) > 0 ? 1 : null;
}
export function paySeeking(c: Character): Character {
  const cost = seekCost(c);
  if (cost === null) return c;
  return cost ? setPoints(c, sorceryPoints(c)!.left - cost) : { ...c, turn: { ...c.turn, freeMeta: true } };
}

// ---------- Font of Magic ----------

/** Points to make a slot of level 1–5, and the 2024 minimum sorcerer level for it. */
export const SLOT_COST = [0, 2, 3, 5, 6, 7];
const MIN_LEVEL_2024 = [0, 2, 3, 5, 7, 9];

export const madeSlots = (c: Character, level: number): number => c.spellcasting.made?.[level - 1] ?? 0;
/** Slots of a level including made ones. */
export const slotTotal = (c: Character, level: number): number => (c.spellcasting.slots[level - 1]?.max ?? 0) + madeSlots(c, level);
export const slotsLeft = (c: Character, level: number): number => Math.max(0, slotTotal(c, level) - (c.spellcasting.slots[level - 1]?.used ?? 0));

/** Slot levels that can be made now, with their cost and whether there are enough points. */
export function slotOptions(c: Character): { level: number; cost: number; ok: boolean; why?: string }[] {
  const pts = sorceryPoints(c);
  const lvl = sorcererLevel(c);
  return [1, 2, 3, 4, 5].map((level) => {
    const cost = SLOT_COST[level];
    if (c.edition === '2024' && lvl < MIN_LEVEL_2024[level]) return { level, cost, ok: false, why: `sorcerer level ${MIN_LEVEL_2024[level]}` };
    if (!pts || pts.left < cost) return { level, cost, ok: false, why: 'not enough points' };
    return { level, cost, ok: true };
  });
}

/** Turn sorcery points into one spell slot (vanishes on a long rest). */
export function pointsToSlot(c: Character, level: number): Character {
  const opt = slotOptions(c).find((o) => o.level === level);
  const pts = sorceryPoints(c);
  if (!opt?.ok || !pts) return c;
  const made = Array.from({ length: 9 }, (_, i) => c.spellcasting.made?.[i] ?? 0);
  made[level - 1] += 1;
  return setPoints({ ...c, spellcasting: { ...c.spellcasting, made } }, pts.left - opt.cost);
}

/** Points a slot would give: its level, but never past the max. */
export function slotGain(c: Character, level: number): number {
  const pts = sorceryPoints(c);
  return pts ? Math.min(level, pts.max - pts.left) : 0;
}

/** Spend a spell slot (level 1–9, or 'pact') to gain sorcery points equal to its level. */
export function slotToPoints(c: Character, slot: number | 'pact'): Character {
  const pts = sorceryPoints(c);
  if (!pts) return c;
  const sc = c.spellcasting;
  if (slot === 'pact') {
    if (sc.pact.used >= sc.pact.max) return c;
    return setPoints({ ...c, spellcasting: { ...sc, pact: { ...sc.pact, used: sc.pact.used + 1 } } }, pts.left + slotGain(c, sc.pact.level));
  }
  if (slotsLeft(c, slot) <= 0) return c;
  const slots = sc.slots.map((s, i) => (i === slot - 1 ? { ...s, used: s.used + 1 } : s));
  return setPoints({ ...c, spellcasting: { ...sc, slots } }, pts.left + slotGain(c, slot));
}

/** Short rest: 2024 Sorcerous Restoration (5th level, once per long rest) regains up to half the sorcerer level. */
export function restoreAmount(c: Character): number {
  const pts = sorceryPoints(c);
  const lvl = sorcererLevel(c);
  if (!pts || c.edition !== '2024' || lvl < 5 || c.spellcasting.restoreUsed) return 0;
  return Math.min(Math.floor(lvl / 2), pts.max - pts.left);
}

export function sorcerousRestoration(c: Character): Character {
  const n = restoreAmount(c);
  if (!n) return c;
  const pts = sorceryPoints(c)!;
  return setPoints({ ...c, spellcasting: { ...c.spellcasting, restoreUsed: true } }, pts.left + n);
}

/** 2014 Sorcerous Restoration (20th level): 4 points back on every short rest. */
export const shortRestPoints = (c: Character): number => {
  const pts = sorceryPoints(c);
  return pts && c.edition === '2014' && sorcererLevel(c) >= 20 ? Math.min(4, pts.max - pts.left) : 0;
};

// ---------- known metamagic ----------

const KNOWN = /^Metamagic:\s*(?:Metamagic:\s*)?(.+)$/;

/** The Metamagic options the character knows (features named "Metamagic: Quickened Spell"). */
export function knownMetamagic(c: Character): MetaOption[] {
  const out: MetaOption[] = [];
  for (const f of c.features) {
    const name = f.name.match(KNOWN)?.[1]?.trim();
    if (!name || out.some((o) => o.name === name)) continue;
    out.push(metamagicList(c.edition).find((o) => o.name.toLowerCase() === name.toLowerCase()) ?? { name, cost: 1, desc: f.description });
  }
  return out;
}

/** Points an option costs on a spell of this level (2014 Twinned: the spell's level, 1 for a cantrip). */
export const metaCost = (o: MetaOption, spellLevel: number): number => (o.cost === 'level' ? Math.max(1, spellLevel) : o.cost);

export const costText = (o: MetaOption): string => (o.cost === 'level' ? 'spell lvl' : `${o.cost} pt${o.cost === 1 ? '' : 's'}`);

/** Options that make sense for this spell, with why not for the others. */
export function metaFits(o: MetaOption, s: Spell, edition: Edition): string | null {
  const text = `${s.description ?? ''} ${s.higher ?? ''}`;
  switch (o.name) {
    case 'Quickened Spell': return /^1 action$|^action$/i.test((s.castingTime ?? '').trim()) || !s.castingTime ? null : 'only for spells cast with an action';
    case 'Distant Spell': return /^self\b/i.test(s.range ?? '') ? 'not for range Self' : null;
    case 'Extended Spell': return /instantaneous/i.test(s.duration ?? '') || /round/i.test(s.duration ?? '') ? 'needs a duration of 1 minute or more' : null;
    case 'Careful Spell': case 'Heightened Spell': return /saving throw|\bsave\b/i.test(text) ? null : 'needs a saving throw';
    case 'Empowered Spell': return /\d+d\d+/.test(text) && /damage/i.test(text) ? null : 'needs damage dice';
    // 2024: only Acid, Cold, Fire, Lightning, Poison or Thunder damage can be swapped.
    case 'Transmuted Spell': return /\d+d\d+[^.]*\b(acid|cold|fire|lightning|poison|thunder)\b/i.test(text) ? null : 'needs acid, cold, fire, lightning, poison or thunder damage';
    case 'Twinned Spell': {
      if (edition === '2024') return /additional creature|one additional/i.test(s.higher ?? '') || /additional creature for each slot level/i.test(text) ? null : 'needs a spell that targets one more creature with a higher slot';
      if (/^self\b/i.test(s.range ?? '')) return 'not for range Self';
      return /\b(two|three|more than one) (beams|rays)\b|each creature|creatures? (?:of your choice )?within|-foot[- ](?:radius|cone|cube|sphere|line|emanation)/i.test(text) ? 'can hit more than one creature' : null;
    }
    case 'Seeking Spell': return /attack/i.test(text) ? null : 'needs an attack roll';
    default: return null;
  }
}

/** How many options (besides Empowered and Seeking) can go on one spell: 2024 Sorcery Incarnate allows two during Innate Sorcery. */
export const metaLimit = (c: Character, innate: boolean): number =>
  c.edition === '2024' && innate && c.features.some((f) => /^Sorcery Incarnate/.test(f.name)) ? 2 : 1;

/** Whether a set of picked options is allowed together. */
export const metaComboOk = (picked: string[], limit: number): boolean => picked.filter((n) => !STACKS.includes(n)).length <= limit;

// ---------- casting ----------

const ORD = ['', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th'];

/**
 * The spell's damage dice at a slot level: the first "NdM" in its text, plus "increases by XdY for each slot level
 * above N" (leveled spells) or the cantrip steps at character levels 5, 11 and 17. Empty when it has none.
 */
export function spellDamage(s: Spell, slotLevel: number, charLevel: number): string {
  const text = s.description ?? '';
  const m = text.match(/(\d+)d(\d+)(?:\s*\+\s*(\d+)\b)?/);
  if (!m || !/damage/i.test(text)) return '';
  let count = Number(m[1]);
  const sides = Number(m[2]);
  const up = (s.higher ?? '').match(/(?:increases|increase) by (\d+)d(\d+) for (?:each|every) (?:spell )?slot level above/i);
  if (s.level > 0 && up && Number(up[2]) === sides) count += Number(up[1]) * Math.max(0, slotLevel - s.level);
  if (s.level === 0 && /when you reach (?:5th level|levels? 5)/i.test(`${text} ${s.higher ?? ''}`)) count *= 1 + [5, 11, 17].filter((l) => charLevel >= l).length;
  return `${count}d${sides}${m[3] ? `+${m[3]}` : ''}`;
}

/** Damage type named right after the dice ("8d6 fire damage"). */
export const spellDamageType = (s: Spell): string => (s.description ?? '').match(/\d+d\d+(?:\s*\+\s*\d+)?\s+(\w+)\s+damage/i)?.[1]?.toLowerCase() ?? '';

/** Beams a cantrip makes at a character level (Eldritch Blast: 2 at 5, 3 at 11, 4 at 17); 1 for other spells. */
export function spellBeams(s: Spell, charLevel: number): number {
  if (s.level !== 0 || !/\b(?:two|more than one) beams?\b/i.test(`${s.description ?? ''} ${s.higher ?? ''}`)) return 1;
  return 1 + [5, 11, 17].filter((l) => charLevel >= l).length;
}

/** Ability of the saving throw a spell asks for ("Dexterity"), or ''. */
export const spellSave = (s: Spell): string => (s.description ?? '').match(/\b(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) saving throw/i)?.[1] ?? '';

/** Whether the spell makes a spell attack. */
export const isSpellAttack = (s: Spell): boolean => /spell attack/i.test(s.description ?? '');

/** Mystic Arcanum: the feature that casts this spell without a slot (2014 has one per spell level). */
const arcanumIndex = (c: Character, s: Spell): number => (s.source !== 'Mystic Arcanum' ? -1
  : c.features.findIndex((f) => f.name === 'Mystic Arcanum' || f.name === `Mystic Arcanum (${s.level}th level)`));
export function arcanumLeft(c: Character, s: Spell): number {
  const f = c.features[arcanumIndex(c, s)];
  return f ? Math.max(0, f.usesMax - f.usesUsed) : 0;
}

/** A species spell's own castings without a slot. */
const freeIndex = (c: Character, s: Spell): number => (s.srdId ? c.features.findIndex((f) => f.spellId === s.srdId && f.usesUsed < f.usesMax) : -1);

/** Slot choices to cast a spell: levels at or above the spell's with a slot left, and the pact slot. */
export function castSlots(c: Character, s: Spell): { key: string; level: number; label: string }[] {
  if (s.level === 0) return [];
  const out: { key: string; level: number; label: string }[] = [];
  if (arcanumLeft(c, s) > 0) out.push({ key: 'arcanum', level: s.level, label: 'Arcanum' });
  const free = c.features[freeIndex(c, s)];
  if (free) out.push({ key: 'free', level: free.spellLevel ?? s.level, label: 'Free' });
  for (let l = s.level; l <= 9; l++) if (slotsLeft(c, l) > 0) out.push({ key: String(l), level: l, label: ORD[l] });
  const p = c.spellcasting.pact;
  if (p.max > p.used && p.level >= s.level) out.push({ key: 'pact', level: p.level, label: `Pact ${ORD[p.level]}` });
  if (s.ritual) out.push({ key: 'ritual', level: s.level, label: 'Ritual' });
  return out;
}

/** Cast: spend the slot and the metamagic points; a concentration spell becomes the one you concentrate on. Null when it can't be paid. */
export function castSpell(c: Character, s: Spell, slotKey: string | null, metas: string[], lines: string[] = []): Character | null {
  const sc = c.spellcasting;
  let next: Character = c;
  let level = s.level;
  if (s.level > 0 && slotKey !== 'ritual') {
    if (slotKey === 'arcanum') {
      if (arcanumLeft(c, s) <= 0) return null;
      const at = arcanumIndex(c, s);
      next = { ...next, features: c.features.map((f, i) => (i === at ? { ...f, usesUsed: f.usesUsed + 1 } : f)) };
    } else if (slotKey === 'free') {
      const at = freeIndex(c, s);
      if (at < 0) return null;
      level = c.features[at].spellLevel ?? s.level;
      next = { ...next, features: c.features.map((f, i) => (i === at ? { ...f, usesUsed: f.usesUsed + 1 } : f)) };
    } else if (slotKey === 'pact') {
      if (sc.pact.used >= sc.pact.max) return null;
      level = sc.pact.level;
      next = { ...next, spellcasting: { ...sc, pact: { ...sc.pact, used: sc.pact.used + 1 } } };
    } else {
      const l = Number(slotKey);
      if (!l || slotsLeft(c, l) <= 0) return null;
      level = l;
      next = { ...next, spellcasting: { ...sc, slots: sc.slots.map((x, i) => (i === l - 1 ? { ...x, used: x.used + 1 } : x)) } };
    }
  }
  const cost = metaTotal(c, s, level, metas);
  const pts = sorceryPoints(c);
  if (cost > 0) {
    if (!pts || pts.left < cost) return null;
    next = setPoints(next, pts.left - cost);
  }
  if (metas.length && freeOption(c)) next = { ...next, turn: { ...next.turn, freeMeta: true } };
  if (lines.length || sc.metaNote) next = { ...next, spellcasting: { ...next.spellcasting, metaNote: lines.length ? { spell: s.name, lines } : null } };
  if (s.concentration) next = { ...next, spellcasting: { ...next.spellcasting, concentration: s.name } };
  return next;
}

/** Points for the picked options; with Arcane Apotheosis the dearest one is free once a turn. */
export function metaTotal(c: Character, s: Spell, slotLevel: number, metas: string[]): number {
  const known = knownMetamagic(c);
  const costs = metas.map((name) => { const o = known.find((k) => k.name === name); return o ? metaCost(o, c.edition === '2014' ? slotLevel : s.level) : 0; });
  return costs.reduce((n, x) => n + x, 0) - (freeOption(c) ? Math.max(0, ...costs) : 0);
}

// ---------- what an option does to this casting ----------

const TRANSMUTE = ['acid', 'cold', 'fire', 'lightning', 'poison', 'thunder'];
/** The damage type Transmuted Spell can change, and what it can become. `from` is '' when the spell lets you choose its type. */
export function transmuteTypes(s: Spell): { from: string; to: string[] } {
  const main = spellDamageType(s);
  const from = TRANSMUTE.includes(main) ? main : (s.description ?? '').match(/\d+d\d+[^.]*?\b(acid|cold|fire|lightning|poison|thunder) damage/i)?.[1].toLowerCase() ?? '';
  return { from, to: TRANSMUTE.filter((t) => t !== from) };
}
/** Damage type the roll shows once the spell is transmuted. */
export const transmutedType = (s: Spell, to: string): string => { const main = spellDamageType(s); return to && (!main || main === transmuteTypes(s).from) ? to : main; };

/** The spell's level for its effects: 2024 Twinned Spell counts it one higher than the slot. */
export const effectLevel = (c: Character, slotLevel: number, metas: string[]): number => Math.min(9, slotLevel + (c.edition === '2024' && slotLevel > 0 && metas.includes('Twinned Spell') ? 1 : 0));

/** Options that act on somebody: what to ask for. */
export function metaTarget(c: Character, name: string): string | null {
  if (name === 'Twinned Spell') return c.edition === '2024' ? 'Extra target' : 'Second target';
  if (name === 'Heightened Spell') return 'Who has disadvantage';
  if (name === 'Careful Spell') return `Protected creatures (up to ${empowerDice(c)})`;
  return null;
}

/** What the picked options do, in words, with the names the player typed. */
export function metaLines(c: Character, s: Spell, slotLevel: number, metas: string[], targets: Record<string, string>, damageType: string): string[] {
  const who = (name: string, other: string) => targets[name]?.trim() || other;
  const is2024 = c.edition === '2024';
  return metas.flatMap((m) => {
    if (m === 'Twinned Spell') return [is2024 ? `Twinned: counts as level ${effectLevel(c, slotLevel, metas)}, so it also targets ${who(m, 'one more creature')}` : `Twinned: also targets ${who(m, 'a second creature')}`];
    if (m === 'Heightened Spell') return [`Heightened: ${who(m, 'one target')} has disadvantage on ${is2024 ? 'saves' : 'the first save'} against it`];
    if (m === 'Careful Spell') return [`Careful: ${who(m, `up to ${empowerDice(c)} creature${empowerDice(c) === 1 ? '' : 's'}`)} succeed on the save${is2024 ? ' and take no damage where a success halves it' : ''}`];
    if (m === 'Transmuted Spell' && damageType) return [`Transmuted: ${transmuteTypes(s).from || 'its'} damage becomes ${damageType}`];
    return [];
  });
}

/** Dice Empowered Spell can reroll: the Charisma modifier, at least one. */
export const empowerDice = (c: Character): number => Math.max(1, abilityMod(c, 'cha'));

export const charLevel = (c: Character): number => totalLevel(c);
