import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createAirService } from './air-server';

const good = (aqi: number) => ({
  status: 'success',
  data: { aqi, temp: 28.3, timestamp: '20/11/2026 11:00:00', history: [] },
});

function jsonResponse(body: unknown, init?: ResponseInit) {
  return new Response(JSON.stringify(body), { status: 200, ...init });
}

describe('createAirService', () => {
  let t = 0;
  const now = () => t;
  beforeEach(() => {
    t = 1_000_000;
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  test('returns fresh payload and caches within ttl', async () => {
    const fetchFn = vi.fn(async () => jsonResponse(good(22)));
    const svc = createAirService({ fetchFn, now, ttlMs: 300_000 });
    const a = await svc.get();
    t += 299_000;
    const b = await svc.get();
    expect(a).toEqual({ payload: good(22), stale: false });
    expect(b).toEqual({ payload: good(22), stale: false });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  test('refetches after ttl expires', async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(good(22)))
      .mockResolvedValueOnce(jsonResponse(good(30)));
    const svc = createAirService({ fetchFn, now, ttlMs: 300_000 });
    await svc.get();
    t += 300_001;
    const r = await svc.get();
    expect(r?.payload.data.aqi).toBe(30);
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  test('serves stale payload when upstream throws', async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(good(22)))
      .mockRejectedValueOnce(new Error('network down'));
    const svc = createAirService({ fetchFn, now, ttlMs: 300_000 });
    await svc.get();
    t += 400_000;
    const r = await svc.get();
    expect(r).toEqual({ payload: good(22), stale: true });
  });

  test('serves stale when upstream returns HTML or status!=="success", keeping the good cache', async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(good(22)))
      .mockResolvedValueOnce(new Response('<html>502 Bad Gateway</html>', { status: 200 }))
      .mockResolvedValueOnce(jsonResponse({ status: 'error', data: null }))
      .mockResolvedValueOnce(new Response('oops', { status: 500 }));
    const svc = createAirService({ fetchFn, now, ttlMs: 300_000 });
    await svc.get();
    for (let i = 0; i < 3; i++) {
      t += 400_000;
      const r = await svc.get();
      expect(r).toEqual({ payload: good(22), stale: true });
    }
  });

  test('returns null when upstream fails and there is no cache', async () => {
    const fetchFn = vi.fn(async () => {
      throw new Error('down');
    });
    const svc = createAirService({ fetchFn, now, ttlMs: 300_000 });
    expect(await svc.get()).toBeNull();
  });

  test('dedupes concurrent calls while refreshing', async () => {
    let resolve!: (r: Response) => void;
    const fetchFn = vi.fn(
      () => new Promise<Response>((r) => {
        resolve = r;
      }),
    );
    const svc = createAirService({ fetchFn, now, ttlMs: 300_000 });
    const all = Promise.all([svc.get(), svc.get(), svc.get(), svc.get(), svc.get()]);
    resolve(jsonResponse(good(22)));
    const results = await all;
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(results.every((r) => r?.payload.data.aqi === 22)).toBe(true);
  });

  test('aborts after timeoutMs', async () => {
    vi.useFakeTimers();
    const fetchFn = vi.fn(
      (_url: string | URL | Request, init?: RequestInit) =>
        new Promise<Response>((_res, rej) => {
          init?.signal?.addEventListener('abort', () => rej(new Error('aborted')));
        }),
    );
    const svc = createAirService({ fetchFn, now, ttlMs: 300_000, timeoutMs: 8000 });
    const p = svc.get();
    await vi.advanceTimersByTimeAsync(8001);
    expect(await p).toBeNull();
  });
});

describe('createAirService: ค่าเฉลี่ย 24 ชม. ณ 07:00 ของต้นทางที่มีประวัติแค่ 24 ชม. (เช่น CMU)', () => {
  const pad = (n: number) => String(n).padStart(2, '0');
  // ประวัติรายชั่วโมง 24 ชม. ล่าสุด + ค่าปัจจุบัน จบที่ (วันที่ 08/12 ชั่วโมง endHour) ค่า PM2.5 = pm
  function cmu(endHour: number, pm: number, last = pm) {
    const rows = [];
    for (let i = 23; i >= 0; i--) {
      const t = 24 * 8 + endHour - i - 1; // ชั่วโมงสัมบูรณ์ (วัน*24+ชม.) ของแถวก่อนหน้าปัจจุบัน
      rows.push({ timestamp: `${pad(Math.floor(t / 24))}/12/2026 ${pad(t % 24)}:00:00`, pm25: pm, aqi: '-' });
    }
    return { status: 'success', data: { aqi: 47, temp: 30, pm25: last, pm25Avg24h: 16.3, timestamp: `08/12/2026 ${pad(endHour)}:00:00`, history: rows } };
  }
  const memStore = () => {
    let v: { day: string; avg: number; n: number } | null = null;
    return { get value() { return v; }, load: async () => v, save: async (h: { day: string; avg: number; n: number }) => { v = h; } };
  };

  test('after 07:00 the average is computed once, remembered, and stays the same while hourly values change', async () => {
    const store = memStore();
    let body = cmu(8, 20); // 08:00: ประวัติยังครอบคลุมรอบ 07:00 เกือบครบ
    const fetchFn = vi.fn(async () => jsonResponse(body));
    const svc = createAirService({ fetchFn, ttlMs: 0, held: store });
    const a = await svc.get();
    expect(a!.payload.data).toMatchObject({ pm25Avg24h: 20, pm25AvgAt: '07:00', aqi: 38 });
    expect(store.value).toMatchObject({ day: '2026-12-08', avg: 20 });

    // บ่าย: ประวัติไม่ครอบคลุมรอบ 07:00 แล้ว และฝุ่นรายชั่วโมงพุ่ง แต่ค่าเฉลี่ยยังเป็นของรอบ 07:00
    body = cmu(17, 90);
    const b = await svc.get();
    expect(b!.payload.data).toMatchObject({ pm25: 90, pm25Avg24h: 20, pm25AvgAt: '07:00', aqi: 38 });
  });

  test('a restart in the afternoon still finds the remembered value', async () => {
    const store = memStore();
    await store.save({ day: '2026-12-08', avg: 12.5, n: 24 });
    const svc = createAirService({ fetchFn: (async () => jsonResponse(cmu(17, 90))) as unknown as typeof fetch, ttlMs: 0, held: store });
    const r = await svc.get();
    expect(r!.payload.data).toMatchObject({ pm25Avg24h: 12.5, pm25AvgAt: '07:00' });
  });

  test('a remembered value from an earlier day is not used (falls back to the source value)', async () => {
    const store = memStore();
    await store.save({ day: '2026-12-07', avg: 12.5, n: 24 });
    const svc = createAirService({ fetchFn: (async () => jsonResponse(cmu(17, 90))) as unknown as typeof fetch, ttlMs: 0, held: store });
    const r = await svc.get();
    expect(r!.payload.data).toMatchObject({ pm25Avg24h: 16.3, aqi: 47 });
    expect((r!.payload.data as Record<string, unknown>).pm25AvgAt).toBeUndefined();
  });

  test('without a store the source values are untouched', async () => {
    const svc = createAirService({ fetchFn: (async () => jsonResponse(cmu(8, 20))) as unknown as typeof fetch, ttlMs: 0 });
    const r = await svc.get();
    expect(r!.payload.data).toMatchObject({ pm25Avg24h: 16.3, aqi: 47 });
  });

  test('a failing store does not break the response', async () => {
    const store = { load: async () => { throw new Error('db down'); }, save: async () => { throw new Error('db down'); } };
    const svc = createAirService({ fetchFn: (async () => jsonResponse(cmu(8, 20))) as unknown as typeof fetch, ttlMs: 0, held: store });
    const r = await svc.get();
    expect(r!.payload.data).toMatchObject({ pm25Avg24h: 20, pm25AvgAt: '07:00' });
  });
});

describe('createAirService with WAQI', () => {
  const url = 'https://api.waqi.info/feed/@5775/';
  const base = Date.parse('2026-12-09T03:00:00Z');
  const body = {
    status: 'ok',
    data: { aqi: 55, iaqi: { pm25: { v: 55 }, t: { v: 30 }, h: { v: 50 } }, time: { v: (base + 7 * 3600_000) / 1000, iso: '2026-12-09T10:00:00+07:00' } },
  };
  let t = base + 60_000;
  const now = () => t;

  test('no token: nothing is fetched and no data is returned', async () => {
    const fetchFn = vi.fn();
    const svc = createAirService({ url, now, fetchFn: fetchFn as unknown as typeof fetch, apiKey: async () => null });
    expect(await svc.get()).toBeNull();
    expect(fetchFn).not.toHaveBeenCalled();
  });

  test('adds the token to the request, adapts the response, caches 5 minutes', async () => {
    const fetchFn = vi.fn(async () => jsonResponse(body));
    const svc = createAirService({ url, now, fetchFn: fetchFn as unknown as typeof fetch, apiKey: async (p) => (p === 'waqi' ? 'tokentoken12' : null) });
    const r = await svc.get();
    expect(r!.payload.data).toMatchObject({ temp: 30, timestamp: '09/12/2026 10:00:00', pm25Estimated: true });
    expect(String((fetchFn.mock.calls[0] as unknown[])[0])).toContain('token=tokentoken12');
    t += 4 * 60 * 1000;
    await svc.get();
    expect(fetchFn).toHaveBeenCalledTimes(1);
    t += 2 * 60 * 1000;
    await svc.get();
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  describe('single reading: the first value after 07:00 is held all day', () => {
    type Held = { day: string; avg: number; n: number; at?: string; src?: string };
    const store = () => {
      let v: Held | null = null;
      return { get value() { return v; }, load: async () => v, save: async (h: Held) => { v = h; } };
    };
    const feed = (aqi: number, iso: string, epochMs: number) => ({
      status: 'ok',
      data: { aqi, iaqi: { pm25: { v: aqi }, t: { v: 30 }, h: { v: 50 } }, time: { v: epochMs / 1000, iso } },
    });
    const key = async () => 'tokentoken12';

    test('later readings the same day keep the held PM2.5, AQI and time; the next 07:00 takes a new one', async () => {
      const held = store();
      let clock = Date.parse('2026-12-09T03:05:00Z'); // 10:05 เวลาไทย
      let json: unknown = feed(55, '2026-12-09T10:00:00+07:00', Date.parse('2026-12-09T03:00:00Z'));
      const svc = createAirService({ url, now: () => clock, ttlMs: 0, held, apiKey: key, fetchFn: (async () => jsonResponse(json)) as unknown as typeof fetch });
      const a = (await svc.get())!.payload.data as Record<string, unknown>;
      expect(a).toMatchObject({ pm25AvgAt: '10:00', avgNone: true });
      const heldPm = a.pm25Avg24h as number;
      const heldAqi = a.aqi;

      clock = Date.parse('2026-12-09T08:05:00Z'); // 15:05: ฝุ่นพุ่ง
      json = feed(150, '2026-12-09T15:00:00+07:00', Date.parse('2026-12-09T08:00:00Z'));
      const b = (await svc.get())!.payload.data as Record<string, unknown>;
      expect(b).toMatchObject({ pm25Avg24h: heldPm, aqi: heldAqi, pm25AvgAt: '10:00', avgNone: true });
      expect(b.pm25 as number).toBeGreaterThan(heldPm); // ค่ารายชั่วโมงยังเปลี่ยนตามจริง

      clock = Date.parse('2026-12-10T00:05:00Z'); // วันถัดไป 07:05
      json = feed(30, '2026-12-10T07:00:00+07:00', Date.parse('2026-12-10T00:00:00Z'));
      const c = (await svc.get())!.payload.data as Record<string, unknown>;
      expect(c).toMatchObject({ pm25AvgAt: '07:00', avgNone: true });
      expect(c.pm25Avg24h as number).toBeLessThan(heldPm);
    });

    describe('with the hourly buffer', () => {
      type Buf = { src: string; rows: Array<{ timestamp: string; pm25: number }> };
      const bufStore = (init: Buf | null = null) => {
        let v: Buf | null = init;
        return { get value() { return v; }, load: async () => v, save: async (b: Buf) => { v = b; } };
      };
      const hourRows = (n: number, pm: number) => {
        const rows: Buf['rows'] = [];
        for (let i = n; i >= 1; i--) {
          const t = Date.parse('2026-12-09T00:00:00Z') - i * 3600_000; // 07:00 วันที่ 9 ย้อนไปเป็นชั่วโมง ๆ (เวลาไทยเก็บเป็น local)
          const d = new Date(t + 7 * 3600_000);
          const p2 = (x: number) => String(x).padStart(2, '0');
          rows.push({ timestamp: `${p2(d.getUTCDate())}/12/2026 ${p2(d.getUTCHours())}:00:00`, pm25: pm });
        }
        return rows;
      };

      test('enough accumulated hours: a real 24h average at 07:00 replaces the single value', async () => {
        const held = store();
        const hourly = bufStore({ src: url, rows: hourRows(23, 20) }); // 08:00 เมื่อวาน .. 06:00 วันนี้ = 23 ชม.
        const clock = Date.parse('2026-12-09T00:10:00Z'); // 07:10
        const svc = createAirService({ url, now: () => clock, ttlMs: 0, held, hourly, apiKey: key, fetchFn: (async () => jsonResponse(feed(40, '2026-12-09T07:00:00+07:00', Date.parse('2026-12-09T00:00:00Z')))) as unknown as typeof fetch });
        const d = (await svc.get())!.payload.data as Record<string, unknown>;
        expect(d).toMatchObject({ pm25AvgAt: '07:00', avgNone: false });
        expect(d.pm25Avg24h as number).toBeGreaterThan(19);
        expect(d.pm25Avg24h as number).toBeLessThan(21.5);
        expect(hourly.value?.rows.length).toBe(24);
        expect(hourly.value?.src).toBe(url);
      });

      test('too few hours: falls back to the single held value', async () => {
        const hourly = bufStore({ src: url, rows: hourRows(5, 20) });
        const svc = createAirService({ url, now: () => Date.parse('2026-12-09T03:05:00Z'), ttlMs: 0, held: store(), hourly, apiKey: key, fetchFn: (async () => jsonResponse(feed(55, '2026-12-09T10:00:00+07:00', Date.parse('2026-12-09T03:00:00Z')))) as unknown as typeof fetch });
        const d = (await svc.get())!.payload.data as Record<string, unknown>;
        expect(d).toMatchObject({ pm25AvgAt: '10:00', avgNone: true });
        expect(hourly.value?.rows.length).toBe(6);
      });

      test('a buffer saved for another source URL is discarded', async () => {
        const hourly = bufStore({ src: 'https://api.waqi.info/feed/@A99496/', rows: hourRows(23, 99) });
        const svc = createAirService({ url, now: () => Date.parse('2026-12-09T00:10:00Z'), ttlMs: 0, held: store(), hourly, apiKey: key, fetchFn: (async () => jsonResponse(feed(40, '2026-12-09T07:00:00+07:00', Date.parse('2026-12-09T00:00:00Z')))) as unknown as typeof fetch });
        const d = (await svc.get())!.payload.data as Record<string, unknown>;
        expect(d.avgNone).toBe(true);
        expect(hourly.value?.rows.length).toBe(1);
        expect(hourly.value?.src).toBe(url);
      });

      test('a failing buffer store does not break the response', async () => {
        const hourly = { load: async () => { throw new Error('down'); }, save: async () => { throw new Error('down'); } };
        const svc = createAirService({ url, now: () => Date.parse('2026-12-09T03:05:00Z'), ttlMs: 0, held: store(), hourly, apiKey: key, fetchFn: (async () => jsonResponse(feed(55, '2026-12-09T10:00:00+07:00', Date.parse('2026-12-09T03:00:00Z')))) as unknown as typeof fetch });
        expect((await svc.get())!.payload.data).toMatchObject({ pm25AvgAt: '10:00' });
      });
    });

    test('a value remembered for a different source URL is not reused', async () => {
      const held = store();
      await held.save({ day: '2026-12-09', avg: 99, n: 1, at: '08:00', src: 'https://api.waqi.info/feed/@A99496/' });
      const svc = createAirService({ url, now: () => Date.parse('2026-12-09T03:05:00Z'), ttlMs: 0, held, apiKey: key, fetchFn: (async () => jsonResponse(feed(55, '2026-12-09T10:00:00+07:00', Date.parse('2026-12-09T03:00:00Z')))) as unknown as typeof fetch });
      const d = (await svc.get())!.payload.data as Record<string, unknown>;
      expect(d.pm25Avg24h).not.toBe(99);
      expect(d.pm25AvgAt).toBe('10:00');
      expect(held.value?.src).toBe(url);
    });

    test('still held in memory when the database cannot be written', async () => {
      const broken = { load: async () => null, save: async () => { throw new Error('db down'); } };
      let clock = Date.parse('2026-12-09T03:05:00Z');
      let json: unknown = feed(55, '2026-12-09T10:00:00+07:00', Date.parse('2026-12-09T03:00:00Z'));
      const svc = createAirService({ url, now: () => clock, ttlMs: 0, held: broken, apiKey: key, fetchFn: (async () => jsonResponse(json)) as unknown as typeof fetch });
      const a = (await svc.get())!.payload.data as Record<string, unknown>;
      clock = Date.parse('2026-12-09T08:05:00Z');
      json = feed(150, '2026-12-09T15:00:00+07:00', Date.parse('2026-12-09T08:00:00Z'));
      const b = (await svc.get())!.payload.data as Record<string, unknown>;
      expect(b.pm25Avg24h).toBe(a.pm25Avg24h);
    });
  });

  test('failure is not retried more often than every 60 seconds (quota protection)', async () => {
    const fetchFn = vi.fn(async () => jsonResponse({ status: 'error', data: 'Over quota' }, { status: 429 }));
    const svc = createAirService({ url, now, fetchFn: fetchFn as unknown as typeof fetch, apiKey: async () => 'tokentoken12' });
    expect(await svc.get()).toBeNull();
    t += 30_000;
    expect(await svc.get()).toBeNull();
    expect(fetchFn).toHaveBeenCalledTimes(1);
    t += 31_000;
    await svc.get();
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });
});

describe('createAirService with OpenAQ', () => {
  const url = 'https://api.openaq.org/v3/locations/2178/latest';
  const base = Date.parse('2026-12-09T03:00:00Z');
  const loc = { results: [{ id: 2178, sensors: [{ id: 1, parameter: { name: 'pm25', units: 'µg/m³' } }, { id: 2, parameter: { name: 'temperature', units: 'c' } }] }] };
  const latest = {
    results: [
      { datetime: { utc: '2026-12-09T03:00:00Z' }, value: 20, sensorsId: 1 },
      { datetime: { utc: '2026-12-09T03:00:00Z' }, value: 29.5, sensorsId: 2 },
    ],
  };
  const now = () => base + 60_000;

  test('sends the key as a header, fetches sensors once and adapts the latest values', async () => {
    const fetchFn = vi.fn(async (u: string) => jsonResponse(String(u).endsWith('/latest?limit=100') ? latest : loc));
    const svc = createAirService({ url, now, ttlMs: 0, fetchFn: fetchFn as unknown as typeof fetch, apiKey: async (p) => (p === 'openaq' ? 'openaqkey123' : null) });
    const r = await svc.get();
    expect(r!.payload.data).toMatchObject({ pm25: 20, temp: 29.5, timestamp: '09/12/2026 10:00:00' });
    const init = (fetchFn.mock.calls[0] as unknown as [string, { headers: Record<string, string> }])[1];
    expect(init.headers['X-API-Key']).toBe('openaqkey123');
    expect(String((fetchFn.mock.calls[0] as unknown[])[0])).not.toContain('openaqkey123');
    await svc.get();
    // รอบที่สอง: ใช้รายการเซ็นเซอร์ที่จำไว้ ไม่เรียก /locations/<id> ซ้ำ (3 คำขอ: latest, location, latest)
    expect(fetchFn).toHaveBeenCalledTimes(3);
  });

  test('no key: nothing is fetched', async () => {
    const fetchFn = vi.fn();
    const svc = createAirService({ url, now, fetchFn: fetchFn as unknown as typeof fetch, apiKey: async () => null });
    expect(await svc.get()).toBeNull();
    expect(fetchFn).not.toHaveBeenCalled();
  });
});
