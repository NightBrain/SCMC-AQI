'use client';
import { useActionState, useState } from 'react';
import { resetLevels, saveLevels, type ActionState } from '@/app/admin/actions';
import { rangeText } from '@/lib/aqi-levels';
import type { LevelConfig } from '@/lib/config/types';
import { tierFace } from '@/lib/tiers';
import FormStatus from './FormStatus';
import { submitKeepingValues } from './submit';

const HEX_RE = /^#[0-9a-f]{6}$/i;

function ColorField({ label, name, value, onChange }: { label: string; name: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="color-field">
      <span>{label}</span>
      <span className="color-inputs">
        <input type="color" value={HEX_RE.test(value) ? value : '#000000'} onChange={(e) => onChange(e.target.value.toUpperCase())} aria-label={label} />
        <input type="text" name={name} value={value} onChange={(e) => onChange(e.target.value)} maxLength={7} spellCheck={false} required pattern="#[0-9A-Fa-f]{6}" />
      </span>
    </label>
  );
}

// ตาราง 5 ระดับ AQI พร้อมพรีวิวหน้ายิ้ม ป้ายระดับ และแถบสเกลตามค่าที่กำลังแก้
export default function LevelsEditor({ initial, official }: { initial: LevelConfig[]; official: LevelConfig[] }) {
  const [levels, setLevels] = useState(initial);
  const [state, formAction, pending] = useActionState(saveLevels, {});
  const [resetState, resetAction, resetting] = useActionState(async (): Promise<ActionState> => {
    const r = await resetLevels();
    if (r.ok) setLevels(official.map((l) => ({ ...l })));
    return r;
  }, {});

  function set(i: number, key: keyof LevelConfig, v: string) {
    setLevels((cur) => cur.map((l, j) => (j === i ? { ...l, [key]: key === 'max' ? Number(v) : v } : l)));
  }
  const maxes = levels.map((l) => l.max);
  const isOfficial = JSON.stringify(levels) === JSON.stringify(official);

  return (
    <>
      <div className="preview-scale" aria-label="พรีวิวแถบสเกล">
        {levels.map((l, i) => (
          <div key={i} style={{ background: HEX_RE.test(l.color) ? l.color : '#ccc', color: HEX_RE.test(l.onColor) ? l.onColor : '#000' }}>
            {Number.isFinite(l.max) ? rangeText(maxes, i) : '?'}
          </div>
        ))}
      </div>

      <form className="levels-form" onSubmit={(e) => submitKeepingValues(e, formAction)}>
        {levels.map((l, i) => (
          <fieldset key={i} className="level-card">
            <legend>ระดับที่ {i + 1}</legend>
            <div className="level-preview">
              <span className="level-face" dangerouslySetInnerHTML={{ __html: tierFace(i, HEX_RE.test(l.color) ? l.color : '#cccccc', HEX_RE.test(l.ink) ? l.ink : '#333333') }} />
              <span className="level-pill" style={{ background: l.color, color: l.onColor }}>{l.text || '—'}</span>
              <b className="level-num" style={{ color: l.ink }}>{Number.isFinite(l.max) ? l.max : '?'}</b>
            </div>
            <div className="level-fields">
              <label>
                <span>ค่า AQI สูงสุด{i === levels.length - 1 ? ' (ปลายแถบสเกล)' : ''}</span>
                <input type="number" name={'max_' + i} value={Number.isFinite(l.max) ? l.max : ''} min={1} max={9999} step={1} required onChange={(e) => set(i, 'max', e.target.value)} />
              </label>
              <label>
                <span>ชื่อเต็ม (ป้ายระดับ)</span>
                <input type="text" name={'text_' + i} value={l.text} maxLength={60} required onChange={(e) => set(i, 'text', e.target.value)} />
              </label>
              <label>
                <span>ชื่อสั้น (แถบสเกล / กล่องเกณฑ์)</span>
                <input type="text" name={'label_' + i} value={l.label} maxLength={60} required onChange={(e) => set(i, 'label', e.target.value)} />
              </label>
              <ColorField label="สีของระดับ" name={'color_' + i} value={l.color} onChange={(v) => set(i, 'color', v)} />
              <ColorField label="สีเข้ม (ตัวเลขบนพื้นขาว)" name={'ink_' + i} value={l.ink} onChange={(v) => set(i, 'ink', v)} />
              <ColorField label="สีตัวหนังสือบนสีระดับ" name={'onColor_' + i} value={l.onColor} onChange={(v) => set(i, 'onColor', v)} />
            </div>
          </fieldset>
        ))}
        <div className="form-foot">
          <button type="submit" className="btn btn-primary" disabled={pending}>
            {pending ? 'กำลังบันทึก…' : 'บันทึกระดับ AQI'}
          </button>
          <FormStatus state={state} />
        </div>
      </form>

      <form
        className="reset-form"
        onSubmit={(e) => {
          if (!window.confirm('คืนค่าระดับ AQI ทั้งหมดเป็นเกณฑ์ทางการของกรมควบคุมมลพิษ?')) {
            e.preventDefault();
            return;
          }
          submitKeepingValues(e, resetAction);
        }}
      >
        <button type="submit" className="btn btn-secondary" disabled={resetting || isOfficial}>
          {resetting ? 'กำลังคืนค่า…' : 'คืนค่าเกณฑ์ทางการ คพ.'}
        </button>
        {isOfficial ? <span className="hint">ตอนนี้ตรงกับเกณฑ์ทางการ</span> : null}
        <FormStatus state={resetState} />
      </form>
    </>
  );
}
