// แหล่งข้อมูลของสถานี (ใช้ได้ทั้งฝั่ง server และฟอร์มหลังบ้าน จึงไม่ import อะไรที่ผูกกับ Node)
// ระบบแยกแหล่งจากโดเมนของ URL: air4thai.com = กรมควบคุมมลพิษ, api.waqi.info = WAQI, api.openaq.org = OpenAQ ที่เหลือ = รูปแบบเดียวกับ API ของ CMU

export const AIR4THAI_HOST = 'air4thai.com';
export const WAQI_HOST = 'api.waqi.info';
export const OPENAQ_HOST = 'api.openaq.org';

export type SourceKind = 'cmu' | 'air4thai' | 'waqi' | 'openaq';

/** ต้นทางเป็นของ air4thai (กรมควบคุมมลพิษ) หรือไม่ ดูจากชื่อโฮสต์ของ URL */
export function isAir4Thai(url: string): boolean {
  try {
    const h = new URL(url).hostname.toLowerCase();
    return h === AIR4THAI_HOST || h.endsWith('.' + AIR4THAI_HOST);
  } catch {
    return false;
  }
}

const STATION_ID = /^[0-9A-Za-z]{1,12}$/;

export function validAir4ThaiId(id: string): boolean {
  return STATION_ID.test(id);
}

/** รหัสสถานีจาก URL แบบ getStationData.php?stationID=68t (ไม่มี = null) */
export function air4thaiStationId(url: string): string | null {
  try {
    const id = new URL(url).searchParams.get('stationID');
    return id && STATION_ID.test(id) ? id : null;
  } catch {
    return null;
  }
}

/** URL ข้อมูลรายสถานีของ air4thai จากรหัสสถานี (รหัสไม่ถูกต้อง = null) */
export function air4thaiStationUrl(id: string): string | null {
  const v = id.trim();
  return STATION_ID.test(v) ? `https://${AIR4THAI_HOST}/forweb/getStationData.php?stationID=${v}` : null;
}

// WAQI (World Air Quality Index): URL รายสถานี https://api.waqi.info/feed/@<uid>/ (token ไม่เก็บใน URL: ระบบเติมให้ตอนดึงข้อมูล)
const NUM_ID = /^[0-9]{1,9}$/;

function hostIs(url: string, host: string): boolean {
  try {
    return new URL(url).hostname.toLowerCase() === host;
  } catch {
    return false;
  }
}

export function isWaqi(url: string): boolean {
  return hostIs(url, WAQI_HOST);
}

// รหัสสถานี WAQI: ตัวเลข (สถานีทั่วไป) หรือ A + ตัวเลข (เซ็นเซอร์ในเครือข่ายของ WAQI เช่น GAIA: @A99496)
const WAQI_ID = /^A?[0-9]{1,9}$/;

/** รหัสสถานี (uid) ของ WAQI จาก URL แบบ /feed/@12345/ หรือ /feed/@A12345/ (ไม่ใช่แบบนี้ = null) */
export function waqiStationId(url: string): string | null {
  try {
    const u = new URL(url);
    const m = u.hostname.toLowerCase() === WAQI_HOST ? /^\/feed\/@(A?[0-9]{1,9})\/?$/.exec(u.pathname) : null;
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

/** URL ข้อมูลรายสถานีของ WAQI จากรหัสสถานี (ตัวเลข 1–9 หลัก มี A นำหน้าได้ ไม่ถูกต้อง = null) */
export function waqiStationUrl(id: string): string | null {
  const v = id.trim().replace(/^@/, '').replace(/^a/, 'A');
  return WAQI_ID.test(v) ? `https://${WAQI_HOST}/feed/@${v}/` : null;
}

// OpenAQ v3: URL รายสถานี https://api.openaq.org/v3/locations/<id>/latest (API key ส่งทาง header ไม่เก็บใน URL)
export function isOpenAq(url: string): boolean {
  return hostIs(url, OPENAQ_HOST);
}

/** รหัสสถานี (location id) ของ OpenAQ จาก URL แบบ /v3/locations/12345/latest (ไม่ใช่แบบนี้ = null) */
export function openaqLocationId(url: string): string | null {
  try {
    const u = new URL(url);
    const m = u.hostname.toLowerCase() === OPENAQ_HOST ? /^\/v3\/locations\/([0-9]{1,9})\/latest\/?$/.exec(u.pathname) : null;
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

/** URL ข้อมูลล่าสุดของสถานี OpenAQ จากรหัสสถานี (ไม่ถูกต้อง = null) */
export function openaqLocationUrl(id: string): string | null {
  const v = id.trim();
  return NUM_ID.test(v) ? `https://${OPENAQ_HOST}/v3/locations/${v}/latest` : null;
}

/** URL ของ WAQI / OpenAQ มี key/token ติดมาด้วยหรือไม่ (ห้ามเก็บกุญแจลงในรายการสถานี) */
export function sourceUrlHasSecret(url: string): boolean {
  try {
    const u = new URL(url);
    const h = u.hostname.toLowerCase();
    return (h === WAQI_HOST || h === OPENAQ_HOST) && [...u.searchParams.keys()].some((k) => /^(token|key|api[_-]?key|x-api-key)$/i.test(k));
  } catch {
    return false;
  }
}

/** แหล่งที่ฟอร์มควรเลือกให้สถานีนี้: air4thai / WAQI / OpenAQ เฉพาะเมื่อมีรหัสสถานีให้แก้ได้ ที่เหลือแสดงเป็น URL ตรง ๆ */
export function sourceKindOf(url: string | undefined): SourceKind {
  if (!url) return 'cmu';
  if (waqiStationId(url)) return 'waqi';
  if (openaqLocationId(url)) return 'openaq';
  return isAir4Thai(url) && air4thaiStationId(url) ? 'air4thai' : 'cmu';
}

export type SourceInfo = { kind: SourceKind; /** ชื่อที่แสดงในตาราง */ label: string; /** โฮสต์ของ URL (ว่างถ้า URL อ่านไม่ได้) */ host: string };

/** ชื่อแหล่งข้อมูลสำหรับแสดงในหลังบ้าน: air4thai / WAQI / OpenAQ / CMU (โดเมน cmu.ac.th) / API รูปแบบ CMU ของโฮสต์อื่น */
export function sourceInfo(url: string): SourceInfo {
  let host = '';
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    /* URL อ่านไม่ได้: host ว่าง */
  }
  if (isAir4Thai(url)) return { kind: 'air4thai', label: 'air4thai · กรมควบคุมมลพิษ', host };
  if (isWaqi(url)) return { kind: 'waqi', label: 'WAQI', host };
  if (isOpenAq(url)) return { kind: 'openaq', label: 'OpenAQ', host };
  const cmu = host === 'cmu.ac.th' || host.endsWith('.cmu.ac.th');
  return { kind: 'cmu', label: cmu ? 'CMU' : 'API รูปแบบ CMU', host };
}
