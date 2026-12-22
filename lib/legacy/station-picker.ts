// dropdown เลือกสถานีที่หัวหน้า /detail + เลือกสถานีใกล้ผู้ดูที่สุดตาม GPS
// markup ของ select มาจาก lib/station-page.ts (withPicker); เขียนแบบ ES5 เหมือนสคริปต์หน้าอื่น (เบราว์เซอร์ในแอปรุ่นเก่า)
//
// ค่าที่จำไว้ใน localStorage (aqi-station-pref):
//   'auto'  = เลือกตามตำแหน่ง (ค่าเริ่มต้นเมื่อยังไม่เคยเลือก)
//   <slug>  = ผู้ใช้เลือกสถานีเองจาก dropdown
// กติกา:
//   - หน้า /detail (ไม่มี slug = ทางเข้าหลัก) เท่านั้นที่ย้ายสถานีให้อัตโนมัติ ลิงก์ /s/<slug>/detail ที่ส่งต่อกันเปิดสถานีนั้นตรง ๆ ไม่ถูก GPS ทับ
//   - ไกลกว่า NEAR_LIMIT_KM: คงสถานีหลักไว้ แล้วบอกระยะทางของสถานีที่ใกล้ที่สุด
//   - พิกัดของผู้ใช้ใช้คำนวณบนเครื่องเท่านั้น ไม่ส่งไปเซิร์ฟเวอร์
import { stationSlug } from '../air-client';
import { formatKm, nearestStation, NEAR_LIMIT_KM } from '../nearest';
import { attachStationCombo, type ComboItem } from '../station-combo';

var PREF_KEY = 'aqi-station-pref';
var NEAR_KEY = 'aqi-station-near'; // sessionStorage: GPS เพิ่งพามาหน้านี้ (กี่ กม.) ไว้แสดงข้อความหลังเปลี่ยนหน้า

type Opt = { slug: string; url: string; name: string; lat: number | null; lng: number | null; logo: { src: string; alt: string } | null };

function store(kind: 'local' | 'session', op: 'get' | 'set' | 'del', key: string, val?: string): string | null {
  try {
    var s = kind === 'local' ? window.localStorage : window.sessionStorage;
    if (op === 'get') return s.getItem(key);
    if (op === 'set') s.setItem(key, val as string);
    else s.removeItem(key);
  } catch (e) {
    /* ใช้ไม่ได้ (โหมดส่วนตัว ฯลฯ): ทำงานต่อโดยไม่จำค่า */
  }
  return null;
}

export function setupStationPicker(on: (el: EventTarget, type: string, fn: EventListener) => void, preview: boolean): void {
  var sel = document.getElementById('station-select') as HTMLSelectElement | null;
  if (!sel) return;
  var select = sel;
  var note = document.getElementById('station-note');
  var current = select.getAttribute('data-current') || '';
  var isEntry = !stationSlug();

  var stations: Opt[] = [];
  for (var i = 0; i < select.options.length; i++) {
    var o = select.options[i];
    if (o.getAttribute('data-auto') || o.getAttribute('data-dustboy')) continue;
    var la = o.getAttribute('data-lat');
    var ln = o.getAttribute('data-lng');
    stations.push({
      slug: o.value,
      url: o.getAttribute('data-url') || '/detail',
      name: o.text,
      lat: la === null ? null : Number(la),
      lng: ln === null ? null : Number(ln),
      logo: o.getAttribute('data-logo') ? { src: o.getAttribute('data-logo') as string, alt: o.getAttribute('data-logo-alt') || '' } : null,
    });
  }
  function find(slug: string | null): Opt | null {
    for (var k = 0; k < stations.length; k++) if (stations[k].slug === slug) return stations[k];
    return null;
  }
  // ข้อความสั้น (ระยะทาง) ต่อท้ายชื่อสถานีในบรรทัดเดียวกัน; block = ข้อความยาวที่ขึ้นบรรทัดใหม่
  function say(t: string, block?: boolean) {
    if (!note) return;
    note.innerText = t;
    note.className = 'station-note' + (block ? ' is-block' : '');
  }
  function nearText(km: string): string {
    return 'ใกล้คุณ ' + km + ' กม.';
  }
  function go(url: string, replace: boolean) {
    if (preview) return; // พรีวิวในหลังบ้าน: ไม่พาออกจากหน้าที่กำลังดู
    if (replace) location.replace(url);
    else location.href = url;
  }

  // GPS -> สถานีใกล้สุด; manual = ผู้ใช้เพิ่งเลือก "ใกล้ฉัน" (มีข้อความบอกเมื่อทำไม่ได้)
  function runAuto(manual: boolean) {
    if (preview) return;
    var anyCoords = false;
    for (var k = 0; k < stations.length; k++) if (stations[k].lat !== null) anyCoords = true;
    if (!anyCoords) {
      if (manual) say('ยังไม่มีพิกัดสถานี จึงเลือกตามตำแหน่งไม่ได้', true);
      return;
    }
    if (!navigator.geolocation) {
      if (manual) say('อุปกรณ์นี้ระบุตำแหน่งไม่ได้', true);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      function (pos) {
        var n = nearestStation(pos.coords.latitude, pos.coords.longitude, stations);
        if (!n) return;
        if (n.km > NEAR_LIMIT_KM) {
          say('สถานีใกล้คุณที่สุด (' + n.station.name + ') อยู่ห่าง ' + formatKm(n.km) + ' กม. จึงแสดงสถานีหลัก', true);
          return;
        }
        if (n.station.slug !== current) {
          store('session', 'set', NEAR_KEY, n.station.slug + '|' + formatKm(n.km));
          go(n.station.url, true);
        } else {
          say(nearText(formatKm(n.km)));
        }
      },
      function () {
        if (manual) say('ระบุตำแหน่งไม่ได้ (ตรวจว่าอนุญาตการเข้าถึงตำแหน่งแล้ว)', true);
      },
      { timeout: 8000, maximumAge: 600000, enableHighAccuracy: false },
    );
  }

  var pref = store('local', 'get', PREF_KEY);

  // เพิ่งมาถึงหน้านี้เพราะ GPS: บอกระยะทาง และให้ dropdown ติ๊ก "ใกล้ฉัน"
  var near = (store('session', 'get', NEAR_KEY) || '').split('|');
  if (near[0] && near[0] === current) {
    store('session', 'del', NEAR_KEY);
    select.value = 'auto';
    say(nearText(near[1]));
  } else if (isEntry && (pref === null || pref === 'auto')) {
    select.value = 'auto';
  } else {
    select.value = current;
  }

  function choose(v: string) {
    say('');
    if (v === 'auto') {
      store('local', 'set', PREF_KEY, 'auto');
      if (isEntry) runAuto(true);
      else go('/detail', false); // ทางเข้าหลักจะหาสถานีใกล้สุดให้
      return;
    }
    store('local', 'set', PREF_KEY, v);
    var s = find(v);
    if (s && s.slug !== current) go(s.url, false);
  }
  on(select, 'change', function () {
    choose(select.value);
  });

  // ช่องค้นหาสถานีแทนตัวเลือกของเครื่อง (มีสถานี DustBoy ทั้งหมดเมื่อตั้ง DUSTBOY_API_KEY)
  // เลือกสถานี DustBoy = ไปหน้าของสถานีนั้น ไม่จำเป็นสถานีประจำ (/detail ยังเปิดสถานีที่เคยเลือกไว้)
  var AUTO = '#auto';
  var items: ComboItem[] = [{ name: 'ใกล้ฉันที่สุด (ตามตำแหน่ง GPS)', href: AUTO, logo: null, icon: 'fa-solid fa-location-crosshairs' }];
  stations.forEach(function (s) {
    items.push({ name: s.name, href: s.url, logo: s.logo });
  });
  var cur = select.options[select.selectedIndex];
  var dustLogo = select.getAttribute('data-search'); // โลโก้ DustBoy (มี = ค้นสถานี DustBoy ได้)
  attachStationCombo({
    box: select.parentNode as HTMLElement,
    select: select,
    items: items,
    current: (find(current) || { url: (cur && cur.getAttribute('data-url')) || '' }).url,
    dustboy: dustLogo ? { href: function (id) { return '/dustboy/' + id + '/detail'; }, logo: { src: dustLogo, alt: 'DustBoy' } } : null,
    pick: function (item) {
      if (item.href === AUTO) return choose('auto');
      for (var k = 0; k < stations.length; k++) if (stations[k].url === item.href) return choose(stations[k].slug);
      go(item.href, false);
    },
  });

  // ทางเข้าหลัก (/detail): ใช้สถานีที่เคยเลือกเอง หรือหาสถานีใกล้สุดตาม GPS
  if (isEntry && !(near[0] && near[0] === current)) {
    if (pref && pref !== 'auto') {
      var chosen = find(pref);
      if (!chosen) store('local', 'del', PREF_KEY); // สถานีที่เคยเลือกถูกลบ/ปิดไปแล้ว
      else if (chosen.slug !== current) go(chosen.url, true);
    } else {
      runAuto(false);
    }
  }
}
