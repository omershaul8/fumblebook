import type { Ability, Character, Edition, ProfLevel } from './types';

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

export const abilityMod = (c: Character, a: Ability): number => modifier(c.abilities[a]);

export const saveBonus = (c: Character, a: Ability): number =>
  abilityMod(c, a) + (c.saveProfs.includes(a) ? proficiencyBonus(totalLevel(c)) : 0);

/** Ability check bonus with proficiency level; Jack of All Trades adds half proficiency (rounded down) when untrained. */
export function checkBonus(c: Character, a: Ability, prof: ProfLevel): number {
  const pb = proficiencyBonus(totalLevel(c));
  const extra = prof === 2 ? pb * 2 : prof === 1 ? pb : c.jackOfAllTrades ? Math.floor(pb / 2) : 0;
  return abilityMod(c, a) + extra;
}

export function skillBonus(c: Character, skillId: string): number {
  const skill = SKILLS.find((s) => s.id === skillId);
  if (!skill) throw new Error(`Unknown skill ${skillId}`);
  return checkBonus(c, skill.ability, c.skills[skillId] ?? 0);
}

export const passive = (c: Character, skillId: string): number => 10 + skillBonus(c, skillId);

export const initiative = (c: Character): number => checkBonus(c, 'dex', 0) + c.initiativeBonus;

export function spellSaveDC(c: Character): number | null {
  const a = c.spellcasting.ability;
  return a ? 8 + proficiencyBonus(totalLevel(c)) + abilityMod(c, a) : null;
}

export function spellAttack(c: Character): number | null {
  const a = c.spellcasting.ability;
  return a ? proficiencyBonus(totalLevel(c)) + abilityMod(c, a) : null;
}

export function attackToHit(c: Character, attackId: string): number {
  const atk = c.attacks.find((x) => x.id === attackId);
  if (!atk) throw new Error(`Unknown attack ${attackId}`);
  return abilityMod(c, atk.ability) + (atk.proficient ? proficiencyBonus(totalLevel(c)) : 0) + atk.bonus;
}

export function attackDamage(c: Character, attackId: string): string {
  const atk = c.attacks.find((x) => x.id === attackId);
  if (!atk) throw new Error(`Unknown attack ${attackId}`);
  const flat = abilityMod(c, atk.ability) + atk.bonus;
  const dice = atk.damage.trim() || '0';
  return flat === 0 ? dice : `${dice}${flat > 0 ? '+' : ''}${flat}`;
}

export const carryingCapacity = (c: Character): number => c.abilities.str * 15;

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
  return { ...c, hp: { ...c.hp, temp: c.hp.temp - fromTemp, current } };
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
    spellcasting: { ...c.spellcasting, pact: { ...c.spellcasting.pact, used: 0 } },
    features: c.features.map((f) => (f.recharge === 'short' ? { ...f, usesUsed: 0 } : f)),
    turn: { action: false, bonus: false, reaction: false, movement: false },
  };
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
    },
    features: c.features.map((f) => ({ ...f, usesUsed: 0 })),
  };
}

export const classSummary = (c: Character): string =>
  c.classes.filter((k) => k.name.trim()).map((k) => `${k.name} ${k.level}`).join(' / ') || `Level ${totalLevel(c)}`;
