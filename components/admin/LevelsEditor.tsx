'use client';
import { startTransition, useActionState, useEffect, useMemo, useRef, useState } from 'react';
import { resetLevels, saveLevels, type ActionState } from '@/app/admin/actions';
import { rangeText } from '@/lib/aqi-levels';
import { MAX_EN, MAX_HEALTH_ITEM, parseHealth, parseLevels } from '@/lib/config/schema';
import { FACE_COUNT, MAX_LEVELS, MIN_LEVELS, type Advice, type AdviceTopic, type LevelConfig, type LevelHealth, type PublicConfig } from '@/lib/config/types';
import { tierFace } from '@/lib/tiers';
import FormStatus from './FormStatus';
import { confirmAction } from './alerts';
import SitePreview from './SitePreview';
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

// ช่องคำแนะนำในฟอร์มเก็บเป็นข้อความ (บรรทัดละข้อ) เพื่อไม่ให้บรรทัดว่างที่กำลังพิมพ์หายไป
type HealthDraft = { en: string; all: string; gen: string; risk: string };
const toDraft = (h: LevelHealth[]): HealthDraft[] => h.map((x) => ({ en: x.en, all: x.all.join('\n'), gen: x.gen.join('\n'), risk: x.risk.join('\n') }));

const GROUPS: Array<{ key: 'all' | 'gen' | 'risk'; label: string; hint: string }> = [
  { key: 'all', label: 'ประชาชนทุกคน', hint: 'ใช้เมื่อคำแนะนำเหมือนกันทุกกลุ่ม' },
  { key: 'gen', label: 'ประชาชนทั่วไป', hint: '' },
  { key: 'risk', label: 'ประชาชนกลุ่มเสี่ยง', hint: '' },
];

function rows(v: string) {
  return Math.min(8, Math.max(3, v.split('\n').length + 1));
}

const FACE_NAMES = ['ยิ้มกว้าง', 'ยิ้ม', 'เฉย ๆ', 'เศร้า', 'ตาไขว้'];

function newId(): string {
  return 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

// ระดับ AQI (เพิ่ม/ลบได้ MIN_LEVELS–MAX_LEVELS ระดับ) พร้อมพรีวิวหน้าตา ป้ายระดับ และแถบสเกลตามค่าที่กำลังแก้
type Props = {
  initial: LevelConfig[];
  official: LevelConfig[];
  /** คำอธิบายในกล่องเกณฑ์ AQI (ปุ่ม i) ที่บันทึกไว้ และค่าทางการ */
  initialHealth: LevelHealth[];
  officialHealth: LevelHealth[];
  /** สถานีหลัก + คำแนะนำค่ากลาง สำหรับพรีวิว */
  station: PublicConfig['station'];
  advice: Advice[];
  topics?: AdviceTopic[];
};

export default function LevelsEditor({ initial, official, initialHealth, officialHealth, station, advice, topics }: Props) {
  const [levels, setLevels] = useState(initial);
  const levelsRef = useRef(levels);
  levelsRef.current = levels;
  const [health, setHealth] = useState<HealthDraft[]>(() => toDraft(initialHealth));
  // ระดับที่กำลังแก้คำอธิบาย: พรีวิวเปิดกล่องเกณฑ์ AQI ที่ระดับนั้น
  const [focusModal, setFocusModal] = useState<{ level: number; n: number } | null>(null);
  // การ์ดที่กางอยู่ (ตาม id ระดับ) — ค่าเริ่มต้นย่อทั้งหมด ให้เห็นภาพรวมโดยไม่ต้องเลื่อนยาว
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  function toggle(id: string, force?: boolean) {
    setOpen((cur) => {
      const next = new Set(cur);
      if (force ?? !next.has(id)) next.add(id);
      else next.delete(id);
      return next;
    });
  }
  function openAndScroll(id: string) {
    toggle(id, true);
    requestAnimationFrame(() => document.getElementById('level-' + id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }
  const [state, formAction, pending] = useActionState(saveLevels, {});
  const [resetState, resetAction, resetting] = useActionState(async (): Promise<ActionState> => {
    const r = await resetLevels();
    if (r.ok) {
      setLevels(official.map((l) => ({ ...l })));
      setHealth(toDraft(officialHealth));
    }
    return r;
  }, {});

  function set(i: number, key: keyof LevelConfig, v: string) {
    setLevels((cur) => cur.map((l, j) => (j === i ? { ...l, [key]: key === 'max' || key === 'face' ? Number(v) : v } : l)));
  }
  // แทรกระดับใหม่ต่อจากระดับ i: ค่าสูงสุดอยู่กลางช่วงถัดไป สี/หน้าตา/คำอธิบายคัดลอกจากระดับ i ให้แก้ต่อ
  function addAfter(i: number) {
    if (levels.length >= MAX_LEVELS) return;
    const cur = levels[i];
    const next = levels[i + 1];
    const max = next ? Math.floor((cur.max + next.max) / 2) : Math.min(9999, cur.max + 100);
    const lv: LevelConfig = { ...cur, id: newId(), max, text: 'ระดับใหม่', label: 'ระดับใหม่' };
    setLevels((list) => [...list.slice(0, i + 1), lv, ...list.slice(i + 1)]);
    openAndScroll(lv.id);
    setHealth((list) => [...list.slice(0, i + 1), { ...list[i], en: 'New level' }, ...list.slice(i + 1)]);
  }
  function remove(i: number) {
    if (levels.length <= MIN_LEVELS) return;
    const name = levels[i].text || 'ระดับที่ ' + (i + 1);
    const id = levels[i].id;
    void confirmAction({
      title: 'ลบระดับ "' + name + '"?',
      text: 'คำแนะนำและคำอธิบายของระดับนี้ (ค่ากลางและเฉพาะสถานี) จะถูกลบด้วยเมื่อกดบันทึก',
      confirmText: 'ลบระดับ',
      danger: true,
    }).then((ok) => {
      if (!ok) return;
      // ลบตาม id (ลำดับอาจเปลี่ยนระหว่างที่กล่องยืนยันเปิดอยู่)
      const k = levelsRef.current.findIndex((l) => l.id === id);
      if (k < 0 || levelsRef.current.length <= MIN_LEVELS) return;
      setLevels((list) => list.filter((l) => l.id !== id));
      setHealth((h) => h.filter((_, j) => j !== k));
    });
  }
  function setH(i: number, key: keyof HealthDraft, v: string) {
    setHealth((cur) => cur.map((h, j) => (j === i ? { ...h, [key]: v } : h)));
  }
  function focusLevel(i: number) {
    setFocusModal((cur) => ({ level: i, n: (cur?.n ?? 0) + 1 }));
  }
  const maxes = levels.map((l) => l.max);
  // บันทึกไม่ผ่าน: กางทุกการ์ดให้เห็นช่องที่ต้องแก้
  useEffect(() => {
    if (state.errors?.length) setOpen(new Set(levels.map((l) => l.id)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);
  const parsedHealth = useMemo(() => parseHealth(health, levels.length), [health, levels.length]);
  const isOfficial =
    JSON.stringify(levels) === JSON.stringify(official) &&
    parsedHealth.ok &&
    JSON.stringify(parsedHealth.value) === JSON.stringify(officialHealth);

  // พรีวิวใช้ค่าที่กำลังแก้เมื่อถูกต้องทั้งหมด ระหว่างพิมพ์ค่าที่ยังไม่ครบ ใช้ค่าล่าสุดที่ถูกต้องไปก่อน
  const parsed = useMemo(() => parseLevels(levels), [levels]);
  const lastValid = useRef<LevelConfig[]>(initial);
  if (parsed.ok) lastValid.current = parsed.value;
  const previewLevels = parsed.ok ? parsed.value : lastValid.current;
  const lastValidHealth = useRef<LevelHealth[]>(initialHealth);
  if (parsedHealth.ok) lastValidHealth.current = parsedHealth.value;
  const previewHealth = parsedHealth.ok ? parsedHealth.value : lastValidHealth.current;
  const previewConfig = useMemo<PublicConfig>(
    () => ({ station, levels: previewLevels, advice, topics, health: previewHealth }),
    [station, previewLevels, advice, topics, previewHealth],
  );
  const firstError = !parsed.ok ? parsed.errors[0] : !parsedHealth.ok ? parsedHealth.errors[0] : null;

  return (
    <div className="split">
    <div className="split-main">
      <div className="scale-edit">
        <div className="preview-scale" aria-label="แถบสเกล: เพิ่มหรือลบระดับได้จากตรงนี้">
          {levels.map((l, i) => (
            <div key={l.id} className="ps-seg" onClick={(e) => { if (!(e.target as HTMLElement).closest('button')) openAndScroll(l.id); }} title={'ระดับที่ ' + (i + 1) + ': ' + l.text} style={{ background: HEX_RE.test(l.color) ? l.color : '#ccc', color: HEX_RE.test(l.onColor) ? l.onColor : '#000' }}>
              <span className="ps-range">{Number.isFinite(l.max) ? rangeText(maxes, i) : '?'}</span>
              <span className="ps-label">{l.label || 'ระดับที่ ' + (i + 1)}</span>
              {levels.length > MIN_LEVELS && (
                <button type="button" className="ps-del" onClick={() => remove(i)} aria-label={'ลบระดับที่ ' + (i + 1)} title="ลบระดับนี้">×</button>
              )}
              {i < levels.length - 1 && levels.length < MAX_LEVELS && (
                <button type="button" className="ps-add" onClick={() => addAfter(i)} aria-label={'แทรกระดับระหว่างระดับที่ ' + (i + 1) + ' และ ' + (i + 2)} title="แทรกระดับตรงนี้">+</button>
              )}
            </div>
          ))}
        </div>
        <button type="button" className="ps-add-end" onClick={() => addAfter(levels.length - 1)} disabled={levels.length >= MAX_LEVELS} aria-label="เพิ่มระดับต่อท้าย" title="เพิ่มระดับต่อท้าย">+</button>
      </div>

      <p className="hint levels-count">
        มี {levels.length} ระดับ (ตั้งได้ {MIN_LEVELS}–{MAX_LEVELS} ระดับ) — กด + บนแถบเพื่อแทรกระดับ กด × เพื่อลบ ระดับเรียงตามค่าสูงสุดจากน้อยไปมาก ค่าที่เกินระดับสุดท้ายนับเป็นระดับสุดท้าย
      </p>

      <div className="levels-bulk">
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(new Set(levels.map((l) => l.id)))}>ขยายทั้งหมด</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(new Set())}>ย่อทั้งหมด</button>
      </div>
      <form className="levels-form" onSubmit={(e) => submitKeepingValues(e, formAction)}>
        <input type="hidden" name="count" value={levels.length} />
        {levels.map((l, i) => (
          <fieldset key={l.id} id={'level-' + l.id} className={'level-card' + (open.has(l.id) ? ' is-open' : '')}>
            <legend className="sr-only">ระดับที่ {i + 1}</legend>
            <input type="hidden" name={'id_' + i} value={l.id} />
            <input type="hidden" name={'face_' + i} value={l.face} />
            <div className="level-head">
              <button type="button" className="level-toggle" aria-expanded={open.has(l.id)} aria-controls={'level-body-' + l.id} onClick={() => toggle(l.id)}>
                <svg className="level-chev" viewBox="0 0 20 20" aria-hidden="true"><path d="M7 4l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                <span className="level-no">ระดับที่ {i + 1}</span>
                <span className="level-mini-face" dangerouslySetInnerHTML={{ __html: tierFace(l.face, HEX_RE.test(l.color) ? l.color : '#cccccc', HEX_RE.test(l.ink) ? l.ink : '#333333') }} />
                <span className="level-pill" style={{ background: l.color, color: l.onColor }}>{l.text || '—'}</span>
                <span className="level-range">AQI {Number.isFinite(l.max) ? rangeText(maxes, i) : '?'}</span>
              </button>
              <div className="level-card-tools">
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => addAfter(i)} disabled={levels.length >= MAX_LEVELS} title="แทรกระดับใหม่ต่อจากระดับนี้">
                  + แทรก
                </button>
                <button type="button" className="btn btn-ghost btn-sm btn-danger" onClick={() => remove(i)} disabled={levels.length <= MIN_LEVELS}>
                  ลบ
                </button>
              </div>
            </div>
            <div className="level-body" id={'level-body-' + l.id}>
            <div className="level-preview">
              <span className="level-face" dangerouslySetInnerHTML={{ __html: tierFace(l.face, HEX_RE.test(l.color) ? l.color : '#cccccc', HEX_RE.test(l.ink) ? l.ink : '#333333') }} />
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
              <div className="face-field" role="radiogroup" aria-label={'หน้าตาของระดับที่ ' + (i + 1)}>
                <span>หน้าตา</span>
                <div className="face-options">
                  {Array.from({ length: FACE_COUNT }, (_, f) => (
                    <button
                      key={f}
                      type="button"
                      role="radio"
                      aria-checked={l.face === f}
                      title={FACE_NAMES[f]}
                      aria-label={FACE_NAMES[f]}
                      className={'face-opt' + (l.face === f ? ' is-on' : '')}
                      onClick={() => set(i, 'face', String(f))}
                      dangerouslySetInnerHTML={{ __html: tierFace(f, HEX_RE.test(l.color) ? l.color : '#cccccc', HEX_RE.test(l.ink) ? l.ink : '#333333') }}
                    />
                  ))}
                </div>
              </div>
            </div>
            <div className="level-health" onFocus={() => focusLevel(i)}>
              <div className="level-health-head">
                <b>คำอธิบายในกล่องเกณฑ์ AQI</b>
                <small>ข้อความที่แสดงเมื่อกดปุ่ม i บรรทัดละ 1 ข้อ กลุ่มที่เว้นว่างจะไม่แสดง พิมพ์ PM2.5 แล้วเลข 2.5 จะห้อยให้เอง</small>
              </div>
              <label className="level-health-en">
                <span>ชื่อภาษาอังกฤษ</span>
                <input type="text" name={'en_' + i} value={health[i]?.en ?? ''} maxLength={MAX_EN} required onChange={(e) => setH(i, 'en', e.target.value)} />
              </label>
              <div className="level-health-groups">
                {GROUPS.map((g) => (
                  <label key={g.key}>
                    <span>{g.label}</span>
                    <textarea
                      name={g.key + '_' + i}
                      value={health[i]?.[g.key] ?? ''}
                      rows={rows(health[i]?.[g.key] ?? '')}
                      maxLength={MAX_HEALTH_ITEM * 10 + 20}
                      placeholder={g.hint || 'เว้นว่างได้'}
                      onChange={(e) => setH(i, g.key, e.target.value)}
                    />
                  </label>
                ))}
              </div>
            </div>
            </div>
          </fieldset>
        ))}
        <button type="button" className="add-level" onClick={() => addAfter(levels.length - 1)} disabled={levels.length >= MAX_LEVELS}>
          + เพิ่มระดับต่อท้าย{levels.length >= MAX_LEVELS ? ' (ครบ ' + MAX_LEVELS + ' ระดับแล้ว)' : ''}
        </button>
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
          e.preventDefault();
          void confirmAction({
            title: 'คืนค่าเกณฑ์ทางการ คพ.?',
            text: 'ระดับ AQI ที่ตั้งเอง (รวมระดับที่เพิ่ม) และคำอธิบายในกล่องเกณฑ์ทั้งหมดจะถูกแทนด้วยค่าทางการของกรมควบคุมมลพิษ',
            confirmText: 'คืนค่าทางการ',
            danger: true,
          }).then((ok) => {
            if (ok) startTransition(() => resetAction());
          });
        }}
      >
        <button type="submit" className="btn btn-secondary" disabled={resetting || isOfficial}>
          {resetting ? 'กำลังคืนค่า…' : 'คืนค่าเกณฑ์ทางการ คพ.'}
        </button>
        {isOfficial ? <span className="hint">ตอนนี้ตรงกับเกณฑ์ทางการ</span> : null}
        <FormStatus state={resetState} />
      </form>
    </div>
    <aside className="split-side">
      <SitePreview
        slug={station.slug}
        config={previewConfig}
        levels={previewLevels}
        note={firstError ? 'ค่าบางช่องยังไม่ถูกต้อง พรีวิวแสดงค่าล่าสุดที่ถูกต้อง: ' + firstError : null}
        focusModal={focusModal}
      />
    </aside>
    </div>
  );
}
