// Requirements written as text ("Proficiency with medium armor", "7th-level Ranger", "Elf or Half-Elf"): what the
// character meets, what is missing, and what only the player can say ("Eberron Campaign"). Pure logic, no React.
import { ABILITIES, proficiencyBonus, SKILLS, totalLevel } from './rules';
import { SRD, type Srd } from './srd';
import type { Ability, Character } from './types';

/** `no`: requirements the character doesn't meet. `ask`: those the app can't tell, for the player to confirm. */
export interface Verdict { no: string[]; ask: string[] }
type Answer = 'yes' | 'no' | 'ask';

const norm = (s: string): string => s.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const said = (yes: boolean): Answer => (yes ? 'yes' : 'no');

// ---------- names the rules and the books know ----------

interface Names { species: Set<string>; classes: Map<string, string>; subclasses: Set<string>; backgrounds: Set<string>; features: Set<string>; spells: Set<string>; tools: Set<string>; /** Weapon name → simple or martial. */ weapons: Map<string, string> }
const cache = new WeakMap<Srd, Names>();
/** A feature's names: "Pact Boon: Pact of the Blade (2 uses)" is also "Pact of the Blade". */
function aliases(name: string): string[] {
  const bare = name.replace(/\s*\([^)]*\)$/, '');
  return [...new Set([name, bare, ...[name, bare].filter((x) => x.includes(': ')).map((x) => x.slice(x.indexOf(': ') + 2))].map(norm))].filter(Boolean);
}
function namesOf(srd: Srd): Names {
  const had = cache.get(srd);
  if (had) return had;
  const n: Names = { species: new Set(), classes: new Map(), subclasses: new Set(), backgrounds: new Set(srd.backgrounds.map((b) => norm(b.name))), features: new Set(),
    spells: new Set(srd.spells.map((x) => norm(x.name))), tools: new Set(srd.gear.filter((g) => /tool|instrument|kit|gaming/i.test(g.category)).map((g) => norm(g.name))),
    weapons: new Map(srd.weapons.flatMap((w) => [norm(w.name), `${norm(w.name)}s`].map((x): [string, string] => [x, w.category.toLowerCase()]))) };
  const know = (name: string) => aliases(name).forEach((x) => n.features.add(x));
  for (const s of srd.species) { n.species.add(norm(s.name)); for (const l of s.subraces) n.species.add(norm(l.name)); for (const t of [...s.traits, ...s.subraces.flatMap((l) => l.traits)]) know(t.name); }
  for (const c of srd.classes) {
    n.classes.set(norm(c.name), c.name);
    const choices = [...c.choices, ...c.levels.flatMap((l) => l.choices), ...c.subclasses.flatMap((s) => s.choices)];
    for (const f of [...c.features, ...c.levels.flatMap((l) => l.features), ...c.subclasses.flatMap((s) => s.features), ...choices.flatMap((ch) => (ch.kind === 'option' ? ch.options ?? [] : []))]) know(f.name);
    for (const s of c.subclasses) n.subclasses.add(norm(s.name));
  }
  for (const f of [...srd.feats, ...srd.levelFeats]) know(f.name);
  cache.set(srd, n);
  return n;
}

// ---------- reading the text ----------

/** Split at a separator, but not inside brackets. */
function split(text: string, at: RegExp): string[] {
  const out: string[] = [];
  let depth = 0, from = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '(') depth++;
    else if (text[i] === ')') depth = Math.max(0, depth - 1);
    else if (!depth) { const m = at.exec(text.slice(i)); if (m) { out.push(text.slice(from, i)); i += m[0].length - 1; from = i + 1; } }
  }
  return [...out, text.slice(from)].map((s) => s.trim()).filter(Boolean);
}

const ABILITY = ABILITIES.map((a) => `${a.id}|${a.name.toLowerCase()}`).join('|');
const abilityOf = (word: string): Ability => word.slice(0, 3).toLowerCase() as Ability;
const nameSet = (names: string[]) => new Set(names.flatMap(aliases));
/** Is the phrase in the text as whole words? An Elf isn't in "Half-Elf". */
const within = (text: string, phrase: string) => new RegExp(`(^| )(?<!half )${phrase}( |$)`).test(text);

/** Everything about the character that a requirement can name. */
export function facts(c: Character) {
  const srd = SRD[c.edition];
  const entries = c.classes.map((k) => {
    const cls = srd.classes.find((x) => x.id === k.classId) ?? srd.classes.find((x) => norm(x.name) === norm(k.name));
    const sub = cls?.subclasses.find((s) => s.id === k.subclassId || (k.subclass && norm(s.name) === norm(k.subclass)));
    const row = cls?.levels[k.level - 1], own = sub?.casting?.rows[k.level - 1];
    return { name: norm(k.name), subclass: norm(k.subclass ?? ''), level: k.level, casts: [row, own].some((r) => !!r && (r.cantrips > 0 || r.slots.some((x) => x > 0))) };
  });
  const sp = srd.species.find((s) => s.id === c.speciesId);
  const profs = Object.keys(c.profSources ?? {});
  return {
    names: namesOf(srd), entries, species: norm([c.species, sp?.name, sp?.subraces.find((l) => l.id === c.subraceId)?.name].filter(Boolean).join(' / ')), sizes: sp?.size ?? '',
    background: norm(c.background), features: nameSet(c.features.map((f) => f.name)), caster: entries.some((e) => e.casts),
    prof: (kind: string) => profs.filter((k) => k.startsWith(`${kind}:`)).map((k) => norm(k.slice(kind.length + 1))),
  };
}
type Facts = ReturnType<typeof facts>;

/** Can a skill, armor, weapon or tool be told from this? null when the words name none. */
function training(c: Character, f: Facts, what: string): Answer | null {
  const t = norm(what).replace(/^(the|a|an|one|any) /, '').replace(/ (skill|skills|weapon proficiency|proficiency|training)$/, '');
  const skill = SKILLS.find((s) => norm(s.name) === t);
  if (skill) return said(!!c.skills[skill.id]);
  const armor = /^(light|medium|heavy) armou?r$/.exec(t)?.[1] ?? (/^shields?$/.test(t) ? 'shield' : null);
  if (armor) return said(f.prof('armor').some((x) => x.startsWith(armor) || x.startsWith('all armor')));
  const kind = /^(simple|martial)( weapons?)?$/.exec(t)?.[1];
  if (kind) return f.prof('weapon').some((x) => x.startsWith(kind)) ? 'yes' : f.prof('weapon').length || c.locked ? 'no' : 'ask';
  if ([...f.prof('tool'), ...f.prof('weapon')].some((x) => x === t || x === `${t}s` || `${x}s` === t)) return 'yes';
  const weapon = f.names.weapons.get(t);
  if (weapon) return said(f.prof('weapon').some((x) => x.startsWith(weapon)));
  return f.names.tools.has(t) ? 'no' : null;
}

/** A name on its own: a species, class, background or feature. null when nobody knows it. */
function named(f: Facts, text: string): Answer | null {
  const t = norm(text);
  if (!t) return null;
  if (within(f.species, t) || f.features.has(t) || f.background === t || f.entries.some((e) => e.name === t || e.subclass === t)) return 'yes';
  const n = f.names;
  return n.species.has(t) || n.classes.has(t) || n.subclasses.has(t) || n.backgrounds.has(t) || n.features.has(t) ? 'no' : null;
}

/** One requirement without "or". */
function single(c: Character, f: Facts, raw: string): Answer {
  const text = raw.replace(/^((you|must|be|have|an?|the|at least) )+/i, '').replace(/\s*\+$/, '').trim();
  let m: RegExpExecArray | null;
  if ((m = new RegExp(`^(${ABILITY})\\.?(?: score)?(?: of)? (\\d+)$`, 'i').exec(text))) return said(c.abilities[abilityOf(m[1])] >= Number(m[2]));
  if ((m = /^(?:character )?level (\d+)$/i.exec(text) ?? /^(\d+)(?:st|nd|rd|th)?[- ]level(?: character)?$/i.exec(text))) return said(totalLevel(c) >= Number(m[1]));
  if ((m = /^proficiency bonus (?:is |of )?(higher than )?\+?(\d+)$/i.exec(text))) return said(proficiencyBonus(totalLevel(c)) >= Number(m[2]) + (m[1] ? 1 : 0));
  // "7th-level Ranger", "Warlock level 5", "6th level Bard (College of Lore)".
  const lv = /^(\d+)(?:st|nd|rd|th)?[- ]level (.+)$/i.exec(text) ?? /^level (\d+) (.+)$/i.exec(text);
  const after = lv ? null : /^(.+?),? level (\d+)$/i.exec(text);
  const by = lv ? { level: Number(lv[1]), who: lv[2] } : after ? { level: Number(after[2]), who: after[1] } : null;
  if (by) {
    const sub = /\(([^()]*(?:\([^()]*\))?[^()]*)\)\s*$/.exec(by.who);
    const who = norm(sub ? by.who.slice(0, sub.index) : by.who).replace(/ class$/, '');
    const e = f.entries.find((x) => x.name === who || x.subclass === who);
    if (!e) return f.names.classes.has(who) || f.names.subclasses.has(who) ? 'no' : 'ask';
    if (e.level < by.level) return 'no';
    return !sub ? 'yes' : e.subclass === norm(sub[1]) ? 'yes' : e.subclass ? 'no' : 'ask';
  }
  if (/^(the )?ability to cast (at least one |a |any )?spells?$/i.test(text)) return said(f.caster || c.spells.length > 0);
  if (/^(the )?(spellcasting|pact magic)( class)?( feature)?$/i.test(text)) return said(f.caster);
  if ((m = /^(?:proficiency|proficient|training|trained) (?:with|in) (.+)$/i.exec(text))) return training(c, f, m[1]) ?? 'ask';
  if ((m = /^(.+?) (?:proficiency|training|skill)$/i.exec(text))) { const t = training(c, f, m[1]); if (t) return t; }
  if ((m = /^(tiny|small|medium|large)(?: race| species| size| creature)?$/i.exec(text))) return !f.sizes ? 'ask' : !f.sizes.toLowerCase().includes(m[1].toLowerCase()) ? 'no' : /[, ]/.test(f.sizes.trim()) ? 'ask' : 'yes';
  if ((m = /^(.+) spell$/i.exec(text)) || (m = /^(.+) cantrip$/i.exec(text))) {
    const s = norm(m[1]);
    return c.spells.some((x) => norm(x.name) === s) ? 'yes' : f.names.spells.has(s) ? 'no' : 'ask';
  }
  const bare = text.replace(/\s+(?:race|species|class|background|feat|features?|skill|traits?|patron|subclass|invocation|discipline|fighting style)$/i, '');
  const hit = named(f, bare) ?? named(f, text) ?? named(f, raw.replace(/ \w+$/, '')) ?? training(c, f, bare);
  if (hit) return hit;
  // "Elf (Drow)", "Strike of the Giants (Fire Strike)": the part outside the brackets has to fit as well.
  const part = /^(.+?)\s*\(([^)]+)\)$/.exec(bare);
  if (part) {
    const outer = named(f, part[1]);
    if (outer === 'no') return 'no';
    if (outer === 'yes') return named(f, part[2]) === 'yes' || within(f.species, norm(part[2])) ? 'yes' : 'ask';
  }
  return 'ask';
}

/** The parts of a text that must all be met, each with the ways to meet it. */
function clauses(f: Facts, text: string): { text: string; any: string[] }[] {
  const names = f.names;
  let t = text.replace(/[’]/g, "'").replace(/\bor (higher|more|greater|above)\b/gi, '').replace(/(\d) +(?=[,;]|$)/g, '$1');
  // A bracket that was never opened, with whatever slipped in after it.
  let depth = 0;
  for (let i = 0; i < t.length; i++) { if (t[i] === '(') depth++; else if (t[i] === ')' && --depth < 0) { t = t.slice(0, i); break; } }
  const kindOf = (s: string) => {
    const x = norm(s.replace(/\s*\(.*$/, '')).replace(/ (race|class)$/, '');
    return names.species.has(x) || within(f.species, x) || /^(small|medium)$/.test(x) ? 'species' : names.classes.has(x) ? 'class' : '';
  };
  return split(t, /^;/).flatMap((group) => {
    const parts = split(group, /^,/).map((p) => p.replace(/[.\s]+$/, '')).filter(Boolean);
    const last = parts[parts.length - 1] ?? '';
    const ways = parts.map((p) => split(p.replace(/^or\s+/i, ''), /^\s+or\s+/i));
    if (parts.length > 1 && /^or\s/i.test(last)) return [{ text: parts.join(', '), any: ways.flat() }];
    const out: { text: string; any: string[]; kind: string }[] = [];
    parts.forEach((p, i) => {
      const kind = ways[i].every((w) => kindOf(w) === 'species') ? 'species' : ways[i].every((w) => kindOf(w) === 'class') ? 'class' : '';
      const prev = out[out.length - 1];
      // "Dwarf, Gnome, Halfling" lists alternatives.
      if (kind && prev?.kind === kind) { prev.any.push(...ways[i]); prev.text += `, ${p}`; } else out.push({ text: p, any: [...ways[i]], kind });
    });
    return out;
  }).map((x) => {
    // "Dexterity or Charisma 13": the number counts for both.
    const n = /(\d+)$/.exec(x.any[x.any.length - 1] ?? '')?.[1];
    return { text: x.text, any: n ? x.any.map((w) => (new RegExp(`^(${ABILITY})$`, 'i').test(w) ? `${w} ${n}` : w)) : x.any };
  });
}

/** Check requirements against a character; every text has to be met. For a long list, work out the `facts` once and pass them. */
export function checkNeeds(c: Character, needs: string[] | undefined, known?: Facts): Verdict {
  const out: Verdict = { no: [], ask: [] };
  if (!needs?.length) return out;
  const f = known ?? facts(c);
  for (const need of needs) for (const { text, any } of clauses(f, need)) {
    const got = any.map((w) => single(c, f, w));
    if (got.includes('yes')) continue;
    const list = got.includes('ask') ? out.ask : out.no;
    if (!list.includes(text)) list.push(text);
  }
  return out;
}
/** False only when something is known to be missing. */
export const meetsNeeds = (c: Character, needs: string[] | undefined): boolean => !checkNeeds(c, needs).no.length;
