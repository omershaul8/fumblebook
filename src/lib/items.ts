import { defenseTargets, isDefenseTarget } from './defenses';
import { newId } from './character';
import { ABILITIES, fitHp, SKILLS, weaponKey } from './rules';
import type { Srd } from './srd';
import type { Ability, Attack, Character, CoinUnit, Item, ItemKind, ItemModifier, OnHit } from './types';

/** The name with its magic bonus, once: "Longsword +1", but "Ammunition +1" stays as it is. */
export const itemTitle = (it: { name: string; magicBonus?: number }): string =>
  (it.magicBonus && !it.name.includes(`+${it.magicBonus}`) ? `${it.name} +${it.magicBonus}` : it.name);

/** "25 GP" → { amount: 25, unit: 'gp' }. */
export function parseCost(s: string): Item['cost'] {
  const m = /^\s*([\d,.]+)\s*(cp|sp|ep|gp|pp)\s*$/i.exec(s);
  return m ? { amount: Number(m[1].replace(/,/g, '')), unit: m[2].toLowerCase() as CoinUnit } : null;
}

function kindOf(category: string): ItemKind {
  if (/weapon/i.test(category)) return 'weapon';
  if (/shield/i.test(category)) return 'shield';
  if (/armor/i.test(category)) return 'armor';
  if (/tool|instrument|gaming/i.test(category)) return 'tool';
  if (/ammunition/i.test(category)) return 'ammunition';
  return 'gear';
}

/** What is picked when a magic item is added: which weapon or armor it is, and a damage type or the like. */
export interface ItemPick { base?: string; option?: string }

/** The questions a magic item asks before it can be added; none for most items. */
export function itemQuestions(srd: Srd, srdId: string): { key: keyof ItemPick; label: string; options: { id: string; name: string }[] }[] {
  const g = srd.gear.find((x) => x.id === srdId);
  const bases = g?.magic?.bases ?? [], pick = g?.magic?.pick;
  const label = g?.extra?.kind === 'ammunition' ? 'Which ammunition?' : g?.extra?.kind === 'armor' ? 'Which armor?' : 'Which weapon?';
  return [
    ...(bases.length > 1 ? [{ key: 'base' as const, label, options: bases.map((id) => ({ id, name: srd.gear.find((x) => x.id === id)?.name ?? id })).sort((x, y) => x.name.localeCompare(y.name)) }] : []),
    ...(pick ? [{ key: 'option' as const, label: pick.label, options: pick.options.map((o) => ({ id: o.name, name: o.note ? `${o.name} (${o.note.toLowerCase()})` : o.name })) }] : []),
  ];
}

/** A new inventory item filled in from a rules item (gear, weapon or armor), with every field the rules give. */
export function srdItem(srd: Srd, srdId: string, qty = 1, pick: ItemPick = {}): Omit<Item, 'id'> | null {
  const g = srd.gear.find((x) => x.id === srdId);
  const magic = g?.magic;
  const baseId = pick.base ?? (magic?.bases?.length === 1 ? magic.bases[0] : undefined);
  const w = srd.weapons.find((x) => x.id === (baseId ?? srdId));
  const a = srd.armor.find((x) => x.id === (baseId ?? srdId));
  const base = baseId ? srd.gear.find((x) => x.id === baseId) : undefined;
  let name = g?.name ?? w?.name ?? a?.name;
  if (!name) return null;
  const chosen = magic?.pick?.options.find((o) => o.name === pick.option);
  if (magic?.plainName && base) name = base.name;
  else {
    const notes = [magic && (magic.bases?.length ?? 0) > 1 ? base?.name : '', chosen?.name].filter(Boolean);
    if (notes.length) name = `${name} (${notes.join(', ')})`;
  }
  const modifiers = [...(g?.extra?.modifiers ?? []), ...(chosen?.modifiers ?? [])];
  const twist = magic?.weapon;
  return {
    srdId, name, qty, weight: (base && g?.extra?.kind !== 'ammunition' ? base.weight : g?.weight) ?? w?.weight ?? a?.weight ?? 0, equipped: false, attuned: false,
    kind: g ? kindOf(g.category) : w ? 'weapon' : a?.category === 'Shield' ? 'shield' : 'armor',
    rarity: 'mundane',
    cost: g ? parseCost(g.cost) : null,
    ...(g?.desc && g.book ? { description: g.desc } : {}),
    ...(baseId ? { baseId } : {}),
    ...(g?.extra ?? {}),
    ...(g?.extra?.charges ? { charges: { ...g.extra.charges } } : {}),
    ...(modifiers.length ? { modifiers } : {}), ...(magic || g?.extra ? { situated: true } : {}),
    ...(a ? { armor: { category: a.category, base: a.base, dex: a.dex, maxDex: a.maxDex, strMin: a.strMin, stealthDis: a.stealthDis, ...magic?.armor } } : {}),
    ...(w ? { weapon: { category: w.category, ranged: w.ranged, damage: w.damage, damageType: twist?.damageType ?? w.damageType, versatile: w.versatile ?? '', range: twist?.range ?? w.range, properties: [...w.properties, ...(twist?.addProperties ?? [])], mastery: w.mastery } } : {}),
  };
}

/** Is the character proficient with this weapon? Hand-made sheets: yes (the player decides). */
export function weaponProficient(c: Character, item: Item): boolean {
  const w = item.weapon;
  if (!w) return false;
  if (!c.locked || !c.profSources) return true;
  const keys = new Set(Object.keys(c.profSources).filter((k) => k.startsWith('weapon:')).map((k) => weaponKey(k.slice(7))));
  if (w.category === 'Simple' && keys.has('simple-weapon')) return true;
  if (w.category === 'Martial' && keys.has('martial-weapon')) return true;
  // The rules let shortsword training stand in for a Sun Blade.
  return [item.baseId, item.srdId, item.name, item.srdId === 'sun-blade' ? 'shortsword' : ''].some((n) => n && keys.has(weaponKey(n)));
}

/** The attack an inventory weapon gives, or null for an item that is not a weapon. */
export function itemAttack(c: Character, item: Item, prev?: Attack): Attack | null {
  const w = item.weapon;
  if (!w) return null;
  const finesse = w.properties.includes('Finesse');
  const str = c.abilities.str;
  const dex = c.abilities.dex;
  // Finesse lets the player pick STR or DEX; keep their pick, otherwise use the better one.
  const ability = w.ranged ? 'dex'
    : finesse ? (prev && (prev.ability === 'str' || prev.ability === 'dex') ? prev.ability : dex > str ? 'dex' : 'str')
    : 'str';
  return {
    id: prev?.id ?? newId(),
    itemId: item.id,
    name: itemTitle(item),
    ability,
    // Created characters: from their proficiencies. Hand-made sheets: the player's tick.
    proficient: c.locked ? weaponProficient(c, item) : prev?.proficient ?? true,
    bonus: item.magicBonus ?? 0,
    damage: w.damage,
    damageType: w.damageType.toLowerCase(),
    range: w.range,
    properties: w.properties.join(', '),
    // 2024: mastery only applies to weapons the character has chosen.
    mastery: c.edition === '2024' && w.mastery && masteryKnown(c, item) ? w.mastery : '',
  };
}

export function masteryKnown(c: Character, item: Item): boolean {
  if (!c.locked) return true;
  const known = c.masteries.split(',').map((m) => weaponKey(m.replace(/\(.*\)/, '')));
  return [item.baseId, item.srdId, item.name].some((n) => n && known.includes(weaponKey(n)));
}

/** Add, update or remove the attack linked to an item, after the item was added, changed or removed. */
export function syncItemAttack(c: Character, itemId: string): Character {
  const item = c.items.find((i) => i.id === itemId);
  const prev = c.attacks.find((a) => a.itemId === itemId);
  const next = item ? itemAttack(c, item, prev) : null;
  let attacks = c.attacks.filter((a) => a.itemId !== itemId);
  if (next) {
    const at = prev ? c.attacks.indexOf(prev) : attacks.length;
    attacks = [...attacks.slice(0, at), next, ...attacks.slice(at)];
  }
  return { ...c, attacks };
}

/** Add an item (merging into an existing stack of the same rules item) and its attack. */
export function addItem(c: Character, item: Omit<Item, 'id'> & { id?: string }): Character {
  const same = !item.weapon && !item.armor && item.srdId
    ? c.items.find((i) => i.srdId === item.srdId && (i.magicBonus ?? 0) === (item.magicBonus ?? 0) && (i.baseId ?? '') === (item.baseId ?? '') && (!item.rarity || item.rarity === 'mundane' || (i.name === item.name && !item.charges && !item.requiresAttunement)))
    : undefined;
  if (same) return { ...c, items: c.items.map((i) => (i === same ? { ...i, qty: i.qty + item.qty } : i)) };
  const full: Item = { ...item, id: item.id ?? newId() };
  return syncItemAttack({ ...c, items: [...c.items, full] }, full.id);
}

export function updateItem(c: Character, item: Item): Character {
  return syncItemAttack({ ...c, items: c.items.map((i) => (i.id === item.id ? item : i)) }, item.id);
}

export function removeItem(c: Character, itemId: string): Character {
  return syncItemAttack({ ...c, items: c.items.filter((i) => i.id !== itemId) }, itemId);
}

/** Use charges (negative to regain); clamped to 0..max. */
export function useCharges(item: Item, n = 1): Item {
  if (!item.charges) return item;
  const used = Math.min(item.charges.max, Math.max(0, item.charges.used + n));
  return { ...item, charges: { ...item.charges, used } };
}

export type CatalogGroup = 'magic' | 'weapon' | 'armor' | 'gear' | 'tool' | 'ammunition' | 'focus' | 'pack';
export interface CatalogEntry { id: string; name: string; group: CatalogGroup; detail: string; cost: string; weight: number; book?: string;
  /** Magic items: what kind it is, and other words that find it ("longsword" finds Weapon +1). */
  kind?: ItemKind; also?: string }

/** Every rules item for the Add item picker, with a one-line summary. */
export function catalog(srd: Srd): CatalogEntry[] {
  const names = new Map(srd.gear.map((g) => [g.id, g]));
  return srd.gear.map((g) => {
    const w = srd.weapons.find((x) => x.id === g.id);
    const a = srd.armor.find((x) => x.id === g.id);
    let group: CatalogGroup = g.contents.length ? 'pack' : /foci/i.test(g.category) ? 'focus' : (kindOf(g.category) === 'shield' ? 'armor' : kindOf(g.category)) as CatalogGroup;
    if (group === ('other' as CatalogGroup)) group = 'gear';
    if (g.extra?.rarity && g.extra.rarity !== 'mundane') group = 'magic';
    const magic = group === 'magic';
    let detail = magic ? [g.category, g.extra!.rarity, g.extra!.requiresAttunement ? 'attunement' : ''].filter(Boolean).join(' · ') : g.category;
    if (w) detail = [`${w.category}${w.ranged ? ' ranged' : ''}`, `${w.damage} ${w.damageType.toLowerCase()}`, w.versatile ? `Versatile (${w.versatile})` : '', w.ranged || w.properties.includes('Thrown') ? w.range : ''].filter(Boolean).join(' · ');
    if (a) detail = a.category === 'Shield' ? `Shield · +${a.base} AC` : `${a.category} · AC ${a.base}${a.dex ? (a.maxDex === null ? ' + DEX' : ` + DEX (max ${a.maxDex})`) : ''}`;
    return { id: g.id, name: g.name, group, detail, cost: g.cost, weight: g.magic?.bases?.length === 1 && !g.weight ? names.get(g.magic.bases[0])?.weight ?? 0 : g.weight, ...(g.book ? { book: g.book } : {}),
      ...(magic ? { kind: g.extra!.kind, also: [...(g.magic?.bases ?? []).map((b) => names.get(b)?.name ?? ''), ...(g.magic?.pick?.options ?? []).map((o) => o.name)].join(' ') } : {}) };
  }).sort((x, y) => x.name.localeCompare(y.name));
}

/** Add a rules item; a pack adds what is inside it. */
export function addSrdItem(c: Character, srd: Srd, srdId: string, qty = 1, pick?: ItemPick): Character {
  const pack = srd.gear.find((g) => g.id === srdId && g.contents.length);
  if (pack) return pack.contents.reduce((acc, p) => addSrdItem(acc, srd, p.id, p.qty * qty), c);
  const item = srdItem(srd, srdId, qty, pick);
  return item ? addItem(c, item) : c;
}

/** Whether a manual or tome was read: its score bonus is a feature, so it stays when the book is gone. */
export const studied = (c: Character, item: Item) => c.features.find((f) => f.source === STUDY_SOURCE && f.name === item.name);
const STUDY_SOURCE = 'Magic item';

/** Read a manual or tome (+2 to its score for good), or take that back. */
export function toggleStudy(c: Character, item: Item, ability: Ability, text: string): Character {
  const old = studied(c, item);
  const features = old ? c.features.filter((f) => f !== old) : [...c.features, {
    id: newId(), name: item.name, source: STUDY_SOURCE, description: text, usesMax: 0, usesUsed: 0, recharge: 'long' as const, modifiers: [{ target: `score:${ability}`, amount: 2 }],
  }];
  return fitHp({ ...c, features });
}

/** Fields that only make sense for some kinds of item. */
export const kindHas = (kind: ItemKind | undefined) => ({
  weapon: kind === 'weapon',
  armor: kind === 'armor' || kind === 'shield',
  charges: kind === 'wand' || kind === 'staff' || kind === 'rod' || kind === 'ring' || kind === 'wondrous' || kind === 'weapon' || kind === 'other',
});

/** Everything an item bonus can change, grouped for the picker. */
export function modTargets(): { group: string; options: { id: string; label: string }[] }[] {
  const ab = ABILITIES.map((a) => ({ id: a.id, name: a.name }));
  return [
    { group: 'Defense and movement', options: [{ id: 'ac', label: 'Armor Class' }, { id: 'initiative', label: 'Initiative' }, { id: 'speed', label: 'Speed' }] },
    { group: 'Proficiency', options: [{ id: 'prof', label: 'Proficiency bonus' }] },
    { group: 'Hit points', options: [{ id: 'hp-level', label: 'Max HP per level' }] },
    { group: 'Saving throws', options: [{ id: 'saves', label: 'All saving throws' }, ...ab.map((a) => ({ id: `save:${a.id}`, label: `${a.name} save` }))] },
    { group: 'Ability scores', options: ab.map((a) => ({ id: `score:${a.id}`, label: `${a.name} score` })) },
    { group: 'Checks and skills', options: [{ id: 'checks', label: 'All ability checks' }, ...ab.map((a) => ({ id: `check:${a.id}`, label: `${a.name} checks` })), ...SKILLS.map((k) => ({ id: `skill:${k.id}`, label: k.name }))] },
    { group: 'Attacks and spells', options: [{ id: 'attack', label: 'Attack rolls' }, { id: 'damage', label: 'Damage rolls' }, { id: 'spell-attack', label: 'Spell attack' }, { id: 'spell-dc', label: 'Spell save DC' }] },
    { group: 'Resistances and immunities', options: defenseTargets() },
    ...(['adv', 'dis'] as const).map((side) => {
      const word = side === 'adv' ? 'Advantage' : 'Disadvantage';
      return { group: word, options: [
        { id: `${side}:attack`, label: `${word} on attack rolls` }, { id: `${side}:saves`, label: `${word} on all saving throws` }, { id: `${side}:checks`, label: `${word} on all ability checks` },
        { id: `${side}:initiative`, label: `${word} on initiative` }, ...ab.map((a) => ({ id: `${side}:save:${a.id}`, label: `${word} on ${a.name} saves` })),
        ...ab.map((a) => ({ id: `${side}:check:${a.id}`, label: `${word} on ${a.name} checks` })), ...SKILLS.map((k) => ({ id: `${side}:skill:${k.id}`, label: `${word} on ${k.name}` })),
        ...(side === 'dis' ? [{ id: 'dis:attacked', label: 'Attacks against you have disadvantage' }] : []),
      ] };
    }),
  ];
}

/** Targets without an amount: resistances and the like, advantage and disadvantage. */
export const hasNoAmount = (target: string) => isDefenseTarget(target) || /^(adv|dis):/.test(target);

export const modTargetLabel = (id: string): string =>
  modTargets().flatMap((g) => g.options).find((o) => o.id === id)?.label ?? id;

const IF_TEXT = { unarmored: 'without armor or shield', 'giant-strength': 'with giant strength items' };

/** "+1 Armor Class", "Strength score 19". */
export function modText(m: ItemModifier): string {
  const label = modTargetLabel(m.target);
  const when = `${m.with === 'other' ? ' with other weapons' : m.with === 'this' ? ' with it' : ''}${m.when ? ` ${m.when}` : ''}`;
  if (hasNoAmount(m.target)) return `${label}${when}`;
  if (m.set) return m.target === 'ac' ? `Armor Class ${m.amount} + DEX without armor` : m.target === 'speed' ? `Speed at least ${m.amount} ft` : `${label} ${m.amount}`;
  const more = [m.max ? `max ${m.max}` : '', m.if ? IF_TEXT[m.if] : '', m.weapons ? `with ${m.weapons.map((w) => `${w}s`).join(' and ')}` : ''].filter(Boolean).join(', ');
  return `${m.amount >= 0 ? '+' : ''}${m.amount} ${label}${more ? ` (${more})` : ''}${when}`;
}

/** "2d6 fire", "2 to hit and damage", without a plus sign. */
export const onHitWhat = (o: OnHit): string =>
  [o.dice ? `${o.dice} ${o.type || 'damage'}` : '', o.bonus ? `${o.bonus} to hit and damage` : ''].filter(Boolean).join(', ');
/** "+2d6 fire while the blade is ablaze". */
export const onHitText = (o: OnHit): string =>
  `+${onHitWhat(o)}${o.auto === 'nat20' ? ' on a natural 20' : ''}${o.when ? `${o.auto === 'nat20' ? ',' : ''} ${o.when}` : ''}${o.charges ? ` for ${o.charges} charge${o.charges === 1 ? '' : 's'}` : ''}`;

/** Give an item from before v1.121 the advantage, situations and extra damage its rules item has now. */
export function situate(srd: Srd, it: Item): Item {
  const extra = it.srdId && !it.situated ? srd.gear.find((g) => g.id === it.srdId)?.extra : undefined;
  const mods = (extra?.modifiers ?? []).filter((m) => (m.when || hasNoAmount(m.target)) && !isDefenseTarget(m.target));
  if (!extra || (!mods.length && !extra.onHit)) return it;
  return { ...it, situated: true, ...(mods.length ? { modifiers: [...(it.modifiers ?? []), ...mods] } : {}), ...(extra.onHit && !it.onHit ? { onHit: extra.onHit } : {}) };
}

/** Kinds of item you wear or wield, so "equipped" means something. */
const EQUIP_KINDS = new Set<string>(['weapon', 'armor', 'shield', 'ring', 'rod', 'staff', 'wand', 'wondrous', 'other']);

/**
 * Whether the Bag shows an "equipped" box for this item: things you wear or wield, items with bonuses or attunement,
 * old items with no kind, and anything already marked equipped (so it can be cleared).
 */
export function canEquip(it: Item): boolean {
  if (it.equipped || !it.kind) return true;
  if (it.weapon || it.armor || it.requiresAttunement || (it.modifiers?.length ?? 0) > 0) return true;
  return EQUIP_KINDS.has(it.kind);
}
