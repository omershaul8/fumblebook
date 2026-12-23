import { activeItems } from './rules';
import type { Character } from './types';
import { DAMAGE_TYPES } from './types';

/** Resistance, immunity or vulnerability. */
export type DefenseKind = 'resist' | 'immune' | 'vuln';

export interface DefenseEntry {
  kind: DefenseKind;
  /** "Fire", "Poisoned", "All damage". */
  name: string;
  /** Where it comes from: "Dwarven Resilience (Dwarf)", "Ring of Fire Resistance", "Added by hand". */
  source: string;
  /** Only counts sometimes, e.g. "only while raging". */
  when?: string;
  /** Typed in by hand (stored in the old text fields), so it can be removed. */
  hand?: boolean;
}

export const DEFENSE_KINDS: { id: DefenseKind; title: string; field: 'resistances' | 'immunities' | 'vulnerabilities'; one: string }[] = [
  { id: 'resist', title: 'Resistant to', field: 'resistances', one: 'resistance' },
  { id: 'immune', title: 'Immune to', field: 'immunities', one: 'immunity' },
  { id: 'vuln', title: 'Vulnerable to', field: 'vulnerabilities', one: 'vulnerability' },
];

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const norm = (s: string) => s.trim().toLowerCase();

/** Item bonus targets for defenses: resist:fire, immune:poison, immune:Poisoned, vuln:cold. */
export const DEFENSE_CONDITIONS = ['Blinded', 'Charmed', 'Deafened', 'Exhaustion', 'Frightened', 'Grappled', 'Paralyzed', 'Petrified', 'Poisoned', 'Prone', 'Restrained', 'Stunned', 'Disease'];
export function defenseTargets(): { id: string; label: string }[] {
  return [
    ...DAMAGE_TYPES.map((t) => ({ id: `resist:${t}`, label: `Resistance: ${cap(t)}` })),
    ...DAMAGE_TYPES.map((t) => ({ id: `immune:${t}`, label: `Immunity: ${cap(t)} damage` })),
    ...DEFENSE_CONDITIONS.map((t) => ({ id: `immune:${t}`, label: `Immunity: ${t}` })),
    ...DAMAGE_TYPES.map((t) => ({ id: `vuln:${t}`, label: `Vulnerability: ${cap(t)}` })),
  ];
}
export const isDefenseTarget = (target: string) => /^(resist|immune|vuln):/.test(target);

/** Split a hand-written list ("fire, poison") into names. */
export const splitList = (s: string): string[] => s.split(/[,;]+/).map((x) => x.trim()).filter((x) => x && !/^(none|—|-)$/i.test(x));

/** Every resistance, immunity and vulnerability the character has, with where it comes from. */
export function defenseList(c: Character): DefenseEntry[] {
  const out: DefenseEntry[] = [];
  const add = (kind: DefenseKind, name: string, source: string, when?: string) => out.push({ kind, name: cap(name), source, when });
  const is2024 = c.edition === '2024';
  const feats = c.features ?? [];
  const from = (f: { name: string; source: string }) => (f.source ? `${f.name} (${f.source})` : f.name);

  for (const f of feats) {
    const n = f.name.trim();
    const typed = /^(?:Damage Resistance|Elemental Affinity): (\w+)/.exec(n);
    if (typed) add('resist', typed[1], from(f));
    else if (n === 'Damage Resistance') {
      // 2014 dragonborn: the type comes from the chosen ancestry ("Fire damage ...").
      const anc = feats.find((x) => x !== f && x.source === f.source && /^(\w+) damage\b/i.test(x.description ?? ''));
      const t = anc && /^(\w+) damage\b/i.exec(anc.description)![1];
      if (t && DAMAGE_TYPES.includes(t.toLowerCase() as never)) add('resist', t, from(f));
    } else if (n === 'Dwarven Resilience') add('resist', 'poison', from(f));
    else if (n === 'Hellish Resistance') add('resist', 'fire', from(f));
    else if (n === 'Rage') for (const t of ['bludgeoning', 'piercing', 'slashing']) add('resist', t, from(f), 'only while raging');
    else if (n === 'Mindless Rage') {
      add('immune', 'Charmed', from(f), 'only while raging');
      add('immune', 'Frightened', from(f), 'only while raging');
    } else if (n === 'Purity of Body') { add('immune', 'poison', from(f)); add('immune', 'Poisoned', from(f)); add('immune', 'Disease', from(f)); }
    else if (n === 'Divine Health') add('immune', 'Disease', from(f));
    else if (n === "Nature's Ward") {
      if (is2024) add('immune', 'Poisoned', from(f));
      else { add('immune', 'poison', from(f)); add('immune', 'Disease', from(f)); }
    }
  }

  for (const f of feats) for (const m of f.modifiers ?? []) {
    const hit = /^(resist|immune|vuln):(.+)$/.exec(m.target);
    if (hit) add(hit[1] as DefenseKind, hit[2], from(f), f.when ?? m.when);
  }

  for (const it of activeItems(c)) for (const m of it.modifiers ?? []) {
    const hit = /^(resist|immune|vuln):(.+)$/.exec(m.target);
    if (hit) add(hit[1] as DefenseKind, hit[2], it.requiresAttunement ? `${it.name} (attuned)` : it.name, m.when);
  }

  if ((c.conditions ?? []).some((x) => norm(x) === 'petrified')) {
    add('resist', 'All damage', 'Petrified (condition)');
    add('immune', 'Poisoned', 'Petrified (condition)');
    if (!is2024) { add('immune', 'poison', 'Petrified (condition)'); add('immune', 'Disease', 'Petrified (condition)'); }
  }

  // Typed in by hand (on created characters this also holds what the creator wrote, so skip repeats).
  for (const k of DEFENSE_KINDS) for (const name of splitList(c.defenses?.[k.field] ?? '')) {
    if (out.some((e) => e.kind === k.id && norm(e.name) === norm(name))) continue;
    out.push({ kind: k.id, name: cap(name), source: 'Added by hand', hand: true });
  }

  // One entry per kind + name + source + when.
  const seen = new Set<string>();
  return out.filter((e) => { const key = `${e.kind}|${norm(e.name)}|${e.source}|${e.when ?? ''}`; if (seen.has(key)) return false; seen.add(key); return true; });
}

/** Footnotes: each distinct source (+ when) once, numbered in the order they first appear. */
export function defenseNotes(list: DefenseEntry[]): { text: string; key: string }[] {
  const notes: { text: string; key: string }[] = [];
  for (const e of list) {
    const key = `${e.source}|${e.when ?? ''}`;
    if (!notes.some((n) => n.key === key)) notes.push({ key, text: e.when ? `${e.source}, ${e.when}` : e.source });
  }
  return notes;
}

/** Remove a hand-written entry from its text field. */
export function removeHandDefense(c: Character, kind: DefenseKind, name: string): void {
  const k = DEFENSE_KINDS.find((x) => x.id === kind)!;
  c.defenses[k.field] = splitList(c.defenses[k.field]).filter((x) => norm(x) !== norm(name)).join(', ');
}

/** Add a hand-written entry to its text field. */
export function addHandDefense(c: Character, kind: DefenseKind, name: string): void {
  const k = DEFENSE_KINDS.find((x) => x.id === kind)!;
  const list = splitList(c.defenses[k.field]);
  if (name.trim() && !list.some((x) => norm(x) === norm(name))) list.push(name.trim());
  c.defenses[k.field] = list.join(', ');
}
