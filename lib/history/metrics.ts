// ค่าที่เลือกดูบนปฏิทิน: ชื่อ/หน่วย/ทศนิยม และสีของแต่ละวัน (ตรรกะบริสุทธิ์)
import { getAqiLevelIndex } from '../aqi-levels';
import type { LevelConfig } from '../config/types';
import { getPollutantStatus, type PollutantType } from '../tiers';
import type { DayStat } from './daily';

export type MetricKey = 'aqi' | 'pm25' | 'pm10' | 'o3' | 'co' | 'no2' | 'so2' | 'temp' | 'hum' | 'wind' | 'press';

export type Metric = {
  key: MetricKey;
  label: string;
  unit: string;
  dec: number;
  /** aqi = ตามระดับ AQI, pollutant = ตามเกณฑ์ของค่านั้น, weather = สีเดียวเข้มขึ้นตามค่า */
  kind: 'aqi' | 'pollutant' | 'weather';
  /** สีของสภาพอากาศ (ตรงกับการ์ดหน้ารายละเอียด) */
  hue?: string;
};

export const METRICS: Metric[] = [
  { key: 'aqi', label: 'AQI', unit: '', dec: 0, kind: 'aqi' },
  { key: 'pm25', label: 'PM2.5', unit: 'µg/m³', dec: 1, kind: 'pollutant' },
  { key: 'pm10', label: 'PM10', unit: 'µg/m³', dec: 1, kind: 'pollutant' },
  { key: 'o3', label: 'O₃', unit: 'ppb', dec: 1, kind: 'pollutant' },
  { key: 'co', label: 'CO', unit: 'ppm', dec: 2, kind: 'pollutant' },
  { key: 'no2', label: 'NO₂', unit: 'ppb', dec: 1, kind: 'pollutant' },
  { key: 'so2', label: 'SO₂', unit: 'ppb', dec: 1, kind: 'pollutant' },
  { key: 'temp', label: 'อุณหภูมิ', unit: '°C', dec: 1, kind: 'weather', hue: '#fb923c' },
  { key: 'hum', label: 'ความชื้น', unit: '%', dec: 0, kind: 'weather', hue: '#22d3ee' },
  { key: 'wind', label: 'แรงลม', unit: 'm/s', dec: 1, kind: 'weather', hue: '#34d399' },
  { key: 'press', label: 'ความกดอากาศ', unit: 'hPa', dec: 0, kind: 'weather', hue: '#a78bfa' },
];

/** ค่าที่หน้าปฏิทินแสดง: AQI กับ PM2.5 เท่านั้น */
export const CALENDAR_METRICS: Metric[] = METRICS.filter((m) => m.key === 'aqi' || m.key === 'pm25');

export function metricOf(key: MetricKey): Metric {
  return METRICS.find((m) => m.key === key)!;
}

export function parseMetric(s: string | null | undefined, list: Metric[] = METRICS): MetricKey {
  const m = list.find((x) => x.key === s);
  return m ? m.key : 'aqi';
}

/** ค่าที่เดือนนี้มีข้อมูลอย่างน้อยหนึ่งวัน (AQI แสดงเสมอ) ตามลำดับมาตรฐาน */
export function availableMetrics(days: DayStat[], list: Metric[] = METRICS): MetricKey[] {
  return list.filter((m) => m.key === 'aqi' || days.some((d) => d[m.key] !== null)).map((m) => m.key);
}

export function formatValue(m: Metric, v: number): string {
  return v.toFixed(m.dec);
}

export type PaintCtx = { levels: LevelConfig[]; min: number; max: number };
export type Paint = { background: string; color: string; label?: string };

const DARK = '#1a1a1a';
const WHITE = '#ffffff';

function rgba(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a.toFixed(2)})`;
}

const tintAlpha = (t: number) => 0.22 + 0.68 * t;

export function paintFor(m: Metric, v: number, ctx: PaintCtx): Paint | null {
  if (m.kind === 'aqi') {
    const lv = ctx.levels[getAqiLevelIndex(v, ctx.levels)];
    return { background: lv.color, color: lv.onColor, label: lv.text };
  }
  if (m.kind === 'pollutant') {
    // ระดับตามเกณฑ์ของค่านั้น แต่สีและชื่อระดับใช้ชุดเดียวกับ AQI (ความหมายเดียวกัน)
    const st = getPollutantStatus(m.key as PollutantType, v);
    if (st.level < 0) return null;
    const lv = levelFor(ctx.levels, st.level);
    if (lv) return { background: lv.color, color: lv.onColor, label: lv.text };
    return { background: st.color, color: st.color === '#F04646' ? WHITE : DARK, label: st.text };
  }
  const t = ctx.max > ctx.min ? (v - ctx.min) / (ctx.max - ctx.min) : 0.6;
  return { background: rgba(m.hue!, tintAlpha(t)), color: '#0f172a' };
}

// ระดับ AQI ที่ตรงกับลำดับระดับของค่ามลพิษ (0-4) ระดับที่ตั้งไว้น้อยกว่า 5 ใช้ระดับสุดท้าย
function levelFor(levels: LevelConfig[], i: number): LevelConfig | null {
  return levels.length ? levels[Math.min(i, levels.length - 1)] : null;
}

const SAMPLES: Partial<Record<MetricKey, number[]>> = {
  pm25: [1, 20, 30, 50, 100],
  pm10: [1, 60, 100, 150, 200],
  o3: [10, 40, 60, 100, 150],
  co: [1, 5, 8, 15, 40],
  no2: [10, 80, 150, 250, 400],
  so2: [10, 150, 250, 350, 500],
};

export function legendFor(m: Metric, ctx: PaintCtx): Array<{ color: string; label: string }> {
  if (m.kind === 'aqi') return ctx.levels.map((l) => ({ color: l.color, label: l.label }));
  if (m.kind === 'pollutant') {
    const out: Array<{ color: string; label: string }> = [];
    for (const v of SAMPLES[m.key] ?? []) {
      const st = getPollutantStatus(m.key as PollutantType, v);
      const lv = levelFor(ctx.levels, st.level);
      const item = lv ? { color: lv.color, label: lv.label } : { color: st.color, label: st.text };
      if (!out.some((o) => o.label === item.label)) out.push(item);
    }
    return out;
  }
  const unit = m.unit ? ' ' + m.unit : '';
  return [
    { color: rgba(m.hue!, tintAlpha(0)), label: 'ต่ำสุด ' + formatValue({ ...m, dec: Math.max(m.dec, 1) }, ctx.min) + unit },
    { color: rgba(m.hue!, tintAlpha(1)), label: 'สูงสุด ' + formatValue({ ...m, dec: Math.max(m.dec, 1) }, ctx.max) + unit },
  ];
}
