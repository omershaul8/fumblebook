import { describe, expect, it } from 'vitest';
import { newCharacter } from './character';
import { asSpirit, blockInit, blockSave, blockSkill, crValue, damageFollower, draconicSpirit, endedSummons, findMonsters, fromMonster, healFollower, monsterTypes, monsters, newHireling, otherworldlySteed, setSteedLanguage, spiritTypes, spokenLanguages, steedLanguage, srdMonster, summon, summonSpells } from './followers';

const caster = () => {
  const c = newCharacter('2024');
  c.classes = [{ name: 'Wizard', level: 9, hitDie: 6, hitDiceUsed: 0 }];
  c.abilities.int = 18;
  c.spellcasting.ability = 'int';
  return c;
};

describe('SRD creatures', () => {
  it('has every SRD monster for both editions', () => {
    expect(monsters('2014').length).toBeGreaterThan(300);
    expect(monsters('2024').length).toBeGreaterThan(300);
    expect(srdMonster('2014', 'owl')?.actions[0].atk).toBe(3);
  });
  it('reads challenge ratings and filters', () => {
    expect(crValue('1/4')).toBe(0.25);
    expect(crValue('10')).toBe(10);
    const cheap = findMonsters('2014', { type: 'beast', maxCr: 0 });
    expect(cheap.length).toBeGreaterThan(10);
    expect(cheap.every((m) => m.cr === '0' && m.type === 'beast')).toBe(true);
    expect(findMonsters('2024', { q: 'red dragon' }).map((m) => m.id)).toContain('adult-red-dragon');
    expect(monsterTypes('2014')).toContain('humanoid');
    expect(monsterTypes('2014')).not.toContain('humanoid (any race)');
  });
  it('works out saves, skills and initiative from the block', () => {
    const owl = srdMonster('2014', 'owl')!;
    expect(blockSave(owl, 'dex')).toBe(1);
    expect(blockSkill(owl, 'perception')).toBe(3);
    expect(blockSkill(owl, 'athletics')).toBe(-4);
    expect(blockInit(owl)).toBe(1);
  });
});

describe('followers', () => {
  it('copies the block and starts at full HP', () => {
    const f = fromMonster(srdMonster('2014', 'mastiff')!, 'companion');
    expect(f.hp).toEqual({ max: 5, current: 5, temp: 0 });
    expect(f.srdId).toBe('mastiff');
    f.block!.ac = 99;
    expect(srdMonster('2014', 'mastiff')!.ac).toBe(12);
  });
  it('takes damage from temp HP first and heals up to max', () => {
    let f = fromMonster(srdMonster('2014', 'mastiff')!, 'companion');
    f = { ...f, hp: { ...f.hp, temp: 3 } };
    f = damageFollower(f, 4);
    expect(f.hp).toEqual({ max: 5, current: 4, temp: 0 });
    expect(damageFollower(f, 10).hp.current).toBe(0);
    expect(healFollower(damageFollower(f, 3), 10).hp.current).toBe(5);
  });
  it('hirelings have no stat block', () => {
    const h = newHireling('Bram', 'Torchbearer', '1 sp/day');
    expect(h.block).toBeNull();
    expect(h.kind).toBe('hireling');
  });
});

describe('summons', () => {
  it('lists the spells with forms that exist', () => {
    const s14 = summonSpells('2014');
    expect(s14.find((s) => s.id === 'find-familiar')!.forms).toContain('owl');
    const s24 = summonSpells('2024');
    expect(s24.map((s) => s.id)).toEqual(['find-familiar', 'find-steed', 'summon-dragon']);
    expect(s24[0].forms).not.toContain('octopus'); // not in the 2024 data
  });
  it('builds the Otherworldly Steed from the slot level', () => {
    const c = caster();
    const s = otherworldlySteed(c, 4, 'Fiend');
    expect(s.ac).toBe(14);
    expect(s.hp).toBe(45);
    expect(s.speed).toContain('fly 60');
    expect(s.actions[0]).toMatchObject({ atk: 8, dmg: '1d8+4', type: 'necrotic' });
    expect(s.bonus![0].dc).toBe(16);
    expect(otherworldlySteed(c, 2, 'Fey').speed).toBe('60 ft.');
  });
  it('builds the Draconic Spirit from the slot level', () => {
    const s = draconicSpirit(caster(), 6, 'Fire');
    expect(s.ac).toBe(20);
    expect(s.hp).toBe(60);
    expect(s.actions[0].d).toContain('3 Rend attacks');
    expect(s.actions[1]).toMatchObject({ atk: 8, dmg: '1d6+10' });
    expect(s.actions[2]).toMatchObject({ dc: 16, dmg: '2d6', type: 'fire' });
  });
  it('flags concentration summons once concentration ends', () => {
    const c = caster();
    const dragon = summon(c, summonSpells('2024')[2], 5, 'Cold')!;
    const steed = summon(c, summonSpells('2024')[1], 2, 'Celestial')!;
    c.followers = [dragon, steed];
    c.spellcasting.concentration = 'Summon Dragon';
    expect(endedSummons(c)).toEqual([]);
    c.spellcasting.concentration = '';
    expect(endedSummons(c).map((f) => f.name)).toEqual(['Draconic Spirit']);
  });
});

describe('spirits (v1.107)', () => {
  it('familiars and the 2014 steed are celestial, fey or fiend, and can change', () => {
    const c = newCharacter('2014', 'A');
    const [familiar, steed] = summonSpells('2014');
    const owl = summon(c, familiar, 1, 'owl', 'Fiend')!;
    expect(owl.block!.type).toBe('fiend');
    expect(owl.block!.scores).toEqual(srdMonster('2014', 'owl')!.scores);
    expect(spiritTypes('2014', owl)).toEqual(['Celestial', 'Fey', 'Fiend']);
    const horse = summon(c, steed, 2, 'warhorse', 'Celestial')!;
    expect([horse.block!.type, horse.block!.scores[3], horse.block!.languages]).toEqual(['celestial', 6, 'Understands one language you speak (your choice)']);
    const fey = asSpirit('2014', horse, 'Fey');
    expect([fey.block!.type, fey.block!.languages]).toEqual(['fey', horse.block!.languages]);
    expect([steedLanguage(horse), steedLanguage(owl)]).toEqual(['', null]);
    const speaks = setSteedLanguage(horse, 'Elvish');
    expect([steedLanguage(speaks), speaks.block!.languages]).toEqual(['Elvish', 'Understands Elvish (a language you speak)']);
    expect(steedLanguage(asSpirit('2014', speaks, 'Fiend'))).toBe('Elvish');
    expect(steedLanguage(setSteedLanguage(setSteedLanguage(speaks, 'Dwarvish'), ''))).toBe('');
    expect(spokenLanguages({ ...c, otherProfs: 'Armor: Shields\nLanguages: Common, Dwarvish' })).toEqual(['Common', 'Dwarvish']);
    expect(spokenLanguages({ ...c, profSources: { 'language:Orc': ['x'], 'tool:Drum': ['x'] } })).toEqual(['Orc']);
    // A plain creature stays what it is.
    const wolf = fromMonster(srdMonster('2014', 'wolf')!, 'companion');
    expect(spiritTypes('2014', wolf)).toEqual([]);
    expect(asSpirit('2014', wolf, 'Fey')).toBe(wolf);
  });
  it('2024 Find Familiar also takes other beasts of CR 0', () => {
    const [familiar, steed] = summonSpells('2024');
    expect(familiar.forms!.slice(0, 2)).toEqual(['bat', 'cat']);
    expect(familiar.forms).toEqual(expect.arrayContaining(['badger', 'crab', 'weasel']));
    expect(familiar.forms).not.toContain('commoner');
    expect(new Set(familiar.forms).size).toBe(familiar.forms!.length);
    expect(spiritTypes('2024', summon(newCharacter('2024', 'A'), steed, 2, 'Fey')!)).toEqual([]);
  });
});
