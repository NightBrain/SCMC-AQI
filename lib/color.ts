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

// สีตัวหนังสือบนสีระดับเป็นขาวหรือไม่ (รองรับทั้ง 'white' แบบเดิมและรหัสสี)
export function isWhite(c: string): boolean {
  return /^(white|#fff|#ffffff)$/i.test(String(c).trim());
}
