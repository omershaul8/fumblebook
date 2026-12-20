import { describe, expect, it } from 'vitest';
import { newCharacter } from './character';
import { canRest, diceChargeItems, longRestLines, regainItem, shortRestLines, spendHitDie } from './rest';
import { longRest } from './rules';
import type { Character } from './types';

const hero = (): Character => {
  const c = newCharacter('2024');
  c.classes = [{ name: 'Wizard', level: 4, hitDie: 6, hitDiceUsed: 1 }];
  c.abilities.con = 14;
  c.hp = { max: 27, current: 12, temp: 0 };
  return c;
};

describe('rests', () => {
  it('spending a hit die heals the roll plus CON and marks it used', () => {
    const { c, heal } = spendHitDie(hero(), 0, 5);
    expect(heal).toBe(7);
    expect(c.hp.current).toBe(19);
    expect(c.classes[0].hitDiceUsed).toBe(2);
    const near = hero();
    near.hp.current = 25;
    expect(spendHitDie(near, 0, 5).gained).toBe(2);
  });
  it('a hit die never heals less than 0 and stops when none are left', () => {
    const c = hero();
    c.abilities.con = 6;
    expect(spendHitDie(c, 0, 1).heal).toBe(0);
    c.classes[0].hitDiceUsed = 4;
    expect(spendHitDie(c, 0, 6)).toEqual({ c, heal: 0, gained: 0 });
  });
  it('a long rest needs at least 1 HP and the dead cannot rest', () => {
    const c = hero();
    expect(canRest(c, 'long').ok).toBe(true);
    c.hp.current = 0;
    expect(canRest(c, 'long').ok).toBe(false);
    expect(canRest(c, 'short').ok).toBe(true);
    c.deathSaves.failures = 3;
    expect(canRest(c, 'short').ok).toBe(false);
  });
  it('lists what comes back', () => {
    const c = hero();
    c.spellcasting.slots[0] = { max: 4, used: 3 };
    c.exhaustion = 1;
    c.features = [{ id: 'a', name: 'Second Wind', source: '', description: '', usesMax: 1, usesUsed: 1, recharge: 'short' }];
    expect(shortRestLines(c)).toEqual([{ label: 'Second Wind', detail: '0 → 1 uses' }]);
    const lines = Object.fromEntries(longRestLines(c).map((l) => [l.label, l.detail]));
    expect(lines['Hit points']).toBe('12 → 27');
    expect(lines['Hit dice']).toBe('3 → 4 of 4 (all)');
    expect(lines['Spell slots']).toBe('1st 1→4');
    expect(lines.Exhaustion).toBe('1 → 0');
  });
  it('rolls dice charges and heals allies on a long rest', () => {
    const c = hero();
    c.items = [{ id: 'w', name: 'Wand', qty: 1, weight: 1, equipped: false, attuned: false, charges: { max: 7, used: 5, regain: '1d6+1', when: 'dawn' } }];
    expect(diceChargeItems(c, 'long').map((i) => i.id)).toEqual(['w']);
    expect(diceChargeItems(c, 'short')).toEqual([]);
    expect(regainItem(c, 'w', 4).items[0].charges!.used).toBe(1);
    expect(regainItem(c, 'w', 9).items[0].charges!.used).toBe(0);
    c.followers = [{ id: 'f', name: 'Hoot', kind: 'familiar', block: null, hp: { max: 0, current: 0, temp: 0 }, conditions: [], notes: '' }];
    c.followers.push({ ...c.followers[0], id: 'g', block: { name: 'Owl' } as never, hp: { max: 5, current: 1, temp: 2 } });
    expect(longRest(c).followers![1].hp).toEqual({ max: 5, current: 5, temp: 0 });
  });
});
