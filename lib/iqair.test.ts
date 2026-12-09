import { describe, expect, test } from 'vitest';
import { aqiFromPm25 } from './history/daily';
import { adaptIqAir, createKeyStore, iqairCoords, iqairErrorText, maskKey, validIqAirKey, withKey } from './iqair';

const sample = {
  status: 'success',
  data: {
    city: 'Lamphun',
    location: { type: 'Point', coordinates: [99.0, 18.58] },
    current: {
      pollution: { ts: '2026-12-09T03:00:00.000Z', aqius: 80, mainus: 'p2', p2: { conc: 25.4, aqius: 80 } },
      weather: { ts: '2026-12-09T03:00:00.000Z', tp: 31, pr: 1012, hu: 45, ws: 2.1, wd: 120 },
    },
  },
};

describe('iqair', () => {
  test('adapts a city response to the CMU shape with Thai AQI from PM2.5', () => {
    const p = adaptIqAir(sample);
    expect(p?.status).toBe('success');
    expect(p?.data.timestamp).toBe('09/12/2026 10:00:00');
    expect(p?.data.pm25).toBe(25.4);
    expect(p?.data.aqi).toBe(aqiFromPm25(25.4)); // คำนวณตามเกณฑ์ คพ. จาก PM2.5
    expect(p?.data.aqi).not.toBe(80); // ไม่ใช่ aqius ของ IQAir
    expect(p?.data.temp).toBe(31);
    expect(p?.data.hum).toBe(45);
    expect(p?.data.co).toBe('-');
    expect((p?.data.history ?? []).length).toBe(1);
  });

  test('no PM2.5 concentration -> no AQI (never reuse the US AQI)', () => {
    const noConc = { ...sample, data: { ...sample.data, current: { ...sample.data.current, pollution: { ts: sample.data.current.pollution.ts, aqius: 80, mainus: 'p2' } } } };
    const p = adaptIqAir(noConc);
    expect(p?.data.aqi).toBe('-');
    expect(p?.data.pm25).toBe('-');
  });

  test('rejects failures and malformed bodies', () => {
    expect(adaptIqAir({ status: 'fail', data: { message: 'incorrect_api_key' } })).toBeNull();
    expect(adaptIqAir(null)).toBeNull();
    expect(adaptIqAir({ status: 'success', data: {} })).toBeNull();
    expect(iqairErrorText({ status: 'fail', data: { message: 'call_limit_reached' } })).toMatch(/โควตา/);
    expect(iqairErrorText({ status: 'fail', data: { message: 'Forbidden' } })).toMatch(/ปฏิเสธ key/);
    expect(iqairErrorText(sample)).toBeNull();
  });

  test('coords, key validation, masking and url key', () => {
    expect(iqairCoords(sample)).toEqual({ lat: 18.58, lng: 99.0 });
    expect(iqairCoords({})).toBeNull();
    expect(validIqAirKey('abcd-1234_EFGH')).toBe(true);
    expect(validIqAirKey('short')).toBe(false);
    expect(validIqAirKey('has space 12345')).toBe(false);
    expect(validIqAirKey('a&b=c12345678')).toBe(false);
    expect(maskKey('abcdefgh1234')).toBe('••••••••1234');
    expect(withKey('https://api.airvisual.com/v2/city?city=A&state=B&country=C', 'k1234567')).toContain('&key=k1234567');
  });

  test('key store: db value wins, falls back to env, clear works', async () => {
    const mem = new Map<string, unknown>();
    const repo = { getSetting: async (k: string) => mem.get(k) ?? null, setSetting: async (k: string, v: unknown) => void mem.set(k, v) };
    const s = createKeyStore(() => repo, { IQAIR_API_KEY: 'envkey1234' } as unknown as NodeJS.ProcessEnv);
    expect(await s.get()).toBe('envkey1234');
    await s.set('  dbkey12345  ');
    expect(await s.get()).toBe('dbkey12345');
    await s.clear();
    expect(await s.get()).toBe('envkey1234');
    expect(await createKeyStore(() => null, {} as unknown as NodeJS.ProcessEnv).get()).toBeNull();
  });
});
