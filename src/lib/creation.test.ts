import { describe, expect, it } from 'vitest';
import {
  abilityBonuses, askers, askTaken, buildCharacter, draftSheet, lineageCasting, chosenEquipment, cleanDraft, equipmentGroups, finalScores, groupOptions, isWeaponProficient,
  masteryWeapons, newDraft, spellGroupOptions, pointBuySpent, proficiencyGroups, setMethod, spellGroups, srdFor, stepIssues, steps, weaponKey,
  type Draft,
} from './creation';
import { askedOptions, noAnswers } from './featPicks';
import { SRD } from './srd';
import type { Edition } from './types';

const weapon = (d: Draft, id: string) => srdFor(d).weapons.find((w) => w.id === id)!;

function draft(edition: Edition, over: Partial<Draft>): Draft {
  return { ...newDraft(edition), name: 'Test', ...over };
}

/** Fill every group of a step with its first valid options, so a test can reach the end quickly. */
function autofill(d: Draft): Draft {
  let x = cleanDraft(d);
  for (const g of proficiencyGroups(x)) {
    x = { ...x, picks: { ...x.picks, [g.key]: groupOptions(x, g).slice(0, g.count) } };
  }
  for (const { key, group } of equipmentGroups(x)) {
    const option = 0;
    x = { ...x, equipment: { ...x.equipment, [key]: { option, picks: group.options[option].picks.map((p) => p.from.slice(0, p.count)) } } };
  }
  for (const { key, ask } of askers(x)) for (const ch of ask.picks?.choices ?? []) {
    const a = x.asked?.[key] ?? noAnswers();
    x = { ...x, asked: { ...x.asked, [key]: { ...a, choices: { ...a.choices, [ch.id]: askedOptions(draftSheet(x), ask, a, ch, askTaken(x, key)).slice(0, ch.count) } } } };
  }
  // Twice: the prepared-from-spellbook group offers what the spellbook group picked.
  for (let pass = 0; pass < 2; pass++) for (const g of spellGroups(x)) {
    x = { ...x, spellPicks: { ...x.spellPicks, [g.key]: spellGroupOptions(x, g).slice(0, g.count) } };
  }
  return x;
}

describe('steps', () => {
  it('follow each edition’s order and only show Spells for casters', () => {
    expect(steps(draft('2024', { classId: 'fighter' }))).toEqual(['basics', 'class', 'background', 'species', 'abilities', 'proficiencies', 'equipment', 'review']);
    expect(steps(draft('2014', { classId: 'wizard' }))).toEqual(['basics', 'species', 'class', 'background', 'abilities', 'proficiencies', 'equipment', 'spells', 'review']);
  });
  it('report what is missing', () => {
    expect(stepIssues(newDraft(), 'basics')).toEqual(['Give your character a name.']);
    expect(stepIssues(draft('2014', { classId: 'fighter' }), 'class')).toEqual(['Choose 1 Fighting Style (0 chosen).']);
  });
});

describe('ability scores', () => {
  it('2014 race and subrace bonuses', () => {
    const d = draft('2014', { speciesId: 'dwarf', subraceId: 'hill-dwarf' });
    expect(abilityBonuses(d)).toMatchObject({ con: 2, wis: 1, str: 0 });
  });
  it('2014 half-elf picks two +1s', () => {
    const d = draft('2014', { speciesId: 'half-elf', bonusChoice: ['str', 'dex'] });
    expect(abilityBonuses(d)).toMatchObject({ cha: 2, str: 1, dex: 1 });
  });
  it('2024 background +2/+1 or +1/+1/+1, only on its three abilities', () => {
    const d = draft('2024', { backgroundId: 'soldier', bgPlus2: 'str', bgPlus1: 'con' });
    expect(abilityBonuses(d)).toMatchObject({ str: 2, con: 1, dex: 0 });
    expect(abilityBonuses({ ...d, bgMode: '1-1-1' })).toMatchObject({ str: 1, dex: 1, con: 1 });
    expect(abilityBonuses({ ...d, bgPlus2: 'wis' })).toMatchObject({ wis: 0, con: 1 });
  });
  it('point buy costs and the 20 cap', () => {
    const d = setMethod(draft('2024', {}), 'pointbuy');
    expect(pointBuySpent(d)).toBe(0);
    const d2 = { ...d, base: { ...d.base, str: 15, dex: 14 } };
    expect(pointBuySpent(d2)).toBe(16);
    expect(finalScores({ ...d2, method: 'manual' as const, base: { ...d2.base, str: 19 }, backgroundId: 'soldier', bgPlus2: 'str', bgPlus1: 'con' }).str).toBe(20);
  });
  it('standard array must use each value once', () => {
    const d = draft('2024', { base: { str: 15, dex: 15, con: 13, int: 12, wis: 10, cha: 8 } });
    expect(stepIssues(d, 'abilities')).toEqual(['Use each standard array value once.']);
    expect(stepIssues({ ...d, base: { ...d.base, dex: 14 } }, 'abilities')).toEqual([]);
  });
});

describe('skills', () => {
  it('class options leave out skills the background already gives', () => {
    const d = draft('2014', { classId: 'cleric', backgroundId: 'acolyte' });
    const g = proficiencyGroups(d).find((x) => x.key === 'class-skills')!;
    expect(groupOptions(d, g)).toEqual(['history', 'medicine', 'persuasion']);
  });
  it('a skill picked in one group is not offered in another', () => {
    const d = draft('2024', { classId: 'rogue', speciesId: 'elf', picks: { 'class-skills': ['insight', 'stealth', 'acrobatics', 'deception'] } });
    const g = proficiencyGroups(d).find((x) => x.key === 'species-skills-0')!;
    expect(groupOptions(d, g)).toEqual(['perception', 'survival']);
  });
  it('rogue expertise offers proficient skills and thieves’ tools', () => {
    const d = draft('2024', { classId: 'rogue', backgroundId: 'criminal', picks: { 'class-skills': ['acrobatics'] } });
    const g = proficiencyGroups(d).find((x) => x.key === 'class-expertise')!;
    expect(g.options.sort()).toEqual(['Thieves\' Tools', 'acrobatics', 'sleightOfHand', 'stealth'].sort());
  });
  it('2024 characters pick two languages besides Common', () => {
    const g = proficiencyGroups(draft('2024', { classId: 'fighter' })).find((x) => x.key === 'languages')!;
    expect(g.count).toBe(2);
    expect(g.options).not.toContain('Common');
    expect(g.options).not.toContain('Druidic');
  });
});

describe('weapons', () => {
  it('matches proficiency names to weapons', () => {
    expect(weaponKey('Crossbows, light')).toBe(weaponKey('crossbow-light'));
    expect(weaponKey('hand-crossbows')).toBe(weaponKey('hand-crossbow'));
    expect(weaponKey('Light hammers')).toBe(weaponKey('light-hammer'));
  });
  it('class and species proficiencies', () => {
    const elf = draft('2014', { classId: 'wizard', speciesId: 'elf', subraceId: 'high-elf' });
    expect(isWeaponProficient(elf, weapon(elf, 'longsword'))).toBe(true);
    expect(isWeaponProficient(elf, weapon(elf, 'greatsword'))).toBe(false);
    const rogue = draft('2024', { classId: 'rogue' });
    expect(isWeaponProficient(rogue, weapon(rogue, 'rapier'))).toBe(true);
    expect(isWeaponProficient(rogue, weapon(rogue, 'greatsword'))).toBe(false);
  });
  it('barbarian mastery is melee only', () => {
    const d = draft('2024', { classId: 'barbarian' });
    expect(masteryWeapons(d).some((w) => w.ranged)).toBe(false);
    expect(masteryWeapons(d).some((w) => w.id === 'greataxe')).toBe(true);
  });
});

describe('spells', () => {
  it('2014 wizard: cantrips, spellbook, prepared from the book, and the high elf cantrip', () => {
    const d = draft('2014', { classId: 'wizard', speciesId: 'elf', subraceId: 'high-elf', base: { str: 8, dex: 14, con: 13, int: 15, wis: 12, cha: 10 } });
    const g = spellGroups(d).map((x) => [x.key, x.count]);
    expect(g).toEqual([['class-cantrips', 3], ['class-spellbook', 6], ['class-prepared', 4], ['species-cantrip', 1]]);
  });
  it('a spell picked in one group is not offered in another', () => {
    const d = draft('2014', { classId: 'wizard', speciesId: 'elf', subraceId: 'high-elf', spellPicks: { 'class-cantrips': ['light'] } });
    const g = spellGroups(d).find((x) => x.key === 'species-cantrip')!;
    expect(g.options).toContain('light');
    expect(spellGroupOptions(d, g)).not.toContain('light');
  });
  it('2024 Thaumaturge adds a cantrip; Magic Initiate adds its own picks', () => {
    const d = draft('2024', { classId: 'cleric', classChoices: { 'divine-order': ['Thaumaturge'] }, backgroundId: 'acolyte' });
    const g = Object.fromEntries(spellGroups(d).map((x) => [x.key, x.count]));
    expect(g).toEqual({ 'class-cantrips': 4, 'class-level1': 4, 'mi-background-cantrips': 2, 'mi-background-level1': 1 });
  });
});

describe('building the sheet', () => {
  it('2024 human fighter soldier', () => {
    let d = draft('2024', {
      classId: 'fighter', classChoices: { 'fighting-style': ['Defense'] }, backgroundId: 'soldier', bgPlus2: 'str', bgPlus1: 'con',
      speciesId: 'human', traitChoices: { size: ['Size: Small'] }, speciesFeat: 'alert', base: { str: 15, dex: 13, con: 14, int: 8, wis: 12, cha: 10 },
    });
    d = autofill(d);
    for (const s of steps(d)) expect([s, stepIssues(d, s)]).toEqual([s, []]);
    const c = buildCharacter(d);
    expect(c.abilities).toMatchObject({ str: 17, con: 15 });
    expect(c.hp.max).toBe(12);
    expect(c.ac).toBe(17); // chain mail + Defense fighting style
    expect(c.locked).toBe(true);
    expect(c.items.find((i) => i.name === 'Chain Mail')).toMatchObject({ equipped: true, armor: { category: 'Heavy', base: 16 } });
    expect(c.initiativeBonus).toBe(2); // Alert
    expect(c.saveProfs).toEqual(['str', 'con']);
    expect(c.skills.athletics).toBe(1);
    expect(c.attacks.find((a) => a.name === 'Greatsword')).toMatchObject({ ability: 'str', proficient: true, damage: '2d6' });
    expect(c.features.find((f) => f.name === 'Second Wind')).toMatchObject({ usesMax: 2, recharge: 'long', shortRegain: 1 });
    expect(c.features.some((f) => f.name === 'Fighting Style: Defense')).toBe(true);
    expect(c.coins.gp).toBeGreaterThan(0);
    expect(c.profSources?.['save:str']).toEqual(['Fighter (class)']);
    expect(c.profSources?.['skill:athletics']).toEqual(['Soldier (background)']);
    expect(c.profSources?.['armor:All armor']).toEqual(['Fighter (class)']);
    expect(c.profSources?.['language:Common']).toEqual(['Every character']);
    expect(c.items.find((i) => i.name === 'Chain Mail')?.srdId).toBe('chain-mail');
  });
  it('records expertise and species skills as sources', () => {
    let d = draft('2024', { classId: 'rogue', backgroundId: 'criminal', bgPlus2: 'dex', bgPlus1: 'int', speciesId: 'elf', subraceId: 'elven-lineage-wood-elf', base: { str: 8, dex: 15, con: 14, int: 13, wis: 12, cha: 10 } });
    d = autofill(d);
    d = { ...d, picks: { ...d.picks, 'class-expertise': ['stealth', "Thieves' Tools"] } };
    const c = buildCharacter(d);
    expect(c.skills.stealth).toBe(2);
    expect(c.profSources?.['skill:stealth']).toEqual(['Criminal (background)']);
    expect(c.profSources?.['expertise:stealth']).toEqual(['Rogue Expertise']);
    expect(c.profSources?.["tool:Thieves' Tools"]).toEqual(['Rogue (class)', 'Criminal (background)']);
    const keen = d.picks['species-skills-0'][0];
    expect(c.profSources?.[`skill:${keen}`]).toEqual(['Elf']);
  });
  it('2014 hill dwarf barbarian uses Unarmored Defense and gets dwarven HP', () => {
    let d = draft('2014', { speciesId: 'dwarf', subraceId: 'hill-dwarf', classId: 'barbarian', backgroundId: 'acolyte', method: 'manual', base: { str: 16, dex: 14, con: 14, int: 8, wis: 10, cha: 8 } });
    d = autofill(d);
    for (const s of steps(d)) expect([s, stepIssues(d, s)]).toEqual([s, []]);
    const c = buildCharacter(d);
    expect(c.hp.max).toBe(12 + 3 + 1);
    expect(c.ac).toBe(10 + 2 + 3);
    expect(c.speed).toBe(25);
    expect(c.speedSource).toBe('Dwarf');
    expect(c.unarmored).toMatchObject({ abilities: ['con'], shieldAllowed: true });
    expect(c.defenses.resistances).toContain('Poison');
    expect(c.features.find((f) => f.name === 'Rage')).toMatchObject({ usesMax: 2 });
    expect(c.attacks.length).toBeGreaterThan(0);
    for (const a of c.attacks) expect(c.items.find((i) => i.id === a.itemId)?.weapon?.damage).toBe(a.damage);
  });
  it('2014 high elf wizard gets spells, slots and the spellbook', () => {
    let d = draft('2014', { speciesId: 'elf', subraceId: 'high-elf', classId: 'wizard', backgroundId: 'acolyte', base: { str: 8, dex: 14, con: 13, int: 15, wis: 12, cha: 10 } });
    d = autofill(d);
    for (const s of steps(d)) expect([s, stepIssues(d, s)]).toEqual([s, []]);
    const c = buildCharacter(d);
    expect(c.spellcasting.ability).toBe('int');
    expect(c.spellcasting.slots[0].max).toBe(2);
    expect(c.spells.filter((s) => s.level === 1)).toHaveLength(6);
    expect(c.spells.filter((s) => s.level === 1 && s.prepared)).toHaveLength(4);
    expect(c.spells.filter((s) => s.level === 0)).toHaveLength(4);
  });
  it('2014 warlock gets a pact slot', () => {
    const d = autofill(draft('2014', { speciesId: 'tiefling', classId: 'warlock', backgroundId: 'acolyte', base: { str: 8, dex: 14, con: 13, int: 10, wis: 12, cha: 15 } }));
    const c = buildCharacter(d);
    expect(c.spellcasting.pact).toEqual({ level: 1, max: 1, used: 0 });
    expect(c.spells.some((s) => s.name === 'Thaumaturgy')).toBe(true);
  });
  it('equipment unpacks packs and adds gold', () => {
    const d = autofill(draft('2024', { classId: 'barbarian', backgroundId: 'soldier' }));
    const eq = chosenEquipment(d);
    expect(eq.items.some((i) => i.name === 'Backpack')).toBe(true);
    expect(eq.gold).toBe(15 + 14);
  });
  it('every class and species builds in both editions', () => {
    for (const ed of ['2014', '2024'] as const) {
      const srd = srdFor(newDraft(ed));
      for (const cls of srd.classes) for (const sp of srd.species) {
        let d = draft(ed, { classId: cls.id, speciesId: sp.id, subraceId: sp.subraces[0]?.id ?? null, backgroundId: srd.backgrounds[0].id,
          bgPlus2: srd.backgrounds[0].abilityOptions[0] ?? null, bgPlus1: srd.backgrounds[0].abilityOptions[1] ?? null, bonusChoice: sp.bonusChoice?.from.slice(0, sp.bonusChoice.choose) ?? [],
          speciesFeat: sp.featChoice ? 'skilled' : null, base: { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 }, featAbility: { background: 'wis', species: 'int', lineage: 'wis' } });
        for (const c of [...cls.choices, ...(cls.subclass?.choices ?? [])]) if (c.kind !== 'expertise') d.classChoices[c.id] = c.kind === 'text' ? ['Something'] : (c.options ?? []).slice(0, c.count).map((o) => o.name);
        for (const c of [...sp.traitChoices, ...(sp.subraces[0]?.traitChoices ?? [])]) d.traitChoices[c.id] = (c.options ?? []).slice(0, c.count).map((o) => o.name);
        d = autofill(d);
        const left = steps(d).flatMap((s) => stepIssues(d, s));
        expect([ed, cls.id, sp.id, left]).toEqual([ed, cls.id, sp.id, []]);
        const c = buildCharacter(d);
        expect(c.hp.max).toBeGreaterThan(0);
        expect(c.ac).toBeGreaterThanOrEqual(10);
      }
    }
  });
});

describe('2024 gaps: invocations, masteries, lineage ability', () => {
  it('a 2024 wizard writes 6 spells in the spellbook and prepares 4 of them', () => {
    const srd = SRD['2024'];
    const sage = srd.backgrounds.find((b) => b.id === 'sage')!;
    const d = autofill(draft('2024', { classId: 'wizard', speciesId: 'dwarf', backgroundId: 'sage', bgPlus2: sage.abilityOptions[1], bgPlus1: sage.abilityOptions[0],
      base: { str: 8, dex: 14, con: 13, int: 15, wis: 12, cha: 10 }, featAbility: { background: 'int' } }));
    const groups = spellGroups(d).filter((g) => g.key.startsWith('class-'));
    expect(groups.map((g) => [g.key, g.count])).toEqual([['class-cantrips', 3], ['class-spellbook', 6], ['class-prepared', 4]]);
    expect(stepIssues(d, 'spells')).toEqual([]);
    const level1 = buildCharacter(d).spells.filter((s) => s.level === 1 && s.source === 'Wizard');
    expect(level1).toHaveLength(6);
    expect(level1.filter((s) => s.prepared)).toHaveLength(4);
  });
  it('a 2024 warlock picks a real invocation at level 1', () => {
    const ch = SRD['2024'].classes.find((c) => c.id === 'warlock')!.choices.find((x) => x.id === 'invocation')!;
    expect(ch.kind).toBe('option');
    expect(ch.options!.map((o) => o.name)).toEqual(['Armor of Shadows', 'Eldritch Mind', 'Pact of the Blade', 'Pact of the Chain', 'Pact of the Tome']);
  });
  it('paladins, rangers and rogues know two weapon masteries', () => {
    for (const id of ['paladin', 'ranger', 'rogue']) expect(SRD['2024'].classes.find((c) => c.id === id)!.masteries).toBe(2);
  });
  it('lineage spells use the chosen ability', () => {
    const srd = SRD['2024'];
    const fighter = srd.classes.find((c) => c.id === 'fighter')!;
    let d = draft('2024', { classId: 'fighter', speciesId: 'elf', subraceId: srd.species.find((s) => s.id === 'elf')!.subraces[1].id, backgroundId: srd.backgrounds[0].id,
      bgPlus2: srd.backgrounds[0].abilityOptions[0], bgPlus1: srd.backgrounds[0].abilityOptions[1], base: { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 },
      featAbility: { background: 'wis', lineage: 'wis' }, classChoices: { [fighter.choices[0].id]: [fighter.choices[0].options![0].name] } });
    expect(lineageCasting(d)).toBe(true);
    d = autofill(d);
    const c = buildCharacter(d);
    const cantrip = c.spells.find((s) => s.srdId === 'prestidigitation')!;
    expect(cantrip.ability).toBe('wis');
    expect(cantrip.source).toBe('Elf');
    expect(c.spellcasting.ability).toBe('wis');
  });
});

describe('Skilled', () => {
  it('takes any mix of three skills and tools, without what the character already has', () => {
    let d = autofill(draft('2024', { classId: 'rogue', speciesId: 'human', backgroundId: 'criminal', bgPlus2: 'dex', bgPlus1: 'con', speciesFeat: 'skilled',
      base: { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 } }));
    const { key, ask } = askers(d).find((x) => x.key === 'species')!;
    const ch = ask.picks!.choices[0];
    const options = askedOptions(draftSheet(d), ask, noAnswers(), ch, askTaken(d, key));
    expect(options).toEqual(expect.arrayContaining(["Smith's Tools", 'Drum', 'Disguise Kit', 'Playing Cards']));
    expect(options).not.toContain("Thieves' Tools");
    expect(options).not.toContain('Stealth');
    const skill = options[0];
    d = cleanDraft({ ...d, asked: { species: { ...noAnswers(), choices: { skilled: [skill, 'Stealth', 'Drum', "Smith's Tools"] } } } });
    expect(d.asked!.species.choices.skilled).toEqual([skill, 'Drum', "Smith's Tools"]);
    expect(stepIssues(d, 'proficiencies')).toEqual([]);
    const c = buildCharacter(d);
    expect(c.profSources!["tool:Smith's Tools"]).toEqual(['Skilled (origin feat)']);
    expect(c.skills[ch.options!.find((o) => o.name === skill)!.skill!]).toBeGreaterThan(0);
    expect(c.otherProfs).toContain('Drum');
  });
});

it('the 2024 Soldier picks a gaming set', () => {
  const d = autofill(draft('2024', { classId: 'fighter', speciesId: 'orc', backgroundId: 'soldier' }));
  expect(proficiencyGroups(d).find((g) => g.key === 'bg-tools')!.options).toEqual(['Dice', 'Dragonchess', 'Playing Cards', 'Three-Dragon Ante']);
  expect(buildCharacter(d).profSources!['tool:Dice']).toEqual(['Soldier (background)']);
});
