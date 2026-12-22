import { describe, expect, it } from 'vitest';
import { monthRange, monthSummary, monthWeeks, parseMonth, shiftMonth, thaiMonthTitle } from './calendar';
import type { DayStat } from './daily';

describe('parseMonth', () => {
  it('ค่าที่ถูกต้องและอยู่ในช่วง ใช้ตามนั้น', () => {
    expect(parseMonth('2026-10', '2026-12-08')).toBe('2026-10');
    expect(parseMonth('2026-12', '2026-12-08')).toBe('2026-12');
  });
  it('ไม่ระบุ/รูปแบบผิด/เดือนในอนาคต/เก่าเกิน = เดือนปัจจุบัน', () => {
    expect(parseMonth(null, '2026-12-08')).toBe('2026-12');
    expect(parseMonth('abc', '2026-12-08')).toBe('2026-12');
    expect(parseMonth('2026-13', '2026-12-08')).toBe('2026-12');
    expect(parseMonth('2027-01', '2026-12-08')).toBe('2026-12');
    expect(parseMonth('2020-01', '2026-12-08')).toBe('2026-12');
    // สถานี DustBoy ย้อนได้ 60 เดือน
    expect(parseMonth('2021-12', '2026-12-08', 60)).toBe('2021-12');
    expect(parseMonth('2021-11', '2026-12-08', 60)).toBe('2026-12');
  });
});

describe('shiftMonth / monthRange', () => {
  it('ข้ามปี', () => {
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
  });
  it('วันแรก-วันสุดท้ายของเดือน (รวม ก.พ. ปีอธิกสุรทิน)', () => {
    expect(monthRange('2026-12')).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(monthRange('2024-02')).toEqual({ from: '2024-02-01', to: '2024-02-29' });
    expect(monthRange('2026-02')).toEqual({ from: '2026-02-01', to: '2026-02-28' });
  });
});

describe('monthWeeks', () => {
  it('เรียงตามสัปดาห์เริ่มวันอาทิตย์ ช่องว่างเป็น null (ธ.ค. 2026 เริ่มวันอังคาร)', () => {
    const w = monthWeeks('2026-12');
    expect(w[0]).toEqual([null, null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']);
    expect(w.every((r) => r.length === 7)).toBe(true);
    expect(w.flat().filter(Boolean)).toHaveLength(31);
    expect(w[w.length - 1].filter(Boolean).pop()).toBe('2026-12-31');
  });
  it('เดือนที่เริ่มวันอาทิตย์ไม่มีช่องว่างนำหน้า (ก.พ. 2026)', () => {
    expect(monthWeeks('2026-02')[0][0]).toBe('2026-02-01');
    expect(monthWeeks('2026-02')).toHaveLength(4);
  });
});

describe('thaiMonthTitle', () => {
  it('ชื่อเดือนไทยและ พ.ศ.', () => {
    expect(thaiMonthTitle('2026-12')).toBe('ธันวาคม 2569');
    expect(thaiMonthTitle('2026-01')).toBe('มกราคม 2569');
  });
});

describe('monthSummary', () => {
  const d = (day: string, aqi: number | null, pm25: number | null): DayStat => ({ day, aqi, pm25, pm10: null, o3: null, co: null, no2: null, so2: null, temp: null, hum: null, wind: null, press: null, n: 24 });
  it('จำนวนวันที่มีข้อมูล และค่าเฉลี่ย AQI / PM2.5', () => {
    const s = monthSummary([d('2026-12-01', 20, 10), d('2026-12-02', 40, 20), d('2026-12-03', null, null)]);
    expect(s).toEqual({ days: 2, aqiAvg: 30, pm25Avg: 15 });
  });
  it('ไม่มีข้อมูล', () => {
    expect(monthSummary([])).toEqual({ days: 0, aqiAvg: null, pm25Avg: null });
  });
});
