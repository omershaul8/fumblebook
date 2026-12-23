// Turns Library books (as written in the file) into the shapes the app uses, and joins them with the free rules.
// Ids from books become "SOURCE:id", so they never clash with the free rules. Pure logic, no React.
import { editionsOf, HIT_COUNTS, type Book, type Kind, type Raw } from './bookFile';
import type { Monster } from './followers';
import type { Invocation } from './invocations';
import { parseCost } from './items';
import type { MetaOption } from './metamagic';
import { ABILITIES, SKILLS } from './rules';
import { BASE_SRD, localId, skilledPicks, type AskedPicks, type ClassChoice, type EquipGroup, type FeatRaise, type FeatureFx, type Named, type OptionNamed, type SpeciesBits, type SpellPick, type Srd, type SrdClass, type SrdClassLevel, type SrdSubclass, type SrdSubrace } from './srd';
import type { Ability, BlockAction, Edition, Item, ItemModifier, OnHit, Recharge, UsesRule } from './types';

export interface Compiled { srd: Record<Edition, Srd>; monsters: Record<Edition, Monster[]>; invocations: Record<Edition, Invocation[]>; metamagic: Record<Edition, MetaOption[]> }
/** Something in a book the app can't use fully; shown on the check screen. */
export type Note = (book: string, kind: Kind, id: string, text: string) => void;

const slug = (s: string) => s.toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const ARMOR_NAME: Record<string, string> = { light: 'Light Armor', medium: 'Medium Armor', heavy: 'Heavy Armor', shields: 'Shields' };
const BASE_SOURCE = /^SRD( 5\.[12](\.1)?)?$/;
const skillName = (id: string) => SKILLS.find((s) => s.id === id)?.name ?? id;
const isList = Array.isArray;
const bonusOf = (b: Raw): ItemModifier => ({ target: b.to, amount: b.set ?? b.amount ?? 0, ...(b.set !== undefined ? { set: true } : {}), ...(b.when ? { when: b.when } : {}) });

export function compileBooks(books: Book[], note: Note = () => {}): Compiled {
  const a = compileEdition('2014', books, note);
  const b = compileEdition('2024', books, note);
  return {
    srd: { '2014': a.srd, '2024': b.srd }, monsters: { '2014': a.monsters, '2024': b.monsters },
    invocations: { '2014': a.invocations, '2024': b.invocations }, metamagic: { '2014': a.metamagic, '2024': b.metamagic },
  };
}

type RefKind = 'spells' | 'items' | 'classes' | 'feats' | 'options';
interface Known { id: string; local: string; source: string; name: string }
interface El { raw: Raw; id: string; book: string }

function compileEdition(edition: Edition, books: Book[], tell: Note): { srd: Srd; monsters: Monster[]; invocations: Invocation[]; metamagic: MetaOption[] } {
  const base = BASE_SRD[edition];
  const is2024 = edition === '2024';
  const els = (kind: Kind): El[] => books.flatMap((b) => (b.entries[kind] ?? []).filter((r) => editionsOf(r.rules ?? b.rules).includes(edition)).map((raw) => ({ raw, id: `${b.id}:${raw.id}`, book: b.id })));
  const elements = Object.fromEntries((['classes', 'subclasses', 'species', 'backgrounds', 'feats', 'spells', 'items', 'creatures', 'options'] as Kind[]).map((k) => [k, els(k)])) as Record<Kind, El[]>;
  if (!Object.values(elements).some((l) => l.length)) return { srd: base, monsters: [], invocations: [], metamagic: [] };

  // ---------- pointers between elements ----------
  const known = (kind: RefKind): Known[] => [
    ...(kind === 'spells' ? base.spells : kind === 'items' ? base.gear : kind === 'classes' ? base.classes : kind === 'feats' ? [...base.feats, ...base.levelFeats] : [])
      .map((x) => ({ id: x.id, local: x.id, source: '', name: x.name })),
    ...elements[kind].map((e) => ({ id: e.id, local: e.raw.id as string, source: e.book, name: e.raw.name as string })),
  ];
  const index = { spells: known('spells'), items: known('items'), classes: known('classes'), feats: known('feats'), options: known('options') };
  /** Every element an id can mean: an exact "SOURCE:id", or the same id (or name) in any book for these rules. */
  const all = (kind: RefKind, ref: string): Known[] => {
    const at = ref.lastIndexOf(':');
    const local = ref.slice(at + 1);
    const src = at < 0 ? null : BASE_SOURCE.test(ref.slice(0, at)) && !books.some((b) => b.id === ref.slice(0, at)) ? '' : ref.slice(0, at);
    const pool = index[kind].filter((x) => src === null || x.source === src);
    const exact = pool.filter((x) => x.local === local);
    return exact.length ? exact : pool.filter((x) => slug(x.name) === local);
  };
  const find = (kind: RefKind, ref: string, e: El, noteKind: Kind): string | null => {
    const hits = all(kind, ref);
    const hit = hits.find((x) => x.source === e.book) ?? hits[0];
    if (!hit) tell(e.book, noteKind, e.raw.id, `“${ref}” isn’t in the ${edition} rules or your other books, so it’s left out.`);
    return hit?.id ?? null;
  };

  // ---------- features and their effects ----------
  const weaponName = (w: string) => (w === 'simple' ? 'Simple Weapons' : w === 'martial' ? 'Martial Weapons' : [...index.items].find((x) => x.local === w || x.id === w)?.name ?? w);
  const RECHARGE: Record<string, Recharge> = { 'short rest': 'short', 'long rest': 'long', dawn: 'dawn' };
  const usesRule = (u: Raw | undefined): UsesRule | undefined => (u ? { max: u.max, recharge: RECHARGE[u.recharge] } : undefined);
  const textOf = (e: Raw): string => e.text ?? '';
  const defenses = (kind: 'resist' | 'immune', v: unknown): { list: ItemModifier[]; when?: string } => {
    if (!v) return { list: [] };
    const types = (isList(v) ? v : (v as Raw).types) as string[];
    return { list: types.map((t) => ({ target: `${kind}:${t}`, amount: 0 })), when: isList(v) ? undefined : (v as Raw).when };
  };
  const spellRefs = (v: Raw[], e: El, kind: Kind) => v.flatMap((s) => { const id = find('spells', s.spell, e, kind); return id ? [{ level: s.level ?? 1, id, ...(s.land ? { land: s.land as string } : {}) }] : []; });

  /** What a feature does by itself. Picks (skills, languages, spells from a list) come from `picksOf`. */
  function fxOf(f: Raw, e: El, kind: Kind): FeatureFx | undefined {
    const g = (f.gives ?? {}) as Raw;
    const res = defenses('resist', g.resistances), imm = defenses('immune', g.immunities);
    const flat: string[] = isList(g.cantrips) ? g.cantrips.map((x: string | Raw) => (typeof x === 'string' ? x : x.spell)) : [];
    const spells = [...flat.flatMap((s) => { const id = find('spells', s, e, kind); return id ? [{ level: 1, id }] : []; }), ...(isList(g.spells) ? spellRefs(g.spells, e, kind) : [])];
    const grants = {
      skills: isList(g.skills) ? g.skills : [], armor: (g.armor ?? []).map((x: string) => ARMOR_NAME[x]), weapons: (g.weapons ?? []).map(weaponName),
      tools: isList(g.tools) ? g.tools : [], languages: isList(g.languages) ? g.languages : [],
    };
    const modifiers: ItemModifier[] = [...res.list, ...imm.list, ...((g.bonuses ?? []) as Raw[]).map(bonusOf)];
    const when = g.when ?? res.when ?? imm.when;
    const u = g.unarmoredAC as Raw | undefined;
    const fx: FeatureFx = {
      ...(f.uses ? { uses: usesRule(f.uses) } : {}), ...(modifiers.length ? { modifiers } : {}), ...(when ? { when } : {}), ...(g.hpPerLevel ? { hpPerLevel: g.hpPerLevel } : {}),
      ...(u ? { unarmored: { name: f.name, base: u.base, abilities: ((u.add ?? []) as Ability[]).filter((x) => x !== 'dex'), shieldAllowed: u.shield !== false } } : {}),
      ...(spells.length ? { spells } : {}), ...(Object.values(grants).some((l) => l.length) ? { grants } : {}),
    };
    return Object.keys(fx).length ? fx : undefined;
  }
  const namedOf = (f: Raw, e: El, kind: Kind): Named => { const fx = fxOf(f, e, kind); return { name: f.name, desc: textOf(f), ...(fx ? { fx } : {}) }; };

  const need = (r: Raw | undefined): string => [r?.class && `${cap(localId(r.class))}${r.level ? ` level ${r.level}` : ''}`, r?.level && !r.class && `level ${r.level}`, r?.option && index.options.find((o) => o.local === localId(r.option))?.name, r?.spell && index.spells.find((o) => o.local === localId(r.spell))?.name, r?.text].filter(Boolean).join(', ');
  /** The same requirements as words `prereq.ts` can check. An option's own level is the class level its feature comes at. */
  const needsOf = (r: Raw | undefined, kind: Kind): string[] => {
    if (!r) return [];
    const name = (list: Known[], ref: string) => list.find((o) => o.local === localId(ref))?.name;
    const score = (m: Record<string, number> | undefined) => Object.entries(m ?? {}).map(([a, n]) => `${a.toUpperCase()} ${n}`);
    const cls = r.class && (name(index.classes, r.class) ?? cap(localId(r.class)));
    return [cls && (r.level ? `${cls} level ${r.level}` : `${cls} class`), !cls && kind === 'feats' && r.level && `level ${r.level}`, ...score(r.scores), score(r.anyScore).join(' or '),
      r.species, r.spellcasting && 'the ability to cast a spell', r.option && `${name(index.options, r.option) ?? localId(r.option).replace(/-/g, ' ')} feature`,
      r.spell && `${name(index.spells, r.spell) ?? localId(r.spell).replace(/-/g, ' ')} spell`, r.text].filter(Boolean);
  };
  // Options can ask for picks and offer options of their own; a feat that offers feats would go on forever, so three
  // deep is enough.
  let depth = 0;
  function optionOf(o: Raw, e: El, kind: Kind): OptionNamed {
    const n = kind === 'feats' ? needsOf(o.requires, kind).join(', ') : need(o.requires);
    const x = namedOf(o, e, kind);
    const picks = depth < 3 ? askedOf([picksOf(o, 1, e, kind)]) : undefined;
    const needs = needsOf(o.requires, kind);
    return { ...x, desc: (n ? `Prerequisite: ${n}.\n` : '') + x.desc, ...(picks ? { picks } : {}), ...(o.abilityIncrease ? { raise: raiseOf(o) } : {}), ...(needs.length ? { needs } : {}) };
  }
  const raiseOf = (r: Raw): Required<FeatRaise> => {
    const inc = r.abilityIncrease as Raw | undefined;
    return { increase: (inc?.from ?? []) as Ability[], raiseCount: inc?.choose ?? 1, raiseBy: inc?.amount ?? 1, maxScore: inc?.max ?? (r.category === 'epic-boon' ? 30 : 20) };
  };

  const allFeats = elements.feats;
  const styles = (): OptionNamed[] => allFeats.filter((x) => x.raw.category === 'fighting-style').map((x) => optionOf(x.raw, x, 'feats'));
  const baseStyles = base.classes.find((c) => c.id === 'fighter')?.choices.find((c) => c.label === 'Fighting Style')?.options ?? [];

  /** "2" or { "2": 2, "10": 3 } → how many more at each level. */
  const steps = (count: number | Record<string, number>, from: number): [number, number][] => {
    if (typeof count === 'number') return [[from, count]];
    let had = 0;
    return Object.entries(count).sort((a, b) => Number(a[0]) - Number(b[0])).flatMap(([l, n]) => { const more = n - had; had = Math.max(had, n); return more > 0 ? [[Number(l), more] as [number, number]] : []; });
  };
  interface Picks { choices: (ClassChoice & { level: number })[]; expertise: [number, number][]; spells: (SpellPick & { level: number })[] }
  /** The choices a feature asks for, with the level they come at. `key`: the built-in class whose own picks (Metamagic, invocations) the app already asks for. */
  function picksOf(f: Raw, level: number, e: El, kind: Kind, key = ''): Picks {
    const out: Picks = { choices: [], expertise: [], spells: [] };
    const g = (f.gives ?? {}) as Raw;
    const cid = (what: string) => slug(`${e.raw.id}-${f.name}${what}`);
    const choice = (what: string, k: ClassChoice['kind'], count: number, options: OptionNamed[], label = f.name as string) => out.choices.push({ id: `${cid(what)}-${level}`, label, kind: k, count: Math.min(count, options.length), options, level });
    if (g.skills && !isList(g.skills)) choice('-skills', 'skill', g.skills.choose, g.skills.from.map((s: string) => ({ name: skillName(s), desc: '', skill: s })), g.skills.label ?? `${f.name}: skills`);
    if (g.tools && !isList(g.tools)) choice('-tools', 'tool', g.tools.choose, g.tools.from.map((name: string) => ({ name, desc: '' })), g.tools.label ?? `${f.name}: tools`);
    if (g.languages && !isList(g.languages)) {
      const from = typeof g.languages === 'number' ? base.languages.filter((l) => !['Common', 'Druidic', "Thieves' Cant"].includes(l)) : g.languages.from;
      choice('-languages', 'language', typeof g.languages === 'number' ? g.languages : g.languages.choose, from.map((name: string) => ({ name, desc: '' })), g.languages.label ?? `${f.name}: languages`);
    }
    if (g.expertise) out.expertise.push([level, typeof g.expertise === 'number' ? g.expertise : g.expertise.choose]);
    for (const [field, cantrips] of [['cantrips', true], ['spells', false]] as const) {
      const p = g[field];
      if (!p || isList(p)) continue;
      const listId = find('classes', p.list, e, kind);
      if (listId) out.spells.push({ key: `${cid(`-${field}`)}-${level}`, label: `${f.name}: ${cap(localId(p.list))} ${cantrips ? 'cantrips' : 'spells'}`, count: p.choose, list: listId, cantrips, level, ...(p.level ? { maxLevel: p.level } : {}) });
    }
    const c = f.choose as Raw | undefined;
    if (c) {
      const builtIn = (c.options === 'metamagic' && key === 'sorcerer') || (c.options === 'invocation' && key === 'warlock');
      const label = (c.label ?? c.write ?? f.name) as string;
      const pool = (at: number): OptionNamed[] => (c.from ? (c.from as Raw[]).map((o) => optionOf(o, e, kind))
        : c.feats ? [...(c.feats === 'fighting-style' ? [...baseStyles] : []), ...allFeats.filter((x) => (x.raw.category ?? 'general') === c.feats).map((x) => optionOf(x.raw, x, 'feats'))]
        : elements.options.filter((x) => x.raw.kind === c.options && (x.raw.requires?.level ?? 0) <= at).map((x) => optionOf(x.raw, x, 'options')));
      if (!builtIn) for (const [at, n] of steps(c.count, level)) {
        depth++;
        const options = c.write ? undefined : pool(at);
        depth--;
        if (options && !options.length) { tell(e.book, kind, e.raw.id, `${f.name}: there’s nothing to choose from for “${c.options ?? c.feats}”.`); continue; }
        out.choices.push({ id: `${cid('')}-${at}`, label, kind: c.write ? 'text' : 'option', count: options ? Math.min(n, options.length) : n, ...(options ? { options } : {}), level: at });
      }
    }
    return out;
  }

  /** Picks that are asked for all at once, for a feat or a species; undefined when there are none. */
  const askedOf = (list: Picks[]): AskedPicks | undefined => {
    const all: AskedPicks = {
      choices: list.flatMap((p) => p.choices.map(({ level: _l, ...c }) => c)), expertise: list.reduce((n, p) => n + p.expertise.reduce((x, [, k]) => x + k, 0), 0),
      spells: list.flatMap((p) => p.spells.map(({ level: _l, ...s }) => s)),
    };
    return all.choices.length || all.expertise || all.spells.length ? all : undefined;
  };

  // ---------- spells ----------
  const ownSpells = elements.spells.map((e) => {
    const r = e.raw;
    const classes = [...new Set((r.classes as string[]).flatMap((c) => { const hits = all('classes', c); if (!hits.length) tell(e.book, 'spells', r.id, `There’s no ${edition} class “${c}”, so the spell isn’t on that list.`); return hits.map((h) => h.id); }))];
    return { id: e.id, book: e.book, page: r.page, name: r.name, level: r.level, school: cap(r.school), classes, concentration: !!r.concentration, ritual: !!r.ritual, castingTime: r.castingTime, range: r.range,
      duration: r.duration, components: r.components, desc: textOf(r), higher: r.higherLevels ?? '', material: r.material ?? '' };
  });
  // A book's own Wizard also learns the free rules' wizard spells.
  const twins = elements.classes.filter((e) => base.classes.some((c) => c.id === e.raw.id));
  const baseSpells = twins.length ? base.spells.map((s) => { const more = twins.filter((t) => s.classes.includes(t.raw.id)).map((t) => t.id); return more.length ? { ...s, classes: [...s.classes, ...more] } : s; }) : base.spells;
  const spells = [...baseSpells, ...ownSpells];

  // ---------- items ----------
  const KIND_NAME: Record<string, string> = { tool: 'Tool', ammunition: 'Ammunition', gear: 'Adventuring Gear', wondrous: 'Wondrous Item' };
  const out = { weapons: [] as Srd['weapons'], armor: [] as Srd['armor'], gear: [] as Srd['gear'] };
  const groups: Record<string, string[]> = { ...base.categories };
  for (const e of elements.items) {
    const r = e.raw;
    const w = r.weapon as Raw | undefined, ar = r.armor as Raw | undefined;
    const props = ((w?.properties ?? []) as string[]).map((p) => p.split('-').map(cap).join('-'));
    const common = { id: e.id, book: e.book, page: r.page, name: r.name as string, weight: r.weight ?? 0 };
    if (w) {
      const reach = w.range && w.type === 'ranged' ? `${w.range} ft` : w.range ? `5 ft (thrown ${w.range} ft)` : '5 ft';
      out.weapons.push({ ...common, category: cap(w.category) as 'Simple' | 'Martial', ranged: w.type === 'ranged', damage: w.damage.replace(/\s/g, ''), damageType: cap(w.damageType), versatile: w.versatile ?? '', properties: props, range: reach, mastery: is2024 ? w.mastery ?? '' : '' });
    }
    if (ar) {
      const c = cap(ar.category) as 'Light' | 'Medium' | 'Heavy' | 'Shield';
      out.armor.push({ ...common, category: c, base: ar.ac, dex: c === 'Shield' ? false : ar.addDex ?? c !== 'Heavy', maxDex: ar.maxDex ?? (c === 'Medium' ? 2 : null), strMin: ar.minStrength ?? 0, stealthDis: !!ar.stealthDisadvantage });
    }
    const extra: Partial<Item> = {
      kind: r.kind, ...(r.rarity ? { rarity: r.rarity } : {}), ...(r.attunement ? { requiresAttunement: true, ...(typeof r.attunement === 'string' ? { attunementNote: r.attunement } : {}) } : {}),
      ...(r.magicBonus ? { magicBonus: r.magicBonus } : {}), ...(r.charges ? { charges: { max: r.charges.max, used: 0, regain: r.charges.regain ?? 'all', when: r.charges.when ?? 'dawn' } } : {}),
      ...(r.bonuses?.length ? { modifiers: (r.bonuses as Raw[]).map(bonusOf) } : {}),
      ...(r.onHit?.length ? { onHit: (r.onHit as Raw[]).map(({ counts, ...o }): OnHit => ({ ...o, ...HIT_COUNTS[(counts ?? 'always') as string] })) } : {}),
    };
    const category = w ? `${cap(w.category)} ${cap(w.type)} Weapon` : ar ? (ar.category === 'shield' ? 'Shield' : `${cap(ar.category)} Armor`) : KIND_NAME[r.kind] ?? cap(r.kind);
    out.gear.push({ ...common, category, cost: r.cost ? r.cost.trim().toUpperCase() : '', desc: textOf(r), extra,
      contents: ((r.contents ?? []) as Raw[]).flatMap((x) => { const id = find('items', x.item, e, 'items'); return id && id !== e.id ? [{ id, qty: x.qty ?? 1 }] : []; }) });
    if (r.cost && !parseCost(r.cost)) tell(e.book, 'items', r.id, `The price “${r.cost}” couldn’t be read.`);
    for (const g of [r.group && slug(r.group), w && !r.rarity && `${w.category}-weapons`]) if (g) groups[g] = [...(groups[g] ?? []), e.id];
  }
  const gear = [...base.gear, ...out.gear];
  const itemName = (id: string) => gear.find((g) => g.id === id)?.name ?? id;

  const equipmentOf = (groupsIn: Raw[][] | undefined, e: El, kind: Kind): EquipGroup[] => (groupsIn ?? []).map((options, gi) => {
    const list = options.map((o) => {
      const items = ((o.items ?? []) as Raw[]).flatMap((x) => { const id = find('items', x.item, e, kind); return id ? [{ id, name: itemName(id), qty: x.qty ?? 1 }] : []; });
      const picks = (isList(o.pick) ? o.pick : o.pick ? [o.pick] : []).flatMap((p: Raw) => {
        const from: string[] = isList(p.from) ? p.from.flatMap((x: string) => find('items', x, e, kind) ?? []) : groups[slug(p.from)] ?? [];
        if (!from.length) tell(e.book, kind, e.raw.id, `Equipment: there are no items for “${isList(p.from) ? p.label : p.from}”.`);
        return from.length ? [{ label: p.label, from, count: Math.min(p.choose, from.length) }] : [];
      });
      const label = [...items.map((i) => (i.qty > 1 ? `${i.qty} × ${i.name}` : i.name)), ...picks.map((p: { label: string }) => p.label), o.gold ? `${o.gold} GP` : ''].filter(Boolean).join(', ') || 'Nothing';
      return { label, items, gold: o.gold ?? 0, picks };
    });
    return { desc: list.length > 1 ? list.map((o, i) => `(${String.fromCharCode(97 + i)}) ${o.label}`).join(' or ') : `Starting equipment ${gi + 1}`, options: list };
  });

  // ---------- classes ----------
  const levelRows = (id: string) => base.classes.find((c) => c.id === id)!.levels;
  const nine = (s: number[]) => Array.from({ length: 9 }, (_, i) => s[i] ?? 0);
  const slotRows = (kind: string | undefined, table?: number[][]): number[][] => {
    if (table) return table.map(nine);
    if (kind === 'pact') return levelRows('warlock').map((l) => nine(l.slots));
    if (kind === 'half') return levelRows('paladin').map((l) => nine(l.slots));
    // A third caster has the slots of a wizard of a third of its level (rounded up), from level 3.
    if (kind === 'third') return Array.from({ length: 20 }, (_, i) => (i < 2 ? nine([]) : nine(levelRows('wizard')[Math.ceil((i + 1) / 3) - 1].slots)));
    return levelRows('wizard').map((l) => nine(l.slots));
  };
  const castingOf = (sc: Raw, e: El, kind: Kind) => {
    const slots = slotRows(sc.slots, sc.slotTable);
    const learned: number[] | null = sc.known ?? (isList(sc.prepared) ? sc.prepared : null);
    if (is2024 && !learned) tell(e.book, kind, e.raw.id, 'Spellcasting: 2024 classes need “prepared” as 20 numbers, so Level up won’t ask for spells.');
    return {
      ability: sc.ability as Ability, caster: (sc.slots ?? 'full') as 'full' | 'half' | 'third' | 'pact', preparedBy: sc.prepared === 'ability + half level' ? 'half' as const : 'level' as const,
      rows: slots.map((s, i) => ({ slots: s, cantrips: sc.cantrips?.[i] ?? 0, prepared: learned ? learned[i] : is2024 ? 0 : null })),
    };
  };
  const toolsOf = (v: unknown): { tools: string[]; toolChoice: { choose: number; desc: string; from: string[] } | null } =>
    (isList(v) ? { tools: v, toolChoice: null } : v ? { tools: [], toolChoice: { choose: (v as Raw).choose, desc: (v as Raw).label ?? `Choose ${(v as Raw).choose} tool${(v as Raw).choose > 1 ? 's' : ''}`, from: (v as Raw).from } } : { tools: [], toolChoice: null });

  const classes: SrdClass[] = elements.classes.map((e) => {
    const r = e.raw;
    const twin = base.classes.find((c) => c.id === r.id);
    const key = twin?.id ?? '';
    const cast = r.spellcasting ? castingOf(r.spellcasting, e, 'classes') : null;
    const asi: number[] = r.abilityIncreaseLevels ?? (is2024 ? [4, 8, 12, 16] : [4, 8, 12, 16, 19]);
    const boon: number = is2024 ? r.epicBoonLevel ?? 19 : 0;
    const feats = (r.features as Raw[]).filter((f) => !(/^(ability score improvement|epic boon)$/i.test(f.name) && (asi.includes(f.level) || f.level === boon)));
    const levels: SrdClassLevel[] = Array.from({ length: 20 }, (_, i) => ({
      level: i + 1, features: [], choices: [], expertise: 0, asi: asi.includes(i + 1), epicBoon: i + 1 === boon, slots: cast ? cast.rows[i].slots : [], cantrips: cast?.rows[i].cantrips ?? 0, prepared: cast ? cast.rows[i].prepared : null,
      uses: twin?.levels[i].uses ?? {}, masteries: is2024 ? r.weaponMasteries?.[i] ?? 0 : 0, invocations: twin?.levels[i].invocations ?? 0, spellPicks: [],
    }));
    if (r.gives) levels[0].features.push(namedOf({ name: `${r.name} training`, text: '', gives: r.gives }, e, 'classes'));
    const take = (p: Picks) => {
      for (const { level, ...ch } of p.choices) levels[level - 1].choices.push(ch);
      for (const [l, n] of p.expertise) levels[l - 1].expertise += n;
      for (const { level, ...s } of p.spells) levels[level - 1].spellPicks!.push(s);
    };
    if (r.gives) take(picksOf({ name: r.name, gives: r.gives }, 1, e, 'classes', key));
    for (const f of feats) { levels[f.level - 1].features.push(namedOf(f, e, 'classes')); take(picksOf(f, f.level, e, 'classes', key)); }
    // The app keeps level 1 picks on the class itself; expertise there is a choice of its own.
    const first = [...levels[0].choices, ...(levels[0].expertise ? [{ id: 'expertise', label: 'Expertise', kind: 'expertise' as const, count: levels[0].expertise }] : []),
      ...(key === 'warlock' && is2024 ? twin!.choices.filter((c) => c.id === 'invocation') : [])];
    const mc = (r.multiclass ?? {}) as Raw;
    const mins = Object.entries({ ...mc.requires, ...mc.requiresAny }).filter(([, n]) => n !== 13);
    const weapons = ((r.weapons ?? []) as string[]).map(weaponName);
    const spellbook = r.spellcasting?.spellbook?.start ?? 0;
    return {
      id: e.id, book: e.book, page: r.page, ...(key ? { key } : {}), ...(cast ? { caster: cast.caster, preparedBy: cast.preparedBy } : {}), ...(r.spellcasting?.list ? { spellList: find('classes', r.spellcasting.list, e, 'classes') ?? e.id } : {}),
      ...(r.spellcasting?.spellbook ? { bookPerLevel: r.spellcasting.spellbook.perLevel } : {}),
      name: r.name, hitDie: r.hitDie, saves: r.saves, armor: ((r.armor ?? []) as string[]).map((x) => ARMOR_NAME[x]), weapons, weaponProfIds: weapons, ...toolsOf(r.tools),
      skillChoice: { choose: r.skills.choose, from: r.skills.from }, equipment: equipmentOf(r.equipment, e, 'classes'),
      spellcasting: cast ? { ability: cast.ability, cantrips: cast.rows[0].cantrips, prepared: cast.rows[0].prepared, slots1: cast.rows[0].slots.reduce((x, y) => x + y, 0), pact: cast.caster === 'pact', spellbook } : null,
      features: levels[0].features, choices: first, subclass: null, masteries: levels[0].masteries, classSpecific: null, subclassLevel: r.subclassLevel ?? 3, levels, subclasses: [],
      multiclass: { all: Object.keys(mc.requires ?? {}) as Ability[], any: Object.keys(mc.requiresAny ?? {}) as Ability[], profs: ((mc.gains ?? []) as string[]).map((g) => ARMOR_NAME[g] ?? weaponName(g)), skillChoice: mc.skills ? { choose: mc.skills.choose, from: mc.skills.from } : null, ...(mins.length ? { min: Object.fromEntries(mins) } : {}) },
    };
  });
  // The built-in Fighting Style picks also offer styles from books.
  const extraStyles = styles();
  const addStyles = (list: ClassChoice[]): ClassChoice[] => (extraStyles.length ? list.map((ch) => (ch.label === 'Fighting Style' && ch.options ? { ...ch, options: [...ch.options, ...extraStyles] } : ch)) : list);
  const allClasses: SrdClass[] = [
    ...base.classes.map((c) => ({ ...c, choices: addStyles(c.choices), subclasses: c.subclasses.map((s) => ({ ...s, choices: addStyles(s.choices) as SrdSubclass['choices'] })), levels: extraStyles.length ? c.levels.map((l) => ({ ...l, choices: addStyles(l.choices) })) : c.levels })),
    ...classes,
  ];

  // ---------- subclasses ----------
  for (const e of elements.subclasses) {
    const r = e.raw;
    const hits = all('classes', r.class);
    if (!hits.length) { tell(e.book, 'subclasses', r.id, `There’s no ${edition} class “${r.class}”, so this subclass doesn’t show up.`); continue; }
    const picks = (r.features as Raw[]).map((f) => picksOf(f, f.level, e, 'subclasses'));
    if (r.gives) picks.push(picksOf({ name: r.name, gives: r.gives }, hits[0] ? allClasses.find((c) => c.id === hits[0].id)!.subclassLevel : 1, e, 'subclasses'));
    const cast = r.spellcasting ? castingOf({ slots: 'third', ...r.spellcasting }, e, 'subclasses') : null;
    const listId = r.spellcasting ? find('classes', r.spellcasting.list ?? r.class, e, 'subclasses') : null;
    if (r.spellcasting && !r.spellcasting.list) tell(e.book, 'subclasses', r.id, 'Spellcasting: add “list” (such as "wizard") to say whose spells it learns.');
    const fx = r.gives ? fxOf({ name: r.name, gives: r.gives }, e, 'subclasses') : undefined;
    const sub: SrdSubclass = {
      id: e.id, book: e.book, page: r.page, name: r.name, desc: r.text ?? r.summary ?? '', features: (r.features as Raw[]).map((f) => ({ level: f.level, ...namedOf(f, e, 'subclasses') })),
      spells: spellRefs(r.spells ?? [], e, 'subclasses'),
      choices: picks.flatMap((p) => [...p.choices, ...p.expertise.map(([level, count]) => ({ id: `${r.id}-expertise-${level}`, label: 'Expertise', kind: 'expertise' as const, count, level }))]),
      spellPicks: picks.flatMap((p) => p.spells), ...(fx ? { fx } : {}), ...(cast && listId ? { casting: { ability: cast.ability, caster: cast.caster, list: listId, preparedBy: cast.preparedBy, rows: cast.rows } } : {}),
    };
    for (const h of hits) {
      const c = allClasses.find((x) => x.id === h.id)!;
      const early = sub.features.filter((f) => f.level < c.subclassLevel);
      if (early.length) tell(e.book, 'subclasses', r.id, `${c.name}s pick a subclass at level ${c.subclassLevel}, so features from earlier levels arrive then.`);
      // 2014 patrons add spells to the warlock's list; every other subclass has its spells always prepared.
      const expanded = r.spellsAre ? r.spellsAre === 'list' : !is2024 && (c.key ?? c.id) === 'warlock';
      c.subclasses = [...c.subclasses, { ...sub, ...(expanded ? { expandedList: true } : {}) }];
    }
  }

  // ---------- feats ----------
  const feats = [...base.feats];
  const levelFeats = [...base.levelFeats];
  for (const e of allFeats) {
    const r = e.raw, q = (r.requires ?? {}) as Raw;
    const category = is2024 ? r.category ?? 'general' : 'general';
    if (r.category === 'fighting-style') continue;
    const inc = !!r.abilityIncrease;
    const picks = askedOf([picksOf({ name: r.name, gives: r.gives, choose: r.choose }, 1, e, 'feats')]) ?? (r.id === 'skilled' ? skilledPicks(edition) : undefined);
    const fx = fxOf(r, e, 'feats');
    const other = [q.species, q.spellcasting && 'the ability to cast a spell', q.text].filter(Boolean).join(', ');
    const needs = needsOf({ species: q.species, spellcasting: q.spellcasting, text: q.text }, 'feats');
    const desc = (other ? `Prerequisite: ${other}.\n` : '') + textOf(r);
    const raise = { ...raiseOf({ ...r, category }), increase: (r.abilityIncrease?.from ?? []) as Ability[] };
    // The 2024 creator has its own questions for this one.
    const own = is2024 && r.id === 'magic-initiate';
    if (!is2024 || category === 'origin') feats.push({ id: e.id, book: e.book, page: r.page, name: r.name, type: category, desc, ...(inc ? raise : {}), ...(fx ? { fx } : {}), ...(picks && !own ? { picks } : {}), ...(needs.length ? { needs } : {}) });
    const mins = (m: Record<string, number> | undefined) => Object.entries(m ?? {}).map(([ability, min]) => ({ ability: ability as Ability, min }));
    levelFeats.push({ id: e.id, book: e.book, page: r.page, name: r.name, type: category, desc, minLevel: q.level ?? (category === 'epic-boon' ? 19 : category === 'general' && is2024 ? 4 : 1), scoreAny: mins(q.anyScore), scoreAll: mins(q.scores),
      ...raise, ...(fx ? { fx } : {}), ...(picks ? { picks } : {}), ...(needs.length ? { needs } : {}) });
  }

  // ---------- species ----------
  const bitsOf = (r: Raw, name: string, e: El, own: boolean): SpeciesBits & { hpPerLevel: number } => {
    const g = (r.gives ?? {}) as Raw;
    const traits: Named[] = [];
    if (r.darkvision && !(r.traits ?? []).some((t: Raw) => /darkvision/i.test(t.name))) traits.push({ name: `Darkvision (${r.darkvision} ft.)`, desc: `You have Darkvision with a range of ${r.darkvision} feet.` });
    traits.push(...((r.traits ?? []) as Raw[]).map((t) => namedOf(t, e, 'species')));
    // What the species gives as a whole goes on the sheet as one trait.
    const fx = fxOf({ name, gives: { ...g, cantrips: isList(g.cantrips) ? g.cantrips : undefined } }, e, 'species');
    if (fx) {
      const says = [...(fx.modifiers ?? []).filter((m) => /^(resist|immune):/.test(m.target)).map((m) => `${m.target.startsWith('resist') ? 'resistance' : 'immunity'} to ${m.target.split(':')[1]}`), fx.hpPerLevel ? `${fx.hpPerLevel} extra hit point per level` : '', fx.unarmored ? `an AC of ${fx.unarmored.base} plus modifiers without armor` : ''].filter(Boolean);
      traits.push({ name: `${name} nature`, desc: says.length ? `You have ${says.join(', ')}.` : `Comes with being ${/^[aeiou]/i.test(name) ? 'an' : 'a'} ${name}.`, fx });
    }
    const spellList = spellRefs(r.spells ?? [], e, 'species');
    const skills = r.skills ?? g.skills;
    const cc = g.cantrips && !isList(g.cantrips) ? find('classes', g.cantrips.list, e, 'species') : null;
    const traitPicks = ((r.traits ?? []) as Raw[]).map((t) => picksOf(t, 1, e, 'species'));
    // Options stay on the Species step; everything else a trait asks for comes with the skills. What the species itself
    // gives has fields of its own below, except these.
    const own2 = picksOf({ name, gives: { expertise: g.expertise, tools: r.tools ? undefined : g.tools, languages: typeof g.languages === 'number' ? undefined : g.languages, spells: g.spells } }, 1, e, 'species');
    const picks = askedOf([own2, ...traitPicks.map((p) => ({ ...p, choices: p.choices.filter((c) => c.kind !== 'option') }))]);
    return {
      traits, skills: isList(skills) ? skills : [], profs: [...((r.armor ?? []) as string[]).map((x) => ARMOR_NAME[x]), ...((r.weapons ?? []) as string[]).map(weaponName), ...(isList(r.tools) ? r.tools : [])],
      skillChoice: skills && !isList(skills) ? { choose: skills.choose, from: skills.from } : null, toolChoice: toolsOf(r.tools).toolChoice, languageChoice: (r.languageChoice ?? 0) + (typeof g.languages === 'number' ? g.languages : 0),
      traitChoices: [...traitPicks.flatMap((p) => p.choices.filter((c) => c.kind === 'option').map(({ level: _l, ...c }) => c)),
        ...(own && r.size.length > 1 ? [{ id: 'size', label: 'Size', kind: 'option' as const, count: 1, options: (r.size as string[]).map((s) => ({ name: `Size: ${s}`, desc: `You are ${s}.` })) }] : [])],
      cantripChoice: cc ? { label: `${name}: ${cap(localId(g.cantrips.list))} cantrip${g.cantrips.choose > 1 ? 's' : ''}`, count: g.cantrips.choose, from: spells.filter((s) => s.level === 0 && s.classes.includes(cc)).map((s) => s.id) } : null,
      spells: spellList.filter((s) => s.level <= 1).map((s) => s.id), laterSpells: spellList.filter((s) => s.level > 1), ...(r.spellAbility ? { spellAbility: isList(r.spellAbility) ? r.spellAbility : [r.spellAbility] } : {}),
      ...(picks ? { picks } : {}), featChoice: g.feat === 'origin' ? 'origin' : null, speedOverride: own ? null : r.speed ?? null, hpPerLevel: 0,
    };
  };
  const species = [...base.species, ...elements.species.map((e) => {
    const r = e.raw;
    return {
      id: e.id, book: e.book, page: r.page, name: r.name, size: r.size.join(' or '), speed: r.speed, bonuses: r.abilityBonuses ?? {}, bonusChoice: r.abilityBonusChoice ?? null, languages: r.languages ?? [], ...bitsOf(r, r.name, e, true),
      subraces: ((r.lineages ?? []) as Raw[]).map((l): SrdSubrace => ({ id: `${e.id}/${l.id}`, name: l.name, bonuses: l.abilityBonuses ?? {}, ...bitsOf(l, l.name, e, false) })),
    };
  })];

  // ---------- backgrounds ----------
  const backgrounds = [...base.backgrounds, ...elements.backgrounds.map((e) => {
    const r = e.raw;
    const f = typeof r.feat === 'string' ? { feat: r.feat } : (r.feat as Raw | undefined);
    const featId = f ? find('feats', f.feat, e, 'backgrounds') : null;
    if (is2024 && !r.abilityScores) tell(e.book, 'backgrounds', r.id, 'Has no “abilityScores”, so a 2024 character gets no ability bonuses from it.');
    return {
      id: e.id, book: e.book, page: r.page, name: r.name, skills: isList(r.skills) ? r.skills : [], skillChoice: isList(r.skills) ? null : { choose: r.skills.choose, from: r.skills.from }, ...toolsOf(r.tools), languageChoice: r.languages ?? 0,
      abilityOptions: r.abilityScores ?? [], feat: featId ? { id: featId, name: feats.find((x) => x.id === featId)?.name ?? localId(featId), note: f!.list ? cap(f!.list) : '' } : null,
      equipment: equipmentOf(r.equipment, e, 'backgrounds'), feature: r.feature ? namedOf(r.feature, e, 'backgrounds') : null,
    };
  })];

  // ---------- creatures ----------
  const monsters = elements.creatures.map((e): Monster => {
    const r = e.raw;
    const act = (l: Raw[] | undefined): BlockAction[] => (l ?? []).map((x) => ({ n: x.name, d: x.text, ...(x.attack !== undefined ? { atk: x.attack } : {}), ...(x.damage ? { dmg: x.damage.replace(/\s/g, '') } : {}), ...(x.damageType ? { type: x.damageType.toLowerCase() } : {}), ...(x.saveDC ? { dc: x.saveDC } : {}) }));
    const cr = r.cr.includes('/') ? 0 : Number(r.cr);
    return {
      id: e.id, book: e.book, name: r.name, size: r.size, type: r.type.toLowerCase(), align: r.alignment ?? 'unaligned', ac: r.ac, acNote: r.armorNote ?? '', hp: r.hp, hd: r.hitDice ?? '', speed: r.speed, scores: ABILITIES.map((x) => r.scores[x.id]),
      cr: r.cr, xp: r.xp ?? 0, pb: r.proficiencyBonus ?? Math.max(2, Math.ceil(cr / 4) + 1), senses: r.senses ?? '', languages: r.languages ?? '', traits: act(r.traits), actions: act(r.actions),
      ...(r.saves ? { saves: r.saves } : {}), ...(r.skills ? { skills: r.skills } : {}), ...(r.vulnerabilities ? { vul: r.vulnerabilities } : {}), ...(r.resistances ? { res: r.resistances } : {}), ...(r.immunities ? { imm: r.immunities } : {}), ...(r.conditionImmunities ? { condImm: r.conditionImmunities } : {}),
      ...(r.bonusActions ? { bonus: act(r.bonusActions) } : {}), ...(r.reactions ? { reactions: act(r.reactions) } : {}), ...(r.legendaryActions ? { legendary: act(r.legendaryActions) } : {}),
    };
  });

  // ---------- invocations and metamagic ----------
  const invocations: Invocation[] = [];
  const metamagic: MetaOption[] = [];
  for (const e of elements.options) {
    const r = e.raw, q = (r.requires ?? {}) as Raw;
    if (r.kind === 'invocation') {
      const opt = q.option ? (index.options.find((o) => o.local === localId(q.option))?.name ?? cap(localId(q.option)).split('-').map((w, i) => (i && ['of', 'the'].includes(w) ? w : cap(w))).join(' ')) : undefined;
      invocations.push({ name: r.name, book: e.book, level: q.level ?? 0, desc: textOf(r), prereq: need(q), ...(opt ? { pact: opt } : {}), ...(q.spell ? { spell: find('spells', q.spell, e, 'options') ?? undefined } : {}), ...(r.repeatable ? { repeatable: true } : {}), ...(q.text ? { needs: [q.text] } : {}) });
    } else if (r.kind === 'metamagic') metamagic.push({ name: r.name, cost: r.cost ?? 1, desc: textOf(r) });
    else if (![...elements.classes, ...elements.subclasses].some((x) => (x.raw.features as Raw[]).some((f) => f.choose?.options === r.kind))) tell(e.book, 'options', r.id, `No class feature offers “${r.kind}” options, so nobody can pick it yet.`);
  }
  // The 2024 warlock's level 1 invocation.
  const firstInv = invocations.filter((x) => x.level <= 1 && !x.pact && !x.spell).map((x) => ({ name: x.name, desc: x.desc }));
  if (is2024 && firstInv.length) for (const c of allClasses) if ((c.key ?? c.id) === 'warlock') c.choices = c.choices.map((ch) => (ch.id === 'invocation' ? { ...ch, options: [...(ch.options ?? []), ...firstInv] } : ch));

  return {
    srd: { ...base, classes: allClasses, species, backgrounds, feats, levelFeats, spells, weapons: [...base.weapons, ...out.weapons], armor: [...base.armor, ...out.armor], gear, categories: groups }, monsters, invocations, metamagic,
  };
}
