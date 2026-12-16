import { describe, expect, it } from 'vitest';
import { newCharacter } from './character';
import { addItem, addSrdItem, catalog, itemAttack, parseCost, removeItem, srdItem, updateItem, useCharges } from './items';
import { acBreakdown } from './rules';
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
    const ring: Item = { id: 'r', name: 'Ring of Protection', qty: 1, weight: 0, equipped: true, attuned: false, kind: 'ring', rarity: 'rare', requiresAttunement: true, acBonus: 1 };
    expect(acBreakdown(fighter({ items: [plate(), ring] })).total).toBe(16);
    expect(acBreakdown(fighter({ items: [plate(), { ...ring, attuned: true }] })).total).toBe(17);
    expect(acBreakdown(fighter({ items: [plate(), { ...ring, requiresAttunement: false }] })).total).toBe(17);
  });
  it('charges stay between 0 and max', () => {
    const wand: Item = { id: 'w', name: 'Wand', qty: 1, weight: 1, equipped: false, attuned: false, charges: { max: 7, used: 6, recharge: '1d6+1 at dawn' } };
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
