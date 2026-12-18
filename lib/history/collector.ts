// เก็บค่ารายวันของทุกสถานีที่เปิดอยู่ลงฐานข้อมูลเป็นระยะ (เริ่มจาก instrumentation.ts ตอน server ขึ้น)
import { adaptAir4Thai, air4thaiFetch, air4thaiStationId, isAir4Thai } from '../air-sources';
import { getAirService } from '../air-service';
import { getSiteConfig } from '../config/store';
import { backfillAir4Thai } from './backfill';
import { todayThai } from './calendar';
import { dailyFromReadings } from './daily';
import { getHistoryRepo, type HistoryRepo } from './store';

type StationRef = { id: number; slug: string; sourceUrl: string; enabled: boolean };

export type CollectorDeps = {
  stations: () => Promise<StationRef[]>;
  repo: HistoryRepo;
  /** แถวข้อมูลล่าสุดจากต้นทาง แบ่งเป็นชุด (null = ต้นทางไม่ตอบ) แต่ละชุดรวมเป็นรายวันแยกกัน ชุดหลังชนะเมื่อครบเท่ากัน */
  readings: (st: StationRef) => Promise<Array<Array<Record<string, unknown>>> | null>;
  /** เติมย้อนหลัง: true = เสร็จ/ไม่ต้องทำ */
  backfill: (st: StationRef, repo: HistoryRepo) => Promise<boolean>;
  log: (msg: string) => void;
};

let running = false;

/** เก็บหนึ่งรอบ รอบที่ยังไม่จบจะไม่ถูกรันซ้อน; สถานีหนึ่งพังไม่กระทบสถานีอื่น */
export async function collectOnce(d: CollectorDeps): Promise<void> {
  if (running) return;
  running = true;
  try {
    for (const st of await d.stations()) {
      if (!st.enabled) continue;
      try {
        if (!(await d.repo.isBackfilled(st.id)) && (await d.backfill(st, d.repo))) await d.repo.markBackfilled(st.id);
        const batches = await d.readings(st);
        for (const rows of batches ?? []) {
          const days = dailyFromReadings(rows);
          if (days.length) await d.repo.saveDays(st.id, days);
        }
      } catch (e) {
        d.log(`[history] ${st.slug}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  } finally {
    running = false;
  }
}

async function fetchOfficialDaily(url: string): Promise<Array<Record<string, unknown>> | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await air4thaiFetch(url, { signal: ctrl.signal });
    if (!res.ok) return null;
    const p = adaptAir4Thai(JSON.parse(await res.text()));
    return p && Array.isArray(p.data.history) ? (p.data.history as Array<Record<string, unknown>>) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function liveDeps(repo: HistoryRepo): CollectorDeps {
  return {
    stations: async () => (await getSiteConfig()).stations,
    repo,
    readings: async (st) => {
      const r = await getAirService(st).get();
      if (!r) return null;
      const data = r.payload.data;
      const hist = Array.isArray(data.history) ? (data.history as Array<Record<string, unknown>>) : [];
      const batches: Array<Array<Record<string, unknown>>> = [[...hist, data as Record<string, unknown>]];
      // air4thai: ข้อมูลรายวันทางการ 7 วัน (มี AQI ของต้นทาง) ใช้เติมวันที่รอบก่อน ๆ พลาดไปเท่านั้น (n = 1 ไม่ทับค่าเฉลี่ย ณ 07:00 จากรายชั่วโมง)
      if (isAir4Thai(st.sourceUrl)) {
        const daily = await fetchOfficialDaily(st.sourceUrl);
        if (daily) batches.push(daily);
      }
      return batches;
    },
    backfill: async (st, r) => {
      if (!isAir4Thai(st.sourceUrl)) return true; // ต้นทางอื่นไม่มีข้อมูลย้อนหลังให้เติม
      const id = air4thaiStationId(st.sourceUrl);
      if (!id) return true;
      return backfillAir4Thai({ id: st.id, air4thaiId: id, repo: r, today: todayThai() });
    },
    log: (m) => console.error(m),
  };
}

const INTERVAL_MS = 30 * 60_000;
const FIRST_DELAY_MS = 20_000;

/** เริ่มตัวเก็บ (เรียกซ้ำได้ ทำงานแค่ชุดเดียวต่อ process; ไม่มี DATABASE_URL = ไม่ทำอะไร) */
export function startCollector(): void {
  const g = globalThis as unknown as { __historyCollector?: boolean };
  if (g.__historyCollector) return;
  const repo = getHistoryRepo();
  if (!repo) return;
  g.__historyCollector = true;
  const tick = () => {
    collectOnce(liveDeps(repo)).catch((e) => console.error('[history] collect failed:', e instanceof Error ? e.message : e));
  };
  setTimeout(tick, FIRST_DELAY_MS).unref();
  setInterval(tick, INTERVAL_MS).unref();
}
