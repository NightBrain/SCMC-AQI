'use client';
import { useActionState, useRef, useState } from 'react';
import { searchStations, testStationUrl, type ActionState } from '@/app/admin/actions';
import type { Station } from '@/lib/config/types';
import type { FoundStation } from '@/lib/source-util';
import { air4thaiStationId, air4thaiStationUrl, openaqLocationId, openaqLocationUrl, sourceKindOf, waqiStationId, waqiStationUrl, type SourceKind } from '@/lib/station-source';
import SourceIcon from './SourceIcon';
import FormStatus from './FormStatus';
import { submitKeepingValues } from './submit';

type Props = {
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
  station?: Station;
  submit: string;
  /** ฟอร์มใน popup: มีปุ่มยกเลิก */
  onCancel?: () => void;
  /** ตั้ง key/token ของ WAQI / OpenAQ ไว้แล้วหรือยัง (ยังไม่ตั้ง = เตือนเมื่อเลือกแหล่งนั้น) */
  keysSet?: { waqi: boolean; openaq: boolean };
};

const SOURCES: { kind: SourceKind; title: string; hint: string }[] = [
  { kind: 'cmu', title: 'CMU', hint: 'API รูปแบบเดียวกับ CMU (ระบุ URL เอง)' },
  { kind: 'air4thai', title: 'air4thai', hint: 'กรมควบคุมมลพิษ (ระบุรหัสสถานี)' },
  { kind: 'waqi', title: 'WAQI', hint: 'World Air Quality Index (ค้นหาสถานี ต้องมี token)' },
  { kind: 'openaq', title: 'OpenAQ', hint: 'ข้อมูลเปิดทั่วโลก ค่า PM2.5 จริง (ค้นหาสถานี ต้องมี API key)' },
];

// ฟอร์มเพิ่ม/แก้สถานี พร้อมปุ่ม "ทดสอบ URL" ที่ดึงข้อมูลจริงก่อนบันทึก
export default function StationForm({ action, station, submit, onCancel, keysSet = { waqi: true, openaq: true } }: Props) {
  const [state, formAction, pending] = useActionState(action, {});
  const [testState, testAction, testing] = useActionState(testStationUrl, {});
  // แหล่งข้อมูล: air4thai กรอกแค่รหัสสถานี (ระบบสร้าง URL ให้) / CMU กรอก URL เอง
  const [source, setSource] = useState<SourceKind>(sourceKindOf(station?.sourceUrl));
  const [stationId, setStationId] = useState(station?.sourceUrl ? (air4thaiStationId(station.sourceUrl) ?? '') : '');
  const air4thaiUrl = air4thaiStationUrl(stationId) ?? '';
  // WAQI / OpenAQ: รหัสสถานี (ตัวเลข) -> URL รายสถานี (key/token ไม่อยู่ใน URL ระบบเติมให้ตอนดึงข้อมูล)
  const [waqiId, setWaqiId] = useState(station?.sourceUrl ? (waqiStationId(station.sourceUrl) ?? '') : '');
  const [openaqId, setOpenaqId] = useState(station?.sourceUrl ? (openaqLocationId(station.sourceUrl) ?? '') : '');
  const waqiUrl = waqiStationUrl(waqiId) ?? '';
  const openaqUrl = openaqLocationUrl(openaqId) ?? '';
  const formRef = useRef<HTMLFormElement>(null);
  // เลือกสถานีจากผลค้นหา: ใส่รหัส และเติมชื่อ/พิกัดในช่องที่ยังว่างอยู่ (ไม่ทับที่กรอกไว้)
  function pick(kind: 'waqi' | 'openaq', f: FoundStation) {
    if (kind === 'waqi') setWaqiId(f.id);
    else setOpenaqId(f.id);
    const el = (n: string) => formRef.current?.elements.namedItem(n) as HTMLInputElement | null;
    const fill = (n: string, v: string | null) => {
      const i = el(n);
      if (i && v && !i.value.trim()) i.value = v;
    };
    fill('name', f.name.slice(0, 80));
    fill('lat', f.lat === null ? null : String(f.lat));
    fill('lng', f.lng === null ? null : String(f.lng));
  }
  return (
    <form
      ref={formRef}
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
      {source === 'waqi' || source === 'openaq' ? (
        <>
          {source === 'waqi' ? (
            <StationFinder key="waqi" kind="waqi" keySet={keysSet.waqi} formRef={formRef} onPick={(f) => pick('waqi', f)} />
          ) : (
            <StationFinder key="openaq" kind="openaq" keySet={keysSet.openaq} formRef={formRef} onPick={(f) => pick('openaq', f)} />
          )}
          <label>
            <span>{source === 'waqi' ? 'รหัสสถานี WAQI (uid)' : 'รหัสสถานี OpenAQ (location id)'}</span>
            <input
              type="text"
              inputMode={source === 'waqi' ? 'text' : 'numeric'}
              value={source === 'waqi' ? waqiId : openaqId}
              onChange={(e) => (source === 'waqi' ? setWaqiId(e.target.value.trim().replace(/^@/, '')) : setOpenaqId(e.target.value.trim()))}
              maxLength={10}
              required
              pattern={source === 'waqi' ? '[Aa]?[0-9]{1,9}' : '[0-9]{1,9}'}
              placeholder="เลือกจากผลค้นหาด้านบน หรือกรอกตัวเลขเอง"
              spellCheck={false}
            />
            <small>
              {source === 'waqi' ? 'ดูรหัสได้จากปุ่มค้นหา เซ็นเซอร์ของเครือข่าย WAQI (เช่น GAIA) รหัสขึ้นต้นด้วย A เช่น A99496' : 'ดูรหัสได้จากปุ่มค้นหา หรือที่ explore.openaq.org (เลขท้ายลิงก์ของสถานี)'}{' '}
              {(source === 'waqi' ? waqiUrl : openaqUrl) ? <code className="url-preview">{source === 'waqi' ? waqiUrl : openaqUrl}</code> : null}
            </small>
          </label>
          <input type="hidden" name="sourceUrl" value={source === 'waqi' ? waqiUrl : openaqUrl} />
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
        พิกัดใช้เลือกสถานีที่ใกล้ผู้ดูที่สุดจาก GPS เว้นว่างได้ (สถานีนั้นจะไม่ถูกเลือกอัตโนมัติ) สถานี air4thai, WAQI และ OpenAQ เว้นว่างไว้ ระบบกรอกให้ตอนบันทึก (WAQI/OpenAQ ต้องตั้ง key แล้ว)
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

// ค้นหาสถานีของ WAQI (ด้วยคำ) / OpenAQ (รอบพิกัดในฟอร์ม รัศมี 25 กม.) แล้วให้เลือกจากรายการ
function StationFinder({ kind, keySet, formRef, onPick }: { kind: 'waqi' | 'openaq'; keySet: boolean; formRef: React.RefObject<HTMLFormElement | null>; onPick: (f: FoundStation) => void }) {
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [items, setItems] = useState<FoundStation[] | null>(null);
  const [error, setError] = useState('');
  const label = kind === 'waqi' ? 'WAQI' : 'OpenAQ';
  async function run() {
    const val = (n: string) => (formRef.current?.elements.namedItem(n) as HTMLInputElement | null)?.value ?? '';
    setBusy(true);
    setError('');
    try {
      const r = await searchStations(kind, q, val('lat'), val('lng'));
      setItems(r.ok ? r.items : null);
      if (!r.ok) setError(r.error ?? 'ค้นหาไม่สำเร็จ');
      else if (!r.items.length) setError('ไม่พบสถานี ลองคำอื่น' + (kind === 'openaq' ? ' หรือเปลี่ยนพิกัด' : ''));
    } catch {
      setItems(null);
      setError('ค้นหาไม่สำเร็จ ลองใหม่อีกครั้ง');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="finder">
      {!keySet ? (
        <p className="form-errors" role="note">
          ยังไม่ได้ตั้ง {kind === 'waqi' ? 'token' : 'API key'} ของ {label} — ค้นหาและดึงข้อมูลไม่ได้จนกว่าจะตั้ง (ปุ่ม "{label} key" ที่หน้ารายการสถานี) หรือกรอกรหัสสถานีเองแล้วตั้ง key ทีหลังก็ได้
        </p>
      ) : null}
      <div className="finder-bar">
        {kind === 'waqi' ? (
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void run();
              }
            }}
            maxLength={60}
            placeholder="ค้นหาสถานี เช่น Chiang Mai, Lamphun, Bangkok"
            aria-label="ค้นหาสถานี WAQI"
            spellCheck={false}
          />
        ) : (
          <span className="finder-note">ค้นสถานีที่วัด PM2.5 ในรัศมี 25 กม. รอบละติจูด/ลองจิจูดที่กรอกด้านล่าง</span>
        )}
        <button type="button" className="btn btn-secondary" onClick={() => void run()} disabled={busy}>
          {busy ? 'กำลังค้นหา…' : 'ค้นหาสถานี'}
        </button>
      </div>
      {error ? <p className="form-errors" role="alert">{error}</p> : null}
      {items && items.length ? (
        <ul className="finder-list">
          {items.map((f) => (
            <li key={f.id}>
              <button type="button" className="finder-item" onClick={() => onPick(f)}>
                <b>{f.name}</b>
                <small>
                  รหัส {f.id} · {f.detail}
                </small>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
