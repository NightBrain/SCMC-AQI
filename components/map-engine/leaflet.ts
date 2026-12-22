// แผนที่แบบ Leaflet + พื้นแผนที่ OpenStreetMap (ใช้เมื่อไม่ได้ตั้ง GOOGLE_MAPS_API_KEY)
import type { Marker } from 'leaflet';
import { THAILAND_RINGS } from '@/lib/map/thailand';
import { DOT_NUM_ZOOM, LOCATE_ZOOM, ZOOM_IN, panelOffset, startPadding, type EngineOptions, type MapEngine } from './types';

export async function createLeafletMap(box: HTMLElement, { pins, onPin }: EngineOptions): Promise<MapEngine> {
  const L = (await import('leaflet')).default;
  // ไม่มีปุ่มซูม +/− : ซูมด้วยล้อเมาส์ / ถ่างนิ้ว / ดับเบิลคลิก / ปุ่ม + − บนคีย์บอร์ด
  const mobile = window.matchMedia('(max-width: 950px), (pointer: coarse)').matches;
  const map = L.map(box, {
    scrollWheelZoom: true,
    zoomControl: false,
    fadeAnimation: !mobile,
    markerZoomAnimation: !mobile,
  });

  // เปิดหน้ามาเห็นทั้งประเทศไทย (ตั้งมุมก่อนเพิ่มชั้นแผนที่ เพื่อโหลดภาพเฉพาะพื้นที่แรกที่เห็น)
  const pad = startPadding(map.getSize().x);
  map.fitBounds(L.latLngBounds(THAILAND_RINGS.flat()), {
    paddingTopLeft: [pad.left, pad.top],
    paddingBottomRight: [pad.right, pad.bottom],
  });

  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    keepBuffer: mobile ? 1 : 2,
    updateWhenZooming: !mobile,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
  }).addTo(map);

  // เน้นเฉพาะประเทศไทย: ชั้นมืดคลุมทั้งโลกโดยเจาะรูเป็นรูปประเทศไทย + เส้นขอบประเทศสีขาว
  const world: [number, number][] = [[-90, -540], [90, -540], [90, 540], [-90, 540]];
  L.polygon([world, ...THAILAND_RINGS], { className: 'map-mask', stroke: false, fillColor: '#0b1220', fillOpacity: 0.55, interactive: false }).addTo(map);
  L.polygon(THAILAND_RINGS, { className: 'map-border', fill: false, color: '#ffffff', weight: 2, opacity: 0.9, interactive: false }).addTo(map);

  for (const p of pins) {
    const icon = L.divIcon({ className: 'map-pin-wrap', html: p.el, iconSize: [40, 40], iconAnchor: [20, 20] });
    L.marker([p.lat, p.lng], { icon, title: p.name, keyboard: true })
      .addTo(map)
      .on('click', () => onPin(p.slug));
  }

  let me: Marker | null = null;
  return {
    addDots(dots, onDot) {
      map.createPane('dots').style.zIndex = '590'; // ใต้หมุดหลัก (markerPane = 600)
      for (const d of dots) {
        const icon = L.divIcon({ className: 'map-dot-wrap', html: d.el, iconSize: [0, 0] });
        L.marker([d.lat, d.lng], { icon, pane: 'dots', title: d.name, keyboard: false }).addTo(map).on('click', () => onDot(d.slug));
      }
      const size = () => box.classList.toggle('dots-num', map.getZoom() >= DOT_NUM_ZOOM);
      map.on('zoomend', size);
      size();
    },
    // ยังอยู่มุมกว้าง = บินเข้าไป, ซูมเข้าอยู่แล้ว = เลื่อนกล้องเฉย ๆ (ไม่ซูมออกแล้วซูมเข้า เพราะเวียนหัว)
    focus(lat, lng, animate) {
      const s = map.getSize();
      const zoomedIn = map.getZoom() >= ZOOM_IN - 1;
      const z = zoomedIn ? map.getZoom() : ZOOM_IN;
      const center = map.unproject(map.project([lat, lng], z).add(panelOffset(s.x, s.y)), z);
      if (mobile || !animate) map.setView(center, z, { animate: false });
      else if (zoomedIn) map.panTo(center, { animate: true, duration: 0.8, easeLinearity: 0.35 });
      else map.flyTo(center, z, { duration: 0.8 });
    },
    showMe(lat, lng, el, size, anchor) {
      if (!me) {
        const icon = L.divIcon({ className: 'map-me-wrap', html: el, iconSize: size, iconAnchor: anchor });
        me = L.marker([lat, lng], { icon, title: 'ตำแหน่งของคุณ', keyboard: false, zIndexOffset: 1000 }).addTo(map);
      } else me.setLatLng([lat, lng]);
      const zoom = Math.max(map.getZoom(), LOCATE_ZOOM);
      if (mobile) map.setView([lat, lng], zoom, { animate: false });
      else map.flyTo([lat, lng], zoom, { duration: 1.2 });
    },
    destroy() {
      map.remove();
    },
  };
}
