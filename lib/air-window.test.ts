import { describe, expect, test } from 'vitest';
import { avgAtSeven, mergeHourly, pointAtSeven, windowFor, withHeldAvg } from './air-window';

const pad = (n: number) => String(n).padStart(2, '0');
// แถวรายชั่วโมง ตั้งแต่ (day hour) เป็นจำนวน count ชั่วโมงต่อเนื่อง ค่า pm25 = f(index)
function hours(startDay: number, startHour: number, count: number, f: (i: number) => number = () => 20) {
  const rows: Array<{ timestamp: string; pm25: number }> = [];
  for (let i = 0; i < count; i++) {
    const t = startHour + i;
    const day = startDay + Math.floor(t / 24);
    rows.push({ timestamp: `${pad(day)}/12/2026 ${pad(t % 24)}:00:00`, pm25: f(i) });
  }
  return rows;
}

describe('windowFor', () => {
  test('after 07:00 the window ends today 07:00, before 07:00 it ends yesterday 07:00', () => {
    expect(windowFor('08/12/2026 17:00:00')?.day).toBe('2026-12-08');
    expect(windowFor('08/12/2026 07:00:00')?.day).toBe('2026-12-08');
    expect(windowFor('08/12/2026 06:00:00')?.day).toBe('2026-12-07');
    expect(windowFor('01/01/2027 03:00:00')?.day).toBe('2026-12-31');
  });
  test('daily data without a time has no window', () => {
    expect(windowFor('08/12/2026')).toBeNull();
    expect(windowFor(undefined)).toBeNull();
  });
});

describe('avgAtSeven', () => {
  test('averages the 24 hours 08:00 yesterday .. 07:00 today, ignoring later hours', () => {
    // 07/12 08:00 .. 08/12 07:00 = 24 ชม. ค่า 10, หลังจากนั้น 100 (ต้องไม่ถูกนับ)
    const rows = [...hours(7, 8, 24, () => 10), ...hours(8, 8, 10, () => 100)];
    const h = avgAtSeven(rows, '08/12/2026 17:00:00');
    expect(h).toEqual({ day: '2026-12-08', avg: 10, n: 24 });
  });
  test('the hour before the window (07:00 yesterday) is not counted', () => {
    const rows = [{ timestamp: '07/12/2026 07:00:00', pm25: 500 }, ...hours(7, 8, 24, () => 10)];
    expect(avgAtSeven(rows, '08/12/2026 12:00:00')?.avg).toBe(10);
  });
  test('too few hours (under 18) = null, 18+ is enough', () => {
    expect(avgAtSeven(hours(7, 18, 14), '08/12/2026 17:00:00')).toBeNull();
    expect(avgAtSeven(hours(7, 14, 18), '08/12/2026 07:00:00')?.n).toBe(18);
  });
  test('duplicate times count once, invalid values are skipped', () => {
    const rows = [...hours(7, 8, 24, () => 10), { timestamp: '08/12/2026 07:00:00', pm25: 10 }, { timestamp: '08/12/2026 06:00:00', pm25: '-' as unknown as number }];
    expect(avgAtSeven(rows, '08/12/2026 09:00:00')).toMatchObject({ n: 24, avg: 10 });
  });
  test('value does not change through the day (only hours inside the window count)', () => {
    const rows = hours(7, 8, 48, (i) => i); // ค่าเพิ่มทีละชั่วโมง ต่อเนื่องเกินช่วง
    const at9 = avgAtSeven(rows, '08/12/2026 09:00:00');
    const at17 = avgAtSeven(rows, '08/12/2026 17:00:00');
    expect(at9?.avg).toBe(at17?.avg);
  });
});

describe('withHeldAvg', () => {
  test('sets the average, the AQI computed from it and the 07:00 label without touching the input', () => {
    const data = { aqi: 47, pm25: 17.3, pm25Avg24h: 16.3, timestamp: '08/12/2026 17:00:00' };
    const out = withHeldAvg(data, { day: '2026-12-08', avg: 20, n: 24 });
    expect(out).toMatchObject({ pm25Avg24h: 20, aqi: 38, pm25AvgAt: '07:00', pm25: 17.3 });
    expect(data.aqi).toBe(47);
  });

  test('a real held average clears the "no 24h average" flag', () => {
    const out = withHeldAvg({ aqi: 10, pm25: 5, avgNone: true }, { day: '2026-12-08', avg: 20, n: 24 });
    expect(out.avgNone).toBe(false);
  });
});

describe('pointAtSeven', () => {
  test('keeps the reading, its time and its source for the 07:00 round', () => {
    expect(pointAtSeven({ timestamp: '09/12/2026 10:00:00', pm25: 13.456 }, 'u')).toEqual({ day: '2026-12-09', avg: 13.46, n: 1, at: '10:00', src: 'u' });
    expect(pointAtSeven({ timestamp: '09/12/2026 06:00:00', pm25: 5 }, 'u')?.day).toBe('2026-12-08');
  });
  test('refuses data without a time or a usable PM2.5', () => {
    expect(pointAtSeven({ timestamp: '09/12/2026', pm25: 5 }, 'u')).toBeNull();
    expect(pointAtSeven({ timestamp: '09/12/2026 10:00:00', pm25: '-' }, 'u')).toBeNull();
    expect(pointAtSeven({ timestamp: '09/12/2026 10:00:00', pm25: -1 }, 'u')).toBeNull();
  });
  test('withHeldAvg keeps avgNone and the real time for a point value', () => {
    const out = withHeldAvg({ aqi: 90, pm25: 40, avgNone: true }, { day: '2026-12-09', avg: 13.5, n: 1, at: '10:00', src: 'u' });
    expect(out).toMatchObject({ pm25Avg24h: 13.5, pm25AvgAt: '10:00', avgNone: true, aqi: 23 });
  });
});

describe('mergeHourly', () => {
  test('adds the reading, counts one time once, sorts and ignores unusable data', () => {
    const a = mergeHourly([], { timestamp: '09/12/2026 10:00:00', pm25: 14.5 });
    expect(a).toEqual([{ timestamp: '09/12/2026 10:00:00', pm25: 14.5 }]);
    const b = mergeHourly(a, { timestamp: '09/12/2026 09:00:00', pm25: 10 });
    expect(b.map((r) => r.timestamp)).toEqual(['09/12/2026 09:00:00', '09/12/2026 10:00:00']);
    expect(mergeHourly(b, { timestamp: '09/12/2026 10:00:00', pm25: 20 }).find((r) => r.timestamp.endsWith('10:00:00'))?.pm25).toBe(20);
    expect(mergeHourly(b, { timestamp: '09/12/2026', pm25: 5 })).toEqual(b);
    expect(mergeHourly(b, { timestamp: '09/12/2026 11:00:00', pm25: '-' })).toEqual(b);
    expect(mergeHourly([], { timestamp: 'x', pm25: 1 })).toEqual([]);
  });
  test('drops anything older than 48 hours from the newest reading', () => {
    const rows = hours(5, 0, 24 * 4, () => 10); // 05/12 00:00 .. 08/12 23:00
    const out = mergeHourly(rows, { timestamp: '09/12/2026 00:00:00', pm25: 10 });
    expect(out[0].timestamp).toBe('07/12/2026 00:00:00');
    expect(out).toHaveLength(49);
  });
  test('hourly values accumulated for ~a day give a real 07:00 average', () => {
    let buf: Array<{ timestamp: string; pm25: number }> = [];
    for (const r of hours(8, 8, 24, (i) => i + 1)) buf = mergeHourly(buf, r); // 08/12 08:00 .. 09/12 07:00
    const h = avgAtSeven(buf, '09/12/2026 07:00:00');
    expect(h).toMatchObject({ day: '2026-12-09', n: 24, avg: 12.5 });
  });
});

