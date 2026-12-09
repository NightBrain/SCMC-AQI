'use client';
import Link from 'next/link';
import { useEffect, useState, useTransition } from 'react';
import { createStation, deleteStation, setDefaultStation, setStationEnabled } from '@/app/admin/actions';
import type { Station } from '@/lib/config/types';
import { sourceInfo } from '@/lib/station-source';
import SourceKey from './SourceKey';
import SourceIcon from './SourceIcon';
import ActionForm from './ActionForm';
import { confirmAction } from './alerts';
import Modal from './Modal';
import StationForm from './StationForm';
import { EmptyRow, Pagination, TableToolbar, useTable, type FilterDef } from './table';

const FILTERS: FilterDef<Station>[] = [
  {
    key: 'state',
    label: 'สถานะ',
    options: [
      { value: 'on', label: 'เปิด', test: (s) => s.enabled },
      { value: 'off', label: 'ปิด', test: (s) => !s.enabled },
      { value: 'main', label: 'สถานีหลัก', test: (s) => s.isDefault },
    ],
  },
  {
    key: 'source',
    label: 'แหล่งข้อมูล',
    options: [
      { value: 'cmu', label: 'CMU / รูปแบบ CMU', test: (s) => sourceInfo(s.sourceUrl).kind === 'cmu' },
      { value: 'air4thai', label: 'air4thai', test: (s) => sourceInfo(s.sourceUrl).kind === 'air4thai' },
      { value: 'waqi', label: 'WAQI', test: (s) => sourceInfo(s.sourceUrl).kind === 'waqi' },
      { value: 'openaq', label: 'OpenAQ', test: (s) => sourceInfo(s.sourceUrl).kind === 'openaq' },
    ],
  },
  {
    key: 'advice',
    label: 'คำแนะนำ',
    options: [
      { value: 'own', label: 'ตั้งเฉพาะสถานี', test: (s) => !!s.advice },
      { value: 'default', label: 'ใช้ค่ากลาง', test: (s) => !s.advice },
    ],
  },
];

// ตารางสถานี: ค้นหา (ชื่อ / slug / URL ข้อมูล) กรองสถานะ แบ่งหน้า และปุ่มเพิ่มสถานีเปิด popup
// สวิตช์เปิด/ปิดสถานีในแถว: ปิดต้องยืนยัน, ล้มเหลวคืนค่าเดิมพร้อมข้อความ, สถานีหลักปิดไม่ได้
function StationSwitch({ id, name, enabled, isDefault }: { id: number; name: string; enabled: boolean; isDefault: boolean }) {
  const [on, setOn] = useState(enabled);
  const [msg, setMsg] = useState('');
  const [pending, start] = useTransition();
  useEffect(() => setOn(enabled), [enabled]);
  const change = async (next: boolean) => {
    if (!next && !(await confirmAction({ title: 'ปิดสถานี "' + name + '"? หน้าเว็บของสถานีนี้จะใช้ไม่ได้และไม่อยู่ในรายการเลือกกับแผนที่ (เปิดกลับได้ภายหลัง)', confirmText: 'ปิดสถานี', danger: true }))) return;
    setMsg('');
    setOn(next);
    const fd = new FormData();
    fd.set('id', String(id));
    fd.set('enabled', String(next));
    start(async () => {
      const r = await setStationEnabled({}, fd);
      if (!r.ok) {
        setOn(!next);
        setMsg((r.errors && r.errors[0]) || 'บันทึกไม่สำเร็จ');
      }
    });
  };
  return (
    <>
      <label className="switch" title={isDefault ? 'สถานีหลักปิดไม่ได้ ตั้งสถานีอื่นเป็นสถานีหลักก่อน' : on ? 'ปิดสถานีนี้' : 'เปิดสถานีนี้'}>
        <input type="checkbox" role="switch" checked={on} disabled={pending || (isDefault && on)} aria-label={'เปิด/ปิดสถานี ' + name} onChange={(e) => void change(e.target.checked)} />
      </label>
      {msg ? <small className="field-error" role="alert">{msg}</small> : null}
    </>
  );
}

export default function StationsTable({ stations, keys }: { stations: Station[]; keys: { waqi: string | null; openaq: string | null } }) {
  const [adding, setAdding] = useState(false);
  const t = useTable(stations, { text: (s) => s.name + ' ' + s.slug + ' ' + s.sourceUrl, filters: FILTERS });
  return (
    <>
      <div className="page-head">
        <h1>สถานี</h1>
        <div className="actions">
          <SourceKey provider="waqi" masked={keys.waqi} />
          <SourceKey provider="openaq" masked={keys.openaq} />
          <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}>
            + เพิ่มสถานี
          </button>
        </div>
      </div>
      <div className="card card-table">
        <TableToolbar t={t} placeholder="ค้นหาชื่อสถานี, ชื่อใน URL หรือ URL ข้อมูล" />
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>สถานี</th>
                <th>หน้าเว็บ</th>
                <th>แหล่งข้อมูล</th>
                <th>สถานะ</th>
                <th aria-label="จัดการ" />
              </tr>
            </thead>
            <tbody>
              {t.rows.length === 0 ? <EmptyRow cols={5} t={t} text="ไม่พบสถานีที่ตรงกับเงื่อนไข" /> : null}
              {t.rows.map((s) => {
                const base = s.isDefault ? '' : '/s/' + s.slug;
                return (
                  <tr key={s.id || s.slug}>
                    <td>
                      <b>{s.name}</b>
                      <small className="mono">/s/{s.slug}</small>
                    </td>
                    <td>
                      <a href={base || '/'} target="_blank" rel="noopener">{base || '/'}</a>
                      {' · '}
                      <a href={base + '/detail'} target="_blank" rel="noopener">{base + '/detail'}</a>
                    </td>
                    <td>
                      {(() => {
                        const src = sourceInfo(s.sourceUrl);
                        return (
                          <>
                            <span className={'badge badge-src-' + src.kind}>
                              <span className="badge-ico"><SourceIcon kind={src.kind} size={14} /></span>
                              {src.label}
                            </span>
                            {src.host ? <small className="mono">{src.host}</small> : null}
                          </>
                        );
                      })()}
                    </td>
                    <td>
                      {s.isDefault ? <span className="badge badge-main">สถานีหลัก</span> : null}
                      {s.id ? <StationSwitch id={s.id} name={s.name} enabled={s.enabled} isDefault={s.isDefault} /> : null}
                      <span className={'badge ' + (s.enabled ? 'badge-on' : 'badge-off')}>{s.enabled ? 'เปิด' : 'ปิด'}</span>
                      {s.advice ? <span className="badge">คำแนะนำเฉพาะ</span> : null}
                    </td>
                    <td>
                      <div className="actions">
                        {s.id ? <Link href={'/admin/stations/' + s.id} className="btn btn-secondary btn-sm">แก้ไข</Link> : null}
                        {s.id && !s.isDefault && s.enabled ? (
                          <ActionForm action={setDefaultStation} submit="ตั้งเป็นสถานีหลัก" variant="secondary" className="inline-form"
                            confirm={'ให้หน้า / และ /detail แสดง "' + s.name + '" แทนสถานีหลักเดิม?'}>
                            <input type="hidden" name="id" value={s.id} />
                          </ActionForm>
                        ) : null}
                        {s.id && !s.isDefault ? (
                          <ActionForm action={deleteStation} submit="ลบ" variant="danger" danger className="inline-form"
                            confirm={'ลบสถานี "' + s.name + '" (/s/' + s.slug + ')? หน้าเว็บของสถานีนี้จะใช้ไม่ได้และกู้คืนไม่ได้'} confirmText="ลบสถานี">
                            <input type="hidden" name="id" value={s.id} />
                          </ActionForm>
                        ) : null}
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

      <Modal open={adding} onClose={() => setAdding(false)} title="เพิ่มสถานี" wide>
        <StationForm action={createStation} submit="เพิ่มสถานี" onCancel={() => setAdding(false)} keysSet={{ waqi: !!keys.waqi, openaq: !!keys.openaq }} />
      </Modal>
    </>
  );
}
