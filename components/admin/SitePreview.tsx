'use client';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { rangeText } from '@/lib/aqi-levels';
import type { LevelConfig, PublicConfig } from '@/lib/config/types';

type Page = 'signage' | 'detail' | 'mobile';

// ขนาดจอจำลองของแต่ละมุมมอง (iframe เรนเดอร์ที่ขนาดนี้แล้วย่อให้พอดีกล่อง)
const VIEWS: Record<Page, { label: string; w: number; h: number }> = {
  signage: { label: 'จอหน้าแรก', w: 1920, h: 1080 },
  detail: { label: 'หน้ารายละเอียด', w: 1440, h: 900 },
  mobile: { label: 'มือถือ', w: 390, h: 844 },
};
const MOBILE_MAX_H = 560;

type Props = {
  /** slug ของสถานีที่จะแสดง */
  slug: string;
  /** config ที่กำลังแก้ (ยังไม่บันทึก) null = ใช้ค่าที่บันทึกแล้ว */
  config: PublicConfig | null;
  /** ระดับ AQI สำหรับปุ่มทดลองค่า (ใช้ของ config ถ้ามี) */
  levels: LevelConfig[];
  page?: Page;
  /** ข้อความใต้หัวพรีวิว เช่น ค่ายังไม่ถูกต้อง */
  note?: string | null;
  /** ย่อให้ทั้งจออยู่ในหน้าต่าง (หน้าตัวอย่างเต็มหน้า) */
  fitScreen?: boolean;
  /** เปิดกล่องเกณฑ์ AQI ที่ระดับนี้ (n เปลี่ยน = สั่งใหม่) ใช้ตอนผู้ดูแลแก้คำอธิบายของระดับนั้น */
  focusModal?: { level: number; n: number } | null;
};

// ค่า AQI ตัวแทนของแต่ละระดับ (กลางช่วง) ใช้ทดลองดูหน้าตาทุกระดับโดยไม่ต้องรออากาศเปลี่ยน
function sampleAqi(levels: LevelConfig[], i: number): number {
  const lo = i === 0 ? 0 : levels[i - 1].max + 1;
  return Math.max(lo, Math.round((lo + levels[i].max) / 2));
}

// พรีวิวหน้าเว็บจริงใน iframe (/s/<slug>?preview=1) ส่ง config ที่กำลังแก้และค่า AQI ทดลองผ่าน postMessage
export default function SitePreview({ slug, config, levels, page: initialPage = 'signage', note, fitScreen, focusModal }: Props) {
  const [page, setPage] = useState<Page>(initialPage);
  const [aqi, setAqi] = useState<number | null>(null);
  const [scale, setScale] = useState(0);
  const [loaded, setLoaded] = useState(false);
  // กล่องเกณฑ์ AQI ในพรีวิว: เลขระดับที่เปิดอยู่ หรือ null = ปิด
  const [modal, setModal] = useState<number | null>(null);
  // แก้คำอธิบายระดับไหน เปิดกล่องเกณฑ์ที่ระดับนั้น (มุมมองมือถือตัวหนังสือใหญ่พอให้อ่านในพรีวิว)
  useEffect(() => {
    if (!focusModal) return;
    setModal(focusModal.level);
    setPage((p) => {
      if (p !== 'mobile') setLoaded(false);
      return 'mobile';
    });
  }, [focusModal]);
  const boxRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const view = VIEWS[page];
  const base = '/s/' + encodeURIComponent(slug);
  const src = (page === 'signage' ? base : base + '/detail') + '?preview=1';
  const openHref = page === 'signage' ? base : base + '/detail';

  // ย่อ iframe ให้พอดีความกว้างกล่อง (มือถือ: พอดีความสูงที่กำหนดด้วย)
  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const fit = () => {
      const w = box.clientWidth;
      let s = w / view.w;
      if (page === 'mobile') s = Math.min(s, MOBILE_MAX_H / view.h);
      if (fitScreen) {
        const room = window.innerHeight - box.getBoundingClientRect().top - window.scrollY - 64;
        s = Math.min(s, Math.max(320, room) / view.h);
      }
      setScale(s);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(box);
    if (fitScreen) window.addEventListener('resize', fit);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', fit);
    };
  }, [page, view.w, view.h, fitScreen]);

  // ส่งค่าปัจจุบันให้ iframe: ตอนค่าเปลี่ยน และตอน iframe บอกว่าพร้อม (โหลดเสร็จ / โหลดใหม่)
  const latest = useRef({ config, aqi, modal });
  latest.current = { config, aqi, modal };
  useEffect(() => {
    const send = () => {
      const win = frameRef.current?.contentWindow;
      const cur = latest.current;
      if (win) win.postMessage({ type: 'scmc-preview', config: cur.config, aqi: cur.aqi, modal: cur.modal }, location.origin);
    };
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== location.origin || e.source !== frameRef.current?.contentWindow) return;
      if (e.data && e.data.type === 'scmc-preview-ready') {
        setLoaded(true);
        send();
      }
    };
    window.addEventListener('message', onMsg);
    const t = setTimeout(send, 120);
    return () => {
      window.removeEventListener('message', onMsg);
      clearTimeout(t);
    };
  }, [config, aqi, modal]);

  const lv = config ? config.levels : levels;
  const maxes = lv.map((l) => l.max);
  const frameH = Math.round(view.h * scale);
  const frameW = Math.round(view.w * scale);

  return (
    <section className="site-preview card" aria-label="ตัวอย่างหน้าเว็บ">
      <div className="sp-head">
        <b>ตัวอย่างหน้าเว็บ</b>
        <a href={openHref} target="_blank" rel="noopener" className="sp-open">
          เปิดหน้าจริง ↗
        </a>
      </div>
      <div className="seg" role="tablist" aria-label="มุมมอง">
        {(Object.keys(VIEWS) as Page[]).map((p) => (
          <button
            key={p}
            type="button"
            role="tab"
            aria-selected={page === p}
            className={page === p ? 'is-on' : ''}
            onClick={() => {
              setLoaded(false);
              setPage(p);
            }}
          >
            {VIEWS[p].label}
          </button>
        ))}
      </div>

      <div className="sp-aqi" role="group" aria-label="ทดลองค่า AQI">
        <span>ทดลองค่า AQI</span>
        <button type="button" className={'chip' + (aqi === null ? ' is-on' : '')} onClick={() => setAqi(null)}>
          ค่าจริง
        </button>
        {lv.map((l, i) => {
          const v = sampleAqi(lv, i);
          return (
            <button
              key={i}
              type="button"
              className={'chip chip-level' + (aqi === v ? ' is-on' : '')}
              style={{ '--c': l.color, '--on': l.onColor } as React.CSSProperties}
              onClick={() => setAqi(v)}
              title={l.text + ' (' + rangeText(maxes, i) + ')'}
            >
              {v}
            </button>
          );
        })}
      </div>

      <div className="sp-aqi">
        <span>กล่องเกณฑ์ AQI (ปุ่ม i)</span>
        <button type="button" className={'chip' + (modal === null ? ' is-on' : '')} onClick={() => setModal(null)}>
          ซ่อน
        </button>
        {lv.map((l, i) => (
          <button
            key={i}
            type="button"
            className={'chip chip-level' + (modal === i ? ' is-on' : '')}
            style={{ '--c': l.color, '--on': l.onColor } as React.CSSProperties}
            onClick={() => setModal(i)}
            title={'เปิดกล่องเกณฑ์ที่ระดับ ' + l.text}
          >
            {l.label}
          </button>
        ))}
      </div>

      {note ? <p className="sp-note" role="status">{note}</p> : null}

      <div ref={boxRef} className={'sp-stage' + (page === 'mobile' ? ' is-mobile' : '')} style={{ height: frameH || undefined }}>
        {scale > 0 ? (
          <div className="sp-frame-wrap" style={{ width: frameW, height: frameH }}>
            <iframe
              ref={frameRef}
              key={page}
              src={src}
              title={'ตัวอย่าง ' + view.label}
              width={view.w}
              height={view.h}
              style={{ transform: 'scale(' + scale + ')' }}
              tabIndex={-1}
              scrolling="no"
              onLoad={() => setLoaded(true)}
            />
            {!loaded ? <span className="sp-loading">กำลังโหลด…</span> : null}
          </div>
        ) : null}
      </div>
      <p className="hint sp-foot">
        {config ? 'พรีวิวเปลี่ยนตามที่แก้ทันที (ยังไม่บันทึกจนกว่าจะกดบันทึก) · ' : ''}
        {aqi === null ? 'ใช้ค่าอากาศจริงของสถานี' : 'ค่า AQI ทดลอง ' + aqi + ' (ค่าอื่นเป็นค่าจริง)'}
      </p>
    </section>
  );
}
