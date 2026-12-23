import { describe, expect, it } from 'vitest';
import { freeSections, searchSections } from './freeRules';
import { SRD } from './srd';

const at = (ed: '2014' | '2024', id: string) => freeSections(ed).find((s) => s.id === id)!.entries;

describe('reading the free rules', () => {
  it('has every kind for both editions, with something to read in each entry', () => {
    for (const ed of ['2014', '2024'] as const) {
      const sections = freeSections(ed);
      expect(sections.map((s) => s.id)).toEqual(['classes', 'subclasses', 'species', 'backgrounds', 'feats', 'spells', 'invocations', 'metamagic', 'items', 'weapon-rules', 'creatures']);
      for (const s of sections) {
        expect(new Set(s.entries.map((e) => e.id)).size, `${ed} ${s.id}`).toBe(s.entries.length);
        for (const e of s.entries) {
          expect(e.facts.length + e.blocks.length, `${ed} ${s.id} ${e.name}`).toBeGreaterThan(0);
          expect(JSON.stringify(e), `${ed} ${s.id} ${e.name}`).not.toMatch(/undefined|NaN|\[object/);
        }
      }
      expect(at(ed, 'spells')).toHaveLength(SRD[ed].spells.length);
      expect(at(ed, 'items')).toHaveLength(SRD[ed].gear.length);
    }
  });
  it('shows classes with their level table, weapons and creatures with their numbers', () => {
    const sorcerer = at('2024', 'classes').find((c) => c.id === 'sorcerer')!;
    const t = sorcerer.table!;
    expect(t.rows[4][t.head.indexOf('Font of Magic')]).toBe('5');
    expect(t.rows[4][t.head.indexOf('3rd slots')]).toBe('2');
    expect(Object.fromEntries(at('2024', 'items').find((i) => i.id === 'longsword')!.facts)).toMatchObject({ Damage: '1d8 slashing (1d10 two-handed)', Mastery: 'Sap' });
    expect(Object.fromEntries(at('2014', 'creatures').find((m) => m.id === 'aboleth')!.facts).AC).toBe('17 (natural armor)');
    expect(at('2024', 'creatures')[0].group).toBe('Challenge 0');
  });
  it('finds entries by name in every section', () => {
    const found = searchSections(freeSections('2024'), ' font ');
    expect(found).toEqual([]);
    const fire = searchSections(freeSections('2024'), 'fire bo');
    expect(fire.map((s) => [s.id, s.entries.map((e) => e.name)])).toEqual([['spells', ['Fire Bolt']]]);
  });
  it('has no words broken by the line ends of the printed rules', () => {
    for (const ed of ['2014', '2024'] as const) expect(JSON.stringify(SRD[ed]).match(/[A-Za-z]- [a-z]+/g) ?? []).toEqual([]);
  });
});
