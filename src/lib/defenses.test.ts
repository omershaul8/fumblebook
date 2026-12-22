import { describe, expect, it } from 'vitest';
import { newCharacter } from './character';
import { addHandDefense, defenseList, defenseNotes, removeHandDefense } from './defenses';
import type { Character, Feature } from './types';

const feat = (name: string, source: string, description = ''): Feature => ({ id: name, name, source, description, usesMax: 0, usesUsed: 0, recharge: 'long' } as Feature);

describe('defenseList', () => {
  it('reads species and class features, attuned items, conditions and hand entries', () => {
    const c: Character = newCharacter('2024');
    c.features = [feat('Damage Resistance: Fire', 'Fiendish Legacy: Infernal'), feat('Rage', 'Barbarian'), feat('Mindless Rage', 'Path of the Berserker')];
    c.items = [{ id: 'r', name: 'Ring of Cold Resistance', qty: 1, weight: 0, equipped: true, attuned: true, requiresAttunement: true, modifiers: [{ target: 'resist:cold', amount: 0 }] } as never];
    c.conditions = ['Petrified'];
    c.defenses.resistances = 'fire, acid';
    const l = defenseList(c);
    const names = (k: string) => l.filter((e) => e.kind === k).map((e) => e.name);
    expect(names('resist')).toEqual(['Fire', 'Bludgeoning', 'Piercing', 'Slashing', 'Cold', 'All damage', 'Acid']);
    expect(names('immune')).toEqual(['Charmed', 'Frightened', 'Poisoned']);
    expect(l.find((e) => e.name === 'Bludgeoning')!.when).toBe('only while raging');
    expect(l.find((e) => e.name === 'Acid')!.hand).toBe(true);
    expect(l.find((e) => e.name === 'Cold')!.source).toBe('Ring of Cold Resistance (attuned)');
    expect(defenseNotes(l).map((n) => n.text)[1]).toBe('Rage (Barbarian), only while raging');
  });
  it('ignores items that are not attuned when they need it', () => {
    const c: Character = newCharacter('2014');
    c.items = [{ id: 'r', name: 'Ring', qty: 1, weight: 0, equipped: true, attuned: false, requiresAttunement: true, modifiers: [{ target: 'resist:cold', amount: 0 }] } as never];
    expect(defenseList(c)).toEqual([]);
  });
  it('2014 dragonborn takes the type from the ancestry', () => {
    const c: Character = newCharacter('2014');
    c.features = [feat('Red', 'Dragonborn', 'Fire damage. Breath weapon: 15 ft. cone'), feat('Damage Resistance', 'Dragonborn', 'You have resistance to the damage type associated with your draconic ancestry.')];
    expect(defenseList(c).map((e) => e.name)).toEqual(['Fire']);
  });
  it('adds and removes hand entries', () => {
    const c: Character = newCharacter('2024');
    addHandDefense(c, 'immune', 'charmed');
    addHandDefense(c, 'immune', 'Charmed');
    expect(c.defenses.immunities).toBe('charmed');
    removeHandDefense(c, 'immune', 'Charmed');
    expect(c.defenses.immunities).toBe('');
  });
});
