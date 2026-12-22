'use client';

import { useEffect, useRef } from 'react';
import { attachStationCombo, type ComboItem, type ComboLogo } from '@/lib/station-combo';

type Props = {
  name: string;
  logo: ComboLogo;
  current: string;
  stations: ComboItem[];
  dustboyLogo: ComboLogo;
  /** ?month=…&metric=… ที่เลือกอยู่ */
  query: string;
};

// ช่องเลือกสถานีของหน้าปฏิทิน: มีทั้งสถานีในหลังบ้านและสถานี DustBoy ทั้งหมด (lib/station-combo.ts)
// ก่อน React เริ่มทำงาน (หรือเบราว์เซอร์เก่าที่รันไม่ได้) เป็น <select> ธรรมดาของสถานีในหลังบ้าน
export default function StationCombo({ name, logo, current, stations, dustboyLogo, query }: Props) {
  const box = useRef<HTMLSpanElement>(null);
  const select = useRef<HTMLSelectElement>(null);
  useEffect(
    () =>
      attachStationCombo({
        box: box.current!,
        select: select.current!,
        items: stations,
        current,
        dustboy: { href: (id) => '/dustboy/' + id + '/calendar' + query, logo: dustboyLogo },
      }),
    [stations, current, dustboyLogo, query],
  );
  return (
    <span ref={box} className="station-picker" title={name}>
      <img className="station-logo" src={logo.src} alt={logo.alt} />
      <span className="station-name">{name}</span>
      <i className="fa-solid fa-chevron-down station-caret" aria-hidden="true"></i>
      <select ref={select} id="cal-station" className="station-select" aria-label="เลือกสถานี" defaultValue={current}>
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
