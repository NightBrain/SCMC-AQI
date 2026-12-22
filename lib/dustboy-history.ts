// ค่ารายวันย้อนหลังของสถานี DustBoy สำหรับหน้าปฏิทิน
// ต้นทาง (CCDC) ส่งค่ารายชั่วโมง 5 ปีเป็นไฟล์ใหญ่และตอบช้า แถมจำกัดจำนวนครั้งต่อชั่วโมง
// จึงดึงเฉพาะสถานีที่มีคนเลือก ครั้งเดียว รวมเป็นค่ารายวันแล้วเก็บลงฐานข้อมูล
// วันต่อ ๆ ไปใช้ค่ารายชั่วโมงของทุกสถานีที่ lib/dustboy.ts สะสมไว้ ถ้าเว็บพลาดไปบางชั่วโมงจึงดึง 30 วันล่าสุดมาเติม
import { getRepo } from './config/store';
import { extrasOf, failureOf, getDustboyService, hourLabel, type DustboyHour, type DustboyStation } from './dustboy';
import { callLogger, HISTORY_PER_HOUR, type CallRepo, type StartCall } from './dustboy-quota';
import { dailyFromReadings, type DayStat } from './history/daily';
import { todayThai } from './history/calendar';

const API = 'https://open-api.cmuccdc.org/api/dustboy/';
const HOUR = 3600_000;

export type DustboyMeta = { at: number; name: string };

/** ส่วนของฐานข้อมูลที่ใช้เก็บข้อมูล DustBoy (ตาราง dustboy_daily / dustboy_cache) */
export interface DustboyRepo {
  saveDustboyDays(station: string, days: Array<Pick<DayStat, 'day' | 'pm25' | 'n'>>): Promise<void>;
  /** สะสมค่ารายชั่วโมงเข้าค่าเฉลี่ยของวัน (ชั่วโมงเดิมส่งซ้ำไม่นับซ้ำ) */
  saveDustboyHours(rows: DustboyHour[]): Promise<void>;
  /** เก็บค่ารายชั่วโมงล่าสุดของสถานี (กราฟ 24 ชม.) ไม่ทับชั่วโมงที่มีอยู่ */
  saveDustboyRecent(rows: DustboyHour[]): Promise<void>;
  /** ค่ารายชั่วโมงของสถานีตั้งแต่ชั่วโมงนั้น เก่า -> ใหม่ */
  listDustboyHours(station: string, from: string): Promise<DustboyHour[]>;
  /** วันแรกในช่วงที่ระบบสะสมไม่ครบ 24 ชั่วโมง (null = ครบทุกวัน) */
  dustboyGap(from: string, to: string): Promise<string | null>;
  listDustboyDays(station: string, from: string, to: string): Promise<DayStat[]>;
  /** วันแรกที่มีค่า ไม่นับวันหลัง to (วันที่ยังสะสมไม่ครบ) */
  firstDustboyDay(station: string, to: string): Promise<string | null>;
  getDustboyCache(key: string): Promise<unknown>;
  setDustboyCache(key: string, value: unknown): Promise<void>;
}

export function getDustboyRepo(): (DustboyRepo & CallRepo) | null {
  const r = getRepo() as unknown as Partial<DustboyRepo & CallRepo> | null;
  return r && typeof r.saveDustboyDays === 'function' ? (r as DustboyRepo & CallRepo) : null;
}

/**
 * แยก object ชั้นในสุดออกจาก JSON ที่ทยอยเข้ามา โดยไม่เก็บทั้งไฟล์ไว้ในหน่วยความจำ (container มี RAM จำกัด)
 * แถวรายชั่วโมงเป็น object แบน จึงได้ทีละแถว ไม่ว่าจะห่อด้วย array หรือ { data: [...] }
 */
export function createRowReader(onRow: (row: Record<string, unknown>) => void) {
  let buf = '';
  let pos = 0;
  let start = -1;
  let inString = false;
  let escaped = false;
  return (chunk: string) => {
    buf += chunk;
    for (; pos < buf.length; pos++) {
      const c = buf.charCodeAt(pos);
      if (inString) {
        if (escaped) escaped = false;
        else if (c === 92) escaped = true; // \
        else if (c === 34) inString = false; // "
      } else if (c === 34) inString = true;
      else if (c === 123) start = pos; // {
      else if (c === 125) {
        // }
        if (start >= 0) onRow(JSON.parse(buf.slice(start, pos + 1)) as Record<string, unknown>);
        start = -1;
      }
    }
    // เก็บต่อเฉพาะ object ที่ยังไม่จบ
    if (start < 0) buf = '';
    else if (start > 0) {
      buf = buf.slice(start);
      start = 0;
    }
    pos = buf.length;
  };
}

/**
 * แถวรายชั่วโมงของข้อมูลย้อนหลัง -> รูปแบบที่ dailyFromReadings ใช้ (ไม่มีเวลาหรือค่าฝุ่น = null)
 * log_datetime ของชุดนี้คือเวลาเริ่มชั่วโมง แต่ /stations และหน้าแรกใช้เวลาจบชั่วโมง (เทียบค่าจริงแล้ว 07:00 ของชุดนี้ = 08:00 ของ /stations)
 * จึงบวก 1 ชั่วโมง และข้ามชั่วโมงปัจจุบันที่ยังวัดไม่เสร็จ
 */
export function hourlyRow(r: Record<string, unknown>, now: number): { end: number; timestamp: string; pm25: unknown } | null {
  const m = /^(\d{4})-(\d\d)-(\d\d)[ T](\d\d):(\d\d)/.exec(String(r.log_datetime ?? ''));
  if (!m || (r.pm25 ?? null) === null) return null;
  const local = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] + 1, +m[5]);
  const end = local - 7 * HOUR;
  if (end > now) return null;
  const t = new Date(local).toISOString();
  return { end, timestamp: `${t.slice(8, 10)}/${t.slice(5, 7)}/${t.slice(0, 4)} ${t.slice(11, 16)}`, pm25: r.pm25 };
}

/** วันล่าสุดที่ค่าเฉลี่ย 24 ชม. ณ 07:00 ครบแล้ว (เผื่อต้นทาง 1 ชม. = นับวันใหม่ตั้งแต่ 08:00) */
export const lastFullDay = (now: number) => todayThai(now - 8 * HOUR);

export type HistoryState = { state: 'ready' | 'needed' | 'loading' | 'error' } | { state: 'quota'; retryAt: number };

const RETRY_MS = 10 * 60_000;
/** เก็บค่ารายชั่วโมงไว้เท่านี้ (หน้ารายละเอียดใช้ 24 ชม.ล่าสุด) */
export const KEEP_HOURS = 48;

export type HistoryDeps = {
  key: () => string | undefined;
  repo: () => DustboyRepo | null;
  /** สถานีที่มีอยู่จริง (null = ไม่รู้จัก ไม่ดึง) */
  station: (id: string) => Promise<Pick<DustboyStation, 'name'> | null>;
  /** บันทึกการใช้โควตา */
  startCall?: StartCall;
  /** เวลาที่ดึงข้อมูลย้อนหลังไปแล้วใน 1 ชั่วโมงก่อนเปิดเว็บใหม่ (ยังนับอยู่ในโควตา) */
  recentCalls?: () => Promise<number[]>;
  fetchFn?: typeof fetch;
  now?: () => number;
};

export function createDustboyHistory(d: HistoryDeps) {
  const now = d.now ?? Date.now;
  const jobs = new Map<string, Promise<void>>();
  const failed = new Map<string, number>();
  let calls: number[] = [];
  let restored: Promise<void> | null = null;
  let blockedUntil = 0;
  let tail: Promise<void> = Promise.resolve();
  const filledAt = new Map<string, number>();

  const meta = async (id: string) => ((await d.repo()?.getDustboyCache('history:' + id)) as DustboyMeta | null) ?? null;

  async function download(id: string, kind: 'data5year' | 'data30day', key: string): Promise<{ days: DayStat[]; recent: DustboyHour[] }> {
    const res = await (d.fetchFn ?? fetch)(API + kind + '/' + encodeURIComponent(id), {
      headers: { Authorization: 'Bearer ' + key, Accept: 'application/json' },
      cache: 'no-store',
      redirect: 'error', // ไม่ส่ง key ตามไปโฮสต์อื่น
      signal: AbortSignal.timeout(kind === 'data5year' ? 10 * 60_000 : 90_000),
    });
    if (!res.ok || !res.body) {
      const f = await failureOf(res, key);
      if (f.limit) blockedUntil = now() + RETRY_MS;
      throw Object.assign(new Error(f.text), { limit: f.limit });
    }
    const rows: Array<{ timestamp: string; pm25: unknown }> = [];
    const recent: DustboyHour[] = [];
    const push = createRowReader((r) => {
      const h = hourlyRow(r, now());
      if (!h) return;
      rows.push({ timestamp: h.timestamp, pm25: h.pm25 });
      const pm25 = Number(h.pm25);
      if (h.end > now() - KEEP_HOURS * HOUR && pm25 >= 0) recent.push({ station: id, ...hourLabel(h.end), pm25, ...extrasOf(r) });
    });
    const dec = new TextDecoder();
    for await (const c of res.body as unknown as AsyncIterable<Uint8Array>) push(dec.decode(c, { stream: true }));
    if (!rows.length) throw new Error('ไม่พบค่ารายชั่วโมงในคำตอบ');
    const days = dailyFromReadings(rows);
    // วันแรกของชุดได้ข้อมูลไม่ครบช่วง 24 ชม. และวันนี้อาจยังไม่ถึง 07:00
    const last = lastFullDay(now());
    return { days: days.filter((x, i) => i > 0 && x.day <= last), recent };
  }

  // recentOnly = เก็บแค่ค่ารายชั่วโมงล่าสุดให้กราฟ 24 ชม. ไม่นับว่าดึงข้อมูลย้อนหลังของปฏิทินแล้ว
  async function run(id: string, name: string, kind: 'data5year' | 'data30day', key: string, counted: number, recentOnly: boolean): Promise<void> {
    const started = now();
    const end = await d.startCall?.(kind, id);
    try {
      const repo = d.repo()!;
      const { days, recent } = await download(id, kind, key);
      await end?.('ok', days.length + ' วัน');
      await repo.saveDustboyRecent(recent);
      if (!recentOnly) {
        await repo.saveDustboyDays(id, days);
        await repo.setDustboyCache('history:' + id, { at: started, name } satisfies DustboyMeta);
      }
      failed.delete(id);
    } catch (e) {
      failed.set(id, now());
      const why = e instanceof Error ? e.message : 'unknown';
      const limit = (e as { limit?: boolean }).limit === true;
      if (limit) calls = calls.filter((t) => t !== counted); // CCDC ปฏิเสธ = ไม่ได้ใช้โควตา
      console.warn(`[dustboy] ข้อมูลย้อนหลังสถานี ${id} (${kind}): ${why}`);
      await end?.(limit ? 'limit' : 'error', why);
    }
  }

  /** ชุดข้อมูลที่ต้องดึงของสถานี (null = มีครบแล้ว) */
  async function missing(id: string): Promise<'data5year' | 'data30day' | null> {
    const m = await meta(id);
    if (!m) return 'data5year';
    const from = lastFullDay(m.at + 24 * HOUR);
    const to = lastFullDay(now());
    const gap = from <= to ? ((await d.repo()?.dustboyGap(from, to)) ?? null) : null;
    if (!gap) return null;
    return gap > lastFullDay(now() - 28 * 24 * HOUR) ? 'data30day' : 'data5year';
  }

  /** สถานะของข้อมูลย้อนหลังของสถานี (ไม่เรียกต้นทาง) */
  async function state(id: string): Promise<HistoryState> {
    if (jobs.has(id)) return { state: 'loading' };
    if (!(await missing(id))) return { state: 'ready' };
    return room(id);
  }

  /** ดึงของสถานีนี้ตอนนี้ได้ไหม (needed = ได้) */
  async function room(id: string): Promise<HistoryState> {
    if (now() < blockedUntil) return { state: 'quota', retryAt: blockedUntil };
    if (now() - (failed.get(id) ?? -Infinity) < RETRY_MS) return { state: 'error' };
    restored ??= (async () => {
      calls.push(...((await d.recentCalls?.().catch(() => [])) ?? []));
    })();
    await restored;
    calls = calls.filter((t) => now() - t < HOUR).sort((a, b) => a - b);
    if (calls.length >= HISTORY_PER_HOUR) return { state: 'quota', retryAt: calls[0] + HOUR };
    return { state: 'needed' };
  }

  function enqueue(id: string, name: string, kind: 'data5year' | 'data30day', key: string, recentOnly: boolean): HistoryState {
    if (jobs.has(id)) return { state: 'loading' };
    if (calls.length >= HISTORY_PER_HOUR) return { state: 'quota', retryAt: calls[0] + HOUR };
    const counted = now();
    calls.push(counted);
    const job = tail.then(() => run(id, name, kind, key, counted, recentOnly)).finally(() => jobs.delete(id));
    tail = job;
    jobs.set(id, job);
    return { state: 'loading' };
  }

  return {
    state,
    meta,
    /** เริ่มดึงถ้าจำเป็น (ทำทีละสถานี เบื้องหลัง) แล้วตอบสถานะทันที */
    async start(id: string): Promise<HistoryState> {
      const s = await state(id);
      if (s.state !== 'needed') return s;
      const key = d.key()?.trim();
      const st = await d.station(id);
      if (!key || !st || !d.repo()) return { state: 'error' };
      const kind = await missing(id);
      if (!kind) return { state: 'ready' };
      return enqueue(id, st.name, kind, key, false);
    },
    /**
     * กราฟ 24 ชม. ยังมีไม่ครบ (เพิ่งเริ่มเก็บค่ารายชั่วโมง หรือเว็บปิดไปนาน): ดึง 30 วันล่าสุดมาเติม วันละครั้งต่อสถานี
     * ได้ true = กำลังดึงอยู่
     */
    async fillRecent(id: string): Promise<boolean> {
      if (jobs.has(id)) return true;
      if (now() - (filledAt.get(id) ?? -Infinity) < 24 * HOUR || (await room(id)).state !== 'needed') return false;
      const key = d.key()?.trim();
      const st = await d.station(id);
      if (!key || !st || !d.repo()) return false;
      if (enqueue(id, st.name, 'data30day', key, true).state !== 'loading') return false;
      filledAt.set(id, now());
      return true;
    },
    /** รอให้งานที่ค้างอยู่เสร็จ (ใช้ในเทสต์) */
    idle: () => tail,
  };
}

const g = globalThis as unknown as { __dustboyHistory?: ReturnType<typeof createDustboyHistory> };
export function getDustboyHistory() {
  return (g.__dustboyHistory ??= createDustboyHistory({
    key: () => process.env.DUSTBOY_API_KEY,
    repo: getDustboyRepo,
    station: (id) => getDustboyService().find(id),
    startCall: callLogger(getDustboyRepo),
    recentCalls: async () => ((await getDustboyRepo()?.listDustboyCalls(Date.now() - HOUR)) ?? []).filter((c) => c.kind !== 'stations' && c.result !== 'limit').map((c) => c.at),
  }));
}
