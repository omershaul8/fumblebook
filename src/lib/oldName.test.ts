import { describe, expect, it } from 'vitest';
import { parseSaveFile } from './character';
import { moveOldData } from './oldName';

/** A small localStorage that throws when its limit (in characters) is passed. */
function fakeStore(start: Record<string, string>, limit = Infinity) {
  const m = new Map(Object.entries(start));
  const size = (skip?: string) => [...m].reduce((n, [k, v]) => n + (k === skip ? 0 : k.length + v.length), 0);
  return {
    m,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => { if (size(k) + k.length + v.length > limit) throw new Error('quota'); m.set(k, v); },
    removeItem: (k: string) => { m.delete(k); },
  };
}

describe('data saved under the old name', () => {
  it('moves to the new name', () => {
    const s = fakeStore({ 'fumblebook.characters.v1': '[1]', 'fumblebook.look.v1': 'midnight', other: 'x' });
    moveOldData(s);
    expect(Object.fromEntries(s.m)).toEqual({ 'palimpsest.characters.v1': '[1]', 'palimpsest.look.v1': 'midnight', other: 'x' });
  });
  it('never replaces newer data', () => {
    const s = fakeStore({ 'fumblebook.characters.v1': 'old', 'palimpsest.characters.v1': 'new' });
    moveOldData(s);
    expect(s.getItem('palimpsest.characters.v1')).toBe('new');
    expect(s.getItem('fumblebook.characters.v1')).toBe('old');
  });
  it('works when storage is nearly full', () => {
    const big = 'x'.repeat(900);
    const s = fakeStore({ 'fumblebook.characters.v1': big }, 1000);
    moveOldData(s);
    expect(Object.fromEntries(s.m)).toEqual({ 'palimpsest.characters.v1': big });
  });
  it('old backup files still load', () => {
    expect(parseSaveFile('{"app":"fumblebook","version":1,"characters":[{"name":"Kael"}]}')[0].name).toBe('Kael');
  });
});
