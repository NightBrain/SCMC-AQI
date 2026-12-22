// สถานี DustBoy ทั้งหมดจาก Open API ของศูนย์ CCDC มช. (https://open-api.cmuccdc.org) สำหรับหน้าแผนที่และช่องเลือกสถานีของปฏิทิน
// key อยู่ใน .env (DUSTBOY_API_KEY) ใช้เฉพาะฝั่ง server ไม่ส่งไปที่ browser
import type { DustboyRepo } from './dustboy-history';
import { getRepo } from './config/store';
import { callLogger, type CallRepo, type StartCall } from './dustboy-quota';
import { aqiFromPm25, windowDay } from './history/daily';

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

/** คำตอบที่ไม่สำเร็จของ CCDC สำหรับ log (ปิด key ไว้ เผื่อต้นทางพิมพ์กลับมาในข้อความ) limit = โควตาต่อชั่วโมงเต็ม */
export async function failureOf(res: Response, key: string): Promise<{ text: string; limit: boolean }> {
  const msg = /"error"\s*:\s*"([^"]{1,200})/.exec(await res.text().catch(() => ''))?.[1].split(key).join('***') ?? '';
  const limit = res.status === 429 || /time limit/i.test(msg);
  const hint = limit ? ' (โควตาต่อชั่วโมงเต็ม)' : res.status === 401 || res.status === 403 ? ' (ตรวจ DUSTBOY_API_KEY ใน .env)' : '';
  return { text: 'HTTP ' + res.status + (msg ? ' ' + msg : '') + hint, limit };
}

/** ค่ารายชั่วโมงหนึ่งค่าของสถานี: day = วันในปฏิทินที่ค่านี้ถูกเฉลี่ยเข้า (รอบ 07:00), hour = "YYYY-MM-DD HH:00" เวลาไทย */
export type DustboyHour = { station: string; day: string; hour: string; pm25: number | null; pm10: number | null; temp: number | null; hum: number | null };

/** station ของแถวที่นับว่าระบบเก็บครบกี่ชั่วโมงในแต่ละวัน (แยก "เราพลาดเอง" ออกจาก "สถานีไม่ส่งค่า") */
export const ALL_STATIONS = '*';

const HOUR = 3600_000;
const thai = (t: number) => new Date(t + 7 * HOUR).toISOString();

// "22/12/2026 08:05" (เวลาไทย) -> ต้นชั่วโมงนั้นเป็น ms
function hourMs(stamp: string | null): number | null {
  const m = /^(\d\d)\/(\d\d)\/(\d{4}) (\d\d):/.exec(stamp ?? '');
  return m ? Date.UTC(+m[3], +m[2] - 1, +m[1], +m[4]) - 7 * HOUR : null;
}

/** เวลาจบชั่วโมง (ms) -> ป้ายชั่วโมงและวันในปฏิทิน (เวลาไทย) */
export function hourLabel(t: number): Pick<DustboyHour, 'hour' | 'day'> {
  const s = thai(t);
  const hour = s.slice(0, 10) + ' ' + s.slice(11, 13) + ':00';
  return { hour, day: windowDay(`${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)} ${s.slice(11, 13)}:00`)! };
}

/** PM10 และสภาพอากาศของแถว: เครื่องที่ไม่มีเซนเซอร์สภาพอากาศส่ง null หรือความชื้น 0 (เป็นไปไม่ได้จริง) */
export function extrasOf(r: Record<string, unknown>): Pick<DustboyHour, 'pm10' | 'temp' | 'hum'> {
  const hum = number(r, ['humid']);
  const sensor = hum !== null && hum > 0;
  return { pm10: dust(r, ['pm10']), temp: sensor ? number(r, ['temp']) : null, hum: sensor ? hum : null };
}

/** ชั่วโมงล่าสุดที่มีในรายการ (ไม่นับสถานีที่นาฬิกาเดินล่วงหน้า) */
function newestHour(stations: DustboyStation[], now: number): number | null {
  let max: number | null = null;
  for (const s of stations) {
    const t = hourMs(s.stamp);
    if (t !== null && t <= now && (max === null || t > max)) max = t;
  }
  return max;
}

// สถานีที่ส่งค่าช้ากว่านี้ถือว่าออฟไลน์ ไม่เอาค่าค้างไปนับ
const MAX_LATE_MS = 6 * HOUR;

/** ค่ารายชั่วโมงของทุกสถานีในคำตอบ /stations (พร้อมแถว ALL_STATIONS) สำหรับสะสมเป็นค่ารายวัน */
export function hoursOf(json: unknown, now: number): DustboyHour[] {
  const out = new Map<string, DustboyHour>();
  let newest = 0;
  for (const r of rowsOf(json) ?? []) {
    const station = text(r, KEYS.id);
    const pm25 = dust(r, KEYS.hour);
    const t = hourMs(stampOf(text(r, KEYS.time)));
    if (!station || t === null || t > now || now - t > MAX_LATE_MS) continue;
    newest = Math.max(newest, t);
    if (pm25 !== null) out.set(station, { station, ...hourLabel(t), pm25, ...extrasOf(r) });
  }
  return newest ? [...out.values(), { station: ALL_STATIONS, ...hourLabel(newest), pm25: null, pm10: null, temp: null, hum: null }] : [];
}

export type DustboyResult = { state: 'off' } | { state: 'error' } | { state: 'ok'; stations: DustboyStation[]; stale: boolean };

// ค่าของ DustBoy เป็นค่าเฉลี่ยรายชั่วโมง: ดึงชั่วโมงละครั้งที่นาทีที่ 10
// (วัดจริง 22/12/2026: ตรงต้นชั่วโมง CCDC ยังให้ค่าของชั่วโมงก่อน นาทีที่ 10 ได้ค่าใหม่ครบทุกสถานี)
// ดึงไม่ได้หรือค่าใหม่ยังไม่มา ลองอีกครั้งนาทีที่ 20 = ไม่เกิน 2 ครั้ง/ชั่วโมง (STATIONS_PER_HOUR) ที่เหลือให้ข้อมูลย้อนหลัง
const FETCH_AT_MS = 10 * 60_000;
const RETRY_AT_MS = 20 * 60_000;
/** รอบดึงถัดจากเวลา t: นาทีที่ 10 หรือ 20 */
function slotAfter(t: number): number {
  const hour = Math.floor(t / HOUR) * HOUR;
  const past = t - hour;
  return past < FETCH_AT_MS ? hour + FETCH_AT_MS : past < RETRY_AT_MS ? hour + RETRY_AT_MS : hour + HOUR + FETCH_AT_MS;
}
// ต้นทางล่มนานกว่านี้ไม่แสดงค่าเก่า
const MAX_STALE_MS = 3 * HOUR;

type Saved = { at: number; stations: DustboyStation[] };

export function createDustboyService(opts: {
  key: () => string | undefined;
  fetchFn?: typeof fetch;
  now?: () => number;
  timeoutMs?: number;
  /** ที่เก็บรายการล่าสุด เปิดเว็บใหม่จึงไม่ต้องเสียโควตาดึงซ้ำ */
  store?: { load(): Promise<Saved | null>; save(v: Saved): Promise<void> };
  /** เก็บค่ารายชั่วโมงของทุกสถานีไว้ทำปฏิทิน */
  saveHours?: (rows: DustboyHour[]) => Promise<void>;
  /** บันทึกการใช้โควตา */
  startCall?: StartCall;
}) {
  const now = opts.now ?? Date.now;
  let cache: Saved | null = null;
  let restored: Promise<void> | null = null;
  let triedAt = -Infinity;
  let inflight: Promise<void> | null = null;

  async function load(key: string): Promise<void> {
    const end = await opts.startCall?.('stations', null);
    try {
      const res = await (opts.fetchFn ?? fetch)(DUSTBOY_URL, {
        headers: { Authorization: 'Bearer ' + key, Accept: 'application/json' },
        cache: 'no-store',
        redirect: 'error', // ไม่ส่ง key ตามไปโฮสต์อื่น
        signal: AbortSignal.timeout(opts.timeoutMs ?? 30_000),
      });
      if (!res.ok) {
        const f = await failureOf(res, key);
        console.warn('[dustboy] ต้นทางตอบ ' + f.text);
        await end?.(f.limit ? 'limit' : 'error', f.text);
        return;
      }
      const json: unknown = await res.json();
      const stations = adaptDustboy(json);
      if (!stations) {
        // บอกแค่ชื่อฟิลด์ เพื่อเพิ่มใน KEYS ได้
        console.warn('[dustboy] รูปแบบข้อมูลไม่ตรง ฟิลด์ที่ได้: ' + Object.keys(rowsOf(json)?.[0] ?? (json as object) ?? {}).join(', '));
        await end?.('error', 'รูปแบบข้อมูลไม่ตรง');
        return;
      }
      await end?.('ok', stations.length + ' สถานี');
      cache = { at: now(), stations };
      // เก็บลงฐานข้อมูลไม่ได้ = แผนที่ยังใช้จากหน่วยความจำได้
      const warn = (e: unknown) => console.warn('[dustboy] เก็บลงฐานข้อมูลไม่ได้: ' + (e instanceof Error ? e.message : 'unknown'));
      await opts.store?.save(cache).catch(warn);
      await opts.saveHours?.(hoursOf(json, now())).catch(warn);
    } catch (e) {
      const why = e instanceof Error ? e.name : 'unknown';
      console.warn('[dustboy] ดึงข้อมูลไม่ได้: ' + why);
      await end?.('error', why);
    }
  }

  const restore = () =>
    (restored ??= (async () => {
      const saved = await opts.store?.load().catch(() => null);
      if (saved && Array.isArray(saved.stations) && saved.at <= now()) {
        cache = saved;
        triedAt = saved.at;
      }
    })());

  const haveHour = () => (cache ? (newestHour(cache.stations, cache.at) ?? Math.floor(cache.at / HOUR) * HOUR) : null);
  /** ดึงครั้งต่อไปเมื่อไร: นาทีที่ 10 ของชั่วโมงถัดจากค่าที่มี หรือรอบถัดจากครั้งก่อน */
  const dueAt = () => Math.max((haveHour() ?? -Infinity) + HOUR + FETCH_AT_MS, triedAt === -Infinity ? -Infinity : slotAfter(triedAt));

  /** ดึงจากต้นทางถ้าถึงเวลา */
  async function refresh(): Promise<void> {
    const key = opts.key()?.trim();
    if (!key) return;
    await restore();
    if (!inflight) {
      if (now() < dueAt()) return;
      triedAt = now();
      inflight = load(key).finally(() => {
        inflight = null;
      });
    }
    await inflight;
  }

  const usable = () => cache !== null && now() - cache.at <= MAX_STALE_MS;

  return {
    refresh,
    /** สถานะของการดึงเบื้องหลัง (หน้าโควตาในหลังบ้าน) hour = ชั่วโมงของค่าล่าสุด, at = ดึงมาเมื่อไร */
    async status(): Promise<{ on: boolean; at: number | null; hour: number | null; nextAt: number }> {
      await restore();
      return { on: !!opts.key()?.trim(), at: cache?.at ?? null, hour: haveHour(), nextAt: Math.max(now(), dueAt()) };
    },
    /** รายการล่าสุดจากแคช คนเข้าเว็บไม่ต้องรอต้นทาง (ยกเว้นยังไม่มีแคชเลย) */
    async get(): Promise<DustboyResult> {
      if (!opts.key()?.trim()) return { state: 'off' };
      await restore();
      if (!usable()) await refresh();
      if (!cache || !usable()) return { state: 'error' };
      return { state: 'ok', stations: cache.stations, stale: now() - cache.at > HOUR + RETRY_AT_MS };
    },
    /** สถานีตามรหัส จากรายการที่มีอยู่ไม่ว่าเก่าแค่ไหน (ชื่อแทบไม่เปลี่ยน) */
    async find(id: string): Promise<DustboyStation | null> {
      if (!opts.key()?.trim()) return null;
      await restore();
      if (!cache) await refresh();
      return cache?.stations.find((s) => s.id === id) ?? null;
    },
  };
}

// ตัวเดียวทั้ง process (Next อาจโหลดโมดูลซ้ำ จึงผูกกับ globalThis เหมือน air-service)
const g = globalThis as unknown as { __dustboy?: ReturnType<typeof createDustboyService> };
const repo = () => {
  const r = getRepo() as unknown as Partial<DustboyRepo & CallRepo> | null;
  return r && typeof r.getDustboyCache === 'function' ? (r as DustboyRepo & CallRepo) : null;
};
export function getDustboyService() {
  return (g.__dustboy ??= createDustboyService({
    key: () => process.env.DUSTBOY_API_KEY,
    store: {
      load: async () => ((await repo()?.getDustboyCache('stations')) as Saved | null) ?? null,
      save: async (v) => repo()?.setDustboyCache('stations', v),
    },
    saveHours: async (rows) => repo()?.saveDustboyHours(rows),
    startCall: callLogger(repo),
  }));
}

/** ดึงค่าใหม่เบื้องหลังชั่วโมงละครั้ง (เริ่มจาก instrumentation.ts เรียกซ้ำได้ ทำงานแค่ชุดเดียว) */
export function startDustboyRefresher(): void {
  const g = globalThis as unknown as { __dustboyRefresher?: boolean };
  if (g.__dustboyRefresher) return;
  g.__dustboyRefresher = true;
  // ตั้งเวลาให้ตื่นตรงรอบดึงพอดี (ไม่เกิน 1 นาทีต่อครั้ง เผื่อนาฬิกาเครื่องถูกปรับ)
  const loop = async () => {
    let wait = 60_000;
    try {
      const svc = getDustboyService();
      await svc.refresh();
      const s = await svc.status();
      if (s.on) wait = Math.min(wait, Math.max(20, s.nextAt - Date.now()));
    } catch (e) {
      console.warn('[dustboy] ตัวตั้งเวลา: ' + (e instanceof Error ? e.message : 'unknown'));
    }
    setTimeout(loop, wait).unref();
  };
  setTimeout(loop, 3_000).unref();
}
