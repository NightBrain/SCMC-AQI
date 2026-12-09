// หาสถานีที่ใกล้ตำแหน่งผู้ดูที่สุด (ใช้ทั้งฝั่งหน้าเว็บและเทสต์) ไม่ใช้ API ภายนอก
// เขียนแบบ ES5 (var, ไม่มี const/let/arrow) เพราะถูก bundle เข้าสคริปต์หน้าเว็บที่ build เป็น ES5 (scripts/build-legacy.mjs)

/** ไกลกว่านี้ไม่ถือว่า "ใกล้": คงสถานีหลักไว้แล้วบอกระยะทางแทน */
export var NEAR_LIMIT_KM = 50;

var EARTH_KM = 6371;

function rad(d: number): number {
  return (d * Math.PI) / 180;
}

/** ระยะทางบนผิวโลก (กม.) แบบ haversine */
export function distanceKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  var dLat = rad(bLat - aLat);
  var dLng = rad(bLng - aLng);
  var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** สถานีที่ใกล้ที่สุด (ข้ามสถานีที่ไม่มีพิกัด) null = ไม่มีสถานีที่มีพิกัดเลย */
export function nearestStation<T extends { lat: number | null; lng: number | null }>(lat: number, lng: number, list: T[]): { station: T; km: number } | null {
  var best: { station: T; km: number } | null = null;
  for (var i = 0; i < list.length; i++) {
    var s = list[i];
    if (s.lat === null || s.lng === null || !isFinite(s.lat) || !isFinite(s.lng)) continue;
    var km = distanceKm(lat, lng, s.lat, s.lng);
    if (!best || km < best.km) best = { station: s, km: km };
  }
  return best;
}

/** แสดงระยะทาง: ต่ำกว่า 10 กม. ทศนิยม 1 ตำแหน่ง ไม่งั้นปัดเป็นจำนวนเต็ม */
export function formatKm(km: number): string {
  return km < 10 ? String(Math.round(km * 10) / 10) : String(Math.round(km));
}
