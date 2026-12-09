// ค่าเฉลี่ย PM2.5 24 ชม. "ณ เวลา 07:00 น." ที่คงอยู่ทั้งวัน (เปลี่ยนใหม่ตอน 07:00 ของวันถัดไป)
// = เฉลี่ยรายชั่วโมงตั้งแต่ 08:00 ของเมื่อวาน ถึง 07:00 ของวันนี้ (ตามเวลาไทย) แล้วคิด AQI จากค่านั้น
// ก่อน 07:00 ของวันนี้ ใช้ค่าของรอบ 07:00 เมื่อวานต่อไป (ตรรกะบริสุทธิ์ ไม่แตะเครือข่ายหรือฐานข้อมูล)
import { aqiFromPm25 } from './history/daily';

export const WINDOW_HOUR = 7;
/** ต้องมีข้อมูลอย่างน้อยกี่ชั่วโมงจาก 24 ถึงจะนับว่าเฉลี่ยได้ (75% เหมือนเกณฑ์ทั่วไป) */
export const MIN_HOURS = 18;

export type HeldAvg = {
  /** วันที่ของรอบ 07:00 ที่ค่าเฉลี่ยนับถึง (YYYY-MM-DD เวลาไทย) */
  day: string;
  avg: number;
  /** จำนวนชั่วโมงที่ใช้คำนวณ (สูงสุด 24) */
  n: number;
  /**
   * เฉพาะค่าที่ไม่ใช่ค่าเฉลี่ย: ต้นทางส่งมาแค่ค่าล่าสุดจุดเดียว จึงเก็บค่าแรกของรอบ (n = 1) ไว้ทั้งวัน
   * at = เวลาของค่านั้น (HH:MM), src = URL ต้นทางที่ได้ค่านั้นมา (เปลี่ยนสถานี/ต้นทางแล้วต้องไม่ใช้ค่าเดิม)
   */
  at?: string;
  src?: string;
};

const TS_RE = /^(\d\d)\/(\d\d)\/(\d{4}) (\d\d):(\d\d)/;
const DAY_MIN = 24 * 60;

/** "dd/mm/yyyy HH:MM(:SS)" -> นาทีนับจาก epoch โดยถือเป็น UTC (ใช้เทียบเวลากันเท่านั้น) ไม่มีเวลา = null */
function minutes(ts: unknown): number | null {
  const m = TS_RE.exec(typeof ts === 'string' ? ts.trim() : '');
  if (!m) return null;
  const t = Date.UTC(+m[3], +m[2] - 1, +m[1], +m[4], +m[5]) / 60000;
  return Number.isFinite(t) ? t : null;
}

/** รอบ 07:00 ล่าสุดที่ไม่เกินเวลาของข้อมูลล่าสุด: { end = นาทีของ 07:00 นั้น, day = วันที่ของมัน } (ข้อมูลไม่มีเวลา = null) */
export function windowFor(latestTs: unknown): { end: number; day: string } | null {
  const t = minutes(latestTs);
  if (t === null) return null;
  let end = t - (((t % DAY_MIN) + DAY_MIN) % DAY_MIN) + WINDOW_HOUR * 60;
  if (end > t) end -= DAY_MIN;
  return { end, day: new Date(end * 60000).toISOString().slice(0, 10) };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** เฉลี่ย PM2.5 ของชั่วโมงที่อยู่ในช่วง (07:00 เมื่อวาน, 07:00 วันนี้] ข้อมูลไม่พอ (น้อยกว่า MIN_HOURS ชั่วโมง) = null */
export function avgAtSeven(rows: Array<{ timestamp?: unknown; pm25?: unknown }>, latestTs: unknown, minHours = MIN_HOURS): HeldAvg | null {
  const w = windowFor(latestTs);
  if (!w) return null;
  const byHour = new Map<number, number>(); // เวลาซ้ำนับครั้งเดียว
  for (const r of rows) {
    const t = minutes(r.timestamp);
    const v = typeof r.pm25 === 'number' ? r.pm25 : typeof r.pm25 === 'string' ? parseFloat(r.pm25) : NaN;
    if (t === null || !Number.isFinite(v) || v < 0) continue;
    if (t > w.end - DAY_MIN && t <= w.end) byHour.set(t, v);
  }
  if (byHour.size < minHours) return null;
  const vs = [...byHour.values()];
  return { day: w.day, avg: round2(vs.reduce((a, b) => a + b, 0) / vs.length), n: byHour.size };
}

/** ค่า PM2.5 รายชั่วโมงที่ระบบสะสมเองสำหรับต้นทางที่ส่งมาแค่ค่าล่าสุด */
export type HourlyRow = { timestamp: string; pm25: number };
/** เก็บย้อนหลังแค่ไหน (นาที): ต้องการแค่ 24 ชม. ของรอบ 07:00 + เผื่อรอบเมื่อวานไว้ 48 ชม. แล้วทิ้ง */
export const KEEP_MIN = 48 * 60;

/** ใส่ค่าล่าสุดเข้าชุดที่สะสมไว้: เวลาเดียวกันนับครั้งเดียว เรียงตามเวลา ทิ้งที่เก่ากว่า KEEP_MIN จากค่าที่ใหม่สุด ข้อมูลไม่ใช้ได้ = ชุดเดิม */
export function mergeHourly(prev: HourlyRow[], cur: { timestamp?: unknown; pm25?: unknown }): HourlyRow[] {
  const byMin = new Map<number, HourlyRow>();
  const put = (ts: unknown, pm: unknown) => {
    const t = minutes(ts);
    const v = typeof pm === 'number' ? pm : typeof pm === 'string' ? parseFloat(pm) : NaN;
    if (t === null || !Number.isFinite(v) || v < 0 || typeof ts !== 'string') return;
    byMin.set(t, { timestamp: ts.trim(), pm25: round2(v) });
  };
  for (const r of prev) put(r.timestamp, r.pm25);
  put(cur.timestamp, cur.pm25);
  if (!byMin.size) return [];
  const newest = Math.max(...byMin.keys());
  return [...byMin.entries()]
    .filter(([t]) => t >= newest - KEEP_MIN)
    .sort((a, b) => a[0] - b[0])
    .map(([, r]) => r);
}

/**
 * ต้นทางที่ไม่มีประวัติ (WAQI, OpenAQ): ใช้ค่าแรกของรอบ 07:00 เป็นค่าที่คงไว้ทั้งวัน (ไม่ใช่ค่าเฉลี่ย 24 ชม.)
 * pm25 ต้องเป็นเลขไม่ติดลบ และข้อมูลต้องมีเวลา ไม่งั้น null
 */
export function pointAtSeven(row: { timestamp?: unknown; pm25?: unknown }, src: string): HeldAvg | null {
  const w = windowFor(row.timestamp);
  const t = TS_RE.exec(typeof row.timestamp === 'string' ? row.timestamp.trim() : '');
  const v = typeof row.pm25 === 'number' ? row.pm25 : typeof row.pm25 === 'string' ? parseFloat(row.pm25) : NaN;
  if (!w || !t || !Number.isFinite(v) || v < 0) return null;
  return { day: w.day, avg: round2(v), n: 1, at: t[4] + ':' + t[5], src };
}

/** ใส่ค่าที่คงไว้ลงในข้อมูล: PM2.5 เฉลี่ย, AQI ที่คิดจากค่านั้น และเวลา "07:00" (ไม่แก้ object เดิม) */
export function withHeldAvg<T extends Record<string, unknown>>(data: T, h: HeldAvg): T {
  const aqi = aqiFromPm25(h.avg);
  return { ...data, pm25Avg24h: h.avg, aqi: aqi ?? data.aqi, pm25AvgAt: h.at ?? '07:00', avgNone: h.at !== undefined };
}
