import { describe, expect, test } from 'vitest';
import { AQI_LEVELS } from './aqi-levels';
import { isLightLevel, outlineFor } from './color';

describe('outlineFor (outline of a number or icon in its level colour)', () => {
  test('every official level has its own outline', () => {
    expect(AQI_LEVELS.map((l) => outlineFor(l.color))).toEqual(['#00afcc', '#529900', '#c1bc00', '#c47900', '#b20404']);
  });
  test('case and a missing # do not matter', () => {
    expect(outlineFor('#ffff00')).toBe('#c1bc00');
    expect(outlineFor('92d050')).toBe('#529900');
  });
  test('a slightly adjusted level colour keeps the outline of its level', () => {
    expect(outlineFor('#00CCFF')).toBe('#00afcc');
    expect(outlineFor('#FFE600')).toBe('#c1bc00');
  });
  test('a level colour changed in the admin gets a darker shade of itself', () => {
    expect(outlineFor('#8040C0')).toBe('#603090');
    expect(outlineFor('#000000')).toBe('#000000');
  });
  test('weather colours (near = 0) get a darker shade of themselves, only the exact yellow is shared', () => {
    expect(outlineFor('#ea580c', 0)).toBe('#b04209');
    expect(outlineFor('#16a34a', 0)).toBe('#117a38');
    expect(outlineFor('#FFFF00', 0)).toBe('#c1bc00');
  });
  test('no outline without a real colour', () => {
    for (const c of ['', '#fff', 'red', 'rgba(1, 2, 3, 0.5)', '#zzzzzz']) expect(outlineFor(c)).toBe('');
  });
});

test('isLightLevel: only yellow needs dark drawings on it', () => {
  expect(AQI_LEVELS.map((l) => isLightLevel(l.color))).toEqual([false, false, true, false, false]);
});
