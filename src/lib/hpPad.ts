import { maxHp } from './rules';
import type { Character } from './types';

export type PadKey = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | 'back' | 'clear';

/** The number pad's typed amount: digits append (max 4), back removes one, clear empties. Leading zeros are dropped. */
export function pressKey(amount: string, key: PadKey): string {
  if (key === 'clear') return '';
  if (key === 'back') return amount.slice(0, -1);
  if (amount.length >= 4) return amount;
  return String(Number(amount + key)) === '0' ? '' : String(Number(amount + key));
}

/** Temporary HP doesn't stack: keep whichever is higher (both editions). */
export function gainTempHp(c: Character, amount: number): Character {
  const n = Math.max(0, Math.floor(amount));
  return { ...c, hp: { ...c.hp, temp: Math.max(c.hp.temp, n) } };
}

/** How full the HP ring is, 0 to 1. */
export function hpFraction(c: Character): number {
  const max = maxHp(c);
  return max > 0 ? Math.max(0, Math.min(1, c.hp.current / max)) : 0;
}

/** A steady avatar color per character, picked from the ability colors. */
const AVATAR = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;
export function avatarTone(id: string): (typeof AVATAR)[number] {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR[h % AVATAR.length];
}
