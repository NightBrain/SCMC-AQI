'use client';
import '@fortawesome/fontawesome-free/css/all.min.css';
import { useActionState, useEffect, useMemo, useRef, useState } from 'react';
import type { ActionState } from '@/app/admin/actions';
import { TOPIC_ICONS } from '@/lib/advice-topics';
import { MAX_TOPICS, MIN_TOPICS, type Advice, type AdviceTopic, type LevelConfig, type PublicConfig } from '@/lib/config/types';
import FormStatus from './FormStatus';
import SitePreview from './SitePreview';
import { submitKeepingValues } from './submit';
import { confirmAction } from './alerts';

type Props = {
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
  levels: LevelConfig[];
  initial: Advice[];
  topics: AdviceTopic[];
  /** ฟอร์มค่ากลาง: แก้หัวข้อได้ (ชื่อ ไอคอน เพิ่ม/ลบ) — ฟอร์มของสถานีใช้หัวข้อค่ากลาง */
  editTopics?: boolean;
  /** ฟอร์มของสถานี: มีสวิตช์ "ใช้ค่ากลาง" */
  station?: { id: number; usesDefault: boolean };
  /** พรีวิวหน้ารายละเอียดของสถานีนี้ (fallback = คำแนะนำค่ากลาง ใช้ตอนเลือก "ใช้ค่ากลาง") */
  preview?: { station: PublicConfig['station']; fallback: Advice[]; note?: string | null };
};

const ICON_KEYS = Object.keys(TOPIC_ICONS);

function newTopicId(): string {
  return 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
}

function Icon({ k }: { k: string }) {
  const ic = TOPIC_ICONS[k] ?? TOPIC_ICONS.run;
  return <i className={'fa-solid ' + ic.fa} aria-hidden="true" />;
}

// ตารางคำแนะนำ: ระดับ AQI × หัวข้อ (ข้อความในแถบใต้การ์ด AQI ของหน้า /detail)
export default function AdviceForm({ action, levels, initial, topics, editTopics, station, preview }: Props) {
  const [state, formAction, pending] = useActionState(action, {});
  const [useDefault, setUseDefault] = useState(station ? station.usesDefault : false);
  const [tps, setTps] = useState<AdviceTopic[]>(topics);
  const [iconFor, setIconFor] = useState<string | null>(null);
  const [iconQuery, setIconQuery] = useState('');
  const formRef = useRef<HTMLFormElement>(null);
  // ข้อความที่กำลังพิมพ์ สำหรับพรีวิว (ช่องที่ว่างใช้ข้อความเดิมไปก่อน)
  const [draft, setDraft] = useState<Advice[]>(initial);
  function readDraft(form: HTMLFormElement | null) {
    if (!form) return;
    const fd = new FormData(form);
    setDraft(levels.map((_, i) => {
      const row: Advice = {};
      for (const t of tps) {
        const v = fd.get('a_' + i + '_' + t.id);
        row[t.id] = typeof v === 'string' && v.trim() ? v.trim() : initial[i]?.[t.id] ?? '';
      }
      return row;
    }));
  }
  // หัวข้อเปลี่ยน (เพิ่ม/ลบ) → อ่านช่องใหม่ให้พรีวิว
  useEffect(() => readDraft(formRef.current), [tps]); // eslint-disable-line react-hooks/exhaustive-deps

  function setTopic(j: number, patch: Partial<AdviceTopic>) {
    setTps((cur) => cur.map((t, k) => (k === j ? { ...t, ...patch } : t)));
  }
  function addTopic() {
    if (tps.length >= MAX_TOPICS) return;
    const used = new Set(tps.map((t) => t.icon));
    const icon = ICON_KEYS.find((k) => !used.has(k)) ?? 'run';
    setTps((cur) => [...cur, { id: newTopicId(), title: 'หัวข้อใหม่', icon }]);
  }
  async function removeTopic(j: number) {
    if (tps.length <= MIN_TOPICS) return;
    const t = tps[j];
    const ok = await confirmAction({
      title: 'ลบหัวข้อ "' + t.title + '"?',
      text: 'ข้อความของหัวข้อนี้ทุกระดับจะถูกลบเมื่อกดบันทึก (ยังไม่บันทึกจนกว่าจะกดปุ่มบันทึก)',
      confirmText: 'ลบหัวข้อ',
      danger: true,
    });
    if (ok) setTps((cur) => cur.filter((x) => x.id !== t.id));
  }

  const previewAdvice = useDefault && preview ? preview.fallback : draft;
  const previewConfig = useMemo<PublicConfig | null>(
    () => (preview ? { station: preview.station, levels, advice: previewAdvice, topics: tps } : null),
    [preview, levels, previewAdvice, tps],
  );
  const form = (
    <form ref={formRef} className="advice-form" onSubmit={(e) => submitKeepingValues(e, formAction)} onInput={(e) => readDraft(e.currentTarget)}>
      {station ? (
        <>
          <input type="hidden" name="stationId" value={station.id} />
          <label className="switch">
            <input type="checkbox" role="switch" name="useDefault" checked={useDefault} onChange={(e) => setUseDefault(e.target.checked)} />
            <span>ใช้คำแนะนำค่ากลาง (ไม่ตั้งเฉพาะสถานีนี้)</span>
          </label>
        </>
      ) : null}
      <input type="hidden" name="count" value={levels.length} />

      {editTopics ? (
        <fieldset className="topics-edit">
          <legend>
            หัวข้อคำแนะนำ <span className="hint">({tps.length}/{MAX_TOPICS} หัวข้อ)</span>
          </legend>
          <input type="hidden" name="tcount" value={tps.length} />
          <div className="topics-list">
            {tps.map((t, j) => (
              <div className="topic-card" key={t.id}>
                <input type="hidden" name={'tid_' + j} value={t.id} />
                <input type="hidden" name={'ticon_' + j} value={t.icon} />
                <button
                  type="button"
                  className={'topic-icon' + (iconFor === t.id ? ' is-on' : '')}
                  onClick={() => {
                    setIconQuery('');
                    setIconFor((cur) => (cur === t.id ? null : t.id));
                  }}
                  aria-expanded={iconFor === t.id}
                  aria-label={'เปลี่ยนไอคอนของ ' + t.title}
                  title="เปลี่ยนไอคอน"
                >
                  <Icon k={t.icon} />
                </button>
                <label className="topic-title">
                  <span className="sr-only">ชื่อหัวข้อที่ {j + 1}</span>
                  <input type="text" name={'ttitle_' + j} value={t.title} maxLength={30} required onChange={(e) => setTopic(j, { title: e.target.value })} />
                </label>
                <button type="button" className="topic-del" onClick={() => removeTopic(j)} disabled={tps.length <= MIN_TOPICS} aria-label={'ลบหัวข้อ ' + t.title} title="ลบหัวข้อนี้">
                  ×
                </button>
                {iconFor === t.id ? (
                  <div className="icon-pop" onKeyDown={(e) => { if (e.key === 'Escape') setIconFor(null); }}>
                  <input
                    type="search"
                    className="icon-search"
                    placeholder={'ค้นหาไอคอน (' + ICON_KEYS.length + ' แบบ) เช่น เด็ก ปอด รถ'}
                    value={iconQuery}
                    onChange={(e) => setIconQuery(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }}
                    aria-label="ค้นหาไอคอน"
                    autoFocus
                  />
                  <div className="icon-grid" role="radiogroup" aria-label={'ไอคอนของ ' + t.title}>
                    {ICON_KEYS.filter((k) => !iconQuery.trim() || TOPIC_ICONS[k].name.includes(iconQuery.trim())).map((k) => (
                      <button
                        key={k}
                        type="button"
                        role="radio"
                        aria-checked={t.icon === k}
                        className={'icon-opt' + (t.icon === k ? ' is-on' : '')}
                        title={TOPIC_ICONS[k].name}
                        aria-label={TOPIC_ICONS[k].name}
                        onClick={() => {
                          setTopic(j, { icon: k });
                          setIconFor(null);
                        }}
                      >
                        <Icon k={k} />
                      </button>
                    ))}
                  </div>
                  <p className="icon-pop-name">{TOPIC_ICONS[t.icon]?.name}</p>
                  </div>
                ) : null}
              </div>
            ))}
            {tps.length < MAX_TOPICS ? (
              <button type="button" className="topic-add" onClick={addTopic}>
                + เพิ่มหัวข้อ
              </button>
            ) : null}
          </div>
        </fieldset>
      ) : null}

      <div className={'advice-table' + (useDefault ? ' is-disabled' : '')} style={{ ['--n' as string]: tps.length }}>
        <div className="advice-row advice-head" aria-hidden="true">
          <span>ระดับ</span>
          {tps.map((t) => (
            <span key={t.id}>
              <Icon k={t.icon} /> {t.title}
            </span>
          ))}
        </div>
        {levels.map((l, i) => (
          <div className="advice-row" key={l.id}>
            <span className="advice-level">
              <i style={{ background: l.color }} aria-hidden="true" />
              {l.text}
            </span>
            {tps.map((t) => (
              <label key={t.id}>
                <span className="sr-only">{l.text}: </span>
                <span className="advice-field-label">{t.title}</span>
                <input type="text" name={'a_' + i + '_' + t.id} defaultValue={initial[i]?.[t.id] ?? ''} maxLength={40} required={!useDefault} disabled={useDefault} />
              </label>
            ))}
          </div>
        ))}
      </div>
      <div className="form-foot">
        <button type="submit" className="btn btn-primary" disabled={pending}>
          {pending ? 'กำลังบันทึก…' : editTopics ? 'บันทึกหัวข้อและคำแนะนำ' : 'บันทึกคำแนะนำ'}
        </button>
        <FormStatus state={state} />
      </div>
    </form>
  );
  if (!preview || !previewConfig) return <div className="card">{form}</div>;
  return (
    <div className="split">
      <div className="split-main card">{form}</div>
      <aside className="split-side">
        <SitePreview slug={preview.station.slug} config={previewConfig} levels={levels} page="detail" note={preview.note} />
      </aside>
    </div>
  );
}
