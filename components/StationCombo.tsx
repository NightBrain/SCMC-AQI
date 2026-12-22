'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { DustboyStation } from '@/lib/dustboy';
import { filterStations } from '@/lib/station-search';

type Logo = { src: string; alt: string };
type Item = { name: string; href: string; logo: Logo };

// ความสูงของจอส่วนที่มองเห็น (ไม่รวมคีย์บอร์ดมือถือ)
const viewHeight = () => window.visualViewport?.height ?? window.innerHeight;

const MAX_ROWS = 60; // แสดงไม่เกินเท่านี้ ที่เหลือหาด้วยช่องค้นหา

// ช่องเลือกสถานีของหน้าปฏิทิน: กดแล้วค้นชื่อได้ มีทั้งสถานีในหลังบ้านและสถานี DustBoy ทั้งหมด (โหลดรายชื่อเมื่อเปิดครั้งแรก)
// ก่อน React เริ่มทำงาน (หรือเบราว์เซอร์เก่าที่รันไม่ได้) เป็น <select> ธรรมดาของสถานีในหลังบ้าน
export default function StationCombo({
  name,
  logo,
  current,
  stations,
  dustboyLogo,
  query,
}: {
  name: string;
  logo: Logo;
  current: string;
  stations: Item[];
  dustboyLogo: Logo;
  /** ?month=…&metric=… ที่เลือกอยู่ */
  query: string;
}) {
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const [dust, setDust] = useState<Item[] | 'loading' | 'error' | null>(null);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const [room, setRoom] = useState(0); // ความสูงที่เหลือใต้ปุ่ม (px)
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  useEffect(() => setReady(true), []);

  const show = () => {
    const r = btn.current!.getBoundingClientRect();
    const width = Math.min(420, window.innerWidth - 16);
    setPos({ top: r.bottom + 8, left: Math.max(8, Math.min(r.left, window.innerWidth - width - 8)) });
    setRoom(viewHeight() - r.bottom - 16);
    setQ('');
    setActive(0);
    setOpen(true);
    if (dust === null || dust === 'error') {
      setDust('loading');
      fetch('/api/dustboy')
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
        .then((d: { stations: DustboyStation[] }) => setDust(d.stations.map((s) => ({ name: s.name, href: '/dustboy/' + s.id + '/calendar' + query, logo: dustboyLogo }))))
        .catch(() => setDust('error'));
    }
  };
  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) btn.current?.focus();
  };

  // กดนอกกล่องหรือเปลี่ยนขนาดจอ = ปิด
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!pop.current?.contains(t) && !btn.current?.contains(t)) setOpen(false);
    };
    let w = window.innerWidth; // คีย์บอร์ดมือถือเปลี่ยนแค่ความสูง ไม่ต้องปิด
    const onResize = () => {
      if (window.innerWidth !== w) setOpen(false);
      w = window.innerWidth;
    };
    // คีย์บอร์ดมือถือขึ้นมาบัง: ย่อรายการให้เห็นครบเหนือคีย์บอร์ด
    const fit = () => setRoom(viewHeight() - pos.top - 8);
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('resize', onResize);
    window.visualViewport?.addEventListener('resize', fit);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      window.removeEventListener('resize', onResize);
      window.visualViewport?.removeEventListener('resize', fit);
    };
  }, [open, pos.top]);

  const found = useMemo(() => filterStations([...stations, ...(Array.isArray(dust) ? dust : [])], q), [stations, dust, q]);
  const rows = found.slice(0, MAX_ROWS);
  useEffect(() => {
    if (open) document.getElementById('cal-combo-' + active)?.scrollIntoView({ block: 'nearest' });
  }, [open, active]);

  const label = (
    <>
      <img className="station-logo" src={logo.src} alt={logo.alt} />
      <span className="station-name">{name}</span>
      <i className="fa-solid fa-chevron-down station-caret" aria-hidden="true"></i>
    </>
  );

  if (!ready) {
    return (
      <span className="station-picker">
        {label}
        <select id="cal-station" className="station-select" aria-label="เลือกสถานี" defaultValue={current}>
          {stations.some((s) => s.href === current) ? null : <option value={current}>{name}</option>}
          {stations.map((s) => (
            <option key={s.href} value={s.href}>
              {s.name}
            </option>
          ))}
        </select>
      </span>
    );
  }

  return (
    <>
      <button ref={btn} type="button" className="station-picker cal-combo-btn" onClick={() => (open ? close() : show())} aria-haspopup="listbox" aria-expanded={open} aria-label={'เลือกสถานี ตอนนี้คือ ' + name} title={name}>
        {label}
      </button>
      {open
        ? createPortal(
            <div ref={pop} className="cal-combo" style={{ ...pos, maxHeight: `min(28rem, ${Math.max(200, room)}px)` }}>
              <label className="cal-combo-search">
                <i className="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
                <input
                  autoFocus
                  type="search"
                  role="combobox"
                  aria-expanded="true"
                  aria-controls="cal-combo-list"
                  aria-activedescendant={rows[active] ? 'cal-combo-' + active : undefined}
                  aria-label="ค้นหาสถานี"
                  placeholder="ค้นหาสถานี อำเภอ หรือจังหวัด"
                  autoComplete="off"
                  value={q}
                  onChange={(e) => {
                    setQ(e.target.value);
                    setActive(0);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      close();
                    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                      e.preventDefault();
                      setActive((i) => Math.max(0, Math.min(rows.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1))));
                    } else if (e.key === 'Enter' && rows[active]) {
                      e.preventDefault();
                      location.href = rows[active].href;
                    } else if (e.key === 'Tab') close(false);
                  }}
                />
              </label>
              <ul id="cal-combo-list" className="cal-combo-list" role="listbox" aria-label="สถานี">
                {rows.map((s, i) => (
                  <li key={s.href} role="presentation">
                    <a id={'cal-combo-' + i} role="option" tabIndex={-1} aria-selected={s.href === current} className={(i === active ? 'is-active' : '') + (s.href === current ? ' is-current' : '')} href={s.href} title={s.name}>
                      <span>{s.name}</span>
                      <img src={s.logo.src} alt={s.logo.alt} />
                    </a>
                  </li>
                ))}
              </ul>
              <p className="cal-combo-note" role="status">
                {dust === 'loading'
                  ? 'กำลังโหลดรายชื่อสถานี DustBoy…'
                  : dust === 'error'
                    ? 'โหลดรายชื่อสถานี DustBoy ไม่ได้ ปิดแล้วเปิดใหม่เพื่อลองอีกครั้ง'
                    : !found.length
                      ? `ไม่พบสถานีที่ตรงกับ “${q.trim()}”`
                      : found.length > MAX_ROWS
                        ? `แสดง ${MAX_ROWS} จาก ${found.length} สถานี พิมพ์เพื่อค้นหา`
                        : `${found.length} สถานี`}
              </p>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
