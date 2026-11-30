/**
 * The ball check's setting: off on a device that never chose, and a choice an earlier version stored keeps its meaning.
 *
 * Run: npm test
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ballCheckOn, setBallCheckOn } from '../src/settings';

let held: Map<string, string>;

beforeEach(() => {
  held = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => held.get(key) ?? null,
    setItem: (key: string, value: string) => void held.set(key, value),
    removeItem: (key: string) => void held.delete(key),
  });
});

afterEach(() => vi.unstubAllGlobals());

it('judges the squat alone until the ball check is turned on, and reads a choice an earlier version stored', () => {
  // Earlier versions stored these words; a new word would silently send every stored choice back to the default.
  expect(ballCheckOn()).toBe(false);
  held.set('ballCheck', 'on');
  expect(ballCheckOn()).toBe(true);
  held.set('ballCheck', 'off');
  expect(ballCheckOn()).toBe(false);
  setBallCheckOn(true);
  expect(held.get('ballCheck')).toBe('on');
});
