import { describe, expect, it } from 'vitest';
import { clipCrop, clipIds, clipTime, cropStyle, isAnimatedImage, isBlack, newClipId, portraitClip, setPicture, stillTimes } from './clips';
import type { Clip } from './types';

const bytes = (...parts: (string | number[])[]) => Uint8Array.from(parts.flatMap((p) => (typeof p === 'string' ? [...p].map((c) => c.charCodeAt(0)) : p)));
const gif = (frames: number) => bytes('GIF89a', [1, 0, 1, 0, 0x80, 0, 0], [0, 0, 0, 255, 255, 255],
  ...Array.from({ length: frames }, () => [0x21, 0xf9, 4, 0, 5, 0, 0, 0, 0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 0x44, 1, 0]), [0x3b]);
const clip = (id: string): Clip => ({ id, video: true, crop: { x: 0, y: 0, w: 1, h: 1 } });

describe('animated files', () => {
  it('tells a moving GIF from a still one', () => {
    expect(isAnimatedImage(gif(1))).toBe(false);
    expect(isAnimatedImage(gif(3))).toBe(true);
  });
  it('reads the WebP and PNG animation marks', () => {
    expect(isAnimatedImage(bytes('RIFF', [0, 0, 0, 0], 'WEBPVP8X', [10, 0, 0, 0], [2]))).toBe(true);
    expect(isAnimatedImage(bytes('RIFF', [0, 0, 0, 0], 'WEBPVP8X', [10, 0, 0, 0], [16]))).toBe(false);
    expect(isAnimatedImage(bytes('RIFF', [0, 0, 0, 0], 'WEBPVP8 ', [10, 0, 0, 0], [2]))).toBe(false);
    const png = (kind: string) => bytes([0x89], 'PNG', [13, 10, 26, 10], [0, 0, 0, 1], 'IHDR', [0, 0, 0, 0, 0], [0, 0, 0, 0], kind, [0, 0, 0, 0]);
    expect(isAnimatedImage(png('acTL'))).toBe(true);
    expect(isAnimatedImage(png('IDAT'))).toBe(false);
  });
  it('does not take a photo or an empty file for an animation', () => {
    expect(isAnimatedImage(bytes([0xff, 0xd8, 0xff, 0xe0]))).toBe(false);
    expect(isAnimatedImage(new Uint8Array())).toBe(false);
  });
});

describe('cropping a clip', () => {
  it('keeps the square as shares of the picture', () => {
    const c = clipCrop(1280, 720, { sx: 280, sy: 0, size: 720 });
    expect(c).toEqual({ x: 0.21875, y: 0, w: 0.5625, h: 1 });
    const s = cropStyle(c);
    expect(parseFloat(s.width)).toBeCloseTo(177.78, 1);
    expect(s.height).toBe('100%');
    expect(parseFloat(s.left)).toBeCloseTo(-38.89, 1);
  });
});

describe('clips in a portrait', () => {
  it('plays the main clip unless the stage has its own picture, and never when dead', () => {
    let p = setPicture(null, 'main', 'still', clip('clip-a-1'))!;
    expect(portraitClip(p, 'healthy')?.id).toBe('clip-a-1');
    expect(portraitClip(p, 'dead')).toBeNull();
    p = setPicture(p, 'hurt', 'hurt still')!;
    expect(portraitClip(p, 'hurt')).toBeNull();
    p = setPicture(p, 'down', 'down still', clip('clip-b-2'))!;
    expect(portraitClip(p, 'down')?.id).toBe('clip-b-2');
    expect(portraitClip(p, 'critical')?.id).toBe('clip-a-1');
  });
  it('drops the old clip when a still picture replaces it', () => {
    const p = setPicture(setPicture(null, 'main', 'a', clip('clip-a-1')), 'main', 'b')!;
    expect(p).toEqual({ main: 'b', stages: {}, effects: true });
    expect(setPicture(null, 'hurt', 'x')).toBeNull();
  });
  it('finds clip ids in saved text and reads their age', () => {
    const id = newClipId(1_700_000_000_000);
    expect(clipIds(JSON.stringify({ a: clip(id), b: [clip(id)] }))).toEqual([id]);
    expect(clipTime(id)).toBe(1_700_000_000_000);
  });
});

describe('still frame of a video', () => {
  it('knows a black frame from a dark picture', () => {
    const px = (lit: number) => Array.from({ length: 100 }, (_, i) => (i < lit ? [90, 60, 50, 255] : [8, 8, 10, 255])).flat();
    expect(isBlack(px(0))).toBe(true);
    expect(isBlack(px(1))).toBe(true);
    expect(isBlack(px(10))).toBe(false);
  });
  it('tries the start first and stays inside a short video', () => {
    expect(stillTimes(1)).toEqual([0, 0.25, 0.75]);
    expect(stillTimes(0.05)).toEqual([0]);
    expect(stillTimes(Infinity)).toHaveLength(5);
  });
});
