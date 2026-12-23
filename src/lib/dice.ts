// Dice: parsing "2d6+3", d20 tests with advantage/disadvantage, what conditions and exhaustion do to a roll, critical
// damage, and the per-character roll log. Pure logic, no React.
import { newId } from './character';
import type { Ability, Character, Edition } from './types';

export type Rng = () => number;
export type RollMode = 'normal' | 'adv' | 'dis';
export type D20Kind = 'check' | 'save' | 'attack' | 'initiative';

export const rollDie = (sides: number, rng: Rng = Math.random): number => 1 + Math.floor(rng() * sides);

export interface DiceTerm { count: number; sides: number; sign: 1 | -1 }
export interface DiceExpr { terms: DiceTerm[]; flat: number }

/** "2d6 + 1d4 - 1" → dice terms and a flat number. Unknown bits are ignored. */
export function parseDice(expr: string): DiceExpr {
  const out: DiceExpr = { terms: [], flat: 0 };
  const parts = expr.replace(/\s+/g, '').toLowerCase().match(/[+-]?[^+-]+/g) ?? [];
  for (const p of parts) {
    const sign = p.startsWith('-') ? -1 : 1;
    const body = p.replace(/^[+-]/, '');
    const m = body.match(/^(\d*)d(\d+)$/);
    if (m) out.terms.push({ count: Number(m[1] || 1), sides: Number(m[2]), sign });
    else if (/^\d+$/.test(body)) out.flat += sign * Number(body);
  }
  return out;
}

/** How a critical hit adds damage: the rules roll every die twice, a common house rule adds each die's highest number. */
export type CritRule = 'double' | 'max';

/** `max`: what a critical hit added without rolling (the dice's highest numbers). */
export interface DiceRoll { dice: { sides: number; value: number; sign: 1 | -1 }[]; flat: number; max?: number; total: number }

const highest = (e: DiceExpr): number => e.terms.reduce((n, t) => n + t.sign * t.count * t.sides, 0);

/** Roll an expression; a critical hit rolls every damage die twice, or adds the dice's maximum. */
export function rollDice(expr: string | DiceExpr, opts: { crit?: CritRule | false; rng?: Rng } = {}): DiceRoll {
  const e = typeof expr === 'string' ? parseDice(expr) : expr;
  const dice: DiceRoll['dice'] = [];
  for (const t of e.terms) for (let i = 0; i < t.count * (opts.crit === 'double' ? 2 : 1); i++) dice.push({ sides: t.sides, value: rollDie(t.sides, opts.rng), sign: t.sign });
  const total = dice.reduce((n, d) => n + d.sign * d.value, 0) + e.flat;
  const max = opts.crit === 'max' ? highest(e) : 0;
  return { dice, flat: e.flat, ...(max ? { max } : {}), total: total + max };
}

export const diceText = (e: DiceExpr): string =>
  [...e.terms.map((t, i) => `${t.sign < 0 ? '−' : i ? '+' : ''}${t.count}d${t.sides}`), e.flat ? `${e.flat > 0 && e.terms.length ? '+' : ''}${e.flat}` : ''].join('').replace(/\+/g, ' + ').replace(/−/g, ' − ').trim() || '0';

/** Critical damage text: the dice doubled, "1d8+3" → "2d8 + 3", or with their maximum, "8 + 1d8 + 3". */
export const critText = (expr: string, rule: CritRule = 'double'): string => {
  const e = parseDice(expr);
  if (rule === 'max') return e.terms.length ? `${highest(e)} + ${diceText(e)}` : diceText(e);
  return diceText({ ...e, terms: e.terms.map((t) => ({ ...t, count: t.count * 2 })) });
};

export interface D20Result { rolls: number[]; kept: number; bonus: number; total: number; mode: RollMode }

/** A d20 test from existing dice: advantage keeps the higher of two, disadvantage the lower. */
export function d20From(rolls: number[], bonus: number, mode: RollMode): D20Result {
  const used = mode === 'normal' ? rolls.slice(0, 1) : rolls.slice(0, 2);
  const kept = mode === 'adv' ? Math.max(...used) : mode === 'dis' ? Math.min(...used) : used[0];
  return { rolls, kept, bonus, total: kept + bonus, mode };
}

export function rollD20(bonus: number, mode: RollMode, rng: Rng = Math.random): D20Result {
  const rolls = [rollDie(20, rng)];
  if (mode !== 'normal') rolls.push(rollDie(20, rng));
  return d20From(rolls, bonus, mode);
}

export interface RollEffects { mode: RollMode; penalty: number; notes: { text: string; effect: 'adv' | 'dis' | 'penalty' | 'info' }[] }

/**
 * What the character's conditions and exhaustion do to a d20 test. Advantage and disadvantage cancel out.
 * Effects that depend on the situation (seeing the source of fear, being within 5 ft) are noted but still applied,
 * since the player can switch the mode on the result card. `advantage`: another reason for advantage, such as Innate Sorcery.
 * `more`: advantage and disadvantage from items.
 */
export function rollEffects(c: Pick<Character, 'conditions' | 'exhaustion'> & { edition: Edition }, kind: D20Kind, ability?: Ability, advantage?: string, more: RollEffects['notes'] = []): RollEffects {
  const notes: RollEffects['notes'] = [...(advantage ? [{ text: advantage, effect: 'adv' as const }] : []), ...more];
  const has = (k: string) => c.conditions.includes(k);
  const check = kind === 'check' || kind === 'initiative';
  if (has('Poisoned') && (kind === 'attack' || check)) notes.push({ text: `Poisoned: disadvantage on ${kind === 'attack' ? 'attack rolls' : 'ability checks'}`, effect: 'dis' });
  if (has('Frightened') && (kind === 'attack' || check)) notes.push({ text: `Frightened: disadvantage while you can see the source of your fear`, effect: 'dis' });
  if (kind === 'attack') {
    if (has('Blinded')) notes.push({ text: 'Blinded: disadvantage on attack rolls', effect: 'dis' });
    if (has('Prone')) notes.push({ text: 'Prone: disadvantage on attack rolls', effect: 'dis' });
    if (has('Restrained')) notes.push({ text: 'Restrained: disadvantage on attack rolls', effect: 'dis' });
    if (has('Invisible')) notes.push({ text: 'Invisible: advantage on attack rolls', effect: 'adv' });
  }
  if (kind === 'initiative' && c.edition === '2024') {
    if (has('Invisible')) notes.push({ text: 'Invisible: advantage on initiative', effect: 'adv' });
    if (has('Incapacitated')) notes.push({ text: 'Incapacitated: disadvantage on initiative', effect: 'dis' });
  }
  if (kind === 'save') {
    if (has('Restrained') && ability === 'dex') notes.push({ text: 'Restrained: disadvantage on Dexterity saves', effect: 'dis' });
    const out = ['Paralyzed', 'Stunned', 'Petrified', 'Unconscious'].find(has);
    if (out && (ability === 'str' || ability === 'dex')) notes.push({ text: `${out}: you automatically fail Strength and Dexterity saves`, effect: 'info' });
  }
  if (check) {
    if (has('Blinded')) notes.push({ text: 'Blinded: checks that need sight fail', effect: 'info' });
    if (has('Deafened')) notes.push({ text: 'Deafened: checks that need hearing fail', effect: 'info' });
  }
  let penalty = 0;
  if (c.exhaustion > 0 && c.exhaustion < 6) {
    if (c.edition === '2024') {
      penalty = -2 * c.exhaustion;
      notes.push({ text: `Exhaustion ${c.exhaustion}: ${penalty} to d20 tests`, effect: 'penalty' });
    } else {
      if (check) notes.push({ text: 'Exhaustion: disadvantage on ability checks', effect: 'dis' });
      if (c.exhaustion >= 3 && (kind === 'attack' || kind === 'save')) notes.push({ text: `Exhaustion ${c.exhaustion}: disadvantage on ${kind === 'save' ? 'saving throws' : 'attack rolls'}`, effect: 'dis' });
    }
  }
  return { mode: modeOf(notes), penalty, notes };
}

/** Any advantage and any disadvantage cancel out. */
export function modeOf(notes: { effect?: string }[]): RollMode {
  const adv = notes.some((n) => n.effect === 'adv'), dis = notes.some((n) => n.effect === 'dis');
  return adv === dis ? 'normal' : adv ? 'adv' : 'dis';
}

// ---------- roll log ----------

export interface LogEntry { id: string; at: number; label: string; total: number; detail: string; crit?: boolean; fumble?: boolean }
export const LOG_MAX = 50;

/** Add (or, with the same id, replace) a log entry; newest first, at most 50. */
export function addToLog(log: LogEntry[] | undefined, e: Omit<LogEntry, 'id' | 'at'> & { id?: string; at?: number }): LogEntry[] {
  const entry: LogEntry = { ...e, id: e.id ?? newId(), at: e.at ?? Date.now() };
  return [entry, ...(log ?? []).filter((x) => x.id !== entry.id)].slice(0, LOG_MAX);
}

export function d20Detail(r: D20Result): string {
  const sign = r.bonus < 0 ? '−' : '+';
  const die = r.mode === 'normal' ? `${r.kept}` : `${r.mode === 'adv' ? 'adv' : 'dis'} ${r.rolls.slice(0, 2).join('/')}`;
  return `${die} ${sign} ${Math.abs(r.bonus)}${r.kept === 20 ? ' · nat 20' : r.kept === 1 ? ' · nat 1' : ''}`;
}

export function diceDetail(r: DiceRoll): string {
  const parts = r.dice.map((d, i) => `${d.sign < 0 ? '− ' : i || r.max ? '+ ' : ''}${d.value}`);
  if (r.max) parts.unshift(`${r.max} max`);
  if (r.flat) parts.push(`${r.flat < 0 ? '−' : parts.length ? '+' : ''} ${Math.abs(r.flat)}`);
  return parts.join(' ').trim() || '0';
}

/** "now", "3 min", "2 h", "Dec 18". */
export function ago(at: number, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 45) return 'now';
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min`;
  if (s < 86400) return `${Math.round(s / 3600)} h`;
  return new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
