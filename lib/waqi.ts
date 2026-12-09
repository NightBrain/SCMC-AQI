// แหล่งข้อมูล WAQI (World Air Quality Index, api.waqi.info): แปลงผลของ /feed/@<uid>/ ให้เป็นรูปแบบเดียวกับ API ของ CMU
// WAQI ไม่ส่งความเข้มข้น (µg/m³) มาให้ แต่ส่งเป็นค่า AQI แบบสหรัฐฯ ของแต่ละมลพิษ จึงย้อนคำนวณ PM2.5/PM10 จาก AQI นั้น (ธง pm25Estimated: true)
// ก๊าซ (O3, NO2, SO2, CO) WAQI ก็ส่งเป็น AQI ไม่ใช่หน่วยเดียวกับที่หน้าเว็บใช้ จึงไม่ใส่ ('-') และ AQI ที่แสดงคำนวณใหม่จาก PM2.5 ตามเกณฑ์กรมควบคุมมลพิษ
import type { AirData, AirPayload } from './air-server';
import { aqiFromPm25 } from './history/daily';
import { cleanText, coords, MAX_AGE_MS, num, obj, safeHref, thaiStamp, type FoundStation, type SourceDetail } from './source-util';

/** ใส่ token ลงใน URL ของ WAQI (token อยู่ใน query ตามที่ API กำหนด ห้ามบันทึก/แสดง URL ที่ได้) */
export function withToken(url: string, token: string): string {
  const u = new URL(url);
  u.searchParams.set('token', token);
  return u.toString();
}

// AQI -> ความเข้มข้น (µg/m³) ตามตาราง US EPA: [AQI ต่ำ, AQI สูง, ความเข้มข้นต่ำ, ความเข้มข้นสูง]
// PM2.5 ใช้ตารางที่ WAQI ประกาศไว้ในหน้า "AQI scale" ของเขา (ตาม EPA 2012/2016) ถ้า WAQI เปลี่ยนไปใช้ตารางปี 2024 ค่าที่ย้อนได้จะคลาดไม่เกินราว 3 µg/m³ (ช่วง AQI ≤ 100)
const US_PM25: ReadonlyArray<readonly [number, number, number, number]> = [
  [0, 50, 0, 12], [51, 100, 12.1, 35.4], [101, 150, 35.5, 55.4], [151, 200, 55.5, 150.4], [201, 300, 150.5, 250.4], [301, 500, 250.5, 500.4],
];
const US_PM10: ReadonlyArray<readonly [number, number, number, number]> = [
  [0, 50, 0, 54], [51, 100, 55, 154], [101, 150, 155, 254], [151, 200, 255, 354], [201, 300, 355, 424], [301, 500, 425, 604],
];

export function invertAqi(table: ReadonlyArray<readonly [number, number, number, number]>, aqi: number): number | null {
  if (!Number.isFinite(aqi) || aqi < 0 || aqi > 500) return null;
  for (const [i0, i1, c0, c1] of table) if (aqi <= i1) return c0 + ((Math.max(aqi, i0) - i0) / (i1 - i0)) * (c1 - c0);
  return null;
}

export const pm25FromAqi = (aqi: number) => invertAqi(US_PM25, aqi);
export const pm10FromAqi = (aqi: number) => invertAqi(US_PM10, aqi);

const r1 = (n: number) => Math.round(n * 10) / 10;

function iaqi(d: Record<string, unknown>, key: string): number | null {
  const v = obj(obj(d.iaqi)[key]).v;
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
}

/** ผลของ /feed/@uid/ -> รูปแบบ CMU (null = รูปแบบไม่ตรง, status ไม่ใช่ ok, ไม่มี PM2.5 หรือข้อมูลเก่าเกิน 6 ชม.) */
export function adaptWaqi(json: unknown, now: number = Date.now()): AirPayload | null {
  const root = obj(json);
  if (root.status !== 'ok') return null;
  const d = obj(root.data);
  const t = obj(d.time);
  // เวลาวัดอ่านจาก iso (มีเขตเวลา) หรือ s + tz เท่านั้น: ฟิลด์ v ของ WAQI เป็นเวลาท้องถิ่นที่นับเสมือนเป็น UTC (คลาดตามเขตเวลาของสถานี) ห้ามใช้
  const tz = /^[+-]\d{2}:\d{2}$/.test(String(t.tz ?? '')) ? String(t.tz) : '';
  const ms = Date.parse(String(t.iso ?? '')) || (tz && typeof t.s === 'string' ? Date.parse(t.s.replace(' ', 'T') + tz) : NaN);
  const timestamp = thaiStamp(ms);
  if (!timestamp || now - ms > MAX_AGE_MS || ms - now > 3600_000) return null;
  const aqi25 = iaqi(d, 'pm25');
  const pm25 = aqi25 === null ? null : pm25FromAqi(aqi25);
  if (pm25 === null) return null;
  const aqi10 = iaqi(d, 'pm10');
  const pm10 = aqi10 === null ? null : pm10FromAqi(aqi10);
  const aqi = aqiFromPm25(r1(pm25));
  const temp = iaqi(d, 't');
  const row = {
    timestamp,
    aqi: aqi ?? '-',
    pm25: r1(pm25),
    pm10: pm10 === null ? '-' : r1(pm10),
    o3: '-',
    co: '-',
    no2: '-',
    so2: '-',
    temp: temp === null ? '-' : temp,
    hum: num(iaqi(d, 'h')),
    wind_speed: num(iaqi(d, 'w')),
    wind_dir: '-',
    press: num(iaqi(d, 'p')),
  };
  // หน่วยงานเจ้าของข้อมูลจริง = ผู้ให้ข้อมูลรายแรกที่ไม่ใช่ WAQI เอง (ต้องอ้างอิงตามเงื่อนไขของ WAQI)
  const attrs = Array.isArray(d.attributions) ? (d.attributions as unknown[]).map(obj) : [];
  const org = attrs.find((a) => !/waqi\.info|world air quality index/i.test(String(a.url ?? '') + ' ' + String(a.name ?? '')));
  const source: SourceDetail = { station: cleanText(obj(d.city).name), org: cleanText(org?.name), href: safeHref(obj(d.city).url, ['aqicn.org', 'www.aqicn.org']) };
  const data: AirData = { ...row, history: [row], pm25Estimated: true, avgNone: true, source };
  return { status: 'success', data };
}

/** พิกัดของสถานีจากผล /feed: data.city.geo = [lat, lng] (ไม่มี/ผิดรูป = null) */
export function waqiCoords(json: unknown): { lat: number; lng: number } | null {
  const g = obj(obj(json).data);
  const geo = obj(g.city).geo;
  return Array.isArray(geo) && geo.length >= 2 ? coords(geo[0], geo[1]) : null;
}

/** ผลของ /search/?keyword= -> รายการสถานี (ไม่ใช่รูปแบบที่ถูกต้อง = null) */
export function parseWaqiSearch(json: unknown): FoundStation[] | null {
  const root = obj(json);
  if (root.status !== 'ok' || !Array.isArray(root.data)) return null;
  const out: FoundStation[] = [];
  for (const r of root.data as unknown[]) {
    const o = obj(r);
    const st = obj(o.station);
    // uid เป็นตัวเลข (สถานีทั่วไป) หรือข้อความ A + ตัวเลข (เซ็นเซอร์ในเครือข่ายของ WAQI)
    const id = typeof o.uid === 'number' && Number.isInteger(o.uid) && o.uid > 0 ? String(o.uid) : typeof o.uid === 'string' && /^A?[0-9]{1,9}$/.test(o.uid) ? o.uid : null;
    if (id === null || typeof st.name !== 'string') continue;
    const geo = Array.isArray(st.geo) ? coords(st.geo[0], st.geo[1]) : null;
    const aqi = String(o.aqi ?? '-');
    const when = String(obj(o.time).stime ?? '');
    out.push({ id, name: st.name.slice(0, 120), detail: 'AQI ' + (aqi.slice(0, 5) || '-') + (when ? ' · ' + when.slice(0, 16) : ''), lat: geo?.lat ?? null, lng: geo?.lng ?? null });
  }
  return out;
}

/** ข้อความภาษาไทยจากข้อผิดพลาดของ WAQI (status "error": data เป็นข้อความหรือ {message}) */
export function waqiErrorText(json: unknown): string | null {
  const root = obj(json);
  if (root.status !== 'error') return null;
  const m = String(typeof root.data === 'string' ? root.data : obj(root.data).message ?? '').toLowerCase();
  if (m.includes('invalid key') || m.includes('invalid token')) return 'token ของ WAQI ไม่ถูกต้อง ตรวจว่าคัดลอกครบ (ขอ token ฟรีที่ aqicn.org/data-platform/token)';
  if (m.includes('over quota') || m.includes('quota')) return 'เกินโควตาของ WAQI รอสักครู่แล้วลองใหม่';
  if (m.includes('unknown station')) return 'ไม่พบสถานีนี้ใน WAQI ตรวจรหัสสถานี';
  if (m.includes('invalid query')) return 'คำขอไม่ถูกต้อง';
  return 'WAQI ตอบผิดพลาด: ' + m.slice(0, 60);
}
