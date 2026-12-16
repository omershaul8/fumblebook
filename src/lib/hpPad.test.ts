import { describe, expect, it } from 'vitest';
import { newCharacter } from './character';
import { avatarTone, gainTempHp, hpFraction, pressKey } from './hpPad';

describe('pressKey', () => {
  it('appends digits and drops leading zeros', () => {
    expect(pressKey('', '0')).toBe('');
    expect(pressKey('', '7')).toBe('7');
    expect(pressKey('7', '0')).toBe('70');
  });
  it('caps at four digits', () => {
    expect(pressKey('1234', '5')).toBe('1234');
  });
  it('backs up and clears', () => {
    expect(pressKey('12', 'back')).toBe('1');
    expect(pressKey('', 'back')).toBe('');
    expect(pressKey('12', 'clear')).toBe('');
  });
});

describe('gainTempHp', () => {
  it('keeps the higher value instead of stacking', () => {
    const c = newCharacter('2024');
    const a = gainTempHp(c, 5);
    expect(a.hp.temp).toBe(5);
    expect(gainTempHp(a, 3).hp.temp).toBe(5);
    expect(gainTempHp(a, 8).hp.temp).toBe(8);
  });
});

describe('hpFraction', () => {
  it('is clamped between 0 and 1', () => {
    const c = newCharacter('2024');
    expect(hpFraction({ ...c, hp: { ...c.hp, current: 5, max: 10 } })).toBe(0.5);
    expect(hpFraction({ ...c, hp: { ...c.hp, current: 5, max: 0 } })).toBe(0);
  });
});

describe('avatarTone', () => {
  it('is stable for the same id', () => {
    expect(avatarTone('abc')).toBe(avatarTone('abc'));
  });
});
