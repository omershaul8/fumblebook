// Step-by-step character creation: the draft the wizard edits, what each step offers given earlier choices,
// what each step still needs, and turning a finished draft into a character sheet. Pure logic, no React.
import { newCharacter, newId } from './character';
import { addFeatureSpells, applyFx, featureFields, featureHp } from './effects';
import { applyAnswers, askedSkills, askedSpells, askedTraining, askIssues, castAbility, cleanAnswers, asksAnything, noAnswers, optionAsk, raiseIssues, raisePoints, type Asking, type FeatAnswers, type Taken } from './featPicks';
import { checkNeeds, meetsNeeds } from './prereq';
import { setFeatureLimits } from './featureUses';
import { srdItem } from './items';
import { speciesAbilities, addSpeciesSpells } from './speciesSpells';
import { srdSpell } from './spells';
import { ABILITIES, acBreakdown, modifier, proficiencyBonus, SKILLS, weaponKey } from './rules';
import { keyOf, localId, SRD, spellListOf, type ClassChoice, type FeatureFx, type SrdSubclass, type EquipGroup, type Srd, type SrdClass, type SrdSpecies, type SrdSubrace, type SrdWeapon } from './srd';
import type { Ability, Attack, Character, Clip, Edition, Feature, Item, ProfLevel, Spell } from './types';

export type StepId = 'basics' | 'class' | 'species' | 'background' | 'abilities' | 'proficiencies' | 'equipment' | 'spells' | 'review';
export type AbilityMethod = 'standard' | 'pointbuy' | 'manual';

export interface Draft {
  edition: Edition;
  name: string;
  classId: string | null;
  /** Subclass picked at level 1 (2014 cleric, sorcerer and warlock), when there is more than one. */
  subclassId?: string | null;
  /** Class-feature choices (fighting style, divine order, favored enemy…) by choice id → picked option names or text. */
  classChoices: Record<string, string[]>;
  speciesId: string | null;
  subraceId: string | null;
  /** Species trait choices (2014 draconic ancestry) by choice id. */
  traitChoices: Record<string, string[]>;
  /** 2014 half-elf: the two abilities that get +1. */
  bonusChoice: Ability[];
  /** 2024 human: the origin feat from Versatile. */
  speciesFeat: string | null;
  backgroundId: string | null;
  /** 2024 background ability bonuses. */
  bgMode: '2-1' | '1-1-1';
  bgPlus2: Ability | null;
  bgPlus1: Ability | null;
  method: AbilityMethod;
  base: Record<Ability, number | null>;
  /** Proficiency-step picks by group key. */
  picks: Record<string, string[]>;
  /** Equipment by group key: chosen option index and the items picked for each of its picks. */
  equipment: Record<string, { option: number; picks: string[][] }>;
  /** Spell-step picks by group key. */
  spellPicks: Record<string, string[]>;
  /** Magic Initiate spellcasting ability by feat source. */
  featAbility: Record<string, Ability | null>;
  /** What the origin feats ('background', 'species') and species traits ('trait-0', 'trait-1') from books ask for. */
  asked?: Record<string, FeatAnswers>;
  /** Optional headshot (square JPEG data URL). */
  portrait?: string;
  /** Its moving version. */
  portraitClip?: Clip;
}

export const STANDARD_ARRAY = [15, 14, 13, 12, 10, 8];
export const POINT_BUY_COST: Record<number, number> = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 };
export const POINT_BUY_BUDGET = 27;

export function newDraft(edition: Edition = '2024'): Draft {
  return {
    edition, name: '', classId: null, classChoices: {}, speciesId: null, subraceId: null, traitChoices: {},
    bonusChoice: [], speciesFeat: null, backgroundId: null, bgMode: '2-1', bgPlus2: null, bgPlus1: null,
    method: 'standard', base: { str: null, dex: null, con: null, int: null, wis: null, cha: null },
    picks: {}, equipment: {}, spellPicks: {}, featAbility: {},
  };
}

// ---------- lookups ----------

export const srdFor = (d: Draft): Srd => SRD[d.edition];
const rawClass = (d: Draft): SrdClass | null => srdFor(d).classes.find((c) => c.id === d.classId) ?? null;
/** Subclasses to pick from at level 1; empty when the class picks later. */
export const firstSubclasses = (d: Draft): SrdSubclass[] => { const c = rawClass(d); return c && c.subclassLevel <= 1 ? c.subclasses : []; };
export const firstSubclass = (d: Draft): SrdSubclass | null => {
  const subs = firstSubclasses(d);
  return subs.length === 1 ? subs[0] : subs.find((s) => s.id === d.subclassId) ?? null;
};
/** The chosen class, with the level 1 part of the chosen subclass as its `subclass`. */
export function classOf(d: Draft): SrdClass | null {
  const cls = rawClass(d);
  if (!cls || !firstSubclasses(d).length) return cls;
  const sub = firstSubclass(d);
  if (sub && !sub.book && cls.subclass?.name === sub.name) return cls;
  const features = sub?.features.filter((f) => f.level === 1) ?? [];
  return { ...cls, subclass: sub && {
    name: sub.name, features, choices: sub.choices.filter((ch) => ch.level === 1), hpPerLevel: 0, unarmoredBase: 0,
    profs: [sub.fx, ...features.map((f) => f.fx)].flatMap((fx) => [...(fx?.grants?.armor ?? []), ...(fx?.grants?.weapons ?? [])]),
  } };
}
/** Does the class cast spells at level 1? 2014 paladins and rangers start at level 2. */
export const castsAtFirst = (cls: SrdClass | null): boolean => !!cls?.spellcasting && (cls.spellcasting.slots1 > 0 || cls.spellcasting.cantrips > 0);
export const speciesOf = (d: Draft): SrdSpecies | null => srdFor(d).species.find((s) => s.id === d.speciesId) ?? null;
export const subraceOf = (d: Draft): SrdSubrace | null => speciesOf(d)?.subraces.find((s) => s.id === d.subraceId) ?? null;
export const backgroundOf = (d: Draft) => srdFor(d).backgrounds.find((b) => b.id === d.backgroundId) ?? null;
export const skillName = (id: string): string => SKILLS.find((s) => s.id === id)?.name ?? id;
export const abilityName = (a: Ability): string => ABILITIES.find((x) => x.id === a)!.name;

/** Steps in the order the edition's own book uses. The Spells step only appears when something gives spells. */
export function steps(d: Draft): StepId[] {
  const order: StepId[] = d.edition === '2024'
    ? ['basics', 'class', 'background', 'species', 'abilities', 'proficiencies', 'equipment', 'spells', 'review']
    : ['basics', 'species', 'class', 'background', 'abilities', 'proficiencies', 'equipment', 'spells', 'review'];
  return order.filter((s) => s !== 'spells' || spellGroups(d).length > 0);
}

export const STEP_NAME: Record<StepId, string> = {
  basics: 'Basics', class: 'Class', species: 'Species', background: 'Background', abilities: 'Abilities',
  proficiencies: 'Skills', equipment: 'Equipment', spells: 'Spells', review: 'Review',
};
export const stepName = (d: Draft, s: StepId): string => (s === 'species' && d.edition === '2014' ? 'Race' : STEP_NAME[s]);

// ---------- feats ----------

interface FeatGrant { source: 'background' | 'species'; id: string; name: string; note: string }

export function originFeats(d: Draft): FeatGrant[] {
  const out: FeatGrant[] = [];
  const bg = backgroundOf(d);
  if (bg?.feat) out.push({ source: 'background', id: bg.feat.id, name: bg.feat.name, note: bg.feat.note });
  if (speciesOf(d)?.featChoice && d.speciesFeat) {
    const f = srdFor(d).feats.find((x) => x.id === d.speciesFeat);
    if (f) out.push({ source: 'species', id: f.id, name: f.name, note: '' });
  }
  return out;
}

/** The app's own questions for Magic Initiate, unless a book's version says what to pick. */
const isInitiate = (d: Draft, f: { id: string }): boolean => localId(f.id) === 'magic-initiate' && !srdFor(d).feats.find((x) => x.id === f.id)?.picks;
export const magicInitiates = (d: Draft): FeatGrant[] => originFeats(d).filter((f) => isInitiate(d, f));

/** The level and scores the feat picked with the species needs, e.g. "STR 13"; '' for none. Scores count without what the feat itself raises. */
export function featNeed(d: Draft, featId: string | null, scores?: Record<Ability, number>): string {
  const rule = srdFor(d).levelFeats.find((f) => f.id === featId);
  if (!rule) return '';
  const short = (s: { ability: Ability; min: number }) => !scores || scores[s.ability] < s.min;
  const name = (s: { ability: Ability; min: number }) => `${s.ability.toUpperCase()} ${s.min}`;
  const any = rule.scoreAny.length && rule.scoreAny.every(short) ? rule.scoreAny.map(name).join(' or ') : '';
  return [rule.minLevel > 1 ? `level ${rule.minLevel}` : '', any, ...(rule.scoreAll ?? []).filter(short).map(name), ...(scores ? checkNeeds(draftSheet(d), rule.needs).no : [])].filter(Boolean).join(', ');
}
/** Feats a 1st-level character can take from the species; the ones for higher levels are left out. */
export const speciesFeats = (d: Draft) => srdFor(d).feats.filter((f) => (srdFor(d).levelFeats.find((x) => x.id === f.id)?.minLevel ?? 1) <= 1);

/** A question in the creator. `feature` is what it belongs to on the finished sheet; `step` is where its scores are picked. */
interface Asker { key: string; ask: Asking; step: StepId; feature?: { name: string; source: string } }

/** Feats, species traits and picked options that ask for something, with the key their answers are kept under. */
export function askers(d: Draft): Asker[] {
  const feats = originFeats(d).flatMap((f) => { const feat = srdFor(d).feats.find((x) => x.id === f.id); return feat ? [{ key: f.source as string, step: f.source, ask: feat as Asking }] : []; });
  const traits = [speciesOf(d), subraceOf(d)].flatMap((b, i) => (b?.picks ? [{ key: `trait-${i}`, step: 'species' as const, ask: { name: b.name, picks: b.picks, knownAbility: lineageAbilities(d).length > 0 } as Asking }] : []));
  const cls = classOf(d);
  const from = (list: ClassChoice[], picked: Record<string, string[]>, step: StepId, ability: Ability | null, feature: (ch: ClassChoice, name: string) => Asker['feature']): Asker[] =>
    list.filter((ch) => ch.kind === 'option').flatMap((ch) => (ch.options ?? []).filter((o) => picked[ch.id]?.includes(o.name))
      .flatMap((o) => { const ask = optionAsk(o, ability); return ask ? [{ key: `option-${ch.id}-${o.name}`, ask, step, feature: feature(ch, o.name) }] : []; }));
  const options = [
    ...from(classStepChoices(d), d.classChoices, 'class', cls?.spellcasting?.ability ?? null, (ch, name) => ({ name: `${ch.label}: ${name}`, source: cls?.name ?? '' })),
    ...from(speciesTraitChoices(d), d.traitChoices, 'species', lineageAbilities(d)[0] ?? null, (_ch, name) => ({ name, source: speciesOf(d)?.name ?? '' })),
  ];
  return [...feats, ...traits, ...options].filter(({ ask }) => asksAnything(ask));
}
/** Skills, spells and expertise picked everywhere except in one asker. */
export function askTaken(d: Draft, key: string): Taken {
  const others = askers(d).filter((x) => x.key !== key);
  return {
    skills: others.flatMap((x) => askedSkills(x.ask, d.asked?.[x.key])),
    training: others.flatMap((x) => askedTraining(x.ask, d.asked?.[x.key])),
    spells: [...Object.values(d.spellPicks).flat(), ...grantedSpells(d).map((s) => s.id), ...others.flatMap((x) => askedSpells(d.asked?.[x.key]))],
    expertise: [...(d.picks['class-expertise'] ?? []), ...others.flatMap((x) => d.asked?.[x.key]?.expertise ?? [])],
  };
}
/** What the draft already has, as a sheet, so the questions leave it out. */
export function draftSheet(d: Draft): Character {
  const c = newCharacter(d.edition, d.name);
  // Who it is, for requirements such as "Elf" or "Fighter".
  const cls = classOf(d), sp = speciesOf(d), sub = subraceOf(d), first = firstSubclass(d);
  if (sp) { c.species = sp.name; c.speciesId = sp.id; if (sub) c.subraceId = sub.id; }
  c.background = backgroundOf(d)?.name ?? '';
  if (scoresSet(d)) c.abilities = finalScores(d);
  if (cls) c.classes = [{ name: cls.name, classId: cls.id, level: 1, hitDie: cls.hitDie, hitDiceUsed: 0, ...(first ? { subclass: first.name, subclassId: first.id } : {}) }];
  c.features = [...(cls?.features ?? []), ...(cls?.subclass?.features ?? []), ...(sp?.traits ?? []), ...(sub?.traits ?? []), ...originFeats(d), ...[...Object.values(d.classChoices), ...Object.values(d.traitChoices)].flat().map((name) => ({ name }))]
    .map((f) => ({ id: f.name, name: f.name, source: '', description: '', usesMax: 0, usesUsed: 0, recharge: 'long' }));
  for (const s of [...fixedSkills(d).map((f) => f.skill), ...SKILL_GROUP_KEYS.flatMap((k) => d.picks[k] ?? [])]) c.skills[s] = 1;
  const known = [...knownLanguages(d), ...(d.picks.languages ?? [])].map((l) => `language:${l}`);
  const tools = [...(classOf(d)?.tools ?? []), ...(backgroundOf(d)?.tools ?? []), ...proficiencyGroups(d).filter((g) => g.kind === 'tool').flatMap((g) => d.picks[g.key] ?? [])].map((t) => `tool:${t}`);
  const trained = [...(cls?.armor ?? []), ...(cls?.weapons ?? []), ...(cls?.subclass?.profs ?? []), ...(sp?.profs ?? []), ...(sub?.profs ?? []), ...chosenOptions(d).flatMap((o) => o.profs ?? [])].map((p) => `${/armor|shield/i.test(p) ? 'armor' : 'weapon'}:${p}`);
  c.profSources = Object.fromEntries([...known, ...tools, ...trained].map((k) => [k, ['Creator']]));
  return c;
}

/** Options of a class or species choice whose requirements a new character can meet; scores are checked once they are set. */
export function stepOptions(d: Draft, ch: ClassChoice): string[] {
  const c = draftSheet(d);
  const early = !scoresSet(d) || !classOf(d);
  return (ch.options ?? []).filter((o) => !o.needs?.length || early || meetsNeeds(c, o.needs)).map((o) => o.name);
}
/** What the picks of the class and species steps need and the finished character doesn't have. */
export function draftLacks(d: Draft): string[] {
  const c = draftSheet(d);
  const picked = [...classStepChoices(d).map((ch) => ({ ch, names: d.classChoices[ch.id] })), ...speciesTraitChoices(d).map((ch) => ({ ch, names: d.traitChoices[ch.id] }))];
  return picked.flatMap(({ ch, names }) => (ch.options ?? []).filter((o) => names?.includes(o.name))).flatMap((o) => { const { no } = checkNeeds(c, o.needs); return no.length ? [`${o.name} needs ${no.join(', ')}.`] : []; });
}
const scoresSet = (d: Draft): boolean => ABILITIES.every((a) => d.base[a.id] !== null);

// ---------- class & species choices ----------

/** Option and text choices shown on the Class step (expertise is picked with skills). */
export const classStepChoices = (d: Draft): ClassChoice[] =>
  [...(classOf(d)?.choices ?? []), ...(classOf(d)?.subclass?.choices ?? [])].filter((c) => c.kind !== 'expertise');

const chosenOptions = (d: Draft) => {
  const all = [...(classOf(d)?.choices ?? []), ...(classOf(d)?.subclass?.choices ?? [])];
  return all.flatMap((c) => (c.options ?? []).filter((o) => d.classChoices[c.id]?.includes(o.name)));
};

export const speciesTraitChoices = (d: Draft): ClassChoice[] => [...(speciesOf(d)?.traitChoices ?? []), ...(subraceOf(d)?.traitChoices ?? [])];

// ---------- ability scores ----------

/** Bonuses from race/subrace (2014) or background (2024), and from an origin feat that raises scores. */
export function abilityBonuses(d: Draft, except = ''): Record<Ability, number> {
  const out: Record<Ability, number> = { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 };
  const add = (b: Partial<Record<Ability, number>> | undefined) => { for (const [k, v] of Object.entries(b ?? {})) out[k as Ability] += v ?? 0; };
  if (d.edition === '2014') {
    add(speciesOf(d)?.bonuses);
    add(subraceOf(d)?.bonuses);
    for (const a of d.bonusChoice) out[a] += speciesOf(d)?.bonusChoice?.amount ?? 0;
  } else if (backgroundOf(d)) {
    const opts = backgroundOf(d)!.abilityOptions;
    if (d.bgMode === '1-1-1') for (const a of opts) out[a] += 1;
    else {
      if (d.bgPlus2 && opts.includes(d.bgPlus2)) out[d.bgPlus2] += 2;
      if (d.bgPlus1 && opts.includes(d.bgPlus1) && d.bgPlus1 !== d.bgPlus2) out[d.bgPlus1] += 1;
    }
  }
  for (const { key, ask } of askers(d)) if (key !== except) for (const [a, n] of raisePoints(ask, d.asked?.[key])) out[a] += n;
  return out;
}

export const pointBuySpent = (d: Draft): number =>
  ABILITIES.reduce((sum, a) => sum + (POINT_BUY_COST[d.base[a.id] ?? 8] ?? 0), 0);

/** Final scores (base + bonuses, capped at 20). Unset bases count as 8 so the sheet still shows something. */
export function finalScores(d: Draft): Record<Ability, number> {
  return scoresWithout(d);
}
/** Final scores without what one feat raises. */
function scoresWithout(d: Draft, except = ''): Record<Ability, number> {
  const b = abilityBonuses(d, except);
  return Object.fromEntries(ABILITIES.map((a) => [a.id, Math.min(20, (d.base[a.id] ?? 8) + b[a.id])])) as Record<Ability, number>;
}

/** Switching method resets the scores to that method's starting point. */
export function setMethod(d: Draft, method: AbilityMethod): Draft {
  const fill = method === 'pointbuy' ? 8 : null;
  return { ...d, method, base: { str: fill, dex: fill, con: fill, int: fill, wis: fill, cha: fill } };
}

// ---------- proficiencies ----------

export interface PickGroup { key: string; label: string; count: number; options: string[]; kind: 'skill' | 'tool' | 'language' | 'expertise' | 'mastery'; hint?: string }

/** Skills granted outright by background and species. */
export function fixedSkills(d: Draft): { skill: string; from: string }[] {
  const out: { skill: string; from: string }[] = [];
  for (const s of backgroundOf(d)?.skills ?? []) out.push({ skill: s, from: backgroundOf(d)!.name });
  for (const s of [...(speciesOf(d)?.skills ?? []), ...(subraceOf(d)?.skills ?? [])]) out.push({ skill: s, from: speciesOf(d)!.name });
  return out;
}

function knownLanguages(d: Draft): string[] {
  const out = d.edition === '2024' ? ['Common'] : [...(speciesOf(d)?.languages ?? [])];
  return out;
}

/**
 * What the Skills step asks for, in order. A skill picked in one group is not offered in the others, and a skill
 * granted twice (background and species) gives a free pick instead.
 */
export function proficiencyGroups(d: Draft): PickGroup[] {
  const groups: PickGroup[] = [];
  const cls = classOf(d);
  const sp = speciesOf(d);
  const sub = subraceOf(d);
  const fixed = fixedSkills(d).map((f) => f.skill);
  const dupes = fixed.length - new Set(fixed).size;
  const allSkills = SKILLS.map((s) => s.id);
  if (cls) groups.push({ key: 'class-skills', label: `${cls.name} skills`, count: cls.skillChoice.choose, options: cls.skillChoice.from, kind: 'skill' });
  for (const [i, bits] of [sp, sub].entries()) {
    if (bits?.skillChoice) groups.push({ key: `species-skills-${i}`, label: `${sp!.name} skills`, count: bits.skillChoice.choose, options: bits.skillChoice.from, kind: 'skill' });
  }
  if (backgroundOf(d)?.skillChoice) groups.push({ key: 'bg-skills', label: `${backgroundOf(d)!.name} skills`, count: backgroundOf(d)!.skillChoice!.choose, options: backgroundOf(d)!.skillChoice!.from, kind: 'skill' });
  if (backgroundOf(d)?.toolChoice) groups.push({ key: 'bg-tools', label: backgroundOf(d)!.toolChoice!.desc, count: backgroundOf(d)!.toolChoice!.choose, options: backgroundOf(d)!.toolChoice!.from, kind: 'tool' });
  if (dupes > 0) groups.push({ key: 'replacement-skills', label: 'Replacement skills', count: dupes, options: allSkills, kind: 'skill', hint: 'Your background and species give the same skill, so pick another.' });
  if (cls?.toolChoice) groups.push({ key: 'class-tools', label: cls.toolChoice.desc, count: cls.toolChoice.choose, options: cls.toolChoice.from, kind: 'tool' });
  for (const [i, bits] of [sp, sub].entries()) {
    if (bits?.toolChoice) groups.push({ key: `species-tools-${i}`, label: bits.toolChoice.desc, count: bits.toolChoice.choose, options: bits.toolChoice.from, kind: 'tool' });
  }
  // 2024 rogues learn one more language with Thieves' Cant.
  const langCount = (d.edition === '2024' ? (keyOf(cls) === 'rogue' ? 3 : 2) : 0) + (sp?.languageChoice ?? 0) + (sub?.languageChoice ?? 0) + (backgroundOf(d)?.languageChoice ?? 0);
  if (langCount > 0) {
    const known = knownLanguages(d);
    groups.push({ key: 'languages', label: 'Languages', count: langCount, // Class languages (Druidic, Thieves' Cant) come from the class, not from this choice.
    options: srdFor(d).languages.filter((l) => !known.includes(l) && l !== 'Druidic' && l !== "Thieves' Cant"), kind: 'language' });
  }
  const expertise = [...(cls?.choices ?? []), ...(cls?.subclass?.choices ?? [])].find((c) => c.kind === 'expertise');
  if (expertise) {
    const opts = [...new Set([...skillsSoFar(d, 'class-expertise'), ...(keyOf(cls) === 'rogue' ? ["Thieves' Tools"] : [])])];
    groups.push({ key: 'class-expertise', label: 'Expertise', count: expertise.count, options: opts, kind: 'expertise', hint: 'Double your proficiency bonus for these.' });
  }
  if (cls && cls.masteries > 0) {
    groups.push({ key: 'masteries', label: 'Weapon Mastery', count: cls.masteries, kind: 'mastery',
      options: masteryWeapons(d).map((w) => w.id), hint: 'Use the mastery property of these kinds of weapons.' });
  }
  return groups;
}

/** All proficient skills from fixed grants and every skill group (except the one named). */
function skillsSoFar(d: Draft, exceptKey?: string): string[] {
  const keys = SKILL_GROUP_KEYS.filter((k) => k !== exceptKey);
  return [...new Set([...fixedSkills(d).map((f) => f.skill), ...keys.flatMap((k) => d.picks[k] ?? []), ...askers(d).flatMap((x) => askedSkills(x.ask, d.asked?.[x.key]))])];
}
// Keys of the skill groups, listed here so the expertise group can read them without building the groups again.
const SKILL_GROUP_KEYS = ['class-skills', 'bg-skills', 'species-skills-0', 'species-skills-1', 'replacement-skills'];

/** Options for a group, without the skills already taken elsewhere. */
export function groupOptions(d: Draft, g: PickGroup): string[] {
  if (g.kind !== 'skill') return g.options;
  const taken = new Set(skillsSoFar(d, g.key));
  return g.options.filter((o) => !taken.has(o));
}

// ---------- weapons ----------

export { weaponKey };

function weaponProfs(d: Draft): string[] {
  const cls = classOf(d);
  return [
    ...(cls?.weaponProfIds ?? []), ...(cls?.weapons ?? []),
    ...(speciesOf(d)?.profs ?? []), ...(subraceOf(d)?.profs ?? []),
    ...chosenOptions(d).flatMap((o) => o.profs ?? []),
  ];
}

export function isWeaponProficient(d: Draft, w: SrdWeapon): boolean {
  const keys = new Set(weaponProfs(d).map(weaponKey));
  return (w.category === 'Simple' && keys.has('simple-weapon')) || (w.category === 'Martial' && keys.has('martial-weapon')) || keys.has(weaponKey(w.id));
}

/** 2024 Weapon Mastery: weapons you are proficient with (Barbarians: melee only). */
export function masteryWeapons(d: Draft): SrdWeapon[] {
  return srdFor(d).weapons.filter((w) => w.mastery && isWeaponProficient(d, w) && !(keyOf(classOf(d)) === 'barbarian' && w.ranged));
}

// ---------- equipment ----------

export function equipmentGroups(d: Draft): { key: string; source: string; group: EquipGroup }[] {
  const out: { key: string; source: string; group: EquipGroup }[] = [];
  classOf(d)?.equipment.forEach((g, i) => out.push({ key: `class-${i}`, source: classOf(d)!.name, group: g }));
  backgroundOf(d)?.equipment.forEach((g, i) => out.push({ key: `bg-${i}`, source: backgroundOf(d)!.name, group: g }));
  return out;
}

export const itemName = (d: Draft, id: string): string => srdFor(d).gear.find((g) => g.id === id)?.name ?? id;

/** Items and gold from the chosen equipment; packs are unpacked into their contents. */
export function chosenEquipment(d: Draft): { items: { id: string; name: string; qty: number }[]; gold: number } {
  const srd = srdFor(d);
  const items = new Map<string, number>();
  let gold = 0;
  const add = (id: string, qty: number) => {
    const g = srd.gear.find((x) => x.id === id);
    if (g?.contents.length) for (const c of g.contents) add(c.id, c.qty * qty);
    else items.set(id, (items.get(id) ?? 0) + qty);
  };
  for (const { key, group } of equipmentGroups(d)) {
    const sel = d.equipment[key] ?? { option: group.options.length === 1 ? 0 : -1, picks: [] };
    const opt = group.options[sel.option];
    if (!opt) continue;
    gold += opt.gold;
    for (const it of opt.items) add(it.id, it.qty);
    // Each pick is a list of chosen item ids (e.g. "two martial weapons" is two ids).
    opt.picks.forEach((_p, i) => { for (const id of sel.picks[i] ?? []) add(id, 1); });
  }
  return { items: [...items].map(([id, qty]) => ({ id, name: itemName(d, id), qty })), gold: Math.round(gold * 100) / 100 };
}

// ---------- spells ----------

export interface SpellGroup { key: string; label: string; count: number; options: string[]; fixed?: boolean; hint?: string }

const spellsOf = (d: Draft, cls: string, level: number) => {
  // A 2014 warlock patron adds spells to the list.
  const sub = firstSubclass(d);
  const extra = rawClass(d)?.id === cls && level > 0 && sub?.expandedList ? sub.spells.map((s) => s.id) : [];
  return srdFor(d).spells.filter((s) => (s.classes.includes(cls) || extra.includes(s.id)) && s.level === level).map((s) => s.id);
};

/** How many level-1 spells a 2014 prepared caster prepares: ability modifier + level (min 1). */
function preparedCount(d: Draft): number {
  const cls = classOf(d)!;
  const sc = cls.spellcasting!;
  if (sc.prepared !== null) return sc.prepared;
  return Math.max(1, modifier(finalScores(d)[sc.ability]) + 1);
}

/** Species spells and the abilities they can use: 2024 Elf, Gnome and Tiefling lineages cast their spells with Intelligence, Wisdom or Charisma (player's choice). */
export const lineageAbilities = (d: Draft): Ability[] => (speciesOf(d) && (subraceOf(d) || !speciesOf(d)!.subraces.length) ? speciesAbilities(speciesOf(d)!, subraceOf(d)) : []);
export const lineageCasting = (d: Draft): boolean => lineageAbilities(d).length > 1;

/** Always-prepared or granted spells that need no choice. */
export function grantedSpells(d: Draft): { id: string; from: string }[] {
  const out: { id: string; from: string }[] = [];
  const sp = speciesOf(d);
  for (const id of [...(sp?.spells ?? []), ...(subraceOf(d)?.spells ?? [])]) out.push({ id, from: subraceOf(d)?.name ?? sp!.name });
  const first = firstSubclass(d);
  if (first && !first.expandedList) for (const s of first.spells) if (s.level === 1 && !out.some((x) => x.id === s.id)) out.push({ id: s.id, from: first.name });
  return out;
}

export function spellGroups(d: Draft): SpellGroup[] {
  const groups: SpellGroup[] = [];
  const cls = classOf(d);
  const sc = cls?.spellcasting;
  if (cls && sc) {
    const extraCantrips = chosenOptions(d).reduce((n, o) => n + (o.cantrips ?? 0), 0);
    if (sc.cantrips + extraCantrips > 0) groups.push({ key: 'class-cantrips', label: `${cls.name} cantrips`, count: sc.cantrips + extraCantrips, options: spellsOf(d, spellListOf(cls), 0) });
    if (sc.spellbook) {
      groups.push({ key: 'class-spellbook', label: 'Spellbook', count: sc.spellbook, options: spellsOf(d, spellListOf(cls), 1), hint: 'Level 1 spells written in your spellbook.' });
      groups.push({ key: 'class-prepared', label: 'Prepared from your spellbook', count: preparedCount(d), options: d.spellPicks['class-spellbook'] ?? [] });
    } else if (sc.slots1 > 0) {
      const known = d.edition === '2014' && sc.prepared !== null;
      groups.push({ key: 'class-level1', label: `${cls.name} level 1 spells`, count: preparedCount(d), options: spellsOf(d, spellListOf(cls), 1),
        hint: known ? 'Spells you know.' : 'Spells you prepare. You can change them after a long rest.' });
    }
  }
  for (const p of [...(cls?.levels[0]?.spellPicks ?? []), ...(firstSubclass(d)?.spellPicks ?? []).filter((x) => x.level === 1)]) {
    groups.push({ key: `class-pick-${p.key}`, label: p.label, count: p.count, options: spellsOf(d, p.list, p.cantrips ? 0 : 1) });
  }
  const sp = speciesOf(d);
  const cc = sp?.cantripChoice ?? subraceOf(d)?.cantripChoice;
  if (cc) groups.push({ key: 'species-cantrip', label: cc.label, count: cc.count ?? 1, options: cc.from });
  for (const f of magicInitiates(d)) {
    const list = (f.note || 'Wizard').toLowerCase();
    groups.push({ key: `mi-${f.source}-cantrips`, label: `Magic Initiate (${f.note || 'Wizard'}) cantrips`, count: 2, options: spellsOf(d, list, 0) });
    groups.push({ key: `mi-${f.source}-level1`, label: `Magic Initiate (${f.note || 'Wizard'}) level 1 spell`, count: 1, options: spellsOf(d, list, 1), hint: 'Cast it once per long rest without a slot.' });
  }
  return groups;
}

/** Options for a spell group, without spells already picked in another group (one spell can't be learned twice). */
export function spellGroupOptions(d: Draft, g: SpellGroup): string[] {
  if (g.key === 'class-prepared') return g.options;
  const taken = new Set([
    ...spellGroups(d).filter((x) => x.key !== g.key && x.key !== 'class-prepared').flatMap((x) => d.spellPicks[x.key] ?? []),
    ...grantedSpells(d).map((x) => x.id),
    ...askers(d).flatMap((x) => askedSpells(d.asked?.[x.key])),
  ]);
  return g.options.filter((o) => !taken.has(o));
}

// ---------- validation ----------

/** What still needs doing on a step; an empty list means the step is complete. */
export function stepIssues(d: Draft, step: StepId): string[] {
  const issues: string[] = [];
  const need = (n: number, have: number | undefined, what: string) => { if ((have ?? 0) !== n) issues.push(`Choose ${n} ${what} (${have ?? 0} chosen).`); };
  const askRaise = () => askers(d).filter((x) => x.step === step).flatMap((x) => raiseIssues(draftSheet(d), x.ask, d.asked?.[x.key]));
  switch (step) {
    case 'basics':
      if (!d.name.trim()) issues.push('Give your character a name.');
      break;
    case 'class':
      if (!classOf(d)) { issues.push('Choose a class.'); break; }
      if (firstSubclasses(d).length > 1 && !firstSubclass(d)) issues.push('Choose a subclass.');
      for (const c of classStepChoices(d)) {
        if (c.kind === 'text') { if (!(d.classChoices[c.id]?.[0] ?? '').trim()) issues.push(`Fill in ${c.label}.`); }
        else need(c.count, d.classChoices[c.id]?.length, c.label);
      }
      issues.push(...askRaise());
      break;
    case 'species': {
      const sp = speciesOf(d);
      if (!sp) { issues.push(d.edition === '2014' ? 'Choose a race.' : 'Choose a species.'); break; }
      if (sp.subraces.length && !subraceOf(d)) issues.push(`Choose a ${d.edition === '2014' ? 'subrace' : 'lineage'}.`);
      for (const c of speciesTraitChoices(d)) need(c.count, d.traitChoices[c.id]?.length, c.label);
      if (sp.bonusChoice) need(sp.bonusChoice.choose, d.bonusChoice.length, 'abilities for +1');
      if (sp.featChoice && !d.speciesFeat) issues.push('Choose an origin feat.');
      if (lineageCasting(d) && !d.featAbility.lineage) issues.push('Choose the spellcasting ability for your lineage spells.');
      issues.push(...askRaise());
      break;
    }
    case 'background': {
      const bg = backgroundOf(d);
      if (!bg) { issues.push('Choose a background.'); break; }
      if (d.edition === '2024' && d.bgMode === '2-1') {
        if (!d.bgPlus2 || !d.bgPlus1) issues.push('Choose which abilities get +2 and +1.');
        else if (d.bgPlus2 === d.bgPlus1) issues.push('+2 and +1 must go to different abilities.');
      }
      issues.push(...askRaise());
      break;
    }
    case 'abilities': {
      const vals = ABILITIES.map((a) => d.base[a.id]);
      if (vals.some((v) => v === null)) issues.push('Set all six scores.');
      if (d.method === 'standard') {
        const sorted = [...vals].sort((a, b) => (b ?? 0) - (a ?? 0));
        if (!vals.some((v) => v === null) && sorted.join() !== STANDARD_ARRAY.join()) issues.push('Use each standard array value once.');
      }
      if (d.method === 'pointbuy') {
        const spent = pointBuySpent(d);
        if (spent > POINT_BUY_BUDGET) issues.push(`You spent ${spent} of ${POINT_BUY_BUDGET} points.`);
        if (vals.some((v) => v !== null && (v < 8 || v > 15))) issues.push('Point buy scores go from 8 to 15.');
      }
      if (d.method === 'manual' && vals.some((v) => v !== null && (v < 3 || v > 18))) issues.push('Rolled scores go from 3 to 18.');
      const feat = originFeats(d).find((f) => f.source === 'species');
      const lacks = feat && !vals.some((v) => v === null) ? featNeed(d, feat.id, scoresWithout(d, 'species')) : '';
      if (feat && lacks) issues.push(`${feat.name} needs ${lacks}. Raise the score or pick another feat.`);
      if (scoresSet(d)) issues.push(...draftLacks(d));
      break;
    }
    case 'proficiencies':
      for (const g of proficiencyGroups(d)) {
        const picked = (d.picks[g.key] ?? []).filter((p) => groupOptions(d, g).includes(p));
        need(g.count, picked.length, g.label.toLowerCase());
      }
      for (const { key, ask } of askers(d)) issues.push(...askIssues(draftSheet(d), ask, d.asked?.[key], askTaken(d, key)));
      break;
    case 'equipment':
      for (const { key, group, source } of equipmentGroups(d)) {
        const sel = d.equipment[key];
        const opt = group.options.length === 1 ? 0 : sel?.option ?? -1;
        if (opt < 0) { issues.push(`Choose ${source} equipment: ${group.desc}`); continue; }
        group.options[opt].picks.forEach((p, i) => need(p.count, sel?.picks[i]?.length, p.label.toLowerCase()));
      }
      break;
    case 'spells':
      for (const g of spellGroups(d)) {
        const options = spellGroupOptions(d, g);
        const picked = (d.spellPicks[g.key] ?? []).filter((p) => options.includes(p));
        need(Math.min(g.count, options.length), picked.length, g.label.toLowerCase());
      }
      for (const f of magicInitiates(d)) if (!d.featAbility[f.source]) issues.push('Choose the spellcasting ability for Magic Initiate.');
      break;
    case 'review':
      for (const s of steps(d)) if (s !== 'review' && stepIssues(d, s).length) issues.push(`${stepName(d, s)} isn't finished.`);
      break;
  }
  return issues;
}

/** Keep picks that later steps can no longer offer from lingering (e.g. after changing class). */
export function cleanDraft(d: Draft): Draft {
  const picks: Record<string, string[]> = {};
  for (const g of proficiencyGroups(d)) picks[g.key] = (d.picks[g.key] ?? []).filter((p) => g.options.includes(p)).slice(0, g.count);
  const spellPicks: Record<string, string[]> = {};
  for (const g of spellGroups(d)) spellPicks[g.key] = (d.spellPicks[g.key] ?? []).filter((p) => g.options.includes(p)).slice(0, g.count);
  const next: Draft = { ...d, picks, spellPicks };
  const asks = askers(next);
  if (asks.length || d.asked) {
    next.asked = Object.fromEntries(asks.map((x) => [x.key, d.asked?.[x.key]]).filter((x) => x[1])) as Record<string, FeatAnswers>;
    for (const { key, ask } of asks) if (next.asked[key]) next.asked = { ...next.asked, [key]: cleanAnswers(draftSheet(next), ask, next.asked[key], askTaken(next, key)) };
  }
  return next;
}

// ---------- building the character ----------

/** The "Other proficiencies" text, from where each proficiency came from. */
export function otherProfsText(sources: Record<string, string[]>): string {
  const named = (kind: string) => Object.keys(sources).filter((k) => k.startsWith(`${kind}:`)).map((k) => k.slice(kind.length + 1));
  const toolExpertise = named('expertise').filter((e) => !SKILLS.some((s) => s.id === e));
  return [
    named('armor').length && `Armor: ${named('armor').join(', ')}`,
    named('weapon').length && `Weapons: ${named('weapon').join(', ')}`,
    named('tool').length && `Tools: ${named('tool').join(', ')}${toolExpertise.length ? ` (expertise: ${toolExpertise.join(', ')})` : ''}`,
    `Languages: ${named('language').join(', ')}`,
  ].filter(Boolean).join('\n');
}

const TIEFLING_2024: Record<string, string> = { 'fiendish-legacy-abyssal': 'Poison', 'fiendish-legacy-chthonic': 'Necrotic', 'fiendish-legacy-infernal': 'Fire' };

function resistances(d: Draft): string[] {
  const out: string[] = [];
  const traits = [...(speciesOf(d)?.traits ?? []), ...(subraceOf(d)?.traits ?? [])].map((t) => t.name);
  if (traits.includes('Dwarven Resilience')) out.push('Poison');
  if (traits.includes('Hellish Resistance')) out.push('Fire');
  if (subraceOf(d)?.damageType) out.push(subraceOf(d)!.damageType!);
  if (TIEFLING_2024[d.subraceId ?? '']) out.push(TIEFLING_2024[d.subraceId!]);
  for (const c of speciesTraitChoices(d)) for (const name of d.traitChoices[c.id] ?? []) {
    const opt = c.options?.find((o) => o.name === name);
    const type = opt?.desc.split(' damage')[0];
    if (type && /^[A-Z][a-z]+$/.test(type)) out.push(type);
  }
  return [...new Set(out)];
}

function unarmoredDefense(d: Draft): Character['unarmored'] {
  if (keyOf(classOf(d)) === 'barbarian') return { name: 'Unarmored Defense', base: 10, abilities: ['con'], shieldAllowed: true };
  if (keyOf(classOf(d)) === 'monk') return { name: 'Unarmored Defense', base: 10, abilities: ['wis'], shieldAllowed: false };
  if (classOf(d)?.subclass?.unarmoredBase) return { name: 'Draconic Resilience', base: classOf(d)!.subclass!.unarmoredBase, abilities: [], shieldAllowed: true };
  return null;
}

function bestAc(d: Draft, scores: Record<Ability, number>, items: { id: string }[]): { ac: number; equipped: Set<string>; note: string } {
  const srd = srdFor(d);
  const cls = classOf(d);
  const armorProfs = [...(cls?.armor ?? []), ...(cls?.subclass?.profs ?? []), ...chosenOptions(d).flatMap((o) => o.profs ?? [])].map((s) => s.toLowerCase());
  const can = (cat: string) => armorProfs.some((p) => p.includes('all armor') || p.startsWith(cat.toLowerCase()));
  const dex = modifier(scores.dex);
  const owned = items.map((i) => srd.armor.find((a) => a.id === i.id)).filter((a): a is NonNullable<typeof a> => !!a);
  const shield = owned.find((a) => a.category === 'Shield' && armorProfs.some((p) => p.startsWith('shield')));
  let best = { ac: 10 + dex, equipped: new Set<string>(), note: 'Unarmored' };
  const consider = (ac: number, ids: string[], note: string) => { if (ac > best.ac) best = { ac, equipped: new Set(ids), note }; };
  if (keyOf(cls) === 'barbarian') consider(10 + dex + modifier(scores.con), [], 'Unarmored Defense');
  if (keyOf(cls) === 'monk') consider(10 + dex + modifier(scores.wis), [], 'Unarmored Defense');
  if (cls?.subclass?.unarmoredBase) consider(cls.subclass.unarmoredBase + dex, [], 'Draconic Resilience');
  const fxs = [...(cls?.features ?? []), ...(cls?.subclass?.features ?? []), ...(speciesOf(d)?.traits ?? []), ...(subraceOf(d)?.traits ?? [])].map((f) => f.fx?.unarmored);
  for (const u of fxs) if (u) consider(u.base + dex + u.abilities.reduce((n, a) => n + modifier(scores[a]), 0), [], u.name);
  for (const a of owned) {
    if (a.category === 'Shield' || !can(a.category)) continue;
    const ac = a.base + (a.dex ? (a.maxDex === null ? dex : Math.min(dex, a.maxDex)) : 0);
    consider(ac, [a.id], a.name);
  }
  if (shield && keyOf(cls) !== 'monk') { best = { ac: best.ac + 2, equipped: new Set([...best.equipped, shield.id]), note: `${best.note} + Shield` }; }
  return best;
}

function attackFor(d: Draft, w: SrdWeapon, scores: Record<Ability, number>, masteries: string[]): Attack {
  const finesse = w.properties.includes('Finesse');
  const ability: Ability = w.ranged ? 'dex' : finesse && scores.dex > scores.str ? 'dex' : 'str';
  return {
    id: newId(), name: w.name, ability, proficient: isWeaponProficient(d, w), bonus: 0,
    damage: w.damage, damageType: w.damageType.toLowerCase(), range: w.range, properties: w.properties.join(', '),
    mastery: d.edition === '2024' && masteries.includes(w.id) ? w.mastery : '',
  };
}

export function buildCharacter(d: Draft): Character {
  const srd = srdFor(d);
  const cls = classOf(d)!;
  const sp = speciesOf(d)!;
  const sub = subraceOf(d);
  const bg = backgroundOf(d)!;
  const c = newCharacter(d.edition, d.name.trim());
  if (d.portrait) c.portrait = { main: d.portrait, effects: true, ...(d.portraitClip ? { clips: { main: d.portraitClip } } : {}) };
  const scores = finalScores(d);
  const pb = proficiencyBonus(1);

  c.species = sub && d.edition === '2014' ? sub.name : sp.name;
  c.speciesId = sp.id;
  if (sub) c.subraceId = sub.id;
  c.background = bg.name;
  c.classes = [{ name: cls.name, classId: cls.id, level: 1, hitDie: cls.hitDie, hitDiceUsed: 0, ...(cls.subclass ? { subclass: cls.subclass.name, subclassId: firstSubclass(d)?.id } : {}) }];
  c.abilities = scores;
  c.saveProfs = [...cls.saves];

  // Proficiencies, each with where it came from (shown when tapped on the sheet).
  const sources: Record<string, string[]> = {};
  const grant = (key: string, source: string) => { (sources[key] ??= []).includes(source) || sources[key].push(source); };
  const clsSrc = `${cls.name} (class)`;
  const spSrc = sub ? sub.name : sp.name;
  for (const a of cls.saves) grant(`save:${a}`, clsSrc);

  // Skills
  const skills: Record<string, ProfLevel> = {};
  for (const f of fixedSkills(d)) grant(`skill:${f.skill}`, f.from === bg.name ? `${bg.name} (background)` : spSrc);
  const groupSource = (key: string): string =>
    key === 'class-skills' || key === 'class-tools' ? clsSrc
      : key.startsWith('bg-') ? `${bg.name} (background)`
      : key.startsWith('species-') ? (key.endsWith('-1') && sub ? sub.name : sp.name)
          : key === 'replacement-skills' ? 'Replacement: your background and species gave the same skill'
            : key === 'languages' ? (d.edition === '2024' ? 'Chosen at creation' : `Chosen (${[sp.languageChoice || sub?.languageChoice ? spSrc : '', bg.languageChoice ? bg.name : ''].filter(Boolean).join(' and ')})`)
              : 'Character creation';
  for (const g of proficiencyGroups(d).filter((x) => x.kind === 'skill')) for (const s of d.picks[g.key] ?? []) grant(`skill:${s}`, groupSource(g.key));
  for (const key of Object.keys(sources)) if (key.startsWith('skill:')) skills[key.slice(6)] = 1;
  const expertise = d.picks['class-expertise'] ?? [];
  for (const s of expertise) {
    if (skills[s]) skills[s] = 2;
    grant(`expertise:${s}`, `${cls.name} Expertise`);
  }
  c.skills = skills;

  // Armor, weapons, tools, languages
  const isTool = (p: string) => /tools|supplies|kit|instrument/i.test(p);
  for (const a of cls.armor) grant(`armor:${a}`, clsSrc);
  for (const a of cls.subclass?.profs ?? []) grant(/armor/i.test(a) ? `armor:${a}` : `weapon:${a}`, `${cls.subclass!.name} (subclass)`);
  for (const ch of [...cls.choices, ...(cls.subclass?.choices ?? [])]) for (const o of (ch.options ?? []).filter((x) => d.classChoices[ch.id]?.includes(x.name))) {
    for (const p of o.profs ?? []) grant(/armor/i.test(p) ? `armor:${p}` : `weapon:${p}`, `${ch.label}: ${o.name}`);
  }
  for (const ch of classStepChoices(d)) for (const o of (ch.options ?? []).filter((x) => d.classChoices[ch.id]?.includes(x.name))) {
    if (ch.kind === 'skill' && o.skill) { grant(`skill:${o.skill}`, ch.label); c.skills[o.skill] ||= 1; }
    if (ch.kind === 'language' || ch.kind === 'tool') grant(`${ch.kind}:${o.name}`, ch.label);
  }
  for (const w of cls.weapons) grant(`weapon:${w}`, clsSrc);
  for (const [bits, src] of [[sp, sp.name], [sub, sub?.name ?? '']] as const) for (const p of bits?.profs ?? []) grant(isTool(p) ? `tool:${p}` : `weapon:${p}`, src);
  for (const t of cls.tools) grant(`tool:${t}`, clsSrc);
  for (const t of bg.tools) grant(`tool:${t}`, `${bg.name} (background)`);
  for (const g of proficiencyGroups(d).filter((x) => x.kind === 'tool')) for (const t of d.picks[g.key] ?? []) grant(`tool:${t}`, groupSource(g.key));
  for (const t of expertise.filter((e) => !SKILLS.some((s) => s.id === e))) grant(`expertise:${t}`, `${cls.name} Expertise`);
  if (d.edition === '2024') grant('language:Common', 'Every character');
  for (const l of sp.languages) grant(`language:${l}`, sp.name);
  for (const l of d.picks.languages ?? []) grant(`language:${l}`, groupSource('languages'));
  if (keyOf(cls) === 'rogue') grant("language:Thieves' Cant", clsSrc);
  if (keyOf(cls) === 'druid') grant('language:Druidic', clsSrc);
  c.profSources = sources;
  c.otherProfs = otherProfsText(sources);

  // HP, speed, initiative
  const hpBonus = (sp.hpPerLevel ?? 0) + (sub?.hpPerLevel ?? 0) + (cls.subclass?.hpPerLevel ?? 0);
  const maxHp = Math.max(1, cls.hitDie + modifier(scores.con) + hpBonus);
  c.hp = { max: maxHp, current: maxHp, temp: 0 };
  c.speed = sub?.speedOverride ?? sp.speedOverride ?? sp.speed;
  if (originFeats(d).some((f) => localId(f.id) === 'alert')) c.initiativeBonus = pb;

  // Equipment, armor and attacks
  const eq = chosenEquipment(d);
  const ac = bestAc(d, scores, eq.items);
  c.locked = true;
  c.speedSource = sub?.speedOverride ? sub.name : sp.name;
  c.unarmored = unarmoredDefense(d);
  c.defenses = { ...c.defenses, resistances: resistances(d).join(', ') };
  c.items = eq.items.map((it): Item => {
    const base = srdItem(srd, it.id, it.qty) ?? { name: it.name, qty: it.qty, weight: 0, equipped: false, attuned: false, srdId: it.id };
    return { ...base, id: newId(), name: it.name, equipped: ac.equipped.has(it.id) || !!base.weapon };
  });
  const gp = Math.floor(eq.gold);
  const sp_ = Math.round((eq.gold - gp) * 10);
  c.coins = { cp: 0, sp: sp_, ep: 0, gp, pp: 0 };
  const masteries = d.picks.masteries ?? [];
  c.attacks = c.items.flatMap((it) => {
    const w = srd.weapons.find((x) => x.id === it.srdId);
    return w ? [{ ...attackFor(d, w, scores, masteries), itemId: it.id }] : [];
  });
  if (d.edition === '2024') c.masteries = masteries.map((id) => { const w = srd.weapons.find((x) => x.id === id); return w ? `${w.name} (${w.mastery})` : id; }).join(', ');

  // Spells
  const spells: Spell[] = [];
  const addSpell = (id: string, prepared = true, source?: string, ability?: Ability | null) => {
    const s = srd.spells.find((x) => x.id === id);
    if (s && !spells.some((x) => x.name === s.name)) spells.push({ ...srdSpell(s), id: newId(), prepared, ...(source ? { source } : {}), ...(ability ? { ability } : {}) });
  };
  const prepared = new Set(d.spellPicks['class-prepared'] ?? []);
  const classAbility = cls.spellcasting?.ability ?? null;
  for (const g of spellGroups(d)) {
    if (g.key === 'class-prepared') continue;
    const mi = g.key.match(/^mi-(.+)-(cantrips|level1)$/);
    const miFeat = mi ? magicInitiates(d).find((f) => f.source === mi[1]) : undefined;
    const source = g.key.startsWith('class-') ? cls.name
      : g.key === 'species-cantrip' ? sp.name
      : miFeat ? `Magic Initiate (${miFeat.note || 'Wizard'})` : undefined;
    const ability = g.key.startsWith('class-') ? classAbility : miFeat ? d.featAbility[miFeat.source] ?? null : null;
    for (const id of d.spellPicks[g.key] ?? []) addSpell(id, g.key === 'class-spellbook' ? prepared.has(id) : true, source, ability);
  }
  const lineage = lineageCasting(d) ? d.featAbility.lineage ?? null : lineageAbilities(d)[0] ?? null;
  const speciesSpells = new Set([...(speciesOf(d)?.spells ?? []), ...(subraceOf(d)?.spells ?? [])]);
  for (const s of grantedSpells(d)) {
    const fromSpecies = speciesSpells.has(s.id);
    addSpell(s.id, true, fromSpecies ? sp.name : s.from, fromSpecies ? lineage : null);
  }
  if (d.classChoices.invocation?.includes('Pact of the Chain')) addSpell('find-familiar', true, 'Pact of the Chain', classAbility);
  c.spells = spells;
  if (cls.spellcasting && castsAtFirst(cls)) {
    c.spellcasting.ability = cls.spellcasting.ability;
    if (cls.spellcasting.pact) c.spellcasting.pact = { level: 1, max: cls.spellcasting.slots1, used: 0 };
    else c.spellcasting.slots[0] = { max: cls.spellcasting.slots1, used: 0 };
  } else {
    const mi = magicInitiates(d)[0];
    if (mi && d.featAbility[mi.source]) c.spellcasting.ability = d.featAbility[mi.source]!;
    else if (lineage) c.spellcasting.ability = lineage;
  }

  // Features
  const features: Feature[] = [];
  const addFeature = (name: string, source: string, description: string, fx?: FeatureFx) => {
    applyFx(c, fx, `${name} (${source})`, grant);
    features.push({ id: newId(), name, source, description, usesUsed: 0, usesMax: 0, recharge: 'long', ...featureFields(fx) });
  };
  for (const f of cls.features) addFeature(f.name, cls.name, f.desc, f.fx);
  if (cls.subclass) {
    addFeature(cls.subclass.name, cls.name, firstSubclass(d)?.book ? firstSubclass(d)!.desc : `Your ${cls.name.toLowerCase()} subclass.`, firstSubclass(d)?.fx);
    for (const f of cls.subclass.features) addFeature(f.name, cls.subclass.name, f.desc, f.fx);
  }
  for (const ch of [...cls.choices, ...(cls.subclass?.choices ?? [])]) {
    const picked = d.classChoices[ch.id] ?? [];
    if (ch.kind === 'text' && picked[0]?.trim()) addFeature(`${ch.label}: ${picked[0].trim()}`, cls.name, '');
    if (ch.kind === 'option') for (const name of picked) {
      const o = ch.options?.find((x) => x.name === name);
      if (o) addFeature(`${ch.label}: ${o.name}`, cls.name, o.desc, o.fx);
    }
  }
  for (const t of [...sp.traits, ...(sub?.traits ?? [])]) addFeature(t.name, sub?.name ?? sp.name, t.desc, t.fx);
  for (const ch of speciesTraitChoices(d)) for (const name of d.traitChoices[ch.id] ?? []) {
    const o = ch.options?.find((x) => x.name === name);
    if (o) addFeature(o.name, sp.name, o.desc, o.fx);
  }
  if (bg.feature) addFeature(bg.feature.name, bg.name, bg.feature.desc, bg.feature.fx);
  for (const f of originFeats(d)) {
    const feat = srd.feats.find((x) => x.id === f.id);
    const ability = d.featAbility[f.source];
    const extra = isInitiate(d, f) ? `\n\nSpell list: ${f.note || 'Wizard'}. Spellcasting ability: ${ability ? abilityName(ability) : '—'}.` : '';
    addFeature(f.note ? `${f.name} (${f.note})` : f.name, `${f.source === 'background' ? bg.name : sp.name} (origin feat)`, (feat?.desc ?? '') + extra, feat?.fx);
  }
  c.features = features;
  for (const { key, ask, step, feature } of askers(d)) {
    const a = d.asked?.[key] ?? noAnswers();
    if (feature) {
      applyAnswers(c, ask, a, features.find((f) => f.name === feature.name && f.source === feature.source) ?? null, grant, ask.name, (step === 'class' ? classAbility : lineage) ?? a.ability);
      if (a.ability && !c.spellcasting.ability) c.spellcasting.ability = a.ability;
      continue;
    }
    const feat = key.startsWith('trait-') ? null : features.find((f) => f.source === `${key === 'background' ? bg.name : sp.name} (origin feat)`) ?? null;
    const ability = feat ? castAbility(ask, a) : lineage ?? a.ability;
    applyAnswers(c, ask, a, feat, grant, feat ? `${ask.name} (origin feat)` : ask.name, ability);
    if (ability && !c.spellcasting.ability) c.spellcasting.ability = ability;
  }
  c.otherProfs = otherProfsText(sources);
  const extraHp = featureHp(c);
  c.hp = { ...c.hp, max: c.hp.max + extraHp, current: c.hp.current + extraHp };
  c.ac = acBreakdown(c).total;
  return addFeatureSpells(addSpeciesSpells(setFeatureLimits(c)));
}
