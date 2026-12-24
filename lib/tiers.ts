// ตรรกะบริสุทธิ์ของหน้า /detail
import { AQI_LEVELS, levelsToConfig } from './aqi-levels';
import { OUTLINE_COLOR, isVeryLight } from './color';
import { DEFAULT_TOPICS } from './advice-topics';
import type { Advice, AdviceTopic, LevelConfig } from './config/types';

export type Tier = {
  max: number;
  light: string;
  color: string;
  onColor: string;
  text: string;
  /** คำแนะนำตามลำดับหัวข้อ (topics) */
  advice: string[];
  face: string;
};

export type PollutantType = 'pm25' | 'pm10' | 'o3' | 'co' | 'no2' | 'so2';
/** level = ลำดับระดับ 0-4 ตามเกณฑ์ AQI ของกรมควบคุมมลพิษ (0 = ดีมาก ... 4 = แย่สุด), -1 = ไม่มีค่า */
export type PollutantStatus = { text: string; color: string; pct: number; level: number };

// tier ของหน้า /detail สร้างจากระดับ AQI + คำแนะนำ (ค่าเริ่มต้น = เกณฑ์ทางการ หรือค่าที่ตั้งในหลังบ้าน)
// color = สีของระดับ, light = สีเข้มของระดับ (ink) ใช้กับตัวหนังสือบนพื้นขาว, onColor = สีตัวหนังสือบนพื้นสีของระดับ
function face(fill: string, feat: string, mouth: string, rim?: string): string {
    return '<svg viewBox="0 0 80 80" width="100%" height="100%"><circle cx="40" cy="40" r="38" fill="' + fill + '"'
        + (rim ? ' stroke="' + rim + '" stroke-width="2" vector-effect="non-scaling-stroke"' : '') + '/>'
        + mouth.replace(/FEAT/g, feat) + '</svg>';
}
var EYES = '<circle cx="28" cy="32" r="5" fill="FEAT"/><circle cx="52" cy="32" r="5" fill="FEAT"/>';
var EYES_LOW = '<circle cx="28" cy="34" r="5" fill="FEAT"/><circle cx="52" cy="34" r="5" fill="FEAT"/>';
// สีหน้าตามลำดับระดับ: ยิ้มกว้าง / ยิ้ม / เฉย / เศร้า / ตาไขว้
var FACES = [
    EYES + '<path d="M26 48 Q40 64 54 48" stroke="FEAT" stroke-width="5" fill="none" stroke-linecap="round"/>',
    EYES + '<path d="M28 48 Q40 60 52 48" stroke="FEAT" stroke-width="5" fill="none" stroke-linecap="round"/>',
    EYES + '<line x1="30" y1="52" x2="50" y2="52" stroke="FEAT" stroke-width="5" stroke-linecap="round"/>',
    EYES_LOW + '<path d="M28 54 Q40 44 52 54" stroke="FEAT" stroke-width="5" fill="none" stroke-linecap="round"/>',
    '<path d="M22 30 L34 38 M34 30 L22 38" stroke="FEAT" stroke-width="4" stroke-linecap="round"/><path d="M46 30 L58 38 M58 30 L46 38" stroke="FEAT" stroke-width="4" stroke-linecap="round"/><path d="M26 56 Q40 46 54 56" stroke="FEAT" stroke-width="5" fill="none" stroke-linecap="round"/>'
];

// หน้าตาของระดับ (index = LevelConfig.face): สีอ่อนมาก (เช่นเหลือง) ใช้ตา/ปากและขอบสีน้ำตาลเดียวกับขอบตัวเลข ให้มองเห็นบนพื้นขาว
export function tierFace(index: number, color: string): string {
    var light = isVeryLight(color);
    return face(color, light ? OUTLINE_COLOR : '#fff', FACES[Math.min(Math.max(index, 0), FACES.length - 1)], light ? OUTLINE_COLOR : undefined);
}

// คำแนะนำเริ่มต้น (กิจกรรมกลางแจ้ง / หน้ากาก / การระบายอากาศ) ของแต่ละระดับ
export var DEFAULT_ADVICE: Advice[] = [
    { outdoor: "ทำได้เต็มที่", mask: "ไม่ต้องใส่", window: "เปิดรับลมได้" },
    { outdoor: "ทำได้ปกติ", mask: "ไม่ต้องใส่", window: "เปิดถ่ายเทได้" },
    { outdoor: "ทำได้ปกติ", mask: "กลุ่มเสี่ยงควรมี", window: "เปิดได้พอควร" },
    { outdoor: "ควรลดเวลา", mask: "ควรสวมหน้ากากป้องกัน", window: "ควรปิดหน้าต่าง" },
    { outdoor: "งดกิจกรรมกลางแจ้ง", mask: "ต้องใส่ N95", window: "ปิดมิดชิด" }
];

export function buildTiers(levels: LevelConfig[], advice: Advice[], topics?: AdviceTopic[]): Tier[] {
    var tp = topics && topics.length ? topics : DEFAULT_TOPICS;
    return levels.map(function (l, i) {
        var a = advice[i] || DEFAULT_ADVICE[Math.min(i, DEFAULT_ADVICE.length - 1)];
        return {
            max: l.max, light: l.ink, color: l.color, onColor: l.onColor, text: l.text,
            advice: tp.map(function (t) { return a[t.id] || ''; }),
            face: tierFace(l.face, l.color)
        };
    });
}

export var TIERS: Tier[] = buildTiers(levelsToConfig(AQI_LEVELS), DEFAULT_ADVICE);

// สีข้อความที่เข้มกว่าสำหรับพื้นขาว (สีระดับ → สีเข้มของระดับ)
export var LIGHT_TEXT: Record<string, string> = { '#3BCCFF': '#0099CC', '#92D050': '#5A9A1E', '#FFFF00': '#B8A200', '#FFA200': '#E08A00', '#F04646': '#E03030', '#64748b': '#475569' };

export function getTier(val: number | null, tiers?: Tier[]): Tier {
    var list = tiers && tiers.length ? tiers : TIERS;
    if (val === null || isNaN(val)) return list[0];
    for (var i = 0; i < list.length; i++) {
        if (val <= list[i].max) return list[i];
    }
    return list[list.length - 1];
}

// ค่าความเข้มข้นสูงสุดของแต่ละระดับ (ดีมาก / ดี / ปานกลาง / เริ่มมีผล) ส่วนระดับที่ 5 คือมากกว่าค่าสุดท้าย
// ตาราง 2 ของกรมควบคุมมลพิษ (air4thai.pcd.go.th/webV3/#/AQIInfo): PM2.5/PM10 เฉลี่ย 24 ชม., O3/CO เฉลี่ย 8 ชม., NO2/SO2 เฉลี่ย 1 ชม.
export var POLLUTANT_BANDS: Record<PollutantType, number[]> = {
    pm25: [15, 25, 37.5, 75],
    pm10: [50, 80, 120, 180],
    o3: [35, 50, 70, 120],
    co: [4.4, 6.4, 9, 30],
    no2: [60, 106, 170, 340],
    so2: [100, 200, 300, 400]
};
// ชื่อระดับเดียวกับป้ายระดับ AQI (ความหมายของ AQI กับค่ามลพิษใช้ชุดเดียวกัน)
var BAND_TEXT = ['ดีมาก', 'ดี', 'ปานกลาง', 'เริ่มมีผลกระทบต่อสุขภาพ', 'มีผลกระทบต่อสุขภาพ'];
// สีเดียวกับระดับ AQI (lib/aqi-levels.ts)
var BAND_COLOR = ['#3BCCFF', '#92D050', '#FFFF00', '#FFA200', '#F04646'];

export function getPollutantStatus(type: PollutantType, raw: unknown): PollutantStatus {
    if (raw === null || raw === undefined || raw === '-' || raw === '' || isNaN(Number(raw))) return { text: "-", color: "#64748b", pct: 0, level: -1 };
    var val = Number(raw);
    var bands = POLLUTANT_BANDS[type];
    if (!bands) return { text: "ปกติ", color: BAND_COLOR[0], pct: 20, level: 0 };
    for (var i = 0; i < bands.length; i++) {
        if (val <= bands[i]) {
            var lo = i === 0 ? 0 : bands[i - 1];
            var frac = Math.max(0, Math.min(1, (val - lo) / (bands[i] - lo)));
            return { text: BAND_TEXT[i], color: BAND_COLOR[i], pct: i * 20 + frac * 20, level: i };
        }
    }
    return { text: BAND_TEXT[4], color: BAND_COLOR[4], pct: 90, level: 4 };
}

// ระดับของการ์ดสภาพอากาศ (ไม่มีเกณฑ์ทางการ ใช้ช่วงความสบายของแอปเอง) ใช้ทั้งสีการ์ด ข้อความใต้ตัวเลข และตารางใน popup
// อุณหภูมิ น้ำเงิน → เขียว → เหลือง → ส้ม → แดง, ความชื้น ส้ม(แห้ง) → เขียว(กำลังดี) → ฟ้า(ชื้น)
// ink = สีเข้มสำหรับไอคอน/กราฟ เมื่อ color อ่อนเกินกว่าจะเห็นบนพื้นขาว (ตัวเลขใช้ color ตรง ๆ)
export type WeatherLevel = { text: string; color: string; range: string; ink?: string };

export var TEMP_LEVELS: WeatherLevel[] = [
    { text: 'เย็นสบาย', color: '#0284c7', range: 'ต่ำกว่า 22' },
    { text: 'สบายกำลังดี', color: '#16a34a', range: '22 – 27.9' },
    { text: 'อุ่น', color: '#FFFF00', ink: '#ca8a04', range: '28 – 33' },
    { text: 'ร้อน', color: '#ea580c', range: '33.1 – 37.9' },
    { text: 'ร้อนจัด', color: '#dc2626', range: '38 ขึ้นไป' }
];

export var HUM_LEVELS: WeatherLevel[] = [
    { text: 'แห้งมาก', color: '#ea580c', range: 'ต่ำกว่า 30' },
    { text: 'แห้ง', color: '#d97706', range: '30 – 39' },
    { text: 'กำลังดี', color: '#16a34a', range: '40 – 75' },
    { text: 'ชุ่มชื้น', color: '#0891b2', range: '76 – 90' },
    { text: 'ชื้นมาก', color: '#0369a1', range: 'มากกว่า 90' }
];

function noNumber(raw: unknown): boolean {
    return raw === null || raw === undefined || raw === '' || raw === '-' || isNaN(Number(raw));
}

export function tempStatus(raw: unknown): WeatherLevel | null {
    if (noNumber(raw)) return null;
    var v = Number(raw);
    return TEMP_LEVELS[v < 22 ? 0 : v < 28 ? 1 : v <= 33 ? 2 : v < 38 ? 3 : 4];
}

export function humStatus(raw: unknown): WeatherLevel | null {
    if (noNumber(raw)) return null;
    var v = Number(raw);
    return HUM_LEVELS[v < 30 ? 0 : v < 40 ? 1 : v <= 75 ? 2 : v <= 90 ? 3 : 4];
}

function hasValue(v: unknown): boolean {
    return v !== undefined && v !== null && v !== '-' && v !== '' && !isNaN(Number(v));
}

// การ์ดมลพิษมี 5 ช่อง: ถ้าสถานีนี้มีค่า PM10 ให้ PM10 ไปอยู่แทนการ์ดแรกที่ไม่มีค่า (o3, co, no2, so2 ตามลำดับ)
// คืนรหัสการ์ดที่ถูกแทน; null = ไม่ต้องแสดง PM10 (ไม่มีค่า PM10 หรือทุกการ์ดมีค่าครบ)
export function pm10Slot(data: Record<string, unknown> | null | undefined): string | null {
    if (!data || !hasValue(data.pm10)) return null;
    var keys = ['o3', 'co', 'no2', 'so2'];
    for (var i = 0; i < keys.length; i++) {
        if (!hasValue(data[keys[i]])) return keys[i];
    }
    return null;
}

// ค่าที่วัดได้ทั้งชุด (ค่าล่าสุด + ประวัติ 24 ชม.) เป็น 0 หมด = เซนเซอร์ไม่ทำงาน/ไม่มีข้อมูลจริง (เช่น ลมนิ่งตลอดทั้งวัน)
// ไม่มีตัวเลขเลย (เป็น '-' ทั้งหมด) ไม่นับ: การ์ดยังแสดง '--' ตามเดิม
export function allZeroSeries(data: Record<string, unknown> | null | undefined, keys: string[]): boolean {
    if (!data) return false;
    var rows: unknown[] = [data];
    if (Array.isArray(data.history)) rows = rows.concat(data.history);
    var seen = false;
    for (var i = 0; i < rows.length; i++) {
        var row = rows[i] as Record<string, unknown> | null;
        if (!row) continue;
        for (var j = 0; j < keys.length; j++) {
            var v = row[keys[j]];
            if (!hasValue(v)) continue;
            seen = true;
            if (Number(v) !== 0) return false;
        }
    }
    return seen;
}

export function getCompass(raw: unknown): { name: string; deg: number } {
    if (raw === null || raw === '-' || isNaN(Number(raw))) return { name: "นิ่ง", deg: 0 };
    var deg = Number(raw);
    var names = ["ทิศเหนือ (N)", "ต.อ.เหนือ (NE)", "ทิศตะวันออก (E)", "ต.อ.ใต้ (SE)", "ทิศใต้ (S)", "ต.ต.ใต้ (SW)", "ทิศตะวันตก (W)", "ต.ต.เหนือ (NW)"];
    return { name: names[Math.round(deg / 45) % 8], deg: deg };
}
