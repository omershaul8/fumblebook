import { describe, expect, it } from 'vitest';
import { newCharacter } from './character';
import { addSpell, findSpells, spellLine, srdSpell, shortTime } from './spells';
import { SRD } from './srd';

const wizard = () => ({ ...newCharacter('2024'), classes: [{ name: 'Wizard', level: 1, hitDie: 6, hitDiceUsed: 0 }] });

describe('spells from the rules', () => {
  it('include every level with full text', () => {
    const fireball = SRD['2024'].spells.find((s) => s.id === 'fireball')!;
    expect(fireball.level).toBe(3);
    const sp = srdSpell(fireball);
    expect(sp).toMatchObject({ name: 'Fireball', level: 3, school: 'Evocation', castingTime: 'Action', range: '150 feet', components: 'V, S, M' });
    expect(sp.material).toContain('bat guano');
    expect(sp.higher).toContain('1d6');
    expect(SRD['2014'].spells.some((s) => s.level === 9)).toBe(true);
  });
  it('can be searched by name, level and class', () => {
    const srd = SRD['2024'];
    expect(findSpells(srd, wizard(), { q: 'fire', level: 3, mineOnly: true }).map((s) => s.name)).toEqual(['Fireball']);
    const cure = { q: 'cure wounds', level: 1, mineOnly: true };
    expect(findSpells(srd, wizard(), cure)).toHaveLength(0);
    expect(findSpells(srd, wizard(), { ...cure, mineOnly: false })).toHaveLength(1);
    // A sheet with no class shows everything.
    expect(findSpells(srd, { ...wizard(), classes: [{ name: '', level: 1, hitDie: 8, hitDiceUsed: 0 }] }, cure)).toHaveLength(1);
  });
  it('are added once', () => {
    const fb = srdSpell(SRD['2024'].spells.find((s) => s.id === 'fireball')!);
    const c = addSpell(addSpell(wizard(), fb), fb);
    expect(c.spells).toHaveLength(1);
  });
  it('describe their level the way each edition does', () => {
    expect(spellLine({ level: 0, school: 'Evocation' }, '2024')).toBe('Evocation cantrip');
    expect(spellLine({ level: 3, school: 'Evocation' }, '2024')).toBe('Level 3 Evocation');
    expect(spellLine({ level: 3, school: 'Evocation' }, '2014')).toBe('3rd-level evocation');
  });
});

describe('shortTime', () => {
  it('drops the trigger of a reaction and leaves other times alone', () => {
    expect(shortTime('Reaction, which you take when you see a creature casting a spell')).toBe('Reaction');
    expect(shortTime('1 reaction, which you take when hit')).toBe('1 reaction');
    expect(shortTime('Action or Ritual')).toBe('Action or Ritual');
    expect(shortTime(undefined)).toBe('');
  });
});
