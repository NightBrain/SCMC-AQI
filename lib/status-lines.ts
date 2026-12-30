// เลือกว่าข้อความสถานะตัวใหญ่ (หน้า signage) ควรเป็นบรรทัดเดียวหรือสองบรรทัด และย่อเท่าไหร่ให้พอดีพื้นที่
// ใช้ใน lib/legacy (bundle เป็น ES5) จึงใช้เฉพาะ API เก่า
export type Size = { w: number; h: number };
export type Fit = { lines: string[]; scale: number };

// คำที่ขึ้นบรรทัดใหม่ข้างหน้าได้โดยไม่ตัดกลางคำ (ตัวตัดคำของเบราว์เซอร์ตัด "ผลกระทบ" เป็น ผลกระ|ทบ)
var BREAK_BEFORE = ['ต่อ', 'และ', 'หรือ'];

/** วิธีแบ่งเป็นสองบรรทัดที่อ่านแล้วไม่สะดุด: ที่ช่องว่าง หรือก่อนคำเชื่อม */
export function twoLineOptions(text: string): string[][] {
  var t = text.replace(/^\s+|\s+$/g, '');
  var out: string[][] = [];
  for (var i = 1; i < t.length; i++) {
    var ok = /\s/.test(t.charAt(i));
    // หลังช่องว่าง: นับไปแล้วที่ช่องว่างนั้น
    for (var k = 0; !ok && k < BREAK_BEFORE.length; k++) {
      ok = t.substr(i, BREAK_BEFORE[k].length) === BREAK_BEFORE[k] && !/\s/.test(t.charAt(i - 1));
    }
    if (!ok || t.substring(i - 3, i + 3) === 'ติดต่อ') continue;
    var rest = t.substring(i).replace(/^\s+/, '');
    out.push([t.substring(0, i), rest]);
    i = t.length - rest.length;
  }
  return out;
}

// อัตราย่อ (ไม่เกิน 1) ปัดลงทีละ 1%
export function scaleFor(box: Size, size: Size): number {
  if (!(box.w > 0 && box.h > 0 && size.w > 0 && size.h > 0)) return 1;
  return Math.min(1, Math.max(Math.floor(Math.min(box.w / size.w, box.h / size.h) * 100) / 100, 0.1));
}

/** เลือกแบบที่ตัวหนังสือใหญ่ที่สุด; measure คืนขนาดของบรรทัดเหล่านั้นที่ขนาดเต็ม ใช้สองบรรทัดเมื่อใหญ่ขึ้นเกิน 10% */
export function pickLines(text: string, box: Size, measure: (lines: string[]) => Size): Fit {
  var best: Fit = { lines: [text], scale: scaleFor(box, measure([text])) };
  if (best.scale === 1) return best;
  var two: Fit | null = null;
  var opts = twoLineOptions(text);
  for (var i = 0; i < opts.length; i++) {
    var s = scaleFor(box, measure(opts[i]));
    if (!two || s > two.scale) two = { lines: opts[i], scale: s };
  }
  return two && two.scale > best.scale * 1.1 ? two : best;
}
