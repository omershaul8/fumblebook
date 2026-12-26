import { afterEach, describe, expect, it } from 'vitest';
import guide from '../../docs/book-format.md?raw';
import template from '../data/template-book.json';
import { bookFileText, checkEntry, KINDS, readBookFile, type Kind, type Raw } from './bookFile';
import { askers, askTaken, featNeed, speciesFeats, buildCharacter, cleanDraft, draftSheet, equipmentGroups, finalScores, firstSubclasses, groupOptions, newDraft, proficiencyGroups, spellGroupOptions, spellGroups, stepIssues, steps, type Draft } from './creation';
import { defenseList } from './defenses';
import { findMonsters } from './followers';
import { sometimes } from './effects';
import { askedExpertise, askedOptions, askedSpellOptions, cleanAnswers, noAnswers, openPicks, type Asking, type FeatAnswers, type Taken } from './featPicks';
import { featPickIssues, lessonAsk, newFeatPick, removeOriginFeat } from './originFeat';
import { invocationList } from './invocations';
import { addSrdItem, catalog } from './items';
import {
  applyLevelUp, cleanLevelDraft, levelAskers, optionTaken, asiDue, canLevelUp, classOptions, multiclassNeed, pickMissedLessons, choiceOptions, epicBoonDue, expertiseCount, expertiseOptions, featOptions, invocationCount, levelChoices, levelInvocationOptions, levelSpellGroups, levelStepIssues, masteryGain, masteryOptions,
  missingBooks, newLevelDraft, repairLevels, spellGroupOptions as lvOptions, subclassChoices, type LevelDraft,
} from './levelup';
import { applyBooks, booksFromBackup, crossNotes, mergeBooks } from './library';
import { attackDamage, initiative, itemBonus, saveBonus } from './rules';
import { findSpells } from './spells';
import { BASE_SRD, SRD } from './srd';
import { ITEM_KINDS, type Character, type Edition } from './types';

const book = (over: Raw, rules = '2024') => readBookFile(JSON.stringify({ format: 'palimpsest-data', version: 1, sources: [{ id: 'T', name: 'Test', rules }], ...over }));
const use = (file: ReturnType<typeof readBookFile>) => { const b = mergeBooks([], file, (e) => !e.errors.length, () => true); applyBooks(b); return b; };
const tide = () => use(readBookFile(JSON.stringify(template)));
afterEach(() => applyBooks([]));

function create(over: Partial<Draft>, edition: Edition = '2024'): Character {
  let d: Draft = { ...newDraft(edition), name: 'Mira', bgPlus2: 'wis', bgPlus1: 'con', method: 'standard', base: { str: 10, dex: 13, con: 14, int: 8, wis: 15, cha: 12 }, ...over };
  for (let pass = 0; pass < 3; pass++) {
    d = cleanDraft(d);
    for (const g of proficiencyGroups(d)) d = { ...d, picks: { ...d.picks, [g.key]: groupOptions(d, g).slice(0, g.count) } };
    for (const { key, group } of equipmentGroups(d)) d = { ...d, equipment: { ...d.equipment, [key]: { option: 0, picks: group.options[0].picks.map((p) => p.from.slice(0, p.count)) } } };
    for (const g of spellGroups(d)) d = { ...d, spellPicks: { ...d.spellPicks, [g.key]: spellGroupOptions(d, g).slice(0, g.count) } };
  }
  expect(steps(d).flatMap((s) => stepIssues(d, s))).toEqual([]);
  return buildCharacter(d);
}
function climb(start: Character, to: number, sub?: string): Character {
  let c = start;
  while (c.classes[0].level < to) {
    const d: LevelDraft = newLevelDraft(c);
    d.subclassId = (subclassChoices(c, d).find((s) => s.name === sub) ?? subclassChoices(c, d)[0])?.id ?? null;
    for (const ch of levelChoices(c, d)) d.choices[ch.id] = ch.kind === 'text' ? ['x'] : choiceOptions(c, ch).slice(0, ch.count);
    d.expertise = expertiseOptions(c, d).slice(0, expertiseCount(c, d));
    for (let k = 0; k < invocationCount(c, d); k++) d.invocations.push(levelInvocationOptions(c, d).find((x) => !d.invocations.includes(x.name))!.name);
    d.masteries = masteryOptions(c, d).slice(0, masteryGain(c, d)).map((w) => w.id);
    if (asiDue(c, d)) {
      const boon = epicBoonDue(c, d) ? featOptions(c, d).find((f) => f.ok && f.feat.type === 'epic-boon')!.feat : null;
      d.asi = boon ? { mode: 'feat', abilities: [], featId: boon.id, answers: { ...noAnswers(), raise: [boon.increase[0]] } } : { mode: 'split', abilities: ['str', 'dex'], featId: null };
    }
    for (const g of levelSpellGroups(c, d)) d.spells[g.key] = lvOptions(c, d, g).slice(0, g.count);
    expect([c.classes[0].level + 1, levelStepIssues(c, d, 'review')]).toEqual([c.classes[0].level + 1, []]);
    c = applyLevelUp(c, d);
  }
  return c;
}
const names = (c: Character) => c.features.map((f) => f.name);
const spellNames = (c: Character) => c.spells.map((s) => s.name);

describe('reading a book file', () => {
  it('the template has no mistakes and nothing the app can’t use', () => {
    const f = readBookFile(JSON.stringify(template));
    expect(f.notes).toEqual([]);
    expect(f.books.map((b) => [b.id, b.name, b.rules, b.notes])).toEqual([['TIDE', 'Tidewrack Coast', '2024', []]]);
    expect(f.books[0].entries.filter((e) => e.errors.length || e.notes.length)).toEqual([]);
    const books = mergeBooks([], f, () => true, () => true);
    const notes = crossNotes(books, ['TIDE']);
    expect(f.books[0].entries.flatMap((e) => notes('TIDE', e.kind, e.raw.id))).toEqual([]);
  });
  it('says plainly what is wrong with a file', () => {
    expect(() => readBookFile('{ "format": "palimpsest-data", }')).toThrow(/isn’t valid JSON/);
    expect(() => readBookFile('[]')).toThrow(/starts with \{/);
    expect(() => readBookFile('{"app":"fumblebook","characters":[]}')).toThrow(/character backup/);
    expect(() => readBookFile('{"app":"palimpsest","characters":[]}')).toThrow(/character backup/);
    expect(() => readBookFile('{"format":"palimpsest-data","version":2}')).toThrow(/version 1/);
    expect(() => book({ spells: {} })).toThrow(/“spells” should be a list/);
    expect(() => book({ spells: [] })).toThrow(/nothing in this file/);
  });
  it('checks each entry on its own', () => {
    const good = template.items[0] as Raw;
    const bad = { ...good, id: 'storm-harpoon', name: 'Storm Harpoon', weapon: { ...good.weapon, damage: '2d' } };
    expect(checkEntry('items', bad).errors).toEqual(['weapon: damage should be a dice amount such as "1d8", not "2d".']);
    const { level: _l, ...spell } = template.spells[0] as Raw;
    expect(checkEntry('spells', spell).errors).toEqual(['level is missing (a whole number from 0 to 9).']);
    expect(checkEntry('spells', { ...template.spells[0], lvl: 3 }).notes[0]).toMatch(/“lvl” isn’t a field/);
    expect(checkEntry('spells', null).errors).toHaveLength(1);
    expect(checkEntry('subclasses', { id: 'x', name: 'X', source: 'T', class: 'wizard', features: [{ level: 3, name: 'A', text: '', gives: { skills: ['swimming'] } }] }).errors[0]).toMatch(/features 1: gives: skills 1 should be a skill/);
  });
  it('flags the same id twice, and unknown sources get their own book', () => {
    const f = readBookFile(JSON.stringify({ format: 'palimpsest-data', version: 1, spells: [{ ...template.spells[0], source: 'XGE' }, { ...template.spells[0], source: 'XGE' }, { ...template.spells[1], source: 'MINE' }] }));
    expect(f.books.map((b) => [b.name, b.rules])).toEqual([['Xanathar\'s Guide to Everything', '2014'], ['MINE', 'both']]);
    expect(f.books[0].entries[1].errors[0]).toMatch(/Another spell in this source/);
    expect(f.books[1].notes[0]).toMatch(/isn’t described/);
  });
});

describe('books in the app', () => {
  it('join the free rules with their source, only for their edition, and leave when switched off', () => {
    const b = tide();
    expect(SRD['2024'].spells.find((s) => s.name === 'Brine Lash')).toMatchObject({ id: 'TIDE:brine-lash', book: 'TIDE', classes: ['TIDE:tidecaller', 'druid', 'sorcerer'] });
    expect(SRD['2014']).toBe(BASE_SRD['2014']);
    expect(catalog(SRD['2024']).find((x) => x.name === 'Pearl of Breath')).toMatchObject({ group: 'magic', book: 'TIDE' });
    expect(findMonsters('2024', { q: 'lantern eel' })).toHaveLength(1);
    expect(invocationList('2024').some((x) => x.name === 'Whispers of the Deep')).toBe(true);
    expect(SRD['2024'].classes.find((c) => c.id === 'fighter')!.choices[0].options!.some((o) => o.name === 'Boarding Style')).toBe(true);
    applyBooks(b.map((x) => ({ ...x, on: false })));
    expect(SRD['2024'].spells.some((s) => s.name === 'Brine Lash')).toBe(false);
    expect(BASE_SRD['2024'].spells).toHaveLength(SRD['2024'].spells.length);
  });
  it('a class, species and background from a book make a character that reaches level 20', () => {
    const b = tide();
    const c = create({ classId: 'TIDE:tidecaller', speciesId: 'TIDE:shorefolk', subraceId: 'TIDE:shorefolk/reefborn', backgroundId: 'TIDE:reef-diver', featAbility: { lineage: 'wis' }, traitChoices: { size: ['Size: Small'] }, classChoices: { 'tidecaller-sea-chant-1': ['Hauling Chant'] } });
    expect(c).toMatchObject({ species: 'Shorefolk', background: 'Reef Diver', speed: 30 });
    expect(c.hp.max).toBe(8 + 2);
    expect(initiative(c)).toBe(1 + 1); // DEX 13 and Sea Legs
    expect(c.features.find((f) => f.name === 'Pull of the Moon')).toMatchObject({ usesMax: 3, recharge: 'long' });
    expect(names(c)).toContain('Sea Chant: Hauling Chant');
    expect(names(c)).toContain('Sea Legs');
    expect(defenseList(c).map((d) => d.name)).toEqual(['Cold']);
    expect(spellNames(c)).toContain('Light');
    expect(c.items.map((i) => i.name)).toContain('Coral Blade');
    expect(c.attacks.map((a) => a.name)).toContain('Coral Blade');
    expect(Object.keys(c.profSources!)).toEqual(expect.arrayContaining(['armor:Light Armor', 'weapon:Simple Weapons', 'weapon:Trident']));
    const top = climb(c, 20, 'Wrecker’s Choir');
    expect(top.features.filter((f) => f.name.startsWith('Sea Chant: '))).toHaveLength(3);
    expect(top.features.find((f) => f.name === 'Undertow')).toMatchObject({ usesMax: 4, recharge: 'short' });
    expect(top.spellcasting.slots.map((s) => s.max)).toEqual([4, 3, 3, 3, 3, 2, 2, 1, 1]);
    expect(spellNames(top)).toEqual(expect.arrayContaining(['Brine Lash', 'Fog Cloud', 'Sleet Storm', 'Misty Step']));
    expect(top.skills.intimidation).toBe(1);
    expect(top.classes[0]).toMatchObject({ subclass: "Wrecker's Choir", subclassId: 'TIDE:wreckers-choir' });
    expect(repairLevels(top)).toBe(top);
    // Switched off: the sheet stays whole, it just can't level.
    const five = climb(c, 5);
    applyBooks(b.map((x) => ({ ...x, on: false })));
    expect(repairLevels(five)).toEqual(five);
    expect(five.features.find((f) => f.name === 'Undertow')!.usesMax).toBe(2);
    expect(canLevelUp(five)).toBe(false);
    expect(missingBooks(five)).toEqual([{ name: 'Tidecaller', book: 'TIDE' }]);
  });
  it('a book subclass joins a built-in class', () => {
    tide();
    const druid = create({ classId: 'druid', speciesId: 'TIDE:shorefolk', subraceId: 'TIDE:shorefolk/cliffborn', backgroundId: 'sage', bgPlus2: 'wis', bgPlus1: 'int', featAbility: { background: 'wis' }, traitChoices: { size: ['Size: Medium'] }, classChoices: { 'primal-order': ['Magician'] } });
    expect(druid.speed).toBe(35);
    expect(druid.hp.max).toBe(8 + 2 + 1);
    const c = climb(druid, 6, 'Circle of the Tides');
    expect(c.hp.max).toBe(11 + 5 * (5 + 2 + 1));
    expect(spellNames(c)).toEqual(expect.arrayContaining(['Drowning Bell', 'Water Breathing']));
    expect(defenseList(c).map((d) => d.source)).toEqual(['Tidal Shelter (Circle of the Tides)']);
    applyBooks([]);
    expect(missingBooks(c)).toEqual([{ name: 'Circle of the Tides', book: 'TIDE' }]);
    expect(canLevelUp(c)).toBe(false);
  });
  it('magic items bring their bonuses, charges and text; packs unpack', () => {
    tide();
    let c = create({ classId: 'fighter', speciesId: 'orc', backgroundId: 'soldier', bgPlus2: 'str', bgPlus1: 'con', classChoices: { 'fighting-style': ['Boarding Style'] } });
    c = addSrdItem(c, SRD['2024'], 'TIDE:pearl-of-breath');
    const pearl = c.items.find((i) => i.name === 'Pearl of Breath')!;
    expect(pearl).toMatchObject({ rarity: 'uncommon', requiresAttunement: true, charges: { max: 3, regain: '1d3', when: 'dawn' }, description: expect.stringContaining('breathe') });
    const before = saveBonus(c, 'con');
    pearl.equipped = true; pearl.attuned = true;
    expect(saveBonus(c, 'con')).toBe(before + 1);
    expect(addSrdItem(c, SRD['2024'], 'TIDE:divers-pack').items.find((i) => i.name === 'Waterskin')!.qty).toBeGreaterThanOrEqual(2);
  });
  it('2014: a domain picked at level 1, a third caster, a patron list and a class of the same name', () => {
    const f = (level: number, name: string, more: Raw = {}) => ({ level, name, text: `${name}.`, ...more });
    const b = book({
      classes: [{ id: 'wizard', name: 'Wizard', source: 'T', hitDie: 6, saves: ['int', 'wis'], skills: { choose: 2, from: ['arcana', 'history', 'insight'] }, weapons: ['dagger'], spellcasting: { ability: 'int', slots: 'full', cantrips: Array(20).fill(3), prepared: 'ability + level', spellbook: { start: 6, perLevel: 2 } }, subclassLevel: 2, features: [f(1, 'Arcane Recovery', { uses: { max: 1, recharge: 'long rest' } })] }],
      subclasses: [
        { id: 'harbor', name: 'Harbor Domain', source: 'T', class: 'cleric', spells: [{ level: 1, spell: 'fog-cloud' }, { level: 3, spell: 'gust-of-wind' }], features: [f(1, 'Harbor Watch', { gives: { armor: ['heavy'], hpPerLevel: 1, skills: { choose: 1, from: ['perception', 'survival'] } } }), f(2, 'Safe Anchorage')] },
        { id: 'spellblade', name: 'Spellblade', source: 'T', class: 'fighter', spellcasting: { ability: 'int', slots: 'third', list: 'wizard', cantrips: [...Array(9).fill(2), ...Array(11).fill(3)], known: [0, 0, 3, 4, 4, 4, 5, 6, 6, 7, 8, 8, 9, 10, 10, 11, 11, 11, 12, 13] }, features: [f(3, 'Bound Blade')] },
        { id: 'deep', name: 'The Deep', source: 'T', class: 'warlock', spells: [{ level: 1, spell: 'fog-cloud' }], features: [f(1, 'Dark Water')] },
      ],
    }, '2014');
    expect(b.books[0].entries.flatMap((e) => [...e.errors, ...e.notes])).toEqual([]);
    use(b);
    const base = { speciesId: 'human', backgroundId: 'acolyte' };
    const d = { ...newDraft('2014'), classId: 'cleric' };
    expect(firstSubclasses(d).map((s) => s.name)).toEqual(['Life', 'Harbor Domain']);
    expect(stepIssues(d, 'class')).toContain('Choose a subclass.');
    const cleric = create({ ...base, classId: 'cleric', subclassId: 'T:harbor', classChoices: { 'harbor-harbor-watch-skills-1': ['Survival'] } }, '2014');
    expect(cleric.classes[0]).toMatchObject({ subclass: 'Harbor Domain', subclassId: 'T:harbor' });
    expect(cleric.hp.max).toBe(8 + 2 + 1);
    expect(cleric.skills.survival).toBe(1);
    expect(Object.keys(cleric.profSources!)).toContain('armor:Heavy Armor');
    expect(spellNames(cleric)).toContain('Fog Cloud');
    expect(spellNames(climb(cleric, 3))).toContain('Gust of Wind');

    const knight = climb(create({ ...base, classId: 'fighter', classChoices: { 'fighter-fighting-style': ['Defense'] } }, '2014'), 7, 'Spellblade');
    expect(knight.spellcasting).toMatchObject({ ability: 'int' });
    expect(knight.spellcasting.slots.map((s) => s.max).slice(0, 3)).toEqual([4, 2, 0]);
    expect(knight.spells.filter((s) => s.level === 0)).toHaveLength(2);
    expect(knight.spells.filter((s) => s.level > 0)).toHaveLength(5);

    const patron = create({ ...base, classId: 'warlock', subclassId: 'T:deep' }, '2014');
    expect(names(patron)).toContain('Dark Water');
    expect(findSpells(SRD['2014'], patron, { q: 'fog cloud', level: null, mineOnly: true })).toHaveLength(1);

    const wizard = climb(create({ ...base, classId: 'T:wizard' }, '2014'), 3);
    expect(wizard.spells.filter((s) => s.level > 0)).toHaveLength(10);
    expect(wizard.features.find((x) => x.name === 'Arcane Recovery')!.usesMax).toBe(1);
  });
  it('points out what can’t be found, and adds to or replaces a book', () => {
    const one = book({ subclasses: [{ id: 's', name: 'S', source: 'T', class: 'artificer', features: [] }], spells: [{ ...template.spells[0], source: 'T', classes: ['wizard'] }] });
    const have = mergeBooks([], one, () => true, () => true);
    expect(crossNotes(have, ['T'])('T', 'subclasses', 's')[0]).toMatch(/no 2024 class “artificer”/);
    const two = book({ spells: [{ ...template.spells[1], source: 'T', classes: ['wizard'] }] });
    expect(mergeBooks(have, two, () => true, () => false)[0].entries.spells).toHaveLength(2);
    expect(mergeBooks(have, two, () => true, () => true)[0].entries).toEqual({ spells: [expect.objectContaining({ name: 'Drowning Bell' })] });
    expect(booksFromBackup(JSON.parse(JSON.stringify(have)))).toEqual([expect.objectContaining({ id: 'T', on: true, entries: have[0].entries })]);
  });
});

describe('around the books', () => {
  it('a half-made character from a switched-off book just asks for the choice again', () => {
    const b = tide();
    const d = { ...newDraft('2024'), name: 'X', classId: 'TIDE:tidecaller', speciesId: 'TIDE:shorefolk', subraceId: 'TIDE:shorefolk/reefborn', backgroundId: 'TIDE:reef-diver' };
    applyBooks(b.map((x) => ({ ...x, on: false })));
    expect(stepIssues(cleanDraft(d), 'class')).toContain('Choose a class.');
    expect(steps(d).flatMap((s) => stepIssues(d, s)).length).toBeGreaterThan(2);
  });
  it('every example in the format guide passes the check', () => {
    const blocks = [...guide.matchAll(/```json\n([\s\S]*?)```/g)].map((m) => m[1]).filter((t) => t.startsWith('{')).map((t) => JSON.parse(t) as Raw).filter((r) => r.id);
    const kindOf = (r: Raw): Kind => (r.hitDie ? 'classes' : r.features ? 'subclasses' : r.creatureType ? 'species' : r.scores ? 'creatures' : r.abilityScores ? 'backgrounds' : r.castingTime ? 'spells' : r.category ? 'feats' : ITEM_KINDS.includes(r.kind) ? 'items' : 'options');
    expect(blocks.length).toBeGreaterThan(10);
    for (const r of blocks) expect([r.id, checkEntry(kindOf(r), r).errors, checkEntry(kindOf(r), r).notes]).toEqual([r.id, [], []]);
  });
  it('odd files are refused or skipped, never crash', () => {
    for (const kind of KINDS) for (const v of [null, 5, 'x', [], {}, { id: 'a', name: 'A', source: 'T' }, { id: 1, name: {}, source: [], features: [null], traits: 'x', gives: 3 }]) expect(checkEntry(kind, v).errors.length).toBeGreaterThan(0);
    const f = book({ spells: [null, { source: 'T' }, { ...template.spells[0], source: 'T' }] });
    expect(use(f)[0].entries.spells).toHaveLength(1);
    expect(booksFromBackup([null, { id: 'x' }, 7])).toEqual([]);
    expect(readBookFile(bookFileText({ credits: ['c'], books: readBookFile(JSON.stringify(template)).books })).books[0].entries).toHaveLength(24);
  });
});

describe('book gaps (v1.107)', () => {
  const FEATS = [
    { id: 'harbor-scholar', name: 'Harbor Scholar', source: 'T', category: 'origin', text: 'x', abilityIncrease: { choose: 2, from: ['str', 'int', 'wis'] },
      gives: { skills: { choose: 1, from: ['history', 'survival'] }, languages: 1, expertise: 1, cantrips: { choose: 1, list: 'wizard' }, spells: { choose: 1, list: 'wizard' } },
      choose: { count: 1, label: 'Trade', from: [{ name: 'Rigger', text: 'You climb.', gives: { hpPerLevel: 1 } }, { name: 'Cook', text: 'You cook.' }] } },
    { id: 'sea-sage', name: 'Sea Sage', source: 'T', category: 'general', text: 'x', requires: { level: 4 }, abilityIncrease: { choose: 1, from: ['int', 'wis'] }, gives: { spells: { choose: 1, list: 'wizard', level: 2 }, skills: { choose: 1, from: ['nature', 'survival'] } } },
    { id: 'giant-blood', name: 'Giant Blood', source: 'T', category: 'general', text: 'x', requires: { level: 4 }, abilityIncrease: { choose: 1, from: ['str', 'con'], amount: 2 } },
  ];
  const load = (more: Raw = {}, rules = '2024') => {
    const b = book({ feats: FEATS, backgrounds: [{ id: 'clerk', name: 'Port Clerk', source: 'T', abilityScores: ['str', 'dex', 'con'], feat: 'harbor-scholar', skills: ['history', 'insight'], equipment: [[{ items: [{ item: 'clerk-pack' }] }]] }],
      items: [{ id: 'clerk-pack', name: 'Clerk’s Pack', source: 'T', kind: 'gear', contents: [{ item: 'torch', qty: 3 }, { item: 'backpack' }] }], ...more }, rules);
    expect(b.books[0].entries.flatMap((e) => [...e.errors, ...e.notes])).toEqual([]);
    return use(b);
  };
  const clerk = (): Draft => ({ ...newDraft('2024'), name: 'Mira', classId: 'fighter', speciesId: 'orc', backgroundId: 'T:clerk', bgPlus2: 'dex', bgPlus1: 'con', method: 'standard', base: { str: 13, dex: 15, con: 14, int: 12, wis: 10, cha: 8 }, classChoices: { 'fighting-style': ['Defense'] } });

  it('the check screen has nothing to say about them', () => {
    const books = load();
    const notes = crossNotes(books, ['T']);
    expect(['harbor-scholar', 'sea-sage', 'giant-blood'].flatMap((id) => notes('T', 'feats', id))).toEqual([]);
  });
  it('the creator asks for everything an origin feat lets you pick, and unpacks a book’s equipment pack', () => {
    load();
    const d = clerk();
    const ask = askers(d)[0];
    expect(ask.key).toBe('background');
    expect(stepIssues(d, 'background')).toEqual(['Pick 2 scores the feat raises.']);
    const open = stepIssues(d, 'proficiencies').join(' ');
    for (const x of ['Harbor Scholar: skills: pick 1', 'languages: pick 1', 'Trade: pick 1', 'Expertise', 'Wizard cantrips: pick 1', 'Wizard spells: pick 1', 'spellcasting ability']) expect(open).toContain(x);
    const [skills, languages, trade] = ask.ask.picks!.choices.map((c) => c.id);
    const [cantrip, spell] = ask.ask.picks!.spells.map((p) => p.key);
    // History comes from the background already.
    expect(askedOptions(draftSheet(d), ask.ask, noAnswers(), ask.ask.picks!.choices[0], askTaken(d, 'background'))).toEqual(['Survival']);
    const c = create({ ...d, asked: { background: { raise: ['str', 'int'], ability: 'int', choices: { [skills]: ['Survival'], [languages]: ['Elvish'], [trade]: ['Rigger'] }, expertise: ['survival'], spells: { [cantrip]: ['light'], [spell]: ['shield'] } } } });
    expect(c.abilities).toMatchObject({ str: 14, dex: 17, con: 15, int: 13, wis: 10 });
    expect(c.skills.survival).toBe(2);
    expect(Object.keys(c.profSources!)).toContain('language:Elvish');
    expect(names(c)).toContain('Trade: Rigger');
    expect(c.hp.max).toBe(10 + 2 + 1);
    expect(c.spells.map((s) => [s.name, s.source, s.ability])).toEqual([['Light', 'Harbor Scholar', 'int'], ['Shield', 'Harbor Scholar', 'int']]);
    expect(c.spellcasting.ability).toBe('int');
    expect(c.items.find((i) => i.name === 'Torch')!.qty).toBe(13); // 10 from the fighter's pack
    expect(c.items.some((i) => i.name === 'Clerk’s Pack')).toBe(false);
  });
  it('answers that no longer fit are dropped with the background', () => {
    load();
    const d = cleanDraft({ ...clerk(), asked: { background: { ...noAnswers(), raise: ['str', 'cha'] } } });
    expect(d.asked!.background.raise).toEqual(['str']);
    expect(cleanDraft({ ...d, backgroundId: 'sage' }).asked).toEqual({});
  });
  it('Level up asks for the picks of a feat and raises by the right amount', () => {
    load();
    const c = climb(create({ classId: 'fighter', speciesId: 'orc', backgroundId: 'soldier', bgPlus2: 'str', bgPlus1: 'con', classChoices: { 'fighting-style': ['Defense'] } }), 3);
    const feat = SRD['2024'].levelFeats.find((f) => f.id === 'T:sea-sage')!;
    const d: LevelDraft = { ...newLevelDraft(c), asi: { mode: 'feat', abilities: [], featId: feat.id, answers: noAnswers() } };
    expect(levelStepIssues(c, d, 'asi')).toHaveLength(3);
    const pick = feat.picks!;
    d.asi.answers = { ...noAnswers(), raise: ['wis'], choices: { [pick.choices[0].id]: ['Nature'] }, spells: { [pick.spells[0].key]: ['misty-step'] } };
    expect(levelStepIssues(c, d, 'asi')).toEqual([]);
    const n = applyLevelUp(c, d);
    expect(n.abilities.wis).toBe(c.abilities.wis + 1);
    expect(n.skills.nature).toBe(1);
    // Cast with the score it raised, so the ability isn't asked for.
    expect(n.spells.find((s) => s.name === 'Misty Step')).toMatchObject({ source: 'Sea Sage', ability: 'wis' });
    const big: LevelDraft = { ...newLevelDraft(c), asi: { mode: 'feat', abilities: [], featId: 'T:giant-blood', answers: { ...noAnswers(), raise: ['con'] } } };
    const g = applyLevelUp(c, big);
    expect(g.abilities.con).toBe(c.abilities.con + 2);
    expect(g.hp.max - c.hp.max).toBe(6 + 2 + 1 + 3); // CON 15 → 17: +1 now and for 3 earlier levels
  });
  it('Lessons of the First Ones asks for a book feat’s picks and takes them all off again', () => {
    load();
    const c = create({ classId: 'warlock', speciesId: 'orc', backgroundId: 'soldier', bgPlus2: 'str', bgPlus1: 'con', classChoices: { invocation: ['Pact of the Blade'] } });
    const inv = { ...c.features[0], id: 'inv', name: 'Eldritch Invocation: Lessons of the First Ones' };
    c.features.push(inv);
    const p = { ...newFeatPick('T:harbor-scholar'), answers: noAnswers() };
    const ask = lessonAsk(c, p)!;
    expect(featPickIssues(c, p).length).toBeGreaterThan(4);
    p.answers = { ...noAnswers(), ability: 'cha', raise: ['int', 'wis'], choices: Object.fromEntries(ask.picks!.choices.map((ch) => [ch.id, [askedOptions(c, ask, noAnswers(), ch)[0]]])), expertise: ['history'], spells: Object.fromEntries(ask.picks!.spells.map((s) => [s.key, askedSpellOptions(c, ask, noAnswers(), s).slice(0, 1)])) };
    expect(featPickIssues(c, p)).toEqual([]);
    const n = pickMissedLessons(c, inv.id, p);
    expect(n.skills.history).toBe(2);
    expect(n.spells).toHaveLength(c.spells.length + 2);
    expect(n.hp.max).toBe(c.hp.max + 1);
    expect([n.abilities.int, n.abilities.wis]).toEqual([c.abilities.int + 1, c.abilities.wis + 1]);
    const back = removeOriginFeat(n, n.features.find((f) => f.id === inv.id)!);
    expect(back.abilities).toEqual(c.abilities);
    expect(back.skills).toEqual(c.skills);
    expect(back.spells.map((s) => s.name)).toEqual(c.spells.map((s) => s.name));
    expect(back.features).toHaveLength(c.features.length);
    expect(back.hp.max).toBe(c.hp.max);
    expect(back.profSources).toEqual(c.profSources);
  });
  it('2014: a feat from a species raises scores too, and a book’s own Skilled asks once', () => {
    load({ species: [{ id: 'folk', name: 'Folk', source: 'T', size: ['Medium'], speed: 30, languages: ['Common'], gives: { feat: 'origin', cantrips: { choose: 2, list: 'wizard' } }, traits: [{ name: 'Curious', text: 'x', gives: { skills: { choose: 1, from: ['arcana', 'nature'] } } }] }],
      feats: [...FEATS, { id: 'skilled', name: 'Skilled', source: 'T', text: 'x', gives: { skills: { choose: 3, from: ['arcana', 'nature', 'stealth', 'survival', 'athletics'] } } }], backgrounds: [], items: [] }, '2014');
    const base: Draft = { ...newDraft('2014'), classId: 'fighter', speciesId: 'T:folk', backgroundId: 'acolyte', speciesFeat: 'T:giant-blood', asked: { species: { ...noAnswers(), raise: ['con'] } } };
    expect(finalScores({ ...base, base: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 } }).con).toBe(12);
    expect(spellGroups(base).find((g) => g.key === 'species-cantrip')!.count).toBe(2);
    expect(askers(base).map((x) => x.key)).toEqual(['species', 'trait-0']);
    expect(stepIssues(base, 'proficiencies').join(' ')).toContain('Curious: skills: pick 1');
    const skilled = { ...base, speciesFeat: 'T:skilled' };
    expect(proficiencyGroups(skilled).some((g) => g.key.startsWith('feat-skilled'))).toBe(false);
    expect(askers(skilled)[0].ask.picks!.choices[0].count).toBe(3);
  });
  it('bonuses that only count sometimes follow their switch', () => {
    load({ feats: [{ id: 'fury', name: 'Fury', source: 'T', category: 'origin', text: 'x', gives: { bonuses: [{ to: 'damage', amount: 2 }], when: 'while angry' } }], backgrounds: [{ id: 'b', name: 'B', source: 'T', abilityScores: ['str', 'dex', 'con'], feat: 'fury', skills: ['history', 'insight'] }], items: [] });
    const c = create({ classId: 'fighter', speciesId: 'orc', backgroundId: 'T:b', bgPlus2: 'str', bgPlus1: 'con', classChoices: { 'fighting-style': ['Defense'] } });
    expect(sometimes(c).map((f) => [f.name, f.when])).toEqual([['Fury', 'while angry']]);
    const id = c.attacks[0].id;
    const off = attackDamage(c, id);
    c.features.find((f) => f.name === 'Fury')!.on = true;
    expect(attackDamage(c, id)).not.toBe(off);
    expect(itemBonus(c, 'damage')).toBe(2);
  });
  it('multiclassing uses the numbers in the book', () => {
    load({ classes: [{ ...template.classes[0], id: 'strict', name: 'Strict', source: 'T', multiclass: { requires: { str: 15 }, requiresAny: { int: 11, wis: 11 } } }] });
    const cls = SRD['2024'].classes.find((x) => x.name === 'Strict')!;
    expect(multiclassNeed(cls)).toBe('STR 15, INT or WIS 11');
    const c = create({ classId: 'fighter', speciesId: 'orc', backgroundId: 'soldier', bgPlus2: 'str', bgPlus1: 'con', classChoices: { 'fighting-style': ['Defense'] } });
    const ok = (over: Partial<Character['abilities']>) => classOptions({ ...c, abilities: { ...c.abilities, str: 15, dex: 13, int: 8, wis: 8, ...over } }).find((o) => o.cls.id === cls.id)!.ok;
    expect([ok({ int: 11 }), ok({ wis: 11, str: 14 }), ok({})]).toEqual([true, false, false]);
    expect(multiclassNeed(SRD['2024'].classes.find((x) => x.id === 'paladin')!)).toBe('STR 13, CHA 13');
  });
});

describe('picks inside an option (v1.108)', () => {
  const STYLE = { id: 'reef-guard', name: 'Reef Guard', source: 'T', category: 'fighting-style', text: 'x', gives: { skills: { choose: 1, from: ['athletics', 'nature', 'survival'] }, expertise: 1, cantrips: { choose: 1, list: 'druid' } },
    choose: { count: 1, label: 'Watch', from: [{ name: 'Night watch', text: 'x', gives: { hpPerLevel: 1, tools: { choose: 1, from: ['Drum', 'Horn'] } } }, { name: 'Day watch', text: 'x' }] } };
  const TOUGH = { id: 'salted', name: 'Salted', source: 'T', category: 'general', text: 'x', abilityIncrease: { choose: 1, from: ['con', 'cha'] } };
  const FOLK = { id: 'folk', name: 'Folk', source: 'T', size: ['Medium'], speed: 30, traits: [{ name: 'Calling', text: 'x', choose: { count: 1, from: [{ name: 'Wanderer', text: 'x', gives: { languages: 1 } }, { name: 'Homebody', text: 'x' }] } }] };
  const load = (more: Raw = {}, rules = '2024') => { const f = book({ feats: [STYLE, TOUGH], species: [FOLK], ...more }, rules); expect(f.books[0].entries.flatMap((e) => [...e.errors, ...e.notes])).toEqual([]); return use(f); };
  const fill = (c: Character, ask: Asking, taken = undefined as Taken | undefined): FeatAnswers => {
    let a = { ...noAnswers(), raise: ask.increase?.slice(0, 1) ?? [], ability: 'wis' as const } as FeatAnswers;
    for (let i = 0; i < 4; i++) {
      for (const ch of openPicks(ask, a).choices) a = { ...a, choices: { ...a.choices, [ch.id]: askedOptions(c, ask, a, ch, taken).slice(0, ch.count) } };
      for (const p of openPicks(ask, a).spells) a = { ...a, spells: { ...a.spells, [p.key]: askedSpellOptions(c, ask, a, p, taken).slice(0, p.count) } };
      a = { ...a, expertise: askedExpertise(c, ask, a, taken).slice(0, openPicks(ask, a).expertise) };
    }
    return cleanAnswers(c, ask, a, taken, c.abilities);
  };
  const fighter = (): Partial<Draft> => ({ classId: 'fighter', speciesId: 'T:folk', backgroundId: 'soldier', bgPlus2: 'str', bgPlus1: 'con', classChoices: { 'fighting-style': ['Reef Guard'] }, traitChoices: { [SRD['2024'].species.find((s) => s.id === 'T:folk')!.traitChoices[0].id]: ['Wanderer'] } });

  it('the check screen no longer says to add them by hand', () => {
    const notes = crossNotes(load(), ['T']);
    expect([notes('T', 'feats', 'reef-guard'), notes('T', 'species', 'folk')]).toEqual([[], []]);
  });
  it('the creator asks for them, two deep, and puts them on the sheet', () => {
    load();
    let d: Draft = { ...newDraft('2024'), ...fighter() };
    expect(askers(d).map((x) => [x.ask.name, x.step])).toEqual([['Reef Guard', 'class'], ['Wanderer', 'species']]);
    const open = stepIssues(d, 'proficiencies').join(' ');
    for (const x of ['Reef Guard: skills: pick 1', 'Watch: pick 1', 'Druid cantrips: pick 1', 'spellcasting ability', 'Wanderer: languages: pick 1']) expect(open).toContain(x);
    for (const { key, ask } of askers(d)) d = { ...d, asked: { ...d.asked, [key]: fill(draftSheet(d), ask, askTaken(d, key)) } };
    // The Skills step's own languages are picked first come, first served in this test.
    const second = askers(d)[1];
    d.asked![second.key].choices = { [second.ask.picks!.choices[0].id]: ['Undercommon'] };
    const guard = d.asked![askers(d)[0].key];
    expect(Object.values(guard.choices).flat()).toEqual(expect.arrayContaining(['Night watch', 'Drum']));
    const c = create({ ...fighter(), asked: d.asked });
    expect(names(c)).toEqual(expect.arrayContaining(['Fighting Style: Reef Guard', 'Watch: Night watch', 'Wanderer']));
    expect(c.hp.max).toBe(10 + 2 + 1);
    expect(Object.keys(c.profSources!)).toContain('tool:Drum');
    expect(c.profSources!['language:Undercommon']).toEqual(['Wanderer']);
    expect(c.spells.map((s) => [s.level, s.source, s.ability])).toEqual([[0, 'Reef Guard', 'wis']]);
    expect(Object.values(c.skills)).toContain(2);
  });
  it('picking another option drops what was picked inside the old one', () => {
    load();
    let d: Draft = { ...newDraft('2024'), ...fighter() };
    const { key, ask } = askers(d)[0];
    const a = fill(draftSheet(d), ask);
    const watch = ask.picks!.choices.find((x) => x.label === 'Watch')!.id;
    d = cleanDraft({ ...d, asked: { [key]: { ...a, choices: { ...a.choices, [watch]: ['Day watch'] } } } });
    expect(Object.values(d.asked![key].choices).flat()).not.toContain('Drum');
    expect(cleanDraft({ ...d, classChoices: { 'fighting-style': ['Defense'] } }).asked![key]).toBeUndefined();
  });
  const CLASS = { ...template.classes[0], id: 'guide', name: 'Guide', source: 'T', spellcasting: undefined, features: [{ level: 1, name: 'Start', text: 'x' }, { level: 2, name: 'Path', text: 'x', choose: { count: 1, feats: 'fighting-style' } }, { level: 3, name: 'Gift', text: 'x', choose: { count: 1, feats: 'general' } }] };
  it('Level up asks for them, and a feat offered by a class feature raises its score', () => {
    load({ classes: [CLASS] });
    const start = create({ classId: 'T:guide', speciesId: 'orc', backgroundId: 'soldier', bgPlus2: 'str', bgPlus1: 'con' });
    let d: LevelDraft = newLevelDraft(start);
    const ch = levelChoices(start, d)[0];
    d = cleanLevelDraft(start, { ...d, choices: { [ch.id]: ['Reef Guard'] } });
    expect(levelStepIssues(start, d, 'features').join(' ')).toContain('Reef Guard: skills: pick 1');
    const { key, ask } = levelAskers(start, d)[0];
    d = cleanLevelDraft(start, { ...d, asked: { [key]: fill(start, ask, optionTaken(start, d, key)) } });
    expect(levelStepIssues(start, d, 'review')).toEqual([]);
    const two = applyLevelUp(start, d);
    expect(names(two)).toEqual(expect.arrayContaining(['Path: Reef Guard', 'Watch: Night watch']));
    expect(two.spells.some((s) => s.source === 'Reef Guard' && s.ability === 'wis')).toBe(true);
    // 8 on average for a d10 or 5 for a d8, CON +2, and Night watch's point for both levels.
    expect(two.hp.max - start.hp.max).toBe(template.classes[0].hitDie / 2 + 1 + 2 + 2);
    let e: LevelDraft = newLevelDraft(two);
    e.subclassId = subclassChoices(two, e)[0]?.id ?? null;
    e = cleanLevelDraft(two, { ...e, choices: { [levelChoices(two, e)[0].id]: ['Salted'] } });
    expect(levelStepIssues(two, e, 'features')).toContain('Pick the score the feat raises.');
    e = cleanLevelDraft(two, { ...e, asked: { [levelAskers(two, e)[0].key]: { ...noAnswers(), raise: ['cha'] } } });
    expect(applyLevelUp(two, e).abilities.cha).toBe(two.abilities.cha + 1);
  });
  it('a feat that offers feats doesn’t go on forever', () => {
    load({ feats: [TOUGH, { id: 'loop', name: 'Loop', source: 'T', category: 'general', text: 'x', choose: { count: 1, feats: 'general' } }] });
    const loop = SRD['2024'].levelFeats.find((f) => f.id === 'T:loop')!;
    expect(JSON.stringify(loop).length).toBeLessThan(20000);
  });
  it('a feat picked inside another feat raises its score, also through Level up (v1.121)', () => {
    const f = book({ feats: [TOUGH, { id: 'path', name: 'Path', source: 'T', category: 'general', text: 'x', abilityIncrease: { choose: 1, from: ['str'] }, choose: { count: 1, label: 'Gift', from: undefined, feats: 'general' } }] });
    const b = use(f);
    expect(crossNotes(b, ['T'])('T', 'feats', 'salted')).toEqual([]);
    const c = { ...create({ classId: 'fighter', speciesId: 'orc', backgroundId: 'soldier', bgPlus2: 'str', bgPlus1: 'con', classChoices: { 'fighting-style': ['Defense'] } }) };
    const at3 = climb(c, 3);
    let d: LevelDraft = { ...newLevelDraft(at3), asi: { mode: 'feat', abilities: [], featId: 'T:path', answers: noAnswers() } };
    const feat = SRD['2024'].levelFeats.find((x) => x.id === 'T:path')!;
    const id = feat.picks!.choices[0].id;
    const say = (a: Partial<FeatAnswers>) => { d = cleanLevelDraft(at3, { ...d, asi: { ...d.asi, answers: { ...noAnswers(), choices: { [id]: ['Salted'] }, ...a } } }); d.masteries = masteryOptions(at3, d).slice(0, masteryGain(at3, d)).map((w) => w.id); };
    say({});
    expect(levelStepIssues(at3, d, 'asi')).toEqual(['Salted: pick 1 score to raise.']);
    say({ raises: { Salted: ['con'] } });
    expect(levelStepIssues(at3, d, 'review')).toEqual([]);
    const n = applyLevelUp(at3, d);
    expect([n.abilities.str, n.abilities.con]).toEqual([at3.abilities.str + 1, at3.abilities.con + 1]);
    // Another gift: the score goes down again with the pick.
    d = cleanLevelDraft(at3, { ...d, asi: { ...d.asi, answers: { ...d.asi.answers!, choices: { [id]: [] } } } });
    expect(d.asi.answers!.raises).toBeUndefined();
  });
  it('2014: a race’s feat needs its scores, without counting what the feat raises', () => {
    load({ species: [{ ...FOLK, languages: ['Common'], traits: [], gives: { feat: 'origin' } }], feats: [
      { id: 'brawler', name: 'Brawler', source: 'T', text: 'x', requires: { scores: { con: 14 }, anyScore: { str: 13, dex: 13 } }, abilityIncrease: { choose: 1, from: ['con'] } },
      { id: 'late', name: 'Late', source: 'T', text: 'x', requires: { level: 4 } }] }, '2014');
    const base = (str: number, con: number, speciesFeat = 'T:brawler'): Draft => ({ ...newDraft('2014'), method: 'manual', speciesId: 'T:folk', classId: 'fighter', speciesFeat, base: { str, dex: 10, con, int: 10, wis: 10, cha: 10 } });
    expect(speciesFeats(base(10, 10)).map((f) => f.id)).toEqual(['grappler', 'T:brawler']);
    expect(featNeed(base(10, 10), 'T:brawler')).toBe('STR 13 or DEX 13, CON 14');
    expect(stepIssues(base(13, 13), 'abilities')).toEqual(['Brawler needs CON 14. Raise the score or pick another feat.']);
    expect(stepIssues(base(13, 14), 'abilities')).toEqual([]);
    expect(stepIssues(base(12, 14, 'grappler'), 'abilities')).toEqual(['Grappler needs STR 13. Raise the score or pick another feat.']);
  });
});

describe('requirements in words (v1.121)', () => {
  const FEATS = [['armor', { text: 'Proficiency with medium armor' }], ['elf', { species: 'Elf' }], ['caster', { spellcasting: true }], ['port', { text: 'Tidewrack Campaign' }], ['both', { text: 'Elf, Tidewrack Campaign' }]]
    .map(([id, requires]) => ({ id: `n-${id}`, name: `N ${id}`, source: 'T', category: 'general', text: 'x', requires }));
  it('Level up blocks what isn’t met and asks for what it can’t know', () => {
    use(book({ feats: FEATS }));
    const c = climb(create({ classId: 'fighter', speciesId: 'orc', backgroundId: 'soldier', bgPlus2: 'str', bgPlus1: 'con', classChoices: { 'fighting-style': ['Defense'] } }), 3);
    let d: LevelDraft = { ...newLevelDraft(c), asi: { mode: 'feat', abilities: [], featId: 'T:n-port', answers: noAnswers() } };
    const of = (id: string) => { const x = featOptions(c, d).find((f) => f.feat.id === `T:n-${id}`)!; return [x.ok, x.need]; };
    expect([of('armor'), of('elf'), of('caster'), of('port'), of('both')]).toEqual([[true, ''], [false, 'Elf'], [false, 'the ability to cast a spell'], [true, ''], [false, 'Elf']]);
    expect(levelStepIssues(c, d, 'asi')).toEqual(['N port: tick that your character meets “Tidewrack Campaign”.']);
    d = cleanLevelDraft(c, { ...d, asi: { ...d.asi, answers: { ...noAnswers(), confirmed: ['Tidewrack Campaign'] } } });
    expect(levelStepIssues(c, d, 'asi')).toEqual([]);
  });
  it('a book’s invocation needs what its text says', () => {
    use(book({ options: [{ id: 'reef-eye', name: 'Reef Eye', source: 'T', kind: 'invocation', text: 'x', requires: { class: 'warlock', level: 2, text: 'Elf' } }, { id: 'salt-eye', name: 'Salt Eye', source: 'T', kind: 'invocation', text: 'x', requires: { text: 'Proficiency in Athletics' } }] }));
    const c = create({ classId: 'warlock', speciesId: 'orc', backgroundId: 'soldier', bgPlus2: 'str', bgPlus1: 'con', classChoices: { invocation: ['Pact of the Blade'] } });
    const list = levelInvocationOptions(c, newLevelDraft(c)).map((x) => x.name);
    expect([list.includes('Reef Eye'), list.includes('Salt Eye')]).toEqual([false, true]);
  });
  it('the creator checks options once the scores are set', () => {
    const choose = { count: 1, from: [{ name: 'Strong', text: 'x' }, { name: 'Quick', text: 'x' }] };
    use(book({ species: [{ id: 'folk', name: 'Folk', source: 'T', size: ['Medium'], speed: 30, traits: [{ name: 'Calling', text: 'x', choose }] }], feats: [{ id: 'far', name: 'Far Style', source: 'T', category: 'fighting-style', text: 'x', requires: { scores: { int: 13 } } }] }));
    const d: Draft = { ...newDraft('2024'), name: 'x', classId: 'fighter', speciesId: 'T:folk', backgroundId: 'soldier', bgPlus2: 'str', bgPlus1: 'con', method: 'standard', classChoices: { 'fighting-style': ['Far Style'] }, base: { str: 15, dex: 14, con: 13, int: 8, wis: 12, cha: 10 } };
    expect(stepIssues(d, 'abilities')).toEqual(['Far Style needs INT 13.']);
    expect(stepIssues({ ...d, base: { ...d.base, int: 13, con: 8 } }, 'abilities')).toEqual([]);
  });
});

describe('items from books (v1.121)', () => {
  it('extra damage, situations and advantage go on the item', () => {
    use(book({ items: [{ id: 'brine', name: 'Brine Blade', source: 'T', kind: 'weapon', rarity: 'rare', weapon: { category: 'martial', type: 'melee', damage: '1d8', damageType: 'slashing' }, onHit: [{ dice: '1d6', type: 'cold' }, { dice: '2d6', counts: 'natural 20', when: 'against a sailor' }],
      bonuses: [{ to: 'adv:skill:stealth' }, { to: 'ac', amount: 2, when: 'at sea' }] }] }));
    const it = addSrdItem(create({ classId: 'fighter', speciesId: 'orc', backgroundId: 'soldier', bgPlus2: 'str', bgPlus1: 'con', classChoices: { 'fighting-style': ['Defense'] } }), SRD['2024'], 'T:brine').items.find((x) => x.srdId === 'T:brine')!;
    expect(it.onHit).toEqual([{ dice: '1d6', type: 'cold', auto: 'always' }, { dice: '2d6', when: 'against a sailor', auto: 'nat20' }]);
    expect(it.modifiers).toEqual([{ target: 'adv:skill:stealth', amount: 0 }, { target: 'ac', amount: 2, when: 'at sea' }]);
    expect(checkEntry('items', { id: 'x', name: 'X', source: 'T', kind: 'weapon', onHit: [{ type: 'cold' }] }).errors).toEqual([expect.stringContaining('dice is missing')]);
  });
});
