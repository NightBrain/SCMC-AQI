// แหล่งข้อมูลของสถานี (ใช้ได้ทั้งฝั่ง server และฟอร์มหลังบ้าน จึงไม่ import อะไรที่ผูกกับ Node)
// ระบบแยกแหล่งจากโดเมนของ URL: air4thai.com = กรมควบคุมมลพิษ ที่เหลือ = รูปแบบเดียวกับ API ของ CMU

export const AIR4THAI_HOST = 'air4thai.com';

export type SourceKind = 'cmu' | 'air4thai';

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

/** แหล่งที่ฟอร์มควรเลือกให้สถานีนี้: air4thai เฉพาะเมื่อมีรหัสสถานีให้แก้ได้ ที่เหลือแสดงเป็น URL ตรง ๆ */
export function sourceKindOf(url: string | undefined): SourceKind {
  return url && isAir4Thai(url) && air4thaiStationId(url) ? 'air4thai' : 'cmu';
}

export type SourceInfo = { kind: SourceKind; /** ชื่อที่แสดงในตาราง */ label: string; /** โฮสต์ของ URL (ว่างถ้า URL อ่านไม่ได้) */ host: string };

/** ชื่อแหล่งข้อมูลสำหรับแสดงในหลังบ้าน: air4thai / CMU (โดเมน cmu.ac.th) / API รูปแบบ CMU ของโฮสต์อื่น */
export function sourceInfo(url: string): SourceInfo {
  let host = '';
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    /* URL อ่านไม่ได้: host ว่าง */
  }
  if (isAir4Thai(url)) return { kind: 'air4thai', label: 'air4thai · กรมควบคุมมลพิษ', host };
  const cmu = host === 'cmu.ac.th' || host.endsWith('.cmu.ac.th');
  return { kind: 'cmu', label: cmu ? 'CMU' : 'API รูปแบบ CMU', host };
}
