import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { adaptDustboy, createDustboyService, DUSTBOY_URL } from './dustboy';

const row = (over: object = {}) => ({ id: '5', dustboy_name: 'รพ.สต.ทดสอบ', dustboy_lat: '18.79', dustboy_lng: '98.95', pm25: '30', daily_pm25: '20', log_datetime: '2026-12-22 08:00:00', ...over });
const MIN = 60_000;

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
  const setup = (key: string | undefined = 'k') => {
    const t = { now: 0 };
    const fetchFn = vi.fn(async () => Response.json([row()]));
    return { t, fetchFn, svc: createDustboyService({ key: () => key, fetchFn: fetchFn as unknown as typeof fetch, now: () => t.now }) };
  };

  it('ไม่มี key = ไม่เรียกต้นทาง', async () => {
    const { svc, fetchFn } = setup(' ');
    expect(await svc.get()).toEqual({ state: 'off' });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('ส่ง key ทาง Authorization และเรียกครั้งเดียวต่อ 10 นาที', async () => {
    const { svc, fetchFn, t } = setup();
    await Promise.all([svc.get(), svc.get()]);
    t.now = 9 * MIN;
    expect(await svc.get()).toMatchObject({ state: 'ok', stale: false });
    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(DUSTBOY_URL);
    expect(init.headers).toMatchObject({ Authorization: 'Bearer k' });
    t.now = 10 * MIN;
    await svc.get();
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('ต้นทางล่ม: ส่งค่าเก่าไม่เกิน 3 ชม. และไม่ลองถี่กว่าเดิม', async () => {
    const { svc, fetchFn, t } = setup();
    await svc.get();
    fetchFn.mockImplementation(async () => new Response('', { status: 503 }));
    t.now = 11 * MIN;
    expect(await svc.get()).toMatchObject({ state: 'ok', stale: true });
    t.now = 12 * MIN;
    await svc.get();
    expect(fetchFn).toHaveBeenCalledTimes(2);
    t.now = 181 * MIN;
    expect(await svc.get()).toEqual({ state: 'error' });
  });
});
