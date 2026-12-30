import { describe, expect, test } from 'vitest';
import { chartSeries, segments } from './chart-series';

const stamp = (h: number) => `${h < 24 ? '29' : '30'}/12/2026 ${String(h % 24).padStart(2, '0')}:00:00`;
// 24 ชั่วโมง 29/12 11:00 -> 30/12 10:00
const day = (value: (i: number) => unknown) => Array.from({ length: 24 }, (_, i) => ({ timestamp: stamp(11 + i), pm25: value(i) }));

describe('chartSeries', () => {
  test('hours without a value stay empty, never carried over', () => {
    const s = chartSeries(day((i) => (i === 1 ? '-' : i === 2 ? null : 30 + i)), 'pm25');
    expect(s.points.slice(0, 4)).toEqual([{ t: '11:00', v: 30 }, { t: '12:00', v: null }, { t: '13:00', v: null }, { t: '14:00', v: 33 }]);
    expect(segments(s.points)).toEqual([[0, 0], [3, 23]]);
  });
  test('zero is a real value', () => {
    expect(chartSeries(day(() => 0), 'pm25').points.every((p) => p.v === 0)).toBe(true);
  });
  test('hours missing from the data altogether keep their place on the axis', () => {
    const s = chartSeries(day((i) => i).filter((_, i) => i < 5 || i > 8), 'pm25');
    expect(s.points.length).toBe(24);
    expect(s.points[5]).toEqual({ t: '16:00', v: null });
    expect(s.points[13]).toEqual({ t: '00:00', v: 13 });
    expect(segments(s.points)).toEqual([[0, 4], [9, 23]]);
  });
  test('a short history leaves the start of the 24 hours empty', () => {
    const s = chartSeries(day((i) => i).slice(-3), 'pm25');
    expect(s.points[0]).toEqual({ t: '11:00', v: null });
    expect(segments(s.points)).toEqual([[21, 23]]);
  });
  test('rows older than 24 hours are left out', () => {
    const s = chartSeries([{ timestamp: '27/12/2026 10:00', pm25: 99 }, ...day((i) => i)], 'pm25');
    expect(s.points.length).toBe(24);
    expect(s.points[0].v).toBe(0);
  });
  test('no value at all -> no line', () => {
    expect(segments(chartSeries(day(() => '-'), 'pm25').points)).toEqual([]);
    expect(chartSeries([], 'pm25')).toEqual({ points: [], daily: false });
  });
  test('daily data keeps one point per row', () => {
    const s = chartSeries([{ timestamp: '28/12/2026', pm25: 1 }, { timestamp: '30/12/2026', pm25: '-' }], 'pm25');
    expect(s).toEqual({ points: [{ t: '28/12', v: 1 }, { t: '30/12', v: null }], daily: true });
  });
  test('unknown timestamps never reach the SVG as text', () => {
    expect(chartSeries([{ timestamp: '<b>x</b>', pm25: 1 }], 'pm25').points[0].t).toBe('0:00');
  });
});
