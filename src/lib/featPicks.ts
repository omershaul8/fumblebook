// What feats and species traits from Library books ask for: scores to raise, skills, tools, languages, options,
// expertise and spells from a list. The creator, Level up and Lessons of the First Ones all ask through this. Pure logic, no React.
import { newId } from './character';
import { applyFx, featureFields, type Grant } from './effects';
import { knownMetamagic } from './metamagic';
import { ABILITIES, SKILLS } from './rules';
import { SRD, type AskedPicks, type ClassChoice, type FeatRaise, type FeatureFx, type SpellPick } from './srd';
import { srdSpell } from './spells';
import type { Ability, Character, Feature } from './types';

/** A feat, or anything else that asks the same way. */
export interface Asking extends FeatRaise { name: string; picks?: AskedPicks; fx?: FeatureFx;
  /** Something else already says what its spells are cast with. */
  knownAbility?: boolean }
export interface FeatAnswers {
  raise: Ability[];
  choices: Record<string, string[]>;
  expertise: string[];
  spells: Record<string, string[]>;
  /** Casts the feat's spells. */
  ability: Ability | null;
}
export const noAnswers = (): FeatAnswers => ({ raise: [], choices: {}, expertise: [], spells: {}, ability: null });

/** Skills and spells other picks already take, so nothing is picked twice. */
export interface Taken { skills: string[]; spells: string[]; expertise?: string[] }
const NONE: Taken = { skills: [], spells: [] };

const MENTAL: Ability[] = ['int', 'wis', 'cha'];
export const castAbilities = MENTAL;

// ---------- scores ----------

/** Scores that can still go up. Without a sheet (the creator, before scores are set) all of them. */
export const raiseOptions = (f: FeatRaise, scores?: Record<Ability, number>): Ability[] =>
  (f.increase ?? []).filter((a) => !scores || scores[a] < (f.maxScore ?? 20));
export const raiseCount = (f: FeatRaise, scores?: Record<Ability, number>): number => Math.min(f.raiseCount ?? 1, raiseOptions(f, scores).length);
/** The scores a feat raises: all of them when there is nothing to choose. */
export function raised(f: FeatRaise, a: FeatAnswers | null | undefined, scores?: Record<Ability, number>): Ability[] {
  const options = raiseOptions(f, scores);
  return options.length <= (f.raiseCount ?? 1) ? options : [...new Set(a?.raise ?? [])].filter((x) => options.includes(x)).slice(0, f.raiseCount ?? 1);
}
export function raiseScores(scores: Record<Ability, number>, f: FeatRaise, a: FeatAnswers | null | undefined): Record<Ability, number> {
  const out = { ...scores };
  for (const x of raised(f, a, scores)) out[x] = Math.max(out[x], Math.min(f.maxScore ?? 20, out[x] + (f.raiseBy ?? 1)));
  return out;
}

// ---------- options ----------

/** Options for a choice, without those the character already has. */
export function choiceOptions(c: Character, ch: ClassChoice): string[] {
  if (ch.kind === 'skill') return (ch.options ?? []).filter((o) => !c.skills[o.skill!]).map((o) => o.name);
  if (ch.kind === 'language' || ch.kind === 'tool') return (ch.options ?? []).map((o) => o.name).filter((n) => !c.profSources?.[`${ch.kind}:${n}`]);
  const known = ch.id === 'metamagic' ? knownMetamagic(c).map((o) => o.name) : [];
  return (ch.options ?? []).map((o) => o.name).filter((n) => !known.includes(n) && !c.features.some((f) => f.name === `${ch.label}: ${n}`));
}

const skillOf = (ch: ClassChoice, name: string) => ch.options?.find((o) => o.name === name)?.skill ?? '';
/** Skills picked in these answers, except in one choice. */
export const askedSkills = (p: AskedPicks | undefined, a: FeatAnswers | null | undefined, except = ''): string[] =>
  (p?.choices ?? []).filter((ch) => ch.kind === 'skill' && ch.id !== except).flatMap((ch) => (a?.choices[ch.id] ?? []).map((n) => skillOf(ch, n)));
export const askedSpells = (a: FeatAnswers | null | undefined): string[] => Object.values(a?.spells ?? {}).flat();

/** What a feat's choice offers: not what the sheet, the other picks or the feat's own other picks already give. */
export function askedOptions(c: Character, f: Asking, a: FeatAnswers, ch: ClassChoice, taken: Taken = NONE): string[] {
  const list = choiceOptions(c, ch);
  if (ch.kind !== 'skill') return list;
  const gone = [...taken.skills, ...askedSkills(f.picks, a, ch.id), ...(f.fx?.grants?.skills ?? [])];
  return list.filter((n) => !gone.includes(skillOf(ch, n)));
}
export function askedExpertise(c: Character, f: Asking, a: FeatAnswers, taken: Taken = NONE): string[] {
  const mine = [...taken.skills, ...askedSkills(f.picks, a), ...(f.fx?.grants?.skills ?? [])];
  return SKILLS.map((s) => s.id).filter((s) => c.skills[s] !== 2 && (c.skills[s] === 1 || mine.includes(s)) && !taken.expertise?.includes(s));
}
export function askedSpellOptions(c: Character, f: Asking, a: FeatAnswers, p: SpellPick, taken: Taken = NONE): string[] {
  const gone = new Set([...taken.spells, ...Object.entries(a.spells).filter(([k]) => k !== p.key).flatMap(([, v]) => v), ...(f.fx?.spells ?? []).map((s) => s.id), ...c.spells.map((s) => s.srdId ?? '')]);
  return SRD[c.edition].spells.filter((s) => s.classes.includes(p.list) && !gone.has(s.id) && (p.cantrips ? s.level === 0 : s.level > 0 && s.level <= (p.maxLevel ?? 1)))
    .sort((x, y) => x.level - y.level || x.name.localeCompare(y.name)).map((s) => s.id);
}

/** Does the feat give spells whose casting ability is still open? A feat that raises one mental score casts with that one. */
export const givesSpells = (f: Asking): boolean => !!(f.picks?.spells.length || f.fx?.spells?.length);
const castsWithRaised = (f: Asking) => !!f.increase?.length && (f.raiseCount ?? 1) === 1 && f.increase.every((x) => MENTAL.includes(x));
export const asksAbility = (f: Asking): boolean => givesSpells(f) && !f.knownAbility && !castsWithRaised(f);
export const castAbility = (f: Asking, a: FeatAnswers | null | undefined, scores?: Record<Ability, number>): Ability | null =>
  (!givesSpells(f) ? null : castsWithRaised(f) ? raised(f, a, scores)[0] ?? a?.ability ?? null : a?.ability ?? null);

/** Does it ask for anything besides scores? */
export const hasPicks = (f: Asking | undefined | null): f is Asking => !!f && (!!f.picks?.choices.length || !!f.picks?.expertise || givesSpells(f));

// ---------- validation ----------

const some = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`;
export function raiseIssues(f: Asking, a: FeatAnswers | null | undefined, scores?: Record<Ability, number>): string[] {
  const need = raiseCount(f, scores);
  return raised(f, a, scores).length < need ? [need === 1 ? 'Pick the score the feat raises.' : `Pick ${need} scores the feat raises.`] : [];
}

/** What is still open besides the scores. */
export function askIssues(c: Character, f: Asking, answers: FeatAnswers | null | undefined, taken: Taken = NONE): string[] {
  const a = answers ?? noAnswers();
  const out: string[] = [];
  for (const ch of f.picks?.choices ?? []) {
    const got = (a.choices[ch.id] ?? []).filter((x) => x.trim());
    if (ch.kind === 'text') { if (got.length < ch.count) out.push(`${ch.label}: fill in ${ch.count}.`); continue; }
    const options = askedOptions(c, f, a, ch, taken);
    const need = Math.min(ch.count, options.length);
    if (got.filter((x) => options.includes(x)).length < need) out.push(`${ch.label}: pick ${need}.`);
  }
  const experts = askedExpertise(c, f, a, taken);
  const ex = Math.min(f.picks?.expertise ?? 0, experts.length);
  if (a.expertise.filter((s) => experts.includes(s)).length < ex) out.push(`${f.name}: pick ${some(ex, 'skill')} for Expertise.`);
  for (const p of f.picks?.spells ?? []) {
    const options = askedSpellOptions(c, f, a, p, taken);
    const need = Math.min(p.count, options.length);
    if ((a.spells[p.key] ?? []).filter((x) => options.includes(x)).length < need) out.push(`${p.label}: pick ${need}.`);
  }
  if (asksAbility(f) && !a.ability) out.push(`${f.name}: pick the spellcasting ability.`);
  return out;
}

/** Drop picks that no longer fit. */
export function cleanAnswers(c: Character, f: Asking | undefined | null, a: FeatAnswers | null | undefined, taken: Taken = NONE, scores?: Record<Ability, number>): FeatAnswers {
  if (!f || !a) return noAnswers();
  const out: FeatAnswers = { ...noAnswers(), raise: raised(f, a, scores), ability: asksAbility(f) ? a.ability : null, choices: { ...a.choices }, spells: { ...a.spells } };
  for (const ch of f.picks?.choices ?? []) {
    const options = ch.kind === 'text' ? null : askedOptions(c, f, out, ch, taken);
    out.choices[ch.id] = (a.choices[ch.id] ?? []).filter((x) => !options || options.includes(x)).slice(0, ch.count);
  }
  out.choices = Object.fromEntries((f.picks?.choices ?? []).map((ch) => [ch.id, out.choices[ch.id]]));
  for (const p of f.picks?.spells ?? []) { const options = askedSpellOptions(c, f, out, p, taken); out.spells[p.key] = (a.spells[p.key] ?? []).filter((x) => options.includes(x)).slice(0, p.count); }
  out.spells = Object.fromEntries((f.picks?.spells ?? []).map((p) => [p.key, out.spells[p.key]]));
  const experts = askedExpertise(c, f, out, taken);
  out.expertise = a.expertise.filter((s) => experts.includes(s)).slice(0, f.picks?.expertise ?? 0);
  return out;
}

// ---------- applying ----------

/** Skills, languages and proficiencies an option gives, with where they come from. */
export function grantChoice(n: Character, ch: ClassChoice, picked: string[], grant: Grant, source = ch.label): void {
  for (const o of (ch.options ?? []).filter((x) => picked.includes(x.name))) {
    if (ch.kind === 'skill' && o.skill) { grant(`skill:${o.skill}`, source); if (!n.skills[o.skill]) n.skills[o.skill] = 1; }
    if (ch.kind === 'language' || ch.kind === 'tool') grant(`${ch.kind}:${o.name}`, source);
    for (const p of o.profs ?? []) grant(/armor/i.test(p) ? `armor:${p}` : `weapon:${p}`, source === ch.label ? `${ch.label}: ${o.name}` : source);
  }
}

/** Effects of the options picked in the feat, for hit points. */
export const pickedOptionFx = (f: Asking | undefined | null, a: FeatAnswers | null | undefined): (FeatureFx | undefined)[] =>
  (f?.picks?.choices ?? []).flatMap((ch) => (ch.options ?? []).filter((o) => a?.choices[ch.id]?.includes(o.name)).map((o) => o.fx));

/**
 * Put the picks on the sheet; changes `n`. `feature` is the feat's own feature, already on the sheet: its options go
 * next to it, and it remembers the ability its spells use. `tag` names the feat in the proficiency sources. Scores
 * and hit points are left to the caller.
 */
export function applyAnswers(n: Character, f: Asking, a: FeatAnswers, feature: Feature | null, grant: Grant, tag: string, ability: Ability | null = castAbility(f, a)): void {
  for (const ch of f.picks?.choices ?? []) {
    const picked = (a.choices[ch.id] ?? []).filter((x) => x.trim());
    if (ch.kind !== 'option' && ch.kind !== 'text') { grantChoice(n, ch, picked, grant, tag); continue; }
    for (const name of picked) {
      const o = ch.kind === 'option' ? ch.options?.find((x) => x.name === name) : { name: name.trim(), desc: '', fx: undefined };
      if (!o) continue;
      applyFx(n, o.fx, tag, grant);
      n.features.push({ id: newId(), name: `${ch.label}: ${o.name}`, source: feature?.source ?? f.name, description: o.desc, usesMax: 0, usesUsed: 0, recharge: 'long', ...featureFields(o.fx), ...(feature ? { from: feature.id } : {}) });
    }
  }
  for (const s of a.expertise) { grant(`expertise:${s}`, tag); n.skills[s] = 2; }
  for (const id of askedSpells(a)) {
    const s = SRD[n.edition].spells.find((x) => x.id === id);
    if (s && !n.spells.some((x) => x.srdId === id)) n.spells.push({ ...srdSpell(s), id: newId(), prepared: true, source: f.name, ...(ability ? { ability } : {}) });
  }
  if (feature && ability && f.fx?.spells?.length) feature.spellAbility = ability;
}

export const abilityLabel = (a: Ability): string => ABILITIES.find((x) => x.id === a)?.name ?? a;
