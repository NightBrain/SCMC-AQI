// ที่เก็บค่ารายวันของทุกสถานี (ตาราง air_daily ใน PostgreSQL) ใช้ทำหน้าปฏิทินคุณภาพอากาศ
import { getRepo } from '../config/store';
import type { DayStat } from './daily';

export interface HistoryRepo {
  /**
   * บันทึกค่ารายวันของสถานี วันที่มีอยู่แล้วจะรวมกันทีละค่า: แถวใหม่ที่ครบไม่น้อยกว่าเดิม (n >= n เดิม) ชนะ
   * แต่ค่าที่ว่างในแถวใหม่ไม่ลบค่าที่เก็บไว้แล้ว ส่วนแถวที่ครบน้อยกว่าเติมได้เฉพาะช่องที่ยังว่าง
   */
  saveDays(stationId: number, days: DayStat[]): Promise<void>;
  /** ค่ารายวันในช่วงวันที่ (YYYY-MM-DD รวมวันต้นและวันท้าย) เรียงวันเก่า -> ใหม่ */
  listDays(stationId: number, from: string, to: string): Promise<DayStat[]>;
  /** วันที่เก่าสุดที่มีข้อมูล (YYYY-MM-DD) ไม่มี = null */
  firstDay(stationId: number): Promise<string | null>;
  /** เติมข้อมูลย้อนหลังของสถานีนี้เสร็จแล้วหรือยัง (ทำครั้งเดียวต่อสถานี) */
  isBackfilled(stationId: number): Promise<boolean>;
  markBackfilled(stationId: number): Promise<void>;
}

export function getHistoryRepo(): HistoryRepo | null {
  const r = getRepo() as unknown as Partial<HistoryRepo> | null;
  return r && typeof r.saveDays === 'function' ? (r as HistoryRepo) : null;
}
