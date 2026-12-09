import type { AirData } from './air-server';
import type { PublicConfig } from './config/types';

// slug ของสถานีที่หน้านี้แสดง: หน้า /s/<slug> ใส่ data-station ไว้ที่ราก markup ('' = สถานีหลัก)
export function stationSlug(): string {
  var el = document.querySelector('[data-station]');
  return el ? el.getAttribute('data-station') || '' : '';
}

// ดึงข้อมูลจาก /api/air ของเราเอง (ไม่ผ่านตัวกลางภายนอก)
// ใช้ XMLHttpRequest ตั้งใจ: รองรับเบราว์เซอร์ในแอป (LINE / Android WebView) เก่า
// done(data, config) เรียกครั้งเดียว: ได้ข้อมูล -> data (+ config จากหลังบ้าน ถ้ามี), ล้มเหลวทุกกรณี -> null
export function fetchAir(done: (data: AirData | null, config: PublicConfig | null) => void): void {
  var slug = stationSlug();
  var xhr = new XMLHttpRequest();
  xhr.open('GET', '/api/air' + (slug ? '?station=' + encodeURIComponent(slug) : ''), true);
  xhr.timeout = 10000;
  xhr.onreadystatechange = function () {
    if (xhr.readyState !== 4) return;
    var data: AirData | null = null;
    var config: PublicConfig | null = null;
    try {
      if (xhr.status !== 200) throw new Error('HTTP ' + xhr.status);
      var r = JSON.parse(xhr.responseText);
      if (r.status !== 'success') throw new Error('API status ' + r.status);
      data = r.data as AirData;
      config = isConfig(r.config) ? r.config : null;
    } catch (e) {
      console.error('/api/air', e);
    }
    done(data, config);
  };
  xhr.send();
}

// ตรวจคร่าว ๆ ว่า config ใช้ได้ (ฝั่ง server ตรวจละเอียดแล้ว) ใช้ไม่ได้ = ใช้ค่าที่ bundle ไว้
export function isConfig(c: unknown): c is PublicConfig {
  var x = c as PublicConfig;
  var isArr = function (a: unknown) { return Object.prototype.toString.call(a) === '[object Array]'; };
  return !!x && !!x.station && isArr(x.levels) && x.levels.length >= 2
    && isArr(x.advice) && x.advice.length === x.levels.length;
}
