// โหลดค่ารายวันของสถานีหนึ่งในหนึ่งเดือน (ใช้ร่วมกันระหว่างหน้าปฏิทินกับ /api/history)
import { findStation, getSiteConfig } from '../config/store';
import type { SiteConfig, Station } from '../config/types';
import { getDustboyService } from '../dustboy';
import { getDustboyHistory, getDustboyRepo, lastFullDay, type HistoryState } from '../dustboy-history';
import { DUSTBOY_MONTHS_BACK, monthRange, parseMonth, todayThai } from './calendar';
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

export type DustboyMonth = Omit<MonthData, 'station'> & { station: { name: string }; history: HistoryState; /** เคยดึงข้อมูลย้อนหลัง 5 ปีของสถานีนี้แล้ว */ fetched: boolean };

/** ค่ารายวันของสถานี DustBoy จากที่เก็บไว้ (ไม่เรียกข้อมูลย้อนหลังจากต้นทาง) null = ไม่รู้จักสถานี */
export async function loadDustboyMonth(id: string, monthParam: string | null | undefined): Promise<DustboyMonth | null> {
  if (!/^\d{1,9}$/.test(id)) return null;
  const month = parseMonth(monthParam, todayThai(), DUSTBOY_MONTHS_BACK);
  const cfg = await getSiteConfig();
  const repo = getDustboyRepo();
  const st = await getDustboyService().find(id);
  if (!repo) return st ? { cfg, station: st, month, days: [], firstDay: null, noDb: true, history: { state: 'error' }, fetched: false } : null;
  const { from, to } = monthRange(month);
  const h = getDustboyHistory();
  const last = lastFullDay(Date.now());
  const [meta, all, firstDay, history] = await Promise.all([h.meta(id), repo.listDustboyDays(id, from, to), repo.firstDustboyDay(id, last), h.state(id)]);
  // สถานีที่ออฟไลน์อยู่ไม่มีในรายการของ CCDC แต่ยังดูข้อมูลที่เก็บไว้ได้
  const name = st?.name ?? meta?.name;
  if (!name) return null;
  return { cfg, station: { name }, month, days: all.filter((d) => d.day <= last), firstDay, noDb: false, history, fetched: !!meta };
}
