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

// เส้นขอบของตัวเลขและไอคอนสีระดับ (CSS อ่านจาก --num-line / --theme-line): สีระดับ -> สีขอบ
var NUM_OUTLINES: Record<string, string> = {
  '3BCCFF': '#00afcc', // ฟ้า
  '92D050': '#529900', // เขียว
  'FFFF00': '#c1bc00', // เหลือง
  'FFA200': '#c47900', // ส้ม
  'F04646': '#b20404', // แดง
};

// ปรับสีระดับในหลังบ้านไม่เกินระยะนี้ (RGB) ยังนับเป็นสีเดิม เช่น ฟ้า #00CCFF กับ #3BCCFF (เหลืองกับส้มห่างกัน 93)
var SAME_COLOR = 64;

function rgb(h: string): number[] {
  return [0, 2, 4].map(function (i) { return parseInt(h.substr(i, 2), 16); });
}

// สีขอบของตัวเลขและไอคอน: สีระดับที่ตั้งเองจนต่างจากชุดทางการใช้สีนั้นที่เข้มลง 25% ('' = ไม่ใช่รหัสสี ไม่ต้องมีขอบ)
// near = 0 ใช้กับสีที่ไม่ใช่ระดับ AQI (สภาพอากาศ): เทียบเฉพาะสีที่ตรงกันพอดี ไม่อย่างนั้นส้มของอุณหภูมิจะได้ขอบแดง
export function outlineFor(hex: string, near?: number): string {
  var h = String(hex).replace('#', '').toUpperCase();
  if (!/^[0-9A-F]{6}$/.test(h)) return '';
  var c = rgb(h);
  var best = near === undefined ? SAME_COLOR : near;
  var line = '';
  for (var k in NUM_OUTLINES) {
    var o = rgb(k);
    var d = Math.sqrt(Math.pow(c[0] - o[0], 2) + Math.pow(c[1] - o[1], 2) + Math.pow(c[2] - o[2], 2));
    if (d <= best) { best = d; line = NUM_OUTLINES[k]; }
  }
  if (line) return line;
  return '#' + c.map(function (v) {
    var x = Math.round(v * 0.75).toString(16);
    return x.length < 2 ? '0' + x : x;
  }).join('');
}

// สีสว่างมากอย่างเหลือง (CSS .is-light): รูปที่วางบนพื้นสีนี้ต้องเป็นสีเข้ม สีขาวจะมองไม่เห็น
export function isLightLevel(hex: string): boolean {
  if (String(hex).replace('#', '').length !== 6) return false;
  return isVeryLight(hex);
}

// สีตัวหนังสือบนสีระดับเป็นขาวหรือไม่ (รองรับทั้ง 'white' แบบเดิมและรหัสสี)
export function isWhite(c: string): boolean {
  return /^(white|#fff|#ffffff)$/i.test(String(c).trim());
}
