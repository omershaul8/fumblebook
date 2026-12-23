import { describe, expect, it } from 'vitest';
import { newCharacter } from './character';
import { applyLevelUp, cleanLevelDraft, levelChoices, levelStepIssues, metaSwapOptions, newLevelDraft } from './levelup';
import {
  addPoints, castDC, effectLevel, endInnate, innateCost, innateHelps, innateOn, metaLines, missingPoints, startInnate, transmutedType, transmuteTypes, castSlots, castSpell, knownMetamagic, metaComboOk, metaCost, metaFits, metamagicGain, metamagicList, metaTotal, pointsToSlot,
  paySeeking, restoreAmount, seekCost, setPoints, slotOptions, slotsLeft, slotToPoints, sorceryPoints, sorcerousRestoration, spellDamage, spellDamageType, spellSave, isSpellAttack, spellBeams,
} from './metamagic';
import { longRest } from './rules';
import { shortRestAll } from './rest';
import { srdSpell } from './spells';
import { SRD } from './srd';
import type { Character, Edition, Spell } from './types';

function sorc(edition: Edition, level: number, known: string[] = [], spent = 0): Character {
  const c = newCharacter(edition, 'Sera');
  c.classes = [{ name: 'Sorcerer', classId: 'sorcerer', level, hitDie: 6, hitDiceUsed: 0 }];
  c.locked = true;
  c.abilities = { str: 8, dex: 14, con: 14, int: 10, wis: 12, cha: 16 };
  c.spellcasting.ability = 'cha';
  c.spellcasting.slots[0] = { max: 4, used: 0 };
  c.spellcasting.slots[1] = { max: 3, used: 0 };
  c.spellcasting.slots[2] = { max: 2, used: 0 };
  c.features = [
    { id: 'f', name: 'Font of Magic', source: 'Sorcerer', description: '', usesMax: level, usesUsed: spent, recharge: 'long' },
    ...known.map((n, i) => ({ id: `m${i}`, name: `Metamagic: ${n}`, source: 'Sorcerer', description: '', usesMax: 0, usesUsed: 0, recharge: 'long' as const })),
  ];
  return c;
}
const spell = (edition: Edition, name: string): Spell => ({ id: name, ...srdSpell(SRD[edition].spells.find((s) => s.name === name)!) });

describe('metamagic data', () => {
  it('has both editions with costs', () => {
    expect(metamagicList('2014').map((o) => o.name)).toHaveLength(8);
    expect(metamagicList('2024').map((o) => o.name)).toContain('Seeking Spell');
    expect(metamagicList('2014').find((o) => o.name === 'Heightened Spell')!.cost).toBe(3);
    expect(metamagicList('2024').find((o) => o.name === 'Heightened Spell')!.cost).toBe(2);
    expect(metaCost(metamagicList('2014').find((o) => o.name === 'Twinned Spell')!, 0)).toBe(1);
    expect(metaCost(metamagicList('2014').find((o) => o.name === 'Twinned Spell')!, 3)).toBe(3);
    expect(metamagicGain('2014', 3)).toBe(2);
    expect(metamagicGain('2024', 10)).toBe(2);
    expect(metamagicGain('2014', 10)).toBe(1);
  });
  it('reads known options, including the old doubled names', () => {
    const c = sorc('2014', 3, ['Metamagic: Careful Spell', 'Quickened Spell']);
    expect(knownMetamagic(c).map((o) => [o.name, o.cost])).toEqual([['Careful Spell', 1], ['Quickened Spell', 2]]);
  });
});

describe('Font of Magic', () => {
  it('spends a slot for points, capped at the max', () => {
    const c = sorc('2024', 5, [], 4); // 1 of 5 left
    const n = slotToPoints(c, 3);
    expect(sorceryPoints(n)).toEqual({ left: 4, max: 5 });
    expect(n.spellcasting.slots[2].used).toBe(1);
    expect(sorceryPoints(slotToPoints(n, 2))!.left).toBe(5);
  });
  it('makes slots with the cost table and 2024 minimum levels', () => {
    const c = sorc('2024', 3);
    expect(slotOptions(c).map((o) => o.ok)).toEqual([true, true, false, false, false]);
    const n = pointsToSlot(c, 2);
    expect(sorceryPoints(n)!.left).toBe(0);
    expect(slotsLeft(n, 2)).toBe(4);
    const after = longRest({ ...n, spellcasting: { ...n.spellcasting, slots: n.spellcasting.slots.map((s, i) => (i === 1 ? { ...s, used: 4 } : s)) } });
    expect(slotsLeft(after, 2)).toBe(3);
    expect(sorceryPoints(after)!.left).toBe(3);
  });
});

describe('casting', () => {
  it('spends the slot and the points, one option unless it stacks', () => {
    const c = sorc('2024', 5, ['Quickened Spell', 'Empowered Spell', 'Twinned Spell']);
    const fb = spell('2024', 'Fireball');
    expect(castSlots(c, fb).map((s) => s.key)).toEqual(['3']);
    expect(metaTotal(c, fb, 3, ['Quickened Spell', 'Empowered Spell'])).toBe(3);
    const n = castSpell(c, fb, '3', ['Quickened Spell', 'Empowered Spell'])!;
    expect(n.spellcasting.slots[2].used).toBe(1);
    expect(sorceryPoints(n)!.left).toBe(2);
    expect(castSpell(c, fb, '3', ['Quickened Spell', 'Quickened Spell', 'Twinned Spell', 'Empowered Spell'])).toBeNull(); // 5 points needed? 2+2+1+1 = 6 > 5
    expect(metaComboOk(['Quickened Spell', 'Empowered Spell'], 1)).toBe(true);
    expect(metaComboOk(['Quickened Spell', 'Twinned Spell'], 1)).toBe(false);
  });
  it('lets any caster cast: slot, pact slot or ritual, and concentration starts', () => {
    const c = newCharacter('2024', 'Wren');
    c.spellcasting.slots[0] = { max: 2, used: 0 };
    c.spellcasting.pact = { level: 1, max: 1, used: 0 };
    const det = spell('2024', 'Detect Magic');
    expect(castSlots(c, det).map((s) => s.key)).toEqual(['1', 'pact', 'ritual']);
    const r = castSpell(c, det, 'ritual', [])!;
    expect(r.spellcasting.slots[0].used).toBe(0);
    expect(r.spellcasting.concentration).toBe('Detect Magic');
    const p = castSpell(c, spell('2024', 'Burning Hands'), 'pact', [])!;
    expect(p.spellcasting.pact.used).toBe(1);
    expect(spellSave(spell('2024', 'Burning Hands'))).toBe('Dexterity');
    expect(isSpellAttack(spell('2024', 'Fire Bolt'))).toBe(true);
    expect(isSpellAttack(spell('2024', 'Burning Hands'))).toBe(false);
  });
  it('Eldritch Blast: beams by level, no Twinned, Careful, Heightened or Transmuted', () => {
    for (const ed of ['2014', '2024'] as const) {
      const eb = spell(ed, 'Eldritch Blast');
      expect([1, 5, 11, 17].map((l) => spellBeams(eb, l))).toEqual([1, 2, 3, 4]);
      const fits = Object.fromEntries(metamagicList(ed).map((o) => [o.name, !metaFits(o, eb, ed)]));
      expect(fits['Twinned Spell']).toBe(false);
      expect(fits['Careful Spell']).toBe(false);
      expect(fits['Quickened Spell'] && fits['Empowered Spell'] && fits['Distant Spell'] && fits['Subtle Spell']).toBe(true);
      if (ed === '2024') { expect(fits['Transmuted Spell']).toBe(false); expect(fits['Seeking Spell']).toBe(true); }
    }
    const tw = metamagicList('2024').find((o) => o.name === 'Twinned Spell')!;
    expect(metaFits(tw, spell('2024', 'Charm Person'), '2024')).toBeNull();
    const tw14 = metamagicList('2014').find((o) => o.name === 'Twinned Spell')!;
    expect(metaFits(tw14, spell('2014', 'Fire Bolt'), '2014')).toBeNull();
    expect(metaFits(tw14, spell('2014', 'Fireball'), '2014')).not.toBeNull();
    const tr = metamagicList('2024').find((o) => o.name === 'Transmuted Spell')!;
    expect(metaFits(tr, spell('2024', 'Fireball'), '2024')).toBeNull();
  });
  it('upcasting spends the chosen higher slot and rolls more dice', () => {
    const c = newCharacter('2014', 'Wren');
    c.classes = [{ name: 'Wizard', classId: 'wizard', level: 5, hitDie: 6, hitDiceUsed: 0 }];
    c.spellcasting.slots[0] = { max: 4, used: 0 };
    c.spellcasting.slots[2] = { max: 2, used: 1 };
    const bh = spell('2014', 'Burning Hands');
    expect(castSlots(c, bh).map((s) => s.key)).toEqual(['1', '3']);
    const n = castSpell(c, bh, '3', [])!;
    expect(n.spellcasting.slots[0].used).toBe(0);
    expect(n.spellcasting.slots[2].used).toBe(2);
    expect(castSlots(n, bh).map((s) => s.key)).toEqual(['1']);
    expect(castSpell(n, bh, '3', [])).toBeNull();
    expect(spellDamage(bh, 3, 5)).toBe('5d6');
  });
  it('works out damage dice with upcasting and cantrip steps', () => {
    expect(spellDamage(spell('2024', 'Fireball'), 3, 5)).toBe('8d6');
    expect(spellDamage(spell('2024', 'Fireball'), 5, 9)).toBe('10d6');
    expect(spellDamageType(spell('2024', 'Fireball'))).toBe('fire');
    expect(spellDamage(spell('2014', 'Fire Bolt'), 0, 5)).toBe('2d10');
    expect(spellDamage(spell('2024', 'Fire Bolt'), 0, 11)).toBe('3d10');
    expect(spellDamage(spell('2014', 'Magic Missile'), 1, 1)).toBe('1d4+1');
  });
  it('says which options fit a spell', () => {
    const q = metamagicList('2024').find((o) => o.name === 'Quickened Spell')!;
    expect(metaFits(q, spell('2024', 'Fireball'), '2024')).toBeNull();
    const e = metamagicList('2024').find((o) => o.name === 'Empowered Spell')!;
    expect(metaFits(e, spell('2024', 'Mage Armor'), '2024')).toMatch(/damage/);
  });
});

describe('rests', () => {
  it('2024 Sorcerous Restoration regains half the level once per long rest', () => {
    const c = sorc('2024', 6, [], 6);
    expect(restoreAmount(c)).toBe(3);
    const n = shortRestAll(c, true);
    expect(sorceryPoints(n)!.left).toBe(3);
    expect(restoreAmount(n)).toBe(0);
    expect(restoreAmount(longRest(sorcerousRestoration(c)))).toBe(0); // full after the long rest
    expect(shortRestAll(c, false)).toMatchObject({ features: c.features });
  });
  it('2014 20th level regains 4 on every short rest', () => {
    const c = sorc('2014', 20, [], 10);
    expect(sorceryPoints(shortRestAll(c, false))!.left).toBe(14);
  });
});

describe('level up', () => {
  it('asks for metamagic at the right levels in both editions', () => {
    const c14 = sorc('2014', 2);
    const ch14 = levelChoices(c14, newLevelDraft(c14)).find((x) => x.id === 'metamagic')!;
    expect(ch14.count).toBe(2);
    expect(ch14.options!.map((o) => o.name)).toContain('Twinned Spell');
    const c24 = sorc('2024', 1);
    expect(levelChoices(c24, newLevelDraft(c24)).find((x) => x.id === 'metamagic')!.count).toBe(2);
    const c9 = sorc('2024', 9, ['Quickened Spell', 'Subtle Spell']);
    const d = newLevelDraft(c9);
    expect(levelChoices(c9, d).find((x) => x.id === 'metamagic')!.count).toBe(2);
    expect(levelStepIssues(c9, d, 'features')).toContain('Metamagic: pick 2.');
  });
  it('learns picks as features and can swap one in 2024', () => {
    const c = sorc('2024', 4, ['Quickened Spell', 'Subtle Spell']);
    c.hp = { max: 20, current: 20, temp: 0 };
    const d = cleanLevelDraft(c, { ...newLevelDraft(c), metaSwap: { from: 'Subtle Spell', to: 'Careful Spell' } });
    expect(metaSwapOptions(c, d)!.to).not.toContain('Quickened Spell');
    const n = applyLevelUp(c, d);
    expect(knownMetamagic(n).map((o) => o.name).sort()).toEqual(['Careful Spell', 'Quickened Spell']);
  });
});

describe('metamagic gaps (v1.107)', () => {
  const add = (c: Character, name: string, usesMax = 0): Character => ({ ...c, features: [...c.features, { id: name, name, source: 'Sorcerer', description: '', usesMax, usesUsed: 0, recharge: 'long' }] });
  it('Transmuted Spell offers the other types and changes the rolled one', () => {
    const fireball = spell('2024', 'Fireball');
    expect(transmuteTypes(fireball)).toEqual({ from: 'fire', to: ['acid', 'cold', 'lightning', 'poison', 'thunder'] });
    expect(transmutedType(fireball, 'cold')).toBe('cold');
    // Ice Storm: the bludgeoning dice stay, its cold damage changes.
    const storm = spell('2024', 'Ice Storm');
    expect([spellDamageType(storm), transmuteTypes(storm).from, transmutedType(storm, 'fire')]).toEqual(['bludgeoning', 'cold', 'bludgeoning']);
  });
  it('says what an option does and to whom, and keeps it on the sheet until the next cast or rest', () => {
    const c = sorc('2024', 5, ['Twinned Spell', 'Heightened Spell', 'Transmuted Spell']);
    const hold = spell('2024', 'Hold Person');
    expect(effectLevel(c, 2, ['Twinned Spell'])).toBe(3);
    expect(effectLevel(sorc('2014', 5), 2, ['Twinned Spell'])).toBe(2);
    expect(metaLines(c, hold, 2, ['Twinned Spell'], { 'Twinned Spell': 'Ogre' }, '')).toEqual(['Twinned: counts as level 3, so it also targets Ogre']);
    expect(metaLines(c, hold, 2, ['Heightened Spell'], {}, '')).toEqual(['Heightened: one target has disadvantage on saves against it']);
    expect(metaLines(c, spell('2024', 'Fireball'), 3, ['Transmuted Spell'], {}, 'cold')).toEqual(['Transmuted: fire damage becomes cold']);
    expect(metaLines(sorc('2014', 5), hold, 2, ['Twinned Spell'], {}, '')).toEqual(['Twinned: also targets a second creature']);
    const n = castSpell(c, hold, '2', ['Heightened Spell'], ['x'])!;
    expect(n.spellcasting.metaNote).toEqual({ spell: 'Hold Person', lines: ['x'] });
    expect(castSpell(n, hold, '2', [])!.spellcasting.metaNote).toBeNull();
    expect(longRest(n).spellcasting.metaNote).toBeNull();
  });
  it('Innate Sorcery spends a use, then 2 points with Sorcery Incarnate, and helps sorcerer spells only', () => {
    let c = add(sorc('2024', 7), 'Innate Sorcery', 1);
    const bolt = { ...spell('2024', 'Fire Bolt'), source: 'Sorcerer' };
    const dc = castDC(c, bolt)!;
    expect(innateCost(c)).toBe('use');
    c = startInnate(c);
    expect(castDC(c, bolt)).toBe(dc + 1);
    expect(innateHelps(c, { ...bolt, source: 'Elf' })).toBe(false);
    c = endInnate(c);
    expect(innateCost(c)).toBeNull();
    c = startInnate(add(c, 'Sorcery Incarnate'));
    expect(sorceryPoints(c)!.left).toBe(5);
    expect(innateOn(c)).toBe(true);
    expect(innateOn(longRest(c))).toBe(false);
  });
  it('Arcane Apotheosis makes one option a turn free while Innate Sorcery is active', () => {
    let c = add(add(sorc('2024', 20, ['Heightened Spell', 'Quickened Spell']), 'Innate Sorcery', 2), 'Arcane Apotheosis');
    const hold = spell('2024', 'Hold Person');
    expect(metaTotal(c, hold, 2, ['Heightened Spell'])).toBe(2);
    c = startInnate(c);
    expect(metaTotal(c, hold, 2, ['Heightened Spell'])).toBe(0);
    c = castSpell(c, hold, '2', ['Heightened Spell'])!;
    expect(sorceryPoints(c)!.left).toBe(20);
    expect(metaTotal(c, hold, 2, ['Heightened Spell'])).toBe(2);
    expect(metaTotal({ ...c, turn: { action: false, bonus: false, reaction: false, movement: false } }, hold, 2, ['Heightened Spell'])).toBe(0);
  });
  it('Seeking Spell costs a point, or is the free option of the turn', () => {
    let c = add(add(sorc('2024', 20, ['Seeking Spell', 'Heightened Spell']), 'Innate Sorcery', 2), 'Arcane Apotheosis');
    expect(seekCost(sorc('2024', 20, ['Heightened Spell']))).toBeNull();
    expect(seekCost(c)).toBe(1);
    expect(sorceryPoints(paySeeking(c))!.left).toBe(19);
    c = startInnate(c);
    expect(seekCost(c)).toBe(0);
    expect(seekCost(setPoints(c, 0))).toBe(0);
    const paid = paySeeking(c);
    expect(sorceryPoints(paid)!.left).toBe(20);
    expect([seekCost(paid), seekCost(setPoints(paid, 0))]).toEqual([1, null]);
    // Another option on the same spell already took the free one.
    expect(seekCost(castSpell(c, spell('2024', 'Hold Person'), '2', ['Heightened Spell'])!)).toBe(1);
  });
  it('a blank sheet can add its sorcery points, and raise them later', () => {
    const c = { ...sorc('2014', 4), locked: false, features: [] };
    c.classes = [{ name: 'Sorcerer', level: 4, hitDie: 6, hitDiceUsed: 0 }];
    expect(missingPoints(c)).toBe(4);
    const n = addPoints(c);
    expect([sorceryPoints(n), missingPoints(n)]).toEqual([{ left: 4, max: 4 }, 0]);
    const up = { ...n, classes: [{ ...n.classes[0], level: 6 }] };
    expect(sorceryPoints(addPoints(up))!.max).toBe(6);
    expect(addPoints(up).features).toHaveLength(1);
    expect(missingPoints({ ...c, locked: true })).toBe(0);
  });
});
