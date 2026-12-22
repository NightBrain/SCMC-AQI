// ข้อมูลหมุดบนแผนที่สถานี (ตรรกะบริสุทธิ์: จับคู่สถานี + ค่าล่าสุด + ระดับ AQI)
import { getAqiLevelIndex } from '../aqi-levels';
import { DEFAULT_TOPICS, TOPIC_ICONS } from '../advice-topics';
import type { Advice, AdviceTopic, LevelConfig, Station } from '../config/types';
import type { DustboyStation } from '../dustboy';
import { buildTiers } from '../tiers';
import { avgNoteFor } from '../avg-note';
import { SOURCE_LOGOS, sourceKindForLogo } from '../source-logo';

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
  /** โลโก้แหล่งข้อมูลที่แสดงหน้าชื่อสถานี */
  logo: { src: string; alt: string };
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

// ค้นหาสถานีในรายการบนแผนที่: ตรงกับส่วนใดส่วนหนึ่งของชื่อ / slug / ชื่อแหล่งข้อมูล (เช่น Air4Thai, CMU)
// ไม่สนตัวพิมพ์เล็กใหญ่และช่องว่างที่เกิน คำค้นว่าง = แสดงทุกสถานี
const norm = (t: string) => t.toLowerCase().replace(/\s+/g, ' ').trim();
export function matchesStationQuery(m: { name: string; slug: string; logo: { alt: string } }, query: string): boolean {
  const q = norm(query);
  if (!q) return true;
  return [m.name, m.slug, m.logo.alt].some((t) => norm(t).includes(q));
}

export function validCoords(lat: number | null, lng: number | null): lat is number {
  return lat !== null && lng !== null && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
}

export function stationBase(s: { slug: string; isDefault: boolean }): string {
  return s.isDefault ? '' : '/s/' + encodeURIComponent(s.slug);
}

export { avgNoteFor };

export const DUSTBOY_LOGO = { src: '/source-logos/dustboy.png', alt: 'DustBoy' };
/** ข้อความที่มา (เงื่อนไขการใช้ API ของ CCDC) */
export const DUSTBOY_CREDIT = 'ข้อมูลจากเครื่องตรวจวัดคุณภาพอากาศ DustBoy ศูนย์ข้อมูลการเปลี่ยนแปลงสภาพภูมิอากาศ มช. (CCDC CMU)';

export type MapConfig = { levels: LevelConfig[]; advice: Advice[]; topics?: AdviceTopic[] };

/** ส่วนของการ์ดที่ขึ้นกับระดับ AQI อย่างเดียว */
export type LevelCard = Omit<MapCard, 'pm25Avg' | 'avgNote'>;

/** การ์ดของแต่ละระดับ (ลำดับเดียวกับ levels) */
export function levelCards(cfg: MapConfig): LevelCard[] {
  const topics = cfg.topics && cfg.topics.length ? cfg.topics : DEFAULT_TOPICS;
  return buildTiers(cfg.levels, cfg.advice, topics).map((tier) => ({
    face: tier.face,
    color: tier.color,
    ink: tier.light,
    onColor: tier.onColor,
    text: tier.text,
    advice: topics.map((t, k) => ({ title: t.title, fa: 'fa-solid ' + (TOPIC_ICONS[t.icon] || TOPIC_ICONS.run).fa, text: tier.advice[k] || '' })),
  }));
}

/** จุดของสถานี DustBoy: การ์ดแบบเดียวกับสถานีของเรา แต่ไม่มีหน้ารายละเอียด/ปฏิทินของตัวเอง */
export type DustMarker = Omit<MapMarker, 'hrefs' | 'isDefault'>;

/** สถานี DustBoy จาก /api/dustboy -> จุดบนแผนที่ (levels กับ cards ลำดับเดียวกัน) */
export function dustboyMarkers(stations: DustboyStation[], levels: Array<{ max: number }>, cards: LevelCard[]): DustMarker[] {
  return stations.map((s) => {
    const lv = s.aqi !== null && cards.length ? cards[getAqiLevelIndex(s.aqi, levels)] : null;
    return {
      slug: 'dustboy:' + s.id, // ':' ใช้ใน slug ของหลังบ้านไม่ได้ จึงไม่ชนกัน
      name: s.name,
      lat: s.lat,
      lng: s.lng,
      aqi: s.aqi,
      pm25: s.pm25,
      stamp: s.stamp,
      stale: false,
      level: lv ? { color: lv.color, onColor: lv.onColor, text: lv.text } : null,
      card: lv ? { ...lv, pm25Avg: s.pm25, avgNote: avgNoteFor(s.stamp, null, !s.avg) } : null,
      logo: DUSTBOY_LOGO,
    };
  });
}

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
      card = {
        ...levelCards({ levels, advice: s.advice ?? cfg.advice, topics })[getAqiLevelIndex(aqi, levels)],
        pm25Avg: num(r.pm25Avg24h) ?? num(r.pm25),
        avgNote: avgNoteFor(r.timestamp, r.pm25AvgAt, r.avgNone === true),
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
      logo: SOURCE_LOGOS[sourceKindForLogo(s.sourceUrl)],
    };
    (validCoords(s.lat, s.lng) ? onMap : noCoords).push(m);
  });
  return { onMap, noCoords };
}
