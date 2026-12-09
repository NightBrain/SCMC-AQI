// โหมดพรีวิวของหลังบ้าน: หน้า /…?preview=1 ที่ถูกฝังใน iframe ของ /admin รับ config ที่กำลังแก้ (ยังไม่บันทึก)
// และค่า AQI ทดลอง ผ่าน postMessage จากหน้าแม่เท่านั้น (origin เดียวกัน) แล้ววาดหน้าใหม่ทันที
import type { PublicConfig } from '../config/types';
import { isConfig } from '../air-client';

/** modal: เลขระดับ = เปิดกล่องเกณฑ์ AQI ที่ระดับนั้น, null = ปิด */
export type PreviewMessage = { type: 'scmc-preview'; config?: PublicConfig | null; aqi?: number | null; modal?: number | null };

export function isPreview(): boolean {
  return window.parent !== window && /[?&]preview=1(&|$)/.test(location.search);
}

// แสดงกล่องเกณฑ์ AQI ที่ระดับที่เลือก โดยไม่ย้ายโฟกัส (ผู้ดูแลกำลังพิมพ์อยู่ในหน้าแม่)
function showModal(level: number | null) {
  var modal = document.getElementById('aqi-modal');
  if (!modal) return;
  if (level === null) {
    modal.hidden = true;
    document.documentElement.classList.remove('modal-open');
    return;
  }
  modal.hidden = false;
  document.documentElement.classList.add('modal-open');
  // คลิกแท็บ = เลือกระดับ (โค้ดเดิมของกล่อง ไม่ย้ายโฟกัส)
  var tab = modal.querySelector('.aqi-tab[data-level="' + level + '"]') as HTMLElement | null;
  if (tab) tab.click();
}

export function listenPreview(
  on: (el: EventTarget, type: string, fn: EventListener) => void,
  apply: (config: PublicConfig | null, aqi: number | null) => void,
): void {
  if (!isPreview()) return;
  // พรีวิวแสดงเท่าขนาดจอจำลองพอดี: ไม่ให้มีแถบเลื่อนในกรอบ
  document.documentElement.style.overflow = 'hidden';
  var origin = location.protocol + '//' + location.host;
  on(window, 'message', function (e) {
    var ev = e as MessageEvent;
    if (ev.origin !== origin || ev.source !== window.parent) return;
    var m = ev.data as PreviewMessage;
    if (!m || m.type !== 'scmc-preview') return;
    var aqi = typeof m.aqi === 'number' && isFinite(m.aqi) ? m.aqi : null;
    apply(isConfig(m.config) ? m.config : null, aqi);
    showModal(typeof m.modal === 'number' ? m.modal : null);
  });
  // บอกหน้าแม่ว่าพร้อมรับ config แล้ว (iframe โหลดเสร็จหลังหน้าแม่ส่งครั้งแรกได้)
  window.parent.postMessage({ type: 'scmc-preview-ready' }, origin);
}
