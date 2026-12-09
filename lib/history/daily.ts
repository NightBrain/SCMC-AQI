// คำนวณค่ารายวันของแต่ละสถานีจากข้อมูลรายชั่วโมง/รายวันที่ต้นทางส่งมา (ตรรกะบริสุทธิ์ ไม่แตะเครือข่ายหรือฐานข้อมูล)
// วันที่ทั้งหมดเป็นเวลาไทย (ต้นทาง CMU และ air4thai ส่งเวลาไทยมาอยู่แล้ว)

export type DayStat = {
  /** YYYY-MM-DD (เวลาไทย) */
  day: string;
  aqi: number | null;
  pm25: number | null;
  pm10: number | null;
  o3: number | null;
  co: number | null;
  no2: number | null;
  so2: number | null;
  temp: number | null;
  hum: number | null;
  /** ความเร็วลม m/s */
  wind: number | null;
  /** ความกดอากาศ hPa */
  press: number | null;
  /** จำนวนชั่วโมงที่มี PM2.5 (ข้อมูลรายวันจากต้นทางนับเป็น 24) ใช้ตัดสินว่าแถวไหนครบกว่าเมื่อบันทึกซ้ำ */
  n: number;
};

export const FIELDS = ['pm25', 'pm10', 'o3', 'co', 'no2', 'so2', 'temp', 'hum', 'wind', 'press'] as const;
type Field = (typeof FIELDS)[number];

// key ในข้อมูลต้นทาง (รูปแบบ CMU) ของแต่ละช่อง: ตัวแรกที่มีค่าใช้ได้ชนะ
const SOURCE_KEYS: Record<Field, string[]> = {
  pm25: ['pm25'],
  pm10: ['pm10'],
  o3: ['o3'],
  co: ['co'],
  no2: ['no2'],
  so2: ['so2'],
  temp: ['temp'],
  hum: ['hum'],
  wind: ['wind_speed', 'ws'],
  press: ['press', 'pressure'],
};
const readField = (r: Row, f: Field): number | null => {
  for (const k of SOURCE_KEYS[f]) {
    const v = val(r[k]);
    if (v !== null) return v;
  }
  return null;
};

// ช่วง PM2.5 เฉลี่ย 24 ชม. (µg/m³) -> AQI ตามเกณฑ์กรมควบคุมมลพิษ (ปรับปรุง 2566)
const SEGMENTS: Array<[number, number, number, number]> = [
  [0, 15, 0, 25],
  [15.1, 25, 26, 50],
  [25.1, 37.5, 51, 100],
  [37.6, 75, 101, 200],
];

/** AQI จาก PM2.5 เฉลี่ย 24 ชม. (ประมาณค่าเชิงเส้นในแต่ละช่วง; เกิน 75 เป็นค่าประมาณเพราะนับเป็นระดับสุดท้ายอยู่แล้ว) */
export function aqiFromPm25(pm: number): number | null {
  if (!Number.isFinite(pm) || pm < 0) return null;
  for (const [c0, c1, i0, i1] of SEGMENTS) {
    if (pm <= c1) return Math.round(i0 + ((Math.max(pm, c0) - c0) / (c1 - c0)) * (i1 - i0));
  }
  return Math.min(500, Math.round(201 + (pm - 75.1) * 1.33));
}

const TS_RE = /^(\d\d)\/(\d\d)\/(\d{4})(?: (\d\d:\d\d(?::\d\d)?))?$/;

/** "dd/mm/yyyy" หรือ "dd/mm/yyyy HH:MM:SS" -> "YYYY-MM-DD" (วันที่ไม่มีจริง/รูปแบบอื่น = null) */
export function parseDay(ts: unknown): string | null {
  const m = TS_RE.exec(typeof ts === 'string' ? ts.trim() : '');
  if (!m) return null;
  const [, dd, mm, yyyy] = m;
  const d = new Date(Date.UTC(+yyyy, +mm - 1, +dd));
  if (d.getUTCFullYear() !== +yyyy || d.getUTCMonth() !== +mm - 1 || d.getUTCDate() !== +dd) return null;
  return `${yyyy}-${mm}-${dd}`;
}

// ค่าที่ใช้ได้: ตัวเลขไม่ติดลบ ("-", ว่าง, -1 ของ air4thai = ไม่มีค่า)
function val(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : parseFloat(String(v));
  return Number.isFinite(n) && n >= 0 ? n : null;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

type Row = Record<string, unknown>;

/**
 * รวมแถวข้อมูลที่ต้นทางส่งมา (รายชั่วโมง หรือรายวัน) เป็นค่ารายวัน เรียงวันเก่า -> ใหม่
 * - ค่าเฉลี่ยของแต่ละตัวชี้วัดข้ามค่าที่ไม่มี (ไม่นับเป็นศูนย์)
 * - AQI: ข้อมูลรายวันจากต้นทาง (ไม่มีเวลา) ใช้ AQI ทางการของต้นทาง ถ้าไม่มีหรือเป็นรายชั่วโมง คิดจาก PM2.5 เฉลี่ย
 * - เวลาซ้ำกัน นับครั้งเดียว (ตัวหลังชนะ)
 */
export function dailyFromReadings(rows: Row[]): DayStat[] {
  const byTime = new Map<string, Row>();
  for (const r of rows) {
    const ts = typeof r.timestamp === 'string' ? r.timestamp.trim() : '';
    if (parseDay(ts)) byTime.set(ts, r);
  }
  const groups = new Map<string, Array<{ ts: string; r: Row }>>();
  for (const [ts, r] of byTime) {
    const day = parseDay(ts)!;
    const g = groups.get(day);
    if (g) g.push({ ts, r });
    else groups.set(day, [{ ts, r }]);
  }
  const out: DayStat[] = [];
  for (const day of [...groups.keys()].sort()) {
    const g = groups.get(day)!;
    const stat: DayStat = { day, aqi: null, pm25: null, pm10: null, o3: null, co: null, no2: null, so2: null, temp: null, hum: null, wind: null, press: null, n: 0 };
    for (const f of FIELDS) {
      const vs = g.map((x) => readField(x.r, f)).filter((v): v is number => v !== null);
      stat[f as Field] = vs.length ? round2(vs.reduce((a, b) => a + b, 0) / vs.length) : null;
    }
    const dailyOnly = g.length === 1 && !/\d\d:\d\d/.test(g[0].ts);
    stat.n = dailyOnly ? 24 : g.filter((x) => readField(x.r, 'pm25') !== null).length;
    const official = dailyOnly ? val(g[0].r.aqi) : null;
    stat.aqi = official !== null ? Math.round(official) : stat.pm25 !== null ? aqiFromPm25(stat.pm25) : null;
    if (FIELDS.every((f) => stat[f as Field] === null) && stat.aqi === null) continue;
    out.push(stat);
  }
  return out;
}

// ชื่อตัวชี้วัดของ air4thai -> key แบบ CMU (ใช้ร่วมกับ dailyFromReadings)
export const AIR4THAI_PARAMS: Array<[string, string]> = [
  ['PM25', 'pm25'],
  ['PM10', 'pm10'],
  ['O3', 'o3'],
  ['CO', 'co'],
  ['NO2', 'no2'],
  ['SO2', 'so2'],
  ['WS', 'wind_speed'],
  ['TEMP', 'temp'],
  ['RH', 'hum'],
  ['BP', 'press'],
];

/**
 * getHistoryData.php ของ air4thai (type=hr) -> แถวรายชั่วโมงแบบเดียวกับ CMU เฉพาะค่าที่มี (แถวที่ไม่มีค่าเลยถูกข้าม)
 * { result:"OK", stations:[{ data:[{ DATETIMEDATA:"2026-12-07 00:00:00", PM25:21.8, PM10:40, … }] }] }
 */
export function rowsFromAir4ThaiHistory(json: unknown): Row[] {
  const st = (json as { stations?: unknown } | null)?.stations;
  const data = Array.isArray(st) ? (st[0] as { data?: unknown } | undefined)?.data : null;
  if (!Array.isArray(data)) return [];
  const rows: Row[] = [];
  for (const d of data) {
    const o = (d ?? {}) as Record<string, unknown>;
    const m = /^(\d{4})-(\d\d)-(\d\d) (\d\d:\d\d:\d\d)/.exec(typeof o.DATETIMEDATA === 'string' ? o.DATETIMEDATA : '');
    if (!m) continue;
    const row: Row = { timestamp: `${m[3]}/${m[2]}/${m[1]} ${m[4]}` };
    // สถานีที่ไม่มีเซนเซอร์สภาพอากาศบางแห่งส่ง 0 มาแทนค่าว่าง: ความกดอากาศ 0 hPa ไม่มีจริง ทั้งกลุ่ม (อุณหภูมิ/ความชื้น/ลม/ความกดอากาศ) ถือว่าไม่มีค่า
    // และความชื้น 0% ก็เป็นไปไม่ได้ (ลม 0 m/s เป็นค่าจริงได้ จึงไม่ตัดเดี่ยว ๆ)
    const noWeather = o.BP === 0;
    let any = false;
    for (const [src, key] of AIR4THAI_PARAMS) {
      if (noWeather && (src === 'TEMP' || src === 'RH' || src === 'WS' || src === 'BP')) continue;
      if (src === 'RH' && o.RH === 0) continue;
      const v = val(o[src]);
      if (v !== null) {
        row[key] = v;
        any = true;
      }
    }
    if (any) rows.push(row);
  }
  return rows;
}
