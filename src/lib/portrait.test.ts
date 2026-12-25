import { describe, expect, it } from 'vitest';
import { archName, conditionLook, cropRect, drawnConditions, healthStage, heartbeat, hpReaction, portraitView } from './portrait';
import { CONDITIONS } from './rules';

const hp = (current: number, max = 20, failures = 0) => ({ hp: { current, max, temp: 0 }, deathSaves: { successes: 0, failures } });

describe('health stage', () => {
  it('follows the HP share', () => {
    expect(healthStage(hp(20))).toBe('healthy');
    expect(healthStage(hp(19))).toBe('hurt');
    expect(healthStage(hp(10))).toBe('bloodied');
    expect(healthStage(hp(11))).toBe('hurt');
    expect(healthStage(hp(5))).toBe('critical');
    expect(healthStage(hp(0))).toBe('down');
    expect(healthStage(hp(0, 20, 3))).toBe('dead');
  });
});

describe('portrait view', () => {
  const p = { main: 'M', stages: { bloodied: 'B' }, effects: true };
  it('uses your stage photo as is, else the main photo with the effect', () => {
    expect(portraitView(p, 'healthy')).toEqual({ src: 'M', effect: null });
    expect(portraitView(p, 'hurt')).toEqual({ src: 'M', effect: 'hurt' });
    expect(portraitView(p, 'bloodied')).toEqual({ src: 'B', effect: null });
    expect(portraitView(p, 'dead')).toEqual({ src: 'M', effect: 'dead' });
    expect(portraitView({ ...p, effects: false }, 'critical')).toEqual({ src: 'M', effect: null });
  });
});

describe('conditions and cropping', () => {
  it('draws every condition, except those a stronger one already means', () => {
    expect(drawnConditions(CONDITIONS, 'healthy')).toEqual(['Charmed', 'Deafened', 'Invisible', 'Petrified', 'Prone', 'Restrained', 'Unconscious']);
    for (const n of CONDITIONS) expect(drawnConditions([n], 'hurt')).toEqual([n]);
    expect(drawnConditions(['Prone', 'Poisoned'], 'dead')).toEqual([]);
  });
  it('mixes the looks of several conditions and always writes the same filter functions', () => {
    const fns = (x: string[]) => conditionLook(x).filter.replace(/\([^)]*\)/g, '');
    for (const n of CONDITIONS) expect(fns([n])).toBe(fns([]));
    expect(conditionLook([])).toEqual({ filter: 'saturate(1) brightness(1) contrast(1) sepia(0) hue-rotate(0deg) blur(0cqh)', opacity: 1, rotate: '0deg' });
    expect(conditionLook(['Prone', 'Invisible'])).toMatchObject({ opacity: 0.38, rotate: '90deg' });
    expect(conditionLook(['Blinded', 'Frightened', 'Paralyzed', 'Unconscious']).filter).toContain('brightness(0.5)');
  });
  it('crops a centred square and moves it within the spare room', () => {
    expect(cropRect(400, 200, 1, 0, 0)).toEqual({ sx: 100, sy: 0, size: 200 });
    expect(cropRect(400, 200, 1, -1, 0).sx).toBe(0);
    expect(cropRect(400, 200, 1, 1, 0).sx).toBe(200);
    expect(cropRect(400, 200, 2, 0, 1)).toEqual({ sx: 150, sy: 100, size: 100 });
  });
});

describe('portrait motion', () => {
  it('reacts to HP changes and beats faster as HP falls', () => {
    expect(hpReaction(10, 4)).toBe('hit');
    expect(hpReaction(4, 10)).toBe('heal');
    expect(hpReaction(4, 4)).toBeNull();
    expect(heartbeat(5, 20)).toBe(1.1);
    expect(heartbeat(1, 100)).toBeLessThan(0.65);
  });
});

describe('spell name on the arch', () => {
  it('writes short names large, long names smaller, and cuts very long ones', () => {
    expect(archName(' Bless ')).toEqual({ text: 'Bless', size: 15 });
    const long = archName('Protection from Evil and Good');
    expect(long.text).toBe('Protection from Evil and Good');
    expect(long.size).toBeLessThan(15);
    const cut = archName('A spell of my own with a really very long name');
    expect(cut.text).toHaveLength(36);
    expect(cut.text.endsWith('…')).toBe(true);
    expect(cut.size).toBeGreaterThan(9);
  });
});
