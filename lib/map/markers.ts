// ข้อมูลหมุดบนแผนที่สถานี (ตรรกะบริสุทธิ์: จับคู่สถานี + ค่าล่าสุด + ระดับ AQI)
import { getAqiLevelIndex } from '../aqi-levels';
import { DEFAULT_TOPICS, TOPIC_ICONS } from '../advice-topics';
import type { Advice, AdviceTopic, LevelConfig, Station } from '../config/types';
import { buildTiers } from '../tiers';

/** ค่าล่าสุดของสถานีหนึ่ง (null = ต้นทางไม่ตอบ) */
export type StationReading = {
  aqi: unknown;
  pm25: unknown;
  timestamp: unknown;
  /** ค่าเฉลี่ย PM2.5 ย้อนหลัง 24 ชม. และเวลาที่นับถึง (HH:MM) ถ้าต้นทางบอก */
  pm25Avg24h?: unknown;
  pm25AvgAt?: unknown;
  /** ต้นทางไม่มีค่าเฉลี่ย 24 ชม. (ส่งค่าล่าสุดจุดเดียว) */
  avgNone?: unknown;
  stale: boolean;
} | null;

/** การ์ด AQI ของสถานี (หน้า สี คำแนะนำ) ที่แสดงเมื่อกดหมุด */
export type MapCard = {
  /** SVG หน้าตาของระดับ (สร้างจากสีที่ตรวจแล้วในหลังบ้าน) */
  face: string;
  color: string;
  ink: string;
  onColor: string;
  text: string;
  pm25Avg: number | null;
  /** คำอธิบายใต้ตัวเลข เช่น "ค่าเฉลี่ยย้อนหลัง 24 ชม. ณ เวลา 16:00 น." */
  avgNote: string;
  advice: Array<{ title: string; fa: string; text: string }>;
};

export type MapMarker = {
  slug: string;
  name: string;
  lat: number;
  lng: number;
  aqi: number | null;
  pm25: number | null;
  /** เวลาของข้อมูล "dd/mm/yyyy HH:MM" (ไม่มี = null) */
  stamp: string | null;
  stale: boolean;
  level: { color: string; onColor: string; text: string } | null;
  /** การ์ด AQI (null = ยังไม่มีค่า AQI) */
  card: MapCard | null;
  /** ลิงก์ของสถานี (สถานีหลักอยู่ที่ราก ที่เหลืออยู่ที่ /s/<slug>) */
  hrefs: { home: string; detail: string; calendar: string };
  isDefault: boolean;
};

export type MapData = {
  /** สถานีที่มีพิกัด วางบนแผนที่ได้ */
  onMap: MapMarker[];
  /** สถานีที่ยังไม่ระบุพิกัด (แสดงในรายการเท่านั้น) */
  noCoords: MapMarker[];
};

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '' || v === '-') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export function validCoords(lat: number | null, lng: number | null): lat is number {
  return lat !== null && lng !== null && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
}

export function stationBase(s: { slug: string; isDefault: boolean }): string {
  return s.isDefault ? '' : '/s/' + encodeURIComponent(s.slug);
}

/**
 * คำอธิบายค่าเฉลี่ย PM2.5 ใต้ตัวเลข ให้ตรงกับหน้ารายละเอียด: ค่าเฉลี่ย 24 ชม. เลื่อนไปทุกชั่วโมง นับถึงเวลาของข้อมูลล่าสุด
 * (air4thai รายชั่วโมงบอกเวลามาให้, CMU ใช้เวลาจาก timestamp) รายวันไม่มีเวลา
 */
export function avgNoteFor(timestamp: unknown, avgAt: unknown, avgNone = false): string {
  if (avgNone && typeof avgAt === 'string' && /^\d\d:\d\d$/.test(avgAt)) return 'ค่า ณ เวลา ' + avgAt + ' น. คงไว้ทั้งวัน (แหล่งนี้ไม่มีค่าเฉลี่ย 24 ชม.)';
  if (avgNone && typeof timestamp === 'string') {
    const n = /^\d\d\/\d\d\/\d{4} (\d\d:\d\d)/.exec(timestamp);
    return n ? 'ค่าปัจจุบัน ณ เวลา ' + n[1] + ' น. (แหล่งนี้ไม่มีค่าเฉลี่ย 24 ชม.)' : 'ค่าปัจจุบัน (แหล่งนี้ไม่มีค่าเฉลี่ย 24 ชม.)';
  }
  if (typeof avgAt === 'string' && /^\d\d:\d\d$/.test(avgAt)) return 'ค่าเฉลี่ยย้อนหลัง 24 ชม. ณ เวลา ' + avgAt + ' น.';
  if (typeof timestamp === 'string') {
    if (/^\d\d\/\d\d\/\d{4}$/.test(timestamp)) return 'ค่าเฉลี่ยรายวัน (24 ชม.)';
    const t = /^\d\d\/\d\d\/\d{4} (\d\d:\d\d)/.exec(timestamp);
    if (t) return 'ค่าเฉลี่ยย้อนหลัง 24 ชม. ณ เวลา ' + t[1] + ' น.';
  }
  return 'ค่าเฉลี่ยย้อนหลัง 24 ชม.';
}

export type MapConfig = { levels: LevelConfig[]; advice: Advice[]; topics?: AdviceTopic[] };

export function buildMarkers(stations: Station[], readings: StationReading[], cfg: MapConfig): MapData {
  const levels = cfg.levels;
  const topics = cfg.topics && cfg.topics.length ? cfg.topics : DEFAULT_TOPICS;
  const onMap: MapMarker[] = [];
  const noCoords: MapMarker[] = [];
  stations.forEach((s, i) => {
    const r = readings[i] ?? null;
    const aqi = r ? num(r.aqi) : null;
    const lv = aqi !== null && levels.length ? levels[getAqiLevelIndex(aqi, levels)] : null;
    const base = stationBase(s);
    let card: MapCard | null = null;
    if (aqi !== null && lv && r) {
      const tier = buildTiers(levels, s.advice ?? cfg.advice, topics)[getAqiLevelIndex(aqi, levels)];
      card = {
        face: tier.face,
        color: tier.color,
        ink: tier.light,
        onColor: tier.onColor,
        text: tier.text,
        pm25Avg: num(r.pm25Avg24h) ?? num(r.pm25),
        avgNote: avgNoteFor(r.timestamp, r.pm25AvgAt, r.avgNone === true),
        advice: topics.map((t, k) => ({ title: t.title, fa: 'fa-solid ' + (TOPIC_ICONS[t.icon] || TOPIC_ICONS.run).fa, text: tier.advice[k] || '' })),
      };
    }
    const stamp = r && typeof r.timestamp === 'string' ? (/^(\d\d\/\d\d\/\d{4})(?: (\d\d:\d\d))?/.exec(r.timestamp)?.slice(1).filter(Boolean).join(' ') ?? null) : null;
    const m: MapMarker = {
      slug: s.slug,
      name: s.name,
      lat: s.lat ?? 0,
      lng: s.lng ?? 0,
      aqi,
      pm25: r ? num(r.pm25) : null,
      stamp,
      stale: !!r?.stale,
      level: lv ? { color: lv.color, onColor: lv.onColor, text: lv.text } : null,
      card,
      hrefs: { home: base || '/', detail: base + '/detail', calendar: base + '/calendar' },
      isDefault: s.isDefault,
    };
    (validCoords(s.lat, s.lng) ? onMap : noCoords).push(m);
  });
  return { onMap, noCoords };
}
