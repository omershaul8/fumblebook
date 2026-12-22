import { defenseTargets, isDefenseTarget } from './defenses';
import { newId } from './character';
import { ABILITIES, SKILLS, weaponKey } from './rules';
import type { Srd } from './srd';
import type { Attack, Character, CoinUnit, Item, ItemKind, ItemModifier } from './types';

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

/** A new inventory item filled in from a rules item (gear, weapon or armor), with every field the rules give. */
export function srdItem(srd: Srd, srdId: string, qty = 1): Omit<Item, 'id'> | null {
  const g = srd.gear.find((x) => x.id === srdId);
  const w = srd.weapons.find((x) => x.id === srdId);
  const a = srd.armor.find((x) => x.id === srdId);
  const name = g?.name ?? w?.name ?? a?.name;
  if (!name) return null;
  return {
    srdId, name, qty, weight: g?.weight ?? w?.weight ?? a?.weight ?? 0, equipped: false, attuned: false,
    kind: g ? kindOf(g.category) : w ? 'weapon' : a?.category === 'Shield' ? 'shield' : 'armor',
    rarity: 'mundane',
    cost: g ? parseCost(g.cost) : null,
    ...(g?.desc && g.book ? { description: g.desc } : {}),
    ...(g?.extra ?? {}),
    ...(a ? { armor: { category: a.category, base: a.base, dex: a.dex, maxDex: a.maxDex, strMin: a.strMin, stealthDis: a.stealthDis } } : {}),
    ...(w ? { weapon: { category: w.category, ranged: w.ranged, damage: w.damage, damageType: w.damageType, versatile: w.versatile ?? '', range: w.range, properties: [...w.properties], mastery: w.mastery } } : {}),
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
  return [item.srdId, item.name].some((n) => n && keys.has(weaponKey(n)));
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
    name: item.magicBonus ? `${item.name} +${item.magicBonus}` : item.name,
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

function masteryKnown(c: Character, item: Item): boolean {
  if (!c.locked) return true;
  const known = c.masteries.split(',').map((m) => weaponKey(m.replace(/\(.*\)/, '')));
  return known.includes(weaponKey(item.name)) || (!!item.srdId && known.includes(weaponKey(item.srdId)));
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
  const same = !item.weapon && !item.armor && item.srdId ? c.items.find((i) => i.srdId === item.srdId && !i.magicBonus && !item.magicBonus) : undefined;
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
export interface CatalogEntry { id: string; name: string; group: CatalogGroup; detail: string; cost: string; weight: number; book?: string }

/** Every rules item for the Add item picker, with a one-line summary. */
export function catalog(srd: Srd): CatalogEntry[] {
  return srd.gear.map((g) => {
    const w = srd.weapons.find((x) => x.id === g.id);
    const a = srd.armor.find((x) => x.id === g.id);
    let group: CatalogGroup = g.contents.length ? 'pack' : /foci/i.test(g.category) ? 'focus' : (kindOf(g.category) === 'shield' ? 'armor' : kindOf(g.category)) as CatalogGroup;
    if (group === ('other' as CatalogGroup)) group = 'gear';
    if (g.extra?.rarity && g.extra.rarity !== 'mundane') group = 'magic';
    let detail = g.extra?.rarity && g.extra.rarity !== 'mundane' ? `${g.category} · ${g.extra.rarity}` : g.category;
    if (w) detail = [`${w.category}${w.ranged ? ' ranged' : ''}`, `${w.damage} ${w.damageType.toLowerCase()}`, w.versatile ? `Versatile (${w.versatile})` : '', w.ranged || w.properties.includes('Thrown') ? w.range : ''].filter(Boolean).join(' · ');
    if (a) detail = a.category === 'Shield' ? `Shield · +${a.base} AC` : `${a.category} · AC ${a.base}${a.dex ? (a.maxDex === null ? ' + DEX' : ` + DEX (max ${a.maxDex})`) : ''}`;
    return { id: g.id, name: g.name, group, detail, cost: g.cost, weight: g.weight, ...(g.book ? { book: g.book } : {}) };
  }).sort((x, y) => x.name.localeCompare(y.name));
}

/** Add a rules item; a pack adds what is inside it. */
export function addSrdItem(c: Character, srd: Srd, srdId: string, qty = 1): Character {
  const pack = srd.gear.find((g) => g.id === srdId && g.contents.length);
  if (pack) return pack.contents.reduce((acc, p) => addSrdItem(acc, srd, p.id, p.qty * qty), c);
  const item = srdItem(srd, srdId, qty);
  return item ? addItem(c, item) : c;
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
    { group: 'Saving throws', options: [{ id: 'saves', label: 'All saving throws' }, ...ab.map((a) => ({ id: `save:${a.id}`, label: `${a.name} save` }))] },
    { group: 'Ability scores', options: ab.map((a) => ({ id: `score:${a.id}`, label: `${a.name} score` })) },
    { group: 'Checks and skills', options: [{ id: 'checks', label: 'All ability checks' }, ...SKILLS.map((k) => ({ id: `skill:${k.id}`, label: k.name }))] },
    { group: 'Attacks and spells', options: [{ id: 'attack', label: 'Attack rolls' }, { id: 'damage', label: 'Damage rolls' }, { id: 'spell-attack', label: 'Spell attack' }, { id: 'spell-dc', label: 'Spell save DC' }] },
    { group: 'Resistances and immunities', options: defenseTargets() },
  ];
}

export const modTargetLabel = (id: string): string =>
  modTargets().flatMap((g) => g.options).find((o) => o.id === id)?.label ?? id;

/** "+1 Armor Class", "Strength score 19". */
export const modText = (m: ItemModifier): string =>
  isDefenseTarget(m.target) ? modTargetLabel(m.target) : m.set ? `${modTargetLabel(m.target)} ${m.amount}` : `${m.amount >= 0 ? '+' : ''}${m.amount} ${modTargetLabel(m.target)}`;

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
