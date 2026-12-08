'use client';
import { useActionState, useState } from 'react';
import type { ActionState } from '@/app/admin/actions';
import type { Advice, LevelConfig } from '@/lib/config/types';
import FormStatus from './FormStatus';
import { submitKeepingValues } from './submit';

type Props = {
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
  levels: LevelConfig[];
  initial: Advice[];
  /** ฟอร์มของสถานี: มีสวิตช์ "ใช้ค่ากลาง" */
  station?: { id: number; usesDefault: boolean };
};

const FIELDS: Array<{ key: keyof Advice; label: string }> = [
  { key: 'outdoor', label: 'กิจกรรมกลางแจ้ง' },
  { key: 'mask', label: 'หน้ากากอนามัย' },
  { key: 'window', label: 'การระบายอากาศ' },
];

// ตารางคำแนะนำ 5 ระดับ × 3 ช่อง (ข้อความที่แสดงในแถบใต้การ์ด AQI ของหน้า /detail)
export default function AdviceForm({ action, levels, initial, station }: Props) {
  const [state, formAction, pending] = useActionState(action, {});
  const [useDefault, setUseDefault] = useState(station ? station.usesDefault : false);
  return (
    <form className="advice-form" onSubmit={(e) => submitKeepingValues(e, formAction)}>
      {station ? (
        <>
          <input type="hidden" name="stationId" value={station.id} />
          <label className="switch">
            <input type="checkbox" name="useDefault" checked={useDefault} onChange={(e) => setUseDefault(e.target.checked)} />
            <span>ใช้คำแนะนำค่ากลาง (ไม่ตั้งเฉพาะสถานีนี้)</span>
          </label>
        </>
      ) : null}
      <div className={'advice-table' + (useDefault ? ' is-disabled' : '')}>
        <div className="advice-row advice-head" aria-hidden="true">
          <span>ระดับ</span>
          {FIELDS.map((f) => (
            <span key={f.key}>{f.label}</span>
          ))}
        </div>
        {levels.map((l, i) => (
          <div className="advice-row" key={i}>
            <span className="advice-level">
              <i style={{ background: l.color }} aria-hidden="true" />
              {l.text}
            </span>
            {FIELDS.map((f) => (
              <label key={f.key}>
                <span className="sr-only">
                  {l.text}: {f.label}
                </span>
                <input type="text" name={f.key + '_' + i} defaultValue={initial[i]?.[f.key] ?? ''} maxLength={40} required={!useDefault} disabled={useDefault} />
              </label>
            ))}
          </div>
        ))}
      </div>
      <div className="form-foot">
        <button type="submit" className="btn btn-primary" disabled={pending}>
          {pending ? 'กำลังบันทึก…' : 'บันทึกคำแนะนำ'}
        </button>
        <FormStatus state={state} />
      </div>
    </form>
  );
}
