// กราฟเส้นรายวันของเดือน (ตรรกะบริสุทธิ์: คำนวณค่า/สเกล/พิกัด ส่วน SVG วาดใน components/CalendarView)
import type { DayStat } from './daily';
import { formatValue, METRICS, type Metric, type MetricKey } from './metrics';

/** สีเส้นของแต่ละค่า: เลือกให้ต่างกันชัดเจนแม้เปิดพร้อมกันหลายเส้น (ไม่ใช้สีของการ์ดหน้ารายละเอียด เพราะฟ้า/ฟ้าอมเขียว/เขียวใกล้กันเกินไป) */
export const TREND_COLORS: Record<MetricKey, string> = {
  aqi: '#4f46e5',
  pm25: '#0ea5e9',
  pm10: '#16a34a',
  o3: '#ca8a04',
  co: '#db2777',
  no2: '#c026d3',
  so2: '#92400e',
  temp: '#f97316',
  hum: '#0f766e',
  wind: '#65a30d',
  press: '#6b7280',
};

/** ลายเส้น (stroke-dasharray): ค่ามลพิษเส้นทึบ ส่วนสภาพอากาศแยกด้วยลายเส้นอีกชั้น (ความชื้นประ, ลมจุด, ความกดอากาศประ-จุด) ช่วยแยกเส้นที่สีใกล้กัน */
export const TREND_DASH: Record<MetricKey, string> = {
  aqi: '',
  pm25: '',
  pm10: '',
  o3: '',
  co: '',
  no2: '',
  so2: '',
  temp: '',
  hum: '7 4',
  wind: '1 5',
  press: '9 3 1 3',
};

export type TrendChart = {
  metric: Metric;
  color: string;
  dash: string;
  /** ค่ารายวัน index 0 = วันที่ 1 (null = ไม่มีข้อมูล) */
  values: Array<number | null>;
  min: number;
  max: number;
  avg: number;
  /** ช่วงแกนตั้ง */
  lo: number;
  hi: number;
};

export function daysInMonth(ym: string): number {
  const [y, m] = ym.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** กราฟของค่าหนึ่ง (null ถ้าเดือนนั้นไม่มีค่านี้เลย) AQI/มลพิษเริ่มแกนที่ 0, สภาพอากาศใช้ช่วงของค่าจริงเว้นขอบ */
export function trendFor(metric: Metric, month: string, days: DayStat[]): TrendChart | null {
  const n = daysInMonth(month);
  const values: Array<number | null> = Array.from({ length: n }, () => null);
  for (const d of days) {
    if (!d.day.startsWith(month + '-')) continue;
    const i = +d.day.slice(8) - 1;
    const v = d[metric.key];
    if (i >= 0 && i < n && v !== null) values[i] = v;
  }
  const have = values.filter((v): v is number => v !== null);
  if (!have.length) return null;
  const min = Math.min(...have);
  const max = Math.max(...have);
  const avg = have.reduce((a, b) => a + b, 0) / have.length;
  let lo: number;
  let hi: number;
  if (metric.kind === 'weather') {
    const pad = max > min ? (max - min) * 0.15 : Math.max(1, Math.abs(max) * 0.02);
    lo = min - pad;
    hi = max + pad;
  } else {
    lo = 0;
    hi = max > 0 ? max * 1.1 : 1;
  }
  return { metric, color: TREND_COLORS[metric.key], dash: TREND_DASH[metric.key], values, min, max, avg, lo, hi };
}

/** กราฟของทุกค่าที่เดือนนั้นมี ตามลำดับมาตรฐาน */
export function trendCharts(month: string, days: DayStat[], list: Metric[] = METRICS): TrendChart[] {
  return list.map((m) => trendFor(m, month, days)).filter((c): c is TrendChart => c !== null);
}

export type Box = { width: number; height: number; left: number; right: number; top: number; bottom: number };
export type TrendPoint = { day: number; x: number; y: number; v: number };
export type TrendLayout = {
  points: TrendPoint[];
  /** เส้นแยกเป็นช่วง ๆ (วันที่ไม่มีข้อมูลเป็นช่องว่าง ไม่ลากเส้นข้าม) */
  lines: string[];
  /** พื้นที่ใต้เส้นของแต่ละช่วงที่ยาวตั้งแต่ 2 วัน */
  areas: string[];
  /** ตำแหน่ง x ของวันที่ 1..n */
  xOf: (day: number) => number;
};

const r = (x: number) => Math.round(x * 10) / 10;

export function layoutTrend(chart: TrendChart, box: Box): TrendLayout {
  const n = chart.values.length;
  const w = box.width - box.left - box.right;
  const h = box.height - box.top - box.bottom;
  const xOf = (day: number) => box.left + (n > 1 ? ((day - 1) / (n - 1)) * w : w / 2);
  const span = chart.hi - chart.lo || 1;
  const yOf = (v: number) => box.top + h - ((v - chart.lo) / span) * h;
  const base = box.top + h;

  const points: TrendPoint[] = [];
  const runs: TrendPoint[][] = [];
  let cur: TrendPoint[] = [];
  chart.values.forEach((v, i) => {
    if (v === null) {
      if (cur.length) runs.push(cur);
      cur = [];
      return;
    }
    const p = { day: i + 1, x: r(xOf(i + 1)), y: r(yOf(v)), v };
    points.push(p);
    cur.push(p);
  });
  if (cur.length) runs.push(cur);

  const long = runs.filter((run) => run.length > 1);
  const lines = long.map((run) => run.map((p, i) => (i ? 'L' : 'M') + p.x + ' ' + p.y).join(' '));
  const areas = long.map((run) => run.map((p, i) => (i ? 'L' : 'M') + p.x + ' ' + p.y).join(' ') + ` L${run[run.length - 1].x} ${r(base)} L${run[0].x} ${r(base)} Z`);
  return { points, lines, areas, xOf };
}

/** ตัวเลขใต้หัวกราฟ: ต่ำสุด/เฉลี่ย/สูงสุด (เฉลี่ยเพิ่มทศนิยมอย่างน้อย 1 ตำแหน่ง) */
export function trendStats(chart: TrendChart): { min: string; avg: string; max: string } {
  const m = chart.metric;
  return {
    min: formatValue(m, chart.min),
    avg: formatValue({ ...m, dec: Math.max(m.dec, 1) }, chart.avg),
    max: formatValue(m, chart.max),
  };
}

/** วันที่ที่ใช้ทำเครื่องหมายแกน x: 1, 8, 15, 22, 29 (ไม่เกินจำนวนวันของเดือน) */
export function dayTicks(n: number): number[] {
  const out: number[] = [];
  for (let d = 1; d <= n; d += 7) out.push(d);
  return out;
}

const DEFAULT_ON: MetricKey[] = ['aqi', 'pm25', 'temp', 'hum'];

/** เส้นที่เปิดไว้ตั้งแต่แรกของกราฟรวม: AQI, PM2.5, อุณหภูมิ, ความชื้น เท่าที่มี (ถ้าไม่มีเลยเปิดเส้นแรกที่มี) */
export function defaultOn(keys: MetricKey[]): MetricKey[] {
  const on = DEFAULT_ON.filter((k) => keys.includes(k));
  return on.length ? on : keys.slice(0, 1);
}
