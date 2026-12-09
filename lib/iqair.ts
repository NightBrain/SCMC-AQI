// แหล่งข้อมูล IQAir (AirVisual API v2): แปลงผลของ /v2/city ให้เป็นรูปแบบเดียวกับ API ของ CMU
// ค่าที่ IQAir ไม่ส่ง = '-' (ไม่เดา) และ AQI คำนวณใหม่จาก PM2.5 ตามเกณฑ์กรมควบคุมมลพิษ ไม่ใช้ค่า AQI แบบสหรัฐฯ/จีนของ IQAir
// (ถ้าแผน API ไม่ส่งความเข้มข้น PM2.5 มา จะไม่มี AQI ให้แสดง)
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
  const pm25 = num(obj(pol.p2).conc);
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
  const data: AirData = { ...row, history: [row] };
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
