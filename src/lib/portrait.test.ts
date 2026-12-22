import { describe, expect, it } from 'vitest';
import { cropRect, healthStage, heartbeat, hpReaction, iconCondition, portraitMotion, portraitView, topCondition } from './portrait';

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
  it('shows the most serious condition', () => {
    expect(topCondition(['Prone', 'Poisoned'])?.name).toBe('Poisoned');
    expect(topCondition([])).toBeNull();
  });
  it('crops a centred square and moves it within the spare room', () => {
    expect(cropRect(400, 200, 1, 0, 0)).toEqual({ sx: 100, sy: 0, size: 200 });
    expect(cropRect(400, 200, 1, -1, 0).sx).toBe(0);
    expect(cropRect(400, 200, 1, 1, 0).sx).toBe(200);
    expect(cropRect(400, 200, 2, 0, 1)).toEqual({ sx: 150, sy: 100, size: 100 });
  });
});

describe('portrait motion', () => {
  it('moves the picture for moving conditions and keeps the icon for the rest', () => {
    expect(portraitMotion(['Poisoned', 'Prone'], true)).toEqual(['mv-poisoned', 'mv-concentrating']);
    expect(iconCondition(['Poisoned', 'Prone'])?.name).toBe('Prone');
    expect(iconCondition(['Charmed'])).toBeNull();
  });
  it('reacts to HP changes and beats faster as HP falls', () => {
    expect(hpReaction(10, 4)).toBe('hit');
    expect(hpReaction(4, 10)).toBe('heal');
    expect(hpReaction(4, 4)).toBeNull();
    expect(heartbeat(5, 20)).toBe(1.1);
    expect(heartbeat(1, 100)).toBeLessThan(0.65);
  });
});
