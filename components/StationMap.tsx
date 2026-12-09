'use client';

import 'leaflet/dist/leaflet.css';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Map as LeafletMap, Marker } from 'leaflet';
import type { MapMarker } from '@/lib/map/markers';

const HEX = /^#[0-9a-f]{3,8}$/i;
const safe = (c: string | undefined, fallback: string) => (c && HEX.test(c) ? c : fallback);
const ZOOM_IN = 13;
const WIDE = 700; // กล่องแผนที่กว้างเท่านี้ขึ้นไป: แผงอยู่ซ้ายของแผนที่ ไม่งั้นอยู่ล่าง

// แผนที่สถานี (Leaflet + พื้นแผนที่ OpenStreetMap) + รายการสถานี
// กดหมุด/รายการ: เลื่อน/ซูมกล้องไปที่สถานีและแสดงการ์ด AQI, กด X (หรือ Esc): ปิดการ์ด (ไม่ซูมออก)
export default function StationMap({ markers, noCoords, focus }: { markers: MapMarker[]; noCoords: MapMarker[]; focus?: string }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const pins = useRef<Record<string, { marker: Marker; el: HTMLElement }>>({});
  const selectRef = useRef<(slug: string, animate?: boolean) => void>(() => {});
  const [sel, setSel] = useState<string | null>(null);

  // เลือกสถานี: ถ้ายังอยู่มุมกว้างจะซูมเข้าไปที่สถานี แต่ถ้าซูมเข้าอยู่แล้วจะเลื่อนมุมกล้องไปหาสถานีใหม่เฉย ๆ
  // (ไม่ซูมออกแล้วซูมเข้า เพราะเวียนหัว) โดยเลื่อนศูนย์กลางให้หมุดอยู่กลางพื้นที่ที่ไม่ถูกแผงบัง
  const select = useCallback(
    (slug: string, animate = true) => {
      const m = markers.find((x) => x.slug === slug);
      const map = mapRef.current;
      if (!m || !map) return;
      const size = map.getSize();
      const zoomedIn = map.getZoom() >= ZOOM_IN - 1;
      const z = zoomedIn ? map.getZoom() : ZOOM_IN;
      const p = map.project([m.lat, m.lng], z);
      const shifted = size.x >= WIDE ? p.subtract([Math.min(size.x * 0.4, 360) / 2 + 8, 0]) : p.add([0, size.y * 0.28]);
      const center = map.unproject(shifted, z);
      if (!animate) map.setView(center, z, { animate: false });
      else if (zoomedIn) map.panTo(center, { animate: true, duration: 0.8, easeLinearity: 0.35 });
      else map.flyTo(center, z, { duration: 0.8 });
      setSel(slug);
    },
    [markers],
  );
  selectRef.current = select;

  // ปิดการ์ด: แค่ปิดแผง ไม่ซูมออก (มุมกล้องคงเดิม)
  const close = useCallback(() => {
    setSel(null);
  }, []);

  useEffect(() => {
    let cancelled = false;
    let map: LeafletMap | null = null;
    (async () => {
      const L = (await import('leaflet')).default;
      if (cancelled || !boxRef.current) return;
      map = L.map(boxRef.current, { scrollWheelZoom: true, zoomControl: false }).setView([13, 101], 6);
      L.control.zoom({ position: 'topright', zoomInTitle: 'ซูมเข้า', zoomOutTitle: 'ซูมออก' }).addTo(map);
      mapRef.current = map;
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
      }).addTo(map);

      for (const m of markers) {
        const pin = document.createElement('span');
        pin.className = 'map-pin' + (m.aqi === null ? ' is-empty' : '');
        pin.style.background = safe(m.level?.color, '#cbd5e1');
        pin.style.color = safe(m.level?.onColor, '#0f172a');
        pin.textContent = m.aqi === null ? '–' : String(Math.round(m.aqi));
        const icon = L.divIcon({ className: 'map-pin-wrap', html: pin, iconSize: [40, 40], iconAnchor: [20, 20] });
        const marker = L.marker([m.lat, m.lng], { icon, title: m.name, keyboard: true }).addTo(map);
        marker.on('click', () => selectRef.current(m.slug));
        pins.current[m.slug] = { marker, el: pin };
      }

      // กันขอบที่ถูกหัวหน้า/รายการ/คำอธิบายสีลอยบังอยู่ ไม่ให้หมุดไปซ่อนใต้ปุ่มพวกนั้น
      const wide = map.getSize().x >= WIDE;
      if (markers.length > 1)
        map.fitBounds(L.latLngBounds(markers.map((m) => [m.lat, m.lng] as [number, number])), {
          paddingTopLeft: wide ? [350, 96] : [40, 140],
          paddingBottomRight: wide ? [60, 72] : [40, 120],
          maxZoom: 11,
        });
      else if (markers.length === 1) map.setView([markers[0].lat, markers[0].lng], 11);
      if (focus && markers.some((m) => m.slug === focus)) selectRef.current(focus, false);
    })();
    return () => {
      cancelled = true;
      if (map) map.remove();
      mapRef.current = null;
      pins.current = {};
    };
  }, [markers, focus]);

  // หมุดของสถานีที่เลือกเด่นขึ้น
  useEffect(() => {
    for (const [slug, p] of Object.entries(pins.current)) p.el.classList.toggle('is-focus', slug === sel);
  }, [sel]);

  useEffect(() => {
    if (!sel) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [sel, close]);

  const cur = sel ? markers.find((m) => m.slug === sel) ?? null : null;

  return (
    <div className={'map-layout' + (cur ? ' has-sel' : '')}>
      <section className="cal-card map-list" aria-label="รายการสถานี">
        <h2 className="map-title">
          <i className="fa-solid fa-location-dot" aria-hidden="true"></i> สถานีตรวจวัด
        </h2>
        <ul className="map-stations">
          {markers.map((m) => (
            <li key={m.slug}>
              <a
                className={'map-st' + (m.slug === sel ? ' is-current' : '')}
                href={m.hrefs.home}
                onClick={(e) => {
                  if (mapRef.current) {
                    e.preventDefault();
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
              </a>
            </li>
          ))}
          {noCoords.map((m) => (
            <li key={m.slug}>
              <a className="map-st is-nocoords" href={m.hrefs.home}>
                <span className="map-st-aqi" style={{ background: safe(m.level?.color, '#e2e8f0'), color: safe(m.level?.onColor, '#475569') }}>
                  {m.aqi === null ? '–' : Math.round(m.aqi)}
                </span>
                <span className="map-st-text">
                  <b>{m.name}</b>
                  <small>ยังไม่ระบุพิกัด จึงไม่แสดงบนแผนที่</small>
                </span>
              </a>
            </li>
          ))}
        </ul>
      </section>
      <section className="cal-card map-card" aria-label="แผนที่สถานี">
        <div ref={boxRef} className="map-box" role="application" aria-label="แผนที่สถานีตรวจวัดคุณภาพอากาศ"></div>
        {cur ? <StationPanel m={cur} onClose={close} /> : null}
      </section>
    </div>
  );
}

// การ์ด AQI ของสถานีที่เลือก (หน้าตาเดียวกับการ์ดดัชนีคุณภาพอากาศหน้ารายละเอียด)
function StationPanel({ m, onClose }: { m: MapMarker; onClose: () => void }) {
  const c = m.card;
  const color = safe(c?.color, '#cbd5e1');
  const ink = safe(c?.ink, '#475569');
  return (
    <aside className="map-panel" role="dialog" aria-label={'ดัชนีคุณภาพอากาศ ' + m.name} style={{ ['--lv' as string]: color, ['--ink' as string]: ink }}>
      <button type="button" className="map-panel-x" onClick={onClose} aria-label="ปิด" title="ปิด">
        <i className="fa-solid fa-xmark" aria-hidden="true"></i>
      </button>
      <div className="map-panel-head">
        <i className="fa-solid fa-chart-pie" aria-hidden="true"></i> ดัชนีคุณภาพอากาศ
      </div>
      <h3 className="map-panel-name">{m.name}</h3>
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
                <small>PM2.5</small>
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
      <div className="map-panel-links">
        <a href={m.hrefs.detail}>
          <i className="fa-solid fa-chart-pie" aria-hidden="true"></i> รายละเอียด
        </a>
        <a href={m.hrefs.calendar}>
          <i className="fa-solid fa-calendar-days" aria-hidden="true"></i> ปฏิทิน
        </a>
      </div>
    </aside>
  );
}
