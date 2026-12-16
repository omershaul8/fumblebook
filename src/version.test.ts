import { describe, expect, it } from 'vitest';
import { APP_VERSION } from './version';

describe('version', () => {
  it('looks like 1.N', () => {
    expect(APP_VERSION).toMatch(/^1\.\d+$/);
  });
});
