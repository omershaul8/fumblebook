// What features from Library books do on the sheet, besides showing their text. Most of it is copied onto the
// feature itself, so a character keeps working when the book is switched off. Pure logic, no React.
import { newId } from './character';
import { modifier, proficiencyBonus, totalLevel } from './rules';
import { SRD, type FeatureFx } from './srd';
import { srdSpell } from './spells';
import type { Ability, Character, Feature, UsesRule } from './types';

/** The part of the effects that lives on the feature. */
export const featureFields = (fx?: FeatureFx): Partial<Feature> => (fx ? {
  ...(fx.uses ? { uses: fx.uses } : {}), ...(fx.modifiers?.length ? { modifiers: fx.modifiers } : {}), ...(fx.when ? { when: fx.when } : {}),
  ...(fx.hpPerLevel ? { hpPerLevel: fx.hpPerLevel } : {}), ...(fx.spells?.length ? { spells: fx.spells } : {}),
} : {});

export type Grant = (key: string, source: string) => void;
/** Proficiencies and unarmored AC a feature gives; changes `n`. */
export function applyFx(n: Character, fx: FeatureFx | undefined, source: string, grant: Grant): void {
  if (!fx) return;
  const g = fx.grants ?? {};
  for (const s of g.skills ?? []) { grant(`skill:${s}`, source); if (!n.skills[s]) n.skills[s] = 1; }
  for (const kind of ['armor', 'weapons', 'tools', 'languages'] as const) for (const x of g[kind] ?? []) grant(`${kind.replace(/s$/, '')}:${x}`, source);
  if (fx.unarmored && !n.unarmored) n.unarmored = structuredClone(fx.unarmored);
}

/** Bonuses to numbers that only count sometimes ("while raging") and can be switched on. Resistances always show with their condition. */
export const sometimes = (c: Character): Feature[] => c.features.filter((f) => f.when && f.modifiers?.some((m) => !/^(resist|immune|vuln):/.test(m.target)));

/** Hit points per level from features already on the sheet. */
export const featureHp = (c: Character): number => c.features.reduce((n, f) => n + (f.hpPerLevel ?? 0), 0);

/** The number a uses rule comes to for this character. */
export function usesNow(c: Character, f: Pick<Feature, 'source'>, rule: UsesRule): number | 'unlimited' {
  const total = totalLevel(c);
  const { max } = rule;
  if (typeof max === 'number' || max === 'unlimited') return max;
  if (max === 'proficiency') return proficiencyBonus(total);
  if (typeof max === 'string') return Math.max(1, modifier(c.abilities[max as Ability]));
  const level = c.classes.find((k) => k.name === f.source || k.subclass === f.source)?.level ?? total;
  let out: number | 'unlimited' = 0;
  for (const [from, n] of Object.entries(max).sort((a, b) => Number(a[0]) - Number(b[0]))) if (level >= Number(from)) out = n;
  return out;
}

/** Add the spells that features teach at this character level. Returns the same sheet when nothing changes. */
export function addFeatureSpells(c: Character): Character {
  const spells = [...c.spells];
  const total = totalLevel(c);
  for (const f of c.features) for (const x of f.spells ?? []) {
    if (x.level > total || spells.some((s) => s.srdId === x.id)) continue;
    const rule = SRD[c.edition].spells.find((s) => s.id === x.id);
    if (rule) spells.push({ ...srdSpell(rule), id: newId(), prepared: true, source: f.spellAbility ? f.name : f.source, ...(f.spellAbility ? { ability: f.spellAbility } : {}) });
  }
  return spells.length === c.spells.length ? c : { ...c, spells };
}
