import { describe, expect, it } from 'vitest';
import { newCharacter } from './character';
import { addItem, addSrdItem, canEquip, catalog, itemAttack, modText, parseCost, removeItem, srdItem, updateItem, useCharges, itemTitle } from './items';
import { abilityMod, abilityScore, acBreakdown, attackDamage, attackToHit, carryingCapacity, initiative, longRest, saveBonus, shortRest, skillBonus, spellSaveDC, speedBreakdown } from './rules';
import { SRD } from './srd';
import type { Character, Item } from './types';

const fighter = (over: Partial<Character> = {}): Character => ({
  ...newCharacter('2024'), locked: true,
  abilities: { str: 16, dex: 14, con: 14, int: 10, wis: 10, cha: 8 },
  profSources: { 'weapon:Simple weapons': ['Fighter (class)'] },
  ...over,
});
const longsword = () => srdItem(SRD['2024'], 'longsword')!;

describe('rules items', () => {
  it('fill in every field the rules give', () => {
    const sword = longsword();
    expect(sword).toMatchObject({ name: 'Longsword', kind: 'weapon', weight: 3, cost: { amount: 15, unit: 'gp' } });
    expect(sword.weapon).toMatchObject({ category: 'Martial', damage: '1d8', versatile: '1d10', mastery: 'Sap' });
    expect(srdItem(SRD['2024'], 'chain-mail')).toMatchObject({ kind: 'armor', armor: { category: 'Heavy', base: 16, strMin: 13, stealthDis: true } });
    expect(srdItem(SRD['2024'], 'shield')).toMatchObject({ kind: 'shield', armor: { category: 'Shield', base: 2 } });
    expect(srdItem(SRD['2024'], 'nope')).toBeNull();
  });
  it('read costs', () => {
    expect(parseCost('1,500 GP')).toEqual({ amount: 1500, unit: 'gp' });
    expect(parseCost('5 sp')).toEqual({ amount: 5, unit: 'sp' });
    expect(parseCost('')).toBeNull();
  });
});

describe('weapons become attacks', () => {
  it('adding a weapon adds a linked attack; proficiency comes from the character', () => {
    const c = addItem(fighter(), longsword());
    expect(c.attacks).toHaveLength(1);
    expect(c.attacks[0]).toMatchObject({ name: 'Longsword', itemId: c.items[0].id, ability: 'str', proficient: false, bonus: 0 });
    const trained = addItem(fighter({ profSources: { 'weapon:Martial weapons': ['Fighter (class)'] } }), longsword());
    expect(trained.attacks[0].proficient).toBe(true);
    expect(addItem(fighter({ locked: false }), longsword()).attacks[0].proficient).toBe(true);
  });
  it('finesse weapons use the better of STR and DEX; ranged use DEX', () => {
    const rapier = srdItem(SRD['2024'], 'rapier')!;
    expect(itemAttack(fighter(), { ...rapier, id: 'r' })!.ability).toBe('str');
    expect(itemAttack(fighter({ abilities: { str: 8, dex: 16, con: 10, int: 10, wis: 10, cha: 10 } }), { ...rapier, id: 'r' })!.ability).toBe('dex');
    expect(itemAttack(fighter(), { ...srdItem(SRD['2024'], 'longbow')!, id: 'b' })!.ability).toBe('dex');
  });
  it('a magic bonus changes the attack; removing the item removes it', () => {
    let c = addItem(fighter(), longsword());
    const id = c.items[0].id;
    const attackId = c.attacks[0].id;
    c = updateItem(c, { ...c.items[0], magicBonus: 1 });
    expect(c.attacks).toHaveLength(1);
    expect(c.attacks[0]).toMatchObject({ id: attackId, name: 'Longsword +1', bonus: 1 });
    c = removeItem(c, id);
    expect(c.items).toHaveLength(0);
    expect(c.attacks).toHaveLength(0);
  });
  it('2024 mastery only for chosen weapons on created characters', () => {
    expect(addItem(fighter(), longsword()).attacks[0].mastery).toBe('');
    expect(addItem(fighter({ masteries: 'Longsword (Sap)' }), longsword()).attacks[0].mastery).toBe('Sap');
  });
  it('gear stacks instead of adding a second row', () => {
    const rope = srdItem(SRD['2024'], 'rope')!;
    const c = addItem(addItem(fighter(), rope), rope);
    expect(c.items).toHaveLength(1);
    expect(c.items[0].qty).toBe(2);
    expect(c.attacks).toHaveLength(0);
  });
});

describe('magic items and AC', () => {
  const plate = (over: Partial<Item> = {}): Item => ({ ...srdItem(SRD['2024'], 'chain-mail')!, id: 'a', equipped: true, ...over });
  it('magic armor and shields add their bonus', () => {
    const c = fighter({ items: [plate({ magicBonus: 1 }), { ...srdItem(SRD['2024'], 'shield')!, id: 's', equipped: true, magicBonus: 2 }] });
    expect(acBreakdown(c).total).toBe(16 + 1 + 2 + 2);
    expect(acBreakdown(c).parts).toContainEqual({ label: 'Chain Mail (magic)', value: 1 });
  });
  it('a worn AC item counts, once attuned if it needs it', () => {
    const ring: Item = { id: 'r', name: 'Ring of Protection', qty: 1, weight: 0, equipped: true, attuned: false, kind: 'ring', rarity: 'rare', requiresAttunement: true, modifiers: [{ target: 'ac', amount: 1 }, { target: 'saves', amount: 1 }] };
    expect(acBreakdown(fighter({ items: [plate(), ring] })).total).toBe(16);
    expect(acBreakdown(fighter({ items: [plate(), { ...ring, attuned: true }] })).total).toBe(17);
    expect(acBreakdown(fighter({ items: [plate(), { ...ring, requiresAttunement: false }] })).total).toBe(17);
    expect(acBreakdown(fighter({ items: [plate(), { ...ring, attuned: true, equipped: false }] })).total).toBe(16);
  });
  it('charges stay between 0 and max', () => {
    const wand: Item = { id: 'w', name: 'Wand', qty: 1, weight: 1, equipped: false, attuned: false, charges: { max: 7, used: 6, regain: '1d6+1', when: 'dawn' } };
    expect(useCharges(wand, 3).charges!.used).toBe(7);
    expect(useCharges(wand, -10).charges!.used).toBe(0);
  });
});

describe('catalog', () => {
  it('lists rules items with groups and summaries', () => {
    const list = catalog(SRD['2024']);
    expect(list.find((e) => e.id === 'longsword')).toMatchObject({ group: 'weapon', detail: 'Martial · 1d8 slashing · Versatile (1d10)', cost: '15 GP' });
    expect(list.find((e) => e.id === 'shield')).toMatchObject({ group: 'armor', detail: 'Shield · +2 AC' });
    expect(list.find((e) => e.id === 'chain-mail')!.detail).toBe('Heavy · AC 16');
    expect(list.some((e) => e.group === 'pack')).toBe(true);
    expect(list.some((e) => e.group === 'focus')).toBe(true);
  });
  it('adding a pack adds what is inside', () => {
    const srd = SRD['2024'];
    const pack = srd.gear.find((g) => g.contents.length)!;
    const c = addSrdItem(fighter(), srd, pack.id);
    expect(c.items.length).toBeGreaterThan(1);
    expect(c.items.some((i) => i.srdId === pack.id)).toBe(false);
  });
});

describe('item bonuses to the character', () => {
  const worn = (mods: Item['modifiers'], over: Partial<Item> = {}): Item => ({ id: 'x', name: 'Trinket', qty: 1, weight: 0, equipped: true, attuned: false, modifiers: mods, ...over });
  it('add to saves, skills, checks, initiative and spells', () => {
    const base = fighter({ spellcasting: { ...newCharacter().spellcasting, ability: 'int' } });
    const c = { ...base, items: [worn([{ target: 'saves', amount: 1 }, { target: 'save:dex', amount: 2 }, { target: 'skill:stealth', amount: 3 }, { target: 'checks', amount: -1 }, { target: 'initiative', amount: 4 }, { target: 'spell-dc', amount: 2 }])] };
    expect(saveBonus(c, 'dex') - saveBonus(base, 'dex')).toBe(3);
    expect(saveBonus(c, 'str') - saveBonus(base, 'str')).toBe(1);
    expect(skillBonus(c, 'stealth') - skillBonus(base, 'stealth')).toBe(2);
    expect(skillBonus(c, 'arcana') - skillBonus(base, 'arcana')).toBe(-1);
    expect(initiative(c) - initiative(base)).toBe(3);
    expect(spellSaveDC(c)! - spellSaveDC(base)!).toBe(2);
  });
  it('set a score to at least a number, then add', () => {
    const gauntlets = worn([{ target: 'score:str', amount: 19, set: true }]);
    expect(abilityScore(fighter({ items: [gauntlets] }), 'str')).toBe(19);
    expect(abilityScore(fighter({ items: [gauntlets], abilities: { str: 20, dex: 10, con: 10, int: 10, wis: 10, cha: 10 } }), 'str')).toBe(20);
    expect(abilityMod(fighter({ items: [gauntlets, worn([{ target: 'score:str', amount: 2 }], { id: 'y' })] }), 'str')).toBe(5);
    expect(carryingCapacity(fighter({ items: [gauntlets] }))).toBe(19 * 15);
  });
  it('add to attack and damage rolls', () => {
    let c = addItem(fighter(), longsword());
    const atk = c.attacks[0].id;
    const hit = attackToHit(c, atk);
    c = { ...c, items: [...c.items, worn([{ target: 'attack', amount: 2 }, { target: 'damage', amount: -1 }])] };
    expect(attackToHit(c, atk)).toBe(hit + 2);
    expect(attackDamage(c, atk)).toBe('1d8+2');
  });
  it('add to speed on created characters', () => {
    const c = fighter({ speed: 30, speedSource: 'Human', items: [worn([{ target: 'speed', amount: 10 }])] });
    expect(speedBreakdown(c).total).toBe(40);
    expect(speedBreakdown({ ...c, edition: '2014', exhaustion: 2 }).total).toBe(20);
  });
  it('describe themselves', () => {
    expect(modText({ target: 'ac', amount: 1 })).toBe('+1 Armor Class');
    expect(modText({ target: 'save:dex', amount: -2 })).toBe('-2 Dexterity save');
    expect(modText({ target: 'score:str', amount: 19, set: true })).toBe('Strength score 19');
  });
  it('rests give back "all" charges at the right time', () => {
    const wand = (when: NonNullable<Item['charges']>['when'], regain = 'all'): Item => ({ id: when + regain, name: 'Wand', qty: 1, weight: 0, equipped: false, attuned: false, charges: { max: 3, used: 3, regain, when } });
    const c = fighter({ items: [wand('short rest'), wand('dawn'), wand('dawn', '1d3')] });
    expect(shortRest(c).items.map((i) => i.charges!.used)).toEqual([0, 3, 3]);
    expect(longRest(c).items.map((i) => i.charges!.used)).toEqual([0, 0, 3]);
  });
});

describe('linked attacks keep player choices', () => {
  it('finesse ability pick and hand-made proficiency survive item edits', () => {
    const rapier = srdItem(SRD['2024'], 'rapier')!;
    let c = addItem(fighter(), rapier);
    c = { ...c, attacks: c.attacks.map((a) => ({ ...a, ability: 'dex' as const })) };
    c = updateItem(c, { ...c.items[0], magicBonus: 1 });
    expect(c.attacks[0].ability).toBe('dex');
    let h = addItem(fighter({ locked: false }), longsword());
    h = { ...h, attacks: h.attacks.map((a) => ({ ...a, proficient: false })) };
    expect(updateItem(h, { ...h.items[0], magicBonus: 2 }).attacks[0].proficient).toBe(false);
  });
});

describe('canEquip', () => {
  const base = { id: 'x', name: 'x', qty: 1, weight: 0, equipped: false, attuned: false };
  it('shows the box only for things you wear or wield', () => {
    expect(canEquip({ ...base, kind: 'gear' })).toBe(false);
    expect(canEquip({ ...base, kind: 'tool' })).toBe(false);
    expect(canEquip({ ...base, kind: 'weapon' })).toBe(true);
    expect(canEquip({ ...base, kind: 'ring' })).toBe(true);
    expect(canEquip({ ...base, kind: 'gear', requiresAttunement: true })).toBe(true);
    expect(canEquip({ ...base, kind: 'gear', equipped: true })).toBe(true);
    expect(canEquip({ ...base })).toBe(true);
  });
});

describe('itemTitle', () => {
  it('shows a magic bonus once', () => {
    expect(itemTitle({ name: 'Longsword', magicBonus: 1 })).toBe('Longsword +1');
    expect(itemTitle({ name: 'Ammunition +1', magicBonus: 1 })).toBe('Ammunition +1');
    expect(itemTitle({ name: 'Rope' })).toBe('Rope');
  });
});
