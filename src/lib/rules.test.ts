import { describe, expect, it } from 'vitest';
import { newCharacter, parseSaveFile, toSaveFile } from './character';
import {
  concentrationDC,
  acBreakdown, applyDamage, applyHealing, attackDamage, attackToHit, carriedWeight, exhaustionEffects, initiative, longRest,
  modifier, passive, proficiencyBonus, saveBonus, shortRest, skillBonus, speedBreakdown, spellAttack, spellSaveDC, totalLevel,
} from './rules';
import type { Character } from './types';

function hero(over: Partial<Character> = {}): Character {
  return { ...newCharacter('2024'), ...over };
}

describe('basic numbers', () => {
  it('modifiers', () => {
    expect([1, 8, 9, 10, 11, 15, 20, 30].map(modifier)).toEqual([-5, -1, -1, 0, 0, 2, 5, 10]);
  });
  it('proficiency bonus by level', () => {
    expect([1, 4, 5, 8, 9, 13, 17, 20].map(proficiencyBonus)).toEqual([2, 2, 3, 3, 4, 5, 6, 6]);
  });
  it('total level adds multiclass levels', () => {
    const c = hero({ classes: [
      { name: 'Fighter', level: 3, hitDie: 10, hitDiceUsed: 0 },
      { name: 'Rogue', level: 2, hitDie: 8, hitDiceUsed: 0 },
    ] });
    expect(totalLevel(c)).toBe(5);
  });
});

describe('checks and saves', () => {
  const c = hero({
    classes: [{ name: 'Bard', level: 5, hitDie: 8, hitDiceUsed: 0 }], // PB 3
    abilities: { str: 8, dex: 14, con: 12, int: 10, wis: 13, cha: 16 },
    saveProfs: ['dex', 'cha'],
    skills: { perception: 1, persuasion: 2 },
    jackOfAllTrades: true,
  });
  it('saves add proficiency only when proficient', () => {
    expect(saveBonus(c, 'cha')).toBe(6);
    expect(saveBonus(c, 'str')).toBe(-1);
  });
  it('skills: proficient, expertise, jack of all trades', () => {
    expect(skillBonus(c, 'perception')).toBe(4);
    expect(skillBonus(c, 'persuasion')).toBe(9);
    expect(skillBonus(c, 'arcana')).toBe(1); // 0 + floor(3/2)
  });
  it('passive and initiative', () => {
    expect(passive(c, 'perception')).toBe(14);
    expect(initiative(c)).toBe(3); // dex 2 + jack 1
  });
  it('spell DC and attack', () => {
    expect(spellSaveDC(c)).toBeNull();
    const caster = { ...c, spellcasting: { ...c.spellcasting, ability: 'cha' as const } };
    expect(spellSaveDC(caster)).toBe(14);
    expect(spellAttack(caster)).toBe(6);
  });
});

describe('attacks', () => {
  const c = hero({
    abilities: { str: 16, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
    attacks: [
      { id: 'a', name: 'Longsword', ability: 'str', proficient: true, bonus: 1, damage: '1d8', damageType: 'slashing', range: '', properties: '', mastery: 'Sap' },
      { id: 'b', name: 'Club', ability: 'dex', proficient: false, bonus: 0, damage: '1d4', damageType: 'bludgeoning', range: '', properties: '', mastery: '' },
    ],
  });
  it('to hit and damage', () => {
    expect(attackToHit(c, 'a')).toBe(6);
    expect(attackDamage(c, 'a')).toBe('1d8+4');
    expect(attackToHit(c, 'b')).toBe(0);
    expect(attackDamage(c, 'b')).toBe('1d4');
  });
});

describe('hit points', () => {
  it('damage takes temp HP first and stops at 0', () => {
    let c = hero({ hp: { max: 20, current: 12, temp: 5 } });
    c = applyDamage(c, 8);
    expect(c.hp).toEqual({ max: 20, current: 9, temp: 0 });
    c = applyDamage(c, 50);
    expect(c.hp.current).toBe(0);
  });
  it('healing caps at max and clears death saves from 0', () => {
    let c = hero({ hp: { max: 20, current: 0, temp: 0 }, deathSaves: { successes: 2, failures: 1 } });
    c = applyHealing(c, 30);
    expect(c.hp.current).toBe(20);
    expect(c.deathSaves).toEqual({ successes: 0, failures: 0 });
  });
});

describe('exhaustion', () => {
  it('2024 is a flat penalty per level', () => {
    expect(exhaustionEffects('2024', 3)).toEqual(['−6 to d20 tests', '−15 ft speed']);
  });
  it('2014 uses the cumulative table', () => {
    expect(exhaustionEffects('2014', 2)).toEqual(['Disadvantage on ability checks', 'Speed halved']);
    expect(exhaustionEffects('2014', 6)).toEqual(['Death']);
    expect(exhaustionEffects('2014', 0)).toEqual([]);
  });
});

describe('rests', () => {
  const base = (edition: '2014' | '2024'): Character => ({
    ...newCharacter(edition),
    classes: [
      { name: 'Fighter', level: 3, hitDie: 10, hitDiceUsed: 3 },
      { name: 'Wizard', level: 2, hitDie: 6, hitDiceUsed: 2 },
    ],
    hp: { max: 40, current: 5, temp: 3 },
    exhaustion: 2,
    features: [
      { id: 's', name: 'Second Wind', source: 'Fighter', description: '', usesMax: 1, usesUsed: 1, recharge: 'short' },
      { id: 'l', name: 'Arcane Recovery', source: 'Wizard', description: '', usesMax: 1, usesUsed: 1, recharge: 'long' },
    ],
  });
  it('short rest refreshes short-rest features only', () => {
    const c = shortRest(base('2024'));
    expect(c.features.map((f) => f.usesUsed)).toEqual([0, 1]);
    expect(c.hp.current).toBe(5);
  });
  it('2014 long rest regains half the hit dice, biggest first', () => {
    const c = longRest(base('2014'));
    expect(c.classes.map((k) => k.hitDiceUsed)).toEqual([1, 2]);
    expect(c.hp).toEqual({ max: 40, current: 40, temp: 0 });
    expect(c.exhaustion).toBe(1);
    expect(c.features.every((f) => f.usesUsed === 0)).toBe(true);
  });
  it('2024 long rest regains all hit dice', () => {
    const c = longRest(base('2024'));
    expect(c.classes.map((k) => k.hitDiceUsed)).toEqual([0, 0]);
  });
});

describe('inventory', () => {
  it('weight adds quantity times weight', () => {
    const c = hero({ items: [
      { id: '1', name: 'Rations', qty: 5, weight: 2, equipped: false, attuned: false },
      { id: '2', name: 'Rope', qty: 1, weight: 5, equipped: false, attuned: false },
    ] });
    expect(carriedWeight(c)).toBe(15);
  });
});

describe('save files', () => {
  it('round-trips and fills missing fields', () => {
    const c = hero({ name: 'Ada' });
    expect(parseSaveFile(toSaveFile([c]))[0]).toEqual(c);
    const partial = parseSaveFile(JSON.stringify({ name: 'Old', edition: '2014', hp: { max: 7 } }))[0];
    expect(partial.edition).toBe('2014');
    expect(partial.hp).toEqual({ max: 7, current: 10, temp: 0 });
    expect(partial.spellcasting.slots).toHaveLength(9);
  });
});

describe('AC and speed breakdowns', () => {
  const armor = (name: string, category: 'Light' | 'Medium' | 'Heavy' | 'Shield', base: number, dex: boolean, maxDex: number | null, equipped = true) =>
    ({ id: name, name, qty: 1, weight: 0, equipped, attuned: false, armor: { category, base, dex, maxDex } });
  const base = (over: Partial<Character> = {}): Character => ({
    ...newCharacter('2024'), locked: true, speedSource: 'Human',
    abilities: { str: 10, dex: 16, con: 14, int: 10, wis: 12, cha: 10 }, ...over,
  });
  it('hand-made sheets keep the typed number', () => {
    expect(acBreakdown({ ...newCharacter(), ac: 17 })).toEqual({ total: 17, parts: [{ label: 'Set by hand', value: 17 }] });
  });
  it('unarmored is 10 + DEX', () => {
    expect(acBreakdown(base()).total).toBe(13);
  });
  it('medium armor caps DEX and a shield adds 2', () => {
    const c = base({ items: [armor('Scale Mail', 'Medium', 14, true, 2), armor('Shield', 'Shield', 2, false, null)] });
    expect(acBreakdown(c)).toEqual({ total: 18, parts: [{ label: 'Scale Mail', value: 14 }, { label: 'DEX (max 2)', value: 2 }, { label: 'Shield', value: 2 }] });
  });
  it('the Defense fighting style adds 1 in armor only', () => {
    const defense = [{ id: 'f', name: 'Fighting Style: Defense', source: 'Fighter', description: '', usesMax: 0, usesUsed: 0, recharge: 'long' as const }];
    expect(acBreakdown(base({ features: defense, items: [armor('Chain Mail', 'Heavy', 16, false, null)] })).total).toBe(17);
    expect(acBreakdown(base({ features: defense })).total).toBe(13);
  });
  it('unequipped armor does not count', () => {
    expect(acBreakdown(base({ items: [armor('Chain Mail', 'Heavy', 16, false, null, false)] })).total).toBe(13);
  });
  it('barbarian unarmored defense adds CON and allows a shield', () => {
    const c = base({ unarmored: { name: 'Unarmored Defense', base: 10, abilities: ['con'], shieldAllowed: true }, items: [armor('Shield', 'Shield', 2, false, null)] });
    expect(acBreakdown(c).total).toBe(10 + 3 + 2 + 2);
  });
  it('monk unarmored defense is lost with a shield', () => {
    const monk = { name: 'Unarmored Defense', base: 10, abilities: ['wis' as const], shieldAllowed: false };
    expect(acBreakdown(base({ unarmored: monk })).total).toBe(14);
    expect(acBreakdown(base({ unarmored: monk, items: [armor('Shield', 'Shield', 2, false, null)] })).total).toBe(15);
  });
  it('speed shows its source and exhaustion', () => {
    expect(speedBreakdown(base({ speed: 30 }))).toEqual({ total: 30, parts: [{ label: 'Human', value: 30 }] });
    expect(speedBreakdown(base({ speed: 30, exhaustion: 2 })).total).toBe(20);
    expect(speedBreakdown(base({ speed: 25, exhaustion: 2, edition: '2014' })).total).toBe(12);
    expect(speedBreakdown(base({ speed: 30, exhaustion: 5, edition: '2014' })).total).toBe(0);
  });
});

describe('concentration', () => {
  it('DC is 10 or half the damage', () => {
    expect(concentrationDC('2024', 14)).toBe(10);
    expect(concentrationDC('2024', 25)).toBe(12);
    expect(concentrationDC('2024', 80)).toBe(30);
    expect(concentrationDC('2014', 80)).toBe(40);
  });
  it('ends at 0 HP', () => {
    const c = { ...newCharacter(), hp: { max: 10, current: 5, temp: 0 } };
    c.spellcasting = { ...c.spellcasting, concentration: 'Bless' };
    expect(applyDamage(c, 3).spellcasting.concentration).toBe('Bless');
    expect(applyDamage(c, 9).spellcasting.concentration).toBe('');
  });
});
