import { describe, expect, it } from 'vitest';
import { coinsText, exchange, gpText, pay, receive, tidy, valueCp } from './coins';

const purse = { cp: 40, sp: 12, ep: 0, gp: 23, pp: 1 };

describe('coins', () => {
  it('total value', () => {
    expect(valueCp(purse)).toBe(40 + 120 + 2300 + 1000);
    expect(gpText(valueCp(purse))).toBe('34.6 gp');
    expect(coinsText({ gp: 7, sp: 5 })).toBe('7 gp, 5 sp');
  });
  it('exchange', () => {
    expect(exchange(purse, 5, 'gp', 'sp')).toEqual({ got: 50, purse: { ...purse, gp: 18, sp: 62 } });
    expect(exchange(purse, 1, 'pp', 'ep')).toEqual({ got: 20, purse: { ...purse, pp: 0, ep: 20 } });
    // 12 sp → 1 gp, 2 sp stay.
    expect(exchange(purse, 12, 'sp', 'gp')).toEqual({ got: 1, purse: { ...purse, sp: 2, gp: 24 } });
    expect(exchange(purse, 5, 'cp', 'gp')).toBeNull();
    expect(exchange(purse, 2, 'pp', 'gp')).toBeNull();
  });
  it('tidy up', () => {
    expect(tidy({ cp: 47, sp: 13, ep: 1, gp: 2, pp: 0 })).toEqual({ cp: 7, sp: 7, ep: 1, gp: 3, pp: 0 });
  });
  it('pay with small coins first and get change', () => {
    // 7 gp 5 sp = 750 cp: 40 cp + 12 sp (120) = 160, then 5 gp (500) = 660, 90 left → break a gp, 10 cp... change 1 sp.
    const after = pay(purse, 750)!;
    expect(valueCp(after)).toBe(valueCp(purse) - 750);
    expect(after).toEqual({ cp: 0, sp: 1, ep: 0, gp: 17, pp: 1 });
    expect(pay({ cp: 0, sp: 0, ep: 0, gp: 0, pp: 1 }, 5)).toEqual({ cp: 5, sp: 9, ep: 0, gp: 9, pp: 0 });
    expect(pay(purse, 1_000_000)).toBeNull();
  });
  it('receive', () => {
    expect(receive(purse, { gp: 10, cp: 3 })).toEqual({ ...purse, gp: 33, cp: 43 });
  });
});
