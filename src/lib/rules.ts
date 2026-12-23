import type { Ability, Character, Edition, Item, ItemModifier, ProfLevel } from './types';

export interface Part { label: string; value: number }

export const ABILITIES: { id: Ability; name: string }[] = [
  { id: 'str', name: 'Strength' },
  { id: 'dex', name: 'Dexterity' },
  { id: 'con', name: 'Constitution' },
  { id: 'int', name: 'Intelligence' },
  { id: 'wis', name: 'Wisdom' },
  { id: 'cha', name: 'Charisma' },
];

export const SKILLS: { id: string; name: string; ability: Ability }[] = [
  { id: 'acrobatics', name: 'Acrobatics', ability: 'dex' },
  { id: 'animalHandling', name: 'Animal Handling', ability: 'wis' },
  { id: 'arcana', name: 'Arcana', ability: 'int' },
  { id: 'athletics', name: 'Athletics', ability: 'str' },
  { id: 'deception', name: 'Deception', ability: 'cha' },
  { id: 'history', name: 'History', ability: 'int' },
  { id: 'insight', name: 'Insight', ability: 'wis' },
  { id: 'intimidation', name: 'Intimidation', ability: 'cha' },
  { id: 'investigation', name: 'Investigation', ability: 'int' },
  { id: 'medicine', name: 'Medicine', ability: 'wis' },
  { id: 'nature', name: 'Nature', ability: 'int' },
  { id: 'perception', name: 'Perception', ability: 'wis' },
  { id: 'performance', name: 'Performance', ability: 'cha' },
  { id: 'persuasion', name: 'Persuasion', ability: 'cha' },
  { id: 'religion', name: 'Religion', ability: 'int' },
  { id: 'sleightOfHand', name: 'Sleight of Hand', ability: 'dex' },
  { id: 'stealth', name: 'Stealth', ability: 'dex' },
  { id: 'survival', name: 'Survival', ability: 'wis' },
];

export const CONDITIONS = [
  'Blinded', 'Charmed', 'Deafened', 'Frightened', 'Grappled', 'Incapacitated', 'Invisible',
  'Paralyzed', 'Petrified', 'Poisoned', 'Prone', 'Restrained', 'Stunned', 'Unconscious',
];

export const MASTERIES_2024 = ['Cleave', 'Graze', 'Nick', 'Push', 'Sap', 'Slow', 'Topple', 'Vex'];

export const modifier = (score: number): number => Math.floor((score - 10) / 2);

export const signed = (n: number): string => (n >= 0 ? `+${n}` : `${n}`);

export const totalLevel = (c: Pick<Character, 'classes'>): number =>
  Math.max(1, c.classes.reduce((sum, k) => sum + Math.max(0, k.level), 0));

export const proficiencyBonus = (level: number): number => 2 + Math.floor((Math.max(1, Math.min(20, level)) - 1) / 4);

// ---------- item bonuses ----------

/** Items whose bonuses apply now: equipped, and attuned if they need attunement. */
export const activeItems = (c: Character): Item[] =>
  (c.items ?? []).filter((i) => i.equipped && (!i.requiresAttunement || i.attuned) && i.modifiers?.length);

/** Active items and features from Library books that change numbers (the ones that only count sometimes: while switched on). */
const modifierSources = (c: Character): { name: string; modifiers?: ItemModifier[] }[] =>
  [...activeItems(c), ...(c.features ?? []).filter((f) => f.modifiers?.length && (!f.when || f.on))];

/** Each item or feature bonus to a target, for breakdowns. */
export const itemBonusParts = (c: Character, target: string): Part[] =>
  modifierSources(c).flatMap((i) => i.modifiers!.filter((m) => m.target === target && !m.set).map((m) => ({ label: i.name, value: m.amount })));

export const itemBonus = (c: Character, ...targets: string[]): number =>
  targets.reduce((n, t) => n + itemBonusParts(c, t).reduce((x, p) => x + p.value, 0), 0);

/** Ability score after items: "set" items raise it to their number, then bonuses add. Max 30. */
export function abilityScore(c: Character, a: Ability): number {
  const sets = modifierSources(c).flatMap((i) => i.modifiers!.filter((m) => m.target === `score:${a}` && m.set).map((m) => m.amount));
  return Math.min(30, Math.max(c.abilities[a], ...sets) + itemBonus(c, `score:${a}`));
}

export const abilityMod = (c: Character, a: Ability): number => modifier(abilityScore(c, a));

export const saveBonus = (c: Character, a: Ability): number =>
  abilityMod(c, a) + (c.saveProfs.includes(a) ? proficiencyBonus(totalLevel(c)) : 0) + itemBonus(c, 'saves', `save:${a}`);

/** Ability check bonus with proficiency level; Jack of All Trades adds half proficiency (rounded down) when untrained. */
export function checkBonus(c: Character, a: Ability, prof: ProfLevel): number {
  const pb = proficiencyBonus(totalLevel(c));
  const extra = prof === 2 ? pb * 2 : prof === 1 ? pb : c.jackOfAllTrades ? Math.floor(pb / 2) : 0;
  return abilityMod(c, a) + extra + itemBonus(c, 'checks');
}

export function skillBonus(c: Character, skillId: string): number {
  const skill = SKILLS.find((s) => s.id === skillId);
  if (!skill) throw new Error(`Unknown skill ${skillId}`);
  return checkBonus(c, skill.ability, c.skills[skillId] ?? 0) + itemBonus(c, `skill:${skillId}`);
}

export const passive = (c: Character, skillId: string): number => 10 + skillBonus(c, skillId);

export const initiative = (c: Character): number => checkBonus(c, 'dex', 0) + c.initiativeBonus + itemBonus(c, 'initiative');

export function spellSaveDC(c: Character, a: Ability | '' | null = c.spellcasting.ability): number | null {
  return a ? 8 + proficiencyBonus(totalLevel(c)) + abilityMod(c, a) + itemBonus(c, 'spell-dc') : null;
}

export function spellAttack(c: Character, a: Ability | '' | null = c.spellcasting.ability): number | null {
  return a ? proficiencyBonus(totalLevel(c)) + abilityMod(c, a) + itemBonus(c, 'spell-attack') : null;
}

export function attackToHit(c: Character, attackId: string): number {
  const atk = c.attacks.find((x) => x.id === attackId);
  if (!atk) throw new Error(`Unknown attack ${attackId}`);
  return abilityMod(c, atk.ability) + (atk.proficient ? proficiencyBonus(totalLevel(c)) : 0) + atk.bonus + itemBonus(c, 'attack');
}

export function attackDamage(c: Character, attackId: string): string {
  const atk = c.attacks.find((x) => x.id === attackId);
  if (!atk) throw new Error(`Unknown attack ${attackId}`);
  const flat = abilityMod(c, atk.ability) + atk.bonus + itemBonus(c, 'damage');
  const dice = atk.damage.trim() || '0';
  return flat === 0 ? dice : `${dice}${flat > 0 ? '+' : ''}${flat}`;
}

export const carryingCapacity = (c: Character): number => abilityScore(c, 'str') * 15;

export const carriedWeight = (c: Character): number =>
  Math.round(c.items.reduce((sum, i) => sum + i.qty * i.weight, 0) * 100) / 100;

export const attunedCount = (c: Character): number => c.items.filter((i) => i.attuned).length;
export const MAX_ATTUNED = 3;

/** What the current exhaustion level does under the character's rules. */
export function exhaustionEffects(edition: Edition, level: number): string[] {
  if (level <= 0) return [];
  if (level >= 6) return ['Death'];
  if (edition === '2024') return [`−${2 * level} to d20 tests`, `−${5 * level} ft speed`];
  const table = [
    'Disadvantage on ability checks',
    'Speed halved',
    'Disadvantage on attack rolls and saving throws',
    'Hit point maximum halved',
    'Speed reduced to 0',
  ];
  return table.slice(0, level);
}

export const inspirationLabel = (edition: Edition): string => (edition === '2024' ? 'Heroic Inspiration' : 'Inspiration');

/** Damage goes to temp HP first. Returns a new character. */
export function applyDamage(c: Character, amount: number): Character {
  const n = Math.max(0, Math.floor(amount));
  const fromTemp = Math.min(c.hp.temp, n);
  const current = Math.max(0, c.hp.current - (n - fromTemp));
  // Dropping to 0 HP leaves you incapacitated, which ends concentration.
  const spellcasting = current === 0 && c.spellcasting.concentration ? { ...c.spellcasting, concentration: '' } : c.spellcasting;
  return { ...c, hp: { ...c.hp, temp: c.hp.temp - fromTemp, current }, spellcasting };
}

/** Healing can't go above max; coming back from 0 HP clears death saves. */
export function applyHealing(c: Character, amount: number): Character {
  const n = Math.max(0, Math.floor(amount));
  const current = Math.min(c.hp.max, c.hp.current + n);
  const deathSaves = c.hp.current === 0 && current > 0 ? { successes: 0, failures: 0 } : c.deathSaves;
  return { ...c, hp: { ...c.hp, current }, deathSaves };
}

/** Short rest: pact slots and short-rest features come back. Hit dice are spent separately. */
export function shortRest(c: Character): Character {
  return {
    ...c,
    spellcasting: { ...c.spellcasting, pact: { ...c.spellcasting.pact, used: 0 }, innate: false, metaNote: null },
    features: c.features.map((f) => (f.recharge === 'short' ? { ...f, usesUsed: 0 } : f.shortRegain ? { ...f, usesUsed: Math.max(0, f.usesUsed - f.shortRegain) } : f)),
    items: regainCharges(c.items, ['short rest', 'short or long rest']),
    turn: { action: false, bonus: false, reaction: false, movement: false },
  };
}

/** Items that regain all their charges at one of these times get them back. Dice amounts are rolled in the rest sheet. */
export function regainCharges(items: Item[], times: string[]): Item[] {
  return items.map((i) => (i.charges && i.charges.regain === 'all' && times.includes(i.charges.when) ? { ...i, charges: { ...i.charges, used: 0 } } : i));
}

/**
 * Long rest: full HP, slots and features reset, exhaustion −1.
 * Hit dice: 2014 regains half the total (min 1), 2024 regains all.
 */
export function longRest(c: Character): Character {
  const total = c.classes.reduce((s, k) => s + k.level, 0);
  let regain = c.edition === '2024' ? total : Math.max(1, Math.floor(total / 2));
  // Give back the biggest dice first.
  const order = c.classes.map((_k, i) => i).sort((a, b) => c.classes[b].hitDie - c.classes[a].hitDie);
  const classes = c.classes.map((k) => ({ ...k }));
  for (const i of order) {
    const back = Math.min(regain, classes[i].hitDiceUsed);
    classes[i].hitDiceUsed -= back;
    regain -= back;
  }
  const s = shortRest(c);
  return {
    ...s,
    classes,
    hp: { ...c.hp, current: c.hp.max, temp: 0 },
    deathSaves: { successes: 0, failures: 0 },
    exhaustion: Math.max(0, c.exhaustion - 1),
    spellcasting: {
      ...s.spellcasting,
      slots: c.spellcasting.slots.map((sl) => ({ ...sl, used: 0 })),
      // Font of Magic slots vanish; Sorcerous Restoration can be used again.
      made: undefined,
      restoreUsed: false,
    },
    features: c.features.map((f) => ({ ...f, usesUsed: 0 })),
    // A long rest stands in for a night: dawn, dusk and midnight items recharge too.
    items: regainCharges(s.items, ['long rest', 'dawn', 'dusk', 'midnight']),
    // Allies rest with you.
    followers: c.followers?.map((f) => (f.block ? { ...f, hp: { ...f.hp, current: f.hp.max, temp: 0 } } : f)),
  };
}

export const classSummary = (c: Character): string =>
  c.classes.filter((k) => k.name.trim()).map((k) => `${k.name} ${k.level}`).join(' / ') || `Level ${totalLevel(c)}`;

const partsTotal = (parts: Part[]) => parts.reduce((n, p) => n + p.value, 0);

/**
 * AC and what adds up to it. Created characters: equipped armor (or the best unarmored rule) plus an equipped shield.
 * Hand-made sheets: the number typed in.
 */
export function acBreakdown(c: Character): { total: number; parts: Part[] } {
  if (!c.locked) return { total: c.ac, parts: [{ label: 'Set by hand', value: c.ac }] };
  const dex = abilityMod(c, 'dex');
  const equipped = c.items.filter((i) => i.equipped && i.armor);
  const armor = equipped.find((i) => i.armor!.category !== 'Shield');
  const shield = equipped.find((i) => i.armor!.category === 'Shield');
  let parts: Part[];
  if (armor) {
    const a = armor.armor!;
    parts = [{ label: armor.name, value: a.base }];
    if (armor.magicBonus) parts.push({ label: `${armor.name} (magic)`, value: armor.magicBonus });
    if (a.dex) parts.push({ label: a.maxDex === null ? 'DEX' : `DEX (max ${a.maxDex})`, value: a.maxDex === null ? dex : Math.min(dex, a.maxDex) });
    // Defense fighting style: +1 AC while wearing armor.
    if (c.features.some((f) => f.name === 'Fighting Style: Defense')) parts.push({ label: 'Defense (fighting style)', value: 1 });
  } else {
    parts = [{ label: 'Unarmored', value: 10 }, { label: 'DEX', value: dex }];
    const u = c.unarmored;
    if (u && (u.shieldAllowed || !shield)) {
      const alt: Part[] = [{ label: u.name, value: u.base }, { label: 'DEX', value: dex }, ...u.abilities.map((a) => ({ label: a.toUpperCase(), value: abilityMod(c, a) }))];
      if (partsTotal(alt) > partsTotal(parts)) parts = alt;
    }
  }
  if (shield) parts.push({ label: shield.name, value: shield.armor!.base + (shield.magicBonus ?? 0) });
  // Worn items such as a Ring of Protection; an item that needs attunement only counts once attuned.
  parts.push(...itemBonusParts(c, 'ac'));
  return { total: partsTotal(parts), parts };
}

/** Speed after exhaustion, and where it comes from. */
export function speedBreakdown(c: Character): { total: number; parts: Part[] } {
  const parts: Part[] = [{ label: c.locked ? c.speedSource || 'Species' : 'Set by hand', value: c.speed }, ...(c.locked ? itemBonusParts(c, 'speed') : [])];
  const ex = c.exhaustion;
  const base = partsTotal(parts);
  if (ex > 0 && c.edition === '2024') parts.push({ label: `Exhaustion ${ex}`, value: -5 * ex });
  if (ex >= 5 && c.edition === '2014') parts.push({ label: `Exhaustion ${ex} (speed 0)`, value: -base });
  else if (ex >= 2 && c.edition === '2014') parts.push({ label: `Exhaustion ${ex} (halved)`, value: -Math.ceil(base / 2) });
  return { total: Math.max(0, partsTotal(parts)), parts };
}

/** Canonical key for a weapon or weapon proficiency: "Crossbows, light", "light-crossbow", "crossbow-light" all match. */
export const weaponKey = (s: string): string =>
  s.toLowerCase().split(/[^a-z]+/).filter(Boolean)
    .map((w) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w))
    .sort().join('-');

/** DC of the CON save to keep concentrating after damage: 10 or half the damage, whichever is higher (2024: max 30). */
export function concentrationDC(edition: Edition, damage: number): number {
  const dc = Math.max(10, Math.floor(Math.max(0, damage) / 2));
  return edition === '2024' ? Math.min(30, dc) : dc;
}
