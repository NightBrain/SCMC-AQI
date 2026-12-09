// แปลงข้อมูลจากต้นทางอื่นให้เป็นรูปแบบเดียวกับ API ของ CMU ({ status, data: { aqi, pm25, … history } })
// ค่าที่ต้นทางไม่มีใส่ '-' (หน้าเว็บแสดงเป็น --) ไม่เดาและไม่ใส่ค่าแทน
import https from 'node:https';
import tls from 'node:tls';
import type { AirData, AirPayload } from './air-server';
import { LETSENCRYPT_ROOT_YR_PEM, LETSENCRYPT_YR1_PEM } from './certs/letsencrypt-yr';
import { avgAtSeven, withHeldAvg } from './air-window';
import type { SourceDetail } from './source-util';
import { air4thaiStationId, isAir4Thai, isOpenAq, isWaqi } from './station-source';
import { AIR4THAI_PARAMS, aqiFromPm25, rowsFromAir4ThaiHistory } from './history/daily';

export { isAir4Thai, air4thaiStationId };

// air4thai ใช้ "-1" แทนค่าที่ไม่มี: ค่าติดลบหรืออ่านเป็นตัวเลขไม่ได้ = ไม่มีค่า
function num(v: unknown): number | '-' {
  if (v === null || v === undefined || v === '') return '-';
  const n = typeof v === 'number' ? v : parseFloat(String(v));
  return Number.isFinite(n) && n >= 0 ? n : '-';
}

// "2026-12-08" -> "08/12/2026" (ข้อมูลรายวันไม่มีเวลา จึงไม่ใส่เวลาให้ดูเหมือนข้อมูลรายชั่วโมง)
function thaiDate(d: unknown): string | null {
  const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(typeof d === 'string' ? d : '');
  return m ? m[3] + '/' + m[2] + '/' + m[1] : null;
}

/**
 * getStationData.php?stationID=… ของ air4thai: array รายวัน (ใหม่สุดก่อน)
 * [{ DATETIMEDATA:"2026-12-08", AQI, PM25, PM10, CO, O3, SO2, NO2 }, …]
 * ได้ null ถ้ารูปแบบไม่ตรง
 */
export function adaptAir4Thai(json: unknown): AirPayload | null {
  if (!Array.isArray(json)) return null;
  const days = json
    .map((r) => {
      const o = (r ?? {}) as Record<string, unknown>;
      const key = typeof o.DATETIMEDATA === 'string' ? o.DATETIMEDATA : '';
      const timestamp = thaiDate(key);
      if (!timestamp) return null;
      return {
        key,
        row: {
          timestamp,
          aqi: num(o.AQI),
          pm25: num(o.PM25),
          pm10: num(o.PM10),
          o3: num(o.O3),
          co: num(o.CO),
          no2: num(o.NO2),
          so2: num(o.SO2),
          temp: '-',
          hum: '-',
          wind_speed: '-',
          wind_dir: '-',
          press: '-',
        },
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)); // เก่า -> ใหม่ (กราฟเรียงตามนี้)
  if (!days.length) return null;
  const latest = days[days.length - 1].row;
  const data: AirData = {
    ...latest,
    // ค่ารายวันคือค่าเฉลี่ย 24 ชม. อยู่แล้ว
    pm25Avg24h: latest.pm25,
    history: days.map((d) => d.row),
  };
  return { status: 'success', data };
}

const HOURLY_KEYS = ['pm25', 'pm10', 'o3', 'co', 'no2', 'so2', 'temp', 'hum', 'wind_speed', 'press'];

/** วันก่อนหน้าของ YYYY-MM-DD */
function prevDay(d: string): string {
  const [y, m, day] = d.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, day - 1)).toISOString().slice(0, 10);
}

/** getHistoryData.php ขอ 2 วันก่อน-วันนี้ (เวลาไทย) ทุกตัวชี้วัด รายชั่วโมง: พอสำหรับกราฟ 24 ชม. และค่าเฉลี่ยรอบ 07:00 ล่าสุดแม้ตอนยังไม่ถึง 07:00 ของวันนี้ */
export function air4thaiHourlyUrl(stationId: string, today: string): string {
  const params = AIR4THAI_PARAMS.map(([p]) => p).join(',');
  return `https://air4thai.com/forweb/getHistoryData.php?stationID=${encodeURIComponent(stationId)}&param=${params}&type=hr&sdate=${prevDay(prevDay(today))}&edate=${today}&stime=00&etime=23`;
}

/**
 * ข้อมูลรายชั่วโมงของ air4thai -> รูปแบบเดียวกับ CMU (ค่าปัจจุบัน + history 24 ชั่วโมงล่าสุด; ค่าที่ไม่มี = '-')
 * ค่าปัจจุบัน = ชั่วโมงล่าสุดที่มี PM2.5; PM2.5 เฉลี่ย 24 ชม. และ AQI = ค่าเฉลี่ยของรอบ 07:00 ล่าสุด (08:00 เมื่อวาน–07:00 วันนี้)
 * คงเดิมทั้งวันจนถึง 07:00 วันถัดไป ตามเกณฑ์กรมควบคุมมลพิษ ถ้าข้อมูลรอบนั้นไม่พอ (<18 ชม.) ใช้เฉลี่ย 24 ชม. ล่าสุดแทน
 * ได้ null ถ้าไม่มีแถวที่ใช้ได้ (ให้ถอยไปใช้ข้อมูลรายวัน)
 */
export function adaptAir4ThaiHourly(json: unknown): AirPayload | null {
  const all = rowsFromAir4ThaiHistory(json).filter((r) => typeof r.pm25 === 'number');
  const rows = all.slice(-24);
  if (!rows.length) return null;
  const full = rows.map((r) => {
    const out: Record<string, unknown> = { timestamp: r.timestamp, aqi: '-', wind_dir: '-' };
    for (const k of HOURLY_KEYS) out[k] = k in r ? r[k] : '-';
    return out;
  });
  const pms = rows.map((r) => r.pm25 as number);
  const avg = Math.round((pms.reduce((a, b) => a + b, 0) / pms.length) * 100) / 100;
  const aqi = aqiFromPm25(avg);
  const latest = full[full.length - 1];
  const at = /(\d\d:\d\d)/.exec(String(latest.timestamp));
  // pm25AvgAt: เวลาที่ค่าเฉลี่ย 24 ชม. นับถึง (หน้าเว็บใช้เขียนคำบรรยายใต้ตัวเลข)
  const rolling = { ...latest, aqi: aqi ?? '-', pm25Avg24h: avg, pm25AvgAt: at ? at[1] : undefined, history: full };
  const held = avgAtSeven(all as Array<{ timestamp?: unknown; pm25?: unknown }>, latest.timestamp);
  const data = (held ? withHeldAvg(rolling, held) : rolling) as unknown as AirData;
  return { status: 'success', data };
}

const MAX_BODY = 1024 * 1024;

/**
 * fetch สำหรับ air4thai.com: ใช้ใบรับรองมาตรฐานของ Node + ใบ intermediate (YR1 และ Root YR ที่ ISRG Root X1 เซ็นรับรอง) ที่เซิร์ฟเวอร์นั้นลืมส่ง
 * (ยังตรวจใบรับรองและชื่อโฮสต์เต็มรูปแบบ ไม่ได้ปิดการตรวจ และไม่มีผลกับต้นทางอื่น)
 * รองรับเฉพาะส่วนที่ createAirService ใช้: init.signal และ Response ที่อ่าน text() ได้
 */
export function air4thaiFetch(input: string | URL, init?: { signal?: AbortSignal | null }): Promise<Response> {
  return new Promise((resolve, reject) => {
    const req = https.get(
      input,
      { ca: [...tls.rootCertificates, LETSENCRYPT_YR1_PEM, LETSENCRYPT_ROOT_YR_PEM], headers: { accept: 'application/json' }, signal: init?.signal ?? undefined },
      (res) => {
        const chunks: Buffer[] = [];
        let size = 0;
        res.on('data', (c: Buffer) => {
          size += c.length;
          if (size > MAX_BODY) req.destroy(new Error('response too large'));
          else chunks.push(c);
        });
        res.on('end', () => {
          const status = res.statusCode ?? 502;
          const noBody = status < 200 || status === 204 || status === 205 || status === 304;
          resolve(new Response(noBody ? null : Buffer.concat(chunks), { status: noBody || status >= 200 ? status : 502 }));
        });
        res.on('error', reject);
      },
    );
    req.on('error', reject);
  });
}

const AIR4THAI_LIST_URL = 'https://air4thai.com/forweb/getAQI_JSON.php';

/** พิกัดสถานีจากรายชื่อสถานีของ air4thai: [{ stationID, lat:"18.5", long:"99.0", … }] (หาไม่เจอ = null) */
export function pickAir4ThaiCoords(json: unknown, stationId: string): { lat: number; lng: number } | null {
  const list = (json as { stations?: unknown } | null)?.stations;
  if (!Array.isArray(list)) return null;
  const st = list.find((x) => (x as { stationID?: unknown } | null)?.stationID === stationId) as { lat?: unknown; long?: unknown } | undefined;
  if (!st) return null;
  const lat = parseFloat(String(st.lat));
  const lng = parseFloat(String(st.long));
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}

/** ดึงพิกัดของสถานี air4thai ตาม URL (ใช้กรอกให้ในหลังบ้านเมื่อไม่ได้ระบุ) ล้มเหลวทุกกรณี = null */
export async function lookupAir4ThaiCoords(sourceUrl: string, timeoutMs = 8000): Promise<{ lat: number; lng: number } | null> {
  const id = isAir4Thai(sourceUrl) ? air4thaiStationId(sourceUrl) : null;
  if (!id) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await air4thaiFetch(AIR4THAI_LIST_URL, { signal: ctrl.signal });
    if (!res.ok) return null;
    return pickAir4ThaiCoords(JSON.parse(await res.text()), id);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** ที่มาของข้อมูลที่ต้องแสดงในหน้าสถานี (null = ไม่ต้องแสดง เช่น ข้อมูลของ CMU เอง) */
export type SourceCredit = { text: string; href: string };

export function sourceCredit(url: string, source?: SourceDetail): SourceCredit | null {
  // ชื่อสถานี/หน่วยงานเจ้าของข้อมูลจริง (ถ้ารู้) เช่น: สถานี "ประตูหน้า มช." · Chiang Mai Univ CCDC ผ่าน WAQI
  const station = source?.station ? 'สถานี "' + source.station + '" · ' : '';
  const via = (name: string) => (source?.org ? source.org + ' ผ่าน ' + name : name);
  if (isWaqi(url)) {
    return {
      text: 'ที่มาข้อมูล: ' + station + via('WAQI (waqi.info)') + ' · WAQI ส่งค่าเป็น AQI ระบบจึงประมาณ PM2.5 จากค่านั้น',
      href: source?.href ?? 'https://waqi.info',
    };
  }
  if (isOpenAq(url)) return { text: 'ที่มาข้อมูล: ' + station + via('OpenAQ (openaq.org)'), href: source?.href ?? 'https://openaq.org' };
  return isAir4Thai(url) ? { text: 'ที่มาข้อมูล: กรมควบคุมมลพิษ (air4thai.com)', href: 'https://air4thai.com' } : null;
}

/** เลือกตัวแปลงตามต้นทาง: CMU (หรือต้นทางที่ส่งรูปแบบเดียวกัน) ใช้ตรง ๆ ไม่ต้องแปลง */
export function normalizeUpstream(url: string, json: unknown): unknown {
  return isAir4Thai(url) ? adaptAir4Thai(json) : json;
}
