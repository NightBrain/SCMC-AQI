'use client';

import 'leaflet/dist/leaflet.css';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { outlineFor } from '@/lib/color';
import type { DustboyStation } from '@/lib/dustboy';
import { DUSTBOY_CREDIT } from '@/lib/source-logo';
import { dustboyMarkers, matchesStationQuery, type DustMarker, type LevelCard, type MapMarker } from '@/lib/map/markers';
import { ME_ANCHOR, ME_SIZE, ME_SVG } from './map-me';
import type { MapEngine, PinSpec } from './map-engine/types';

const HEX = /^#[0-9a-f]{3,8}$/i;
const safe = (c: string | undefined, fallback: string) => (c && HEX.test(c) ? c : fallback);

const DUST_ROWS = 40; // รายการแสดงสถานี DustBoy ไม่เกินเท่านี้ ที่เหลือหาด้วยช่องค้นหา

// แผนที่สถานี + รายการสถานี: ตั้ง GOOGLE_MAPS_API_KEY = Google Maps, ไม่ตั้ง = Leaflet + OpenStreetMap
// กดหมุด/รายการ: เลื่อน/ซูมกล้องไปที่สถานีและแสดงการ์ด AQI, กด X (หรือ Esc): ปิดการ์ด (ไม่ซูมออก)
export default function StationMap({
  markers,
  noCoords,
  focus,
  googleKey,
  levels,
  cards,
}: {
  markers: MapMarker[];
  noCoords: MapMarker[];
  focus?: string;
  googleKey?: string;
  /** ระดับ AQI และการ์ดของแต่ละระดับ (ลำดับเดียวกัน) ใช้สร้างการ์ดของสถานี DustBoy */
  levels: Array<{ max: number }>;
  cards: LevelCard[];
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapEngine | null>(null);
  const pins = useRef<Record<string, HTMLElement>>({});
  const [engineOn, setEngineOn] = useState<MapEngine | null>(null); // แผนที่พร้อมแล้ว (วางจุด DustBoy ได้)
  const [dust, setDust] = useState<DustMarker[]>([]);
  const selectRef = useRef<(slug: string, animate?: boolean) => void>(() => {});
  const [sel, setSel] = useState<string | null>(null);
  const [q, setQ] = useState(''); // คำค้นในช่องค้นหาสถานี
  const meEl = useRef<HTMLElement | null>(null); // ตัวการ์ตูนที่ตำแหน่งผู้ใช้
  const [mapErr, setMapErr] = useState<string | null>(null);
  // Google ปฏิเสธ key (ผิด / ยังไม่เปิด API / ไม่ได้ผูกบัญชีจ่ายเงิน / โดเมนไม่ตรง) = สลับไปใช้ OpenStreetMap เอง หน้าไม่พัง
  const [googleFailed, setGoogleFailed] = useState(false);
  const useGoogle = !!googleKey && !googleFailed;
  useEffect(() => {
    if (!googleKey) return;
    const w = window as unknown as { gm_authFailure?: () => void };
    w.gm_authFailure = () => {
      console.warn('Google Maps ปฏิเสธ API key: สลับไปใช้แผนที่ OpenStreetMap');
      setGoogleFailed(true);
    };
    return () => {
      delete w.gm_authFailure;
    };
  }, [googleKey]);
  const [locating, setLocating] = useState(false);
  const [located, setLocated] = useState(false);
  const [locMsg, setLocMsg] = useState<string | null>(null);
  const [listOpen, setListOpen] = useState(false); // รายการสถานี: ซ่อนไว้ กดปุ่มค้นหาจึงเปิด
  const [toolsEl, setToolsEl] = useState<HTMLElement | null>(null); // ช่องปุ่มท้ายกล่องแบรนด์ (MapView)
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => setToolsEl(document.getElementById('map-tools')), []);
  // เปิดรายการแล้วโฟกัสช่องค้นหาทันทีเฉพาะจอกว้าง (มือถือไม่เด้งคีย์บอร์ดทับรายการทันที)
  useEffect(() => {
    if (listOpen && window.innerWidth >= 701) searchRef.current?.focus();
  }, [listOpen]);
  // Esc ปิดรายการสถานี
  useEffect(() => {
    if (!listOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setListOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [listOpen]);

  // เลือกสถานี: ถ้ายังอยู่มุมกว้างจะซูมเข้าไปที่สถานี แต่ถ้าซูมเข้าอยู่แล้วจะเลื่อนมุมกล้องไปหาสถานีใหม่เฉย ๆ
  // (ไม่ซูมออกแล้วซูมเข้า เพราะเวียนหัว) โดยเลื่อนศูนย์กลางให้หมุดอยู่กลางพื้นที่ที่ไม่ถูกแผงบัง
  const select = useCallback(
    (slug: string, animate = true) => {
      const m = markers.find((x) => x.slug === slug) ?? dust.find((x) => x.slug === slug);
      const map = mapRef.current;
      if (!m || !map) return;
      map.focus(m.lat, m.lng, animate);
      setSel(slug);
      setListOpen(false); // แผงสถานีกับรายการอยู่ที่เดียวกัน: เลือกสถานีแล้วปิดรายการ
    },
    [markers, dust],
  );
  selectRef.current = select;

  // ตำแหน่งของฉัน: ขอพิกัดจากเบราว์เซอร์ (ผู้ใช้ต้องกดอนุญาต) แล้ววางตัวการ์ตูนและบินไปที่นั่น
  // พิกัดอยู่ในเบราว์เซอร์เท่านั้น ไม่ส่งไปเซิร์ฟเวอร์
  const locate = useCallback(() => {
    if (!mapRef.current) return;
    if (!('geolocation' in navigator)) {
      setLocMsg('เบราว์เซอร์นี้หาตำแหน่งไม่ได้');
      return;
    }
    setLocating(true);
    setLocMsg('กำลังหาตำแหน่งของคุณ…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (!meEl.current) {
          const el = document.createElement('div');
          el.className = 'map-me';
          el.innerHTML = ME_SVG + '<span class="map-me-tag">คุณอยู่ที่นี่</span>';
          meEl.current = el;
        }
        mapRef.current?.showMe(pos.coords.latitude, pos.coords.longitude, meEl.current, ME_SIZE, ME_ANCHOR);
        setLocating(false);
        setLocated(true);
        setLocMsg(null);
      },
      (err) => {
        setLocating(false);
        setLocMsg(
          err.code === err.PERMISSION_DENIED
            ? 'ไม่ได้รับอนุญาตให้ใช้ตำแหน่ง (เปิดได้ที่การตั้งค่าเบราว์เซอร์)'
            : err.code === err.TIMEOUT
              ? 'หาตำแหน่งนานเกินไป ลองใหม่อีกครั้ง'
              : 'หาตำแหน่งไม่ได้ในตอนนี้',
        );
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 },
    );
  }, []);

  // ข้อความแจ้งหายเองหลัง 4 วินาที (ยกเว้นตอนกำลังหา)
  useEffect(() => {
    if (!locMsg || locating) return;
    const t = setTimeout(() => setLocMsg(null), 4000);
    return () => clearTimeout(t);
  }, [locMsg, locating]);

  // ปิดการ์ด: แค่ปิดแผง ไม่ซูมออก (มุมกล้องคงเดิม)
  const close = useCallback(() => {
    setSel(null);
  }, []);

  useEffect(() => {
    let cancelled = false;
    let engine: MapEngine | null = null;
    // หมุดวงกลมสีตามระดับ AQI + ตัวเลข (HTML ชุดเดียวกันทั้ง Google / Leaflet)
    const specs: PinSpec[] = markers.map((m) => {
      const el = document.createElement('span');
      el.className = 'map-pin' + (m.aqi === null ? ' is-empty' : '');
      el.style.background = safe(m.level?.color, '#cbd5e1');
      el.style.color = safe(m.level?.onColor, '#0f172a');
      el.textContent = m.aqi === null ? '–' : String(Math.round(m.aqi));
      pins.current[m.slug] = el;
      return { slug: m.slug, name: m.name, lat: m.lat, lng: m.lng, el };
    });
    const opts = { pins: specs, onPin: (slug: string) => selectRef.current(slug) };
    (async () => {
      const box = boxRef.current;
      if (!box) return;
      try {
        if (useGoogle && googleKey) {
          const { createGoogleMap } = await import('./map-engine/google');
          engine = await createGoogleMap(box, googleKey, opts);
        } else {
          const { createLeafletMap } = await import('./map-engine/leaflet');
          engine = await createLeafletMap(box, opts);
        }
      } catch {
        // โหลดสคริปต์ Google ไม่ได้ = ใช้ OpenStreetMap แทน
        if (cancelled) return;
        if (useGoogle) setGoogleFailed(true);
        else setMapErr('โหลดแผนที่ไม่ได้ ลองรีเฟรชหน้าอีกครั้ง');
        return;
      }
      if (cancelled) {
        engine.destroy();
        return;
      }
      mapRef.current = engine;
      setEngineOn(engine);
      if (focus && markers.some((m) => m.slug === focus)) selectRef.current(focus, false);
    })();
    return () => {
      cancelled = true;
      engine?.destroy();
      mapRef.current = null;
      setEngineOn(null);
      meEl.current = null;
      pins.current = {};
    };
  }, [markers, focus, googleKey, useGoogle]);

  // สถานี DustBoy ทั้งหมด: ดึงหลังเปิดหน้า แผนที่กับสถานีหลักจึงไม่ต้องรอ (ดึงไม่ได้ = มีแต่สถานีหลักเหมือนเดิม)
  useEffect(() => {
    const ctrl = new AbortController();
    fetch('/api/dustboy', { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { stations?: DustboyStation[] } | null) => {
        if (d?.stations) setDust(dustboyMarkers(d.stations, levels, cards));
      })
      .catch(() => {});
    return () => ctrl.abort();
  }, [levels, cards]);

  useEffect(() => {
    if (!engineOn || !dust.length) return;
    const dots: PinSpec[] = dust.map((m) => {
      const el = document.createElement('span');
      el.className = 'map-dot' + (m.aqi === null ? ' is-empty' : '');
      el.style.background = safe(m.level?.color, '#cbd5e1');
      el.style.color = safe(m.level?.onColor, '#0f172a');
      el.textContent = m.aqi === null ? '–' : String(m.aqi);
      pins.current[m.slug] = el;
      return { slug: m.slug, name: m.name, lat: m.lat, lng: m.lng, el };
    });
    engineOn.addDots(dots, (slug) => selectRef.current(slug));
  }, [engineOn, dust]);

  // หมุดของสถานีที่เลือกเด่นขึ้น
  useEffect(() => {
    for (const [slug, el] of Object.entries(pins.current)) el.classList.toggle('is-focus', slug === sel);
  }, [sel]);

  useEffect(() => {
    if (!sel) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [sel, close]);

  const curMain = sel ? markers.find((m) => m.slug === sel) ?? null : null;
  const cur = curMain ?? (sel ? dust.find((m) => m.slug === sel) ?? null : null);
  const shown = markers.filter((m) => matchesStationQuery(m, q));
  const shownNoCoords = noCoords.filter((m) => matchesStationQuery(m, q));
  const shownDust = listOpen ? dust.filter((m) => matchesStationQuery(m, q)) : [];

  return (
    <div className={'map-layout' + (cur ? ' has-sel' : '') + (listOpen ? ' list-open' : '')}>
      {toolsEl
        ? createPortal(
            <>
              <button
                type="button"
                className={'map-tool map-tool-search' + (listOpen ? ' is-on' : '')}
                onClick={() => {
                  if (!listOpen) setSel(null); // เปิดรายการ: ปิดแผงสถานีที่ทับที่เดียวกันอยู่
                  setListOpen((v) => !v);
                }}
                aria-expanded={listOpen}
                aria-controls="map-list"
                aria-label="ค้นหาสถานี"
                title="ค้นหาสถานี"
              >
                <i className="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
                <span className="map-search-hint">ค้นหาสถานีตรวจวัด…</span>
              </button>
              <button
                type="button"
                className={'map-tool map-tool-locate' + (locating ? ' is-busy' : '') + (located ? ' is-on' : '')}
                onClick={locate}
                disabled={locating}
                aria-label="ตำแหน่งของฉัน"
                title="ตำแหน่งของฉัน"
              >
                <i className={'fa-solid ' + (locating ? 'fa-spinner' : 'fa-location-crosshairs')} aria-hidden="true"></i>
              </button>
            </>,
            toolsEl,
          )
        : null}
      {listOpen ? <div className="map-backdrop" onClick={() => setListOpen(false)} aria-hidden="true" /> : null}
      <button
        type="button"
        className={'map-fab-locate' + (locating ? ' is-busy' : '') + (located ? ' is-on' : '')}
        onClick={locate}
        disabled={locating}
        aria-label="ตำแหน่งของฉัน"
        title="ตำแหน่งของฉัน"
      >
        <i className={'fa-solid ' + (locating ? 'fa-spinner' : 'fa-location-crosshairs')} aria-hidden="true"></i>
      </button>
      <section className="cal-card map-list" id="map-list" aria-label="รายการสถานี">
        <div className="map-sheet-handle" aria-hidden="true" />
        <div className="map-list-head">
          <h2 className="map-title">
            <i className="fa-solid fa-location-dot" aria-hidden="true"></i> สถานีตรวจวัด
          </h2>
          <button type="button" className="map-list-x" onClick={() => setListOpen(false)} aria-label="ปิดรายการสถานี" title="ปิด">
            <i className="fa-solid fa-xmark" aria-hidden="true"></i>
          </button>
        </div>
        {/* ช่องค้นหาสถานี: กรองรายการตามชื่อ / แหล่งข้อมูล, Enter = ไปที่สถานีแรกที่ตรง */}
        <label className="map-search">
          <i className="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
          <input
            ref={searchRef}
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              const first = shown[0] ?? shownDust[0];
              if (e.key === 'Enter' && first && mapRef.current) {
                e.preventDefault();
                setListOpen(false);
                select(first.slug);
              }
            }}
            placeholder="ค้นหาสถานี"
            aria-label="ค้นหาสถานี"
            autoComplete="off"
          />
        </label>
        {shown.length + shownNoCoords.length + shownDust.length === 0 ? (
          <p className="map-none" role="status">
            ไม่พบสถานีที่ตรงกับ “{q.trim()}”
          </p>
        ) : null}
        <ul className="map-stations">
          {shown.map((m) => (
            <li key={m.slug}>
              <a
                className={'map-st' + (m.slug === sel ? ' is-current' : '')}
                href={m.hrefs.home}
                title={m.name}
                onClick={(e) => {
                  if (mapRef.current) {
                    e.preventDefault();
                    setListOpen(false);
                    select(m.slug);
                  }
                }}
              >
                <span className="map-st-aqi" style={{ background: safe(m.level?.color, '#e2e8f0'), color: safe(m.level?.onColor, '#475569') }}>
                  {m.aqi === null ? '–' : Math.round(m.aqi)}
                </span>
                <span className="map-st-text">
                  <b>{m.name}</b>
                  <small>{m.level ? m.level.text : 'ยังไม่มีข้อมูลล่าสุด'}</small>
                </span>
                {/* โลโก้แหล่งข้อมูลอยู่ท้ายแถว ชื่อสถานีจึงเริ่มตรงกันทุกแถว */}
                <img className="map-st-logo" src={m.logo.src} alt={m.logo.alt} />
              </a>
            </li>
          ))}
          {shownNoCoords.map((m) => (
            <li key={m.slug}>
              <a className="map-st is-nocoords" href={m.hrefs.home} title={m.name}>
                <span className="map-st-aqi" style={{ background: safe(m.level?.color, '#e2e8f0'), color: safe(m.level?.onColor, '#475569') }}>
                  {m.aqi === null ? '–' : Math.round(m.aqi)}
                </span>
                <span className="map-st-text">
                  <b>{m.name}</b>
                  <small>ยังไม่ระบุพิกัด จึงไม่แสดงบนแผนที่</small>
                </span>
                <img className="map-st-logo" src={m.logo.src} alt={m.logo.alt} />
              </a>
            </li>
          ))}
          {shownDust.slice(0, DUST_ROWS).map((m) => (
            <li key={m.slug}>
              <button type="button" className={'map-st map-st-btn' + (m.slug === sel ? ' is-current' : '')} title={m.name} onClick={() => select(m.slug)}>
                <span className="map-st-aqi" style={{ background: safe(m.level?.color, '#e2e8f0'), color: safe(m.level?.onColor, '#475569') }}>
                  {m.aqi ?? '–'}
                </span>
                <span className="map-st-text">
                  <b>{m.name}</b>
                  <small>DustBoy · {m.level ? m.level.text : 'ยังไม่มีข้อมูลล่าสุด'}</small>
                </span>
                <img className="map-st-logo" src={m.logo.src} alt={m.logo.alt} />
              </button>
            </li>
          ))}
        </ul>
        {shownDust.length ? (
          <p className="map-dust-note">
            {shownDust.length > DUST_ROWS ? `มีสถานี DustBoy อีก ${shownDust.length - DUST_ROWS} แห่ง พิมพ์ชื่อเพื่อค้นหา · ` : ''}
            {DUSTBOY_CREDIT}
          </p>
        ) : null}
      </section>
      <section className="cal-card map-card" suppressHydrationWarning aria-label="แผนที่สถานี">
        <div ref={boxRef} className="map-box" role="application" aria-label="แผนที่สถานีตรวจวัดคุณภาพอากาศ"></div>
        {mapErr ? (
          <p className="map-locate-msg" role="alert">
            {mapErr}
          </p>
        ) : null}
        {cur ? <StationPanel m={cur} hrefs={curMain?.hrefs} onClose={close} /> : null}
        {locMsg ? (
          <p className="map-locate-msg" role="status">
            {locMsg}
          </p>
        ) : null}
      </section>
    </div>
  );
}

// การ์ด AQI ของสถานีที่เลือก (หน้าตาเดียวกับการ์ดดัชนีคุณภาพอากาศหน้ารายละเอียด)
// hrefs = สถานีที่มีหน้าของตัวเอง (DustBoy ไม่มี แสดงที่มาของข้อมูลแทนปุ่ม)
function StationPanel({ m, hrefs, onClose }: { m: DustMarker; hrefs?: MapMarker['hrefs']; onClose: () => void }) {
  const c = m.card;
  const color = safe(c?.color, '#cbd5e1');
  const ink = safe(c?.ink, '#475569');
  return (
    <aside className={'map-panel' + (c ? ' num-outline' : '')} role="dialog" aria-label={'ดัชนีคุณภาพอากาศ ' + m.name} style={{ ['--lv' as string]: color, ['--ink' as string]: ink, ['--num-line' as string]: outlineFor(color) }}>
      <div className="map-sheet-handle" aria-hidden="true" />
      <button type="button" className="map-panel-x" onClick={onClose} aria-label="ปิด" title="ปิด">
        <i className="fa-solid fa-xmark" aria-hidden="true"></i>
      </button>
      <div className="map-panel-head">
        <i className="fa-solid fa-chart-pie" aria-hidden="true"></i> ดัชนีคุณภาพอากาศ
      </div>
      <h3 className="map-panel-name">
        <img className="station-logo" src={m.logo.src} alt={m.logo.alt} />
        {m.name}
      </h3>
      {c && m.aqi !== null ? (
        <>
          <div className="map-hero">
            <div className="map-face" aria-hidden="true" dangerouslySetInnerHTML={{ __html: c.face }} />
            <div className="map-nums">
              <div className="map-num">
                <b>{Math.round(m.aqi)}</b>
                <small>AQI</small>
              </div>
              <span className="map-num-sep" aria-hidden="true"></span>
              <div className="map-num">
                <b>{c.pm25Avg === null ? '--' : c.pm25Avg.toFixed(1)}</b>
                {/* ค่า PM2.5 ต้องมีหน่วยกำกับทุกที่ */}
                <small>
                  PM2.5 <span className="map-num-unit">µg/m³</span>
                </small>
              </div>
            </div>
            <span className="map-pill" style={{ background: color, color: safe(c.onColor, '#1a1a1a') }}>
              {c.text}
            </span>
          </div>
          <p className="map-avg-note">
            <i className="fa-solid fa-circle-info" aria-hidden="true"></i> {c.avgNote}
          </p>
          <ul className="map-advice">
            {c.advice.map((a) => (
              <li key={a.title}>
                <span className="map-advice-t">
                  <i className={a.fa} aria-hidden="true"></i> {a.title}
                </span>
                <b>{a.text || '--'}</b>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="map-empty">ยังไม่มีข้อมูลล่าสุดของสถานีนี้</p>
      )}
      {hrefs ? (
        <div className="map-panel-links">
          <a href={hrefs.detail}>
            <i className="fa-solid fa-chart-pie" aria-hidden="true"></i> รายละเอียด
          </a>
          <a href={hrefs.calendar}>
            <i className="fa-solid fa-calendar-days" aria-hidden="true"></i> ปฏิทิน
          </a>
        </div>
      ) : (
        <p className="map-dust-note">{DUSTBOY_CREDIT}</p>
      )}
    </aside>
  );
}
