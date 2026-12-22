import { describe, expect, it } from 'vitest';
import { newCharacter } from './character';
import {
  applyLevelUp, classOptions, expertiseOptions, cleanLevelDraft, computeSlots, repairLevels, featOptions, hpGain, levelChanges, levelSpellGroups, levelStepIssues,
  levelSteps, newLevelDraft, subclassChoices, undoLevelUp, levelInvocationOptions, masteryGain, masteryOptions, type LevelDraft,
} from './levelup';
import { SRD } from './srd';
import type { Character, Edition } from './types';

function hero(edition: Edition, cls: string, level: number, over: Partial<Character> = {}): Character {
  const c = newCharacter(edition, 'Test');
  const hitDie = { wizard: 6, fighter: 10, cleric: 8, warlock: 8, paladin: 10, barbarian: 12, sorcerer: 6, rogue: 8 }[cls] ?? 8;
  c.classes = [{ name: cls[0].toUpperCase() + cls.slice(1), classId: cls, level, hitDie, hitDiceUsed: 0 }];
  c.locked = true;
  c.abilities = { str: 10, dex: 14, con: 14, int: 16, wis: 12, cha: 10 };
  c.hp = { max: 20, current: 20, temp: 0 };
  return { ...c, ...over };
}

const draft = (c: Character, over: Partial<LevelDraft> = {}): LevelDraft => cleanLevelDraft(c, { ...newLevelDraft(c), ...over });

describe('class step', () => {
  it('offers the current class and checks multiclass requirements', () => {
    const c = hero('2024', 'wizard', 3);
    const opts = classOptions(c);
    expect(opts[0]).toMatchObject({ current: true, level: 4, ok: true });
    expect(opts.find((o) => o.cls.id === 'fighter')).toMatchObject({ ok: true, need: 'STR or DEX 13 ✓' });
    expect(opts.find((o) => o.cls.id === 'paladin')).toMatchObject({ ok: false, need: 'needs STR 13, CHA 13' });
    // A wizard with INT 12 can't leave the class.
    const weak = hero('2024', 'wizard', 3, { abilities: { ...c.abilities, int: 12 } });
    expect(classOptions(weak).find((o) => o.cls.id === 'fighter')?.ok).toBe(false);
  });
});

describe('2014 paladin and ranger magic from level 2', () => {
  const at = (cls: string, level: number) => hero('2014', cls, level, { abilities: { str: 14, dex: 14, con: 14, int: 8, wis: 14, cha: 16 } });
  it('gives slots, the casting ability and spells to pick', () => {
    const pal = at('paladin', 1);
    const g = levelSpellGroups(pal, draft(pal));
    expect(g).toHaveLength(1);
    expect(g[0].count).toBe(4); // CHA +3 and half of level 2
    expect(g[0].options).toContain('bless');
    const next = applyLevelUp(pal, draft(pal, { spells: { spells: ['bless', 'command', 'heroism', 'cure-wounds'] } }));
    expect(next.spellcasting.ability).toBe('cha');
    expect(next.spellcasting.slots[0].max).toBe(2);
    expect(next.spells.map((s) => s.srdId)).toContain('bless');
    const ran = at('ranger', 1);
    expect(levelSpellGroups(ran, draft(ran))[0]).toMatchObject({ count: 2, label: 'New spells known' });
    expect(applyLevelUp(ran, draft(ran)).spellcasting).toMatchObject({ ability: 'wis', slots: expect.arrayContaining([{ max: 2, used: 0 }]) });
    const five = applyLevelUp(at('paladin', 4), draft(at('paladin', 4)));
    expect(five.spellcasting.slots.map((s) => s.max).slice(0, 3)).toEqual([4, 2, 0]);
  });
  it('a multiclass level 1 paladin has no magic yet', () => {
    const c = at('fighter', 3);
    const n = applyLevelUp(c, draft(c, { classId: 'paladin' }));
    expect(n.spellcasting.ability).toBe('');
    expect(n.spellcasting.slots.every((s) => s.max === 0)).toBe(true);
  });
  it('repairs a sheet levelled before the fix and leaves others alone', () => {
    const r = repairLevels(at('paladin', 5));
    expect(r.spellcasting.ability).toBe('cha');
    expect(r.spellcasting.slots.map((s) => s.max).slice(0, 3)).toEqual([4, 2, 0]);
    const used = { ...r, spellcasting: { ...r.spellcasting, slots: r.spellcasting.slots.map((s, i) => (i ? s : { ...s, used: 3 })) } };
    expect(repairLevels(used)).toBe(used);
    const blank = { ...at('paladin', 5), locked: false };
    expect(repairLevels(blank)).toBe(blank);
  });
});

describe("2024 monk's Focus Points", () => {
  it('match the monk level, come back on a short rest and are repaired on old sheets', () => {
    let c = hero('2024', 'monk', 1);
    c = applyLevelUp(c, draft(c));
    c = applyLevelUp(c, draft(c));
    const focus = c.features.find((f) => f.name === "Monk's Focus")!;
    expect(focus).toMatchObject({ usesMax: 3, recharge: 'short' });
    const old = { ...c, features: c.features.map((f) => (f === focus ? { ...f, usesMax: 0, recharge: 'long' as const } : f)) };
    expect(repairLevels(old).features.find((f) => f.name === "Monk's Focus")).toMatchObject({ usesMax: 3, recharge: 'short' });
  });
  it('every use count in the level tables has its feature', () => {
    for (const ed of ['2014', '2024'] as const) for (const cls of SRD[ed].classes) {
      const names = new Set(cls.levels.flatMap((l) => Object.entries(l.uses).filter(([, n]) => n > 0).map(([n]) => n)));
      const feats = cls.levels.flatMap((l) => l.features.map((f) => f.name));
      for (const n of names) expect(feats.some((f) => f === n || f.startsWith(`${n} (`) || f.startsWith(`${n}:`)), `${ed} ${cls.id} ${n}`).toBe(true);
    }
  });
});

describe('hit points', () => {
  it('average or roll, plus CON', () => {
    const c = hero('2024', 'wizard', 3);
    expect(hpGain(c, draft(c)).total).toBe(6); // 4 + 2
    expect(hpGain(c, draft(c, { hp: { mode: 'roll', roll: 1 } })).total).toBe(3);
    expect(levelStepIssues(c, draft(c, { hp: { mode: 'roll', roll: 9 } }), 'hp')).toEqual(['Type what you rolled on your d6.']);
  });
  it('raising CON adds HP for every earlier level', () => {
    const c = hero('2024', 'wizard', 3, { abilities: { str: 10, dex: 14, con: 15, int: 16, wis: 12, cha: 10 } });
    const d = draft(c, { asi: { mode: 'split', abilities: ['con', 'int'], featId: null, featAbility: null } });
    expect(hpGain(c, d).total).toBe(4 + 3 + 3);
  });
});

describe('steps and features', () => {
  it('only shows the steps the level needs', () => {
    const c = hero('2024', 'wizard', 3);
    expect(levelSteps(c, draft(c))).toContain('features'); // no subclass yet
    c.classes[0].subclass = 'Evoker';
    expect(levelSteps(c, draft(c))).toEqual(['class', 'hp', 'asi', 'spells', 'review']);
    const f = hero('2024', 'fighter', 2);
    expect(levelSteps(f, draft(f))).toEqual(['class', 'hp', 'features', 'review']);
  });
  it('picks a subclass at its level and adds its features', () => {
    const c = hero('2024', 'fighter', 2);
    const d = draft(c);
    expect(subclassChoices(c, d).map((s) => s.id)).toEqual(['champion']);
    expect(levelStepIssues(c, d, 'features')).toContain('Pick a subclass.');
    const n = applyLevelUp(c, { ...d, subclassId: 'champion' });
    expect(n.classes[0]).toMatchObject({ level: 3, subclass: 'Champion', subclassId: 'champion' });
    expect(n.features.some((f) => f.name === 'Improved Critical' && f.source === 'Champion')).toBe(true);
  });
  it('updates uses from the level table instead of adding duplicates', () => {
    const c = hero('2014', 'fighter', 16);
    c.features = [{ id: 'a', name: 'Action Surge (1 use)', source: 'Fighter', description: '', usesMax: 1, usesUsed: 0, recharge: 'short' }];
    c.classes[0].subclass = 'Champion';
    const n = applyLevelUp(c, draft(c));
    expect(n.features.filter((f) => f.name.startsWith('Action Surge'))).toEqual([expect.objectContaining({ name: 'Action Surge (2 uses)', usesMax: 2 })]);
  });
});

describe('ability scores and feats', () => {
  it('+2 to one, capped at 20', () => {
    const c = hero('2024', 'wizard', 3, { abilities: { str: 10, dex: 14, con: 14, int: 19, wis: 12, cha: 10 } });
    const n = applyLevelUp(c, draft(c, { asi: { mode: 'two', abilities: ['int'], featId: null, featAbility: null } }));
    expect(n.abilities.int).toBe(20);
  });
  it('feats check requirements and add a feature', () => {
    const c = hero('2024', 'fighter', 3, { abilities: { str: 14, dex: 12, con: 14, int: 10, wis: 10, cha: 10 } });
    c.classes[0].subclass = 'Champion';
    const d = draft(c, { asi: { mode: 'feat', abilities: [], featId: 'grappler', featAbility: 'str' } });
    expect(featOptions(c, d).find((f) => f.feat.id === 'grappler')?.ok).toBe(true);
    const n = applyLevelUp(c, d);
    expect(n.abilities.str).toBe(15);
    expect(n.features.some((f) => f.name === 'Grappler')).toBe(true);
  });
});

describe('spells', () => {
  it('2024 wizard: 2 spellbook spells up to the highest slot level', () => {
    const c = hero('2024', 'wizard', 2);
    const groups = levelSpellGroups(c, draft(c));
    expect(groups.map((g) => [g.key, g.count])).toEqual([['spellbook', 2]]);
    expect(groups[0].options).toContain('misty-step');
    expect(groups[0].options).not.toContain('fireball');
  });
  it('2024 wizard Scholar asks for one expertise among its skills', () => {
    const c = hero('2024', 'wizard', 1, { skills: { arcana: 1, insight: 1 } });
    const d = draft(c);
    expect(expertiseOptions(c, d)).toEqual(['arcana']);
    expect(levelStepIssues(c, d, 'features')).toEqual(['Expertise: pick 1.']);
    expect(applyLevelUp(c, { ...d, expertise: ['arcana'] }).skills.arcana).toBe(2);
  });
  it('2014 cleric prepares one more and gets domain spells', () => {
    const c = hero('2014', 'cleric', 2, { abilities: { str: 10, dex: 10, con: 14, int: 10, wis: 16, cha: 10 } });
    c.classes[0].subclass = 'Life';
    const d = draft(c);
    expect(levelSpellGroups(c, d).map((g) => [g.key, g.count])).toEqual([['spells', 1]]);
    const n = applyLevelUp(c, { ...d, spells: { spells: ['bless'] } });
    expect(n.spells.map((s) => s.srdId)).toEqual(expect.arrayContaining(['bless', 'lesser-restoration', 'spiritual-weapon']));
    expect(n.spellcasting.slots.slice(0, 2).map((s) => s.max)).toEqual([4, 2]);
  });
  it('multiclass casters use the combined slot table; warlock has pact slots', () => {
    const c = hero('2014', 'wizard', 3);
    c.classes.push({ name: 'Cleric', classId: 'cleric', level: 2, hitDie: 8, hitDiceUsed: 0 });
    expect(computeSlots(c).slots.slice(0, 3)).toEqual([4, 3, 2]); // caster level 5
    const w = hero('2024', 'warlock', 5);
    expect(computeSlots(w).pact).toEqual({ level: 3, max: 2 });
  });
});

describe('multiclass and undo', () => {
  it('a new class adds an entry, its multiclass proficiencies and HP', () => {
    const c = hero('2024', 'wizard', 3);
    const d = draft(c, { classId: 'fighter' });
    const n = applyLevelUp(c, { ...d, choices: { 'fighting-style': ['Defense'] } });
    expect(n.classes.map((k) => `${k.name} ${k.level}`)).toEqual(['Wizard 3', 'Fighter 1']);
    expect(n.hp.max).toBe(20 + 6 + 2);
    expect(n.profSources?.['armor:Medium Armor']).toEqual(['Fighter (multiclass)']);
    expect(levelChanges(c, n).find((x) => x.label === 'Class')).toEqual({ label: 'Class', from: 'Wizard 3', to: 'Wizard 3 / Fighter 1' });
  });
  it('undo puts the sheet back but keeps the bag', () => {
    const c = hero('2024', 'wizard', 3);
    const n = applyLevelUp(c, draft(c, { asi: { mode: 'two', abilities: ['int'], featId: null, featAbility: null }, spells: { spellbook: ['web', 'misty-step'] } }));
    expect(n.levelUndo?.label).toBe('Wizard 4');
    n.coins.gp = 50;
    const back = undoLevelUp(n);
    expect(back.classes[0].level).toBe(3);
    expect(back.abilities.int).toBe(16);
    expect(back.spells).toEqual([]);
    expect(back.coins.gp).toBe(50);
    expect(back.levelUndo).toBeNull();
  });
});

describe('invocations and weapon mastery', () => {
  const feat = (name: string) => ({ id: name, name, source: 'Warlock', description: '', usesMax: 0, usesUsed: 0, recharge: 'long' as const });
  it('2024 warlock level 2 lists only invocations it qualifies for', () => {
    const c = hero('2024', 'warlock', 1, { features: [feat('Eldritch Invocation: Pact of the Blade')] });
    const names = levelInvocationOptions(c, draft(c)).map((x) => x.name);
    expect(names).toContain('Devil\'s Sight');
    expect(names).not.toContain('Pact of the Blade');
    expect(names).not.toContain('Thirsting Blade'); // level 5
    expect(levelStepIssues(c, draft(c), 'features')).toContain('Eldritch Invocations: pick 2.');
    const n = applyLevelUp(c, draft(c, { invocations: ['Devil\'s Sight', 'Agonizing Blast'] }));
    const f = n.features.find((x) => x.name === 'Eldritch Invocation: Devil\'s Sight')!;
    expect(f.description).toMatch(/Dim Light and Darkness/);
  });
  it('2014 invocations check the pact boon and Eldritch Blast', () => {
    const c = hero('2014', 'warlock', 1);
    let names = levelInvocationOptions(c, draft(c)).map((x) => x.name);
    expect(names).not.toContain('Agonizing Blast');
    c.spells = [{ id: 'x', srdId: 'eldritch-blast', name: 'Eldritch Blast', level: 0, concentration: false, ritual: false, prepared: true }];
    names = levelInvocationOptions(c, draft(c)).map((x) => x.name);
    expect(names).toContain('Agonizing Blast');
    expect(names).not.toContain('Book of Ancient Secrets');
  });
  it('2024 fighter level 4 learns one more weapon mastery', () => {
    const c = hero('2024', 'fighter', 3, { masteries: 'Longsword (Sap)', profSources: { 'weapon:Simple Weapons': ['Fighter'], 'weapon:Martial Weapons': ['Fighter'] } });
    const d = draft(c);
    expect(masteryGain(c, d)).toBe(1);
    const opts = masteryOptions(c, d).map((w) => w.id);
    expect(opts).toContain('greatsword');
    expect(opts).not.toContain('longsword');
    expect(levelStepIssues(c, d, 'features')).toContain('Weapon Mastery: pick 1.');
    expect(applyLevelUp(c, draft(c, { masteries: ['greatsword'] })).masteries).toBe('Longsword (Sap), Greatsword (Graze)');
    expect(masteryGain(hero('2024', 'fighter', 4), draft(hero('2024', 'fighter', 4)))).toBe(0);
  });
});
