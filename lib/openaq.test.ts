import { describe, expect, test } from 'vitest';
import { aqiFromPm25 } from './history/daily';
import { adaptOpenAq, openaqCoords, parseLocationInfo, openaqErrorText, openaqSearchUrl, parseOpenAqSearch, parseSensors } from './openaq';

const T = Date.parse('2026-12-09T03:00:00Z');
const loc = {
  results: [
    {
      id: 2178,
      coordinates: { latitude: 18.8, longitude: 98.95 },
      sensors: [
        { id: 1, parameter: { name: 'pm25', units: 'µg/m³' } },
        { id: 2, parameter: { name: 'pm10', units: 'µg/m³' } },
        { id: 3, parameter: { name: 'temperature', units: 'c' } },
        { id: 4, parameter: { name: 'relativehumidity', units: '%' } },
        { id: 5, parameter: { name: 'o3', units: 'ppm' } },
      ],
    },
  ],
};
const rec = (sensorsId: number, value: number, utc = '2026-12-09T03:00:00Z') => ({ datetime: { utc }, value, sensorsId });

describe('openaq', () => {
  const sensors = parseSensors(loc)!;

  test('parses sensors and coordinates', () => {
    expect(sensors.get(1)).toEqual({ param: 'pm25', units: 'µg/m³' });
    expect(parseSensors({ results: [] })).toBeNull();
    expect(openaqCoords(loc)).toEqual({ lat: 18.8, lng: 98.95 });
  });

  test('adapts latest values: real PM2.5, Thai AQI from PM2.5, only values with known units', () => {
    const p = adaptOpenAq({ results: [rec(1, 20), rec(2, 31.26), rec(3, 29.5), rec(4, 61), rec(5, 0.03)] }, sensors, T + 60_000);
    const d = p!.data;
    expect(d).toMatchObject({ pm25: 20, pm10: 31.3, temp: 29.5, hum: 61, o3: '-', timestamp: '09/12/2026 10:00:00', wind_speed: '-' });
    expect(d.aqi).toBe(aqiFromPm25(20));
    expect(d.pm25Estimated).toBeUndefined();
    expect(d.avgNone).toBe(true);
  });

  test('rejects: no PM2.5, wrong units, stale (>6 h), unknown sensors', () => {
    expect(adaptOpenAq({ results: [rec(3, 29.5)] }, sensors, T)).toBeNull();
    const ppb = new Map(sensors).set(1, { param: 'pm25', units: 'ppb' });
    expect(adaptOpenAq({ results: [rec(1, 20)] }, ppb, T)).toBeNull();
    expect(adaptOpenAq({ results: [rec(1, 20)] }, sensors, T + 7 * 3600_000)).toBeNull();
    expect(adaptOpenAq({ results: [rec(99, 20)] }, sensors, T)).toBeNull();
    expect(adaptOpenAq({}, sensors, T)).toBeNull();
    expect(adaptOpenAq({ results: [rec(1, -3)] }, sensors, T)).toBeNull();
  });

  test('location info feeds the source detail', () => {
    const info = parseLocationInfo({ results: [{ name: 'Airotec CMRU', provider: { name: 'Airotec' }, owner: { name: 'Someone' } }] }, '2178');
    expect(info).toEqual({ station: 'Airotec CMRU', org: 'Airotec', href: 'https://explore.openaq.org/locations/2178' });
    expect(parseLocationInfo({}, '../x').href).toBeUndefined();
    expect(adaptOpenAq({ results: [rec(1, 20)] }, sensors, T, info)?.data.source).toEqual(info);
    expect(adaptOpenAq({ results: [rec(1, 20)] }, sensors, T)?.data.source).toBeUndefined();
  });

  test('ignores out-of-range humidity but keeps PM2.5', () => {
    const d = adaptOpenAq({ results: [rec(1, 20), rec(4, 250)] }, sensors, T)!.data;
    expect(d.hum).toBe('-');
  });

  test('search url caps the radius; results sorted by distance with age labels', () => {
    expect(openaqSearchUrl(18.8, 98.95, 99999)).toContain('radius=25000');
    expect(openaqSearchUrl(18.8, 98.95)).toContain('parameters_id=2');
    const r = parseOpenAqSearch(
      {
        results: [
          { id: 2, name: 'Far', coordinates: { latitude: 19.0, longitude: 99.2 }, provider: { name: 'PCD' }, datetimeLast: { utc: '2026-12-09T02:00:00Z' } },
          { id: 1, name: 'Near', coordinates: { latitude: 18.801, longitude: 98.951 }, provider: { name: 'Airotec' }, datetimeLast: { utc: '2026-11-01T00:00:00Z' } },
        ],
      },
      { lat: 18.8, lng: 98.95 },
      T,
    )!;
    expect(r.map((x) => x.id)).toEqual(['1', '2']);
    expect(r[0].detail).toContain('Airotec');
    expect(r[0].detail).toContain('วัน');
    expect(r[1].detail).toContain('ชม.');
    expect(parseOpenAqSearch({}, { lat: 0, lng: 0 })).toBeNull();
  });

  test('error text by status', () => {
    expect(openaqErrorText(200)).toBeNull();
    expect(openaqErrorText(401)).toContain('key');
    expect(openaqErrorText(404)).toContain('ไม่พบ');
    expect(openaqErrorText(429)).toContain('โควตา');
    expect(openaqErrorText(500)).toContain('500');
  });
});
