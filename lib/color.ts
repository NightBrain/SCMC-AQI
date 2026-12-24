// ตัวช่วยเรื่องสี ใช้ทั้งฝั่ง server และสคริปต์ ES5 ของหน้าเว็บ

// สีสว่างมาก (เช่นเหลือง #FFFF00): ตา/ปากสีขาวบนหน้ายิ้มจะกลืนกับพื้นอ่อน ต้องใช้สีเข้มแทน
export function isVeryLight(hex: string): boolean {
  var n = parseInt(String(hex).replace('#', ''), 16);
  if (isNaN(n)) return false;
  var lin = function (c: number) {
    c /= 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255) > 0.7;
}

// ตัวเลขสีระดับต้องมีเส้นขอบตัวหนังสือหรือไม่: เฉพาะสีสว่างมากอย่างเหลือง ที่บนพื้นขาวแทบมองไม่เห็น
// สีอื่น (ฟ้า/เขียว/ส้ม/แดง) ไม่มีขอบ (หน้าตาขอบ: CSS .num-outline = สีน้ำตาลเส้นบาง)
export function needsOutline(hex: string): boolean {
  if (String(hex).replace('#', '').length !== 6) return false;
  return isVeryLight(hex);
}

// สีเส้นขอบของสีเหลือง (ค่าเดียวกับ .num-outline ใน CSS) ใช้กับหน้ายิ้มที่วาดด้วย SVG
export var OUTLINE_COLOR = '#6f4413';

// สีตัวหนังสือบนสีระดับเป็นขาวหรือไม่ (รองรับทั้ง 'white' แบบเดิมและรหัสสี)
export function isWhite(c: string): boolean {
  return /^(white|#fff|#ffffff)$/i.test(String(c).trim());
}
