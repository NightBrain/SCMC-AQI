import { describe, expect, it, vi } from 'vitest';
import { collectOnce, type CollectorDeps } from './collector';
import type { DayStat } from './daily';
import type { HistoryRepo } from './store';

function fakeRepo() {
  const saved: Array<{ id: number; days: DayStat[] }> = [];
  const done = new Set<number>();
  const repo: HistoryRepo = {
    saveDays: vi.fn(async (id, days) => {
      saved.push({ id, days });
    }),
    listDays: vi.fn(async () => []),
    firstDay: vi.fn(async () => null),
    isBackfilled: vi.fn(async (id) => done.has(id)),
    markBackfilled: vi.fn(async (id) => {
      done.add(id);
    }),
  };
  return { repo, saved, done };
}

const st = (id: number, enabled = true) => ({ id, slug: 's' + id, sourceUrl: 'https://x/' + id, enabled });
// 06:00 อยู่ในช่วงค่าเฉลี่ย ณ 07:00 ของวันที่ 8
const rows = [{ timestamp: '08/12/2026 06:00:00', pm25: 20 }];
const batches = [rows];

function deps(over: Partial<CollectorDeps> & { repo: HistoryRepo }): CollectorDeps {
  return {
    stations: async () => [st(1), st(2)],
    readings: async () => batches,
    backfill: async () => true,
    log: () => {},
    ...over,
  };
}

describe('collectOnce', () => {
  it('เก็บค่ารายวันของทุกสถานีที่เปิดอยู่ (ข้ามสถานีที่ปิด)', async () => {
    const { repo, saved } = fakeRepo();
    await collectOnce(deps({ repo, stations: async () => [st(1), st(2, false), st(3)] }));
    expect(saved.map((s) => s.id)).toEqual([1, 3]);
    expect(saved[0].days[0]).toMatchObject({ day: '2026-12-08', pm25: 20 });
  });

  it('เติมย้อนหลังก่อนเก็บค่าปัจจุบัน และจดว่าเสร็จแล้ว (ไม่ทำซ้ำรอบหน้า)', async () => {
    const { repo } = fakeRepo();
    const backfill = vi.fn(async () => true);
    await collectOnce(deps({ repo, stations: async () => [st(1)], backfill }));
    await collectOnce(deps({ repo, stations: async () => [st(1)], backfill }));
    expect(backfill).toHaveBeenCalledTimes(1);
    expect(repo.markBackfilled).toHaveBeenCalledWith(1);
  });

  it('เติมย้อนหลังไม่สำเร็จ = ไม่จดว่าเสร็จ (ลองใหม่รอบหน้า) แต่ยังเก็บค่าปัจจุบัน', async () => {
    const { repo, saved } = fakeRepo();
    await collectOnce(deps({ repo, stations: async () => [st(1)], backfill: async () => false }));
    expect(repo.markBackfilled).not.toHaveBeenCalled();
    expect(saved).toHaveLength(1);
  });

  it('สถานีหนึ่งพัง ไม่กระทบสถานีอื่น', async () => {
    const { repo, saved } = fakeRepo();
    const log = vi.fn();
    await collectOnce(
      deps({
        repo,
        log,
        readings: async (s) => {
          if (s.id === 1) throw new Error('boom');
          return batches;
        },
      }),
    );
    expect(saved.map((s) => s.id)).toEqual([2]);
    expect(log).toHaveBeenCalled();
  });

  it('หลายชุดข้อมูล: บันทึกทีละชุดตามลำดับ (ชุดหลังบันทึกทีหลัง)', async () => {
    const { repo, saved } = fakeRepo();
    await collectOnce(
      deps({
        repo,
        stations: async () => [st(1)],
        readings: async () => [[{ timestamp: '08/12/2026 06:00:00', pm25: 20 }], [{ timestamp: '08/12/2026', aqi: 44, pm25: 22 }]],
      }),
    );
    expect(saved).toHaveLength(2);
    expect(saved[0].days[0].n).toBe(1);
    // ข้อมูลรายวันทางการเป็นค่าเติมช่องว่าง (n = 1) ไม่ทับค่าเฉลี่ย ณ 07:00 จากรายชั่วโมง
    expect(saved[1].days[0]).toMatchObject({ aqi: 44, n: 1 });
  });

  it('ต้นทางไม่ตอบ (null) หรือไม่มีข้อมูล = ไม่บันทึกอะไร', async () => {
    const { repo, saved } = fakeRepo();
    await collectOnce(deps({ repo, readings: async () => null }));
    await collectOnce(deps({ repo, readings: async () => [[]] }));
    expect(saved).toHaveLength(0);
  });

  it('รันซ้อนกันไม่ได้ (รอบที่สองข้ามไป)', async () => {
    const { repo } = fakeRepo();
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const readings = vi.fn(async () => {
      await gate;
      return batches;
    });
    const a = collectOnce(deps({ repo, stations: async () => [st(1)], readings }));
    const b = collectOnce(deps({ repo, stations: async () => [st(1)], readings }));
    release();
    await Promise.all([a, b]);
    expect(readings).toHaveBeenCalledTimes(1);
  });
});
