import { describe, expect, it } from 'vitest';
import { newCharacter } from './character';
import {
  applyLevelUp, classOptions, expertiseOptions, cleanLevelDraft, computeSlots, repairLevels, featOptions, hpGain, levelChanges, levelSpellGroups, levelStepIssues,
  levelSteps, newLevelDraft, subclassChoices, undoLevelUp, levelInvocationOptions, masteryGain, masteryOptions, type LevelDraft,
  landOptions, levelChoices, missedChoices, missedExpertise, pickMissed, pickMissedExpertise, setLand, spellGroupOptions, subclassSpells, choiceOptions, expertiseCount, epicBoonDue, asiDue, invocationCount, newSpeciesSpells,
  invocationSwapOptions, arcanumSwapOptions, cantripSwapOptions, restCantripSwap, swapCantrip, lessonsPicked, lessonsSheet, pickMissedLessons, spellSwapOptions,
} from './levelup';
import { longRest, shortRest } from './rules';
import { castSlots, castSpell } from './metamagic';
import { noAnswers } from './featPicks';
import { cleanFeatPick, featPickIssues, missedLessons, newFeatPick, originFeatOptions } from './originFeat';
import { findSpells } from './spells';
import { SRD } from './srd';
import type { Character, Edition, Follower } from './types';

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
    const d = draft(c, { asi: { mode: 'split', abilities: ['con', 'int'], featId: null } });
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
    const n = applyLevelUp(c, draft(c, { asi: { mode: 'two', abilities: ['int'], featId: null } }));
    expect(n.abilities.int).toBe(20);
  });
  it('feats check requirements and add a feature', () => {
    const c = hero('2024', 'fighter', 3, { abilities: { str: 14, dex: 12, con: 14, int: 10, wis: 10, cha: 10 } });
    c.classes[0].subclass = 'Champion';
    const d = draft(c, { asi: { mode: 'feat', abilities: [], featId: 'grappler', answers: { ...noAnswers(), raise: ['str'] } } });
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
    const n = applyLevelUp(c, draft(c, { asi: { mode: 'two', abilities: ['int'], featId: null }, spells: { spellbook: ['web', 'misty-step'] } }));
    expect(n.levelUndo?.label).toBe('Wizard 4');
    n.coins.gp = 50;
    const back = undoLevelUp(n);
    expect(back.classes[0].level).toBe(3);
    expect(back.abilities.int).toBe(16);
    expect(back.spells).toEqual([]);
    expect(back.coins.gp).toBe(50);
    expect(back.levelUndo).toBeNull();
  });
  it('keeps the followers as they are now, and the concentration that holds them', () => {
    const sp = (name: string) => ({ id: name, name, level: 1, concentration: true, ritual: false, prepared: true, notes: '' });
    const ally = (id: string, current: number) => ({ id, name: id, hp: { max: 10, current, temp: 0 } }) as unknown as Follower;
    const c = hero('2024', 'wizard', 3, { spells: [sp('Bless')], followers: [ally('owl', 10), ally('dismissed', 10)] });
    const n = applyLevelUp(c, draft(c));
    n.followers = [ally('owl', 4), ally('steed', 10)];
    n.spellcasting.concentration = 'Bless';
    const back = undoLevelUp(n);
    expect(back.followers!.map((f) => [f.id, f.hp.current])).toEqual([['owl', 4], ['steed', 10]]);
    expect(back.spellcasting.concentration).toBe('Bless');
    // A spell learned with the undone level can't be held any more; one that ended stays ended.
    expect(undoLevelUp({ ...n, spells: [...n.spells, sp('Web')], spellcasting: { ...n.spellcasting, concentration: 'Web' } }).spellcasting.concentration).toBe('');
    c.spellcasting.concentration = 'Bless';
    const m = applyLevelUp(c, draft(c));
    m.spellcasting.concentration = '';
    expect(undoLevelUp(m).spellcasting.concentration).toBe('');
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

/** Level a class from 1 to `to`, taking the first valid option everywhere. */
function climb(edition: Edition, classId: string, to: number): Character {
  const cls = SRD[edition].classes.find((x) => x.id === classId)!;
  let c = hero(edition, classId, 0, { abilities: { str: 14, dex: 14, con: 14, int: 14, wis: 14, cha: 14 }, profSources: { 'weapon:Simple Weapons': ['x'], 'weapon:Martial Weapons': ['x'] },
    skills: { arcana: 1, history: 1, stealth: 1, religion: 1, survival: 1 } });
  c.classes[0].name = cls.name;
  for (let i = 1; i <= to; i++) {
    const d: LevelDraft = { ...newLevelDraft(c), classId };
    d.subclassId = subclassChoices(c, d)[0]?.id ?? null;
    for (const ch of levelChoices(c, d)) d.choices[ch.id] = choiceOptions(c, ch).slice(0, ch.count);
    d.expertise = expertiseOptions(c, d).slice(0, expertiseCount(c, d));
    for (let k = 0; k < invocationCount(c, d); k++) d.invocations.push(levelInvocationOptions(c, d).find((x) => !d.invocations.includes(x.name))!.name);
    if (lessonsPicked(d)) d.lessons = newFeatPick(originFeatOptions(lessonsSheet(c, d)).find((id) => id === 'alert' || id === 'savage-attacker') ?? null);
    d.masteries = masteryOptions(c, d).slice(0, masteryGain(c, d)).map((w) => w.id);
    if (asiDue(c, d)) {
      const boon = epicBoonDue(c, d) ? featOptions(c, d).find((f) => f.ok && f.feat.type === 'epic-boon')!.feat : null;
      d.asi = boon ? { mode: 'feat', abilities: [], featId: boon.id, answers: { ...noAnswers(), raise: [boon.increase[0]] } } : { mode: 'split', abilities: ['str', 'dex'], featId: null };
    }
    for (const g of levelSpellGroups(c, d)) d.spells[g.key] = spellGroupOptions(c, d, g).slice(0, g.count);
    expect([edition, classId, i, levelStepIssues(c, d, 'review')]).toEqual([edition, classId, i, []]);
    c = applyLevelUp(c, d);
  }
  return c;
}
const uses = (c: Character, name: string) => c.features.find((f) => f.name === name);

describe('rules data corrections (v1.102)', () => {
  it('every class reaches level 20 with nothing missed, repeated or in need of repair', () => {
    for (const ed of ['2014', '2024'] as const) for (const cls of SRD[ed].classes) {
      const c = climb(ed, cls.id, 20);
      expect(missedChoices(c).map((m) => m.choice.label), `${ed} ${cls.id}`).toEqual([]);
      expect(missedExpertise(c)).toBeNull();
      expect(repairLevels(c), `${ed} ${cls.id}`).toBe(c);
      expect(Math.max(...c.features.map((f) => f.usesMax))).toBeLessThanOrEqual(100);
      const last = cls.levels[19];
      const own = c.spells.filter((s) => s.level === 0 && s.source === cls.name).length;
      const extra = classExtraCantrips(c);
      // 2014 bards may take cantrips with Magical Secrets, so their count is up to the player.
      if (cls.spellcasting && !(ed === '2014' && cls.id === 'bard')) expect(own - extra, `${ed} ${cls.id} cantrips`).toBe(last.cantrips);
    }
  });
  const classExtraCantrips = (c: Character) => (c.features.some((f) => /: (Magician|Thaumaturge)$/.test(f.name)) ? 1 : 0) + (c.features.some((f) => /: (Blessed|Druidic) Warrior$/.test(f.name)) ? 2 : 0) + (c.features.some((f) => f.name === 'Bonus Cantrip') ? 1 : 0) + (c.features.some((f) => /^(Magical Discoveries|Additional Magical Secrets)$/.test(f.name)) ? 2 : 0);

  it('2024 subclasses bring their always-prepared spells', () => {
    const life = climb('2024', 'cleric', 5).spells.filter((s) => s.source === 'Life Domain' || ['aid', 'bless', 'cure-wounds'].includes(s.srdId!)).map((s) => s.srdId);
    expect(life).toEqual(expect.arrayContaining(['aid', 'bless', 'cure-wounds', 'lesser-restoration', 'mass-healing-word', 'revivify']));
    for (const cls of ['paladin', 'sorcerer', 'warlock']) {
      const c = climb('2024', cls, 9);
      const sub = SRD['2024'].classes.find((x) => x.id === cls)!.subclasses[0];
      const have = c.spells.map((s) => s.srdId);
      for (const s of sub.spells.filter((x) => x.level <= 9)) expect(have, `${cls} ${s.id}`).toContain(s.id);
    }
  });
  it('a Land druid swaps circle spells with the land', () => {
    const c = climb('2024', 'druid', 5);
    expect(landOptions(c)).toEqual(['Arid', 'Polar', 'Temperate', 'Tropical']);
    expect(c.spells.map((s) => s.srdId)).toContain('fireball');
    const polar = setLand(c, 'Polar');
    expect(polar.spells.map((s) => s.srdId)).toContain('sleet-storm');
    expect(polar.spells.map((s) => s.srdId)).not.toContain('fireball');
    expect(polar.features.filter((f) => f.name.startsWith('Circle Land')).map((f) => f.name)).toEqual(['Circle Land: Polar']);
    expect(repairLevels(polar)).toBe(polar);
  });
  it('gives limited features their uses, and the right ones back on a rest', () => {
    const f = climb('2024', 'fighter', 17);
    expect(uses(f, 'Action Surge')).toMatchObject({ usesMax: 2, recharge: 'short' });
    expect(uses(f, 'Indomitable')).toMatchObject({ usesMax: 3, recharge: 'long' });
    const spent = { ...f, features: f.features.map((x) => (x.usesMax ? { ...x, usesUsed: x.usesMax } : x)) };
    expect(uses(shortRest(spent), 'Second Wind')!.usesUsed).toBe(3); // 4 uses, one back
    expect(uses(shortRest(spent), 'Action Surge')!.usesUsed).toBe(0);
    expect(uses(shortRest(spent), 'Indomitable')!.usesUsed).toBe(3);
    expect(uses(longRest(spent), 'Second Wind')!.usesUsed).toBe(0);
    for (const [cls, name] of [['barbarian', 'Rage'], ['cleric', 'Channel Divinity'], ['druid', 'Wild Shape'], ['paladin', 'Channel Divinity']]) {
      const c = climb('2024', cls, 3);
      const out = { ...c, features: c.features.map((x) => (x.name === name ? { ...x, usesUsed: 2 } : x)) };
      expect(uses(shortRest(out), name)!.usesUsed, cls).toBe(1);
    }
    expect(uses(climb('2014', 'paladin', 5), 'Lay on Hands')).toMatchObject({ usesMax: 25, pool: true });
    expect(uses(climb('2014', 'druid', 2), 'Wild Shape (CR 1/4 or below, no flying or swim speed)')).toMatchObject({ usesMax: 2, recharge: 'short' });
    const bard = climb('2014', 'bard', 5).features.filter((x) => x.name.startsWith('Bardic Inspiration'));
    expect(bard).toEqual([expect.objectContaining({ name: 'Bardic Inspiration (d8)', usesMax: 2, recharge: 'short' })]);
    const rage = uses(climb('2014', 'barbarian', 20), 'Rage')!;
    expect(rage).toMatchObject({ usesMax: 0, unlimited: true });
  });
  it('a warlock casts an arcanum once without a slot', () => {
    for (const ed of ['2014', '2024'] as const) {
      const c = climb(ed, 'warlock', 11);
      const s = c.spells.find((x) => x.source === 'Mystic Arcanum')!;
      expect(s.level).toBe(6);
      const next = castSpell(c, s, castSlots(c, s)[0].key, [])!;
      expect(next.spellcasting.pact.used).toBe(0);
      expect(castSlots(next, s)).toEqual(s.ritual ? [expect.anything()] : []);
    }
  });
  it('asks an older sheet for what it missed', () => {
    const now = climb('2024', 'ranger', 7);
    const old: Character = { ...now, features: now.features.filter((f) => !/^(Fighting Style|Hunter's Prey|Defensive Tactics): /.test(f.name)),
      profSources: Object.fromEntries(Object.entries(now.profSources!).filter(([k]) => !/^(language|expertise):/.test(k))), skills: Object.fromEntries(Object.keys(now.skills).map((k) => [k, 1])) };
    expect(missedChoices(old).map((m) => m.choice.label)).toEqual(['Fighting Style', 'Deft Explorer languages', "Hunter's Prey", 'Defensive Tactics']);
    let c = old;
    for (let m = missedChoices(c)[0]; m; m = missedChoices(c)[0]) c = pickMissed(c, m, choiceOptions(c, m.choice).slice(0, m.count));
    c = pickMissedExpertise(c, ['stealth']);
    expect(c.skills.stealth).toBe(2);
    expect(missedExpertise(c)).toBeNull();
  });
  it('refreshes corrected item and spell stats without touching the player’s own choices', () => {
    const c = hero('2024', 'fighter', 1);
    c.items = [{ id: 't', name: 'My trident', srdId: 'trident', qty: 1, weight: 4, equipped: true, attuned: false, magicBonus: 1, notes: 'gift', weapon: { category: 'Martial', ranged: false, damage: '1d6', damageType: 'Piercing', versatile: '1d8', range: '5 ft', properties: ['Thrown', 'Versatile'], mastery: 'Topple' } }];
    const pack = { srdId: 'poisoners-kit', name: "Poisoner's Kit", qty: 1, weight: 2, equipped: false, attuned: false };
    c.items.push({ ...pack, id: 'a', cost: { amount: 5, unit: 'gp' } }, { ...pack, id: 'b', cost: { amount: 7, unit: 'gp' } });
    c.spells = [{ id: 's', srdId: 'protection-from-evil-and-good', name: 'Protection from Evil and Good', level: 1, concentration: false, ritual: false, prepared: false, notes: 'mine' }];
    const r = repairLevels(c);
    expect(r.items[0]).toMatchObject({ name: 'My trident', magicBonus: 1, notes: 'gift', weapon: { damage: '1d8', versatile: '1d10', range: '5 ft (thrown 20/60 ft)' } });
    expect(r.items.slice(1).map((i) => i.cost?.amount)).toEqual([50, 7]); // the wrong price, and the player's own
    expect(r.spells[0]).toMatchObject({ concentration: true, prepared: false, notes: 'mine' });
    expect(repairLevels(r)).toBe(r);
  });
  it('2014 bards learn Magical Secrets from any class', () => {
    const c = climb('2014', 'bard', 9);
    const g = levelSpellGroups(c, draft(c)).find((x) => x.key === 'spells')!;
    expect(g.options).toContain('fireball');
    expect(subclassSpells(c, draft(c))).toEqual([]);
  });
});

describe('later species spells and 2014 subclass lists (v1.103)', () => {
  const elf = (lineage: string, over: Partial<Character> = {}): Character => ({
    ...hero('2024', 'fighter', 1), species: 'Elf',
    features: [{ id: 'l', name: 'Lineage', source: lineage, description: '', usesMax: 0, usesUsed: 0, recharge: 'long' }], ...over,
  });
  const ids = (c: Character) => c.spells.map((s) => s.srdId);
  const up = (c: Character, to: number) => { let x = c; while (x.classes[0].level < to) x = applyLevelUp(x, draft(x, { subclassId: 'champion' })); return x; };

  it('a high elf learns Detect Magic at 3 and Misty Step at 5, each with one free casting', () => {
    const c = elf('Elven Lineage: High Elf', { spells: [{ id: 'p', srdId: 'prestidigitation', name: 'Prestidigitation', level: 0, concentration: false, ritual: false, prepared: true, source: 'Elf', ability: 'cha' }] });
    expect(newSpeciesSpells(up(c, 2), draft(up(c, 2)))).toEqual(['detect-magic']);
    expect(ids(up(c, 2))).toEqual(['prestidigitation']);
    expect(ids(up(c, 4))).toEqual(['prestidigitation', 'detect-magic']);
    const five = up(c, 5);
    const misty = five.spells.find((s) => s.srdId === 'misty-step')!;
    expect(misty).toMatchObject({ ability: 'cha', source: 'Elf' });
    expect(castSlots(five, misty).map((s) => s.key)).toEqual(['free']);
    const cast = castSpell(five, misty, 'free', [])!;
    expect(castSlots(cast, misty)).toEqual([]);
    expect(castSlots(longRest(cast), misty)).toHaveLength(1);
    const again = repairLevels(five); // fills in the stub cantrip above
    expect(ids(again)).toEqual(ids(five));
    expect(again.features).toEqual(five.features);
    expect(repairLevels(again)).toBe(again);
    expect(ids(undoLevelUp(five))).not.toContain('misty-step');
  });
  it('repairs an older sheet: missing spells added, early "You know the spell" traits gone', () => {
    const trait = (name: string) => ({ id: name, name, source: 'Elven Lineage: Drow', description: `You know the spell ${name}.`, usesMax: 0, usesUsed: 0, recharge: 'long' as const });
    const old = elf('Elven Lineage: Drow', { features: [trait('Dancing Lights'), trait('Faerie Fire'), trait('Darkness')], abilities: { str: 10, dex: 10, con: 10, int: 8, wis: 14, cha: 12 } });
    old.classes[0].level = 3;
    const r = repairLevels(old);
    expect(ids(r)).toEqual(['dancing-lights', 'faerie-fire']);
    expect(r.spells[0].ability).toBe('wis');
    expect(r.features.map((f) => f.name)).toEqual(['Dancing Lights', 'Free casting: Faerie Fire']);
  });
  it('every lineage spell exists, and a 2014 tiefling casts Hellish Rebuke at 2nd level', () => {
    for (const ed of ['2014', '2024'] as const) for (const s of SRD[ed].species) for (const b of [s, ...s.subraces]) {
      for (const x of [...b.spells, ...(b.laterSpells ?? []).map((l) => l.id)]) expect(SRD[ed].spells.some((q) => q.id === x), x).toBe(true);
    }
    const t = repairLevels({ ...hero('2014', 'fighter', 5), species: 'Tiefling' });
    expect(ids(t)).toEqual(['thaumaturgy', 'hellish-rebuke', 'darkness']);
    expect(castSlots(t, t.spells[1])).toEqual([{ key: 'free', level: 2, label: 'Free' }]);
  });
  it('a 2014 Land druid picks a land at level 3 and gets its spells', () => {
    const two = climb('2014', 'druid', 2);
    expect(two.features.some((f) => f.name.startsWith('Circle Land'))).toBe(false);
    expect(levelChoices(two, draft(two)).find((x) => x.id === 'land')!.options!.map((o) => o.name)).toEqual(['Arctic', 'Coast', 'Desert', 'Forest', 'Grassland', 'Mountain', 'Swamp']);
    const c = climb('2014', 'druid', 9);
    const land = c.spells.filter((s) => s.source === 'Land').map((s) => s.srdId);
    for (const id of ['hold-person', 'spike-growth', 'sleet-storm', 'slow', 'cone-of-cold']) expect(ids(c)).toContain(id);
    expect(land).not.toContain('mirror-image');
    expect(landOptions(c)).toBeNull();
    // An older sheet is asked for its land.
    const old = { ...c, features: c.features.filter((f) => !f.name.startsWith('Circle Land')), spells: c.spells.filter((s) => s.source !== 'Land') };
    const m = missedChoices(old);
    expect(m.map((x) => x.choice.label)).toEqual(['Circle Land']);
    expect(ids(pickMissed(old, m[0], ['Coast']))).toContain('misty-step');
  });
  it('a 2014 Fiend warlock can learn the patron’s spells but doesn’t get them for free', () => {
    const c = climb('2014', 'warlock', 4);
    const g = levelSpellGroups(c, draft(c)).find((x) => x.key === 'spells')!;
    expect(g.options).toContain('fireball');
    expect(g.options).not.toContain('wall-of-fire');
    expect(subclassSpells(c, draft(c))).toEqual([]);
    expect(findSpells(SRD['2014'], c, { q: 'fireball', level: null, mineOnly: true })).toHaveLength(1);
  });
});

describe('swaps on level up and Lessons of the First Ones', () => {
  const feature = (name: string, source = 'Warlock') => ({ id: name, name, source, description: '', usesMax: 0, usesUsed: 0, recharge: 'long' as const });
  const inv = (name: string) => feature(`Eldritch Invocation: ${name}`);
  const spell = (id: string, name: string, level: number, source?: string) => ({ id: `s-${id}`, srdId: id, name, level, concentration: false, ritual: false, prepared: true, ...(source ? { source } : {}) });

  it('a 2014 sorcerer replaces a known spell, but not a cantrip or a species spell', () => {
    const c = hero('2014', 'sorcerer', 4, { spells: [spell('fire-bolt', 'Fire Bolt', 0, 'Sorcerer'), spell('sleep', 'Sleep', 1, 'Sorcerer'), spell('hellish-rebuke', 'Hellish Rebuke', 1, 'Tiefling')] });
    c.spellcasting.concentration = 'Sleep';
    const sw = spellSwapOptions(c, draft(c))!;
    expect(sw.from.map((s) => s.name)).toEqual(['Sleep']);
    expect(sw.max).toBe(3);
    expect(sw.to).toContain('fireball');
    expect(sw.to).not.toContain('cure-wounds');
    const half = draft(c, { spellSwap: { from: 's-sleep', to: '' } });
    expect(levelStepIssues(c, half, 'spells')).toContain('Spell swap: pick what replaces Sleep.');
    const d = draft(c, { spells: { spells: ['haste'] }, spellSwap: { from: 's-sleep', to: 'fireball' } });
    expect(levelStepIssues(c, d, 'spells')).toEqual([]);
    const n = applyLevelUp(c, d);
    expect(n.spells.map((s) => s.name).sort()).toEqual(['Fire Bolt', 'Fireball', 'Haste', 'Hellish Rebuke']);
    expect(n.spells.find((s) => s.name === 'Fireball')).toMatchObject({ source: 'Sorcerer', ability: 'cha' });
    expect(n.spellcasting.concentration).toBe('');
    expect(levelChanges(c, n)).toContainEqual({ label: 'Forgotten spells', to: '− Sleep' });
    // The same spell can't be learned twice.
    expect(draft(c, { spells: { spells: ['fireball'] }, spellSwap: { from: 's-sleep', to: 'fireball' } }).spellSwap?.to).toBe('');
    expect(undoLevelUp(n).spells.map((s) => s.name)).toContain('Sleep');
  });
  it('offers the swap at levels with no new spell, and not to classes that prepare', () => {
    const bard = hero('2014', 'bard', 11, { spells: [spell('sleep', 'Sleep', 1, 'Bard')] });
    expect(levelSteps(bard, draft(bard))).toContain('spells');
    for (const [ed, cls] of [['2014', 'cleric'], ['2014', 'wizard'], ['2024', 'cleric'], ['2024', 'wizard']] as const) {
      const c = hero(ed, cls, 4, { spells: [spell('sleep', 'Sleep', 1)] });
      expect(spellSwapOptions(c, draft(c))).toBeNull();
    }
    const w = hero('2024', 'warlock', 4, { spells: [spell('hex', 'Hex', 1, 'Warlock')] });
    expect(spellSwapOptions(w, draft(w))?.from).toHaveLength(1);
  });
  it('2024: swaps a cantrip and a Mystic Arcanum spell, each for its own kind (v1.121)', () => {
    const w = hero('2024', 'warlock', 13, { spells: [spell('eldritch-blast', 'Eldritch Blast', 0, 'Warlock'), spell('dancing-lights', 'Dancing Lights', 0, 'Elf'), spell('eyebite', 'Eyebite', 6, 'Mystic Arcanum'), spell('hex', 'Hex', 1, 'Warlock')] });
    const cs = cantripSwapOptions(w, draft(w))!;
    expect(cs.from.map((s) => s.name)).toEqual(['Eldritch Blast']);
    expect(cs.to).toContain('chill-touch');
    expect(arcanumSwapOptions(w, draft(w))!.from.map((s) => s.name)).toEqual(['Eyebite']);
    const half = draft(w, { arcanumSwap: { from: 's-eyebite', to: '' } });
    const to = arcanumSwapOptions(w, half)!.to;
    expect(to.length).toBeGreaterThan(1);
    expect(to.every((id) => SRD['2024'].spells.find((s) => s.id === id)!.level === 6)).toBe(true);
    expect(levelStepIssues(w, half, 'spells')).toContain('Mystic Arcanum swap: pick what replaces Eyebite.');
    const n = applyLevelUp(w, draft(w, { arcanumSwap: { from: 's-eyebite', to: to[0] }, cantripSwap: { from: 's-eldritch-blast', to: 'chill-touch' } }));
    expect(n.spells.find((s) => s.srdId === to[0])).toMatchObject({ source: 'Mystic Arcanum', level: 6, ability: 'cha' });
    expect(n.spells.map((s) => s.name)).toEqual(expect.arrayContaining(['Chill Touch', 'Dancing Lights', 'Hex']));
    expect(n.spells.some((s) => ['Eyebite', 'Eldritch Blast'].includes(s.name))).toBe(false);
    // Not in 2014, where the rules have no such swap.
    const old = hero('2014', 'warlock', 13, { spells: [spell('eldritch-blast', 'Eldritch Blast', 0, 'Warlock'), spell('eyebite', 'Eyebite', 6, 'Mystic Arcanum')] });
    expect([cantripSwapOptions(old, draft(old)), arcanumSwapOptions(old, draft(old))]).toEqual([null, null]);
  });
  it('2024: a paladin swaps Blessed Warrior cantrips, a wizard swaps after a long rest instead', () => {
    const p = hero('2024', 'paladin', 5, { spells: [spell('guidance', 'Guidance', 0, 'Paladin')], features: [feature('Fighting Style: Blessed Warrior', 'Paladin')] });
    expect(cantripSwapOptions(p, draft(p))!.to).toContain('sacred-flame');
    const z = { ...hero('2024', 'wizard', 5, { spells: [spell('light', 'Light', 0, 'Wizard')] }), locked: true };
    expect(cantripSwapOptions(z, draft(z))).toBeNull();
    expect(restCantripSwap(z)!.to).toContain('fire-bolt');
    expect(swapCantrip(z, { from: 's-light', to: 'fire-bolt' }).spells.map((s) => [s.name, s.source])).toEqual([['Fire Bolt', 'Wizard']]);
  });
  it('swaps an invocation in place, checking prerequisites both ways', () => {
    const c = hero('2014', 'warlock', 5, { features: [inv("Devil's Sight"), inv('Armor of Shadows')] });
    const sw = invocationSwapOptions(c, draft(c))!;
    expect(sw.from.map((f) => f.name)).toEqual(["Devil's Sight", 'Armor of Shadows']);
    const names = sw.to.map((x) => x.name);
    expect(names).toContain('Mire the Mind');
    expect(names).not.toContain('Agonizing Blast'); // no Eldritch Blast
    expect(names).not.toContain('Armor of Shadows');
    const d = draft(c, { invSwap: { from: inv("Devil's Sight").id, to: 'Mire the Mind' } });
    const n = applyLevelUp(c, d);
    expect(n.features.filter((f) => f.name.startsWith('Eldritch Invocation')).map((f) => f.name)).toEqual(['Eldritch Invocation: Mire the Mind', 'Eldritch Invocation: Armor of Shadows']);
    expect(n.features[0].description.length).toBeGreaterThan(20);
    // 2024: Thirsting Blade needs Pact of the Blade, so that one can't go.
    const b = hero('2024', 'warlock', 5, { features: [inv('Pact of the Blade'), inv('Thirsting Blade')] });
    const bad = draft(b, { invSwap: { from: inv('Pact of the Blade').id, to: "Devil's Sight" } });
    expect(levelStepIssues(b, bad, 'features')).toContain('Thirsting Blade needs Pact of the Blade.');
  });
  it('Lessons asks for a feat; Magic Initiate brings its spells and leaves with the invocation', () => {
    const c = hero('2024', 'warlock', 1);
    const picks = { invocations: [ "Devil's Sight", 'Lessons of the First Ones' ] };
    expect(levelStepIssues(c, draft(c, picks), 'features')).toContain('Lessons of the First Ones: pick an Origin feat.');
    const mi = { ...newFeatPick('magic-initiate'), list: 'Cleric', ability: 'wis' as const, cantrips: ['guidance', 'light'], spell: ['bless'] };
    expect(levelStepIssues(c, draft(c, { ...picks, lessons: { ...mi, spell: [] } }), 'features')).toEqual(['Magic Initiate: pick a level 1 spell.']);
    const d = draft(c, { ...picks, lessons: mi });
    expect(levelStepIssues(c, d, 'features')).toEqual([]);
    const n = applyLevelUp(c, d);
    expect(n.features.map((f) => f.name)).toEqual(expect.arrayContaining(['Eldritch Invocation: Lessons of the First Ones (Magic Initiate)', 'Magic Initiate (Cleric)']));
    expect(n.spells.find((s) => s.srdId === 'bless')).toMatchObject({ source: 'Magic Initiate (Cleric)', ability: 'wis', prepared: true });
    expect(originFeatOptions(n)).not.toContain('magic-initiate');
    const old = n.features.find((f) => f.name.includes('Lessons'))!;
    const next = applyLevelUp(n, draft(n, { invSwap: { from: old.id, to: 'Eldritch Mind' } }));
    expect(next.features.some((f) => f.name.startsWith('Magic Initiate'))).toBe(false);
    expect(next.spells.some((s) => s.srdId === 'bless')).toBe(false);
  });
  it('Skilled gives and takes back its skills; Alert follows the proficiency bonus', () => {
    let c = hero('2024', 'warlock', 3, { skills: { arcana: 1 }, features: [inv('Lessons of the First Ones')] });
    expect(missedLessons(c)?.id).toBe(c.features[0].id);
    const pick = cleanFeatPick(c, { ...newFeatPick('skilled'), answers: { ...noAnswers(), choices: { skilled: ['Arcana', 'Stealth', "Smith's Tools", 'Insight', 'Nature'] } } });
    expect(pick.answers!.choices.skilled).toEqual(['Stealth', "Smith's Tools", 'Insight']);
    expect(featPickIssues(c, { ...pick, answers: null })).toEqual(['Skilled: pick 3.']);
    c = pickMissedLessons(c, c.features[0].id, pick);
    expect(c.skills.stealth).toBe(1);
    expect(c.otherProfs).toContain("Smith's Tools");
    expect(missedLessons(c)).toBeNull();
    // Swap it for another Lessons-free invocation: only the feat's skills go.
    const gone = applyLevelUp(c, draft(c, { invSwap: { from: c.features[0].id, to: "Devil's Sight" } }));
    expect(gone.skills).toEqual({ arcana: 1 });
    expect(gone.otherProfs).not.toContain("Smith's Tools");
    let a = hero('2024', 'warlock', 4, { features: [inv('Lessons of the First Ones')] });
    a = pickMissedLessons(a, a.features[0].id, newFeatPick('alert'));
    expect(a.initiativeBonus).toBe(2);
    expect(applyLevelUp(a, draft(a)).initiativeBonus).toBe(3);
    expect(repairLevels({ ...a, classes: [{ ...a.classes[0], level: 9 }] }).initiativeBonus).toBe(4);
  });
  it('2014 invocations come at levels 5 and 7, with none extra for a sheet that got them early', () => {
    const at = (level: number, n: number) => { const c = hero('2014', 'warlock', level, { features: ["Devil's Sight", 'Armor of Shadows', 'Eldritch Sight'].slice(0, n).map(inv) }); return invocationCount(c, draft(c)); };
    expect([at(3, 2), at(4, 2), at(5, 3), at(6, 3)]).toEqual([0, 1, 0, 1]);
    expect(at(4, 3)).toBe(0);
  });
});
