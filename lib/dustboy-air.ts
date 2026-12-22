// ข้อมูลของสถานี DustBoy ในรูปแบบเดียวกับ /api/air ของสถานีในหลังบ้าน หน้ารายละเอียดจึงใช้สคริปต์เดิมได้
// ไม่เรียก CCDC ตอนมีคนเปิดหน้า: ใช้ค่ารายชั่วโมงที่ lib/dustboy.ts เก็บไว้ ถ้ากราฟยังไม่ครบจึงให้ดึงมาเติมเบื้องหลัง
import { getDustboyService, type DustboyHour, type DustboyStation } from './dustboy';
import { getDustboyHistory, getDustboyRepo } from './dustboy-history';
import type { Station } from './config/types';

const HOUR = 3600_000;
/** slug ของสถานี DustBoy ใน ?station= และ data-station */
const SLUG_RE = /^dustboy-(\d{1,9})$/;
export const dustboySlug = (id: string) => 'dustboy-' + id;
export const dustboyIdOf = (slug: string | null | undefined): string | null => SLUG_RE.exec(slug ?? '')?.[1] ?? null;

/** สถานี DustBoy ในรูปสถานีของระบบ (ใช้ชื่อ ระดับ AQI และคำแนะนำกลาง) */
export function dustboyAsStation(s: Pick<DustboyStation, 'id' | 'name' | 'lat' | 'lng'>): Station {
  return { id: 0, slug: dustboySlug(s.id), name: s.name, sourceUrl: '', enabled: true, isDefault: false, sort: 0, lat: s.lat, lng: s.lng, advice: null };
}

type Value = number | '-';
type AirRow = { timestamp: string; pm25: Value; pm10: Value; temp: Value; hum: Value };
export type DustboyAir = Partial<AirRow> & {
  timestamp: string;
  aqi: number | '-';
  pm25Avg24h: number | null;
  pm25AvgAt: string;
  history: AirRow[];
  /** กำลังดึงกราฟมาเติม หน้าเว็บควรถามใหม่ในอีกครู่ */
  filling?: boolean;
};

const ms = (hour: string) => Date.parse(hour.replace(' ', 'T') + ':00+07:00');
const stampOf = (t: number) => {
  const s = new Date(t + 7 * HOUR).toISOString();
  return `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)} ${s.slice(11, 13)}:00:00`;
};

/** rows = ค่ารายชั่วโมงเก่า -> ใหม่ ชั่วโมงที่ขาดระหว่างทางใส่ '-' (กราฟใช้ค่าก่อนหน้า) */
export function airOf(st: DustboyStation, rows: DustboyHour[]): DustboyAir {
  const byTime = new Map(rows.map((r) => [ms(r.hour), r]));
  const history: AirRow[] = [];
  if (rows.length) {
    const last = ms(rows[rows.length - 1].hour);
    for (let t = Math.max(ms(rows[0].hour), last - 23 * HOUR); t <= last; t += HOUR) {
      const r = byTime.get(t);
      history.push({ timestamp: stampOf(t), pm25: r?.pm25 ?? '-', pm10: r?.pm10 ?? '-', temp: r?.temp ?? '-', hum: r?.hum ?? '-' });
    }
  }
  const stamp = st.stamp ?? '';
  return {
    ...(history[history.length - 1] ?? {}),
    timestamp: history.length ? history[history.length - 1].timestamp : stamp && stamp + ':00',
    aqi: st.aqi ?? '-',
    pm25Avg24h: st.avg ? st.pm25 : null,
    pm25AvgAt: stamp.slice(11, 16),
    history,
  };
}

/** null = ไม่รู้จักสถานี */
export async function getDustboyAir(id: string): Promise<{ station: Station; data: DustboyAir; stale: boolean } | null> {
  const svc = getDustboyService();
  const st = await svc.find(id);
  if (!st) return null;
  const now = Date.now();
  const from = new Date(now + 7 * HOUR - 25 * HOUR).toISOString().slice(0, 16).replace('T', ' ');
  const rows = (await getDustboyRepo()?.listDustboyHours(id, from).catch(() => [])) ?? [];
  const data = airOf(st, rows);
  // ขาดเกิน 4 ชั่วโมงจึงดึงมาเติม (เครื่องเองก็ส่งขาดบ้างเป็นปกติ)
  if (rows.length < 20 && (await getDustboyHistory().fillRecent(id).catch(() => false))) data.filling = true;
  const at = (await svc.status()).at;
  return { station: dustboyAsStation(st), data, stale: at === null || now - at > 90 * 60_000 };
}
