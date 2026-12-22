import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { adaptDustboy, createDustboyService, DUSTBOY_URL, failureOf, hoursOf } from './dustboy';

const row = (over: object = {}) => ({ id: '5', dustboy_name: 'รพ.สต.ทดสอบ', dustboy_lat: '18.79', dustboy_lng: '98.95', pm25: '30', daily_pm25: '20', log_datetime: '2026-12-22 08:00:00', ...over });
const MIN = 60_000;
const HOUR = 60 * MIN;
const none = { pm10: null, temp: null, hum: null };

describe('adaptDustboy', () => {
  it('อ่านสถานี ใช้ค่าเฉลี่ย 24 ชม. ก่อน และคิด AQI ตามเกณฑ์ คพ.', () => {
    expect(adaptDustboy([row()])).toEqual([{ id: '5', name: 'รพ.สต.ทดสอบ', lat: 18.79, lng: 98.95, pm25: 20, avg: true, aqi: 38, stamp: '22/12/2026 08:00' }]);
  });

  it('รับ { data: [...] } และชื่อฟิลด์แบบ latitude/longitude; ไม่มีค่าเฉลี่ย = ใช้ค่ารายชั่วโมง', () => {
    const out = adaptDustboy({ status: true, data: [{ id: 7, name: 'B', latitude: 13.7, longitude: 100.5, pm25: 15 }] });
    expect(out).toEqual([{ id: '7', name: 'B', lat: 13.7, lng: 100.5, pm25: 15, avg: false, aqi: 25, stamp: null }]);
  });

  it('ค่าติดลบหรือว่าง = ไม่มีค่า แต่สถานียังอยู่', () => {
    expect(adaptDustboy([row({ pm25: '-1', daily_pm25: '' })])?.[0]).toMatchObject({ pm25: null, aqi: null });
  });

  it('ข้ามแถวที่ไม่มีพิกัด และไม่เอารหัสซ้ำ', () => {
    expect(adaptDustboy([row(), row(), row({ id: '6', dustboy_lat: null }), row({ id: '8', dustboy_lat: '0', dustboy_lng: '0' })])).toHaveLength(1);
  });

  it('รูปแบบไม่ตรง = null, รายการว่าง = ไม่มีสถานี', () => {
    expect(adaptDustboy({ status: false })).toBeNull();
    expect(adaptDustboy(null)).toBeNull();
    expect(adaptDustboy([{ foo: 1 }])).toBeNull();
    expect(adaptDustboy([])).toEqual([]);
  });
});

describe('createDustboyService', () => {
  beforeEach(() => void vi.spyOn(console, 'warn').mockImplementation(() => {}));
  afterEach(() => void vi.restoreAllMocks());
  // ค่าของชั่วโมงล่าสุดลงแล้วตั้งแต่ต้นชั่วโมง
  const T0 = Date.parse('2026-12-22T08:20:00+07:00');
  const stampAt = (t: number) => new Date(Math.floor(t / HOUR) * HOUR + 7 * HOUR).toISOString().slice(0, 19).replace('T', ' ');
  type Opts = Parameters<typeof createDustboyService>[0];
  const setup = (key: string | undefined = 'k', over: Partial<Opts> = {}) => {
    const t = { now: T0 };
    const fetchFn = vi.fn(async () => Response.json([row({ log_datetime: stampAt(t.now) })]));
    const make = () => createDustboyService({ key: () => key, fetchFn: fetchFn as unknown as typeof fetch, now: () => t.now, ...over });
    return { t, fetchFn, make, svc: make() };
  };

  it('ไม่มี key = ไม่เรียกต้นทาง', async () => {
    const { svc, fetchFn } = setup(' ');
    await svc.refresh();
    expect(await svc.get()).toEqual({ state: 'off' });
    expect(await svc.find('5')).toBeNull();
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('ส่ง key ทาง Authorization และคนเปิดพร้อมกันเรียกต้นทางครั้งเดียว', async () => {
    const { svc, fetchFn } = setup();
    await Promise.all([svc.get(), svc.get(), svc.find('5')]);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(DUSTBOY_URL);
    expect(init.headers).toMatchObject({ Authorization: 'Bearer k' });
  });

  it('ดึงชั่วโมงละครั้งที่นาทีที่ 10 และคนเข้าเว็บได้จากแคชเสมอ', async () => {
    const { svc, fetchFn, t } = setup();
    const at: string[] = [];
    for (let m = 0; m < 180; m++, t.now += MIN) {
      const before = fetchFn.mock.calls.length;
      await svc.refresh();
      if (fetchFn.mock.calls.length > before) at.push(new Date(t.now + 7 * HOUR).toISOString().slice(11, 16));
      expect(await svc.get()).toMatchObject({ state: 'ok', stale: false });
    }
    expect(at).toEqual(['08:20', '09:10', '10:10', '11:10']);
  });

  it('นาทีที่ 10 แล้วค่าใหม่ยังไม่มาหรือต้นทางล่ม: ลองอีกครั้งนาทีที่ 20 แล้วรอชั่วโมงถัดไป', async () => {
    const { svc, fetchFn, t } = setup();
    fetchFn.mockImplementation(async () => Response.json([row({ log_datetime: '2026-12-22 08:00:00' })]));
    const at: string[] = [];
    for (let m = 0; m < 160; m++, t.now += MIN) {
      if (m === 100) fetchFn.mockImplementation(async () => new Response('', { status: 503 })); // 10:00
      const before = fetchFn.mock.calls.length;
      await svc.refresh();
      if (fetchFn.mock.calls.length > before) at.push(new Date(t.now + 7 * HOUR).toISOString().slice(11, 16));
    }
    expect(at).toEqual(['08:20', '09:10', '09:20', '10:10', '10:20']);
    // ค่าล่าสุดได้มาตอน 09:20
    expect(await svc.get()).toMatchObject({ state: 'ok', stale: true });
    t.now = T0 + 60 * MIN + 181 * MIN;
    expect(await svc.get()).toEqual({ state: 'error' });
  });

  it('เปิดเว็บใหม่: ใช้รายการที่เก็บไว้ ไม่ดึงซ้ำในชั่วโมงเดิม และหาชื่อจากรายการเก่าได้', async () => {
    let saved: Awaited<ReturnType<NonNullable<Opts['store']>['load']>> = null;
    const { make, fetchFn, t } = setup('k', { store: { load: async () => saved, save: async (v) => void (saved = v) } });
    const first = await make().get();
    t.now += 30 * MIN;
    const again = make();
    await again.refresh();
    expect(await again.get()).toEqual(first);
    t.now += 200 * MIN;
    expect((await make().find('5'))?.name).toBe('รพ.สต.ทดสอบ');
    expect(await make().find('999')).toBeNull();
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('บอกรอบถัดไปและบันทึกการใช้โควตา', async () => {
    const log: string[] = [];
    const { svc, fetchFn, t } = setup('k', { startCall: async (kind) => async (result, detail) => void log.push(kind + '|' + result + '|' + detail) });
    expect(await svc.status()).toEqual({ on: true, at: null, hour: null, nextAt: T0 });
    await svc.refresh();
    expect(await svc.status()).toEqual({ on: true, at: T0, hour: T0 - 20 * MIN, nextAt: T0 + 50 * MIN });
    fetchFn.mockImplementation(async () => new Response('', { status: 503 }));
    t.now = T0 + 50 * MIN;
    await svc.refresh();
    expect((await svc.status()).nextAt).toBe(T0 + 60 * MIN);
    expect(log).toEqual(['stations|ok|1 สถานี', 'stations|error|HTTP 503']);
  });

  it('ส่งค่ารายชั่วโมงไปเก็บ ฐานข้อมูลล่มแผนที่ยังใช้ได้', async () => {
    const saveHours = vi.fn(async () => Promise.reject(new Error('db')));
    const { svc } = setup('k', { saveHours });
    expect(await svc.get()).toMatchObject({ state: 'ok' });
    expect(saveHours).toHaveBeenCalledWith([
      { station: '5', day: '2026-12-23', hour: '2026-12-22 08:00', pm25: 30, ...none },
      { station: '*', day: '2026-12-23', hour: '2026-12-22 08:00', pm25: null, ...none },
    ]);
  });
});

describe('hoursOf', () => {
  const now = Date.parse('2026-12-22T07:20:00+07:00');
  it('07:00 นับเข้าวันนั้น ข้ามสถานีที่ค้างนาน นาฬิกาล่วงหน้า หรือไม่มีค่า', () => {
    const rows = [
      row({ log_datetime: '2026-12-22 07:00:00', pm10: 41, temp: 25.5, humid: 60 }),
      row({ id: '6', log_datetime: '2026-12-22 06:00:00', pm25: 8, temp: 0, humid: 0 }),
      row({ id: '7', log_datetime: '2026-12-20 07:00:00' }),
      row({ id: '8', log_datetime: '2026-12-22 09:00:00' }),
      row({ id: '9', log_datetime: '2026-12-22 07:00:00', pm25: '-1' }),
    ];
    expect(hoursOf(rows, now)).toEqual([
      { station: '5', day: '2026-12-22', hour: '2026-12-22 07:00', pm25: 30, pm10: 41, temp: 25.5, hum: 60 },
      { station: '6', day: '2026-12-22', hour: '2026-12-22 06:00', pm25: 8, ...none },
      { station: '*', day: '2026-12-22', hour: '2026-12-22 07:00', pm25: null, ...none },
    ]);
    expect(hoursOf({ status: false }, now)).toEqual([]);
  });
});

describe('failureOf', () => {
  it('บอกว่าโควตาเต็ม และไม่พิมพ์ key ที่ต้นทางส่งกลับมา', async () => {
    expect(await failureOf(new Response('{"status":false,"error":"This API key has reached the time limit for this method"}', { status: 401 }), 'abc123')).toEqual({
      text: 'HTTP 401 This API key has reached the time limit for this method (โควตาต่อชั่วโมงเต็ม)',
      limit: true,
    });
    expect(await failureOf(new Response('{"status":false,"error":"Invalid API key abc123"}', { status: 403 }), 'abc123')).toEqual({
      text: 'HTTP 403 Invalid API key *** (ตรวจ DUSTBOY_API_KEY ใน .env)',
      limit: false,
    });
  });
});
