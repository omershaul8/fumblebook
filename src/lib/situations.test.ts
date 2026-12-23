import { describe, expect, it } from 'vitest';
import { newCharacter } from './character';
import { rollEffects, modeOf } from './dice';
import { addSrdItem, situate } from './items';
import { acBreakdown } from './rules';
import { acSituations, canPay, rollSituations, settle, steadyExtra } from './situations';
import { SRD } from './srd';
import type { Character, Edition } from './types';

const hero = (ed: Edition, ...ids: [string, { base?: string; option?: string }?][]): Character => {
  const c = ids.reduce((x, [id, pick]) => addSrdItem(x, SRD[ed], id, 1, pick), { ...newCharacter(ed), locked: true, profSources: { 'weapon:Martial weapons': ['x'], 'weapon:Simple weapons': ['x'] } } as Character);
  return { ...c, items: c.items.map((i) => ({ ...i, equipped: true, attuned: !!i.requiresAttunement })) };
};

describe('what items do to a roll', () => {
  it('a Flame Tongue’s fire is a switch that stays on', () => {
    const c = hero('2024', ['flame-tongue', { base: 'longsword' }]);
    const x = { kind: 'attack' as const, attackId: c.attacks[0].id };
    const [fire] = rollSituations(c, x).options;
    expect(fire).toMatchObject({ dice: '2d6', type: 'fire', on: false });
    expect(steadyExtra(c, c.attacks[0].id)).toBe('');
    settle(c, fire);
    expect(rollSituations(c, x).options[0].on).toBe(true);
    expect(steadyExtra(c, c.attacks[0].id)).toBe('2d6 fire');
    settle(c, fire, true);
    expect(c.items[0].lit).toBe(false);
  });
  it('without attunement it does nothing, and Frost Brand counts on every hit', () => {
    const c = hero('2024', ['flame-tongue', { base: 'longsword' }], ['frost-brand', { base: 'longsword' }]);
    c.items[0].attuned = false;
    expect(rollSituations(c, { kind: 'attack', attackId: c.attacks[0].id }).options).toEqual([]);
    expect(steadyExtra(c, c.attacks[1].id)).toBe('1d6 cold');
  });
  it('Dragon Slayer is offered, not counted', () => {
    const c = hero('2014', ['dragon-slayer', { base: 'longsword' }]);
    expect(rollSituations(c, { kind: 'damage', attackId: c.attacks[0].id }).options).toEqual([expect.objectContaining({ dice: '3d6', on: false, label: expect.stringContaining('against a dragon') })]);
  });
  it('advantage counts by itself; the 2014 boots only when you move silently', () => {
    const stealth = { kind: 'check' as const, ability: 'dex' as const, skill: 'stealth' };
    const now = rollSituations(hero('2024', ['boots-of-elvenkind']), stealth);
    expect(modeOf(rollEffects(hero('2024'), 'check', 'dex', undefined, now.notes).notes)).toBe('adv');
    const old = rollSituations(hero('2014', ['boots-of-elvenkind']), stealth);
    expect([old.notes, old.options.map((o) => [o.effect, o.on])]).toEqual([[], [['adv', false]]]);
    expect(rollSituations(hero('2024', ['boots-of-elvenkind']), { kind: 'check', ability: 'dex', skill: 'acrobatics' }).notes).toEqual([]);
  });
  it('noisy armor gives disadvantage on Stealth', () => {
    expect(rollSituations(hero('2024', ['chain-mail']), { kind: 'check', ability: 'dex', skill: 'stealth' }).notes).toEqual([expect.objectContaining({ effect: 'dis' })]);
  });
  it('an Arrow-Catching Shield’s bonus stays out of the AC and stands under it', () => {
    const c = hero('2024', ['arrow-catching-shield']);
    expect(acBreakdown(c).total).toBe(acBreakdown(hero('2024', ['shield'])).total);
    expect(acSituations(c)).toEqual([expect.stringMatching(/\+2 AC against ranged attacks/)]);
  });
  it('magic ammunition is offered with a weapon that shoots it and uses one piece', () => {
    const c = hero('2024', ['longbow'], ['longsword'], ['ammunition-1', { base: 'arrows' }]);
    const ammo = c.items.find((i) => i.kind === 'ammunition');
    if (!ammo) throw new Error('no ammunition');
    ammo.qty = 2; ammo.magicBonus ??= 1;
    const o = rollSituations(c, { kind: 'attack', attackId: c.attacks[0].id }).options[0];
    expect(o).toMatchObject({ bonus: 1, damageBonus: 1, on: false });
    expect(rollSituations(c, { kind: 'attack', attackId: c.attacks[1].id }).options).toEqual([]);
    settle(c, o);
    expect([c.items.find((i) => i.id === ammo.id)!.qty, canPay(c, o)]).toEqual([1, true]);
  });
  it('an item from before v1.121 gets its extra damage once', () => {
    const c = hero('2024', ['flame-tongue', { base: 'longsword' }]);
    const { onHit: _o, situated: _s, ...old } = c.items[0];
    const now = situate(SRD['2024'], old);
    expect(now.onHit).toHaveLength(1);
    expect(situate(SRD['2024'], now)).toBe(now);
  });
});
