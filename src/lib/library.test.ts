import { afterEach, describe, expect, it } from 'vitest';
import guide from '../../docs/book-format.md?raw';
import template from '../data/template-book.json';
import { bookFileText, checkEntry, KINDS, readBookFile, type Kind, type Raw } from './bookFile';
import { buildCharacter, cleanDraft, equipmentGroups, firstSubclasses, groupOptions, newDraft, proficiencyGroups, spellGroupOptions, spellGroups, stepIssues, steps, type Draft } from './creation';
import { defenseList } from './defenses';
import { findMonsters } from './followers';
import { invocationList } from './invocations';
import { addSrdItem, catalog } from './items';
import {
  applyLevelUp, asiDue, canLevelUp, choiceOptions, epicBoonDue, expertiseCount, expertiseOptions, featOptions, invocationCount, levelChoices, levelInvocationOptions, levelSpellGroups, levelStepIssues, masteryGain, masteryOptions,
  missingBooks, newLevelDraft, repairLevels, spellGroupOptions as lvOptions, subclassChoices, type LevelDraft,
} from './levelup';
import { applyBooks, booksFromBackup, crossNotes, mergeBooks } from './library';
import { initiative, saveBonus } from './rules';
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
      d.asi = boon ? { mode: 'feat', abilities: [], featId: boon.id, featAbility: boon.increase[0] } : { mode: 'split', abilities: ['str', 'dex'], featId: null, featAbility: null };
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
