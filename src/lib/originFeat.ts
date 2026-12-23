// The Origin feat from the 2024 invocation Lessons of the First Ones: which feats can be picked, what each one still
// asks for (Magic Initiate's list, ability and spells; Skilled's skills), and putting the feat on the sheet or taking
// it off again when the invocation is swapped. Pure logic, no React.
import { newId } from './character';
import { applyFx, featureFields } from './effects';
import { applyAnswers, askIssues, cleanAnswers, hasPicks, type Asking, type FeatAnswers, type Taken } from './featPicks';
import { PREFIX } from './invocations';
import { ABILITIES, proficiencyBonus, SKILLS, totalLevel } from './rules';
import { localId, SRD } from './srd';
import { srdSpell } from './spells';
import type { Ability, Character, Feature } from './types';

export type { Taken };

export const LESSONS = 'Lessons of the First Ones';

export interface FeatPick {
  featId: string | null;
  /** Magic Initiate: class list, casting ability, two cantrips and a level 1 spell. */
  list: string | null;
  ability: Ability | null;
  cantrips: string[];
  spell: string[];
  /** Skilled. */
  skills: string[];
  /** What a feat from a book asks for. */
  answers?: FeatAnswers | null;
}
export const newFeatPick = (featId: string | null = null): FeatPick => ({ featId, list: null, ability: null, cantrips: [], spell: [], skills: [] });

const NONE: Taken = { skills: [], spells: [] };

const LISTS = ['Cleric', 'Druid', 'Wizard'];
export const MI_ABILITIES: Ability[] = ['int', 'wis', 'cha'];
const miName = (list: string) => `Magic Initiate (${list})`;
const feats = (c: Character) => SRD[c.edition].feats;
export const pickedFeat = (c: Character, p: FeatPick | null | undefined) => feats(c).find((f) => f.id === p?.featId);
export const isMagicInitiate = (id: string | null | undefined): boolean => !!id && localId(id) === 'magic-initiate';
export const isSkilled = (id: string | null | undefined): boolean => !!id && localId(id) === 'skilled';
/** What a book's feat asks for here. Lessons gives no score increase: the 2024 Origin feats have none. */
export const lessonAsk = (c: Character, p: FeatPick | null | undefined): Asking | null => {
  const f = pickedFeat(c, p);
  const ask = f && !isSkilled(f.id) && !isMagicInitiate(f.id) ? { ...f, increase: undefined } : null;
  return hasPicks(ask) ? ask : null;
};
const owns = (c: Character, name: string) => c.features.some((f) => f.name === name || f.name.startsWith(`${name} (`));

/** Magic Initiate can be taken again with another spell list. */
export const featLists = (c: Character): string[] => LISTS.filter((l) => !c.features.some((f) => f.name === miName(l)) && !(l === 'Wizard' && c.features.some((f) => f.name === 'Magic Initiate')));
export const featSkills = (c: Character, taken: Taken = NONE): string[] => SKILLS.map((s) => s.id).filter((s) => !c.skills[s] && !taken.skills.includes(s));
export function featSpells(c: Character, p: FeatPick, level: 0 | 1, taken: Taken = NONE): string[] {
  if (!p.list) return [];
  const list = p.list.toLowerCase();
  return SRD[c.edition].spells.filter((s) => s.level === level && s.classes.includes(list) && !taken.spells.includes(s.id) && !c.spells.some((x) => x.srdId === s.id))
    .sort((a, b) => a.name.localeCompare(b.name)).map((s) => s.id);
}

/** Origin feats that can still be picked. Each Lessons gives a different feat; Skilled and Magic Initiate may repeat one from elsewhere. */
export function originFeatOptions(c: Character, taken: Taken = NONE): string[] {
  return feats(c).filter((f) => {
    if (c.features.some((x) => x.source === LESSONS && (x.name === f.name || x.name.startsWith(`${f.name} (`)))) return false;
    if (isMagicInitiate(f.id)) return featLists(c).length > 0;
    if (isSkilled(f.id)) return featSkills(c, taken).length > 0;
    return !owns(c, f.name);
  }).map((f) => f.id);
}

/** Drop picks that no longer fit. */
export function cleanFeatPick(c: Character, p: FeatPick, taken: Taken = NONE): FeatPick {
  if (!p.featId || !originFeatOptions(c, taken).includes(p.featId)) return newFeatPick();
  if (isSkilled(p.featId)) return { ...newFeatPick(p.featId), skills: p.skills.filter((s) => featSkills(c, taken).includes(s)).slice(0, 3) };
  if (!isMagicInitiate(p.featId)) { const ask = lessonAsk(c, p); return { ...newFeatPick(p.featId), ...(ask ? { answers: cleanAnswers(c, ask, p.answers, taken) } : {}) }; }
  const q = { ...p, list: p.list && featLists(c).includes(p.list) ? p.list : null, skills: [] };
  return { ...q, cantrips: q.cantrips.filter((s) => featSpells(c, q, 0, taken).includes(s)).slice(0, 2), spell: q.spell.filter((s) => featSpells(c, q, 1, taken).includes(s)).slice(0, 1) };
}

export function featPickIssues(c: Character, p: FeatPick | null | undefined, taken: Taken = NONE): string[] {
  const f = pickedFeat(c, p);
  if (!p || !f) return originFeatOptions(c, taken).length ? [`${LESSONS}: pick an Origin feat.`] : [];
  if (isSkilled(f.id)) {
    const need = Math.min(3, featSkills(c, taken).length);
    return p.skills.length < need ? [`Skilled: pick ${need} skill${need > 1 ? 's' : ''}.`] : [];
  }
  if (!isMagicInitiate(f.id)) { const ask = lessonAsk(c, p); return ask ? askIssues(c, ask, p.answers, taken) : []; }
  if (!p.list) return ['Magic Initiate: pick a spell list.'];
  const out: string[] = [];
  if (!p.ability) out.push('Magic Initiate: pick the spellcasting ability.');
  const cantrips = Math.min(2, featSpells(c, p, 0, taken).length);
  if (p.cantrips.length < cantrips) out.push(`Magic Initiate: pick ${cantrips} cantrips.`);
  if (p.spell.length < Math.min(1, featSpells(c, p, 1, taken).length)) out.push('Magic Initiate: pick a level 1 spell.');
  return out;
}

/** Alert adds the proficiency bonus to initiative, so it grows with the character. */
export function syncAlert(c: Character): Character {
  if (!c.locked || c.edition !== '2024' || !c.features.some((f) => f.name === 'Alert')) return c;
  const pb = proficiencyBonus(totalLevel(c));
  return c.initiativeBonus === pb ? c : { ...c, initiativeBonus: pb };
}

/** Put the picked feat on the sheet and name it on its invocation. Hit points from a book's feat are left to the caller. */
export function addOriginFeat(c: Character, invocationId: string, p: FeatPick): Character {
  const feat = pickedFeat(c, p);
  if (!feat) return c;
  const n: Character = structuredClone(c);
  const sources = (n.profSources ??= {});
  const grant = (key: string, source: string) => { (sources[key] ??= []).includes(source) || sources[key].push(source); };
  const tag = `${feat.name} (${LESSONS})`;
  applyFx(n, feat.fx, tag, grant);
  const mi = isMagicInitiate(feat.id) && p.list;
  if (isSkilled(feat.id)) for (const s of p.skills) { grant(`skill:${s}`, tag); if (!n.skills[s]) n.skills[s] = 1; }
  if (mi) for (const id of [...p.cantrips, ...p.spell]) {
    const s = SRD[n.edition].spells.find((x) => x.id === id);
    if (s && !n.spells.some((x) => x.srdId === id)) n.spells.push({ ...srdSpell(s), id: newId(), prepared: true, source: miName(p.list!), ...(p.ability ? { ability: p.ability } : {}) });
  }
  const extra = mi ? `\n\nSpell list: ${p.list}. Spellcasting ability: ${ABILITIES.find((a) => a.id === p.ability)?.name ?? '—'}.` : '';
  const feature: Feature = { id: newId(), name: mi ? miName(p.list!) : feat.name, source: LESSONS, description: feat.desc + extra, usesMax: 0, usesUsed: 0, recharge: 'long', ...featureFields(feat.fx) };
  n.features = [...n.features.map((f) => (f.id === invocationId ? { ...f, name: `${PREFIX}${LESSONS} (${feat.name})` } : f)), feature];
  const ask = lessonAsk(c, p);
  if (ask && p.answers) applyAnswers(n, ask, p.answers, feature, grant, tag);
  return syncAlert(n);
}

/** The feat a Lessons invocation gave, if it was asked for. */
const featOf = (c: Character, invocation: Feature): Feature | undefined => {
  const name = invocation.name.slice(`${PREFIX}${LESSONS} (`.length, -1);
  return name ? c.features.find((f) => f.source === LESSONS && (f.name === name || f.name.startsWith(`${name} (`))) : undefined;
};

/** Take a Lessons feat off again: its feature, spells, proficiencies and hit points. */
export function removeOriginFeat(c: Character, invocation: Feature): Character {
  const feat = featOf(c, invocation);
  if (!feat) return c;
  const n: Character = structuredClone(c);
  const options = n.features.filter((f) => f.from === feat.id);
  n.features = n.features.filter((f) => f.id !== feat.id && f.from !== feat.id);
  const gone = feat.name.startsWith('Magic Initiate (') ? feat.name : LESSONS;
  n.spells = n.spells.filter((s) => s.source !== gone && s.source !== feat.name);
  const tag = `${feat.name} (${LESSONS})`;
  const sources = n.profSources ?? {};
  for (const [key, from] of Object.entries(sources)) {
    if (!from.includes(tag)) continue;
    const rest = from.filter((s) => s !== tag);
    if (rest.length) { sources[key] = rest; continue; }
    delete sources[key];
    if (key.startsWith('expertise:') && n.skills[key.slice(10)]) n.skills[key.slice(10)] = 1;
    if (key.startsWith('skill:')) { delete n.skills[key.slice(6)]; delete sources[`expertise:${key.slice(6)}`]; }
  }
  if (feat.name === 'Alert') n.initiativeBonus = 0;
  const hp = [feat, ...options].reduce((x, f) => x + (f.hpPerLevel ?? 0), 0) * totalLevel(n);
  if (hp) { const max = Math.max(1, n.hp.max - hp); n.hp = { ...n.hp, max, current: Math.min(n.hp.current, max) }; }
  return n;
}

/** Lessons picked before Level up asked for its feat. */
export const missedLessons = (c: Character): Feature | null =>
  (c.locked && c.edition === '2024' && originFeatOptions(c).length ? c.features.find((f) => f.name.startsWith(PREFIX + LESSONS) && !/\([^\d)][^)]*\)$/.test(f.name)) ?? null : null);
