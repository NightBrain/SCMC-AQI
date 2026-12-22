'use client';
import type { CallResult } from '@/lib/dustboy-quota';
import { EmptyRow, Pagination, useTable } from './table';

export type CallRow = { id: number; time: string; day: string; result: CallResult; detail: string | null; ms: number | null };

const RESULT: Record<CallResult, { label: string; cls: string }> = {
  ok: { label: 'สำเร็จ', cls: 'badge-on' },
  running: { label: 'กำลังดึง', cls: 'badge-main' },
  limit: { label: 'โควตาเต็ม', cls: 'badge-warn' },
  error: { label: 'ไม่สำเร็จ', cls: 'badge-off' },
};
const noText = () => '';

// รายการแต่ละครั้งที่เรียก CCDC ใน 24 ชั่วโมงล่าสุด
export default function QuotaCalls({ rows }: { rows: CallRow[] }) {
  const t = useTable(rows, { text: noText });
  return (
    <div className="card card-table">
      <div className="table-wrap">
        <table className="table quota-table">
          <thead>
            <tr>
              <th>เวลา</th>
              <th>ผล</th>
              <th>ใช้เวลา</th>
            </tr>
          </thead>
          <tbody>
            {t.rows.length === 0 ? <EmptyRow cols={3} t={t} text="ยังไม่มีการเรียกใน 24 ชั่วโมงล่าสุด" /> : null}
            {t.rows.map((r) => (
              <tr key={r.id}>
                <td>
                  <b>{r.time} น.</b>
                  <small>{r.day}</small>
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
