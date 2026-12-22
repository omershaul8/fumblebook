// Spells a species or lineage gives, now and at later character levels (2024 lineages at 3 and 5, the 2014
// tiefling's Infernal Legacy), with the free castings that come with them. Pure logic, no React.
import { newId } from './character';
import { proficiencyBonus, totalLevel } from './rules';
import { SRD, type SpeciesBits, type SrdSpecies, type SrdSubrace } from './srd';
import { srdSpell } from './spells';
import type { Ability, Character } from './types';

/** The rules species and lineage of a sheet. The lineage of a 2024 character only shows as the source of its traits. */
export function speciesOfSheet(c: Character): { species: SrdSpecies; sub: SrdSubrace | null } | null {
  if (c.speciesId) {
    const species = SRD[c.edition].species.find((s) => s.id === c.speciesId);
    return species ? { species, sub: species.subraces.find((s) => s.id === c.subraceId) ?? null } : null;
  }
  for (const species of SRD[c.edition].species) {
    const sub = species.subraces.find((s) => s.name === c.species) ?? null;
    if (sub) return { species, sub };
    if (species.name === c.species) return { species, sub: species.subraces.find((s) => c.features.some((f) => f.source === s.name)) ?? null };
  }
  return null;
}

export interface SpeciesSpell { id: string; level: number; from: string; free: 'once' | 'prof' | null; castLevel?: number }

export function speciesSpellList(species: SrdSpecies, sub: SrdSubrace | null): SpeciesSpell[] {
  return ([[species, species.name], [sub, sub?.name ?? '']] as [SpeciesBits | null, string][]).flatMap(([bits, from]) => (bits ? [
    ...bits.spells.map((id): SpeciesSpell => ({ id, level: 1, from, free: bits.profCasts?.includes(id) ? 'prof' : null })),
    ...(bits.laterSpells ?? []).map((s): SpeciesSpell => ({ ...s, from, free: 'once' })),
  ] : []));
}

/** The abilities these spells can be cast with: a choice when there are several. */
export const speciesAbilities = (species: SrdSpecies, sub: SrdSubrace | null): Ability[] =>
  (speciesSpellList(species, sub).length ? sub?.spellAbility ?? species.spellAbility ?? [] : []);

/** Every species spell the character's level gives. */
export function speciesSpellsAt(c: Character, level: number): SpeciesSpell[] {
  const at = c.locked ? speciesOfSheet(c) : null;
  return at ? speciesSpellList(at.species, at.sub).filter((s) => s.level <= level) : [];
}

/** Species spells that arrive when the character reaches this level. */
export const speciesSpellsGained = (c: Character, level: number): SpeciesSpell[] => speciesSpellsAt(c, level).filter((s) => s.level === level && level > 1);

function castingAbility(c: Character, species: SrdSpecies, sub: SrdSubrace | null): Ability | undefined {
  const options = speciesAbilities(species, sub);
  if (options.length < 2) return options[0];
  const chosen = c.spells.find((s) => (s.source === species.name || s.source === sub?.name) && s.ability)?.ability;
  if (chosen) return chosen;
  // Older sheets were never asked: their own spellcasting ability if it fits, else the best score.
  const own = c.spellcasting.ability;
  return own && options.includes(own) ? own : [...options].sort((a, b) => c.abilities[b] - c.abilities[a])[0];
}

const spellName = (c: Character, id: string) => SRD[c.edition].spells.find((s) => s.id === id)?.name ?? id;

/** Traits like "Darkness: You know the spell Darkness." that older sheets got at level 1. */
const isOldTrait = (name: string, description: string) => new RegExp(`^You (know|learn) the spell ${name.replace(/[^\w\s]/g, '.')}\\.$`, 'i').test(description.trim());

/** Add the species spells the character's level gives, with their free castings. Returns the same sheet when nothing changes. */
export function addSpeciesSpells(c: Character): Character {
  const at = c.locked ? speciesOfSheet(c) : null;
  if (!at) return c;
  const all = speciesSpellList(at.species, at.sub);
  if (!all.length) return c;
  const later = new Set(all.filter((s) => s.level > 1).map((s) => spellName(c, s.id)));
  const total = totalLevel(c);
  const ability = castingAbility(c, at.species, at.sub);
  const spells = [...c.spells];
  const features = c.features.filter((f) => !(later.has(f.name) && !f.spellId && isOldTrait(f.name, f.description)));
  let changed = features.length !== c.features.length;
  for (const x of all) {
    if (x.level > total) continue;
    const rule = SRD[c.edition].spells.find((s) => s.id === x.id);
    if (!rule) continue;
    if (!spells.some((s) => s.srdId === x.id)) {
      spells.push({ ...srdSpell(rule), id: newId(), prepared: true, source: at.species.name, ...(ability ? { ability } : {}) });
      changed = true;
    }
    if (!x.free) continue;
    const max = x.free === 'prof' ? proficiencyBonus(total) : 1;
    const i = features.findIndex((f) => f.spellId === x.id && f.source === x.from);
    if (i < 0) {
      features.push({
        id: newId(), name: `Free casting: ${rule.name}`, source: x.from, spellId: x.id, ...(x.castLevel ? { spellLevel: x.castLevel } : {}),
        description: `Cast ${rule.name}${x.castLevel ? ` as a level ${x.castLevel} spell` : ''} without a spell slot. Uses come back on a long rest.`,
        usesMax: max, usesUsed: 0, recharge: 'long',
      });
      changed = true;
    } else if (features[i].usesMax !== max) { features[i] = { ...features[i], usesMax: max }; changed = true; }
  }
  // Nobody else gave the sheet a spellcasting ability: the species spells' one drives save DC and attack.
  const setAbility = !c.spellcasting.ability && !!ability;
  return changed || setAbility ? { ...c, features, spells, ...(setAbility ? { spellcasting: { ...c.spellcasting, ability: ability! } } : {}) } : c;
}
