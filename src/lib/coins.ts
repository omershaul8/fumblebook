import type { Character, CoinUnit } from './types';

export type Coins = Character['coins'];
export const COIN_ORDER: CoinUnit[] = ['cp', 'sp', 'ep', 'gp', 'pp'];
/** Value of one coin in copper: 1 pp = 10 gp = 20 ep = 100 sp = 1,000 cp. */
export const CP_VALUE: Record<CoinUnit, number> = { cp: 1, sp: 10, ep: 50, gp: 100, pp: 1000 };

export const valueCp = (c: Partial<Coins>): number => COIN_ORDER.reduce((n, k) => n + (c[k] ?? 0) * CP_VALUE[k], 0);

/** "34.6 gp" */
export const gpText = (cp: number): string => `${(Math.round(cp) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })} gp`;

/** "7 gp, 5 sp" (biggest first, zeros left out). */
export const coinsText = (c: Partial<Coins>): string =>
  [...COIN_ORDER].reverse().filter((k) => (c[k] ?? 0) > 0).map((k) => `${(c[k] ?? 0).toLocaleString('en-US')} ${k}`).join(', ') || '0 cp';

/** Copper as gold, silver and copper (no electrum or platinum, like a shop would give change). */
export function makeChange(cp: number): Coins {
  const gp = Math.floor(cp / 100);
  const sp = Math.floor((cp % 100) / 10);
  return { cp: cp % 10, sp, ep: 0, gp, pp: 0 };
}

const add = (a: Coins, b: Partial<Coins>, sign = 1): Coins =>
  Object.fromEntries(COIN_ORDER.map((k) => [k, a[k] + sign * (b[k] ?? 0)])) as Coins;

/**
 * Swap `amount` coins of one kind for another. Uneven swaps give the leftover back as change,
 * e.g. 25 sp → gp gives 2 gp and keeps 5 sp. Returns null if the purse doesn't hold enough.
 */
export function exchange(purse: Coins, amount: number, from: CoinUnit, to: CoinUnit): { purse: Coins; got: number } | null {
  const n = Math.floor(amount);
  if (n <= 0 || n > purse[from] || from === to) return null;
  const got = Math.floor((n * CP_VALUE[from]) / CP_VALUE[to]);
  if (got === 0) return null;
  // Only hand over as many coins as the new coins need; change for the rest.
  const used = Math.ceil((got * CP_VALUE[to]) / CP_VALUE[from]);
  const change = makeChange(used * CP_VALUE[from] - got * CP_VALUE[to]);
  return { purse: add({ ...purse, [from]: purse[from] - used, [to]: purse[to] + got }, change), got };
}

/** Change small coins up: 10 cp → 1 sp, 10 sp → 1 gp. Electrum, gold and platinum are left alone. */
export function tidy(purse: Coins): Coins {
  const sp = purse.sp + Math.floor(purse.cp / 10);
  return { ...purse, cp: purse.cp % 10, sp: sp % 10, gp: purse.gp + Math.floor(sp / 10) };
}

/**
 * Pay a price (in copper): smallest coins first; if that can't make the exact amount, one bigger coin is broken
 * and the change comes back as gp/sp/cp. Returns null if the purse can't cover it.
 */
export function pay(purse: Coins, priceCp: number): Coins | null {
  if (priceCp <= 0) return { ...purse };
  if (valueCp(purse) < priceCp) return null;
  const left = { ...purse };
  let remaining = priceCp;
  for (const k of COIN_ORDER) {
    const take = Math.min(left[k], Math.floor(remaining / CP_VALUE[k]));
    left[k] -= take;
    remaining -= take * CP_VALUE[k];
  }
  if (remaining > 0) {
    const k = COIN_ORDER.find((x) => left[x] > 0 && CP_VALUE[x] >= remaining)!;
    left[k] -= 1;
    return add(left, makeChange(CP_VALUE[k] - remaining));
  }
  return left;
}

export const receive = (purse: Coins, got: Partial<Coins>): Coins => add(purse, got);
