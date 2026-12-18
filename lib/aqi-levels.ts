// ตรรกะบริสุทธิ์ของหน้า signage
import type { LevelConfig } from './config/types';

export type AqiLevel = {
  max: number;
  color: string; // สีของระดับ (แถบสเกล + พื้นหลังด้านล่าง)
  ink: string; // สีตัวเลข AQI บนพื้นขาว (สีอ่อนอย่างเหลือง/ฟ้าต้องเข้มขึ้นให้อ่านออก)
  text: string; // ข้อความสถานะตัวใหญ่
  label: string; // ชื่อระดับบนแถบสเกล
  range: string; // ช่วงค่าบนแถบสเกล
  type: 'happy' | 'sad';
  textOnColor: string;
  /** หน้าตาของระดับ 0–4 (ดู LevelConfig.face) */
  face: number;
};

// เกณฑ์ AQI ของประเทศไทย (กรมควบคุมมลพิษ) 5 ระดับ สีตามเว็บ Air4Thai (air4thai.pcd.go.th)
export var AQI_LEVELS: AqiLevel[] = [
  { max: 25, color: '#3BCCFF', ink: '#0099CC', text: 'คุณภาพอากาศดีมาก', label: 'ดีมาก', range: '0 - 25', type: 'happy', textOnColor: '#1a1a1a', face: 0 },
  { max: 50, color: '#92D050', ink: '#5A9A1E', text: 'คุณภาพอากาศดี', label: 'ดี', range: '26 - 50', type: 'happy', textOnColor: '#1a1a1a', face: 1 },
  { max: 100, color: '#FFFF00', ink: '#B8A200', text: 'คุณภาพอากาศปานกลาง', label: 'ปานกลาง', range: '51 - 100', type: 'happy', textOnColor: '#1a1a1a', face: 2 },
  { max: 200, color: '#FFA200', ink: '#E08A00', text: 'คุณภาพอากาศเริ่มมีผลกระทบต่อสุขภาพ', label: 'เริ่มมีผลกระทบต่อสุขภาพ', range: '101 - 200', type: 'sad', textOnColor: '#1a1a1a', face: 3 },
  { max: 300, color: '#F04646', ink: '#E03030', text: 'คุณภาพอากาศมีผลกระทบต่อสุขภาพ', label: 'มีผลกระทบต่อสุขภาพ', range: '201 ขึ้นไป', type: 'sad', textOnColor: 'white', face: 4 },
];

export function getAqiLevelIndex(aqi: number, levels?: Array<{ max: number }>): number {
  var lv = levels || AQI_LEVELS;
  for (var i = 0; i < lv.length - 1; i++) {
    if (aqi <= lv[i].max) return i;
  }
  return lv.length - 1;
}

// ข้อความช่วงค่าบนแถบสเกล คิดจากค่าสูงสุดของแต่ละระดับ เช่น "0 - 25", "26 - 50", "201 ขึ้นไป"
export function rangeText(maxes: number[], i: number): string {
  var lo = i === 0 ? 0 : maxes[i - 1] + 1;
  return i === maxes.length - 1 ? lo + ' ขึ้นไป' : lo + ' - ' + maxes[i];
}

// ระดับจากหลังบ้าน (LevelConfig) -> รูปแบบที่หน้า signage ใช้ (หน้าตา 0-2 = หน้ายิ้ม, 3 ขึ้นไป = หน้าเศร้า)
export function levelsFromConfig(cfg: LevelConfig[]): AqiLevel[] {
  var maxes = cfg.map(function (l) { return l.max; });
  return cfg.map(function (l, i) {
    return {
      max: l.max,
      color: l.color,
      ink: l.ink,
      text: l.text,
      label: l.label,
      range: rangeText(maxes, i),
      type: l.face <= 2 ? 'happy' : 'sad',
      textOnColor: l.onColor,
      face: l.face,
    } as AqiLevel;
  });
}

// ค่าเริ่มต้นสำหรับหลังบ้าน = เกณฑ์ทางการด้านบน
export function levelsToConfig(levels: AqiLevel[]): LevelConfig[] {
  return levels.map(function (l, i) {
    return {
      id: 'l' + (i + 1),
      face: l.face,
      max: l.max,
      color: l.color,
      ink: l.ink,
      onColor: l.textOnColor === 'white' ? '#FFFFFF' : l.textOnColor.toUpperCase(),
      text: l.text,
      label: l.label,
    };
  });
}

// สีของอุณหภูมิ (°C) แยกจากสีของ AQI
export function getTempColor(t: number): string {
  if (isNaN(t)) return '#95a5a6';
  if (t < 20) return '#2D8CFF'; // เย็น
  if (t < 28) return '#00B050'; // สบาย
  if (t < 33) return '#F29900'; // อุ่น/ร้อน
  if (t < 38) return '#FF5A00'; // ร้อนมาก
  return '#E00000'; // ร้อนจัด
}

export var CACHE_TTL = 10 * 60 * 1000; // เช็คค่าใหม่ทุก 10 นาที
export var RETRY_MS = 60 * 1000; // ดึงไม่สำเร็จ ลองใหม่ทุก 1 นาที
export var WAIT_MS = 20 * 1000; // รอข้อมูลชั่วโมงใหม่ เช็คทุก 20 วินาที
export var START_MS = 5 * 60 * 1000; // เริ่มเช็คชั่วโมงใหม่ที่ hh:05:00 (CMU ปล่อยค่าราว hh:03)
export var HOUR_MS = 60 * 60 * 1000;
export var TZ_MS = 7 * HOUR_MS; // timestamp จาก API เป็นเวลาไทย (UTC+7)
export var FAST_WINDOW_MS = 20 * 60 * 1000; // ช่วงต้นชั่วโมงที่ถี่ขึ้นเพื่อรอข้อมูลใหม่

// "dd/mm/yyyy HH:MM:SS" (เวลาไทย) -> epoch ms
export function tsToEpoch(ts: string): number {
  var m = /^(\d\d)\/(\d\d)\/(\d{4}) (\d\d):(\d\d):(\d\d)/.exec(ts || '');
  return m ? Date.UTC(+m[3], +m[2] - 1, +m[1], +m[4] - 7, +m[5], +m[6]) : NaN;
}

// ข้อมูลออกทุกต้นชั่วโมง: นัดเช็คที่ hh:05:00 แล้วถ้าข้อมูลยังเป็นของชั่วโมงก่อนให้เช็คทุก 20 วินาทีจนกว่าจะมาใหม่
export function nextDelay(ts: string, nowMs?: number): number {
  var now = nowMs === undefined ? Date.now() : nowMs;
  var hourStart = Math.floor((now + TZ_MS) / HOUR_MS) * HOUR_MS - TZ_MS;
  var since = now - hourStart;
  if (since < FAST_WINDOW_MS && tsToEpoch(ts) < hourStart) return Math.max(WAIT_MS, START_MS - since);
  return Math.min(CACHE_TTL, hourStart + HOUR_MS + START_MS - now);
}
