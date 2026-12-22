// ตรรกะบริสุทธิ์ของหน้าปฏิทิน: เดือน/สัปดาห์/ชื่อเดือนไทย/สรุปรายเดือน (เดือนเป็นข้อความ YYYY-MM)
import type { DayStat } from './daily';

export const THAI_MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];

/** ย้อนดูได้ไกลสุดกี่เดือน (ตรงกับที่เติมย้อนหลังไว้ + เผื่อ) */
export const MAX_MONTHS_BACK = 24;

/** สถานี DustBoy มีข้อมูลย้อนหลัง 5 ปี */
export const DUSTBOY_MONTHS_BACK = 60;

/** วันนี้ตามเวลาไทย YYYY-MM-DD (ไม่ขึ้นกับ TZ ของเครื่อง) */
export function todayThai(now: number = Date.now()): string {
  return new Date(now + 7 * 3600_000).toISOString().slice(0, 10);
}

const pad = (n: number) => (n < 10 ? '0' : '') + n;
const idx = (ym: string) => {
  const [y, m] = ym.split('-').map(Number);
  return y * 12 + (m - 1);
};
const fromIdx = (i: number) => `${Math.floor(i / 12)}-${pad((i % 12) + 1)}`;

/** เดือนจาก query (?month=YYYY-MM): ผิดรูปแบบ/อนาคต/เก่าเกิน = เดือนของ today (YYYY-MM-DD เวลาไทย) */
export function parseMonth(s: string | null | undefined, today: string, maxBack: number = MAX_MONTHS_BACK): string {
  const cur = today.slice(0, 7);
  if (!s || !/^\d{4}-(0[1-9]|1[0-2])$/.test(s)) return cur;
  const d = idx(cur) - idx(s);
  return d >= 0 && d <= maxBack ? s : cur;
}

export function shiftMonth(ym: string, delta: number): string {
  return fromIdx(idx(ym) + delta);
}

export function monthRange(ym: string): { from: string; to: string } {
  const [y, m] = ym.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${ym}-01`, to: `${ym}-${pad(last)}` };
}

/** ตารางเดือน: แถวละสัปดาห์ (อาทิตย์ก่อน) ช่องนอกเดือนเป็น null */
export function monthWeeks(ym: string): Array<Array<string | null>> {
  const { to } = monthRange(ym);
  const lastDay = +to.slice(8);
  const [y, m] = ym.split('-').map(Number);
  const lead = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const cells: Array<string | null> = Array(lead).fill(null);
  for (let d = 1; d <= lastDay; d++) cells.push(`${ym}-${pad(d)}`);
  while (cells.length % 7) cells.push(null);
  const weeks: Array<Array<string | null>> = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/** "ธันวาคม 2569" (พ.ศ.) */
export function thaiMonthTitle(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  return `${THAI_MONTHS[m - 1]} ${y + 543}`;
}

export function monthSummary(days: DayStat[]): { days: number; aqiAvg: number | null; pm25Avg: number | null } {
  const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null);
  const aqi = days.map((d) => d.aqi).filter((v): v is number => v !== null);
  const pm = days.map((d) => d.pm25).filter((v): v is number => v !== null);
  return { days: aqi.length, aqiAvg: avg(aqi), pm25Avg: avg(pm) };
}
