// Level up for characters made with the creator: which class gains the level (multiclassing allowed when the
// ability requirements are met), hit points, new features and subclass, Ability Score Improvement or feat, new
// spells, and applying it all. The sheet before the level up is kept so the last level up can be undone.
// Pure logic, no React.
import { newId } from './character';
import { addFeatureSpells, applyFx, featureFields, featureHp } from './effects';
import { baseName, setFeatureLimits } from './featureUses';
import { otherProfsText } from './creation';
import { findInvocation, invocationNeeds, invocationOptions, knownInvocations, pactBoon, PREFIX, invocationText, type Invocation, type InvocationContext } from './invocations';
import { situate, parseCost, srdItem, syncItemAttack } from './items';
import { costText, knownMetamagic, metamagicGain, metamagicList } from './metamagic';
import { addOriginFeat, cleanFeatPick, featPickIssues, lessonAsk, LESSONS, pickedFeat, removeOriginFeat, syncAlert, type FeatPick } from './originFeat';
import { applyAnswers, askedSkills, askedSpells, askedTraining, askIssues, castAbility, choiceOptions, cleanAnswers, grantChoice, noAnswers, optionAsk, pickedOptionFx, raiseIssues, raiseScores, type Asking, type FeatAnswers, type Taken } from './featPicks';
import { ABILITIES, modifier, SKILLS, totalLevel, weaponKey } from './rules';
import { addSpeciesSpells, speciesSpellsGained } from './speciesSpells';
import { checkNeeds, facts } from './prereq';
import { srdSpell } from './spells';
import { casterOf, keyOf, SRD, spellListOf, withSubclassMagic, type ClassChoice, type FeatureFx, type Named, type Srd, type SrdClass, type SrdClassLevel, type SrdLevelFeat, type SrdSubclass, type SrdWeapon } from './srd';
import type { Ability, Character, Feature, ClassEntry } from './types';

const ARCANUM = 'Mystic Arcanum';
export type LevelStep = 'class' | 'hp' | 'features' | 'asi' | 'spells' | 'review';
export const LEVEL_STEP_NAME: Record<LevelStep, string> = {
  class: 'Class', hp: 'Hit points', features: 'Features', asi: 'Ability scores', spells: 'Spells', review: 'Review',
};

export interface LevelDraft {
  classId: string | null;
  hp: { mode: 'average' | 'roll'; roll: number | null };
  subclassId: string | null;
  /** Class-feature choices (fighting style, metamagic…) by choice id → picked option names or text. */
  choices: Record<string, string[]>;
  /** What the picked options (from books) ask for themselves, by `levelAskers` key. */
  asked?: Record<string, FeatAnswers>;
  expertise: string[];
  invocations: string[];
  /** 2024 Sorcerer: swap one known Metamagic option for another on a sorcerer level. */
  metaSwap?: { from: string; to: string } | null;
  /** Warlock: swap one known invocation (feature id) for another (name). */
  invSwap?: { from: string; to: string } | null;
  /** The Origin feat of a Lessons of the First Ones picked now. */
  lessons?: FeatPick | null;
  /** Swap one known spell (sheet spell id) for another (rules spell id). */
  spellSwap?: { from: string; to: string } | null;
  /** 2024: swap one cantrip of the class, and a warlock's Mystic Arcanum spell for one of the same level. */
  cantripSwap?: { from: string; to: string } | null;
  arcanumSwap?: { from: string; to: string } | null;
  /** Requirements of picked invocations that only the player can confirm. */
  confirmed?: string[];
  /** 2024 Weapon Mastery: new weapon ids. */
  masteries?: string[];
  /** Multiclass skill picks (bard, ranger, rogue). */
  skills: string[];
  asi: { mode: 'two' | 'split' | 'feat'; abilities: Ability[]; featId: string | null;
    /** The scores the feat raises, and whatever else a feat from a book asks for. */
    answers?: FeatAnswers | null };
  /** Spell picks by group key. */
  spells: Record<string, string[]>;
}

export function newLevelDraft(c: Character): LevelDraft {
  const first = c.classes.map((k) => classOfEntry(c, k)).find(Boolean);
  return {
    classId: first?.id ?? null,
    hp: { mode: 'average', roll: null },
    subclassId: null,
    choices: {}, expertise: [], invocations: [], masteries: [], skills: [],
    asi: { mode: 'two', abilities: [], featId: null },
    spells: {},
  };
}

const srdOf = (c: Character): Srd => SRD[c.edition];
const slug = (s: string) => s.trim().toLowerCase().replace(/\s+/g, '-');

/** The rules class of a class entry (by id, or by name for older sheets). */
export function classOfEntry(c: Character, k: ClassEntry): SrdClass | null {
  const srd = srdOf(c);
  const byId = srd.classes.find((x) => x.id === k.classId);
  // A class from a book that is switched off is not the built-in class of the same name.
  if (byId || k.classId?.includes(':')) return byId ?? null;
  return srd.classes.find((x) => x.id === slug(k.name) || x.name.toLowerCase() === k.name.trim().toLowerCase()) ?? null;
}

const entryFor = (c: Character, classId: string): ClassEntry | undefined => c.classes.find((k) => classOfEntry(c, k)?.id === classId);

/** The subclass a class entry already has, if any. */
export function subclassOf(c: Character, k: ClassEntry): SrdSubclass | null {
  const cls = classOfEntry(c, k);
  if (!cls) return null;
  const byId = cls.subclasses.find((s) => s.id === k.subclassId);
  if (byId || k.subclassId?.includes(':')) return byId ?? null;
  const byName = cls.subclasses.find((s) => s.name === k.subclass);
  if (byName) return byName;
  // Older creator sheets: the level-1 subclass (Life, Draconic, Fiend) only shows as a feature.
  if (k.level >= cls.subclassLevel) return cls.subclasses.find((s) => c.features.some((f) => f.name === s.name || f.source === s.name)) ?? null;
  return null;
}

/** The class and its subclass's magic, for spells and slots. */
const casterClass = (c: Character, k: ClassEntry): SrdClass | null => {
  const cls = classOfEntry(c, k);
  return cls && withSubclassMagic(cls, subclassOf(c, k));
};

/** Classes and subclasses whose Library book is missing or switched off, e.g. [{ name: 'Tidecaller', book: 'TIDE' }]. */
export function missingBooks(c: Character): { name: string; book: string }[] {
  const out: { name: string; book: string }[] = [];
  for (const k of c.classes) {
    if (k.classId?.includes(':') && !classOfEntry(c, k)) out.push({ name: k.name, book: k.classId.split(':')[0] });
    else if (k.subclassId?.includes(':') && !subclassOf(c, k)) out.push({ name: k.subclass ?? k.name, book: k.subclassId.split(':')[0] });
  }
  return out;
}

export const canLevelUp = (c: Character): boolean =>
  !!c.locked && totalLevel(c) < 20 && c.classes.length > 0 && c.classes.every((k) => !!classOfEntry(c, k)) && !missingBooks(c).length;

// ---------- step 1: class ----------

export interface ClassOption { cls: SrdClass; level: number; current: boolean; ok: boolean; need: string }

const mcMin = (cls: SrdClass, a: Ability): number => cls.multiclass.min?.[a] ?? 13;

/** What a class needs for multiclassing, e.g. "STR 13, CHA 13", "STR or DEX 13" or both kinds together. */
export function multiclassNeed(cls: SrdClass): string {
  const { any, all } = cls.multiclass;
  const one = (a: Ability) => `${a.toUpperCase()} ${mcMin(cls, a)}`;
  const same = new Set(any.map((a) => mcMin(cls, a))).size === 1;
  return [...all.map(one), any.length ? (same ? `${any.map((a) => a.toUpperCase()).join(' or ')} ${mcMin(cls, any[0])}` : any.map(one).join(' or ')) : ''].filter(Boolean).join(', ');
}

const meets = (c: Character, cls: SrdClass): boolean =>
  cls.multiclass.all.every((a) => c.abilities[a] >= mcMin(cls, a)) && (!cls.multiclass.any.length || cls.multiclass.any.some((a) => c.abilities[a] >= mcMin(cls, a)));

/** Current classes first, then the classes you could start. A new class needs its own and every current class's requirements. */
export function classOptions(c: Character): ClassOption[] {
  const srd = srdOf(c);
  const mine = c.classes.map((k) => ({ k, cls: classOfEntry(c, k)! })).filter((x) => x.cls);
  const currentOk = mine.every((x) => meets(c, x.cls));
  const out: ClassOption[] = mine.map(({ k, cls }) => ({ cls, level: k.level + 1, current: true, ok: k.level < 20, need: '' }));
  for (const cls of srd.classes) {
    if (mine.some((x) => x.cls.id === cls.id)) continue;
    const own = meets(c, cls);
    const need = !own ? `needs ${multiclassNeed(cls)}` : !currentOk ? `your ${mine.filter((x) => !meets(c, x.cls)).map((x) => `${x.cls.name} needs ${multiclassNeed(x.cls)}`).join(', ')}` : `${multiclassNeed(cls)} ✓`;
    out.push({ cls, level: 1, current: false, ok: own && currentOk, need });
  }
  return out;
}

export const chosenClass = (c: Character, d: LevelDraft): SrdClass | null => srdOf(c).classes.find((x) => x.id === d.classId) ?? null;
/** The class level being gained. */
export const newClassLevel = (c: Character, d: LevelDraft): number => (d.classId ? (entryFor(c, d.classId)?.level ?? 0) + 1 : 0);
const levelRow = (cls: SrdClass, level: number): SrdClassLevel | null => cls.levels[level - 1] ?? null;
const isNewClass = (c: Character, d: LevelDraft) => !!d.classId && !entryFor(c, d.classId);

// ---------- step 2: hit points ----------

export const averageHp = (hitDie: number): number => Math.floor(hitDie / 2) + 1;

/** The sheet as requirements see it: with the new class level and what this level gives. */
export function sheetAt(c: Character, d: LevelDraft): Character {
  const cls = chosenClass(c, d);
  if (!cls) return c;
  const level = newClassLevel(c, d), sub = chosenSubclass(c, d), entry = entryFor(c, cls.id);
  const next: ClassEntry = { ...(entry ?? { hitDie: cls.hitDie, hitDiceUsed: 0 }), name: entry?.name ?? cls.name, classId: cls.id, level, ...(sub ? { subclass: sub.name, subclassId: sub.id } : {}) };
  const names = [...newClassFeatures(c, d), ...newSubclassFeatures(c, d)].map((f) => f.name).concat(...Object.values(d.choices), d.invocations);
  return { ...c, classes: entry ? c.classes.map((k) => (k === entry ? next : k)) : [...c.classes, next], features: [...c.features, ...names.map((name): Feature => ({ id: name, name, source: '', description: '', usesMax: 0, usesUsed: 0, recharge: 'long' }))] };
}
/** Options of a choice this level can take. */
export const levelChoiceOptions = (c: Character, d: LevelDraft, ch: ClassChoice): string[] => choiceOptions(sheetAt(c, d), ch);

/** Ability scores after this level's ASI or feat. */
export function scoresAfter(c: Character, d: LevelDraft): Record<Ability, number> {
  const from = lessonsSheet(c, d);
  let out = { ...from.abilities };
  const lesson = lessonsPicked(d) ? lessonAsk(from, d.lessons) : null;
  if (lesson) out = raiseScores(out, lesson, d.lessons?.answers);
  for (const { key, ask } of levelAskers(c, d)) Object.assign(out, raiseScores(out, ask, d.asked?.[key]));
  if (!asiDue(c, d)) return out;
  const { mode, abilities } = d.asi;
  const feat = pickedLevelFeat(c, d);
  if (feat) return raiseScores(out, feat, d.asi.answers);
  if (mode === 'two' && abilities[0]) out[abilities[0]] = Math.min(20, out[abilities[0]] + 2);
  if (mode === 'split') for (const a of abilities.slice(0, 2)) out[a] = Math.min(20, out[a] + 1);
  return out;
}
/** The feat taken instead of an Ability Score Improvement. */
export const pickedLevelFeat = (c: Character, d: LevelDraft): SrdLevelFeat | undefined =>
  (d.asi.mode === 'feat' && asiDue(c, d) ? srdOf(c).levelFeats.find((f) => f.id === d.asi.featId) : undefined);

const has = (c: Character, name: string) => c.features.some((f) => f.name === name || f.name.startsWith(`${name} (`));

/** Max HP gained: the die (average or roll) + CON modifier (min 1), plus per-level bonuses and a raised CON. */
export function hpGain(c: Character, d: LevelDraft): { die: number; con: number; bonus: number; total: number } {
  const cls = chosenClass(c, d);
  if (!cls) return { die: 0, con: 0, bonus: 0, total: 0 };
  const die = d.hp.mode === 'average' ? averageHp(cls.hitDie) : Math.min(cls.hitDie, Math.max(0, d.hp.roll ?? 0));
  const after = scoresAfter(c, d);
  const con = modifier(after.con);
  const raised = (modifier(after.con) - modifier(c.abilities.con)) * totalLevel(c);
  let bonus = raised;
  if (has(c, 'Dwarven Toughness')) bonus += 1;
  if (has(c, 'Tough')) bonus += 2;
  // Features from Library books: what is already there, and new ones for every level so far.
  bonus += featureHp(c) + newFx(c, d).reduce((n, fx) => n + (fx?.hpPerLevel ?? 0), 0) * (totalLevel(c) + 1);
  const level = newClassLevel(c, d);
  if (keyOf(cls) === 'sorcerer') {
    if (has(c, 'Draconic Resilience')) bonus += 1;
    else if (newSubclassFeatures(c, d).some((f) => f.name === 'Draconic Resilience')) bonus += c.edition === '2024' ? level : 1;
  }
  return { die, con, bonus, total: Math.max(1, die + con) + bonus };
}

// ---------- step 3: features and subclass ----------

/** Subclass options when this level is the one that picks a subclass. */
export function subclassChoices(c: Character, d: LevelDraft): SrdSubclass[] {
  const cls = chosenClass(c, d);
  if (!cls) return [];
  const entry = entryFor(c, cls.id);
  if (entry && subclassOf(c, entry)) return [];
  return newClassLevel(c, d) >= cls.subclassLevel ? cls.subclasses : [];
}

const chosenSubclass = (c: Character, d: LevelDraft): SrdSubclass | null => {
  const cls = chosenClass(c, d);
  if (!cls) return null;
  const entry = entryFor(c, cls.id);
  const had = entry ? subclassOf(c, entry) : null;
  return had ?? cls.subclasses.find((s) => s.id === d.subclassId) ?? null;
};

/** Effects of everything this level adds (class, subclass and feat features from Library books). */
function newFx(c: Character, d: LevelDraft): (FeatureFx | undefined)[] {
  const picking = subclassChoices(c, d).length > 0;
  const options = levelChoices(c, d).flatMap((ch) => (ch.options ?? []).filter((o) => d.choices[ch.id]?.includes(o.name)));
  const feat = pickedLevelFeat(c, d);
  const lesson = lessonsPicked(d) ? pickedFeat(c, d.lessons) : undefined;
  return [...newClassFeatures(c, d), ...newSubclassFeatures(c, d), ...options].map((f) => f.fx).concat(picking ? chosenSubclass(c, d)?.fx : undefined, feat?.fx, lesson?.fx, ...levelAskers(c, d).flatMap(({ key, ask }) => pickedOptionFx(ask, d.asked?.[key])), ...pickedOptionFx(feat, d.asi.answers), ...pickedOptionFx(lesson, d.lessons?.answers));
}

/** Class features this level adds (placeholders for the subclass and ASI are already left out of the data). */
export function newClassFeatures(c: Character, d: LevelDraft): Named[] {
  const cls = chosenClass(c, d);
  const row = cls && levelRow(cls, newClassLevel(c, d));
  return row?.features ?? [];
}

/** Subclass features this level adds; all of them up to this level when the subclass is picked now. */
export function newSubclassFeatures(c: Character, d: LevelDraft): (Named & { level: number })[] {
  const sub = chosenSubclass(c, d);
  if (!sub) return [];
  const level = newClassLevel(c, d);
  const picking = subclassChoices(c, d).length > 0;
  return sub.features.filter((f) => (picking ? f.level <= level : f.level === level));
}

/** Option choices this level asks for (fighting style, metamagic, pact boon, favored enemy…). */
export function levelChoices(c: Character, d: LevelDraft): ClassChoice[] {
  const cls = chosenClass(c, d);
  if (!cls) return [];
  const level = newClassLevel(c, d);
  const list = level === 1 ? cls.choices : levelRow(cls, level)?.choices ?? [];
  const out = list.filter((ch) => ch.kind !== 'expertise' && ch.id !== 'invocation' && !(keyOf(cls) === 'sorcerer' && ch.id.startsWith('metamagic')));
  // Metamagic comes from our own list for both editions (the 2024 data has the options only inside the feature text).
  const meta = keyOf(cls) === 'sorcerer' ? metamagicGain(c.edition, level) : 0;
  if (meta > 0) out.push({ id: 'metamagic', label: 'Metamagic', kind: 'option', count: meta, options: metamagicList(c.edition).map((o) => ({ name: o.name, desc: `Cost: ${costText(o)}. ${o.desc}` })) });
  const sub = chosenSubclass(c, d);
  const picking = subclassChoices(c, d).length > 0;
  if (sub && cls.subclass && cls.subclass.name === sub.name && picking) out.push(...cls.subclass.choices);
  if (sub) out.push(...sub.choices.filter((ch) => ch.kind !== 'expertise' && (picking ? ch.level <= level : ch.level === level)));
  return out;
}

/** Picked options that ask for something themselves (books only). */
export function levelAskers(c: Character, d: LevelDraft): { key: string; ask: Asking; feature: string }[] {
  const cls = chosenClass(c, d);
  const ability = cls && withSubclassMagic(cls, chosenSubclass(c, d)).spellcasting?.ability;
  return levelChoices(c, d).filter((ch) => ch.kind === 'option').flatMap((ch) => (ch.options ?? []).filter((o) => d.choices[ch.id]?.includes(o.name))
    .flatMap((o) => { const ask = optionAsk(o, ability); return ask ? [{ key: `${ch.id}-${o.name}`, ask, feature: `${ch.label}: ${o.name}` }] : []; }));
}

export { choiceOptions };

/** 2024 Sorcerer: when gaining a sorcerer level you may replace one known Metamagic option. Returns the choices, or null. */
export function metaSwapOptions(c: Character, d: LevelDraft): { from: string[]; to: string[] } | null {
  const cls = chosenClass(c, d);
  if (!cls || keyOf(cls) !== 'sorcerer' || c.edition !== '2024') return null;
  const known = knownMetamagic(c).map((o) => o.name);
  if (!known.length) return null;
  const picked = d.choices.metamagic ?? [];
  return { from: known, to: metamagicList(c.edition).map((o) => o.name).filter((n) => !known.includes(n) && !picked.includes(n)) };
}

export function expertiseCount(c: Character, d: LevelDraft): number {
  const cls = chosenClass(c, d);
  if (!cls) return 0;
  const level = newClassLevel(c, d);
  const sub = chosenSubclass(c, d);
  const fromSub = (sub?.choices ?? []).filter((ch) => ch.kind === 'expertise' && (subclassChoices(c, d).length ? ch.level <= level : ch.level === level)).reduce((n, ch) => n + ch.count, 0);
  if (level === 1) return (cls.choices.find((ch) => ch.kind === 'expertise')?.count ?? 0) + fromSub;
  if (isScholar(c, d)) return 1 + fromSub;
  return (levelRow(cls, level)?.expertise ?? 0) + fromSub;
}

/** 2024 wizard Scholar: Expertise in one of these skills. */
const SCHOLAR = ['arcana', 'history', 'investigation', 'medicine', 'nature', 'religion'];
const isScholar = (c: Character, d: LevelDraft) => newClassFeatures(c, d).some((f) => f.name === 'Scholar');

/** Skills that can get expertise: proficient ones that don't have it yet (plus this level's new skills). */
export function expertiseOptions(c: Character, d: LevelDraft): string[] {
  return SKILLS.map((s) => s.id).filter((id) => (c.skills[id] === 1 || d.skills.includes(id)) && c.skills[id] !== 2 && (!isScholar(c, d) || SCHOLAR.includes(id)));
}

export function invocationCount(c: Character, d: LevelDraft): number {
  const cls = chosenClass(c, d);
  if (!cls) return 0;
  const level = newClassLevel(c, d);
  const now = levelRow(cls, level)?.invocations ?? 0;
  const gain = now - (level > 1 ? levelRow(cls, level - 1)?.invocations ?? 0 : 0);
  // Up to v1.105 the 2014 table gave the invocations of levels 5 and 7 a level early: a sheet that has them gets no extra one.
  return c.edition === '2014' ? Math.max(0, Math.min(gain, now - knownInvocations(c).length)) : gain;
}

/** What the prerequisites are checked against: the new warlock level, known and picked invocations, pact boon, spells. */
export function invocationContext(c: Character, d: LevelDraft): InvocationContext {
  const gone = c.features.find((f) => f.id === d.invSwap?.from);
  return {
    edition: c.edition,
    warlockLevel: newClassLevel(c, d),
    have: [...knownInvocations({ features: c.features.filter((f) => f !== gone) }), ...d.invocations, ...(gone && d.invSwap?.to ? [d.invSwap.to] : [])],
    pact: pactBoon(c) ?? d.choices['pact-boon']?.[0] ?? null,
    spells: [...c.spells.map((s) => s.srdId ?? ''), ...Object.values(d.spells).flat()],
    lacks: (needs) => checkNeeds(sheetAt(c, d), needs).no,
  };
}

/** Invocations the warlock can pick at this level. */
export function levelInvocationOptions(c: Character, d: LevelDraft): Invocation[] {
  if (invocationCount(c, d) <= 0) return [];
  return invocationOptions(invocationContext(c, d), knownInvocations(c), d.invocations).filter((x) => x.name !== d.invSwap?.to || d.invocations.includes(x.name));
}

const bareInvocation = (name: string) => name.replace(PREFIX, '').replace(/ \([^)]*\)$/, '').trim();

/** Gaining a warlock level lets you replace one known invocation. Returns the known ones and what can come instead, or null. */
export function invocationSwapOptions(c: Character, d: LevelDraft): { from: { id: string; name: string }[]; to: Invocation[] } | null {
  const cls = chosenClass(c, d);
  if (!cls || keyOf(cls) !== 'warlock') return null;
  const from = c.features.filter((f) => f.name.startsWith(PREFIX)).map((f) => ({ id: f.id, name: f.name.slice(PREFIX.length) }));
  if (!from.length) return null;
  const old = from.find((f) => f.id === d.invSwap?.from);
  const x = invocationContext(c, { ...d, invSwap: d.invSwap?.from ? { from: d.invSwap.from, to: '' } : null });
  return { from, to: invocationOptions(x, knownInvocations(c), []).filter((i) => !d.invocations.includes(i.name) && (!old || i.name !== bareInvocation(old.name))) };
}

/** What picked invocations need that the app can't check. */
export const invocationAsks = (c: Character, d: LevelDraft): { name: string; text: string }[] =>
  [...d.invocations, ...(d.invSwap?.to ? [d.invSwap.to] : [])].flatMap((name) => checkNeeds(sheetAt(c, d), findInvocation(c.edition, name)?.needs).ask.map((text) => ({ name, text })));

/** Is Lessons of the First Ones among this level's invocations (new or swapped in)? */
export const lessonsPicked = (d: LevelDraft): boolean => d.invocations.includes(LESSONS) || (!!d.invSwap?.from && d.invSwap.to === LESSONS);
/** The sheet the Lessons feat is picked for: without the feat of a Lessons that is being swapped away. */
export function lessonsSheet(c: Character, d: LevelDraft): Character {
  const old = c.features.find((f) => f.id === d.invSwap?.from);
  return old ? removeOriginFeat(c, old) : c;
}
/** Skills, spells and expertise the class's own picks of this level take. */
const levelTaken = (c: Character, d: LevelDraft): Taken => ({
  expertise: d.expertise,
  skills: [...d.skills, ...levelChoices(c, d).filter((ch) => ch.kind === 'skill').flatMap((ch) => (ch.options ?? []).filter((o) => d.choices[ch.id]?.includes(o.name)).map((o) => o.skill ?? ''))],
  spells: [...Object.values(d.spells).flat(), ...swappedIn(d), ...subclassSpells(c, d)],
});
/** What picked options, the level's feat and the Lessons feat take, except for one of them ('feat', 'lessons' or an option's key). */
function takenExcept(c: Character, d: LevelDraft, except: string): Taken {
  const l = lessonsPicked(d) ? d.lessons : null;
  const asks: { key: string; ask: Asking | null | undefined; a: FeatAnswers | null | undefined }[] = [
    ...levelAskers(c, d).map((x) => ({ ...x, a: d.asked?.[x.key] })),
    { key: 'feat', ask: pickedLevelFeat(c, d), a: d.asi.answers }, { key: 'lessons', ask: lessonAsk(c, l), a: l?.answers },
  ].filter((x) => x.key !== except && x.ask);
  const own = levelTaken(c, d);
  return {
    skills: [...own.skills, ...asks.flatMap((x) => askedSkills(x.ask, x.a))],
    spells: [...own.spells, ...asks.flatMap((x) => askedSpells(x.a)), ...(except !== 'lessons' && l ? [...l.cantrips, ...l.spell] : [])],
    expertise: [...(own.expertise ?? []), ...asks.flatMap((x) => x.a?.expertise ?? [])],
    training: asks.flatMap((x) => askedTraining(x.ask, x.a)),
  };
}
export const optionTaken = (c: Character, d: LevelDraft, key: string): Taken => takenExcept(c, d, key);
const optionSpells = (c: Character, d: LevelDraft): string[] => levelAskers(c, d).flatMap((x) => askedSpells(d.asked?.[x.key]));
const lessonsSpells = (d: LevelDraft): string[] => (lessonsPicked(d) && d.lessons ? [...d.lessons.cantrips, ...d.lessons.spell, ...askedSpells(d.lessons.answers)] : []);
const featSpellIds = (d: LevelDraft): string[] => (d.asi.mode === 'feat' ? askedSpells(d.asi.answers) : []);
/** What is already taken for the Lessons feat, and for the feat taken instead of an Ability Score Improvement. */
export const lessonsTaken = (c: Character, d: LevelDraft): Taken => takenExcept(c, d, 'lessons');
export const featTaken = (c: Character, d: LevelDraft): Taken => takenExcept(c, d, 'feat');

/** 2024: how many more weapons get Weapon Mastery at this class level. */
export function masteryGain(c: Character, d: LevelDraft): number {
  const cls = chosenClass(c, d);
  if (!cls || c.edition !== '2024') return 0;
  const level = newClassLevel(c, d);
  const now = levelRow(cls, level)?.masteries ?? 0;
  const before = level > 1 ? levelRow(cls, level - 1)?.masteries ?? 0 : 0;
  return Math.max(0, now - before);
}

/** Weapons with a mastery property the character is proficient with and has not mastered yet (Barbarians: melee only). */
export function masteryOptions(c: Character, d: LevelDraft): SrdWeapon[] {
  const cls = chosenClass(c, d);
  if (!cls) return [];
  const profs = new Set([
    ...Object.keys(c.profSources ?? {}).filter((k) => k.startsWith('weapon:')).map((k) => k.slice(7)),
    ...multiclassProfs(c, d), ...(c.locked ? [] : ['simple-weapon', 'martial-weapon']),
  ].map(weaponKey));
  const known = c.masteries.split(',').map((m) => weaponKey(m.replace(/\(.*\)/, ''))).filter(Boolean);
  return srdOf(c).weapons.filter((w) => w.mastery && !known.includes(weaponKey(w.name)) && !known.includes(weaponKey(w.id))
    && ((w.category === 'Simple' && profs.has('simple-weapon')) || (w.category === 'Martial' && profs.has('martial-weapon')) || profs.has(weaponKey(w.id)) || profs.has(weaponKey(w.name)))
    && !(keyOf(cls) === 'barbarian' && w.ranged));
}

/** A new class's multiclass skill pick, if it gives one. */
export function multiclassSkills(c: Character, d: LevelDraft): { choose: number; from: string[] } | null {
  const cls = chosenClass(c, d);
  if (!cls || !isNewClass(c, d) || !cls.multiclass.skillChoice) return null;
  const sc = cls.multiclass.skillChoice;
  return { choose: sc.choose, from: sc.from.filter((s) => !c.skills[s]) };
}

export function multiclassProfs(c: Character, d: LevelDraft): string[] {
  const cls = chosenClass(c, d);
  return cls && isNewClass(c, d) ? cls.multiclass.profs : [];
}

const hasFeatureStep = (c: Character, d: LevelDraft) =>
  newClassFeatures(c, d).length > 0 || subclassChoices(c, d).length > 0 || newSubclassFeatures(c, d).length > 0
  || levelChoices(c, d).length > 0 || expertiseCount(c, d) > 0 || invocationCount(c, d) > 0 || masteryGain(c, d) > 0 || !!multiclassSkills(c, d) || multiclassProfs(c, d).length > 0
  || !!metaSwapOptions(c, d) || !!invocationSwapOptions(c, d) || newSpeciesSpells(c, d).length > 0;

/** Species spells this character level brings (2024 lineages, 2014 tiefling). */
export const newSpeciesSpells = (c: Character, d: LevelDraft): string[] => (d.classId ? speciesSpellsGained(c, totalLevel(c) + 1).map((s) => s.id) : []);

// ---------- step 4: ASI or feat ----------

export function asiDue(c: Character, d: LevelDraft): boolean {
  const cls = chosenClass(c, d);
  const row = cls && levelRow(cls, newClassLevel(c, d));
  return !!row && (row.asi || row.epicBoon);
}

export const epicBoonDue = (c: Character, d: LevelDraft): boolean => {
  const cls = chosenClass(c, d);
  return !!cls && !!levelRow(cls, newClassLevel(c, d))?.epicBoon;
};

/** Feats this level can take, with whether the character qualifies. */
export function featOptions(c: Character, d: LevelDraft): { feat: SrdLevelFeat; ok: boolean; need: string }[] {
  const level = totalLevel(c) + 1;
  const boons = epicBoonDue(c, d);
  const sheet = sheetAt(c, d);
  const known = facts(sheet);
  return srdOf(c).levelFeats
    .filter((f) => f.type !== 'epic-boon' || boons)
    .filter((f) => !c.features.some((x) => x.name === f.name || x.name.startsWith(`${f.name} (`)))
    .map((feat) => {
      const missing = (feat.scoreAll ?? []).filter((s) => c.abilities[s.ability] < s.min);
      const scoreOk = (!feat.scoreAny.length || feat.scoreAny.some((s) => c.abilities[s.ability] >= s.min)) && !missing.length;
      const levelOk = level >= feat.minLevel;
      const lacks = checkNeeds(sheet, feat.needs, known).no;
      const need = [!levelOk && `level ${feat.minLevel}`, !scoreOk && [feat.scoreAny.map((s) => `${s.ability.toUpperCase()} ${s.min}`).join(' or '), ...missing.map((s) => `${s.ability.toUpperCase()} ${s.min}`)].filter(Boolean).join(', '), ...lacks].filter(Boolean).join(', ');
      return { feat, ok: scoreOk && levelOk && !lacks.length, need };
    });
}

// ---------- step 5: spells ----------

export interface LevelSpellGroup { key: string; label: string; count: number; options: string[]; hint?: string; prepared: boolean }

/** Highest spell level a class can cast at a class level (from its own table). */
export function maxSpellLevel(cls: SrdClass, level: number): number {
  const slots = levelRow(cls, level)?.slots ?? [];
  let max = 0;
  slots.forEach((n, i) => { if (n > 0) max = i + 1; });
  return max;
}

/** 2014 cleric, druid and paladin prepare ability modifier + level (paladin: half level), at least 1. */
function prepared2014(c: Character, cls: SrdClass, level: number): number {
  if (level < 1 || maxSpellLevel(cls, level) === 0) return 0;
  const mod = modifier(c.abilities[cls.spellcasting!.ability]);
  return Math.max(1, mod + ((cls.preparedBy ?? (keyOf(cls) === 'paladin' ? 'half' : 'level')) === 'half' ? Math.floor(level / 2) : level));
}

export function levelSpellGroups(c: Character, d: LevelDraft): LevelSpellGroup[] {
  const base = chosenClass(c, d);
  if (!base) return [];
  // A subclass can bring the magic itself (third casters).
  const cls = withSubclassMagic(base, chosenSubclass(c, d));
  const srd = srdOf(c);
  const level = newClassLevel(c, d);
  const row = levelRow(cls, level);
  // Nothing was learned before a subclass that brings the magic is picked.
  const prev = level > 1 && !(cls !== base && subclassChoices(c, d).length) ? levelRow(cls, level - 1) : null;
  if (!row) return [];
  const max = maxSpellLevel(cls, level);
  const owned = new Set(c.spells.map((s) => s.srdId).filter(Boolean));
  // A 2014 patron adds spells to the list the warlock learns from.
  const sub = chosenSubclass(c, d);
  const extra = new Set(sub?.expandedList ? sub.spells.map((s) => s.id) : []);
  const list = (from: number, to: number) => srd.spells.filter((s) => (s.classes.includes(spellListOf(cls)) || (s.level > 0 && extra.has(s.id))) && s.level >= from && s.level <= to && !owned.has(s.id))
    .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name)).map((s) => s.id);
  const groups: LevelSpellGroup[] = [];
  const cantrips = row.cantrips - (prev?.cantrips ?? 0);
  if (cls.spellcasting && cantrips > 0) groups.push({ key: 'cantrips', label: `${cls.name} cantrips`, count: cantrips, options: list(0, 0), prepared: true });
  // Options that teach cantrips from a list: Blessed Warrior, Druidic Warrior, and a multiclass Thaumaturge or Magician.
  for (const ch of levelChoices(c, d)) for (const o of ch.options ?? []) {
    if (!o.cantrips || !d.choices[ch.id]?.includes(o.name)) continue;
    const from = o.cantripsFrom ?? cls.id;
    groups.push({ key: `cantrips-${ch.id}`, label: `${o.name} cantrips`, count: o.cantrips, prepared: true,
      options: srd.spells.filter((s) => s.level === 0 && s.classes.includes(from) && !owned.has(s.id)).map((s) => s.id) });
  }
  // Spells a Library feature lets you pick from a class list.
  const picks = [...(row.spellPicks ?? []), ...(sub?.spellPicks ?? []).filter((p) => (subclassChoices(c, d).length ? p.level <= level : p.level === level))];
  for (const p of picks) groups.push({ key: `pick-${p.key}`, label: p.label, count: p.count, prepared: true,
    options: srd.spells.filter((s) => s.classes.includes(p.list) && !owned.has(s.id) && (p.cantrips ? s.level === 0 : s.level > 0 && s.level <= Math.min(p.maxLevel ?? 9, Math.max(1, max)))).map((s) => s.id) });
  // 2014 Circle of the Land: one more druid cantrip.
  if (newSubclassFeatures(c, d).some((f) => f.name === 'Bonus Cantrip')) groups.push({ key: 'bonus-cantrip', label: 'Bonus Cantrip', count: 1, options: list(0, 0), prepared: true });
  if (max === 0 || !cls.spellcasting) return groups;
  if (cls.spellcasting.spellbook > 0) {
    groups.push({ key: 'spellbook', label: 'Spellbook', count: level === 1 ? cls.spellcasting.spellbook : cls.bookPerLevel ?? 2, options: list(1, max), prepared: false,
      hint: `Spells of level ${max === 1 ? '1' : `1 to ${max}`} for your spellbook. Mark the ones you prepare on the Spells tab.` });
    return groups;
  }
  const known2014 = c.edition === '2014' && row.prepared !== null;
  const count = c.edition === '2014' && !known2014
    ? prepared2014(c, cls, level) - prepared2014(c, cls, level - 1)
    : (row.prepared ?? 0) - (prev?.prepared ?? 0);
  const anyList = (lists: string[] | null, from: number, to: number) => srd.spells
    .filter((s) => s.level >= from && s.level <= to && !owned.has(s.id) && (!lists || s.classes.some((x) => lists.includes(x))))
    .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name)).map((s) => s.id);
  // Bard: Magical Secrets opens other spell lists; the College of Lore learns two more spells at level 6.
  const secrets = keyOf(cls) === 'bard' && (c.edition === '2024' ? level >= 10 : [10, 14, 18].includes(level));
  const secretLists = c.edition === '2024' ? ['bard', 'cleric', 'druid', 'wizard'] : null;
  const lore = newSubclassFeatures(c, d).find((f) => f.name === 'Magical Discoveries' || f.name === 'Additional Magical Secrets');
  if (lore) groups.push({ key: 'discoveries', label: lore.name, count: 2, prepared: true, options: anyList(c.edition === '2024' ? ['cleric', 'druid', 'wizard'] : null, 0, max),
    hint: c.edition === '2024' ? 'From the Cleric, Druid or Wizard list. Always prepared.' : 'From any class.' });
  // Warlock: one spell of level 6, 7, 8 and 9, cast once per long rest without a slot.
  const arcanum = keyOf(cls) === 'warlock' && [11, 13, 15, 17].includes(level) ? (level + 1) / 2 : 0;
  if (arcanum) groups.push({ key: 'arcanum', label: `Mystic Arcanum (level ${arcanum})`, count: 1, prepared: true, options: list(arcanum, arcanum), hint: 'Cast it once per long rest without a spell slot.' });
  if (count > 0) {
    groups.push({
      key: 'spells', label: known2014 ? 'New spells known' : 'More prepared spells', count, options: secrets ? anyList(secretLists, c.edition === '2024' ? 1 : 0, max) : list(1, max), prepared: true,
      hint: known2014 ? `Spells of level ${max === 1 ? '1' : `1 to ${max}`}.` : `You prepare ${count} more. You can change prepared spells after a long rest.`,
    });
  }
  return groups;
}

/**
 * Classes that know their spells may replace one when they gain a level: 2014 classes with a "spells known" number, and
 * the 2024 bard, sorcerer and warlock. Returns the spells that can go and those that can come, or null.
 */
export function spellSwapOptions(c: Character, d: LevelDraft): { cls: string; max: number; from: { id: string; name: string; level: number }[]; to: string[] } | null {
  const base = chosenClass(c, d);
  const level = newClassLevel(c, d);
  if (!base || level < 2) return null;
  const sub = chosenSubclass(c, d);
  const cls = withSubclassMagic(base, sub);
  const max = maxSpellLevel(cls, level);
  if (!cls.spellcasting || cls.spellcasting.spellbook > 0 || !max) return null;
  if (c.edition === '2014' ? (levelRow(cls, level)?.prepared ?? null) === null : !['bard', 'sorcerer', 'warlock'].includes(keyOf(cls))) return null;
  // Sheets from before spells kept their source: a spell without one is the first class's, unless it has its own ability.
  const first = classOfEntry(c, c.classes[0])?.id === base.id;
  const from = c.spells.filter((s) => s.level > 0 && (s.source ? s.source === cls.name : first && (!s.ability || s.ability === cls.spellcasting!.ability)))
    .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name)).map((s) => ({ id: s.id, name: s.name, level: s.level }));
  if (!from.length) return null;
  // 2024 Magical Secrets also covers replaced spells.
  const lists = c.edition === '2024' && keyOf(cls) === 'bard' && level >= 10 ? ['bard', 'cleric', 'druid', 'wizard'] : [spellListOf(cls)];
  const extra = new Set(sub?.expandedList ? sub.spells.map((s) => s.id) : []);
  const taken = new Set([...c.spells.map((s) => s.srdId), ...Object.values(d.spells).flat(), ...subclassSpells(c, d), ...lessonsSpells(d), ...featSpellIds(d), ...(d.arcanumSwap?.to ? [d.arcanumSwap.to] : [])]);
  const to = srdOf(c).spells.filter((s) => s.level > 0 && s.level <= max && !taken.has(s.id) && (extra.has(s.id) || s.classes.some((x) => lists.includes(x))))
    .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name)).map((s) => s.id);
  return to.length ? { cls: cls.name, max, from, to } : null;
}

/** Spells this level's optional swaps bring in. */
const swappedIn = (d: LevelDraft): string[] => [d.spellSwap, d.cantripSwap, d.arcanumSwap].flatMap((s) => (s?.from && s.to ? [s.to] : []));

type SwapOptions = { cls: string; from: { id: string; name: string; level: number }[]; to: string[] };
const byName = (a: { level: number; name: string }, b: { level: number; name: string }) => a.level - b.level || a.name.localeCompare(b.name);
/** The cantrips of a class on the sheet and those that can replace one. */
function cantripsOf(c: Character, cls: SrdClass, taken: string[]): SwapOptions | null {
  // Blessed Warrior and Druidic Warrior: a paladin's cleric cantrips, a ranger's druid cantrips.
  const from = c.features.some((f) => /\bBlessed Warrior$/.test(f.name)) && keyOf(cls) === 'paladin' ? 'cleric'
    : c.features.some((f) => /\bDruidic Warrior$/.test(f.name)) && keyOf(cls) === 'ranger' ? 'druid' : cls.spellcasting?.cantrips || cls.levels.some((l) => l.cantrips > 0) ? spellListOf(cls) : null;
  if (!from || !cls.spellcasting) return null;
  const first = classOfEntry(c, c.classes[0])?.id === cls.id;
  const mine = c.spells.filter((s) => s.level === 0 && (s.source ? s.source === cls.name : first && (!s.ability || s.ability === cls.spellcasting!.ability)));
  const gone = new Set([...c.spells.map((s) => s.srdId), ...taken]);
  const to = srdOf(c).spells.filter((s) => s.level === 0 && s.classes.includes(from) && !gone.has(s.id)).sort(byName).map((s) => s.id);
  return mine.length && to.length ? { cls: cls.name, from: mine.sort(byName).map(({ id, name, level }) => ({ id, name, level })), to } : null;
}

/** 2024: gaining a level lets a class replace one of its cantrips. Wizards do it after a long rest instead. */
export function cantripSwapOptions(c: Character, d: LevelDraft): SwapOptions | null {
  const base = chosenClass(c, d);
  if (!base || c.edition !== '2024' || newClassLevel(c, d) < 2 || keyOf(base) === 'wizard') return null;
  return cantripsOf(c, withSubclassMagic(base, chosenSubclass(c, d)), [...Object.values(d.spells).flat(), ...lessonsSpells(d), ...featSpellIds(d), ...optionSpells(c, d)]);
}

/** 2024 wizard: one cantrip can be replaced after a long rest. */
export function restCantripSwap(c: Character): SwapOptions | null {
  const cls = c.locked && c.edition === '2024' ? c.classes.map((k) => classOfEntry(c, k)).find((x) => x && keyOf(x) === 'wizard') : null;
  return cls ? cantripsOf(c, cls, []) : null;
}
export function swapCantrip(c: Character, swap: { from: string; to: string }): Character {
  const old = c.spells.find((s) => s.id === swap.from), next = srdOf(c).spells.find((s) => s.id === swap.to);
  if (!old || !next) return c;
  return { ...c, spells: c.spells.map((s) => (s === old ? { ...srdSpell(next), id: newId(), prepared: true, ...(old.source ? { source: old.source } : {}), ...(old.ability ? { ability: old.ability } : {}) } : s)),
    spellcasting: c.spellcasting.concentration === old.name ? { ...c.spellcasting, concentration: '' } : c.spellcasting };
}

/** 2024 warlock: gaining a level lets you replace one Mystic Arcanum spell with another warlock spell of the same level. */
export function arcanumSwapOptions(c: Character, d: LevelDraft): SwapOptions | null {
  const cls = chosenClass(c, d);
  if (!cls || c.edition !== '2024' || keyOf(cls) !== 'warlock') return null;
  const from = c.spells.filter((s) => s.source === ARCANUM).sort(byName).map(({ id, name, level }) => ({ id, name, level }));
  if (!from.length) return null;
  const old = from.find((s) => s.id === d.arcanumSwap?.from);
  const gone = new Set([...c.spells.map((s) => s.srdId), ...Object.values(d.spells).flat(), ...(d.spellSwap?.to ? [d.spellSwap.to] : []), ...subclassSpells(c, d)]);
  return { cls: cls.name, from, to: old ? srdOf(c).spells.filter((s) => s.level === old.level && s.classes.includes(spellListOf(cls)) && !gone.has(s.id)).sort(byName).map((s) => s.id) : [] };
}

/** Spells a subclass always has (2014 domain and oath spells) that this level adds. */
export function subclassSpells(c: Character, d: LevelDraft): string[] {
  const sub = chosenSubclass(c, d);
  if (!sub || sub.expandedList) return [];
  const level = newClassLevel(c, d);
  const picking = subclassChoices(c, d).length > 0;
  const land = d.choices.land?.[0] ?? knownLand(c);
  const owned = new Set(c.spells.map((s) => s.srdId));
  return sub.spells.filter((s) => (picking ? s.level <= level : s.level === level) && (!s.land || s.land === land) && !owned.has(s.id)).map((s) => s.id);
}

const LAND = 'Circle Land: ';
/** Circle of the Land: the land chosen (2024: chosen again after each long rest). */
export const knownLand = (c: Character): string | null => c.features.find((f) => f.name.startsWith(LAND))?.name.slice(LAND.length) ?? null;

/** The lands to choose from after a long rest, or null for everyone else. */
export function landOptions(c: Character): string[] | null {
  if (c.edition !== '2024' || !c.locked || !knownLand(c)) return null;
  const sub = SRD['2024'].classes.find((x) => x.id === 'druid')!.subclasses[0];
  return sub.choices.find((ch) => ch.id === 'land')!.options!.map((o) => o.name);
}

/** Change the land: its circle spells replace the old land's. Spells the druid also has from elsewhere stay. */
export function setLand(c: Character, land: string): Character {
  const cls = SRD['2024'].classes.find((x) => x.id === 'druid')!;
  const sub = cls.subclasses[0];
  const option = sub.choices.find((ch) => ch.id === 'land')?.options?.find((o) => o.name === land);
  if (!option || knownLand(c) === land) return c;
  const circle = new Set(sub.spells.map((s) => s.id));
  const n: Character = {
    ...c,
    features: c.features.map((f) => (f.name.startsWith(LAND) ? { ...f, name: `${LAND}${land}`, description: option.desc } : f)),
    spells: c.spells.filter((s) => !(s.source === sub.name && circle.has(s.srdId ?? ''))),
  };
  if (!n.spells.some((s) => s.name === n.spellcasting.concentration)) n.spellcasting = { ...n.spellcasting, concentration: '' };
  return addSubclassSpells(n);
}

/** Add the always-prepared subclass spells the sheet's class levels give and that are missing. */
function addSubclassSpells(c: Character): Character {
  const spells = [...c.spells];
  for (const k of c.classes) {
    const cls = classOfEntry(c, k);
    const sub = cls && subclassOf(c, k);
    if (!cls || !sub || sub.expandedList) continue;
    for (const x of sub.spells) {
      if (x.level > k.level || (x.land && x.land !== knownLand(c)) || spells.some((s) => s.srdId === x.id)) continue;
      const s = srdOf(c).spells.find((y) => y.id === x.id);
      if (s) { const cast = withSubclassMagic(cls, sub).spellcasting; spells.push({ ...srdSpell(s), id: newId(), prepared: true, source: sub.name, ...(cast ? { ability: cast.ability } : {}) }); }
    }
  }
  return spells.length === c.spells.length ? c : { ...c, spells };
}

export function spellGroupOptions(c: Character, d: LevelDraft, g: LevelSpellGroup): string[] {
  const taken = new Set([...levelSpellGroups(c, d).filter((x) => x.key !== g.key).flatMap((x) => d.spells[x.key] ?? []), ...subclassSpells(c, d), ...lessonsSpells(d), ...featSpellIds(d), ...optionSpells(c, d), ...swappedIn(d)]);
  return g.options.filter((o) => !taken.has(o));
}

// ---------- steps and validation ----------

export function levelSteps(c: Character, d: LevelDraft): LevelStep[] {
  const out: LevelStep[] = ['class', 'hp'];
  if (d.classId && hasFeatureStep(c, d)) out.push('features');
  if (d.classId && asiDue(c, d)) out.push('asi');
  if (d.classId && (levelSpellGroups(c, d).length || spellSwapOptions(c, d) || cantripSwapOptions(c, d) || arcanumSwapOptions(c, d))) out.push('spells');
  out.push('review');
  return out;
}

export function levelStepIssues(c: Character, d: LevelDraft, step: LevelStep): string[] {
  const out: string[] = [];
  const cls = chosenClass(c, d);
  if (step === 'class') {
    const opt = classOptions(c).find((o) => o.cls.id === d.classId);
    if (!opt) out.push('Pick a class.');
    else if (!opt.ok) out.push(`${opt.cls.name}: ${opt.need}.`);
  }
  if (step === 'hp' && cls && d.hp.mode === 'roll' && !(d.hp.roll && d.hp.roll >= 1 && d.hp.roll <= cls.hitDie)) out.push(`Type what you rolled on your d${cls.hitDie}.`);
  if (step === 'features') {
    if (subclassChoices(c, d).length && !subclassChoices(c, d).some((s) => s.id === d.subclassId)) out.push('Pick a subclass.');
    for (const ch of levelChoices(c, d)) {
      const n = (d.choices[ch.id] ?? []).filter((x) => x.trim()).length;
      const need = ch.kind === 'text' ? ch.count : Math.min(ch.count, levelChoiceOptions(c, d, ch).length);
      if (n < need) out.push(`${ch.label}: pick ${need}.`);
    }
    for (const { key, ask } of levelAskers(c, d)) out.push(...raiseIssues(sheetAt(c, d), ask, d.asked?.[key], c.abilities), ...askIssues(sheetAt(c, d), ask, d.asked?.[key], optionTaken(c, d, key), c.abilities));
    const ms = multiclassSkills(c, d);
    if (ms && d.skills.length < Math.min(ms.choose, ms.from.length)) out.push(`Pick ${ms.choose} skill${ms.choose > 1 ? 's' : ''}.`);
    const ex = Math.min(expertiseCount(c, d), expertiseOptions(c, d).length);
    if (d.expertise.length < ex) out.push(`Expertise: pick ${ex}.`);
    const inv = invocationCount(c, d);
    if (inv > 0) {
      const need = Math.min(inv, levelInvocationOptions(c, d).length);
      if (d.invocations.length < need) out.push(`Eldritch Invocations: pick ${need}.`);
    }
    if (d.invSwap?.from && !d.invSwap.to) out.push(`Invocation swap: pick what replaces ${invocationSwapOptions(c, d)?.from.find((f) => f.id === d.invSwap!.from)?.name}.`);
    if (inv > 0 || d.invSwap?.from) {
      const x = invocationContext(c, d);
      // A swap can't take away what a kept invocation needs.
      const kept = d.invSwap?.from ? c.features.filter((f) => f.name.startsWith(PREFIX) && f.id !== d.invSwap!.from).map((f) => bareInvocation(f.name)) : [];
      const known = knownInvocations(c).map(bareInvocation);
      for (const name of new Set([...d.invocations, ...(d.invSwap?.to ? [d.invSwap.to] : []), ...kept])) {
        const it = findInvocation(c.edition, name);
        const miss = it && invocationNeeds(it, { ...x, have: x.have.filter((h) => h !== name) });
        // A kept one that never met its prerequisite isn't this swap's doing.
        if (miss && (!kept.includes(name) || known.includes(miss))) out.push(`${name} needs ${miss}.`);
      }
    }
    for (const { name, text } of invocationAsks(c, d)) if (!d.confirmed?.includes(text)) out.push(`${name}: tick that your character meets “${text}”.`);
    if (lessonsPicked(d)) out.push(...featPickIssues(lessonsSheet(c, d), d.lessons, lessonsTaken(c, d)));
    const mg = Math.min(masteryGain(c, d), masteryOptions(c, d).length);
    if ((d.masteries ?? []).length < mg) out.push(`Weapon Mastery: pick ${mg}.`);
    if (d.metaSwap?.from && !d.metaSwap.to) out.push(`Metamagic swap: pick what replaces ${d.metaSwap.from}.`);
  }
  if (step === 'asi') {
    const { mode, abilities, featId, answers } = d.asi;
    if (mode === 'two' && !abilities[0]) out.push('Pick a score to raise by 2.');
    if (mode === 'split' && new Set(abilities).size < 2) out.push('Pick two different scores to raise by 1.');
    if (mode === 'feat') {
      const f = featOptions(c, d).find((x) => x.feat.id === featId);
      if (!f) out.push('Pick a feat.');
      else if (!f.ok) out.push(`${f.feat.name} needs ${f.need}.`);
      else out.push(...raiseIssues(sheetAt(c, d), f.feat, answers, c.abilities), ...askIssues(sheetAt(c, d), f.feat, answers, featTaken(c, d), c.abilities));
    }
  }
  if (step === 'spells') {
    for (const g of levelSpellGroups(c, d)) {
      const need = Math.min(g.count, spellGroupOptions(c, d, g).length + (d.spells[g.key]?.length ?? 0));
      if ((d.spells[g.key] ?? []).length < need) out.push(`${g.label}: pick ${need}.`);
    }
    for (const [what, sw] of [['Spell', d.spellSwap], ['Cantrip', d.cantripSwap], ['Mystic Arcanum', d.arcanumSwap]] as const) {
      if (sw?.from && !sw.to) out.push(`${what} swap: pick what replaces ${c.spells.find((s) => s.id === sw.from)?.name}.`);
    }
  }
  if (step === 'review') {
    for (const s of levelSteps(c, d).filter((x) => x !== 'review')) if (levelStepIssues(c, d, s).length) out.push(`Finish ${LEVEL_STEP_NAME[s]}.`);
  }
  return out;
}

/** Drop picks that no longer fit (for example after switching class). */
export function cleanLevelDraft(c: Character, d: LevelDraft): LevelDraft {
  const spells: Record<string, string[]> = {};
  for (const g of levelSpellGroups(c, d)) spells[g.key] = (d.spells[g.key] ?? []).filter((id) => g.options.includes(id)).slice(0, g.count);
  const choices: Record<string, string[]> = {};
  for (const ch of levelChoices(c, d)) choices[ch.id] = (d.choices[ch.id] ?? []).slice(0, ch.count);
  const ms = multiclassSkills(c, d);
  const subOk = subclassChoices(c, d).some((s) => s.id === d.subclassId);
  const invocations = d.invocations.filter((n) => !!findInvocation(c.edition, n)).slice(0, Math.max(0, invocationCount(c, d)));
  const sheet: LevelDraft = { ...d, subclassId: subOk ? d.subclassId : null, choices, spells, invocations };
  const invSwap = (() => {
    const sw = invocationSwapOptions(c, sheet);
    if (!sw || !d.invSwap?.from || !sw.from.some((f) => f.id === d.invSwap!.from)) return null;
    return { from: d.invSwap.from, to: sw.to.some((i) => i.name === d.invSwap!.to) ? d.invSwap.to : '' };
  })();
  const keep = (sw: SwapOptions | null, x: { from: string; to: string } | null | undefined) =>
    (sw && x?.from && sw.from.some((s) => s.id === x.from) ? { from: x.from, to: sw.to.includes(x.to) ? x.to : '' } : null);
  const spellSwap = keep(spellSwapOptions(c, { ...sheet, invSwap }), d.spellSwap);
  const cantripSwap = keep(cantripSwapOptions(c, { ...sheet, invSwap }), d.cantripSwap);
  const arcanumSwap = keep(arcanumSwapOptions(c, { ...sheet, invSwap, spellSwap }), d.arcanumSwap);
  const withSwaps: LevelDraft = { ...sheet, invSwap, spellSwap, cantripSwap, arcanumSwap };
  if (d.asked) withSwaps.asked = Object.fromEntries(levelAskers(c, withSwaps).filter(({ key }) => d.asked![key]).map(({ key, ask }) => [key, cleanAnswers(sheetAt(c, withSwaps), ask, d.asked![key], optionTaken(c, withSwaps, key), c.abilities)]));
  return {
    ...d,
    invSwap,
    spellSwap,
    cantripSwap,
    arcanumSwap,
    lessons: lessonsPicked(withSwaps) && d.lessons ? cleanFeatPick(lessonsSheet(c, withSwaps), d.lessons, lessonsTaken(c, withSwaps)) : null,
    asi: d.asi.mode === 'feat' ? { ...d.asi, answers: cleanAnswers(sheetAt(c, withSwaps), pickedLevelFeat(c, withSwaps), d.asi.answers, featTaken(c, withSwaps), c.abilities) } : d.asi,
    subclassId: subOk ? d.subclassId : null,
    choices,
    ...(withSwaps.asked ? { asked: withSwaps.asked } : {}),
    spells,
    skills: ms ? d.skills.filter((s) => ms.from.includes(s)).slice(0, ms.choose) : [],
    expertise: d.expertise.filter((s) => expertiseOptions(c, { ...d, skills: ms ? d.skills : [] }).includes(s)).slice(0, expertiseCount(c, d)),
    invocations,
    masteries: (d.masteries ?? []).filter((id) => masteryOptions(c, d).some((w) => w.id === id)).slice(0, masteryGain(c, d)),
    metaSwap: (() => {
      const sw = metaSwapOptions(c, { ...d, choices });
      if (!sw || !d.metaSwap?.from || !sw.from.includes(d.metaSwap.from)) return null;
      return { from: d.metaSwap.from, to: sw.to.includes(d.metaSwap.to) ? d.metaSwap.to : '' };
    })(),
  };
}

// ---------- applying ----------

/** Spell slots from all classes: one caster uses its own table; several use the multiclass caster level. */
export function computeSlots(c: Character): { slots: number[]; pact: { level: number; max: number } | null } {
  const srd = srdOf(c);
  const kind = (cls: SrdClass | null) => (cls ? casterOf(cls) : null);
  const casters = c.classes.map((k) => ({ k, cls: casterClass(c, k) })).filter((x) => ['full', 'half', 'third'].includes(kind(x.cls) ?? ''));
  const warlock = c.classes.find((k) => kind(casterClass(c, k)) === 'pact');
  let slots = Array(9).fill(0) as number[];
  const active = casters.filter((x) => maxSpellLevel(x.cls!, x.k.level) > 0 || kind(x.cls) === 'full');
  if (active.length === 1) slots = [...(levelRow(active[0].cls!, active[0].k.level)?.slots ?? slots)];
  else if (active.length > 1) {
    const casterLevel = active.reduce((n, x) => n + (kind(x.cls) === 'full' ? x.k.level : kind(x.cls) === 'third' ? Math.floor(x.k.level / 3) : c.edition === '2024' ? Math.ceil(x.k.level / 2) : Math.floor(x.k.level / 2)), 0);
    const table = srd.classes.find((x) => x.id === 'wizard')!;
    slots = [...(levelRow(table, Math.min(20, casterLevel))?.slots ?? slots)];
  }
  let pact = null;
  if (warlock) {
    const row = levelRow(casterClass(c, warlock)!, warlock.level);
    const i = row?.slots.findIndex((n) => n > 0) ?? -1;
    if (row && i >= 0) pact = { level: i + 1, max: row.slots[i] };
  }
  return { slots, pact };
}

export function applyLevelUp(c: Character, d: LevelDraft): Character {
  const srd = srdOf(c);
  const cls = withSubclassMagic(chosenClass(c, d)!, chosenSubclass(c, d));
  const level = newClassLevel(c, d);
  const before = structuredClone({ ...c, levelUndo: null });
  let n: Character = structuredClone(c);
  const gain = hpGain(c, d);
  const sub = chosenSubclass(c, d);
  const picking = subclassChoices(c, d).length > 0;
  const subFeatures = newSubclassFeatures(c, d);
  const spellGroups = levelSpellGroups(c, d);
  const grantedSpells = subclassSpells(c, d);

  // Class entry
  let entry = n.classes.find((k) => classOfEntry(n, k)?.id === cls.id);
  if (!entry) {
    entry = { name: cls.name, classId: cls.id, level: 0, hitDie: cls.hitDie, hitDiceUsed: 0 };
    n.classes.push(entry);
  }
  entry.level = level;
  entry.classId = cls.id;
  if (sub) { entry.subclass = sub.name; entry.subclassId = sub.id; }

  // Scores and hit points
  n.abilities = scoresAfter(c, d);
  n.hp = { ...n.hp, max: n.hp.max + gain.total, current: n.hp.current + gain.total };

  // Proficiencies
  const sources: Record<string, string[]> = structuredClone(n.profSources ?? {});
  const grant = (key: string, source: string) => { (sources[key] ??= []).includes(source) || sources[key].push(source); };
  const mcSrc = `${cls.name} (multiclass)`;
  for (const p of multiclassProfs(c, d)) {
    const key = /armor|shield/i.test(p) ? 'armor' : /tools?|kit|supplies|instrument/i.test(p) ? 'tool' : 'weapon';
    grant(`${key}:${p.replace(/^Tool:\s*/, '')}`, mcSrc);
  }
  for (const s of d.skills) { grant(`skill:${s}`, mcSrc); if (!n.skills[s]) n.skills[s] = 1; }
  for (const s of d.expertise) { grant(`expertise:${s}`, `${cls.name} Expertise`); n.skills[s] = 2; }
  for (const ch of levelChoices(c, d)) grantChoice(n, ch, d.choices[ch.id] ?? [], grant);

  // Features
  const features = n.features;
  const add = (name: string, source: string, description: string, fx?: FeatureFx) => {
    applyFx(n, fx, `${name} (${source})`, grant);
    const base = baseName(name);
    const same = features.find((f) => f.source === source && baseName(f.name) === base);
    if (same) { Object.assign(same, { name, description: description || same.description }, featureFields(fx)); return; }
    features.push({ id: newId(), name, source, description, usesMax: 0, usesUsed: 0, recharge: 'long', ...featureFields(fx) });
  };
  for (const f of newClassFeatures(c, d)) add(f.name, cls.name, f.desc, f.fx);
  if (sub && picking) add(sub.name, cls.name, sub.desc || `Your ${cls.name.toLowerCase()} subclass.`, sub.fx);
  for (const f of subFeatures) add(f.name, sub!.name, f.desc, f.fx);
  for (const ch of levelChoices(c, d)) {
    const picked = d.choices[ch.id] ?? [];
    if (ch.kind === 'text') for (const t of picked.filter((x) => x.trim())) add(`${ch.label}: ${t.trim()}`, cls.name, '');
    if (ch.kind !== 'option') continue;
    for (const name of picked) {
      const o = ch.options?.find((x) => x.name === name);
      if (o) add(`${ch.label}: ${o.name}`, cls.name, o.desc, o.fx);
    }
  }
  for (const { key, ask, feature } of levelAskers(c, d)) {
    const a = d.asked?.[key] ?? noAnswers();
    applyAnswers(n, ask, a, features.find((f) => f.name === feature && f.source === cls.name) ?? null, grant, ask.name, cls.spellcasting?.ability ?? a.ability);
  }
  if (d.metaSwap?.from && d.metaSwap.to) {
    const to = metamagicList(c.edition).find((o) => o.name === d.metaSwap!.to);
    const f = features.find((x) => new RegExp(`^Metamagic:\\s*(?:Metamagic:\\s*)?${d.metaSwap!.from}$`).test(x.name));
    if (f && to) { f.name = `Metamagic: ${to.name}`; f.description = `Cost: ${costText(to)}. ${to.desc}`; }
  }
  for (const t of d.invocations) {
    const inv = findInvocation(c.edition, t);
    // Repeatable ones (Agonizing Blast…) get a number so a second copy is its own feature.
    const count = n.features.filter((f) => f.name === `Eldritch Invocation: ${t}` || f.name.startsWith(`Eldritch Invocation: ${t} (`)).length;
    features.push({ id: newId(), name: `Eldritch Invocation: ${t}${count ? ` (${count + 1})` : ''}`, source: cls.name, description: inv ? (inv.prereq ? `Prerequisite: ${inv.prereq}.\n` : '') + inv.desc : '', usesMax: 0, usesUsed: 0, recharge: 'long' });
  }
  let lessonsId = d.invocations.includes(LESSONS) ? features[features.length - d.invocations.length + d.invocations.indexOf(LESSONS)].id : null;
  const oldInv = d.invSwap?.to ? c.features.find((f) => f.id === d.invSwap!.from) : undefined;
  const newInv = d.invSwap && findInvocation(c.edition, d.invSwap.to);
  if (oldInv && newInv) {
    // The new invocation takes the old one's place on the sheet.
    const others = features.filter((f) => f.id !== oldInv.id && bareInvocation(f.name) === newInv.name && f.name.startsWith(PREFIX)).length;
    Object.assign(features.find((f) => f.id === oldInv.id)!, { name: `${PREFIX}${newInv.name}${others ? ` (${others + 1})` : ''}`, description: invocationText(newInv), usesMax: 0, usesUsed: 0 });
    if (newInv.name === LESSONS) lessonsId = oldInv.id;
  }
  // 2024 Weapon Mastery: new weapons.
  const newMasteries = (d.masteries ?? []).map((id) => srd.weapons.find((w) => w.id === id)).filter((w): w is SrdWeapon => !!w);
  if (newMasteries.length) n.masteries = [n.masteries, ...newMasteries.map((w) => `${w.name} (${w.mastery})`)].filter(Boolean).join(', ');
  const feat = pickedLevelFeat(c, d);
  if (feat) {
    const source = `${cls.name} ${level} (${feat.type === 'epic-boon' ? 'epic boon' : 'feat'})`;
    add(feat.name, source, feat.desc, feat.fx);
    const a = d.asi.answers ?? noAnswers();
    applyAnswers(n, feat, a, features.find((f) => f.name === feat.name && f.source === source)!, grant, `${feat.name} (feat)`, castAbility(feat, a, c.abilities));
  }
  if (!n.unarmored && level === 1 && keyOf(cls) === 'barbarian') n.unarmored = { name: 'Unarmored Defense', base: 10, abilities: ['con'], shieldAllowed: true };
  if (!n.unarmored && level === 1 && keyOf(cls) === 'monk') n.unarmored = { name: 'Unarmored Defense', base: 10, abilities: ['wis'], shieldAllowed: false };
  if (!n.unarmored && subFeatures.some((f) => f.name === 'Draconic Resilience')) n.unarmored = { name: 'Draconic Resilience', base: 13, abilities: [], shieldAllowed: true };
  n.profSources = sources;
  n.otherProfs = otherProfsText(sources);

  // Spells
  // Each class casts its own spells with its own ability (a multiclass wizard/warlock uses INT and CHA).
  const castWith = cls.spellcasting?.ability;
  const addSpell = (id: string, prepared: boolean, source: string) => {
    const s = srd.spells.find((x) => x.id === id);
    if (s && !n.spells.some((x) => x.srdId === id)) n.spells.push({ ...srdSpell(s), id: newId(), prepared, source, ...(castWith ? { ability: castWith } : {}) });
  };
  const groupSource: Record<string, string> = { arcanum: ARCANUM };
  for (const g of spellGroups) for (const id of d.spells[g.key] ?? []) addSpell(id, g.prepared, groupSource[g.key] ?? cls.name);
  for (const id of grantedSpells) addSpell(id, true, sub?.name ?? cls.name);
  for (const [sw, source] of [[d.spellSwap, cls.name], [d.cantripSwap, cls.name], [d.arcanumSwap, ARCANUM]] as const) {
    if (sw?.from && sw.to) { n.spells = n.spells.filter((s) => s.id !== sw.from); addSpell(sw.to, true, source); }
  }
  if (oldInv && newInv && bareInvocation(oldInv.name) === 'Pact of the Chain') n.spells = n.spells.filter((s) => s.source !== 'Pact of the Chain');
  // Pact of the Chain (2014 pact boon, 2024 invocation) teaches Find Familiar.
  if (d.invocations.includes('Pact of the Chain') || newInv?.name === 'Pact of the Chain' || d.choices['pact-boon']?.includes('Pact of the Chain')) addSpell('find-familiar', true, 'Pact of the Chain');
  if (newMasteries.length) for (const it of n.items) if (it.weapon) n.attacks = syncItemAttack(n, it.id).attacks;
  if (cls.spellcasting && !n.spellcasting.ability && (maxSpellLevel(cls, level) > 0 || cls.spellcasting.cantrips > 0)) n.spellcasting.ability = cls.spellcasting.ability;
  const anyCaster = n.classes.some((k) => { const x = casterClass(n, k); return !!x?.spellcasting; });
  if (anyCaster) {
    const { slots, pact } = computeSlots(n);
    n.spellcasting.slots = slots.map((max, i) => ({ max, used: Math.min(n.spellcasting.slots[i]?.used ?? 0, max) }));
    if (pact) n.spellcasting.pact = { ...pact, used: Math.min(n.spellcasting.pact.used, pact.max) };
  }

  n.abilities = { ...c.abilities };
  if (oldInv && newInv) { n = removeOriginFeat(n, oldInv); n.otherProfs = otherProfsText(n.profSources ?? {}); }
  if (lessonsId && d.lessons) { n = addOriginFeat(n, lessonsId, d.lessons); n.otherProfs = otherProfsText(n.profSources ?? {}); }
  n.abilities = scoresAfter(c, d);
  if (!n.spells.some((s) => s.name === n.spellcasting.concentration) && c.spells.some((s) => s.name === n.spellcasting.concentration)) n.spellcasting.concentration = '';

  n.levelUndo = { label: `${cls.name} ${level}`, before };
  return addFeatureSpells(addSpeciesSpells(setFeatureLimits(syncAlert(n))));
}

// ---------- choices Level up didn't ask for before v1.102 ----------

export interface MissedChoice { cls: SrdClass; choice: ClassChoice; count: number; source: string }

/** Options an older sheet still has to pick, e.g. a 2024 paladin's Fighting Style. */
export function missedChoices(c: Character): MissedChoice[] {
  if (!c.locked) return [];
  const all: MissedChoice[] = [];
  const expected = new Map<string, number>();
  for (const k of c.classes) {
    const cls = classOfEntry(c, k);
    if (!cls) continue;
    const sub = subclassOf(c, k);
    const due = [
      ...cls.choices.map((ch) => ({ ch, source: cls.name })),
      ...cls.levels.slice(1, k.level).flatMap((l) => l.choices).map((ch) => ({ ch, source: cls.name })),
      ...(sub?.choices ?? []).filter((ch) => ch.level <= k.level).map((ch) => ({ ch, source: cls.name })),
    ].filter(({ ch }) => ['option', 'skill', 'language'].includes(ch.kind));
    for (const { ch, source } of due) {
      expected.set(ch.label, (expected.get(ch.label) ?? 0) + ch.count);
      if (ch.late) all.push({ cls, choice: ch, count: ch.count, source });
    }
  }
  const out: MissedChoice[] = [];
  for (const m of all) {
    const { choice: ch } = m;
    const have = ch.kind === 'option' ? c.features.filter((f) => f.name.startsWith(`${ch.label}: `)).length
      : Object.entries(c.profSources ?? {}).filter(([key, src]) => key.startsWith(`${ch.kind}:`) && src.includes(ch.label)).length;
    const planned = out.filter((x) => x.choice.label === ch.label).reduce((s, x) => s + x.count, 0);
    const count = Math.min(ch.count, expected.get(ch.label)! - have - planned, choiceOptions(c, ch).length);
    if (count > 0) out.push({ ...m, count });
  }
  return out;
}

/** Add the Origin feat of a Lessons of the First Ones that was picked before Level up asked for it. */
export function pickMissedLessons(c: Character, invocationId: string, p: FeatPick): Character {
  const n = addOriginFeat(c, invocationId, p);
  const hp = [pickedFeat(c, p)?.fx, ...pickedOptionFx(pickedFeat(c, p), p.answers)].reduce((x, fx) => x + (fx?.hpPerLevel ?? 0), modifier(n.abilities.con) - modifier(c.abilities.con)) * totalLevel(c);
  return addFeatureSpells(setFeatureLimits({ ...n, otherProfs: otherProfsText(n.profSources ?? {}), hp: { ...n.hp, max: n.hp.max + hp, current: n.hp.current + hp } }));
}

/** 2024 ranger: Deft Explorer's Expertise, if Level up never asked for it. */
export function missedExpertise(c: Character): { cls: SrdClass; count: number; options: string[] } | null {
  const k = c.locked && c.edition === '2024' ? c.classes.find((x) => classOfEntry(c, x)?.id === 'ranger') : undefined;
  if (!k) return null;
  const cls = classOfEntry(c, k)!;
  const due = cls.levels.slice(0, k.level).reduce((n, l) => n + l.expertise, 0);
  const have = Object.entries(c.profSources ?? {}).filter(([key, src]) => key.startsWith('expertise:') && src.includes(`${cls.name} Expertise`)).length;
  const options = SKILLS.map((s) => s.id).filter((s) => c.skills[s] === 1);
  const count = Math.min(due - have, options.length);
  return count > 0 ? { cls, count, options } : null;
}

export function pickMissedExpertise(c: Character, skills: string[]): Character {
  const m = missedExpertise(c);
  if (!m) return c;
  const n = structuredClone(c);
  n.profSources ??= {};
  for (const s of skills.filter((x) => m.options.includes(x)).slice(0, m.count)) { (n.profSources[`expertise:${s}`] ??= []).push(`${m.cls.name} Expertise`); n.skills[s] = 2; }
  return n;
}

/** What a late option from a book asks for itself. */
export const missedAsk = (m: MissedChoice, picked: string[]): Asking | null => { const o = m.choice.options?.find((x) => picked.includes(x.name)); return o ? optionAsk(o, m.cls.spellcasting?.ability) : null; };

/** Apply a late pick to the sheet; cantrips that come with it are picked from their list. */
export function pickMissed(c: Character, m: MissedChoice, picked: string[], cantrips: string[] = [], answers: FeatAnswers = noAnswers()): Character {
  const n: Character = structuredClone(c);
  const sources = (n.profSources ??= {});
  const grant = (key: string, source: string) => { (sources[key] ??= []).includes(source) || sources[key].push(source); };
  grantChoice(n, m.choice, picked, grant);
  if (m.choice.kind === 'option') for (const o of (m.choice.options ?? []).filter((x) => picked.includes(x.name))) {
    applyFx(n, o.fx, `${m.choice.label}: ${o.name} (${m.source})`, grant);
    const feature = { id: newId(), name: `${m.choice.label}: ${o.name}`, source: m.source, description: o.desc, usesMax: 0, usesUsed: 0, recharge: 'long' as const, ...featureFields(o.fx) };
    n.features.push(feature);
    const ask = missedAsk(m, [o.name]);
    if (ask) {
      n.abilities = raiseScores(n.abilities, ask, answers);
      applyAnswers(n, ask, answers, feature, grant, ask.name, m.cls.spellcasting?.ability ?? answers.ability);
    }
  }
  n.otherProfs = otherProfsText(sources);
  const hp = (featureHp(n) - featureHp(c) + modifier(n.abilities.con) - modifier(c.abilities.con)) * totalLevel(c);
  n.hp = { ...n.hp, max: n.hp.max + hp, current: n.hp.current + hp };
  for (const id of cantrips) {
    const s = srdOf(c).spells.find((x) => x.id === id);
    if (s && !n.spells.some((x) => x.srdId === id)) n.spells.push({ ...srdSpell(s), id: newId(), prepared: true, source: m.cls.name, ...(m.cls.spellcasting ? { ability: m.cls.spellcasting.ability } : {}) });
  }
  return addFeatureSpells(setFeatureLimits(addSubclassSpells(n)));
}

/** Cantrips to pick along with a late option (Blessed Warrior, Druidic Warrior). */
export function missedCantrips(c: Character, m: MissedChoice, picked: string[]): { count: number; options: string[] } | null {
  const o = m.choice.options?.find((x) => picked.includes(x.name) && x.cantripsFrom);
  if (!o) return null;
  const owned = new Set(c.spells.map((s) => s.srdId));
  return { count: o.cantrips ?? 0, options: srdOf(c).spells.filter((s) => s.level === 0 && s.classes.includes(o.cantripsFrom!) && !owned.has(s.id)).map((s) => s.id) };
}

/** Put back the sheet from before the last level up. Inventory, coins, notes and current status stay as they are now. */
export function undoLevelUp(c: Character): Character {
  if (!c.levelUndo) return c;
  const b = structuredClone(c.levelUndo.before);
  // Followers stay, so a spell that holds a summon stays held too, unless it was learned with the undone level.
  const held = c.spellcasting.concentration;
  const known = (n: Character) => n.spells.some((s) => s.name.toLowerCase() === held.toLowerCase());
  const concentration = held && known(c) && !known(b) ? '' : held;
  return repairLevels({
    ...b,
    spellcasting: { ...b.spellcasting, concentration },
    followers: c.followers,
    name: c.name,
    items: c.items,
    attacks: c.attacks,
    coins: c.coins,
    notes: c.notes,
    journal: c.journal,
    portrait: c.portrait,
    conditions: c.conditions,
    exhaustion: c.exhaustion,
    inspiration: c.inspiration,
    deathSaves: c.deathSaves,
    turn: c.turn,
    rollLog: c.rollLog,
    hp: { ...b.hp, current: Math.min(c.hp.current, b.hp.max), temp: c.hp.temp },
    levelUndo: null,
    updatedAt: Date.now(),
  });
}

/**
 * Bring an older created sheet in line with corrected rules data: slots and ability of 2014 paladins and rangers,
 * uses of limited features, always-prepared subclass spells, features listed twice, and the stats of rules items and
 * spells. Spells the player chooses can't be guessed; missed options are asked for on the Features page.
 */
export function repairLevels(c: Character): Character {
  if (!c.locked) return refreshRules(c);
  let out = c;
  for (const k of c.classes) {
    const cls = classOfEntry(c, k);
    if (!cls) continue;
    if (c.edition === '2014' && casterOf(cls) === 'half' && maxSpellLevel(cls, k.level) > 0 && c.spellcasting.slots.every((s) => s.max === 0)) {
      out = { ...out, spellcasting: { ...out.spellcasting, ability: out.spellcasting.ability || cls.spellcasting!.ability, slots: computeSlots(c).slots.map((max) => ({ max, used: 0 })) } };
    }
  }
  return addFeatureSpells(addSpeciesSpells(setFeatureLimits(addSubclassSpells(refreshRules(mergeGrown(syncAlert(out)))))));
}

/** "Bardic Inspiration (d6)" and "(d8)" are one feature: keep the first with the newest name and text. */
function mergeGrown(c: Character): Character {
  const rules = new Set(c.classes.flatMap((k) => { const cls = classOfEntry(c, k); return cls ? [cls.name, ...cls.subclasses.map((s) => s.name)] : []; }));
  const kept = new Map<string, number>();
  const features: Character['features'] = [];
  for (const f of c.features) {
    const base = baseName(f.name);
    const key = `${f.source}|${base}`;
    const at = kept.get(key);
    if (rules.has(f.source) && at !== undefined && !f.name.includes(':') && (base !== f.name || features[at].name !== base)) {
      features[at] = { ...features[at], name: f.name, description: f.description, usesUsed: Math.max(features[at].usesUsed, f.usesUsed) };
      continue;
    }
    if (at === undefined) kept.set(key, features.length);
    features.push(f);
  }
  // Older name of the 2024 Circle of the Land spells feature: the whole rules text.
  const long = 'Circle of the Land Spells ';
  const renamed = features.map((f) => (f.name.startsWith(long) ? { ...f, name: long.trim(), description: `${f.name.slice(long.length)}\n${f.description}` } : f));
  return features.length === c.features.length && renamed.every((f, i) => f === c.features[i]) ? c : { ...c, features: renamed };
}

/** Take corrected stats of rules weapons, armor and spells from the data (their own fields can't be edited on the sheet). */
function refreshRules(c: Character): Character {
  const srd = srdOf(c);
  let out = c;
  // A 2024 rogue is not proficient with longswords.
  const sword = c.edition === '2024' ? c.profSources?.['weapon:Longswords'] : undefined;
  if (sword?.includes('Rogue (class)')) {
    const rest = sword.filter((s) => s !== 'Rogue (class)');
    const { 'weapon:Longswords': _gone, ...others } = c.profSources!;
    const profSources = rest.length ? { ...others, 'weapon:Longswords': rest } : others;
    out = { ...out, profSources, otherProfs: otherProfsText(profSources) };
  }
  const changed: string[] = [];
  const items = c.items.map((was0) => {
    const it = situate(srd, was0);
    const now = it.srdId ? srdItem(srd, it.srdId) : null;
    if (!now) return was0;
    // Weight and cost can be edited, so only the old wrong values change.
    const was = srd.gear.find((g) => g.id === it.srdId)?.was;
    const next = {
      ...it,
      ...(was?.weight !== undefined && it.weight === was.weight ? { weight: now.weight } : {}),
      ...(was?.cost && same(it.cost, parseCost(was.cost)) ? { cost: now.cost } : {}),
      ...(now.weapon && it.weapon ? { weapon: now.weapon } : {}),
    };
    if (same(was0, next)) return was0;
    changed.push(it.id);
    return next;
  });
  if (changed.length) out = { ...out, items };
  const swords = sword ? out.items.filter((i) => i.srdId === 'longsword').map((i) => i.id) : [];
  for (const id of new Set([...changed, ...swords])) out = syncItemAttack(out, id);
  const spells = c.spells.map((s) => {
    const rule = s.srdId ? srd.spells.find((x) => x.id === s.srdId) : undefined;
    if (!rule) return s;
    const next = { ...s, ...srdSpell(rule), prepared: s.prepared };
    return same(s, next) ? s : next;
  });
  if (spells.some((s, i) => s !== c.spells[i])) out = { ...out, spells };
  return out;
}

const same = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const x = a as Record<string, unknown>, y = b as Record<string, unknown>;
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].every((k) => same(x[k], y[k]));
};

// ---------- review ----------

export interface Change { label: string; from?: string; to: string }

const slotText = (slots: number[]) => slots.map((n, i) => (n ? `${['1st', '2nd', '3rd'][i] ?? `${i + 1}th`} ${n}` : '')).filter(Boolean).join(' · ') || '—';

/** What the level up changes, for the review step. */
export function levelChanges(c: Character, n: Character): Change[] {
  const out: Change[] = [];
  const cls = (x: Character) => x.classes.map((k) => `${k.name} ${k.level}`).join(' / ');
  out.push({ label: 'Class', from: cls(c), to: cls(n) });
  out.push({ label: 'Max HP', from: String(c.hp.max), to: String(n.hp.max) });
  for (const a of ABILITIES) if (c.abilities[a.id] !== n.abilities[a.id]) out.push({ label: a.id.toUpperCase(), from: String(c.abilities[a.id]), to: String(n.abilities[a.id]) });
  const pb = (x: Character) => Math.ceil(totalLevel(x) / 4) + 1;
  if (pb(c) !== pb(n)) out.push({ label: 'Proficiency bonus', from: `+${pb(c)}`, to: `+${pb(n)}` });
  const before = c.spellcasting.slots.map((s) => s.max);
  const after = n.spellcasting.slots.map((s) => s.max);
  if (before.join() !== after.join()) out.push({ label: 'Spell slots', from: slotText(before), to: slotText(after) });
  const p0 = c.spellcasting.pact, p1 = n.spellcasting.pact;
  if (p0.max !== p1.max || p0.level !== p1.level) out.push({ label: 'Pact slots', from: p0.max ? `${p0.max} × level ${p0.level}` : '—', to: `${p1.max} × level ${p1.level}` });
  const newFeatures = n.features.filter((f) => !c.features.some((x) => x.id === f.id));
  const changed = n.features.filter((f) => c.features.some((x) => x.id === f.id && (x.name !== f.name || x.usesMax !== f.usesMax)));
  if (newFeatures.length) out.push({ label: 'New features', to: newFeatures.map((f) => f.name).join(', ') });
  for (const f of changed) {
    const old = c.features.find((x) => x.id === f.id)!;
    if (f.name !== old.name && f.name.startsWith(PREFIX)) { out.push({ label: 'Swapped invocation', from: old.name.slice(PREFIX.length), to: f.name.slice(PREFIX.length) }); continue; }
    out.push({ label: baseName(f.name), from: old.usesMax ? `${old.usesMax} uses` : old.name, to: f.usesMax ? `${f.usesMax} uses` : f.name });
  }
  if (n.masteries !== c.masteries) out.push({ label: 'Weapon Mastery', to: n.masteries.slice(c.masteries.length).replace(/^,\s*/, '').split(', ').map((m) => `+ ${m}`).join(', ') });
  const lost = c.features.filter((f) => !n.features.some((x) => x.id === f.id));
  if (lost.length) out.push({ label: 'Removed features', to: lost.map((f) => f.name).join(', ') });
  const spells = n.spells.filter((s) => !c.spells.some((x) => x.id === s.id));
  const gone = c.spells.filter((s) => !n.spells.some((x) => x.id === s.id));
  if (gone.length) out.push({ label: 'Forgotten spells', to: gone.map((s) => `− ${s.name}`).join(', ') });
  const cantrips = spells.filter((s) => s.level === 0);
  const leveled = spells.filter((s) => s.level > 0);
  if (cantrips.length) out.push({ label: 'Cantrips', to: cantrips.map((s) => `+ ${s.name}`).join(', ') });
  if (leveled.length) out.push({ label: leveled.every((s) => !s.prepared) ? 'Spellbook' : 'Spells', to: leveled.map((s) => `+ ${s.name}`).join(', ') });
  const profs = Object.keys(n.profSources ?? {}).filter((k) => !(c.profSources ?? {})[k]);
  if (profs.length) out.push({ label: 'Proficiencies', to: profs.map((k) => { const [kind, v] = [k.split(':')[0], k.slice(k.indexOf(':') + 1)]; const name = SKILLS.find((s) => s.id === v)?.name ?? v; return kind === 'expertise' ? `${name} (expertise)` : name; }).join(', ') });
  return out;
}
