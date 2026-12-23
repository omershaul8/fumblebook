import { describe, expect, it } from 'vitest';
import { addToLog, critText, d20Detail, d20From, diceDetail, parseDice, rollD20, rollDice, rollEffects } from './dice';

const seq = (...values: number[]) => { let i = 0; return () => values[i++ % values.length]; };
// rng value v gives die 1 + floor(v * sides); for d20: 0.95 → 20, 0 → 1, 0.5 → 11

describe('parsing and rolling', () => {
  it('parses dice and flat numbers', () => {
    expect(parseDice('2d6 + 1d4 - 1')).toEqual({ terms: [{ count: 2, sides: 6, sign: 1 }, { count: 1, sides: 4, sign: 1 }], flat: -1 });
    expect(parseDice('d20+5')).toEqual({ terms: [{ count: 1, sides: 20, sign: 1 }], flat: 5 });
  });
  it('rolls within range and doubles dice on a crit', () => {
    const r = rollDice('8d6', { rng: seq(0.99) });
    expect(r.total).toBe(48);
    expect(rollDice('1d8+3', { crit: 'double', rng: seq(0) }).dice).toHaveLength(2);
    expect(rollDice('1d8+3', { crit: 'double', rng: seq(0) }).total).toBe(5);
    expect(critText('1d4+3')).toBe('2d4 + 3');
  });
  it('can add the maximum of the dice on a crit instead', () => {
    const r = rollDice('2d6+1d4+3', { crit: 'max', rng: seq(0) });
    expect(r).toMatchObject({ max: 16, flat: 3, total: 22 });
    expect(r.dice).toHaveLength(3);
    expect(diceDetail(r)).toBe('16 max + 1 + 1 + 1 + 3');
    expect(critText('1d8+3', 'max')).toBe('8 + 1d8 + 3');
    expect(rollDice('5', { crit: 'max' })).toEqual({ dice: [], flat: 5, total: 5 });
    expect(diceDetail(rollDice('2d4+3', { rng: seq(0.5, 0.75) }))).toBe('3 + 4 + 3');
  });
});

describe('d20 tests', () => {
  it('advantage keeps the higher, disadvantage the lower', () => {
    expect(rollD20(2, 'adv', seq(0.5, 0.95)).total).toBe(22);
    expect(rollD20(2, 'dis', seq(0.5, 0.95)).total).toBe(13);
    expect(d20From([14, 6], 2, 'dis').total).toBe(8);
    expect(d20From([14, 6], 2, 'normal').total).toBe(16);
    expect(d20Detail(d20From([14, 6], 2, 'dis'))).toBe('dis 14/6 + 2');
  });
});

describe('conditions', () => {
  const c = (conditions: string[], exhaustion = 0, edition: '2014' | '2024' = '2024') => ({ conditions, exhaustion, edition });
  it('poisoned gives disadvantage on checks and attacks, not saves', () => {
    expect(rollEffects(c(['Poisoned']), 'check').mode).toBe('dis');
    expect(rollEffects(c(['Poisoned']), 'attack').mode).toBe('dis');
    expect(rollEffects(c(['Poisoned']), 'save', 'con').mode).toBe('normal');
  });
  it('advantage and disadvantage cancel out', () => {
    expect(rollEffects(c(['Invisible', 'Prone']), 'attack').mode).toBe('normal');
    expect(rollEffects(c(['Invisible']), 'attack').mode).toBe('adv');
  });
  it('exhaustion follows the edition', () => {
    expect(rollEffects(c([], 2), 'save', 'wis')).toMatchObject({ mode: 'normal', penalty: -4 });
    expect(rollEffects(c([], 1, '2014'), 'check').mode).toBe('dis');
    expect(rollEffects(c([], 2, '2014'), 'save', 'wis').mode).toBe('normal');
    expect(rollEffects(c([], 3, '2014'), 'attack').mode).toBe('dis');
  });
  it('notes automatic failures', () => {
    expect(rollEffects(c(['Stunned']), 'save', 'dex').notes[0].effect).toBe('info');
  });
});

describe('log', () => {
  it('keeps the newest 50 and replaces by id', () => {
    let log = addToLog(undefined, { id: 'a', label: 'Stealth', total: 8, detail: '' });
    log = addToLog(log, { id: 'a', label: 'Stealth', total: 12, detail: '' });
    expect(log).toHaveLength(1);
    expect(log[0].total).toBe(12);
    for (let i = 0; i < 60; i++) log = addToLog(log, { label: `r${i}`, total: i, detail: '' });
    expect(log).toHaveLength(50);
    expect(log[0].label).toBe('r59');
  });
});
