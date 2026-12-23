import { describe, expect, it } from 'vitest';
import { defaultPortrait, faceFor, FACES, shownPortrait, tintFor } from './defaultPortraits';
import { SRD } from './srd';

describe('drawn portraits', () => {
  it('finds a face for every race in the free rules', () => {
    for (const e of ['2014', '2024'] as const) for (const s of SRD[e].species) {
      expect(faceFor(s.name), s.name).not.toBe('hooded');
      if (e === '2014') for (const sub of s.subraces) expect(faceFor(sub.name)).toBe(faceFor(s.name));
    }
  });
  it('tells similar names apart', () => {
    expect(faceFor('Half-Elf')).toBe('half-elf');
    expect(faceFor('Half-Orc')).toBe('orc');
    expect(faceFor('Lightfoot Halfling')).toBe('halfling');
    expect(faceFor('Wood Elf')).toBe('elf');
    expect(faceFor('Tidewalker')).toBe('hooded');
    expect(faceFor('')).toBe('hooded');
  });
  it('colours drow and dragonborn by their lineage', () => {
    const ids = SRD['2024'].species.find((s) => s.name === 'Dragonborn')!.subraces.map((s) => tintFor({ species: 'Dragonborn', subraceId: s.id }));
    expect(ids).toEqual(['black', 'blue', 'brass', 'bronze', 'copper', 'gold', 'green', 'red', 'silver', 'white']);
    const drow = SRD['2024'].species.find((s) => s.name === 'Elf')!.subraces.find((s) => /drow/i.test(s.name))!;
    expect(tintFor({ species: 'Elf', subraceId: drow.id })).toBe('drow');
    expect(tintFor({ species: 'High Elf' })).toBe('');
  });
  it('draws a well-formed picture for each face', () => {
    for (const f of FACES) {
      const svg = decodeURIComponent(defaultPortrait({ species: f }).split(',').slice(1).join(','));
      expect(svg.startsWith('<svg')).toBe(true);
      expect(svg).not.toMatch(/undefined|NaN/);
    }
  });
  it('gives way to your own picture', () => {
    const own = { main: 'M', effects: false };
    expect(shownPortrait({ species: 'Elf', portrait: own })).toBe(own);
    expect(shownPortrait({ species: 'Elf', portrait: null }).effects).toBe(true);
  });
});
