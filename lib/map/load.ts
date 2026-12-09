// อ่านค่าล่าสุดของทุกสถานีสำหรับหน้าแผนที่ (ใช้ cache เดียวกับหน้าเว็บ รอไม่เกิน waitMs ต่อสถานี)
import { getAirService } from '../air-service';
import type { Station } from '../config/types';
import type { StationReading } from './markers';

export async function loadReading(st: Station, waitMs = 4000): Promise<StationReading> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<null>((r) => (timer = setTimeout(() => r(null), waitMs)));
    const res = await Promise.race([getAirService(st).get(), timeout]);
    if (!res) return null;
    const d = res.payload.data as Record<string, unknown>;
    return { aqi: d.aqi, pm25: d.pm25, timestamp: d.timestamp, pm25Avg24h: d.pm25Avg24h, pm25AvgAt: d.pm25AvgAt, avgNone: d.avgNone, stale: res.stale };
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function loadReadings(stations: Station[]): Promise<StationReading[]> {
  return Promise.all(stations.map((s) => loadReading(s)));
}
