// ตัวช่วยร่วมของตัวแปลงข้อมูลจากแหล่งภายนอก (WAQI, OpenAQ): อ่านค่าแบบไม่เชื่อชนิดข้อมูล, เวลาไทย, ตารางย้อน AQI -> ความเข้มข้น
export type Obj = Record<string, unknown>;

export const obj = (v: unknown): Obj => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Obj) : {});

/** ตัวเลขที่ใช้ได้ (>= 0) หรือ '-' เมื่อไม่มี/ผิดรูป */
export function num(v: unknown): number | '-' {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : '-';
}

/** เวลา (ms) -> "dd/mm/yyyy HH:MM:SS" เวลาไทย (UTC+7) ตามรูปแบบที่ API ของ CMU ใช้ */
export function thaiStamp(ms: number): string | null {
  if (!Number.isFinite(ms)) return null;
  const d = new Date(ms + 7 * 3600_000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}`;
}

/** ข้อมูลเก่ากว่านี้ถือว่าไม่ใช่ค่าปัจจุบัน (สถานีบางแห่งหยุดส่งข้อมูลแต่ยังมีค่าสุดท้ายค้างอยู่) */
export const MAX_AGE_MS = 6 * 3600_000;

/** พิกัดที่ใช้ได้ (ละติจูด/ลองจิจูดอยู่ในช่วง) หรือ null */
export function coords(lat: unknown, lng: unknown): { lat: number; lng: number } | null {
  const [la, ln] = [Number(lat), Number(lng)];
  return lat !== null && lng !== null && lat !== '' && lng !== '' && Number.isFinite(la) && Number.isFinite(ln) && Math.abs(la) <= 90 && Math.abs(ln) <= 180 ? { lat: la, lng: ln } : null;
}

/** รายการสถานีที่ค้นเจอ (แสดงในหลังบ้านให้เลือก) */
export type FoundStation = { id: string; name: string; detail: string; lat: number | null; lng: number | null };

/** ระยะทางบนผิวโลก (กม.) แบบ haversine */
export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const r = (x: number) => (x * Math.PI) / 180;
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** รายละเอียดของต้นทางจริงที่ใช้แสดง "ที่มาข้อมูล": ชื่อสถานี, หน่วยงานเจ้าของข้อมูล, ลิงก์หน้าสถานี (ผ่านการตรวจแล้ว) */
export type SourceDetail = { station?: string; org?: string; href?: string };

/** ข้อความสั้นที่ปลอดภัยสำหรับแสดง (ตัดช่องว่าง/ควบคุมอักขระ, ยาวไม่เกิน 120) ว่าง = undefined */
export function cleanText(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined;
  // eslint-disable-next-line no-control-regex
  const t = v.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
  return t || undefined;
}

/** ลิงก์ https ของโฮสต์ที่อนุญาตเท่านั้น (ไม่ใช่ = undefined) */
export function safeHref(v: unknown, hosts: string[]): string | undefined {
  if (typeof v !== 'string') return undefined;
  try {
    const u = new URL(v);
    return u.protocol === 'https:' && !u.username && !u.password && hosts.includes(u.hostname.toLowerCase()) ? u.toString() : undefined;
  } catch {
    return undefined;
  }
}
