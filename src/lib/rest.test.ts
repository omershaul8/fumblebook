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
    expect(shortRestLines(c)).toEqual([{ label: 'Second Wind', detail: '0 → 1 use' }]);
    const lines = Object.fromEntries(longRestLines(c).map((l) => [l.label, l.detail]));
    expect(lines['Hit points']).toBe('12 → 27');
    expect(lines['Hit dice']).toBe('3 → 4 of 4 (all)');
    expect(lines['Spell slots']).toBe('1st 1→4');
    expect(lines.Exhaustion).toBe('1 → 0');
  });
  it('says what each spent feature and item gets back on a long rest', () => {
    const c = hero();
    const f = (name: string, usesMax: number, usesUsed: number, more = {}) => ({ id: name, name, source: '', description: '', usesMax, usesUsed, recharge: 'long' as const, ...more });
    c.features = [
      f('Font of Magic', 5, 4), f('Lay On Hands', 25, 10, { pool: true }), f('Bardic Inspiration (d8)', 3, 3), f('Free casting: Fly', 1, 1, { spellId: 'fly' }),
      f('Action Surge', 1, 1), f('Rage', 3, 0),
    ];
    c.spellcasting.restoreUsed = true;
    c.items = [{ id: 'r', name: 'Ring', qty: 1, weight: 0, equipped: false, attuned: false, charges: { max: 3, used: 2, regain: 'all', when: 'short rest' } }];
    const lines = longRestLines(c).slice(2).map((l) => `${l.label}: ${l.detail}`);
    expect(lines).toEqual([
      'Font of Magic: 1 → 5 sorcery points', 'Lay On Hands: 15 → 25 HP to heal with', 'Bardic Inspiration (d8): 0 → 3 dice', 'Free casting: Fly: 0 → 1 free cast',
      'Action Surge: 0 → 1 use', 'Sorcerous Restoration: 0 → 1 use', 'Ring: 1 → 3 charges',
    ]);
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
