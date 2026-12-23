import { describe, expect, it } from 'vitest';
import { newCharacter } from './character';
import { addSrdItem, catalog, itemQuestions, modTargets, studied, srdItem, toggleStudy } from './items';
import { defenseList } from './defenses';
import { diceChargeItems } from './rest';
import { abilityScore, acBreakdown, attackDamage, attackToHit, checkBonus, fitHp, longRest, maxHp, profBonus, saveBonus, speedBreakdown, spellAttack, spellSaveDC } from './rules';
import { SRD, type SrdGear } from './srd';
import { RARITIES, RECHARGE_AMOUNTS, RECHARGE_TIMES, type Character, type Edition, type Item } from './types';

const EDITIONS: Edition[] = ['2014', '2024'];
const magic = (ed: Edition): SrdGear[] => SRD[ed].gear.filter((g) => g.extra?.rarity && g.extra.rarity !== 'mundane');
const item = (ed: Edition, id: string) => SRD[ed].gear.find((g) => g.id === id)!;

/** A created level 5 fighter without armor: STR 16, DEX 14, CON 12, WIS 10. */
function hero(edition: Edition = '2024', over: Partial<Character> = {}): Character {
  const c = newCharacter(edition);
  return {
    ...c, locked: true, classes: [{ ...c.classes[0], name: 'Fighter', level: 5, hitDie: 10, hitDiceUsed: 0 }], abilities: { str: 16, dex: 14, con: 12, int: 10, wis: 10, cha: 10 },
    hp: { max: 40, current: 40, temp: 0 }, speed: 30, profSources: { 'weapon:Simple weapons': ['Fighter'], 'weapon:Martial weapons': ['Fighter'] }, ...over,
  };
}
/** The hero with these items, equipped and attuned. */
const wearing = (c: Character, ...ids: (string | [string, { base?: string; option?: string }])[]): Character => {
  const next = ids.reduce((x, i) => (typeof i === 'string' ? addSrdItem(x, SRD[c.edition], i) : addSrdItem(x, SRD[c.edition], i[0], 1, i[1])), c);
  return { ...next, items: next.items.map((i) => ({ ...i, equipped: true, attuned: !!i.requiresAttunement })) };
};

describe.each(EDITIONS)('magic items data %s', (ed) => {
  it('has every item once, with a rarity, a known kind and readable text', () => {
    const list = magic(ed);
    expect(list).toHaveLength(ed === '2014' ? 315 : 333);
    expect(new Set(SRD[ed].gear.map((g) => g.id)).size).toBe(SRD[ed].gear.length);
    for (const g of list) {
      expect(RARITIES, g.id).toContain(g.extra!.rarity);
      expect(g.desc.length, g.id).toBeGreaterThan(30);
      expect(g.desc, g.id).not.toMatch(/[*|]|undefined|Monster Manual|[A-Za-z]- [a-z]| {2}/);
      expect(g.desc.trim().slice(-1), g.id).toMatch(/[.!)A-Za-z0-9-]/);
    }
  });

  it('bonuses, charges and picks point at things the app knows', () => {
    const targets = new Set(modTargets().flatMap((g) => g.options.map((o) => o.id)));
    for (const g of magic(ed)) {
      const mods = [...(g.extra!.modifiers ?? []), ...(g.magic?.pick?.options.flatMap((o) => o.modifiers ?? []) ?? [])];
      for (const m of mods) expect(targets, `${g.id} ${m.target}`).toContain(m.target);
      for (const b of g.magic?.bases ?? []) expect(item(ed, b), `${g.id} ${b}`).toBeTruthy();
      const ch = g.extra!.charges;
      if (ch) { expect(RECHARGE_AMOUNTS, g.id).toContain(ch.regain); expect(RECHARGE_TIMES, g.id).toContain(ch.when); expect(ch.max).toBeGreaterThan(0); }
    }
  });

  it('numbers match the item’s own text', () => {
    for (const g of magic(ed)) {
      const { magicBonus, charges } = g.extra!;
      if (magicBonus) expect(g.desc, g.id).toContain(`+${magicBonus} bonus`);
      if (charges && charges.max > 3) expect(g.desc, g.id).toMatch(new RegExp(`\\b${charges.max} charges`));
      if (charges && charges.regain !== 'all') expect(g.desc.replace(/ \+ /g, '+'), g.id).toContain(`${charges.regain} expended charge`);
      for (const m of g.extra!.modifiers ?? []) if (m.amount) expect(g.desc, `${g.id} ${m.target}`).toMatch(new RegExp(`\\b${m.amount}\\b`));
      const [side, type] = (g.extra!.modifiers ?? []).find((m) => /^(resist|immune):/.test(m.target))?.target.split(':') ?? [];
      if (side) expect(g.desc.toLowerCase(), g.id).toMatch(new RegExp(`${side === 'resist' ? 'resistance (to|against)' : 'immun'}[^.]*${type.toLowerCase()}`));
    }
  });

  it('every kind of each magic item can be added', () => {
    for (const g of magic(ed)) {
      const asks = itemQuestions(SRD[ed], g.id);
      const pick = Object.fromEntries(asks.map((a) => [a.key, a.options[0].id]));
      const it = srdItem(SRD[ed], g.id, 1, pick)!;
      if (it.kind === 'weapon') expect(it.weapon, g.id).toBeTruthy();
      if (it.kind === 'armor' || it.kind === 'shield') expect(it.armor, g.id).toBeTruthy();
    }
  });

  it('leaves the ordinary weapon and armor lists alone', () => {
    expect(SRD[ed].weapons.some((w) => /\+|flame/i.test(w.name))).toBe(false);
    expect(catalog(SRD[ed]).filter((e) => e.group === 'magic')).toHaveLength(magic(ed).length);
  });
});

describe('adding magic items', () => {
  it('a +1 longsword is a longsword with +1 to hit and damage, and keeps its proficiency and mastery', () => {
    const c = addSrdItem(hero('2024', { masteries: 'Longsword' }), SRD['2024'], 'weapon-1', 1, { base: 'longsword' });
    expect(c.items[0]).toMatchObject({ name: 'Longsword', magicBonus: 1, rarity: 'uncommon', baseId: 'longsword', weight: 3, weapon: { damage: '1d8', versatile: '1d10' } });
    const a = c.attacks[0];
    expect(a).toMatchObject({ name: 'Longsword +1', proficient: true, mastery: 'Sap' });
    expect(attackToHit(c, a.id)).toBe(3 + 3 + 1);
    expect(attackDamage(c, a.id)).toBe('1d8+4');
  });

  it('names say which weapon and type it is; the training of the ordinary weapon counts', () => {
    const c = addSrdItem(hero('2014', { profSources: { 'weapon:Longswords': ['Elf'] } }), SRD['2014'], 'flame-tongue', 1, { base: 'longsword' });
    expect(c.items[0].name).toBe('Flame Tongue (Longsword)');
    expect(c.attacks[0].proficient).toBe(true);
    expect(addSrdItem(hero('2014', { profSources: {} }), SRD['2014'], 'flame-tongue', 1, { base: 'longsword' }).attacks[0].proficient).toBe(false);
    expect(srdItem(SRD['2024'], 'armor-of-resistance', 1, { base: 'chain-mail', option: 'Fire' })!.name).toBe('Armor of Resistance (Chain Mail, Fire)');
    expect(srdItem(SRD['2024'], 'potion-of-resistance', 1, { option: 'Cold' })!.name).toBe('Potion of Resistance (Cold)');
  });

  it('weapons that differ from the ordinary one', () => {
    expect(srdItem(SRD['2014'], 'sun-blade')!.weapon).toMatchObject({ damageType: 'Radiant', properties: ['Versatile', 'Finesse'] });
    expect(addSrdItem(hero('2014', { profSources: { 'weapon:Shortswords': ['Monk'] } }), SRD['2014'], 'sun-blade').attacks[0].proficient).toBe(true);
    expect(srdItem(SRD['2024'], 'dwarven-thrower')).toMatchObject({ magicBonus: 3, weapon: { range: '5 ft (thrown 20/60 ft)' } });
    expect(srdItem(SRD['2024'], 'mithral-armor', 1, { base: 'plate-armor' })!.armor).toMatchObject({ base: 18, strMin: 0, stealthDis: false });
    expect(SRD['2024'].armor.find((a) => a.id === 'plate-armor')).toMatchObject({ strMin: 15, stealthDis: true });
  });

  it('stacks potions and ammunition of the same kind only', () => {
    let c = hero('2024');
    for (const o of ['Fire', 'Fire', 'Cold']) c = addSrdItem(c, SRD['2024'], 'potion-of-resistance', 1, { option: o });
    c = addSrdItem(addSrdItem(c, SRD['2024'], 'ammunition-1', 1, { base: 'arrows' }), SRD['2024'], 'ammunition-1', 1, { base: 'arrows' });
    c = addSrdItem(addSrdItem(c, SRD['2024'], 'arrows'), SRD['2024'], 'ammunition-2', 1, { base: 'arrows' });
    expect(c.items.map((i) => [i.name, i.magicBonus ?? 0, i.qty])).toEqual([['Potion of Resistance (Fire)', 0, 2], ['Potion of Resistance (Cold)', 0, 1], ['Arrows', 1, 2], ['Arrows', 0, 1], ['Arrows', 2, 1]]);
  });

  it('adding one never shares its charges with the rules list', () => {
    const c = addSrdItem(hero(), SRD['2024'], 'wand-of-fireballs');
    c.items[0].charges!.used = 5;
    expect(item('2024', 'wand-of-fireballs').extra!.charges!.used).toBe(0);
    expect(diceChargeItems(c, 'long')).toHaveLength(1);
  });

  it('is found by the ordinary weapon’s name', () => {
    expect(catalog(SRD['2024']).find((e) => e.id === 'weapon-1')!.also).toContain('Longsword');
  });
});

describe('what magic items do', () => {
  it('AC: Ring of Protection, +2 shield, Bracers of Defense only without armor, Robe of the Archmagi', () => {
    const c = hero();
    expect(acBreakdown(c).total).toBe(12);
    expect(acBreakdown(wearing(c, 'ring-of-protection')).total).toBe(13);
    expect(saveBonus(wearing(c, 'ring-of-protection'), 'wis')).toBe(1);
    expect(acBreakdown(wearing(c, 'shield-2')).total).toBe(16);
    expect(acBreakdown(wearing(c, 'bracers-of-defense')).total).toBe(14);
    expect(acBreakdown(wearing(c, 'bracers-of-defense', ['armor-1', { base: 'chain-mail' }])).total).toBe(17);
    const robe = wearing(c, 'robe-of-the-archmagi');
    expect(acBreakdown(robe).total).toBe(17);
    expect([spellSaveDC(robe, 'int'), spellAttack(robe, 'int')]).toEqual([13, 5]);
    expect(acBreakdown(wearing(c, 'robe-of-the-archmagi', 'shield')).total).toBe(19);
  });

  it('scores: belts set them, Ioun stones stop at 20, the hammer needs its belt', () => {
    expect(abilityScore(wearing(hero(), 'belt-of-giant-strength-hill'), 'str')).toBe(21);
    expect(abilityScore(wearing(hero(), 'ioun-stone-of-strength'), 'str')).toBe(18);
    const strong = hero('2024', { abilities: { str: 19, dex: 14, con: 12, int: 10, wis: 10, cha: 10 } });
    expect(abilityScore(wearing(strong, 'ioun-stone-of-strength'), 'str')).toBe(20);
    expect(abilityScore(wearing(strong, 'belt-of-giant-strength-hill', 'ioun-stone-of-strength'), 'str')).toBe(21);
    const hammer: [string, object] = ['hammer-of-thunderbolts', { base: 'warhammer' }];
    expect(abilityScore(wearing(hero(), hammer), 'str')).toBe(16);
    expect(abilityScore(wearing(hero(), hammer, 'gauntlets-of-ogre-power'), 'str')).toBe(23);
    expect(abilityScore(wearing(hero('2014'), 'hammer-of-thunderbolts', 'gauntlets-of-ogre-power'), 'str')).toBe(19);
    expect(abilityScore(wearing(hero('2014'), 'hammer-of-thunderbolts', 'gauntlets-of-ogre-power', 'belt-of-giant-strength-storm'), 'str')).toBe(30);
  });

  it('a raised Constitution raises max HP while the item is worn', () => {
    const c = wearing(hero(), 'amulet-of-health');
    expect(maxHp(c)).toBe(40 + 3 * 5);
    expect(longRest(c).hp.current).toBe(55);
    const off = { ...longRest(c), items: c.items.map((i) => ({ ...i, equipped: false })) };
    expect(fitHp(off).hp.current).toBe(40);
    expect(maxHp({ ...c, locked: false })).toBe(40);
    expect(maxHp(wearing(hero(), ['berserker-axe', { base: 'greataxe' }]))).toBe(45);
  });

  it('speed, proficiency bonus, checks and bows', () => {
    expect(speedBreakdown(wearing(hero('2024', { speed: 25 }), 'boots-of-striding-and-springing')).total).toBe(30);
    expect(speedBreakdown(wearing(hero('2024', { speed: 40 }), 'boots-of-striding-and-springing')).total).toBe(40);
    const stone = wearing(hero(), 'ioun-stone-of-mastery', ['weapon-1', { base: 'mace' }]);
    expect(profBonus(stone)).toBe(4);
    expect(attackToHit(stone, stone.attacks[0].id)).toBe(3 + 4 + 1);
    expect(checkBonus(wearing(hero(), 'stone-of-good-luck'), 'int', 0)).toBe(1);
    const wizard = hero('2024', { profSources: {} });
    const bow = wearing(wizard, 'longbow', 'club'), bracers = wearing(wizard, 'longbow', 'club', 'bracers-of-archery');
    expect(attackDamage(bow, bow.attacks[0].id)).toBe('1d8+2');
    expect(attackDamage(bracers, bracers.attacks[0].id)).toBe('1d8+4');
    expect(attackToHit(bracers, bracers.attacks[0].id) - attackToHit(bow, bow.attacks[0].id)).toBe(3);
    expect(attackDamage(bracers, bracers.attacks[1].id)).toBe('1d4+3');
  });

  it('resistances show in Defenses, picked ones too', () => {
    const names = (c: Character) => defenseList(c).map((d) => `${d.kind} ${d.name}`.toLowerCase());
    expect(names(wearing(hero(), ['dragon-scale-mail', { option: 'Red' }]))).toEqual(['resist fire']);
    expect(names(wearing(hero(), ['armor-of-vulnerability', { base: 'chain-mail', option: 'Slashing' }])).sort()).toEqual(['resist slashing', 'vuln bludgeoning', 'vuln piercing']);
  });

  it('a manual raises its score for good, and it can be taken back', () => {
    const c = addSrdItem(hero(), SRD['2024'], 'manual-of-bodily-health');
    const book: Item = c.items[0];
    const read = toggleStudy(c, book, 'con', 'text');
    expect(studied(read, book)).toBeTruthy();
    expect(abilityScore({ ...read, items: [] }, 'con')).toBe(14);
    expect(maxHp(read)).toBe(45);
    expect(abilityScore(toggleStudy(read, book, 'con', ''), 'con')).toBe(12);
  });
});
