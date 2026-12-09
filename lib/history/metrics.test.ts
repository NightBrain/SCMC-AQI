import { describe, expect, it } from 'vitest';
import { AQI_LEVELS } from '../aqi-levels';
import type { LevelConfig } from '../config/types';
import { OFFICIAL_LEVELS } from '../config/defaults';
import type { DayStat } from './daily';
import { availableMetrics, formatValue, legendFor, METRICS, metricOf, paintFor, parseMetric } from './metrics';

const levels: LevelConfig[] = OFFICIAL_LEVELS;
const day = (over: Partial<DayStat>): DayStat => ({ day: '2026-12-01', aqi: null, pm25: null, pm10: null, o3: null, co: null, no2: null, so2: null, temp: null, hum: null, wind: null, press: null, n: 24, ...over });

describe('parseMetric', () => {
  it('ค่าที่รู้จักใช้ตามนั้น ไม่รู้จัก/ว่าง = aqi', () => {
    expect(parseMetric('pm10')).toBe('pm10');
    expect(parseMetric('press')).toBe('press');
    expect(parseMetric('nope')).toBe('aqi');
    expect(parseMetric(null)).toBe('aqi');
    expect(parseMetric(undefined)).toBe('aqi');
  });
});

describe('availableMetrics', () => {
  it('aqi เสมอ + เฉพาะค่าที่เดือนนั้นมีข้อมูล (ตามลำดับมาตรฐาน)', () => {
    expect(availableMetrics([])).toEqual(['aqi']);
    expect(availableMetrics([day({ pm25: 10, temp: 30 }), day({ pm10: 20 })])).toEqual(['aqi', 'pm25', 'pm10', 'temp']);
  });
  it('ค่า 0 นับว่ามีข้อมูล', () => {
    expect(availableMetrics([day({ so2: 0 })])).toContain('so2');
  });
});

describe('formatValue', () => {
  it('ทศนิยมตามชนิดค่า', () => {
    expect(formatValue(metricOf('co'), 0.094)).toBe('0.09');
    expect(formatValue(metricOf('pm25'), 22.64)).toBe('22.6');
    expect(formatValue(metricOf('hum'), 41.6)).toBe('42');
    expect(formatValue(metricOf('aqi'), 44)).toBe('44');
  });
});

describe('paintFor', () => {
  const ctx = { levels, min: 20, max: 40 };
  it('AQI: สีตามระดับที่ตั้งไว้', () => {
    const p = paintFor(metricOf('aqi'), 44, ctx)!;
    expect(p.background).toBe(levels[1].color);
    expect(p.color).toBe(levels[1].onColor);
    expect(p.label).toBe(levels[1].text);
  });
  it('มลพิษ: สีตามเกณฑ์ของตัวนั้น (PM10 80 = ดี, 200 = อันตราย ตัวหนังสือขาว)', () => {
    expect(paintFor(metricOf('pm10'), 80, ctx)).toMatchObject({ background: '#92D050', label: 'ดี' });
    expect(paintFor(metricOf('pm10'), 200, ctx)).toMatchObject({ background: '#F04646', color: '#ffffff' });
    expect(paintFor(metricOf('o3'), 10, ctx)).toMatchObject({ background: '#00CCFF', label: 'ปลอดภัย' });
  });
  it('สภาพอากาศ: สีเดียวเข้มขึ้นตามค่า (ต่ำสุดจางกว่าสูงสุด)', () => {
    const lo = paintFor(metricOf('temp'), 20, ctx)!;
    const hi = paintFor(metricOf('temp'), 40, ctx)!;
    const alpha = (c: string) => parseFloat(/,\s*([\d.]+)\)$/.exec(c)![1]);
    expect(alpha(lo.background)).toBeLessThan(alpha(hi.background));
    expect(lo.label).toBeUndefined();
  });
  it('สภาพอากาศ: ทั้งเดือนค่าเท่ากันก็ยังมีสี', () => {
    expect(paintFor(metricOf('hum'), 50, { levels, min: 50, max: 50 })!.background).toMatch(/^rgba\(/);
  });
});

describe('legendFor', () => {
  it('AQI: ตามระดับที่ตั้งในหลังบ้าน', () => {
    expect(legendFor(metricOf('aqi'), { levels, min: 0, max: 0 }).map((l) => l.label)).toEqual(levels.map((l) => l.label));
    expect(AQI_LEVELS.length).toBe(levels.length);
  });
  it('มลพิษ: ชื่อระดับไม่ซ้ำ เรียงจากดีไปแย่', () => {
    const l = legendFor(metricOf('pm10'), { levels, min: 0, max: 0 }).map((x) => x.label);
    expect(l).toEqual(['ดีมาก', 'ดี', 'ปานกลาง', 'เริ่มมีผล', 'อันตราย']);
  });
  it('สภาพอากาศ: ต่ำสุด/สูงสุดของเดือน พร้อมหน่วย', () => {
    const l = legendFor(metricOf('temp'), { levels, min: 20.04, max: 38.5 });
    expect(l.map((x) => x.label)).toEqual(['ต่ำสุด 20.0 °C', 'สูงสุด 38.5 °C']);
  });
});

describe('METRICS', () => {
  it('คีย์ไม่ซ้ำและครบ 11 ค่า', () => {
    expect(new Set(METRICS.map((m) => m.key)).size).toBe(11);
  });
});
