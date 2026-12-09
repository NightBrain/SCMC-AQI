// แหล่งข้อมูล IQAir (AirVisual API v2): แปลงผลของ /v2/city ให้เป็นรูปแบบเดียวกับ API ของ CMU
// ค่าที่ IQAir ไม่ส่ง = '-' (ไม่เดา) และ AQI คำนวณใหม่จาก PM2.5 ตามเกณฑ์กรมควบคุมมลพิษ ไม่ใช้ค่า AQI แบบสหรัฐฯ/จีนของ IQAir
// แผนฟรีไม่ส่งความเข้มข้น PM2.5 (มีแต่ AQI): ย้อนคำนวณเป็นค่าประมาณจาก AQI แบบจีน (aqicn) เมื่อมลพิษหลักคือ PM2.5 และตรวจเทียบกับ aqius ว่าสอดคล้อง
// ไม่ผ่านเงื่อนไขใดเงื่อนไขหนึ่ง = ไม่มีค่า (ไม่เดา) ค่าที่ประมาณมีธง pm25Estimated: true
import type { AirData, AirPayload } from './air-server';
import { aqiFromPm25 } from './history/daily';

const KEY_SETTING = 'iqair_api_key';

type SettingsRepo = { getSetting(key: string): Promise<unknown>; setSetting(key: string, value: unknown): Promise<void> };

/** ที่เก็บ API key: ตั้งในหลังบ้านเก็บในฐานข้อมูล (app_settings) ไม่มี = ใช้ IQAIR_API_KEY จาก environment */
export function createKeyStore(getRepo: () => unknown, env: NodeJS.ProcessEnv = process.env) {
  const repo = (): SettingsRepo | null => {
    const r = getRepo() as Partial<SettingsRepo> | null;
    return r && typeof r.getSetting === 'function' && typeof r.setSetting === 'function' ? (r as SettingsRepo) : null;
  };
  return {
    async get(): Promise<string | null> {
      try {
        const v = await repo()?.getSetting(KEY_SETTING);
        if (typeof v === 'string' && v.trim()) return v.trim();
      } catch {
        // ฐานข้อมูลใช้ไม่ได้ชั่วคราว: ถอยไปใช้ค่าจาก environment
      }
      return env.IQAIR_API_KEY?.trim() || null;
    },
    async set(key: string): Promise<void> {
      const r = repo();
      if (!r) throw new Error('no repo');
      await r.setSetting(KEY_SETTING, key.trim());
    },
    async clear(): Promise<void> {
      await repo()?.setSetting(KEY_SETTING, '');
    },
  };
}

/** API key ที่ยอมรับ: ตัวอักษร/ตัวเลข/ขีด 8–80 ตัว (กันค่าแปลกปลอมที่จะไปปนใน URL) */
export function validIqAirKey(k: string): boolean {
  return /^[0-9A-Za-z_-]{8,80}$/.test(k.trim());
}

/** แสดง key แบบปกปิด: เห็นแค่ 4 ตัวท้าย */
export function maskKey(k: string): string {
  return k.length <= 4 ? '••••' : '••••••••' + k.slice(-4);
}

/** ใส่ key ลงใน URL ของ IQAir (key อยู่ใน query ตามที่ API กำหนด ห้ามบันทึก/แสดง URL ที่ได้) */
export function withKey(url: string, key: string): string {
  const u = new URL(url);
  u.searchParams.set('key', key);
  return u.toString();
}

function num(v: unknown): number | '-' {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : '-';
}

// ISO UTC -> "dd/mm/yyyy HH:MM:SS" เวลาไทย (UTC+7)
function thaiTime(iso: unknown): string | null {
  const t = typeof iso === 'string' ? Date.parse(iso) : NaN;
  if (!Number.isFinite(t)) return null;
  const d = new Date(t + 7 * 3600_000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}`;
}

// ตาราง AQI -> PM2.5 (µg/m³): [AQI ต่ำ, AQI สูง, ความเข้มข้นต่ำ, ความเข้มข้นสูง]
// จีน (HJ 633-2012) ช่วง IAQI ของ PM2.5 (ขอบต่อเนื่องกัน: 35 µg/m³ = 50, 75 = 100, …)
const CN_PM25: ReadonlyArray<readonly [number, number, number, number]> = [
  [0, 50, 0, 35], [50, 100, 35, 75], [100, 150, 75, 115], [150, 200, 115, 150], [200, 300, 150, 250], [300, 400, 250, 350], [400, 500, 350, 500],
];
// สหรัฐฯ (EPA) ทั้งตารางเดิม (2012) และตารางใหม่ (2024) เพราะไม่รู้ว่า IQAir ใช้ชุดไหน
const US_PM25_2012: ReadonlyArray<readonly [number, number, number, number]> = [
  [0, 50, 0, 12], [51, 100, 12.1, 35.4], [101, 150, 35.5, 55.4], [151, 200, 55.5, 150.4], [201, 300, 150.5, 250.4], [301, 500, 250.5, 500.4],
];
const US_PM25_2024: ReadonlyArray<readonly [number, number, number, number]> = [
  [0, 50, 0, 9], [51, 100, 9.1, 35.4], [101, 150, 35.5, 55.4], [151, 200, 55.5, 125.4], [201, 300, 125.5, 225.4], [301, 500, 225.5, 325.4],
];

function invert(table: ReadonlyArray<readonly [number, number, number, number]>, aqi: number): number | null {
  if (!Number.isFinite(aqi) || aqi < 0) return null;
  for (const [i0, i1, c0, c1] of table) if (aqi <= i1) return c0 + ((Math.max(aqi, i0) - i0) / (i1 - i0)) * (c1 - c0);
  return null;
}

/** ประมาณ PM2.5 (µg/m³) จาก AQI ของ IQAir: ใช้ได้เมื่อมลพิษหลักเป็น PM2.5 ทั้งสองมาตรฐาน และค่าที่ย้อนจาก AQI จีนกับสหรัฐฯ ต่างกันไม่เกิน 4 µg/m³ */
export function estimatePm25(pol: Record<string, unknown>): number | null {
  if (pol.mainus !== 'p2' || pol.maincn !== 'p2') return null;
  const cn = invert(CN_PM25, Number(pol.aqicn));
  const us = [invert(US_PM25_2012, Number(pol.aqius)), invert(US_PM25_2024, Number(pol.aqius))];
  if (cn === null || !us.some((u) => u !== null && Math.abs(u - cn) <= 4)) return null;
  return Math.round(cn * 10) / 10;
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (typeof v === 'object' && v !== null ? (v as Obj) : {});

/** ผลของ /v2/city -> รูปแบบ CMU (null = รูปแบบไม่ตรงหรือ status ไม่ใช่ success) */
export function adaptIqAir(json: unknown): AirPayload | null {
  const root = obj(json);
  if (root.status !== 'success') return null;
  const cur = obj(obj(root.data).current);
  const pol = obj(cur.pollution);
  const wx = obj(cur.weather);
  const timestamp = thaiTime(pol.ts) ?? thaiTime(wx.ts);
  if (!timestamp) return null;
  const measured = num(obj(pol.p2).conc);
  const est = measured === '-' ? estimatePm25(pol) : null;
  const pm25: number | '-' = measured !== '-' ? measured : est ?? '-';
  const aqi = typeof pm25 === 'number' ? aqiFromPm25(pm25) : null;
  const row = {
    timestamp,
    aqi: aqi ?? '-',
    pm25,
    pm10: num(obj(pol.p1).conc),
    o3: '-',
    co: '-',
    no2: '-',
    so2: '-',
    temp: typeof wx.tp === 'number' ? wx.tp : '-',
    hum: num(wx.hu),
    wind_speed: num(wx.ws),
    wind_dir: num(wx.wd),
    press: num(wx.pr),
  };
  const data: AirData = { ...row, history: [row], ...(est !== null ? { pm25Estimated: true } : {}) };
  return { status: 'success', data };
}

/** พิกัดจากผล /v2/city: location.coordinates = [lng, lat] (ไม่มี/ผิดรูป = null) */
export function iqairCoords(json: unknown): { lat: number; lng: number } | null {
  const c = obj(obj(obj(json).data).location).coordinates;
  if (!Array.isArray(c) || c.length < 2) return null;
  const [lng, lat] = [Number(c[0]), Number(c[1])];
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}

/** ข้อความภาษาไทยจากรหัสผิดพลาดของ IQAir (data.message ของ status "fail") */
export function iqairErrorText(json: unknown): string | null {
  const root = obj(json);
  if (root.status !== 'fail') return null;
  const m = String(obj(root.data).message ?? '');
  const map: Record<string, string> = {
    incorrect_api_key: 'API key ไม่ถูกต้อง',
    api_key_expired: 'API key หมดอายุ',
    call_limit_reached: 'เกินโควตาการเรียกของ IQAir (แผนฟรี 5 ครั้ง/นาที 500 ครั้ง/วัน) รอสักครู่แล้วลองใหม่',
    too_many_requests: 'เรียกถี่เกินไป รอสักครู่แล้วลองใหม่',
    city_not_found: 'ไม่พบเมืองนี้ใน IQAir ตรวจชื่อเมือง/จังหวัด/ประเทศ (ภาษาอังกฤษตามที่ IQAir ใช้)',
    no_nearest_station: 'ไม่พบสถานีใกล้เคียง',
    feature_not_available: 'แผน API ของ key นี้ไม่รองรับข้อมูลที่ขอ',
    permission_denied: 'key นี้ไม่มีสิทธิ์ใช้งาน',
    // IQAir ตอบ 403 {"message":"Forbidden"} เมื่อ key ไม่ถูกต้อง/ถูกยกเลิก (ยืนยันจากการเรียกจริงด้วย key ปลอม)
    forbidden: 'IQAir ปฏิเสธ key นี้ (key ไม่ถูกต้อง ถูกยกเลิก หรือไม่มีสิทธิ์) ตรวจว่าคัดลอก key ครบและยังใช้งานได้',
  };
  return map[m.toLowerCase()] ?? 'IQAir ตอบผิดพลาด: ' + m.slice(0, 60);
}
