import { expect, it, vi } from 'vitest';
import { byHour, callLogger, lastHour, nextFreeAt, type CallRepo, type DustboyCall } from './dustboy-quota';

const at = (s: string) => Date.parse('2026-12-22T' + s + ':00+07:00');
const call = (time: string, over: Partial<DustboyCall> = {}): DustboyCall => ({ id: 1, at: at(time), kind: 'stations', station: null, result: 'ok', detail: null, ms: 1, ...over });
const calls = [
  call('10:15'),
  call('10:20', { kind: 'data5year', station: '13', result: 'running' }),
  call('09:50', { kind: 'data30day', station: '16', result: 'error' }),
  call('09:40', { kind: 'data5year', station: '12', result: 'limit' }),
  call('09:15'),
];

it('60 นาทีล่าสุด: ครั้งที่ล้มเหลวนับ ครั้งที่ถูกปฏิเสธไม่นับ', () => {
  expect(lastHour(calls, at('10:30'))).toEqual({ stations: 1, history: 2, used: 3, refused: 1 });
});

it('ได้โควตาคืนเมื่อครั้งเก่าสุดที่นับอยู่ครบ 60 นาที ไม่นับครั้งที่ถูกปฏิเสธ', () => {
  expect(nextFreeAt(calls, at('10:30'))).toBe(at('10:50')); // 09:40 ถูกปฏิเสธ ครั้งเก่าสุดที่นับคือ 09:50
  expect(nextFreeAt([], at('10:30'))).toBeNull();
});

it('แยกตามชั่วโมงนาฬิกาเวลาไทย ชั่วโมงนี้อยู่ท้ายสุด', () => {
  const h = byHour(calls, at('10:30'), 3);
  expect(h.map((x) => [x.hour, x.stations, x.history, x.refused])).toEqual([
    [8, 0, 0, 0],
    [9, 1, 1, 1],
    [10, 1, 1, 0],
  ]);
  expect(byHour([], at('00:10'))).toHaveLength(24);
});

it('บันทึกไม่ได้ไม่ทำให้การดึงข้อมูลพัง', async () => {
  const repo = { addDustboyCall: vi.fn(async () => 7), endDustboyCall: vi.fn(async () => {}), listDustboyCalls: async () => [] };
  await (await callLogger(() => repo as CallRepo)('stations', null))('ok', '588 สถานี');
  expect(repo.endDustboyCall).toHaveBeenCalledWith(7, 'ok', '588 สถานี', expect.any(Number));
  repo.addDustboyCall.mockRejectedValueOnce(new Error('db'));
  await (await callLogger(() => repo as CallRepo)('stations', null))('ok');
  await (await callLogger(() => null)('stations', null))('ok');
  expect(repo.endDustboyCall).toHaveBeenCalledTimes(1);
});
