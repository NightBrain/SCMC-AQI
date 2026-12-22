// สถานี DustBoy ทั้งหมดจาก Open API ของศูนย์ CCDC มช. (https://open-api.cmuccdc.org) สำหรับหน้าแผนที่
// key อยู่ใน .env (DUSTBOY_API_KEY) ใช้เฉพาะฝั่ง server ไม่ส่งไปที่ browser
import { aqiFromPm25 } from './history/daily';

export const DUSTBOY_URL = 'https://open-api.cmuccdc.org/api/dustboy/stations';

export type DustboyStation = {
  id: string;
  name: string;
  lat: number;
  lng: number;
  /** PM2.5 (µg/m³): ค่าเฉลี่ย 24 ชม. ถ้าต้นทางส่งมา ไม่งั้นเป็นค่ารายชั่วโมงล่าสุด */
  pm25: number | null;
  /** true = pm25 เป็นค่าเฉลี่ย 24 ชม. */
  avg: boolean;
  /** AQI ตามเกณฑ์กรมควบคุมมลพิษ คิดจาก pm25 (เกณฑ์เดียวกับสถานีอื่นบนแผนที่) */
  aqi: number | null;
  /** เวลาของข้อมูล "dd/mm/yyyy HH:MM" (ไม่มี = null) */
  stamp: string | null;
};

type Row = Record<string, unknown>;

// ชื่อฟิลด์ที่รับได้ ตัวแรกที่มีค่าใช้ได้ชนะ (เอกสารของ CCDC ไม่ได้ระบุรูปแบบคำตอบไว้)
const KEYS = {
  id: ['id', 'dustboy_id', 'station_id'],
  name: ['dustboy_name', 'dustboy_name_th', 'name', 'name_th', 'station_name', 'dustboy_name_en', 'name_en'],
  lat: ['dustboy_lat', 'lat', 'latitude'],
  lng: ['dustboy_lng', 'dustboy_lon', 'lng', 'lon', 'long', 'longitude'],
  avg: ['daily_pm25', 'pm25_daily', 'pm25_24h'],
  hour: ['pm25', 'pm2_5'],
  time: ['log_datetime', 'datetime', 'timestamp', 'updated_at'],
};

function text(r: Row, keys: string[]): string | null {
  for (const k of keys) {
    const v = r[k];
    if (typeof v === 'string' && v.trim()) return v.trim();
    if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  }
  return null;
}

function number(r: Row, keys: string[]): number | null {
  for (const k of keys) {
    const v = r[k];
    if (v === null || v === undefined || v === '') continue;
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

// ค่าฝุ่นติดลบ = ไม่มีค่า
const dust = (r: Row, keys: string[]): number | null => {
  const n = number(r, keys);
  return n !== null && n >= 0 ? n : null;
};

// "2026-12-22 08:00:00" -> "22/12/2026 08:00"
function stampOf(v: string | null): string | null {
  const m = /^(\d{4})-(\d\d)-(\d\d)[ T](\d\d:\d\d)/.exec(v ?? '');
  return m ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}` : null;
}

function rowsOf(json: unknown): Row[] | null {
  const o = json as { data?: unknown; stations?: unknown } | null;
  const list = [json, o?.data, o?.stations].find(Array.isArray) as unknown[] | undefined;
  return list ? list.filter((r): r is Row => typeof r === 'object' && r !== null) : null;
}

/** คำตอบของ /api/dustboy/stations -> รายการสถานี (ข้ามแถวที่ไม่มีรหัสหรือพิกัด) ได้ null ถ้ารูปแบบไม่ตรง */
export function adaptDustboy(json: unknown): DustboyStation[] | null {
  const rows = rowsOf(json);
  if (!rows) return null;
  const byId = new Map<string, DustboyStation>();
  for (const r of rows) {
    const id = text(r, KEYS.id);
    const lat = number(r, KEYS.lat);
    const lng = number(r, KEYS.lng);
    if (!id || lat === null || lng === null || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) continue;
    const avg = dust(r, KEYS.avg);
    const pm25 = avg ?? dust(r, KEYS.hour);
    byId.set(id, {
      id,
      name: text(r, KEYS.name) ?? 'DustBoy ' + id,
      lat,
      lng,
      pm25,
      avg: avg !== null,
      aqi: pm25 === null ? null : aqiFromPm25(pm25),
      stamp: stampOf(text(r, KEYS.time)),
    });
  }
  // มีแถวแต่อ่านไม่ได้สักแถว = ชื่อฟิลด์ไม่ตรง ไม่ใช่ "ไม่มีสถานี"
  return rows.length && !byId.size ? null : [...byId.values()];
}

export type DustboyResult = { state: 'off' } | { state: 'error' } | { state: 'ok'; stations: DustboyStation[]; stale: boolean };

// บัญชีทั่วไปเรียกได้ 10 ครั้ง/ชั่วโมง: เรียกไม่เกินครั้งละ 10 นาที ทั้งตอนสำเร็จและตอนล้มเหลว
const EVERY_MS = 10 * 60 * 1000;
// ต้นทางล่มนานกว่านี้ไม่แสดงค่าเก่า
const MAX_STALE_MS = 3 * 60 * 60 * 1000;

export function createDustboyService(opts: { key: () => string | undefined; fetchFn?: typeof fetch; now?: () => number; timeoutMs?: number }) {
  const now = opts.now ?? Date.now;
  let cache: { at: number; stations: DustboyStation[] } | null = null;
  let triedAt: number | null = null;
  let inflight: Promise<void> | null = null;

  async function load(key: string): Promise<void> {
    try {
      const res = await (opts.fetchFn ?? fetch)(DUSTBOY_URL, {
        headers: { Authorization: 'Bearer ' + key, Accept: 'application/json' },
        cache: 'no-store',
        redirect: 'error', // ไม่ส่ง key ตามไปโฮสต์อื่น
        signal: AbortSignal.timeout(opts.timeoutMs ?? 15000),
      });
      if (!res.ok) {
        console.warn('[dustboy] ต้นทางตอบ HTTP ' + res.status + (res.status === 401 || res.status === 403 ? ' (ตรวจ DUSTBOY_API_KEY ใน .env)' : ''));
        return;
      }
      const json: unknown = await res.json();
      const stations = adaptDustboy(json);
      if (!stations) {
        // บอกแค่ชื่อฟิลด์ เพื่อเพิ่มใน KEYS ได้
        console.warn('[dustboy] รูปแบบข้อมูลไม่ตรง ฟิลด์ที่ได้: ' + Object.keys(rowsOf(json)?.[0] ?? (json as object) ?? {}).join(', '));
        return;
      }
      cache = { at: now(), stations };
    } catch (e) {
      console.warn('[dustboy] ดึงข้อมูลไม่ได้: ' + (e instanceof Error ? e.name : 'unknown'));
    }
  }

  return {
    async get(): Promise<DustboyResult> {
      const key = opts.key()?.trim();
      if (!key) return { state: 'off' };
      if (!inflight && (triedAt === null || now() - triedAt >= EVERY_MS)) {
        triedAt = now();
        inflight = load(key).finally(() => {
          inflight = null;
        });
      }
      if (inflight) await inflight;
      const age = cache ? now() - cache.at : Infinity;
      if (!cache || age > MAX_STALE_MS) return { state: 'error' };
      return { state: 'ok', stations: cache.stations, stale: age >= EVERY_MS };
    },
  };
}

// ตัวเดียวทั้ง process (Next อาจโหลดโมดูลซ้ำ จึงผูกกับ globalThis เหมือน air-service)
const g = globalThis as unknown as { __dustboy?: ReturnType<typeof createDustboyService> };
export function getDustboyService() {
  return (g.__dustboy ??= createDustboyService({ key: () => process.env.DUSTBOY_API_KEY }));
}
