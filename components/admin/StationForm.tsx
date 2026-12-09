'use client';
import { useActionState, useState } from 'react';
import { testStationUrl, type ActionState } from '@/app/admin/actions';
import type { Station } from '@/lib/config/types';
import { air4thaiStationId, air4thaiStationUrl, iqairCityUrl, iqairLocationFromUrl, sourceKindOf, type SourceKind } from '@/lib/station-source';
import SourceIcon from './SourceIcon';
import FormStatus from './FormStatus';
import { submitKeepingValues } from './submit';

type Props = {
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
  station?: Station;
  submit: string;
  /** ฟอร์มใน popup: มีปุ่มยกเลิก */
  onCancel?: () => void;
  /** ตั้ง API key ของ IQAir ไว้แล้วหรือยัง (ยังไม่ตั้ง = เตือนเมื่อเลือกแหล่ง IQAir) */
  iqairKeySet?: boolean;
};

const SOURCES: { kind: SourceKind; title: string; hint: string }[] = [
  { kind: 'cmu', title: 'CMU', hint: 'API รูปแบบเดียวกับ CMU (ระบุ URL เอง)' },
  { kind: 'air4thai', title: 'air4thai', hint: 'กรมควบคุมมลพิษ (ระบุรหัสสถานี)' },
  { kind: 'iqair', title: 'IQAir', hint: 'AirVisual API (ระบุเมือง/จังหวัด/ประเทศ ต้องมี API key)' },
];

// ฟอร์มเพิ่ม/แก้สถานี พร้อมปุ่ม "ทดสอบ URL" ที่ดึงข้อมูลจริงก่อนบันทึก
export default function StationForm({ action, station, submit, onCancel, iqairKeySet = true }: Props) {
  const [state, formAction, pending] = useActionState(action, {});
  const [testState, testAction, testing] = useActionState(testStationUrl, {});
  // แหล่งข้อมูล: air4thai กรอกแค่รหัสสถานี (ระบบสร้าง URL ให้) / CMU กรอก URL เอง
  const [source, setSource] = useState<SourceKind>(sourceKindOf(station?.sourceUrl));
  const [stationId, setStationId] = useState(station?.sourceUrl ? (air4thaiStationId(station.sourceUrl) ?? '') : '');
  const air4thaiUrl = air4thaiStationUrl(stationId) ?? '';
  // IQAir: เมือง/จังหวัด(รัฐ)/ประเทศ -> URL ระดับเมือง (key ไม่อยู่ใน URL ระบบเติมให้ตอนดึงข้อมูล)
  const loc0 = station?.sourceUrl ? iqairLocationFromUrl(station.sourceUrl) : null;
  const [iqCity, setIqCity] = useState(loc0?.city ?? '');
  const [iqState, setIqState] = useState(loc0?.state ?? '');
  const [iqCountry, setIqCountry] = useState(loc0?.country ?? 'Thailand');
  const iqairUrl = iqairCityUrl({ city: iqCity, state: iqState, country: iqCountry }) ?? '';
  return (
    <form
      className="station-form"
      onSubmit={(e) => {
        const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLElement | null;
        submitKeepingValues(e, submitter?.dataset.test ? testAction : formAction);
      }}
    >
      {station ? <input type="hidden" name="id" value={station.id} /> : null}
      <div className="grid2">
      <label>
        <span>ชื่อสถานี</span>
        <input type="text" name="name" defaultValue={station?.name} maxLength={80} required placeholder="เช่น สถานีแม่ริม" />
      </label>
      <label>
        <span>ชื่อใน URL</span>
        <span className="input-prefix">
          <span>/s/</span>
          <input type="text" name="slug" defaultValue={station?.slug} maxLength={40} required pattern="[a-z0-9]([a-z0-9\-]*[a-z0-9])?" placeholder="mae-rim" spellCheck={false} />
        </span>
        <small>ใช้ a-z, 0-9 และ - เท่านั้น เปลี่ยนภายหลังแล้วจอที่ชี้ URL เดิมจะใช้ไม่ได้</small>
      </label>
      </div>
      <fieldset className="source-picker">
        <legend>แหล่งข้อมูล</legend>
        {SOURCES.map((o) => (
          <label key={o.kind} className="source-opt">
            <input type="radio" name="sourceKind" value={o.kind} checked={source === o.kind} onChange={() => setSource(o.kind)} />
            <span className={'source-card source-' + o.kind}>
              <span className="source-ico">
                <SourceIcon kind={o.kind} size={40} />
              </span>
              <span className="source-txt">
                <b>{o.title}</b>
                <small>{o.hint}</small>
              </span>
            </span>
          </label>
        ))}
      </fieldset>
      {source === 'iqair' ? (
        <>
          <div className="grid3">
            <label>
              <span>เมือง (City)</span>
              <input type="text" value={iqCity} onChange={(e) => setIqCity(e.target.value)} maxLength={60} required placeholder="เช่น Chiang Mai" spellCheck={false} />
            </label>
            <label>
              <span>จังหวัด/รัฐ (State)</span>
              <input type="text" value={iqState} onChange={(e) => setIqState(e.target.value)} maxLength={60} required placeholder="เช่น Chiang Mai" spellCheck={false} />
            </label>
            <label>
              <span>ประเทศ (Country)</span>
              <input type="text" value={iqCountry} onChange={(e) => setIqCountry(e.target.value)} maxLength={60} required placeholder="เช่น Thailand" spellCheck={false} />
            </label>
          </div>
          <small>
            ใช้ชื่อภาษาอังกฤษตามที่ IQAir ใช้ (ดูได้จากหน้าเมืองนั้นบน iqair.com) ใช้ API key เดียวกันทุกสถานี ตั้งที่หน้ารายการสถานี{' '}
            {iqairUrl ? <code className="url-preview">{iqairUrl}</code> : null}
          </small>
          {!iqairKeySet ? (
            <p className="form-errors" role="note">
              ยังไม่ได้ตั้ง API key ของ IQAir — บันทึกสถานีได้ แต่จะดึงข้อมูลไม่ได้จนกว่าจะตั้ง key (ปุ่ม "API key IQAir" ที่หน้ารายการสถานี)
            </p>
          ) : null}
          <input type="hidden" name="sourceUrl" value={iqairUrl} />
        </>
      ) : source === 'air4thai' ? (
        <>
          <label>
            <span>รหัสสถานี air4thai</span>
            <input
              type="text"
              value={stationId}
              onChange={(e) => setStationId(e.target.value.trim())}
              maxLength={12}
              required
              pattern="[0-9A-Za-z]{1,12}"
              placeholder="เช่น 68t"
              spellCheck={false}
              autoCapitalize="none"
            />
            <small>
              ดูรหัสสถานีได้จาก air4thai.com (ช่อง stationID ในลิงก์ของสถานี){' '}
              {air4thaiUrl ? <code className="url-preview">{air4thaiUrl}</code> : null}
            </small>
          </label>
          <input type="hidden" name="sourceUrl" value={air4thaiUrl} />
        </>
      ) : (
        <label>
          <span>URL ข้อมูล (API รูปแบบเดียวกับ CMU)</span>
          <input type="url" name="sourceUrl" defaultValue={station?.sourceUrl} maxLength={500} required placeholder="https://…" spellCheck={false} />
        </label>
      )}
      <div className="grid4">
        <label>
          <span>ละติจูด</span>
          <input type="text" inputMode="decimal" name="lat" defaultValue={station?.lat ?? ''} maxLength={12} placeholder="เช่น 18.7883" spellCheck={false} />
        </label>
        <label>
          <span>ลองจิจูด</span>
          <input type="text" inputMode="decimal" name="lng" defaultValue={station?.lng ?? ''} maxLength={12} placeholder="เช่น 98.9853" spellCheck={false} />
        </label>
        <label>
          <span>ลำดับ</span>
          <input type="number" name="sort" defaultValue={station?.sort ?? 0} step={1} />
        </label>
        <label className="switch">
          <input type="checkbox" role="switch" name="enabled" defaultChecked={station ? station.enabled : true} disabled={station?.isDefault} />
          {/* สถานีหลักปิดไม่ได้: checkbox ที่ disabled ไม่ถูกส่ง จึงส่งค่าแทนด้วย hidden */}
          {station?.isDefault ? <input type="hidden" name="enabled" value="on" /> : null}
          <span>เปิดแสดงผล{station?.isDefault ? ' (สถานีหลักปิดไม่ได้)' : ''}</span>
        </label>
      </div>
      <small>
        พิกัดใช้เลือกสถานีที่ใกล้ผู้ดูที่สุดจาก GPS เว้นว่างได้ (สถานีนั้นจะไม่ถูกเลือกอัตโนมัติ) สถานี air4thai และ IQAir เว้นว่างไว้ ระบบกรอกให้ตอนบันทึก
      </small>
      <div className="form-foot">
        <button type="submit" className="btn btn-primary" disabled={pending}>
          {pending ? 'กำลังบันทึก…' : submit}
        </button>
        <button type="submit" data-test="1" formNoValidate className="btn btn-secondary" disabled={testing}>
          {testing ? 'กำลังทดสอบ…' : 'ทดสอบ URL'}
        </button>
        {onCancel ? (
          <button type="button" className="btn btn-ghost" onClick={onCancel}>
            ยกเลิก
          </button>
        ) : null}
        <FormStatus state={state} />
        <FormStatus state={testState} />
      </div>
    </form>
  );
}
