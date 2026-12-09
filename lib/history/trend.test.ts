import { describe, expect, it } from 'vitest';
import type { DayStat } from './daily';
import { metricOf } from './metrics';
import { TREND_COLORS, TREND_DASH, dayTicks, daysInMonth, defaultOn, layoutTrend, trendCharts, trendFor, trendStats, type Box } from './trend';

const day = (d: string, over: Partial<DayStat> = {}): DayStat => ({ day: d, aqi: null, pm25: null, pm10: null, o3: null, co: null, no2: null, so2: null, temp: null, hum: null, wind: null, press: null, n: 24, ...over });
const box: Box = { width: 100, height: 50, left: 0, right: 0, top: 0, bottom: 0 };

describe('daysInMonth / dayTicks', () => {
  it('จำนวนวันของเดือน (รวมกุมภาพันธ์ปีอธิกสุรทิน)', () => {
    expect(daysInMonth('2026-12')).toBe(31);
    expect(daysInMonth('2026-02')).toBe(28);
    expect(daysInMonth('2028-02')).toBe(29);
  });
  it('ขีดแกน x ทุก 7 วัน', () => {
    expect(dayTicks(31)).toEqual([1, 8, 15, 22, 29]);
    expect(dayTicks(28)).toEqual([1, 8, 15, 22]);
  });
});

describe('trendFor', () => {
  it('ไม่มีค่านั้นในเดือนนี้เลย = null (และไม่นับวันนอกเดือน)', () => {
    expect(trendFor(metricOf('temp'), '2026-12', [day('2026-12-01', { aqi: 40 })])).toBeNull();
    expect(trendFor(metricOf('aqi'), '2026-12', [day('2026-11-30', { aqi: 40 })])).toBeNull();
  });

  it('วางค่าตามวันที่ และคำนวณต่ำสุด/สูงสุด/เฉลี่ย', () => {
    const c = trendFor(metricOf('aqi'), '2026-12', [day('2026-12-01', { aqi: 40 }), day('2026-12-03', { aqi: 60 })])!;
    expect(c.values).toHaveLength(31);
    expect(c.values[0]).toBe(40);
    expect(c.values[1]).toBeNull();
    expect(c.values[2]).toBe(60);
    expect([c.min, c.max, c.avg]).toEqual([40, 60, 50]);
  });

  it('AQI/มลพิษเริ่มแกนที่ 0 ส่วนสภาพอากาศใช้ช่วงของค่าจริงเว้นขอบ', () => {
    const a = trendFor(metricOf('pm25'), '2026-12', [day('2026-12-01', { pm25: 20 })])!;
    expect(a.lo).toBe(0);
    expect(a.hi).toBeCloseTo(22);
    const t = trendFor(metricOf('temp'), '2026-12', [day('2026-12-01', { temp: 20 }), day('2026-12-02', { temp: 30 })])!;
    expect(t.lo).toBeCloseTo(18.5);
    expect(t.hi).toBeCloseTo(31.5);
    const flat = trendFor(metricOf('temp'), '2026-12', [day('2026-12-01', { temp: 25 })])!;
    expect(flat.hi).toBeGreaterThan(flat.lo);
  });
});

describe('trendCharts', () => {
  it('เฉพาะค่าที่มีข้อมูล ตามลำดับมาตรฐาน', () => {
    const cs = trendCharts('2026-12', [day('2026-12-01', { aqi: 40, pm25: 20, temp: 30 })]);
    expect(cs.map((c) => c.metric.key)).toEqual(['aqi', 'pm25', 'temp']);
    expect(trendCharts('2026-12', [])).toEqual([]);
  });
});

describe('layoutTrend', () => {
  it('วันที่ไม่มีข้อมูลเป็นช่องว่าง: เส้นแยกช่วง ไม่ลากข้าม', () => {
    const c = trendFor(metricOf('aqi'), '2026-12', [day('2026-12-01', { aqi: 10 }), day('2026-12-02', { aqi: 20 }), day('2026-12-05', { aqi: 30 }), day('2026-12-07', { aqi: 40 }), day('2026-12-08', { aqi: 50 })])!;
    const l = layoutTrend(c, box);
    expect(l.points.map((p) => p.day)).toEqual([1, 2, 5, 7, 8]);
    expect(l.lines).toHaveLength(2); // 1-2 และ 7-8 ส่วนวันที่ 5 โดดเดี่ยว (เป็นแค่จุด)
    expect(l.areas).toHaveLength(2);
  });

  it('x เรียงจากซ้ายไปขวาตามวันที่ ส่วน y ค่าสูงอยู่สูงกว่า (y น้อยกว่า)', () => {
    const c = trendFor(metricOf('aqi'), '2026-12', [day('2026-12-01', { aqi: 10 }), day('2026-12-31', { aqi: 100 })])!;
    const [a, b] = layoutTrend(c, box).points;
    expect(a.x).toBe(0);
    expect(b.x).toBe(100);
    expect(b.y).toBeLessThan(a.y);
    expect(a.y).toBeLessThanOrEqual(50);
  });

  it('ค่าวันเดียวได้จุดเดียว ไม่มีเส้น', () => {
    const c = trendFor(metricOf('aqi'), '2026-12', [day('2026-12-10', { aqi: 40 })])!;
    const l = layoutTrend(c, box);
    expect(l.points).toHaveLength(1);
    expect(l.lines).toEqual([]);
  });
});

describe('trendStats', () => {
  it('จัดรูปตามทศนิยมของค่า (เฉลี่ยอย่างน้อย 1 ตำแหน่ง)', () => {
    const c = trendFor(metricOf('aqi'), '2026-12', [day('2026-12-01', { aqi: 40 }), day('2026-12-02', { aqi: 45 })])!;
    expect(trendStats(c)).toEqual({ min: '40', avg: '42.5', max: '45' });
  });
});

describe('defaultOn', () => {
  it('เปิด AQI/PM2.5/อุณหภูมิ/ความชื้นเท่าที่มี ถ้าไม่มีเลยเปิดเส้นแรก', () => {
    expect(defaultOn(['aqi', 'pm25', 'pm10', 'temp', 'hum', 'wind', 'press'])).toEqual(['aqi', 'pm25', 'temp', 'hum']);
    expect(defaultOn(['aqi', 'pm25', 'pm10'])).toEqual(['aqi', 'pm25']);
    expect(defaultOn(['pm10', 'wind'])).toEqual(['pm10']);
    expect(defaultOn([])).toEqual([]);
  });
});

describe('สีและลายเส้น', () => {
  it('ทุกเส้นมีสีไม่ซ้ำกัน และเส้นสภาพอากาศแยกด้วยลายเส้น', () => {
    const colors = Object.values(TREND_COLORS);
    expect(new Set(colors).size).toBe(colors.length);
    const dashes = Object.values(TREND_DASH).filter((d) => d !== '');
    expect(new Set(dashes).size).toBe(dashes.length);
    expect(TREND_DASH.hum).not.toBe('');
  });
});
