import { describe, expect, it, vi } from 'vitest';
import { backfillAir4Thai, monthChunks } from './backfill';
import type { DayStat } from './daily';
import type { HistoryRepo } from './store';

describe('monthChunks', () => {
  it('แบ่งเป็นรายเดือนเก่า -> ใหม่ เดือนสุดท้ายจบที่วันนี้', () => {
    expect(monthChunks('2026-12-08', 3)).toEqual([
      { from: '2026-10-01', to: '2026-10-31' },
      { from: '2026-11-01', to: '2026-11-30' },
      { from: '2026-12-01', to: '2026-12-08' },
    ]);
  });
  it('ข้ามปีและเดือนกุมภาพันธ์', () => {
    expect(monthChunks('2026-02-10', 2)).toEqual([
      { from: '2026-01-01', to: '2026-01-31' },
      { from: '2026-02-01', to: '2026-02-10' },
    ]);
    expect(monthChunks('2025-01-05', 2)[0]).toEqual({ from: '2024-12-01', to: '2024-12-31' });
  });
});

function repoStub() {
  const saved: DayStat[][] = [];
  const repo = { saveDays: vi.fn(async (_id: number, d: DayStat[]) => void saved.push(d)) } as unknown as HistoryRepo;
  return { repo, saved };
}

const ok = (hours: Array<[string, number]>) => ({
  result: 'OK',
  stations: [{ data: hours.map(([t, v]) => ({ DATETIMEDATA: t, PM25: v })) }],
});

describe('backfillAir4Thai', () => {
  it('ขอทุกตัวชี้วัดรายชั่วโมงทีละเดือน แล้วเก็บเป็นค่ารายวัน', async () => {
    const { repo, saved } = repoStub();
    const urls: string[] = [];
    const getJson = vi.fn(async (url: string) => {
      urls.push(url);
      return ok([
        ['2026-12-01 00:00:00', 16],
        ['2026-12-01 01:00:00', 17],
      ]);
    });
    const done = await backfillAir4Thai({ id: 7, air4thaiId: '68t', repo, getJson, today: '2026-12-08', months: 2, pauseMs: 0 });
    expect(done).toBe(true);
    expect(urls).toHaveLength(2);
    expect(urls[0]).toContain('stationID=68t');
    expect(urls[0]).toContain('param=PM25,PM10,O3,CO,NO2,SO2,WS,TEMP,RH,BP');
    expect(urls[0]).toContain('sdate=2026-10-31');
    expect(urls[0]).toContain('edate=2026-11-30');
    // ก้อนเดือนพฤศจิกายนไม่เก็บวันของเดือนธันวาคม
    expect(saved[0]).toEqual([]);
    expect(saved[1][0]).toMatchObject({ day: '2026-12-01', pm25: 16.5, aqi: 29, n: 2 });
  });

  it('วันแรกของเดือนใช้ชั่วโมงของวันก่อนหน้าด้วย (ค่าเฉลี่ย ณ 07:00) แต่ไม่เก็บวันก่อนหน้าที่ข้อมูลไม่ครบ', async () => {
    const { repo, saved } = repoStub();
    const getJson = vi.fn(async (_url: string) =>
      ok([
        ['2026-11-30 06:00:00', 99],
        ['2026-11-30 20:00:00', 10],
        ['2026-12-01 07:00:00', 20],
        ['2026-12-01 09:00:00', 50],
      ]),
    );
    await backfillAir4Thai({ id: 7, air4thaiId: '68t', repo, getJson, today: '2026-12-08', months: 1, pauseMs: 0 });
    expect(getJson.mock.calls[0][0]).toContain('sdate=2026-11-30');
    expect(saved[0].map((d) => [d.day, d.pm25, d.n])).toEqual([
      ['2026-12-01', 15, 2],
      ['2026-12-02', 50, 1],
    ]);
  });

  it('เดือนไหนดึงไม่ได้ = คืน false (รอบหน้าลองใหม่) แต่เดือนอื่นยังบันทึก', async () => {
    const { repo, saved } = repoStub();
    let i = 0;
    const getJson = vi.fn(async () => {
      if (i++ === 0) throw new Error('timeout');
      return ok([['2026-12-01 00:00:00', 10]]);
    });
    const done = await backfillAir4Thai({ id: 7, air4thaiId: '68t', repo, getJson, today: '2026-12-08', months: 2, pauseMs: 0 });
    expect(done).toBe(false);
    expect(saved).toHaveLength(1);
  });

  it('ต้นทางตอบ result ไม่ใช่ OK = นับว่าล้มเหลว', async () => {
    const { repo } = repoStub();
    const done = await backfillAir4Thai({ id: 7, air4thaiId: '68t', repo, getJson: async () => ({ result: 'Fail' }), today: '2026-12-08', months: 1, pauseMs: 0 });
    expect(done).toBe(false);
  });
});
