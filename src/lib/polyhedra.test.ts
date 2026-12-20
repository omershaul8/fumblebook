import { describe, expect, it } from 'vitest';
import { dieFaces, dot, randomRotation, rollPath, rotate } from './polyhedra';

describe('dice shapes', () => {
  it('have the right number of faces', () => {
    for (const n of [4, 6, 8, 10, 12, 20]) expect(dieFaces(n)).toHaveLength(n);
    expect(dieFaces(100)).toHaveLength(10);
  });
  it('faces have the right number of corners', () => {
    expect(dieFaces(12).every((f) => f.clip.split(',').length === 5)).toBe(true);
    expect(dieFaces(10).every((f) => f.clip.split(',').length === 4)).toBe(true);
    expect(dieFaces(6).every((f) => f.clip.split(',').length === 4)).toBe(true);
  });
  it('the rest rotation turns each face toward the viewer', () => {
    for (const n of [4, 6, 8, 10, 12, 20]) for (const f of dieFaces(n)) {
      const toward = rotate(f.rest, f.normal);
      expect(toward[2]).toBeCloseTo(1, 5);
    }
  });
  it('random rotations are rotations', () => {
    const r = randomRotation(() => 0.3);
    expect(dot(r[0], r[0])).toBeCloseTo(1, 6);
    expect(dot(r[0], r[1])).toBeCloseTo(0, 6);
  });
});

describe('roll path', () => {
  it('ends exactly on the final orientation and gets there gradually', () => {
    const f = dieFaces(20)[6];
    const path = rollPath(f.rest, { rng: () => 0.4 });
    const last = path[path.length - 1];
    expect(rotate(last, f.normal)[2]).toBeCloseTo(1, 5);
    // In the last quarter the result face already points at the viewer.
    for (const m of path.slice(Math.floor(path.length * 0.75))) expect(rotate(m, f.normal)[2]).toBeGreaterThan(0.7);
  });
});
