// What depends on the situation when dice are rolled: advantage and disadvantage from items, bonuses that only count
// sometimes ("against spells"), extra damage on a hit and magic ammunition. Pure logic, no React.
import { itemTitle } from './items';
import type { D20Kind, RollEffects } from './dice';
import { modText, onHitText } from './items';
import { modifierSources, weaponKey } from './rules';
import type { Ability, Character, Item, ItemModifier, OnHit } from './types';

/** What is being rolled, for finding what applies to it. */
export interface RollContext { kind: D20Kind | 'damage'; ability?: Ability; skill?: string; attackId?: string; spell?: boolean }

/** Something the player can tick on the roll card. */
export interface RollOption {
  id: string;
  label: string;
  source: string;
  effect?: 'adv' | 'dis';
  /** Added to the d20 test. */
  bonus?: number;
  /** Added to the damage. */
  damageBonus?: number;
  dice?: string;
  /** Damage type of the extra dice. */
  type?: string;
  /** Only on a natural 20. */
  nat20?: boolean;
  /** Ticked to begin with (natural 20 ones: once a 20 is rolled). */
  on: boolean;
  /** What ticking it uses up. */
  cost?: { itemId: string; charges?: number; qty?: number };
  /** A switch on the item itself, remembered between rolls. */
  lasting?: { itemId: string };
  group?: string;
}

/** Does a bonus target ("saves", "save:dex", "skill:stealth"…) apply to this roll? */
function applies(target: string, x: RollContext): boolean {
  const check = x.kind === 'check' || x.kind === 'initiative';
  switch (target) {
    case 'attack': return x.kind === 'attack';
    case 'spell-attack': return x.kind === 'attack' && !!x.spell;
    case 'damage': return (x.kind === 'attack' || x.kind === 'damage') && !!x.attackId;
    case 'saves': return x.kind === 'save';
    case 'checks': return check;
    case 'initiative': return x.kind === 'initiative';
    default: {
      const [what, which] = target.split(':');
      return what === 'save' ? x.kind === 'save' && which === x.ability : what === 'check' ? check && which === x.ability : what === 'skill' ? x.kind === 'check' && which === x.skill : false;
    }
  }
}

const NEEDS_AMMO: [RegExp, RegExp][] = [[/crossbow/, /bolt/], [/bow/, /arrow/], [/sling/, /sling/], [/blowgun/, /needle/], [/pistol|musket/, /firearm/]];
/** Can this weapon shoot this ammunition? Ammunition of an unknown kind goes with any weapon that needs some. */
function shoots(weapon: Item, ammo: Item): boolean {
  if (!weapon.weapon?.properties.includes('Ammunition')) return false;
  const w = weaponKey(weapon.baseId ?? weapon.srdId ?? weapon.name), a = `${ammo.baseId ?? ''} ${ammo.srdId ?? ''} ${ammo.name}`.toLowerCase();
  const known = NEEDS_AMMO.some(([, x]) => x.test(a));
  const need = NEEDS_AMMO.find(([x]) => x.test(w))?.[1];
  return !known || !need || need.test(a);
}

const attunedIfNeeded = (i: Item) => !i.requiresAttunement || i.attuned;

/** Everything items do to this roll: `notes` count by themselves, `options` are for the player to tick. */
export function rollSituations(c: Character, x: RollContext): { notes: RollEffects['notes']; options: RollOption[] } {
  const notes: RollEffects['notes'] = [];
  const options: RollOption[] = [];
  const attack = x.attackId ? c.attacks.find((a) => a.id === x.attackId) : undefined;
  const weapon = attack?.itemId ? c.items.find((i) => i.id === attack.itemId) : undefined;

  modifierSources(c).forEach((src, i) => src.modifiers!.forEach((m, j) => {
    const side = /^(adv|dis):(.+)$/.exec(m.target);
    if (!side && !m.when) return;
    if (m.with === 'this' && src !== weapon) return;
    if (m.with === 'other' && (!attack || src === weapon)) return;
    if (!applies(side ? side[2] : m.target, x)) return;
    if (side && !m.when) { notes.push({ text: `${src.name}: ${side[1] === 'adv' ? 'advantage' : 'disadvantage'}`, effect: side[1] as 'adv' | 'dis' }); return; }
    const damage = m.target === 'damage';
    options.push({
      id: `m${i}.${j}`, source: src.name, on: false, ...(side ? { effect: side[1] as 'adv' | 'dis' } : damage ? { damageBonus: m.amount } : { bonus: m.amount }),
      label: `${side ? (side[1] === 'adv' ? 'Advantage' : 'Disadvantage') : `${m.amount < 0 ? '' : '+'}${m.amount}${damage ? ' damage' : ''}`} ${m.when}`,
    });
  }));

  // Armor that is noisy: disadvantage on Dexterity (Stealth) checks.
  if (x.skill === 'stealth') for (const a of c.items) if (a.equipped && a.armor?.stealthDis) notes.push({ text: `${a.name}: disadvantage on Stealth`, effect: 'dis' });

  if (attack && (x.kind === 'attack' || x.kind === 'damage')) {
    const add = (it: Item, list: OnHit[] | undefined, uses?: RollOption['cost']) => list?.forEach((o, k) => options.push({
      id: `h${it.id}.${k}`, source: it.name, label: onHitText(o), dice: o.dice, type: o.dice ? o.type || attack.damageType : undefined, ...(o.bonus ? { bonus: o.bonus, damageBonus: o.bonus } : {}),
      nat20: o.auto === 'nat20' || undefined, on: o.auto === 'always' || (o.auto === 'nat20' && !o.ask) || (!!o.lasting && !!it.lit),
      cost: uses ?? (o.charges && it.charges ? { itemId: it.id, charges: o.charges } : undefined), ...(o.lasting ? { lasting: { itemId: it.id } } : {}), ...(o.group ? { group: `${it.id}.${o.group}` } : {}),
    }));
    if (weapon && attunedIfNeeded(weapon)) add(weapon, weapon.onHit);
    for (const it of c.items) {
      if (it === weapon) continue;
      if (it.kind === 'ammunition') {
        if (!weapon || !shoots(weapon, it) || it.qty < 1) continue;
        if (it.magicBonus) options.push({ id: `a${it.id}`, source: itemTitle(it), label: `+${it.magicBonus} to hit and damage`, bonus: it.magicBonus, damageBonus: it.magicBonus, on: false, cost: { itemId: it.id, qty: 1 }, group: 'ammo' });
        add(it, it.onHit?.map((o) => ({ ...o, group: 'ammo' })), { itemId: it.id, qty: 1 });
      } else if (!it.weapon && it.equipped && attunedIfNeeded(it)) add(it, it.onHit);
    }
    // Every pick of magic ammunition is one piece shot, whatever item it comes from.
    for (const o of options) if (o.group?.endsWith('.ammo')) o.group = 'ammo';
  }
  return { notes, options };
}

/** Is there enough left to pay for an option? */
export function canPay(c: Character, o: RollOption): boolean {
  const it = o.cost && c.items.find((i) => i.id === o.cost!.itemId);
  if (!o.cost) return true;
  return !!it && (o.cost.qty ? it.qty >= o.cost.qty : !!it.charges && it.charges.max - it.charges.used >= (o.cost.charges ?? 0));
}

/** Pay for an option, or (`back`) take the payment back; also flips a lasting switch. Changes `d`. */
export function settle(d: Character, o: RollOption, back = false): void {
  const it = d.items.find((i) => i.id === (o.cost?.itemId ?? o.lasting?.itemId));
  if (!it) return;
  if (o.lasting) it.lit = !back;
  if (o.cost?.qty) it.qty = Math.max(0, it.qty + (back ? 1 : -1) * o.cost.qty);
  if (o.cost?.charges && it.charges) it.charges = { ...it.charges, used: Math.min(it.charges.max, Math.max(0, it.charges.used + (back ? -1 : 1) * o.cost.charges)) };
}

/** Extra dice that count on every hit right now ("1d6 cold"), for the damage shown on the Combat page. */
export function steadyExtra(c: Character, attackId: string): string {
  return rollSituations(c, { kind: 'damage', attackId }).options.filter((o) => o.on && !o.nat20 && o.dice).map((o) => `${o.dice} ${o.type}`).join(' + ');
}

/** What changes your Armor Class or attacks against you in some situations, for the AC breakdown. */
export const acSituations = (c: Character): string[] =>
  modifierSources(c).flatMap((s) => s.modifiers!.filter((m: ItemModifier) => (m.target === 'ac' && m.when) || m.target === 'dis:attacked' || m.target === 'adv:attacked')
    .map((m) => `${s.name}: ${m.target === 'ac' ? `${m.amount < 0 ? '' : '+'}${m.amount} AC ${m.when}` : modText(m).replace(/^Attacks/, 'attacks')}`));
