// แผนที่แบบ Leaflet + พื้นแผนที่ OpenStreetMap (ใช้เมื่อไม่ได้ตั้ง GOOGLE_MAPS_API_KEY)
import type { Marker } from 'leaflet';
import { THAILAND_RINGS } from '@/lib/map/thailand';
import { LOCATE_ZOOM, START_MAX_ZOOM, ZOOM_IN, panelOffset, startPadding, type EngineOptions, type MapEngine } from './types';

export async function createLeafletMap(box: HTMLElement, { pins, onPin }: EngineOptions): Promise<MapEngine> {
  const L = (await import('leaflet')).default;
  // ไม่มีปุ่มซูม +/− : ซูมด้วยล้อเมาส์ / ถ่างนิ้ว / ดับเบิลคลิก / ปุ่ม + − บนคีย์บอร์ด
  const map = L.map(box, { scrollWheelZoom: true, zoomControl: false }).setView([13, 101], 6);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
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

  const size = map.getSize();
  if (pins.length > 1) {
    const pad = startPadding(size.x);
    map.fitBounds(L.latLngBounds(pins.map((p) => [p.lat, p.lng] as [number, number])), {
      paddingTopLeft: [pad.left, pad.top],
      paddingBottomRight: [pad.right, pad.bottom],
      maxZoom: START_MAX_ZOOM,
    });
  } else if (pins.length === 1) map.setView([pins[0].lat, pins[0].lng], START_MAX_ZOOM);

  let me: Marker | null = null;
  return {
    // ยังอยู่มุมกว้าง = บินเข้าไป, ซูมเข้าอยู่แล้ว = เลื่อนกล้องเฉย ๆ (ไม่ซูมออกแล้วซูมเข้า เพราะเวียนหัว)
    focus(lat, lng, animate) {
      const s = map.getSize();
      const zoomedIn = map.getZoom() >= ZOOM_IN - 1;
      const z = zoomedIn ? map.getZoom() : ZOOM_IN;
      const center = map.unproject(map.project([lat, lng], z).add(panelOffset(s.x, s.y)), z);
      if (!animate) map.setView(center, z, { animate: false });
      else if (zoomedIn) map.panTo(center, { animate: true, duration: 0.8, easeLinearity: 0.35 });
      else map.flyTo(center, z, { duration: 0.8 });
    },
    showMe(lat, lng, el, size, anchor) {
      if (!me) {
        const icon = L.divIcon({ className: 'map-me-wrap', html: el, iconSize: size, iconAnchor: anchor });
        me = L.marker([lat, lng], { icon, title: 'ตำแหน่งของคุณ', keyboard: false, zIndexOffset: 1000 }).addTo(map);
      } else me.setLatLng([lat, lng]);
      map.flyTo([lat, lng], Math.max(map.getZoom(), LOCATE_ZOOM), { duration: 1.2 });
    },
    destroy() {
      map.remove();
    },
  };
}
