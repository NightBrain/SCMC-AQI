// แหล่งข้อมูล OpenAQ (api.openaq.org v3): ข้อมูลล่าสุดของสถานี (/v3/locations/<id>/latest) ไม่บอกชนิดมลพิษ ต้องเทียบกับรายการเซ็นเซอร์ของสถานี (/v3/locations/<id>)
// ใช้เฉพาะค่าที่มีหน่วยตรงกับที่หน้าเว็บใช้ (PM2.5/PM10 เป็น µg/m³, อุณหภูมิ °C, ความชื้น %) ค่าอื่น = '-' (ไม่เดาหน่วย) AQI คำนวณใหม่จาก PM2.5 ตามเกณฑ์กรมควบคุมมลพิษ
import type { AirData, AirPayload } from './air-server';
import { aqiFromPm25 } from './history/daily';
import { cleanText, coords, distanceKm, MAX_AGE_MS, obj, thaiStamp, type FoundStation, type SourceDetail } from './source-util';

/** เซ็นเซอร์ของสถานี: id -> ชื่อพารามิเตอร์ (pm25, pm10, temperature, relativehumidity ...) และหน่วย */
export type SensorMap = Map<number, { param: string; units: string }>;

export const OPENAQ_API = 'https://api.openaq.org';

/** รายการเซ็นเซอร์จากผล /v3/locations/<id> (ไม่มี/ผิดรูป = null) */
export function parseSensors(locJson: unknown): SensorMap | null {
  const r = obj(locJson).results;
  const loc = Array.isArray(r) ? obj(r[0]) : null;
  if (!loc || !Array.isArray(loc.sensors)) return null;
  const m: SensorMap = new Map();
  for (const s of loc.sensors as unknown[]) {
    const o = obj(s);
    const p = obj(o.parameter);
    const id = Number(o.id);
    if (Number.isInteger(id) && typeof p.name === 'string') m.set(id, { param: p.name.toLowerCase(), units: String(p.units ?? '') });
  }
  return m;
}

/** ชื่อสถานี + หน่วยงานผู้ให้ข้อมูล + ลิงก์หน้าสถานีบน OpenAQ จากผล /v3/locations/<id> */
export function parseLocationInfo(locJson: unknown, id: string): SourceDetail {
  const r = obj(locJson).results;
  const loc = Array.isArray(r) ? obj(r[0]) : {};
  const owner = cleanText(obj(loc.owner).name);
  const provider = cleanText(obj(loc.provider).name);
  return { station: cleanText(loc.name), org: provider ?? owner, href: /^[0-9]{1,9}$/.test(id) ? `https://explore.openaq.org/locations/${id}` : undefined };
}

const UG_M3 = /^(µ|μ|u)g\s*\/\s*m(3|³)$/i;

/** พิกัดของสถานีจากผล /v3/locations/<id> */
export function openaqCoords(locJson: unknown): { lat: number; lng: number } | null {
  const r = obj(locJson).results;
  const c = Array.isArray(r) ? obj(obj(r[0]).coordinates) : {};
  return coords(c.latitude, c.longitude);
}

/** ผลของ /latest + รายการเซ็นเซอร์ -> รูปแบบ CMU (null = ไม่มี PM2.5 ที่หน่วยถูกต้อง หรือค่าเก่าเกิน 6 ชม.) */
export function adaptOpenAq(latestJson: unknown, sensors: SensorMap, now: number = Date.now(), source?: SourceDetail): AirPayload | null {
  const results = obj(latestJson).results;
  if (!Array.isArray(results)) return null;
  const fresh = (r: Record<string, unknown>) => {
    const ms = Date.parse(String(obj(r.datetime).utc ?? ''));
    return Number.isFinite(ms) && now - ms <= MAX_AGE_MS && ms - now <= 3600_000 ? ms : null;
  };
  const pick = (param: string, ok: (units: string) => boolean): { value: number; ms: number } | null => {
    let best: { value: number; ms: number } | null = null;
    for (const item of results) {
      const r = obj(item);
      const s = sensors.get(Number(r.sensorsId));
      const ms = fresh(r);
      const value = typeof r.value === 'number' ? r.value : NaN;
      if (!s || s.param !== param || !ok(s.units) || ms === null || !Number.isFinite(value)) continue;
      if (!best || ms > best.ms) best = { value, ms };
    }
    return best;
  };
  const pm25 = pick('pm25', (u) => UG_M3.test(u));
  if (!pm25 || pm25.value < 0) return null;
  const pm10 = pick('pm10', (u) => UG_M3.test(u));
  const temp = pick('temperature', (u) => /^(c|°c|degc)$/i.test(u.trim()));
  const hum = pick('relativehumidity', (u) => u.trim() === '%');
  const timestamp = thaiStamp(pm25.ms);
  if (!timestamp) return null;
  const r1 = (n: number) => Math.round(n * 10) / 10;
  const aqi = aqiFromPm25(r1(pm25.value));
  const row = {
    timestamp,
    aqi: aqi ?? '-',
    pm25: r1(pm25.value),
    pm10: pm10 && pm10.value >= 0 ? r1(pm10.value) : '-',
    o3: '-',
    co: '-',
    no2: '-',
    so2: '-',
    temp: temp ? r1(temp.value) : '-',
    hum: hum && hum.value >= 0 && hum.value <= 100 ? r1(hum.value) : '-',
    wind_speed: '-',
    wind_dir: '-',
    press: '-',
  };
  const data: AirData = { ...row, history: [row], avgNone: true, ...(source ? { source } : {}) };
  return { status: 'success', data };
}

/** URL ค้นสถานีที่วัด PM2.5 ในรัศมีรอบพิกัด (รัศมีสูงสุดที่ OpenAQ รับ = 25 กม.) */
export function openaqSearchUrl(lat: number, lng: number, radiusM = 25000): string {
  const q = new URLSearchParams({ coordinates: `${lat},${lng}`, radius: String(Math.min(25000, Math.round(radiusM))), parameters_id: '2', limit: '200' });
  return `${OPENAQ_API}/v3/locations?${q.toString()}`;
}

/** ผลของ /v3/locations -> รายการสถานี เรียงใกล้ไปไกลจากจุดค้น (ผิดรูป = null) */
export function parseOpenAqSearch(json: unknown, origin: { lat: number; lng: number }, now: number = Date.now()): FoundStation[] | null {
  const r = obj(json).results;
  if (!Array.isArray(r)) return null;
  const out: Array<FoundStation & { d: number }> = [];
  for (const item of r as unknown[]) {
    const o = obj(item);
    const id = Number(o.id);
    if (!Number.isInteger(id) || id < 1) continue;
    const c = coords(obj(o.coordinates).latitude, obj(o.coordinates).longitude);
    const last = Date.parse(String(obj(o.datetimeLast).utc ?? ''));
    const age = Number.isFinite(last) ? Math.round((now - last) / 3600_000) : null;
    const status = age === null ? 'ไม่ทราบเวลาล่าสุด' : age <= 6 ? 'ข้อมูลล่าสุดเมื่อ ' + (age < 1 ? '<1' : age) + ' ชม. ก่อน' : age < 48 ? 'ไม่ส่งข้อมูลมา ' + age + ' ชม.' : 'ไม่ส่งข้อมูลมา ' + Math.round(age / 24) + ' วัน';
    const prov = String(obj(o.provider).name ?? '').slice(0, 40);
    const d = c ? distanceKm(origin, c) : Infinity;
    out.push({
      id: String(id),
      name: String(o.name ?? 'สถานี ' + id).slice(0, 120),
      detail: [prov, c ? d.toFixed(1) + ' กม.' : '', status].filter(Boolean).join(' · '),
      lat: c?.lat ?? null,
      lng: c?.lng ?? null,
      d,
    });
  }
  return out.sort((a, b) => a.d - b.d).map(({ d: _d, ...rest }) => rest);
}

/** ข้อความภาษาไทยจากรหัส HTTP ที่ผิดปกติของ OpenAQ (ok/ไม่ผิดปกติ = null) */
export function openaqErrorText(status: number): string | null {
  if (status >= 200 && status < 300) return null;
  if (status === 401) return 'API key ของ OpenAQ ไม่ถูกต้อง (ขอ key ฟรีที่ explore.openaq.org/register)';
  if (status === 403) return 'OpenAQ ปฏิเสธ key นี้ (ไม่มีสิทธิ์หรือถูกระงับ)';
  if (status === 404) return 'ไม่พบสถานีนี้ใน OpenAQ ตรวจรหัสสถานี';
  if (status === 429) return 'เกินโควตาของ OpenAQ (key ฟรี 60 ครั้ง/นาที) รอสักครู่แล้วลองใหม่';
  if (status === 408 || status === 422) return 'OpenAQ ไม่รับคำขอนี้ (HTTP ' + status + ')';
  return 'OpenAQ ตอบผิดพลาด (HTTP ' + status + ')';
}
