// แหล่งข้อมูลของสถานี (ใช้ได้ทั้งฝั่ง server และฟอร์มหลังบ้าน จึงไม่ import อะไรที่ผูกกับ Node)
// ระบบแยกแหล่งจากโดเมนของ URL: air4thai.com = กรมควบคุมมลพิษ, api.airvisual.com = IQAir ที่เหลือ = รูปแบบเดียวกับ API ของ CMU

export const AIR4THAI_HOST = 'air4thai.com';
export const IQAIR_HOST = 'api.airvisual.com';

export type SourceKind = 'cmu' | 'air4thai' | 'iqair';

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

/** ต้นทางเป็นของ IQAir (AirVisual API) หรือไม่ ดูจากชื่อโฮสต์ของ URL (API key ไม่เก็บใน URL: ระบบเติมให้ตอนดึงข้อมูล) */
export function isIqAir(url: string): boolean {
  try {
    return new URL(url).hostname.toLowerCase() === IQAIR_HOST;
  } catch {
    return false;
  }
}

export type IqAirLocation = { city: string; state: string; country: string };

const LOC_PART = /^[^\u0000-\u001f<>"'`\\]{1,60}$/;

/** URL ข้อมูลระดับเมืองของ IQAir จากชื่อเมือง/รัฐ(จังหวัด)/ประเทศ (ชื่อภาษาอังกฤษตามที่ IQAir ใช้) ข้อมูลไม่ครบหรือแปลกปลอม = null */
export function iqairCityUrl(loc: IqAirLocation): string | null {
  const city = loc.city.trim();
  const state = loc.state.trim();
  const country = loc.country.trim();
  if (![city, state, country].every((v) => LOC_PART.test(v))) return null;
  const q = new URLSearchParams({ city, state, country });
  return `https://${IQAIR_HOST}/v2/city?${q.toString().replace(/\+/g, '%20')}`;
}

/** ชื่อเมือง/รัฐ/ประเทศจาก URL แบบ /v2/city?city=…&state=…&country=… (ไม่ใช่แบบนี้ = null) */
export function iqairLocationFromUrl(url: string): IqAirLocation | null {
  try {
    const u = new URL(url);
    if (u.hostname.toLowerCase() !== IQAIR_HOST || u.pathname !== '/v2/city') return null;
    const loc = { city: u.searchParams.get('city') ?? '', state: u.searchParams.get('state') ?? '', country: u.searchParams.get('country') ?? '' };
    return iqairCityUrl(loc) ? loc : null;
  } catch {
    return null;
  }
}

/** URL ของ IQAir มี API key ติดมาด้วยหรือไม่ (ห้ามเก็บ key ลงในรายการสถานี) */
export function iqairUrlHasKey(url: string): boolean {
  try {
    const u = new URL(url);
    return u.hostname.toLowerCase() === IQAIR_HOST && [...u.searchParams.keys()].some((k) => k.toLowerCase() === 'key');
  } catch {
    return false;
  }
}

/** แหล่งที่ฟอร์มควรเลือกให้สถานีนี้: air4thai / IQAir เฉพาะเมื่อมีค่า (รหัสสถานี / เมือง) ให้แก้ได้ ที่เหลือแสดงเป็น URL ตรง ๆ */
export function sourceKindOf(url: string | undefined): SourceKind {
  if (!url) return 'cmu';
  if (iqairLocationFromUrl(url)) return 'iqair';
  return isAir4Thai(url) && air4thaiStationId(url) ? 'air4thai' : 'cmu';
}

export type SourceInfo = { kind: SourceKind; /** ชื่อที่แสดงในตาราง */ label: string; /** โฮสต์ของ URL (ว่างถ้า URL อ่านไม่ได้) */ host: string };

/** ชื่อแหล่งข้อมูลสำหรับแสดงในหลังบ้าน: air4thai / IQAir / CMU (โดเมน cmu.ac.th) / API รูปแบบ CMU ของโฮสต์อื่น */
export function sourceInfo(url: string): SourceInfo {
  let host = '';
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    /* URL อ่านไม่ได้: host ว่าง */
  }
  if (isAir4Thai(url)) return { kind: 'air4thai', label: 'air4thai · กรมควบคุมมลพิษ', host };
  if (isIqAir(url)) return { kind: 'iqair', label: 'IQAir', host };
  const cmu = host === 'cmu.ac.th' || host.endsWith('.cmu.ac.th');
  return { kind: 'cmu', label: cmu ? 'CMU' : 'API รูปแบบ CMU', host };
}
