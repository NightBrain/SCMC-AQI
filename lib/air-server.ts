import { adaptAir4ThaiHourly, air4thaiFetch, air4thaiHourlyUrl, air4thaiStationId, isAir4Thai, normalizeUpstream } from './air-sources';
import { avgAtSeven, mergeHourly, pointAtSeven, windowFor, withHeldAvg, type HeldAvg, type HourlyRow } from './air-window';
import { todayThai } from './history/calendar';
import { adaptOpenAq, OPENAQ_API, parseLocationInfo, parseSensors, type SensorMap } from './openaq';
import type { KeyProvider } from './source-keys';
import type { SourceDetail } from './source-util';
import { isOpenAq, isWaqi, openaqLocationId } from './station-source';
import { adaptWaqi, withToken } from './waqi';

export type AirData = {
  aqi: number | string;
  temp: number | string;
  timestamp: string;
  history?: unknown[];
  /** true = ต้นทางส่งมาแค่ค่าล่าสุดจุดเดียว ไม่มีค่าเฉลี่ย 24 ชม. (หน้าเว็บเขียนว่า "ค่าปัจจุบัน" แทน) */
  avgNone?: boolean;
  /** ต้นทางจริงของข้อมูล (WAQI/OpenAQ): ชื่อสถานี หน่วยงานเจ้าของ ลิงก์ ใช้แสดงที่มาข้อมูล */
  source?: SourceDetail;
  [k: string]: unknown;
};

export type AirPayload = { status: 'success'; data: AirData };

export type AirResult = { payload: AirPayload; stale: boolean };

export type AirServiceOptions = {
  fetchFn?: typeof fetch;
  now?: () => number;
  ttlMs?: number;
  timeoutMs?: number;
  url?: string;
  /**
   * ที่เก็บค่าเฉลี่ย 24 ชม. รอบ 07:00 (ใช้กับต้นทางที่ส่งประวัติให้แค่ 24 ชม. เช่น CMU: ตอนบ่ายย้อนกลับไปถึง 08:00 เมื่อวานไม่ได้แล้ว
   * จึงต้องจำค่าที่คำนวณได้ตอนเช้าไว้ใช้ทั้งวัน) ไม่ส่ง = ไม่คงค่า ใช้ค่าที่ต้นทางส่งมาตรง ๆ
   */
  held?: { load(): Promise<HeldAvg | null>; save(h: HeldAvg): Promise<void> };
  /**
   * ที่เก็บค่า PM2.5 รายชั่วโมงที่ระบบสะสมเอง (48 ชม.ล่าสุด) สำหรับต้นทางที่ส่งมาแค่ค่าล่าสุด (WAQI, OpenAQ) เพื่อเฉลี่ย 24 ชม. รอบ 07:00
   * src = URL ต้นทางที่ได้ค่าเหล่านี้มา (เปลี่ยนสถานีแล้วต้องไม่ใช้ชุดเดิม) ไม่ส่ง = ใช้ค่าแรกของรอบ 07:00 จุดเดียวแทน
   */
  hourly?: { load(): Promise<{ src: string; rows: HourlyRow[] } | null>; save(b: { src: string; rows: HourlyRow[] }): Promise<void> };
  /** key/token ของแหล่งที่ต้องใช้กุญแจ (WAQI, OpenAQ) ไม่มี key = ดึงไม่ได้ */
  apiKey?: (provider: KeyProvider) => Promise<string | null>;
};

export const UPSTREAM_URL = 'https://dashboard.acair.cmu.ac.th/api/data?reslution=';

export function isValidPayload(x: unknown): x is AirPayload {
  if (typeof x !== 'object' || x === null) return false;
  const p = x as { status?: unknown; data?: unknown };
  if (p.status !== 'success') return false;
  if (typeof p.data !== 'object' || p.data === null) return false;
  return (p.data as { aqi?: unknown }).aqi !== undefined;
}

export function createAirService(opts: AirServiceOptions = {}) {
  const now = opts.now ?? Date.now;
  const url = opts.url ?? UPSTREAM_URL;
  const provider: KeyProvider | null = isWaqi(url) ? 'waqi' : isOpenAq(url) ? 'openaq' : null;
  // แหล่งที่ต้องใช้กุญแจมีโควตา: ถ้าล้มเหลวไม่ลองใหม่ถี่กว่าทุก 60 วินาที
  const keyed = provider !== null;
  const ttlMs = opts.ttlMs ?? 5 * 60 * 1000;
  const retryMs = 60 * 1000;
  const timeoutMs = opts.timeoutMs ?? 8000;
  const fetchFn = opts.fetchFn ?? (isAir4Thai(url) ? (air4thaiFetch as unknown as typeof fetch) : fetch);

  let cache: { at: number; payload: AirPayload } | null = null;
  let inflight: Promise<AirPayload | null> | null = null;
  let failedAt = 0;

  // ดึง JSON หนึ่งคำขอ (หมดเวลา/ผิดพลาด/ไม่ใช่ 2xx = null)
  async function fetchJson(target: string, headers?: Record<string, string>): Promise<unknown | null> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetchFn(target, { signal: ctrl.signal, cache: 'no-store', ...(keyed ? { redirect: 'error' as const } : {}), ...(headers ? { headers } : {}) });
      if (!res.ok) return null;
      return JSON.parse(await res.text());
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  let hourlyMem: HourlyRow[] | null = null;
  async function accumulate(d: AirData): Promise<Array<{ timestamp?: unknown; pm25?: unknown }>> {
    const store = opts.hourly!;
    if (!hourlyMem) {
      try {
        const b = await store.load();
        hourlyMem = b && b.src === url ? b.rows : [];
      } catch {
        hourlyMem = []; // อ่านไม่ได้ชั่วคราว: เริ่มจากชุดว่าง
      }
    }
    const next = mergeHourly(hourlyMem, d);
    if (JSON.stringify(next) !== JSON.stringify(hourlyMem)) {
      hourlyMem = next;
      try {
        await store.save({ src: url, rows: next });
      } catch {
        // เขียนไม่ได้ชั่วคราว: ยังสะสมในหน่วยความจำ ครั้งหน้าลองใหม่
      }
    }
    return next;
  }

  // ค่าเฉลี่ย 24 ชม. ณ 07:00 คงไว้ทั้งวัน: คำนวณจากประวัติรายชั่วโมงถ้าครบ (>=18 ชม.) แล้วจำไว้ ถ้าประวัติไม่ครบแล้วใช้ค่าที่จำไว้ของรอบเดียวกัน
  // ค่าอื่น (รายชั่วโมง กราฟ อากาศ) ไม่แตะ ไม่มีค่าที่ใช้ได้เลย = ใช้ค่าจากต้นทางตามเดิม
  let heldMem: HeldAvg | null = null;
  async function holdAvg(p: AirPayload): Promise<AirPayload> {
    const store = opts.held;
    if (!store) return p;
    const d = p.data;
    const w = windowFor(d.timestamp);
    if (!w) return p;
    let rows = [...(Array.isArray(d.history) ? d.history : []), d] as Array<{ timestamp?: unknown; pm25?: unknown }>;
    // ต้นทางที่ส่งมาแค่ค่าล่าสุด: สะสมรายชั่วโมงเองไว้เฉลี่ย (ครบ 18 ชม. ขึ้นไปถึงนับเป็นค่าเฉลี่ย ไม่ครบใช้ค่าแรกของรอบแทน)
    if (d.avgNone === true && opts.hourly) rows = await accumulate(d);
    let h = avgAtSeven(rows, d.timestamp);
    // ต้นทางส่งมาจุดเดียว ไม่มีประวัติให้เฉลี่ย: ใช้ค่าแรกของรอบ 07:00 คงไว้ทั้งวันแทน (ป้ายบอกว่าไม่ใช่ค่าเฉลี่ย)
    if (!h && d.avgNone === true) h = pointAtSeven(d, url);
    // ค่าจุดเดียวที่จำไว้ใช้ได้เฉพาะต้นทางเดิม (แก้ URL/เปลี่ยนสถานีแล้วต้องเริ่มใหม่)
    const usable = (s: HeldAvg | null): HeldAvg | null => (s && s.day === w.day && (s.src === undefined || s.src === url) ? s : null);
    let saved = usable(heldMem);
    if (!saved) {
      try {
        saved = usable(await store.load());
      } catch {
        // ที่เก็บอ่านไม่ได้ชั่วคราว: ใช้ที่คำนวณได้ตอนนี้ (ถ้ามี)
      }
    }
    const fresh = !!h && (!saved || h.n > saved.n);
    if (!fresh && saved) h = saved; // ค่าที่จำไว้ครบกว่าหรือเท่ากัน ใช้ค่านั้น (ค่าไม่ขยับระหว่างวัน)
    if (h) heldMem = h; // จำในหน่วยความจำก่อนเสมอ ต่อให้เขียนฐานข้อมูลไม่สำเร็จค่าก็ยังนิ่งในรอบ process นี้
    if (fresh && h) {
      try {
        await store.save(h);
      } catch {
        // เขียนไม่ได้ชั่วคราว: ครั้งหน้าลองใหม่
      }
    }
    return h ? { status: 'success', data: withHeldAvg(d, h) } : p;
  }

  // OpenAQ: ค่าล่าสุดไม่บอกชนิดมลพิษ ต้องเทียบกับรายการเซ็นเซอร์ของสถานี (เก็บไว้ 24 ชม. เรียกใหม่เมื่อเจอเซ็นเซอร์ที่ไม่รู้จัก)
  let sensors: { at: number; map: SensorMap; info: SourceDetail } | null = null;
  async function fetchOpenAq(): Promise<AirPayload | null> {
    const key = await opts.apiKey?.('openaq');
    const id = openaqLocationId(url);
    if (!key || !id) return null;
    const headers = { 'X-API-Key': key, Accept: 'application/json' };
    const latest = await fetchJson(`${OPENAQ_API}/v3/locations/${id}/latest?limit=100`, headers);
    if (latest === null) return null;
    const ids = ((latest as { results?: Array<{ sensorsId?: unknown }> }).results ?? []).map((r) => Number(r?.sensorsId));
    if (!sensors || now() - sensors.at > 24 * 3600_000 || ids.some((i) => !sensors!.map.has(i))) {
      const loc = await fetchJson(`${OPENAQ_API}/v3/locations/${id}`, headers);
      const map = loc === null ? null : parseSensors(loc);
      if (!map) return null;
      sensors = { at: now(), map, info: parseLocationInfo(loc, id) };
    }
    return adaptOpenAq(latest, sensors.map, now(), sensors.info);
  }

  async function fetchUpstream(): Promise<AirPayload | null> {
    if (provider === 'waqi') {
      const token = await opts.apiKey?.('waqi');
      if (!token) return null;
      const raw = await fetchJson(withToken(url, token));
      const p = raw === null ? null : adaptWaqi(raw, now());
      return p ? await holdAvg(p) : null;
    }
    if (provider === 'openaq') {
      const p = await fetchOpenAq();
      return p ? await holdAvg(p) : null;
    }
    // air4thai: ใช้ข้อมูลรายชั่วโมง (มีอุณหภูมิ/ลม/ความกดอากาศและกราฟ 24 ชม.) ถ้าดึงไม่ได้หรือไม่มีแถวที่ใช้ได้ ถอยไปใช้ข้อมูลรายวันของสถานี
    const stationId = isAir4Thai(url) ? air4thaiStationId(url) : null;
    if (stationId) {
      const hourly = await fetchJson(air4thaiHourlyUrl(stationId, todayThai(now())));
      const p = hourly ? adaptAir4ThaiHourly(hourly) : null;
      if (p && isValidPayload(p)) return p;
    }
    const raw = await fetchJson(url);
    if (raw === null) return null;
    const json = normalizeUpstream(url, raw);
    return isValidPayload(json) ? await holdAvg(json) : null;
  }

  async function get(): Promise<AirResult | null> {
    if (cache && now() - cache.at < ttlMs) {
      return { payload: cache.payload, stale: false };
    }
    if (keyed && failedAt && now() - failedAt < retryMs) return cache ? { payload: cache.payload, stale: true } : null;
    if (!inflight) {
      inflight = fetchUpstream().finally(() => {
        inflight = null;
      });
    }
    const fresh = await inflight;
    if (!fresh && keyed) failedAt = now();
    if (fresh) {
      failedAt = 0;
      cache = { at: now(), payload: fresh };
      return { payload: fresh, stale: false };
    }
    return cache ? { payload: cache.payload, stale: true } : null;
  }

  return { get };
}
