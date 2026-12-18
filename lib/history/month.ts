// โหลดค่ารายวันของสถานีหนึ่งในหนึ่งเดือน (ใช้ร่วมกันระหว่างหน้าปฏิทินกับ /api/history)
import { findStation, getSiteConfig } from '../config/store';
import type { SiteConfig, Station } from '../config/types';
import { monthRange, parseMonth, todayThai } from './calendar';
import type { DayStat } from './daily';
import { getHistoryRepo } from './store';

export type MonthData = {
  cfg: SiteConfig;
  station: Station;
  month: string;
  days: DayStat[];
  /** วันแรกที่ระบบมีข้อมูลของสถานีนี้ (null = ยังไม่มี) */
  firstDay: string | null;
  /** ไม่มีฐานข้อมูลให้เก็บประวัติ */
  noDb: boolean;
};

/** null = ไม่พบสถานี (หรือปิดอยู่) ฐานข้อมูลมีปัญหาจะ throw */
export async function loadMonth(slug: string | null | undefined, monthParam: string | null | undefined): Promise<MonthData | null> {
  const cfg = await getSiteConfig();
  const station = findStation(cfg, slug);
  if (!station) return null;
  const month = parseMonth(monthParam, todayThai());
  const repo = getHistoryRepo();
  if (!repo) return { cfg, station, month, days: [], firstDay: null, noDb: true };
  const { from, to } = monthRange(month);
  const [all, firstDay] = await Promise.all([repo.listDays(station.id, from, to), repo.firstDay(station.id)]);
  // ค่าเฉลี่ย ณ 07:00 ของพรุ่งนี้เริ่มสะสมตั้งแต่ 08:00 วันนี้ (ยังไม่ครบ) ไม่แสดงวันที่ยังมาไม่ถึง
  const today = todayThai();
  const days = all.filter((d) => d.day <= today);
  return { cfg, station, month, days, firstDay, noDb: false };
}
