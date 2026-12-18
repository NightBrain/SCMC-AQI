// เติมค่ารายวันย้อนหลังของสถานี air4thai จาก getHistoryData.php (ขอค่ารายชั่วโมงทุกตัวชี้วัดทีละเดือน แล้วรวมเป็นรายวัน)
// สถานี CMU ไม่มี endpoint ย้อนหลัง จึงเริ่มสะสมตั้งแต่วันที่ระบบนี้เริ่มเก็บ
import { air4thaiFetch } from '../air-sources';
import { AIR4THAI_PARAMS, dailyFromReadings, rowsFromAir4ThaiHistory } from './daily';
import type { HistoryRepo } from './store';

export const BACKFILL_MONTHS = 12;

const pad = (n: number) => (n < 10 ? '0' : '') + n;

/** วันก่อนหน้า (YYYY-MM-DD) */
export function dayBefore(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
}

/** แบ่งช่วง `months` เดือนล่าสุด (นับเดือนของ today) เป็นรายเดือน เก่า -> ใหม่ เดือนสุดท้ายจบที่ today */
export function monthChunks(today: string, months: number): Array<{ from: string; to: string }> {
  const [y, m] = today.split('-').map(Number);
  const out: Array<{ from: string; to: string }> = [];
  for (let k = months - 1; k >= 0; k--) {
    const d = new Date(Date.UTC(y, m - 1 - k, 1));
    const yy = d.getUTCFullYear();
    const mm = d.getUTCMonth() + 1;
    const last = new Date(Date.UTC(yy, mm, 0)).getUTCDate();
    const to = k === 0 ? today : `${yy}-${pad(mm)}-${pad(last)}`;
    out.push({ from: `${yy}-${pad(mm)}-01`, to });
  }
  return out;
}

const HISTORY_URL = 'https://air4thai.com/forweb/getHistoryData.php';
// ขอทุกตัวชี้วัดในคำขอเดียว (สถานีที่ไม่มีเครื่องวัดตัวไหนจะได้ null)
const PARAMS = AIR4THAI_PARAMS.map(([p]) => p).join(',');

async function fetchJson(url: string): Promise<unknown> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20_000);
  try {
    const res = await air4thaiFetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return JSON.parse(await res.text());
  } finally {
    clearTimeout(timer);
  }
}

export type BackfillOptions = {
  id: number;
  air4thaiId: string;
  repo: HistoryRepo;
  /** วันนี้เวลาไทย YYYY-MM-DD */
  today: string;
  months?: number;
  /** พักระหว่างคำขอ เพื่อไม่ยิงต้นทางถี่ */
  pauseMs?: number;
  getJson?: (url: string) => Promise<unknown>;
};

/** true = ครบทุกเดือน, false = มีเดือนที่ดึงไม่ได้ (เดือนที่ได้แล้วบันทึกไปแล้ว รอบหน้าลองใหม่) */
export async function backfillAir4Thai(o: BackfillOptions): Promise<boolean> {
  const getJson = o.getJson ?? fetchJson;
  let complete = true;
  for (const { from, to } of monthChunks(o.today, o.months ?? BACKFILL_MONTHS)) {
    // ขอเริ่มจากวันก่อนหน้า 1 วัน: ค่าเฉลี่ย ณ 07:00 ของวันแรกของเดือนต้องใช้ชั่วโมง 08:00–23:00 ของวันก่อน
    // แล้วเก็บเฉพาะวันในเดือนนี้ (วันก่อนหน้าได้ข้อมูลไม่ครบช่วง ไม่ต้องเก็บ)
    const url = `${HISTORY_URL}?stationID=${encodeURIComponent(o.air4thaiId)}&param=${PARAMS}&type=hr&sdate=${dayBefore(from)}&edate=${to}&stime=00&etime=23`;
    try {
      const json = await getJson(url);
      if ((json as { result?: unknown } | null)?.result !== 'OK') throw new Error('unexpected response');
      await o.repo.saveDays(o.id, dailyFromReadings(rowsFromAir4ThaiHistory(json)).filter((d) => d.day >= from && d.day <= to));
    } catch {
      complete = false;
    }
    if (o.pauseMs ?? 400) await new Promise((r) => setTimeout(r, o.pauseMs ?? 400));
  }
  return complete;
}
