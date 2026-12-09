// ข้อความอธิบายค่าเฉลี่ย PM2.5 (ใช้ร่วมกันระหว่างแผนที่กับหน้าแรก) เขียนแบบ ES5 เพราะถูก bundle เข้า public/js/signage.js
/**
 * คำอธิบายค่าเฉลี่ย PM2.5 ใต้ตัวเลข ให้ตรงกับหน้ารายละเอียด: ค่าเฉลี่ย 24 ชม. เลื่อนไปทุกชั่วโมง นับถึงเวลาของข้อมูลล่าสุด
 * (air4thai รายชั่วโมงบอกเวลามาให้, CMU ใช้เวลาจาก timestamp) รายวันไม่มีเวลา
 */
export function avgNoteFor(timestamp: unknown, avgAt: unknown, avgNoneArg?: boolean): string {
  var avgNone = avgNoneArg === true;
  if (avgNone && typeof avgAt === 'string' && /^\d\d:\d\d$/.test(avgAt)) return 'ค่า ณ เวลา ' + avgAt + ' น. คงไว้ทั้งวัน (แหล่งนี้ไม่มีค่าเฉลี่ย 24 ชม.)';
  if (avgNone && typeof timestamp === 'string') {
    var n = /^\d\d\/\d\d\/\d{4} (\d\d:\d\d)/.exec(timestamp);
    return n ? 'ค่าปัจจุบัน ณ เวลา ' + n[1] + ' น. (แหล่งนี้ไม่มีค่าเฉลี่ย 24 ชม.)' : 'ค่าปัจจุบัน (แหล่งนี้ไม่มีค่าเฉลี่ย 24 ชม.)';
  }
  if (typeof avgAt === 'string' && /^\d\d:\d\d$/.test(avgAt)) return 'ค่าเฉลี่ยย้อนหลัง 24 ชม. ณ เวลา ' + avgAt + ' น.';
  if (typeof timestamp === 'string') {
    if (/^\d\d\/\d\d\/\d{4}$/.test(timestamp)) return 'ค่าเฉลี่ยรายวัน (24 ชม.)';
    var t = /^\d\d\/\d\d\/\d{4} (\d\d:\d\d)/.exec(timestamp);
    if (t) return 'ค่าเฉลี่ยย้อนหลัง 24 ชม. ณ เวลา ' + t[1] + ' น.';
  }
  return 'ค่าเฉลี่ยย้อนหลัง 24 ชม.';
}
