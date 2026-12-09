import { describe, expect, test } from 'vitest';
import { aqiFromPm25 } from './history/daily';
import { adaptWaqi, parseWaqiSearch, pm10FromAqi, pm25FromAqi, waqiCoords, waqiErrorText, withToken } from './waqi';

const T = Date.parse('2026-12-09T03:00:00Z');
// เหมือนของจริง: v = เวลาท้องถิ่น (+07:00) นับเสมือนเป็น UTC (ล้ำหน้าเวลาจริง 7 ชม.) ต้องไม่ถูกใช้
const feed = (over: Record<string, unknown> = {}, time: number = T) => ({
  status: 'ok',
  data: {
    aqi: 64,
    city: { geo: [18.8, 98.95], name: 'Chiang Mai' },
    iaqi: { pm25: { v: 64 }, pm10: { v: 40 }, t: { v: 28 }, h: { v: 55 }, p: { v: 1008 }, w: { v: 1.5 }, o3: { v: 20 }, ...over },
    time: { v: (time + 7 * 3600_000) / 1000, s: new Date(time + 7 * 3600_000).toISOString().slice(0, 19).replace('T', ' '), tz: '+07:00', iso: new Date(time + 7 * 3600_000).toISOString().slice(0, 19) + '+07:00' },
  },
});

describe('waqi', () => {
  test('inverts US AQI to concentration at the breakpoints', () => {
    expect(pm25FromAqi(0)).toBe(0);
    expect(pm25FromAqi(50)).toBe(12);
    expect(pm25FromAqi(51)).toBeCloseTo(12.1, 5);
    expect(pm25FromAqi(100)).toBeCloseTo(35.4, 5);
    expect(pm25FromAqi(150)).toBeCloseTo(55.4, 5);
    expect(pm25FromAqi(-1)).toBeNull();
    expect(pm25FromAqi(501)).toBeNull();
    expect(pm10FromAqi(50)).toBe(54);
    expect(pm10FromAqi(100)).toBe(154);
  });

  test('adapts a feed: estimated PM2.5, Thai AQI recomputed, gases not copied', () => {
    const p = adaptWaqi(feed(), T + 60_000);
    expect(p?.status).toBe('success');
    const d = p!.data;
    expect(d.timestamp).toBe('09/12/2026 10:00:00');
    expect(d.pm25).toBeCloseTo(Math.round((12.1 + (13 / 49) * 23.3) * 10) / 10, 5);
    expect(d.aqi).toBe(aqiFromPm25(d.pm25 as number));
    expect(d.aqi).not.toBe(64); // ไม่ใช่ AQI สหรัฐฯ ของ WAQI
    expect(d).toMatchObject({ temp: 28, hum: 55, press: 1008, wind_speed: 1.5, wind_dir: '-', o3: '-', co: '-', pm25Estimated: true, avgNone: true });
    expect((d.history ?? []).length).toBe(1);
  });

  test('rejects: not ok, no PM2.5, stale (>6 h) or future timestamps', () => {
    expect(adaptWaqi({ status: 'error', data: 'Invalid key' }, T)).toBeNull();
    expect(adaptWaqi(feed({ pm25: undefined }), T)).toBeNull();
    expect(adaptWaqi(feed(), T + 7 * 3600_000)).toBeNull();
    expect(adaptWaqi(feed(), T + 5 * 3600_000)).not.toBeNull();
    expect(adaptWaqi(feed(), T - 2 * 3600_000)).toBeNull();
    expect(adaptWaqi(null, T)).toBeNull();
  });

  test('source detail: station, originating agency (not WAQI) and a safe link', () => {
    const f = feed();
    (f.data as Record<string, unknown>).city = { geo: [18.8, 98.95], name: '  ประตูหน้า มช.  ', url: 'https://aqicn.org/station/@99496' };
    (f.data as Record<string, unknown>).attributions = [{ url: 'https://waqi.info/', name: 'World Air Quality Index Project' }, { url: 'https://www.cmuccdc.org/', name: 'Chiang Mai Univ CCDC' }];
    expect(adaptWaqi(f, T + 60_000)?.data.source).toEqual({ station: 'ประตูหน้า มช.', org: 'Chiang Mai Univ CCDC', href: 'https://aqicn.org/station/@99496' });
    (f.data as Record<string, unknown>).city = { name: 'x', url: 'https://evil.example/station/1' };
    expect(adaptWaqi(f, T + 60_000)?.data.source?.href).toBeUndefined();
    (f.data as Record<string, unknown>).attributions = [{ url: 'https://waqi.info/', name: 'World Air Quality Index Project' }];
    expect(adaptWaqi(f, T + 60_000)?.data.source?.org).toBeUndefined();
  });

  test('time comes from iso / s+tz, never from the local-as-UTC field v', () => {
    const noIso = feed();
    delete (noIso.data.time as Record<string, unknown>).iso;
    expect(adaptWaqi(noIso, T + 60_000)?.data.timestamp).toBe('09/12/2026 10:00:00');
    const bad = feed();
    delete (bad.data.time as Record<string, unknown>).iso;
    delete (bad.data.time as Record<string, unknown>).tz;
    expect(adaptWaqi(bad, T + 60_000)).toBeNull();
  });

  test('coords, search parsing, error text, token url', () => {
    expect(waqiCoords(feed())).toEqual({ lat: 18.8, lng: 98.95 });
    expect(waqiCoords({ status: 'ok', data: {} })).toBeNull();
    const found = parseWaqiSearch({ status: 'ok', data: [{ uid: 5775, aqi: '64', time: { stime: '2026-12-09 10:00:00' }, station: { name: 'Chiang Mai', geo: [18.8, 98.95] } }, { uid: 'x', station: { name: 'bad' } }, { uid: 'A99496', aqi: '21', time: { stime: '2026-12-09 10:00:00' }, station: { name: 'GAIA' } }] });
    expect(found).toEqual([{ id: '5775', name: 'Chiang Mai', detail: 'AQI 64 · 2026-12-09 10:00', lat: 18.8, lng: 98.95 }, { id: 'A99496', name: 'GAIA', detail: 'AQI 21 · 2026-12-09 10:00', lat: null, lng: null }]);
    expect(parseWaqiSearch({ status: 'error' })).toBeNull();
    expect(waqiErrorText({ status: 'error', data: 'Invalid key' })).toContain('token');
    expect(waqiErrorText({ status: 'error', data: { message: 'Over quota' } })).toContain('โควตา');
    expect(waqiErrorText({ status: 'ok' })).toBeNull();
    expect(withToken('https://api.waqi.info/feed/@5775/', 'abc12345')).toBe('https://api.waqi.info/feed/@5775/?token=abc12345');
  });
});
