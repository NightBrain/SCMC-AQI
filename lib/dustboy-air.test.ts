import { expect, it } from 'vitest';
import type { DustboyHour, DustboyStation } from './dustboy';
import { airOf, dustboyIdOf } from './dustboy-air';

const st: DustboyStation = { id: '12', name: 'A', lat: 18, lng: 98, pm25: 22, avg: true, aqi: 43, stamp: '22/12/2026 10:00' };
const row = (hour: string, pm25: number, over: Partial<DustboyHour> = {}): DustboyHour => ({ station: '12', day: '', hour, pm25, pm10: null, temp: null, hum: null, ...over });

it('ค่าล่าสุดมาจากชั่วโมงสุดท้าย AQI มาจากค่าเฉลี่ย 24 ชม. และชั่วโมงที่ขาดเป็น -', () => {
  const a = airOf(st, [row('2026-12-22 07:00', 28), row('2026-12-22 08:00', 25, { pm10: 40 }), row('2026-12-22 10:00', 18, { pm10: 20, temp: 24, hum: 70 })]);
  expect(a).toMatchObject({ timestamp: '22/12/2026 10:00:00', pm25: 18, pm10: 20, temp: 24, hum: 70, aqi: 43, pm25Avg24h: 22, pm25AvgAt: '10:00' });
  expect(a.history.map((h) => [h.timestamp.slice(11, 16), h.pm25])).toEqual([['07:00', 28], ['08:00', 25], ['09:00', '-'], ['10:00', 18]]);
});

it('กราฟไม่เกิน 24 ชม. และยังไม่มีค่ารายชั่วโมงก็ยังแสดง AQI ได้', () => {
  const rows = Array.from({ length: 30 }, (_, i) => row(new Date(Date.UTC(2026, 11, 21, 5 + i)).toISOString().slice(0, 16).replace('T', ' '), i));
  expect(airOf(st, rows).history).toHaveLength(24);
  expect(airOf(st, [])).toMatchObject({ timestamp: '22/12/2026 10:00:00', aqi: 43, history: [] });
});

it('รหัสจาก slug', () => {
  expect(dustboyIdOf('dustboy-12')).toBe('12');
  expect(dustboyIdOf('dustboy-x')).toBeNull();
  expect(dustboyIdOf(null)).toBeNull();
});
