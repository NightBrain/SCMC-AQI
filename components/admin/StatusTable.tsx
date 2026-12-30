'use client';
import Link from 'next/link';
import { useMemo } from 'react';
import { outlineFor } from '@/lib/color';
import type { LevelConfig } from '@/lib/config/types';
import { EmptyRow, Pagination, TableToolbar, useTable, type FilterDef } from './table';

export type StatusRow = {
  id: number;
  slug: string;
  name: string;
  isDefault: boolean;
  state: 'ok' | 'stale' | 'error';
  aqi: number | null;
  /** ระดับ AQI (index ใน levels) */
  level: number | null;
  ts: string;
};

// ตารางสถานะสถานีในหน้าภาพรวม: ค้นหาชื่อ กรองตามสถานะต้นทางและระดับ AQI แบ่งหน้า
export default function StatusTable({ rows, levels }: { rows: StatusRow[]; levels: LevelConfig[] }) {
  const filters = useMemo<FilterDef<StatusRow>[]>(
    () => [
      {
        key: 'state',
        label: 'ต้นทาง',
        options: [
          { value: 'ok', label: 'ปกติ', test: (r) => r.state === 'ok' },
          { value: 'stale', label: 'ใช้ค่าล่าสุด', test: (r) => r.state === 'stale' },
          { value: 'error', label: 'ดึงไม่ได้', test: (r) => r.state === 'error' },
        ],
      },
      {
        key: 'level',
        label: 'ระดับ',
        options: levels.map((l, i) => ({ value: String(i), label: l.text, test: (r: StatusRow) => r.level === i })),
      },
    ],
    [levels],
  );
  const t = useTable(rows, { text: (r) => r.name + ' ' + r.slug, filters });
  return (
    <div className="card card-table">
      <TableToolbar t={t} placeholder="ค้นหาชื่อสถานี" />
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>สถานี</th>
              <th>AQI ล่าสุด</th>
              <th>ข้อมูลจากต้นทาง</th>
              <th aria-label="จัดการ" />
            </tr>
          </thead>
          <tbody>
            {t.rows.length === 0 ? <EmptyRow cols={4} t={t} text="ไม่พบสถานีที่ตรงกับเงื่อนไข" /> : null}
            {t.rows.map((r) => {
              const lv = r.level !== null ? levels[r.level] : null;
              return (
                <tr key={r.slug}>
                  <td>
                    <b>{r.name}</b>
                    {r.isDefault ? <span className="badge badge-main">สถานีหลัก</span> : null}
                  </td>
                  <td>
                    {lv && r.aqi !== null ? (
                      <span className="aqi-now">
                        <b className="num-outline" style={{ color: lv.color, ['--num-line' as string]: outlineFor(lv.color) }}>{r.aqi}</b>
                        <span className="level-pill" style={{ background: lv.color, color: lv.onColor }}>{lv.label}</span>
                      </span>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td>
                    {r.state === 'ok' ? <span className="badge badge-on">ปกติ</span> : null}
                    {r.state === 'stale' ? <span className="badge badge-warn">ต้นทางไม่ตอบ ใช้ค่าล่าสุด</span> : null}
                    {r.state === 'error' ? <span className="badge badge-off">ดึงข้อมูลไม่ได้</span> : null}
                    {r.ts ? <small>อัปเดต {r.ts}</small> : null}
                  </td>
                  <td>
                    <div className="actions">
                      <Link href={'/admin/preview?station=' + r.slug} className="btn btn-secondary btn-sm">ดูตัวอย่าง</Link>
                      {r.id ? <Link href={'/admin/stations/' + r.id} className="btn btn-secondary btn-sm">แก้ไข</Link> : null}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Pagination t={t} unit="สถานี" />
    </div>
  );
}
