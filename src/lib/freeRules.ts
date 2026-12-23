// The free rules (SRD) as a book to read in the Library: every entry with its facts and text, per edition.
// Library books are left out. Pure logic, no React.
import { ABILITIES, modifier, signed, SKILLS } from './rules';
import { crValue, freeMonsters, type Monster } from './followers';
import { freeInvocations } from './invocations';
import { catalog, modText, onHitText } from './items';
import { freeMetamagic } from './metamagic';
import { BASE_SRD, casterOf, type ClassChoice, type EquipGroup, type FeatRaise, type Named, type SpeciesBits, type Srd, type SrdClass, type SrdGear } from './srd';
import { LEVEL_LABEL, spellLine } from './spells';
import type { Ability, Edition, ItemKind } from './types';

export interface RuleBlock { head?: string; text: string }
export interface RuleEntry { id: string; name: string; line: string;
  /** Heading it sits under in a long list, such as a spell level. */
  group?: string;
  facts: [string, string][]; blocks: RuleBlock[];
  table?: { head: string[]; rows: string[][] } }
export interface RuleSection { id: string; title: string; entries: RuleEntry[] }

const abil = (a: Ability): string => ABILITIES.find((x) => x.id === a)!.name;
const skill = (id: string): string => SKILLS.find((s) => s.id === id)?.name ?? id;
const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
const list = (xs: string[], word = 'or'): string => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} ${word} ${xs[xs.length - 1]}`);
const facts = (...rows: [string, string | number | null | undefined | false][]): [string, string][] =>
  rows.filter(([, v]) => v !== '' && v !== null && v !== undefined && v !== false).map(([k, v]) => [k, String(v)]);
const named = (n: Named, level?: number): RuleBlock => ({ head: level ? `Level ${level} · ${n.name}` : n.name, text: n.desc });
const skillPick = (s: { choose: number; from: string[] } | null | undefined): string =>
  (s ? `Choose ${s.choose}${s.from.length >= SKILLS.length ? ' of any' : `: ${list(s.from.map(skill))}`}` : '');
const toolPick = (t: { choose: number; desc: string; from: string[] } | null | undefined): string => t?.desc ?? '';
const optionBlocks = (choices: ClassChoice[], level?: number): RuleBlock[] =>
  choices.flatMap((ch) => (ch.kind === 'option' ? (ch.options ?? []).filter((o) => o.desc).map((o) => named({ ...o, name: `${ch.label}: ${o.name}` }, level)) : []));
const equipment = (groups: EquipGroup[]): RuleBlock[] => {
  const text = groups.map((g) => {
    const opts = g.options.map((o) => o.label || [...o.items.map((i) => (i.qty > 1 ? `${i.qty} × ${i.name}` : i.name)), ...(o.gold ? [`${o.gold} GP`] : [])].join(', '));
    return opts.length > 1 || /^\(|^Choose/.test(g.desc) ? g.desc : `${g.desc}: ${opts[0]}`;
  }).filter(Boolean).join('\n');
  return text ? [{ head: 'Starting equipment', text }] : [];
};
const raises = (f: FeatRaise): string => (f.increase?.length ? `${f.increase.length === 6 ? 'Any ability score' : list(f.increase.map(abil))} +${f.raiseBy ?? 1}, to a maximum of ${f.maxScore ?? 20}` : '');
const spellNames = (srd: Srd, ids: string[]): string => ids.map((x) => srd.spells.find((s) => s.id === x)?.name ?? x).join(', ');
const byLevel = (srd: Srd, spells: { level: number; id: string; land?: string }[]): string => {
  const rows = new Map<string, string[]>();
  for (const s of spells) { const k = `${s.land ? `${cap(s.land)}, level` : 'Level'} ${s.level}`; rows.set(k, [...(rows.get(k) ?? []), s.id]); }
  return [...rows].map(([k, ids]) => `${k}: ${spellNames(srd, ids)}`).join('\n');
};

function classTable(c: SrdClass): RuleEntry['table'] {
  const uses = [...new Set(c.levels.flatMap((l) => Object.keys(l.uses)))];
  const top = Math.max(0, ...c.levels.map((l) => l.slots.reduce((n, s, i) => (s ? i + 1 : n), 0)));
  const has = (f: (l: SrdClass['levels'][number]) => unknown) => c.levels.some((l) => f(l));
  const cols: [string, (l: SrdClass['levels'][number]) => number | null][] = [
    ...uses.map((u): [string, (l: SrdClass['levels'][number]) => number | null] => [u, (l) => l.uses[u] ?? 0]),
    ...(has((l) => l.masteries) ? [['Masteries', (l) => l.masteries] as [string, (l: SrdClass['levels'][number]) => number | null]] : []),
    ...(has((l) => l.invocations) ? [['Invocations', (l) => l.invocations] as [string, (l: SrdClass['levels'][number]) => number | null]] : []),
    ...(has((l) => l.cantrips) ? [['Cantrips', (l) => l.cantrips] as [string, (l: SrdClass['levels'][number]) => number | null]] : []),
    ...(has((l) => l.prepared) ? [['Spells', (l) => l.prepared] as [string, (l: SrdClass['levels'][number]) => number | null]] : []),
    ...Array.from({ length: top }, (_, i): [string, (l: SrdClass['levels'][number]) => number | null] => [`${LEVEL_LABEL[i + 1]} slots`, (l) => l.slots[i] ?? 0]),
  ];
  return cols.length ? { head: ['Level', ...cols.map(([h]) => h)], rows: c.levels.map((l) => [String(l.level), ...cols.map(([, f]) => String(f(l) || '–'))]) } : undefined;
}

const classEntry = (srd: Srd, c: SrdClass): RuleEntry => {
  const sub = srd.edition === '2014' ? 'archetype' : 'subclass';
  const m = c.multiclass;
  return {
    id: c.id, name: c.name, line: [`d${c.hitDie} hit die`, casterOf(c) ? 'spells' : '', c.subclasses.map((s) => s.name).join(', ')].filter(Boolean).join(' · '),
    facts: facts(['Hit die', `d${c.hitDie}`], ['Saves', list(c.saves.map(abil), 'and')], ['Armor', c.armor.join(', ') || 'None'], ['Weapons', c.weapons.join(', ')],
      ['Tools', [c.tools.join(', '), toolPick(c.toolChoice)].filter(Boolean).join('; ')], ['Skills', skillPick(c.skillChoice)],
      ['Casts with', c.spellcasting && abil(c.spellcasting.ability)], [cap(sub), `At level ${c.subclassLevel}`],
      ['Multiclass', [m.all.length ? list(m.all.map((a) => `${abil(a)} 13`), 'and') : '', m.any.length ? list(m.any.map((a) => `${abil(a)} 13`)) : ''].filter(Boolean).join('; ')]),
    blocks: [...c.levels.flatMap((l) => [...l.features.map((f) => named(f, l.level)), ...optionBlocks(l.level === 1 ? c.choices : l.choices, l.level)]), ...equipment(c.equipment)],
    table: classTable(c),
  };
};

/** What a species or lineage gives, besides its traits' text. */
const bitFacts = (srd: Srd, s: SpeciesBits & { bonuses: Partial<Record<Ability, number>> }): [string, string | false][] => [
  ['Scores', Object.entries(s.bonuses).map(([a, n]) => `${abil(a as Ability)} ${signed(n!)}`).join(', ')],
  ['Skills', [s.skills.map(skill).join(', '), skillPick(s.skillChoice)].filter(Boolean).join('; ')], ['Training', [s.profs.join(', '), toolPick(s.toolChoice)].filter(Boolean).join('; ')],
  ['Spells', s.spells.length > 0 && spellNames(srd, s.spells)], ['Later spells', (s.laterSpells ?? []).map((x) => `${spellNames(srd, [x.id])} at level ${x.level}`).join(', ')],
  ['Speed', s.speedOverride ? `${s.speedOverride} ft` : ''],
];

function speciesEntry(srd: Srd, s: Srd['species'][number]): RuleEntry {
  return {
    id: s.id, name: s.name, line: [s.size, `${s.speed} ft`, s.subraces.map((x) => x.name.replace(/^[^:]*: /, '')).join(', ')].filter(Boolean).join(' · '),
    facts: facts(['Size', s.size], ['Speed', `${s.speed} ft`], ...bitFacts(srd, { ...s, speedOverride: null }),
      ['More scores', s.bonusChoice && `${s.bonusChoice.choose} others of your choice +${s.bonusChoice.amount}`],
      ['Languages', [s.languages.join(', '), s.languageChoice ? `${s.languageChoice} of your choice` : ''].filter(Boolean).join(' and ')]),
    blocks: [
      ...s.traits.map((t) => named(t)), ...optionBlocks(s.traitChoices),
      ...s.subraces.flatMap((x) => {
        const f = facts(...bitFacts(srd, x)).map(([k, v]) => `${k}: ${v}`).join('\n');
        return [...(f ? [{ head: x.name, text: f }] : []), ...x.traits.map((t) => ({ head: `${x.name} · ${t.name}`, text: t.desc })), ...optionBlocks(x.traitChoices).map((b) => ({ ...b, head: `${x.name} · ${b.head}` }))];
      }),
    ],
  };
}

function featEntries(srd: Srd): RuleEntry[] {
  const level = new Map(srd.levelFeats.map((f) => [f.id, f]));
  return [...srd.feats.filter((f) => !level.has(f.id)), ...srd.levelFeats].map((f) => {
    const l = level.get(f.id);
    const need = l ? [l.minLevel > 1 ? `level ${l.minLevel}` : '', list(l.scoreAny.map((x) => `${abil(x.ability)} ${x.min}`))].filter(Boolean).join(', ') : '';
    return { id: f.id, name: f.name, line: [`${cap(f.type.replace(/-/g, ' '))} feat`, need && `needs ${need}`].filter(Boolean).join(' · '), facts: facts(['Needs', cap(need)], ['Raises', raises(f)]), blocks: [{ text: f.desc }] };
  });
}

const ITEM_GROUP = { weapon: 'Weapons', armor: 'Armor', gear: 'Gear', tool: 'Tools', ammunition: 'Ammunition', focus: 'Spellcasting focuses', pack: 'Packs', magic: 'Magic items' };
const MAGIC_GROUP: Partial<Record<ItemKind, string>> = {
  weapon: 'Magic weapons', ammunition: 'Magic weapons', armor: 'Magic armor and shields', shield: 'Magic armor and shields', potion: 'Potions', scroll: 'Scrolls', ring: 'Rings', rod: 'Rods, staffs and wands', staff: 'Rods, staffs and wands', wand: 'Rods, staffs and wands', wondrous: 'Wondrous items',
};

/** Rarity, attunement, bonuses, charges and picks of a magic item. */
function magicFacts(srd: Srd, g: SrdGear): [string, string | undefined | false][] {
  const x = g.extra ?? {}, m = g.magic ?? {}, ch = x.charges;
  const names = (m.bases ?? []).map((id) => srd.gear.find((y) => y.id === id)?.name.toLowerCase() ?? id);
  return [
    ['Rarity', x.rarity && x.rarity !== 'mundane' && cap(x.rarity)], ['Attunement', x.requiresAttunement && (x.attunementNote ? `Needed, ${x.attunementNote}` : 'Needed')],
    [x.kind === 'armor' ? 'Armor' : x.kind === 'shield' ? 'Shield' : x.kind === 'ammunition' ? 'Ammunition' : 'Weapon', names.length > 12 ? `Any of ${names.length}` : cap(list(names))],
    ['Bonus', x.magicBonus ? `+${x.magicBonus} ${x.kind === 'armor' || x.kind === 'shield' ? 'to AC' : 'to attack and damage rolls'}` : ''],
    ['Gives', (x.modifiers ?? []).map(modText).join(', ')], ['On a hit', (x.onHit ?? []).map(onHitText).join('; ')], [m.pick?.label ?? '', m.pick?.options.map((o) => (o.note ? `${o.name} (${o.note.toLowerCase()})` : o.name)).join(', ')],
    ['Charges', ch ? `${ch.max}${ch.when === 'never' ? '' : `, regains ${ch.regain} at ${ch.when}`}` : m.rollCharges?.replace(/([+-])/, ' $1 ')],
  ];
}

function itemEntries(srd: Srd): RuleEntry[] {
  const order = [...Object.values(ITEM_GROUP), ...new Set(Object.values(MAGIC_GROUP))];
  const gear = new Map(srd.gear.map((g) => [g.id, g]));
  return catalog(srd).map((x): RuleEntry => {
    const g = gear.get(x.id)!;
    const w = srd.weapons.find((y) => y.id === x.id);
    const a = srd.armor.find((y) => y.id === x.id);
    return {
      id: x.id, name: x.name, group: (x.group === 'magic' && MAGIC_GROUP[g.extra!.kind!]) || ITEM_GROUP[x.group], line: [x.detail, x.cost].filter(Boolean).join(' · '),
      facts: facts(['Kind', g.category], ...magicFacts(srd, g), ['Cost', x.cost], ['Weight', x.weight ? `${x.weight} lb` : ''], ['Damage', w && `${w.damage} ${w.damageType.toLowerCase()}${w.versatile ? ` (${w.versatile} two-handed)` : ''}`],
        ['Range', w?.range], ['Properties', w?.properties.join(', ')], ['Mastery', w?.mastery], ['AC', a && x.detail.split(' · ')[1].replace(/ AC$|^AC /, '')],
        ['Strength', a?.strMin ? `${a.strMin} or more` : ''], ['Stealth', a?.stealthDis && 'Disadvantage']),
      blocks: [...(g.desc ? [{ text: g.desc }] : []), ...(g.contents.length ? [{ head: 'Contents', text: g.contents.map((y) => `${y.qty > 1 ? `${y.qty} × ` : ''}${gear.get(y.id)?.name ?? y.id}`).join(', ') }] : [])],
    };
  }).sort((x, y) => order.indexOf(x.group!) - order.indexOf(y.group!));
}

const creature = (m: Monster): RuleEntry => ({
  id: m.id, name: m.name, group: `Challenge ${m.cr}`, line: `${m.size} ${m.type} · CR ${m.cr}`,
  facts: facts(['Kind', [`${m.size} ${m.type}`, m.align].filter(Boolean).join(', ')], ['AC', `${m.ac}${m.acNote ? ` (${m.acNote})` : ''}`], ['HP', `${m.hp} (${m.hd})`], ['Speed', m.speed],
    ['Scores', ABILITIES.map((a, i) => `${a.id.toUpperCase()} ${m.scores[i]} (${signed(modifier(m.scores[i]))})`).join(', ')],
    ['Saves', Object.entries(m.saves ?? {}).map(([a, n]) => `${a.toUpperCase()} ${signed(n!)}`).join(', ')], ['Skills', Object.entries(m.skills ?? {}).map(([s, n]) => `${skill(s)} ${signed(n)}`).join(', ')],
    ['Vulnerable', m.vul], ['Resistant', m.res], ['Immune', [m.imm, m.condImm].filter(Boolean).join('; ')], ['Senses', m.senses], ['Languages', m.languages], ['Challenge', `${m.cr} (${m.xp} XP)`]),
  blocks: ([['', m.traits], ['Action', m.actions], ['Bonus action', m.bonus], ['Reaction', m.reactions], ['Legendary', m.legendary]] as const)
    .flatMap(([k, l]) => (l ?? []).map((b) => ({ head: k ? `${k} · ${b.n}` : b.n, text: b.d }))),
});

/** Everything in one edition's free rules, by kind. */
export function freeSections(edition: Edition): RuleSection[] {
  const srd = BASE_SRD[edition];
  const flat = (l: { name: string; desc: string }[], line = ''): RuleEntry[] => l.map((x) => ({ id: x.name, name: x.name, line, facts: [], blocks: [{ text: x.desc }] }));
  const rules = (r: Record<string, string>, line: string) => flat(Object.entries(r).map(([name, desc]) => ({ name, desc })), line);
  const classNames = (ids: string[]) => ids.map((x) => srd.classes.find((c) => c.id === x)?.name ?? cap(x)).join(', ');
  return [
    { id: 'classes', title: 'Classes', entries: srd.classes.map((c) => classEntry(srd, c)) },
    { id: 'subclasses', title: 'Subclasses', entries: srd.classes.flatMap((c) => c.subclasses.map((s): RuleEntry => ({
      id: s.id, name: s.name, line: `${c.name} · features at ${[...new Set(s.features.map((f) => f.level))].join(', ')}`, facts: [],
      blocks: [...(s.desc ? [{ text: s.desc }] : []), ...s.features.flatMap((f) => [named(f, f.level)]), ...s.choices.flatMap((ch) => optionBlocks([ch], ch.level)),
        ...(s.spells.length ? [{ head: s.expandedList ? 'Added to the spell list' : 'Always prepared spells', text: byLevel(srd, s.spells) }] : [])],
    }))) },
    { id: 'species', title: edition === '2014' ? 'Races' : 'Species', entries: srd.species.map((s) => speciesEntry(srd, s)) },
    { id: 'backgrounds', title: 'Backgrounds', entries: srd.backgrounds.map((b) => ({
      id: b.id, name: b.name, line: b.skills.map(skill).join(', '),
      facts: facts(['Scores', b.abilityOptions.map(abil).join(', ')], ['Skills', b.skills.map(skill).join(', ')], ['Tools', [b.tools.join(', '), toolPick(b.toolChoice)].filter(Boolean).join('; ')],
        ['Languages', b.languageChoice ? `${b.languageChoice} of your choice` : ''], ['Feat', b.feat && `${b.feat.name}${b.feat.note ? ` (${b.feat.note})` : ''}`]),
      blocks: [...(b.feature ? [named(b.feature)] : []), ...equipment(b.equipment)],
    })) },
    { id: 'feats', title: 'Feats', entries: featEntries(srd) },
    { id: 'spells', title: 'Spells', entries: [...srd.spells].sort((a, b) => a.level - b.level || a.name.localeCompare(b.name)).map((s) => ({
      id: s.id, name: s.name, group: s.level ? `Level ${s.level}` : 'Cantrips', line: [spellLine(s, edition), s.concentration ? 'concentration' : '', s.ritual ? 'ritual' : ''].filter(Boolean).join(' · '),
      facts: facts(['Casting time', s.castingTime], ['Range', s.range], ['Components', `${s.components}${s.material ? ` (${s.material})` : ''}`],
        ['Duration', s.concentration ? `Concentration, ${s.duration.replace(/^Concentration,?\s*/i, '')}` : s.duration], ['Classes', classNames(s.classes)]),
      blocks: [{ text: s.desc }, ...(s.higher ? [{ head: s.level === 0 ? 'Cantrip upgrade' : edition === '2024' ? 'Using a higher-level spell slot' : 'At higher levels', text: s.higher }] : [])],
    })) },
    { id: 'invocations', title: 'Eldritch Invocations', entries: freeInvocations(edition).map((x) => ({ id: x.name, name: x.name, line: x.prereq ? `Needs ${x.prereq}` : 'Warlock', facts: facts(['Needs', x.prereq]), blocks: [{ text: x.desc }] })) },
    { id: 'metamagic', title: 'Metamagic', entries: freeMetamagic(edition).map((x): RuleEntry => {
      const cost = x.cost === 'level' ? 'Sorcery points equal to the spell’s level' : `${x.cost} sorcery point${x.cost === 1 ? '' : 's'}`;
      return { id: x.name, name: x.name, line: cost, facts: [['Cost', cost]], blocks: [{ text: x.desc }] };
    }) },
    { id: 'items', title: 'Items', entries: itemEntries(srd) },
    { id: 'weapon-rules', title: 'Weapon rules', entries: [...rules(srd.weaponProperties, 'Weapon property'), ...rules(srd.masteryRules, 'Weapon mastery')] },
    { id: 'creatures', title: 'Creatures', entries: [...freeMonsters(edition)].sort((a, b) => crValue(a.cr) - crValue(b.cr) || a.name.localeCompare(b.name)).map(creature) },
  ].filter((s) => s.entries.length);
}

/** Only the entries whose name has these words; names that start with them come first. */
export function searchSections(sections: RuleSection[], q: string): RuleSection[] {
  const key = q.trim().toLowerCase();
  if (!key) return sections;
  const starts = (e: RuleEntry) => (e.name.toLowerCase().startsWith(key) ? 0 : 1);
  return sections.map((s) => ({ ...s, entries: s.entries.filter((e) => e.name.toLowerCase().includes(key)).sort((a, b) => starts(a) - starts(b)).map((e) => ({ ...e, group: undefined })) })).filter((s) => s.entries.length);
}
