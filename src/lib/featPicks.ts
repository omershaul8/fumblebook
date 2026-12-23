// What feats and species traits from Library books ask for: scores to raise, skills, tools, languages, options,
// expertise and spells from a list. The creator, Level up and Lessons of the First Ones all ask through this. Pure logic, no React.
import { newId } from './character';
import { applyFx, featureFields, type Grant } from './effects';
import { knownMetamagic } from './metamagic';
import { ABILITIES, SKILLS } from './rules';
import { SRD, type AskedPicks, type ClassChoice, type FeatRaise, type FeatureFx, type OptionNamed, type SpellPick } from './srd';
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

/** Skills, spells and training ("tool:Drum", "language:Elvish") other picks already take, so nothing is picked twice. */
export interface Taken { skills: string[]; spells: string[]; expertise?: string[]; training?: string[] }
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

const chosen = (ch: ClassChoice, a: FeatAnswers | null | undefined): OptionNamed[] => (ch.kind === 'option' ? (ch.options ?? []).filter((o) => a?.choices[ch.id]?.includes(o.name)) : []);
/** Everything asked for right now: the feat's own picks, plus those of the options picked in it. */
export function openPicks(f: Asking | undefined | null, a: FeatAnswers | null | undefined): AskedPicks {
  const out: AskedPicks = { choices: [], expertise: 0, spells: [] };
  const add = (p: AskedPicks | undefined) => {
    if (!p) return;
    out.expertise += p.expertise;
    out.spells.push(...p.spells.filter((s) => !out.spells.some((x) => x.key === s.key)));
    for (const ch of p.choices) {
      if (out.choices.some((x) => x.id === ch.id)) continue;
      out.choices.push(ch);
      for (const o of chosen(ch, a)) add(o.picks);
    }
  };
  add(f?.picks);
  return out;
}
/** The options picked, also those inside other options. */
const openOptions = (f: Asking | undefined | null, a: FeatAnswers | null | undefined): OptionNamed[] => openPicks(f, a).choices.flatMap((ch) => chosen(ch, a));

/** Options for a choice, without those the character already has. */
export function choiceOptions(c: Character, ch: ClassChoice): string[] {
  if (ch.kind === 'skill') return (ch.options ?? []).filter((o) => !c.skills[o.skill!]).map((o) => o.name);
  if (ch.kind === 'training') return (ch.options ?? []).filter((o) => (o.skill ? !c.skills[o.skill] : !c.profSources?.[`tool:${o.name}`])).map((o) => o.name);
  if (ch.kind === 'language' || ch.kind === 'tool') return (ch.options ?? []).map((o) => o.name).filter((n) => !c.profSources?.[`${ch.kind}:${n}`]);
  const known = ch.id === 'metamagic' ? knownMetamagic(c).map((o) => o.name) : [];
  return (ch.options ?? []).map((o) => o.name).filter((n) => !known.includes(n) && !c.features.some((f) => f.name === `${ch.label}: ${n}`));
}

const skillOf = (ch: ClassChoice, name: string) => ch.options?.find((o) => o.name === name)?.skill ?? '';
/** Skills picked in these answers, except in one choice. */
export const askedSkills = (f: Asking | undefined | null, a: FeatAnswers | null | undefined, except = ''): string[] =>
  openPicks(f, a).choices.filter((ch) => (ch.kind === 'skill' || ch.kind === 'training') && ch.id !== except).flatMap((ch) => (a?.choices[ch.id] ?? []).map((n) => skillOf(ch, n)).filter(Boolean));
/** Tools and languages picked in these answers, as proficiency keys. */
export const askedTraining = (f: Asking | undefined | null, a: FeatAnswers | null | undefined, except = ''): string[] =>
  openPicks(f, a).choices.filter((ch) => ['tool', 'language', 'training'].includes(ch.kind) && ch.id !== except)
    .flatMap((ch) => (a?.choices[ch.id] ?? []).filter((n) => !skillOf(ch, n)).map((n) => `${ch.kind === 'language' ? 'language' : 'tool'}:${n}`));
export const askedSpells = (a: FeatAnswers | null | undefined): string[] => Object.values(a?.spells ?? {}).flat();

/** What a feat's choice offers: not what the sheet, the other picks or the feat's own other picks already give. */
export function askedOptions(c: Character, f: Asking, a: FeatAnswers, ch: ClassChoice, taken: Taken = NONE): string[] {
  const list = choiceOptions(c, ch);
  if (ch.kind === 'option' || ch.kind === 'text') return list;
  const grants = [f.fx, ...openOptions(f, a).map((o) => o.fx)].map((fx) => fx?.grants);
  const skills = [...taken.skills, ...askedSkills(f, a, ch.id), ...grants.flatMap((g) => g?.skills ?? [])];
  const training = [...(taken.training ?? []), ...askedTraining(f, a, ch.id), ...grants.flatMap((g) => [...(g?.tools ?? []).map((t) => `tool:${t}`), ...(g?.languages ?? []).map((l) => `language:${l}`)])];
  return list.filter((n) => { const s = skillOf(ch, n); return s ? !skills.includes(s) : !training.includes(`${ch.kind === 'language' ? 'language' : 'tool'}:${n}`); });
}
export function askedExpertise(c: Character, f: Asking, a: FeatAnswers, taken: Taken = NONE): string[] {
  const mine = [...taken.skills, ...askedSkills(f, a), ...[f.fx, ...openOptions(f, a).map((o) => o.fx)].flatMap((fx) => fx?.grants?.skills ?? [])];
  return SKILLS.map((s) => s.id).filter((s) => c.skills[s] !== 2 && (c.skills[s] === 1 || mine.includes(s)) && !taken.expertise?.includes(s));
}
export function askedSpellOptions(c: Character, f: Asking, a: FeatAnswers, p: SpellPick, taken: Taken = NONE): string[] {
  const gone = new Set([...taken.spells, ...Object.entries(a.spells).filter(([k]) => k !== p.key).flatMap(([, v]) => v), ...[f.fx, ...openOptions(f, a).map((o) => o.fx)].flatMap((fx) => fx?.spells ?? []).map((s) => s.id), ...c.spells.map((s) => s.srdId ?? '')]);
  return SRD[c.edition].spells.filter((s) => s.classes.includes(p.list) && !gone.has(s.id) && (p.cantrips ? s.level === 0 : s.level > 0 && s.level <= (p.maxLevel ?? 1)))
    .sort((x, y) => x.level - y.level || x.name.localeCompare(y.name)).map((s) => s.id);
}

/** Does the feat give spells whose casting ability is still open? A feat that raises one mental score casts with that one. */
export const givesSpells = (f: Asking, a?: FeatAnswers | null): boolean => !!(openPicks(f, a).spells.length || f.fx?.spells?.length || openOptions(f, a).some((o) => o.fx?.spells?.length));
const castsWithRaised = (f: Asking) => !!f.increase?.length && (f.raiseCount ?? 1) === 1 && f.increase.every((x) => MENTAL.includes(x));
export const asksAbility = (f: Asking, a?: FeatAnswers | null): boolean => givesSpells(f, a) && !f.knownAbility && !castsWithRaised(f);
export const castAbility = (f: Asking, a: FeatAnswers | null | undefined, scores?: Record<Ability, number>): Ability | null =>
  (!givesSpells(f, a) ? null : castsWithRaised(f) ? raised(f, a, scores)[0] ?? a?.ability ?? null : a?.ability ?? null);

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
  const open = openPicks(f, a);
  for (const ch of open.choices) {
    const got = (a.choices[ch.id] ?? []).filter((x) => x.trim());
    if (ch.kind === 'text') { if (got.length < ch.count) out.push(`${ch.label}: fill in ${ch.count}.`); continue; }
    const options = askedOptions(c, f, a, ch, taken);
    const need = Math.min(ch.count, options.length);
    if (got.filter((x) => options.includes(x)).length < need) out.push(`${ch.label}: pick ${need}.`);
  }
  const experts = askedExpertise(c, f, a, taken);
  const ex = Math.min(open.expertise, experts.length);
  if (a.expertise.filter((s) => experts.includes(s)).length < ex) out.push(`${f.name}: pick ${some(ex, 'skill')} for Expertise.`);
  for (const p of open.spells) {
    const options = askedSpellOptions(c, f, a, p, taken);
    const need = Math.min(p.count, options.length);
    if ((a.spells[p.key] ?? []).filter((x) => options.includes(x)).length < need) out.push(`${p.label}: pick ${need}.`);
  }
  if (asksAbility(f, a) && !a.ability) out.push(`${f.name}: pick the spellcasting ability.`);
  return out;
}

/** Drop picks that no longer fit. */
export function cleanAnswers(c: Character, f: Asking | undefined | null, a: FeatAnswers | null | undefined, taken: Taken = NONE, scores?: Record<Ability, number>): FeatAnswers {
  if (!f || !a) return noAnswers();
  const out: FeatAnswers = { ...noAnswers(), raise: raised(f, a, scores), choices: { ...a.choices }, spells: { ...a.spells } };
  // Outer picks first: dropping an option also drops what was picked inside it.
  const seen = new Set<string>();
  for (let ch: ClassChoice | undefined; (ch = openPicks(f, out).choices.find((x) => !seen.has(x.id))); ) {
    seen.add(ch.id);
    const options = ch.kind === 'text' ? null : askedOptions(c, f, out, ch, taken);
    out.choices[ch.id] = (a.choices[ch.id] ?? []).filter((x) => !options || options.includes(x)).slice(0, ch.count);
  }
  const open = openPicks(f, out);
  out.choices = Object.fromEntries(open.choices.map((ch) => [ch.id, out.choices[ch.id]]));
  out.spells = Object.fromEntries(open.spells.map((p) => [p.key, a.spells[p.key] ?? []]));
  for (const p of open.spells) { const options = askedSpellOptions(c, f, out, p, taken); out.spells[p.key] = out.spells[p.key].filter((x) => options.includes(x)).slice(0, p.count); }
  const experts = askedExpertise(c, f, out, taken);
  out.expertise = a.expertise.filter((s) => experts.includes(s)).slice(0, open.expertise);
  out.ability = asksAbility(f, out) ? a.ability : null;
  return out;
}

// ---------- applying ----------

/** Skills, languages and proficiencies an option gives, with where they come from. */
export function grantChoice(n: Character, ch: ClassChoice, picked: string[], grant: Grant, source = ch.label): void {
  for (const o of (ch.options ?? []).filter((x) => picked.includes(x.name))) {
    if ((ch.kind === 'skill' || ch.kind === 'training') && o.skill) { grant(`skill:${o.skill}`, source); if (!n.skills[o.skill]) n.skills[o.skill] = 1; }
    else if (ch.kind === 'language' || ch.kind === 'tool' || ch.kind === 'training') grant(`${ch.kind === 'language' ? 'language' : 'tool'}:${o.name}`, source);
    for (const p of o.profs ?? []) grant(/armor/i.test(p) ? `armor:${p}` : `weapon:${p}`, source === ch.label ? `${ch.label}: ${o.name}` : source);
  }
}

/** Effects of the options picked in the feat, for hit points. */
export const pickedOptionFx = (f: Asking | undefined | null, a: FeatAnswers | null | undefined): (FeatureFx | undefined)[] =>
  openOptions(f, a).map((o) => o.fx);

/**
 * Put the picks on the sheet; changes `n`. `feature` is the feat's own feature, already on the sheet: its options go
 * next to it, and it remembers the ability its spells use. `tag` names the feat in the proficiency sources. Scores
 * and hit points are left to the caller.
 */
export function applyAnswers(n: Character, f: Asking, a: FeatAnswers, feature: Feature | null, grant: Grant, tag: string, ability: Ability | null = castAbility(f, a)): void {
  for (const ch of openPicks(f, a).choices) {
    const picked = (a.choices[ch.id] ?? []).filter((x) => x.trim());
    if (ch.kind !== 'option' && ch.kind !== 'text') { grantChoice(n, ch, picked, grant, tag); continue; }
    for (const name of picked) {
      const o = ch.kind === 'option' ? ch.options?.find((x) => x.name === name) : { name: name.trim(), desc: '', fx: undefined };
      if (!o) continue;
      applyFx(n, o.fx, tag, grant);
      n.features.push({ id: newId(), name: `${ch.label}: ${o.name}`, source: feature?.source ?? f.name, description: o.desc, usesMax: 0, usesUsed: 0, recharge: 'long', ...featureFields(o.fx), ...(o.fx?.spells?.length && ability ? { spellAbility: ability } : {}), ...(feature ? { from: feature.id } : {}) });
    }
  }
  for (const s of a.expertise) { grant(`expertise:${s}`, tag); n.skills[s] = 2; }
  for (const id of askedSpells(a)) {
    const s = SRD[n.edition].spells.find((x) => x.id === id);
    if (s && !n.spells.some((x) => x.srdId === id)) n.spells.push({ ...srdSpell(s), id: newId(), prepared: true, source: f.name, ...(ability ? { ability } : {}) });
  }
  if (feature && ability && f.fx?.spells?.length) feature.spellAbility = ability;
}

/** A picked option as something that asks: null when it asks for nothing. `ability`: its spells use the class's ability. */
export function optionAsk(o: OptionNamed, ability?: Ability | null): Asking | null {
  const ask: Asking = { name: o.name, ...o.raise, ...(o.picks ? { picks: o.picks } : {}), ...(ability ? { knownAbility: true } : {}) };
  return o.picks || o.raise ? ask : null;
}

export const abilityLabel = (a: Ability): string => ABILITIES.find((x) => x.id === a)?.name ?? a;
