import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDustboyHistory, createRowReader, hourlyRow, lastFullDay, type DustboyRepo } from './dustboy-history';

const HOUR = 3600_000;
const at = (s: string) => Date.parse(s + '+07:00');

describe('createRowReader', () => {
  const json = JSON.stringify({ id: '1', name: 'ทดสอบ {"}', data: [{ a: 1, s: 'x"}{' }, { a: 2, s: '\\' }] });
  it.each([1, 7, 1000])('อ่านทีละแถวได้แม้ข้อมูลมาทีละ %i ตัวอักษร', (size) => {
    const rows: unknown[] = [];
    const push = createRowReader((r) => rows.push(r));
    for (let i = 0; i < json.length; i += size) push(json.slice(i, i + size));
    expect(rows).toEqual([{ a: 1, s: 'x"}{' }, { a: 2, s: '\\' }]);
  });
});

describe('hourlyRow / lastFullDay', () => {
  it('เวลาเริ่มชั่วโมง -> เวลาจบชั่วโมง ข้ามชั่วโมงที่ยังไม่จบ และแถวที่ไม่มีเวลาหรือค่าฝุ่น', () => {
    const now = at('2026-12-22T09:38:00');
    expect(hourlyRow({ log_datetime: '2026-12-22 08:00', pm25: 9 }, now)).toEqual({ end: at('2026-12-22T09:00:00'), timestamp: '22/12/2026 09:00', pm25: 9 });
    expect(hourlyRow({ log_datetime: '2025-12-31 23:00', pm25: 9 }, now)).toEqual({ end: at('2026-01-01T00:00:00'), timestamp: '01/01/2026 00:00', pm25: 9 });
    expect(hourlyRow({ log_datetime: '2026-12-22 09:00', pm25: 9 }, now)).toBeNull();
    expect(hourlyRow({ log_datetime: '2026-12-22 08:00', pm25: null }, now)).toBeNull();
    expect(hourlyRow({ pm25: 9 }, now)).toBeNull();
  });
  it('นับวันใหม่ตั้งแต่ 08:00 เวลาไทย', () => {
    expect(lastFullDay(at('2026-12-22T07:59:00'))).toBe('2026-12-21');
    expect(lastFullDay(at('2026-12-22T08:00:00'))).toBe('2026-12-22');
  });
});

describe('createDustboyHistory', () => {
  beforeEach(() => void vi.spyOn(console, 'warn').mockImplementation(() => {}));
  afterEach(() => void vi.restoreAllMocks());

  const hours = (from: string, n: number) =>
    Array.from({ length: n }, (_, i) => ({ log_datetime: new Date(at(from) + 7 * HOUR + i * HOUR).toISOString().slice(0, 16).replace('T', ' '), pm25: 20 }));

  function setup(over: Partial<Parameters<typeof createDustboyHistory>[0]> = {}) {
    const t = { now: at('2026-12-22T09:00:00') };
    const gap: { day: string | null } = { day: null };
    const saved = new Map<string, Parameters<DustboyRepo['saveDustboyDays']>[1]>();
    const cache = new Map<string, unknown>();
    const repo: DustboyRepo = {
      saveDustboyDays: async (s, d) => void saved.set(s, d),
      saveDustboyHours: async () => {},
      saveDustboyRecent: vi.fn(async () => {}),
      listDustboyHours: async () => [],
      dustboyGap: vi.fn(async () => gap.day),
      listDustboyDays: async () => [],
      firstDustboyDay: async () => null,
      getDustboyCache: async (k) => cache.get(k) ?? null,
      setDustboyCache: async (k, v) => void cache.set(k, v),
    };
    const fetchFn = vi.fn(async (_url: string) => Response.json({ id: '13', dustboy_name: 'S', value: hours('2026-12-19T00:00:00', 82).map((r) => (r.log_datetime === '2026-12-21 07:00' ? { ...r, pm25: 44 } : r)) }));
    const h = createDustboyHistory({ key: () => 'k', repo: () => repo, station: async (id) => (id === '404' ? null : { name: 'S' + id }), fetchFn: fetchFn as unknown as typeof fetch, now: () => t.now, ...over });
    return { t, gap, repo, saved, fetchFn, h };
  }

  it('ครั้งแรกดึง 5 ปี เก็บเฉพาะวันที่ครบช่วง วันต่อไปไม่ดึงอีกถ้าระบบสะสมครบ พลาดบางชั่วโมงจึงดึง 30 วัน', async () => {
    const { t, gap, repo, saved, fetchFn, h } = setup();
    expect(await h.state('13')).toEqual({ state: 'needed' });
    expect(await h.start('13')).toEqual({ state: 'loading' });
    await h.idle();
    expect(await h.state('13')).toEqual({ state: 'ready' });
    expect(fetchFn.mock.calls[0][0]).toContain('/data5year/13');
    expect(saved.get('13')!.map((d) => [d.day, d.pm25, d.n])).toEqual([
      ['2026-12-20', 20, 24],
      ['2026-12-21', 20, 24],
      ['2026-12-22', 21, 24], // 07:00 ของวันที่ 21 ในชุดนี้ = 08:00 จึงนับเข้าวันที่ 22
    ]);
    t.now += 48 * HOUR;
    expect(await h.state('13')).toEqual({ state: 'ready' });
    expect(repo.dustboyGap).toHaveBeenLastCalledWith('2026-12-23', '2026-12-24');
    gap.day = '2026-12-23';
    await h.start('13');
    await h.idle();
    expect(fetchFn.mock.calls[1][0]).toContain('/data30day/13');
    expect(await h.state('13')).toEqual({ state: 'ready' }); // เพิ่งเติมวันนี้ ไม่ดึงซ้ำ
    // พลาดไปนานเกิน 30 วัน = ดึงชุด 5 ปีใหม่
    t.now += 40 * 24 * HOUR;
    gap.day = '2026-12-26';
    await h.start('13');
    await h.idle();
    expect(fetchFn.mock.calls[2][0]).toContain('/data5year/13');
  });

  it('ไม่เกิน 8 ครั้งต่อชั่วโมง และไม่ดึงสถานีที่ไม่รู้จัก', async () => {
    const { t, fetchFn, h } = setup();
    expect(await h.start('404')).toEqual({ state: 'error' });
    for (const id of ['1', '2', '3', '4', '5', '6', '7', '8']) await h.start(id);
    expect(await h.start('9')).toEqual({ state: 'quota', retryAt: t.now + HOUR });
    await h.idle();
    expect(fetchFn).toHaveBeenCalledTimes(8);
    t.now += HOUR;
    expect(await h.state('9')).toEqual({ state: 'needed' });
  });

  it('CCDC แจ้งว่าโควตาเต็ม = พัก 10 นาที, พังแบบอื่น = error', async () => {
    const { t, fetchFn, h } = setup();
    fetchFn.mockImplementationOnce(async () => new Response('{"error":"This API key has reached the time limit for this method"}', { status: 401 }));
    await h.start('1');
    await h.idle();
    expect(await h.state('2')).toMatchObject({ state: 'quota' });
    t.now += 11 * 60_000;
    fetchFn.mockImplementationOnce(async () => new Response('', { status: 500 }));
    await h.start('2');
    await h.idle();
    expect(await h.state('2')).toEqual({ state: 'error' });
  });

  it('บันทึกผลทุกครั้ง ครั้งที่ถูกปฏิเสธไม่นับโควตา และเปิดเว็บใหม่ยังนับของเดิม', async () => {
    const log: string[] = [];
    const { t, fetchFn, h } = setup({
      startCall: async (kind, station) => async (result, detail) => void log.push([kind, station, result, detail].join('|')),
      recentCalls: async () => Array.from({ length: 7 }, (_, i) => at('2026-12-22T08:30:00') + i),
    });
    fetchFn.mockImplementationOnce(async () => new Response('{"error":"This API key has reached the time limit for this method"}', { status: 401 }));
    await h.start('1');
    await h.idle();
    t.now += 11 * 60_000;
    expect(await h.start('1')).toEqual({ state: 'loading' }); // ครั้งที่ 8
    expect(await h.start('2')).toMatchObject({ state: 'quota' });
    await h.idle();
    expect(log[0]).toMatch(/^data5year\|1\|limit\|HTTP 401/);
    expect(log[1]).toBe('data5year|1|ok|3 วัน');
  });

  it('เติมกราฟ 24 ชม. ด้วยชุด 30 วัน วันละครั้ง โดยไม่ถือว่ามีข้อมูลปฏิทินแล้ว', async () => {
    const { t, repo, saved, fetchFn, h } = setup();
    expect(await h.fillRecent('404')).toBe(false);
    expect(await h.fillRecent('13')).toBe(true);
    expect(await h.fillRecent('13')).toBe(true); // ยังดึงอยู่ ไม่สั่งซ้ำ
    await h.idle();
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(fetchFn.mock.calls[0][0]).toContain('/data30day/13');
    const rows = vi.mocked(repo.saveDustboyRecent).mock.calls[0][0];
    expect(rows).toHaveLength(48);
    expect(rows[rows.length - 1]).toEqual({ station: '13', day: '2026-12-23', hour: '2026-12-22 09:00', pm25: 20, pm10: null, temp: null, hum: null });
    expect(saved.size).toBe(0);
    expect(await h.state('13')).toEqual({ state: 'needed' });
    expect(await h.fillRecent('13')).toBe(false);
    t.now += 24 * HOUR;
    expect(await h.fillRecent('13')).toBe(true);
    await h.idle();
  });
});
