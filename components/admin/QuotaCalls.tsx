'use client';
import type { CallKind, CallResult } from '@/lib/dustboy-quota';
import { EmptyRow, Pagination, TableToolbar, useTable, type FilterDef } from './table';

export type CallRow = { id: number; time: string; day: string; kind: CallKind; station: string | null; result: CallResult; detail: string | null; ms: number | null };

const KIND: Record<CallKind, string> = { stations: 'ค่าล่าสุดทุกสถานี', data5year: 'ย้อนหลัง 5 ปี', data30day: 'ย้อนหลัง 30 วัน' };
const RESULT: Record<CallResult, { label: string; cls: string }> = {
  ok: { label: 'สำเร็จ', cls: 'badge-on' },
  running: { label: 'กำลังดึง', cls: 'badge-main' },
  limit: { label: 'โควตาเต็ม', cls: 'badge-warn' },
  error: { label: 'ไม่สำเร็จ', cls: 'badge-off' },
};

const FILTERS: FilterDef<CallRow>[] = [
  { key: 'kind', label: 'ประเภท', options: (Object.keys(KIND) as CallKind[]).map((k) => ({ value: k, label: KIND[k], test: (r) => r.kind === k })) },
  { key: 'result', label: 'ผล', options: (Object.keys(RESULT) as CallResult[]).map((k) => ({ value: k, label: RESULT[k].label, test: (r) => r.result === k })) },
];

export default function QuotaCalls({ rows }: { rows: CallRow[] }) {
  const t = useTable(rows, { text: (r) => KIND[r.kind] + ' ' + (r.station ?? ''), filters: FILTERS });
  return (
    <div className="card card-table">
      <TableToolbar t={t} placeholder="ค้นหาชื่อสถานี" />
      <div className="table-wrap">
        <table className="table quota-table">
          <thead>
            <tr>
              <th>เวลา</th>
              <th>ดึงอะไร</th>
              <th>ผล</th>
              <th>ใช้เวลา</th>
            </tr>
          </thead>
          <tbody>
            {t.rows.length === 0 ? <EmptyRow cols={4} t={t} text="ยังไม่มีการเรียกใน 24 ชั่วโมงล่าสุด" /> : null}
            {t.rows.map((r) => (
              <tr key={r.id}>
                <td>
                  <b>{r.time} น.</b>
                  <small>{r.day}</small>
                </td>
                <td>
                  {KIND[r.kind]}
                  {r.station ? <small>{r.station}</small> : null}
                </td>
                <td>
                  <span className={'badge ' + RESULT[r.result].cls}>{RESULT[r.result].label}</span>
                  {r.detail ? <small>{r.detail}</small> : null}
                </td>
                <td>{r.ms === null ? '—' : (r.ms / 1000).toFixed(1) + ' วินาที'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pagination t={t} unit="ครั้ง" />
    </div>
  );
}
