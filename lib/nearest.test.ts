import { describe, expect, test } from 'vitest';
import { distanceKm, formatKm, nearestStation, NEAR_LIMIT_KM } from './nearest';

describe('distanceKm', () => {
  test('same point is 0', () => {
    expect(distanceKm(18.8, 98.95, 18.8, 98.95)).toBeCloseTo(0, 6);
  });
  test('Chiang Mai -> Bangkok is roughly 580 km', () => {
    const km = distanceKm(18.7883, 98.9853, 13.7563, 100.5018);
    expect(km).toBeGreaterThan(560);
    expect(km).toBeLessThan(600);
  });
  test('one degree of latitude is about 111 km', () => {
    expect(distanceKm(10, 100, 11, 100)).toBeCloseTo(111.2, 0);
  });
});

describe('nearestStation', () => {
  const s = (slug: string, lat: number | null, lng: number | null) => ({ slug, lat, lng });
  test('picks the closest and skips stations without coordinates', () => {
    const list = [s('none', null, null), s('bkk', 13.75, 100.5), s('cnx', 18.79, 98.98)];
    const r = nearestStation(18.8, 99.0, list);
    expect(r?.station.slug).toBe('cnx');
    expect(r!.km).toBeLessThan(NEAR_LIMIT_KM);
  });
  test('null when no station has coordinates', () => {
    expect(nearestStation(18.8, 99, [s('a', null, null)])).toBeNull();
    expect(nearestStation(18.8, 99, [])).toBeNull();
  });
  test('reports a far station as beyond the limit', () => {
    const r = nearestStation(13.75, 100.5, [s('cnx', 18.79, 98.98)]);
    expect(r!.km).toBeGreaterThan(NEAR_LIMIT_KM);
  });
});

describe('formatKm', () => {
  test('rounds sensibly', () => {
    expect(formatKm(3.14)).toBe('3.1');
    expect(formatKm(9.96)).toBe('10');
    expect(formatKm(48.6)).toBe('49');
  });
});
